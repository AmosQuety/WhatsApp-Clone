import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { verifyToken, AuthRequest } from '../middleware/auth';
import { asyncHandler, AppError, parse } from '../utils/errors';
import { requireMember } from '../services/groups';
import { InvalidImageError, getImageStore, getLocalFile } from '../services/images';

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
 * Uploads an image and returns the address to show it from.
 *
 * The app sends the file here; this server checks who may upload it and then passes it
 * to Cloudinary with the secret key (see services/images.ts). The app never talks to
 * Cloudinary itself, so nobody can upload to your account without signing in.
 *
 * - purpose=chat (default) or group-avatar: needs a groupId the caller belongs to.
 * - purpose=avatar or status: filed under the caller's own folder.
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

    const store = getImageStore(`${req.protocol}://${req.get('host')}`);
    if (!store) {
      throw new AppError('Photo uploads are not set up on the server yet (Cloudinary settings missing).', 503);
    }

    try {
      const saved = await store.save(req.file.buffer, { folder, mimeType: req.file.mimetype });
      console.log('Image uploaded:', JSON.stringify({ photoId: saved.id, userId: uid }));
      res.status(200).json({ url: saved.url, path: saved.id });
    } catch (error: any) {
      if (error instanceof InvalidImageError) throw new AppError("This file isn't a valid image.", 400);
      console.error('Image upload failed:', error?.message || error);
      throw new AppError("Couldn't save the photo. Please try again.", 502);
    }
  })
);

/** Serves photos kept by the local (dev/test) store. Cloudinary serves its own. */
router.get('/media/local/*', (req, res) => {
  const file = getLocalFile((req.params as any)[0]);
  if (!file) return res.status(404).json({ status: 'error', message: 'Not found' });
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  // The web app runs on another port/domain, so let it load these images.
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.send(file.data);
});

export default router;
