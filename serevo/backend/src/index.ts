import 'dotenv/config';
import nodeCrypto from 'node:crypto';

// Polyfill webcrypto for LangGraph in Node.js 18
if (typeof (globalThis as any).crypto === 'undefined') {
  (globalThis as any).crypto = (nodeCrypto as any).webcrypto || nodeCrypto;
}

import express from 'express';
import { createServer } from 'http';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import rateLimit from 'express-rate-limit';
import { notFound, errorHandler } from './middleware/errorHandler';
import { getAllowedOrigins, validateEnv } from './env';
import { SocketService } from './services/socketService';

// Import routes
import authRoutes from './routes/auth';
import uploadRoutes from './routes/upload';
import rolesRoutes from './routes/roles';
import resourceRoutes from './routes/resources';
import questionRoutes from './routes/questions';
import emergencyRoutes from './routes/emergency';
import healthRoutes from './routes/health';
import adminRoutes from './routes/admin';
import syncRoutes from './routes/sync';
import analyticsRoutes from './routes/analytics';
import profileRoutes from './routes/profiles';
import chatbotRoutes from './routes/chatbot';
import counselorRoutes from './routes/counselor';
import communityRoutes from './routes/community';
import notificationRoutes from './routes/notifications';
import circlesRoutes from './routes/circles';
import programmeRoutes from './routes/programmes';
import outreachRoutes from './routes/outreach';
import accountRoutes from './routes/account';

validateEnv();

const app = express();
const PORT = process.env.PORT || 3001;

// Trust reverse proxy (Nginx) for correct rate-limiting IP mapping
app.set('trust proxy', 1);

// Rate limiting
const highFrequencyReadPaths = new Set([
  '/api/admin/community-posts',
  '/api/admin/counselor-cases',
  '/api/admin/counselor-operations',
]);

const highFrequencyReadPrefixes = [
  '/api/counselor/my-cases',
  '/api/counselor/cases',
];

const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'), // 15 minutes
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100'), // limit each IP to 100 requests per windowMs
  skip: (req) =>
    req.method === 'GET' &&
    (highFrequencyReadPaths.has(req.path) ||
      highFrequencyReadPrefixes.some((prefix) => req.path.startsWith(prefix))),
  message: {
    success: false,
    error: 'Too many requests from this IP, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Middleware
app.use(helmet()); // Security headers
app.use(limiter); // Rate limiting
app.use(cors({
  origin(origin, callback) {
    if (process.env.NODE_ENV !== 'production') {
      callback(null, true);
      return;
    }
    const allowedOrigins = getAllowedOrigins();
    const isAllowed = !origin || allowedOrigins.some((allowed) => {
      if (allowed instanceof RegExp) {
        return allowed.test(origin);
      }
      return allowed === origin;
    });

    if (isAllowed) {
      callback(null, true);
      return;
    }
    callback(new Error(`Origin ${origin} not allowed by CORS`));
  },
  credentials: true,
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Request logging
app.use((req, res, next) => {
  const start = Date.now();
  res.once('finish', () => {
    // No concrete paths, contact details, message contents or query strings.
    console.log(JSON.stringify({method:req.method, route:req.route?.path || 'unmatched',
      status:res.statusCode, elapsedMs:Date.now()-start}));
  });
  next();
});

// Routes
app.use('/api/programmes', programmeRoutes);
app.use('/api/health', healthRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/account', accountRoutes);
app.use('/api/roles', rolesRoutes);
app.use('/api/resources', resourceRoutes);
app.use('/api/questions', questionRoutes);
app.use('/api/emergency', emergencyRoutes);
app.use('/api/sync', syncRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/profiles', profileRoutes);
app.use('/api/chatbot', chatbotRoutes);
app.use('/api/counselor', counselorRoutes);
app.use('/api/community', communityRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/circles', circlesRoutes);
app.use('/api/admin/outreach', outreachRoutes);
app.use('/api/admin', adminRoutes);

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'Serevo Wellness API',
    version: '1.0.0',
    status: 'running',
    endpoints: {
      health: '/api/health',
      auth: '/api/auth',
      resources: '/api/resources',
      questions: '/api/questions',
      emergency: '/api/emergency',
      sync: '/api/sync',
      analytics: '/api/analytics',
      profiles: '/api/profiles',
      chatbot: '/api/chatbot',
      counselor: '/api/counselor',
      community: '/api/community',
      circles: '/api/circles',
      admin: '/api/admin',
      outreach: '/api/admin/outreach',
    },
    documentation: 'https://github.com/serevo/api-docs',
  });
});

// Error handling
app.use(notFound);
app.use(errorHandler);

// Start server
const httpServer = createServer(app);
SocketService.init(httpServer);

httpServer.listen(PORT, () => {
  console.log(`🚀 Serevo API Server running on port ${PORT}`);
  console.log(`📊 Health check: http://localhost:${PORT}/api/health`);
  console.log(`📚 API status: http://localhost:${PORT}/api/health/status`);
  console.log(`🔐 Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log('💬 Socket.io initialized for real-time support');
});

export default app;
