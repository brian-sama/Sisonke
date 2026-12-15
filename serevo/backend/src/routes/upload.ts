import { allowedVoiceOwner, voiceFile } from '../services/voice';
import { asyncHandler } from '../middleware/errorHandler';
import { hasAnyRole } from '../middleware/auth';
import { db,counselorCases,counselingMessages } from '../db';
import { eq,sql } from 'drizzle-orm';
import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { randomUUID } from 'crypto';
import { authMiddleware } from '../middleware/auth';

const router = express.Router();
const uploadDir = path.join(__dirname, '../../uploads');

// Ensure upload directory exists
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const userId = (req as any).user?.id;
    if (!userId) {
      cb(new Error('Authenticated user required'), uploadDir);
      return;
    }
    const userUploadDir = path.join(uploadDir, userId);
    fs.mkdirSync(userUploadDir, { recursive: true });
    cb(null, userUploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `vn_${randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 15 * 1024 * 1024, // 15MB max
  },
  fileFilter: (req, file, cb) => {
    // Only allow common audio/media types for voice notes
    const mimeRegex = /^(audio|video|application\/octet-stream)/;
    if (mimeRegex.test(file.mimetype) && /\.(m4a|aac|mp3|ogg|wav|webm|mp4)$/i.test(file.originalname)) {
      cb(null, true);
    } else {
      cb(new Error('Only audio and media files are allowed'));
    }
  },
});

// Protect voice note upload so only authenticated guest sessions / users can upload
router.post('/', authMiddleware as any, upload.single('file'), (req: any, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, error: 'No audio file provided' });
  }

  const fileUrl = `${req.protocol}://${req.get('host')}/api/upload/${req.file.filename}`;
  
  res.status(201).json({
    success: true,
    data: {
      url: fileUrl,
      filename: req.file.filename,
      mimetype: req.file.mimetype,
      size: req.file.size,
    }
  });
});

router.get('/:filename', authMiddleware as any, asyncHandler(async (req,res) => {
  const file=voiceFile('/api/upload/'+req.params.filename);
  if(!file)return res.sendStatus(404);
  const user=req.user!.id;
  let owner=user;
  if (!fs.existsSync(path.join(uploadDir,user,file))){
    const rows=await db.select({member:counselorCases.userId,counselor:counselorCases.counselorId,sender:counselingMessages.senderUserId})
      .from(counselingMessages).innerJoin(counselorCases,eq(counselingMessages.caseId,counselorCases.id))
      .where(sql`right(${counselingMessages.mediaUrl}, ${file.length+1}) = ${'/'+file} AND ${counselingMessages.messageType} = 'voice_note'`);
    const row=rows.find(r=>allowedVoiceOwner(user,hasAnyRole(req.user,['counselor']),r));
    if(!row?.sender)return res.sendStatus(404);
    owner=row.sender;
  }
  res.set('Cache-Control','private, no-store');
  res.sendFile(file,{root:path.join(uploadDir,owner)});
}));

export default router;
