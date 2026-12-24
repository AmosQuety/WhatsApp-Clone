import { Router } from 'express';
import { z } from 'zod';
import { db, auth as firebaseAuth, FieldValue } from '../config/firebase';
import { verifyToken, AuthRequest } from '../middleware/auth';
import { asyncHandler, AppError, parse } from '../utils/errors';
import { publicProfile } from '../services/groups';
import { serialize } from '../lib/serialize';

const router = Router();

/**
 * Exchanges an AuthHub token for a Firebase custom token, so the app can listen
 * to Firestore in real time. Also creates or refreshes the user's profile.
 */
router.get(
  '/auth/firebase-token',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const user = req.user!;
    const ref = db.collection('users').doc(user.uid);
    const snap = await ref.get();
    const existing = snap.exists ? snap.data()! : {};

    // Keep a name the person chose in the app; otherwise take AuthHub's.
    const name = existing.name || user.name || user.email?.split('@')[0] || 'Prism user';
    await ref.set(
      {
        name,
        nameLower: name.toLowerCase(),
        email: user.email || existing.email || '',
        emailLower: (user.email || existing.email || '').toLowerCase(),
        about: existing.about ?? 'Hey there! I am using Prism.',
        lastSeen: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        ...(snap.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
      },
      { merge: true }
    );

    try {
      const customToken = await firebaseAuth.createCustomToken(user.uid, {
        email: user.email || null,
        name,
      });
      res.status(200).json({ customToken });
    } catch (error) {
      console.error('Error creating Firebase custom token:', error);
      throw new AppError('Failed to generate real-time access token', 500);
    }
  })
);

router.get(
  '/users/me',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const snap = await db.collection('users').doc(req.user!.uid).get();
    if (!snap.exists) throw new AppError('Profile not found. Sign in again.', 404);
    const data = snap.data()!;
    res.json(serialize({ ...publicProfile(snap.id, data), email: data.email || '' }));
  })
);

const profileSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(50).optional(),
    about: z.string().trim().max(140).optional(),
    avatarUrl: z.string().url().nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

router.patch(
  '/users/me',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const body = parse(profileSchema, req.body);
    const uid = req.user!.uid;
    const ref = db.collection('users').doc(uid);
    const update: Record<string, any> = { ...body, updatedAt: FieldValue.serverTimestamp() };
    if (body.name) update.nameLower = body.name.toLowerCase();
    await ref.set(update, { merge: true });

    // Keep the name shown in direct chats in step with the profile.
    if (body.name) {
      const chats = await db.collection('groups').where('memberUids', 'array-contains', uid).get();
      const directs = chats.docs.filter((d) => d.data().type === 'direct');
      const batch = db.batch();
      directs.forEach((d) => batch.update(d.ref, { [`participantNames.${uid}`]: body.name }));
      if (directs.length) await batch.commit();
    }

    const snap = await ref.get();
    res.json(serialize({ ...publicProfile(uid, snap.data()), email: snap.data()?.email || '' }));
  })
);

router.get(
  '/users/search',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const raw = typeof req.query.query === 'string' ? req.query.query.trim() : '';
    if (raw.length < 2) throw new AppError('Type at least 2 characters to search', 400);
    const q = raw.toLowerCase();
    const me = req.user!.uid;

    const [byName, byEmail] = await Promise.all([
      db.collection('users').where('nameLower', '>=', q).where('nameLower', '<=', q + '\uf8ff').limit(20).get(),
      db.collection('users').where('emailLower', '==', q).limit(5).get(),
    ]);

    const seen = new Set<string>();
    const results: any[] = [];
    for (const doc of [...byEmail.docs, ...byName.docs]) {
      if (doc.id === me || seen.has(doc.id)) continue;
      seen.add(doc.id);
      const data = doc.data();
      results.push({ ...publicProfile(doc.id, data), email: data.email || '' });
    }
    res.json(serialize(results));
  })
);

router.get(
  '/users/:uid',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const snap = await db.collection('users').doc(req.params.uid).get();
    if (!snap.exists) throw new AppError('User not found', 404);
    res.json(serialize(publicProfile(snap.id, snap.data())));
  })
);

const fcmTokenSchema = z.object({ token: z.string().min(1, 'FCM token is required') });

router.post(
  '/users/me/fcm-token',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const { token } = parse(fcmTokenSchema, req.body);
    await db
      .collection('users')
      .doc(req.user!.uid)
      .set({ fcmTokens: FieldValue.arrayUnion(token) }, { merge: true });
    res.json({ success: true });
  })
);

/** Called on sign out so a shared phone stops getting this person's notifications. */
router.delete(
  '/users/me/fcm-token',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const { token } = parse(fcmTokenSchema, req.body);
    await db
      .collection('users')
      .doc(req.user!.uid)
      .set({ fcmTokens: FieldValue.arrayRemove(token) }, { merge: true });
    res.json({ success: true });
  })
);

/** Marks the user as online now; the app calls this while it is open. */
router.post(
  '/users/me/presence',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    await db
      .collection('users')
      .doc(req.user!.uid)
      .set({ lastSeen: FieldValue.serverTimestamp() }, { merge: true });
    res.json({ success: true });
  })
);

const publicKeySchema = z.object({ publicKey: z.string().min(1, 'Public key is required').max(4096) });

router.post(
  '/users/me/public-key',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const { publicKey } = parse(publicKeySchema, req.body);
    await db
      .collection('users')
      .doc(req.user!.uid)
      .set({ publicKey, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    res.json({ success: true });
  })
);

export default router;
