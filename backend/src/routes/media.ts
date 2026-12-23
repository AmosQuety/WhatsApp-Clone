import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { storage } from '../config/firebase';
import { verifyToken, AuthRequest } from '../middleware/auth';
import { asyncHandler, AppError, parse } from '../utils/errors';
import { requireMember } from '../services/groups';
import { safeFileName } from '../lib/chat';

const router = Router();

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_TYPES.includes(file.mimetype)) return cb(null, true);
    cb(new AppError('Only JPEG, PNG, WebP, GIF or HEIC images can be uploaded', 400));
  },
});

const bodySchema = z.object({
  purpose: z.enum(['chat', 'avatar', 'status', 'group-avatar']).optional().default('chat'),
  groupId: z.string().min(1).optional(),
});

/**
 * Uploads an image to Firebase Storage and returns a long-lived read URL.
 * - purpose=chat (default) or group-avatar: needs a groupId the caller belongs to.
 * - purpose=avatar or status: stored under the caller's own folder.
 */
router.post(
  '/media/upload',
  verifyToken,
  upload.single('file'),
  asyncHandler(async (req: AuthRequest, res) => {
    if (!req.file) throw new AppError('No file uploaded', 400);
    const { purpose, groupId } = parse(bodySchema, req.body);
    const uid = req.user!.uid;

    let folder: string;
    if (purpose === 'chat' || purpose === 'group-avatar') {
      if (!groupId) throw new AppError('Group ID is required', 400);
      await requireMember(groupId, uid);
      folder = purpose === 'chat' ? `groups/${groupId}` : `groups/${groupId}/avatar`;
    } else if (purpose === 'avatar') {
      folder = `users/${uid}/avatar`;
    } else {
      folder = `status/${uid}`;
    }

    const fileName = `${folder}/${safeFileName(req.file.originalname)}`;
    const file = storage.bucket().file(fileName);
    await file.save(req.file.buffer, {
      resumable: false,
      metadata: { contentType: req.file.mimetype, metadata: { uploadedBy: uid } },
    });
    let url: string;
    const emulatorHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
    if (emulatorHost) {
      // The Storage emulator can't sign URLs; it serves files at this address instead.
      url = `http://${emulatorHost}/v0/b/${file.bucket.name}/o/${encodeURIComponent(fileName)}?alt=media`;
    } else {
      [url] = await file.getSignedUrl({ action: 'read', expires: '03-01-2500' });
    }
    res.status(200).json({ url, path: fileName });
  })
);

export default router;
