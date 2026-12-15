import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { db } from '../db';
import { users, roles, userRoles } from '../db/schema';
import { eq, and } from 'drizzle-orm';
import { ChangePasswordSchema, LoginSchema, RegisterSchema, GuestSessionSchema } from '../types';
import { asyncHandler } from '../middleware/errorHandler';
import { proofHash } from '../services/guestProof';
import { isNull } from 'drizzle-orm';
import { optionalAuth, authMiddleware, normalizeRole } from '../middleware/auth';
import { AuthService } from '../services/authService';

const router = Router();
router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});

// Get currently authenticated user with normalized roles
router.get('/me', authMiddleware, asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: {
      id: req.user!.id,
      email: req.user!.email,
      roles: req.user!.roles, // req.user!.roles is already normalized inside authMiddleware!
      isGuest: req.user!.isGuest,
      mustChangePassword: req.user!.mustChangePassword,
    },
  });
}));

// Generate JWT token
const generateToken = (userId: string) => {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET not configured');
  }
  return jwt.sign({ userId }, process.env.JWT_SECRET, {
    expiresIn: (process.env.JWT_EXPIRES_IN || '7d') as any,
  });
};

// Register new user
router.post('/register', asyncHandler(async (req, res) => {
  const validatedData = RegisterSchema.parse(req.body);
  
  // Check if user already exists
  const existingUser = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, validatedData.email))
    .limit(1);

  if (existingUser.length > 0) {
    return res.status(400).json({
      success: false,
      error: 'User already exists with this email',
    });
  }

  // Hash password
  const saltRounds = 12;
  const passwordHash = await bcrypt.hash(validatedData.password, saltRounds);

  // Account and baseline role must exist together, including on a fresh installation.
  const newUser = await db.transaction(async tx => {
    await tx.insert(roles).values({ name: 'USER' }).onConflictDoNothing();
    const [role] = await tx.select({ id: roles.id }).from(roles).where(eq(roles.name, 'USER'));
    const created = await tx.insert(users).values({
      email: validatedData.email, passwordHash, isGuest: false,
    }).onConflictDoNothing({ target: users.email }).returning({
      id: users.id, email: users.email, isGuest: users.isGuest, mustChangePassword: users.mustChangePassword,
    });
    if (created.length) await tx.insert(userRoles).values({ userId: created[0].id, roleId: role.id });
    return created;
  });
  if (!newUser.length) return res.status(400).json({ success: false, error: 'User already exists with this email' });

  // Get user roles for response
  const assignedRoles = await AuthService.getUserRoles(newUser[0].id);

  const token = generateToken(newUser[0].id);

  res.status(201).json({
    success: true,
    data: {
      user: {
        id: newUser[0].id,
        email: newUser[0].email,
        roles: assignedRoles.map(r => r.name).map(normalizeRole),
        isGuest: newUser[0].isGuest,
        mustChangePassword: newUser[0].mustChangePassword,
      },
      token,
    },
  });
}));

// Login user
router.post('/login', asyncHandler(async (req, res) => {
  const validatedData = LoginSchema.parse(req.body);

  // Find user
  const user = await db
    .select({
      id: users.id,
      email: users.email,
      passwordHash: users.passwordHash,
      isSuspended: users.isSuspended,
      isGuest: users.isGuest,
      mustChangePassword: users.mustChangePassword,
    })
    .from(users)
    .where(eq(users.email, validatedData.email))
    .limit(1);

  if (!user.length || user[0].isSuspended || !user[0].passwordHash) {
    return res.status(401).json({
      success: false,
      error: 'Invalid credentials',
    });
  }

  // Check password
  const isValidPassword = await bcrypt.compare(validatedData.password, user[0].passwordHash!);
  
  if (!isValidPassword) {
    return res.status(401).json({
      success: false,
      error: 'Invalid credentials',
    });
  }

  // Update last active
  await db
    .update(users)
    .set({ lastActiveAt: new Date() })
    .where(eq(users.id, user[0].id));

  // Get user roles for response
  const userRoles = await AuthService.getUserRoles(user[0].id);

  const token = generateToken(user[0].id);

  res.json({
    success: true,
    data: {
      user: {
        id: user[0].id,
        email: user[0].email,
        roles: userRoles.map(r => r.name).map(normalizeRole),
        isGuest: user[0].isGuest,
        mustChangePassword: user[0].mustChangePassword,
      },
      token,
    },
  });
}));

router.post('/change-password', authMiddleware, asyncHandler(async (req, res) => {
  const input = ChangePasswordSchema.parse(req.body);
  const [user] = await db
    .select({
      id: users.id,
      passwordHash: users.passwordHash,
      mustChangePassword: users.mustChangePassword,
    })
    .from(users)
    .where(eq(users.id, req.user!.id))
    .limit(1);

  if (!user || !user.passwordHash) {
    return res.status(404).json({ success: false, error: 'Account not found.' });
  }

  if (!user.mustChangePassword) {
    if (!input.currentPassword) {
      return res.status(400).json({ success: false, error: 'Current password is required.' });
    }
    const isValidPassword = await bcrypt.compare(input.currentPassword, user.passwordHash);
    if (!isValidPassword) {
      return res.status(401).json({ success: false, error: 'Current password is incorrect.' });
    }
  }

  const passwordHash = await bcrypt.hash(input.newPassword, 12);
  await db.update(users).set({
    passwordHash,
    mustChangePassword: false,
    updatedAt: new Date(),
  }).where(eq(users.id, user.id));

  res.json({ success: true });
}));

// Create guest session
router.post('/guest', optionalAuth, asyncHandler(async (req, res) => {
  res.set('Cache-Control','no-store');
  const validatedData = GuestSessionSchema.parse(req.body);

  const digest=proofHash(req.get('X-Serevo-Guest'),validatedData.deviceId,'login');
  if(!digest)return res.status(400).json({success:false,error:'Update Serevo to continue as a guest.'});
  // Check if guest session already exists
  const existingGuest = await db
    .select({
      id: users.id,
      isGuest: users.isGuest,
      mustChangePassword: users.mustChangePassword,
    })
    .from(users)
    .where(and(eq(users.deviceId, validatedData.deviceId), eq(users.isGuest, true)))
    .limit(1);

  if (existingGuest.length > 0) {
    // A legacy account can enrol once, with its current signed session.
    const id=existingGuest[0].id;
    if(req.user?.id===id){
      await db.update(users).set({guestProofHash:digest})
        .where(and(eq(users.id,id),isNull(users.guestProofHash)));
    }
    const [verified]=await db.select({id:users.id}).from(users)
      .where(and(eq(users.id,id),eq(users.guestProofHash,digest),eq(users.isSuspended,false)));
    if(!verified)return res.status(403).json({success:false,error:'Guest verification required.'});
    // Update last active
    await db
      .update(users)
      .set({ lastActiveAt: new Date() })
      .where(eq(users.id, existingGuest[0].id));

    // Get user roles for response
    const userRoles = await AuthService.getUserRoles(existingGuest[0].id);

    const token = generateToken(existingGuest[0].id);

    return res.json({
      success: true,
      data: {
        user: {
          id: existingGuest[0].id,
          roles: userRoles.map(r => r.name).map(normalizeRole),
          isGuest: existingGuest[0].isGuest,
          mustChangePassword: existingGuest[0].mustChangePassword,
        },
        token,
      },
    });
  }

  // Create new guest user
  const newGuest = await db
    .insert(users)
    .values({
      deviceId: validatedData.deviceId,
      guestProofHash:digest,
      isGuest: true,
    })
    .returning({
      id: users.id,
      isGuest: users.isGuest,
      mustChangePassword: users.mustChangePassword,
    });

  // Assign GUEST role (we'll need to add this to the role system)
  try {
    await AuthService.assignRole(newGuest[0].id, 'USER'); // Use USER role for guests for now
  } catch (error) {
    // If USER role doesn't exist, continue without roles for guest
  }

  // Get user roles for response
  const userRoles = await AuthService.getUserRoles(newGuest[0].id);

  const token = generateToken(newGuest[0].id);

  res.status(201).json({
    success: true,
    data: {
      user: {
        id: newGuest[0].id,
        roles: userRoles.map(r => r.name).map(normalizeRole),
        isGuest: newGuest[0].isGuest,
        mustChangePassword: newGuest[0].mustChangePassword,
      },
      token,
    },
  });
}));

// Refresh token
router.post('/refresh', asyncHandler(async (req, res) => {
  const authHeader = req.headers.authorization;
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      error: 'No token provided',
    });
  }

  const token = authHeader.substring(7);
  
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET not configured');
  }

  const decoded = jwt.verify(token, process.env.JWT_SECRET) as any;
  
  // Get user
  const user = await db
    .select({
      id: users.id, isSuspended: users.isSuspended,
    })
    .from(users)
    .where(eq(users.id, decoded.userId))
    .limit(1);

  if (!user.length || user[0].isSuspended) {
    return res.status(401).json({
      success: false,
      error: 'Invalid token',
    });
  }

  // Update last active
  await db
    .update(users)
    .set({ lastActiveAt: new Date() })
    .where(eq(users.id, user[0].id));

  const newToken = generateToken(user[0].id);

  res.json({
    success: true,
    data: {
      token: newToken,
    },
  });
}));

export default router;
