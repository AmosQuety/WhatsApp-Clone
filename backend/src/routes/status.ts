import { Router } from 'express';
import { z } from 'zod';
import { db, FieldValue, Timestamp } from '../config/firebase';
import { verifyToken, AuthRequest } from '../middleware/auth';
import { asyncHandler, AppError, parse } from '../utils/errors';
import { getUsers, publicProfile } from '../services/groups';
import { STATUS_TTL_MS, isStatusActive } from '../lib/chat';
import { serialize, toMillis } from '../lib/serialize';

const router = Router();

const createSchema = z
  .object({
    type: z.enum(['text', 'image']),
    text: z.string().trim().max(700).optional().default(''),
    backgroundColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, 'backgroundColor must look like #1e293b')
      .optional(),
    mediaUrl: z.string().url().optional(),
  })
  .refine((s) => (s.type === 'text' ? s.text.length > 0 : !!s.mediaUrl), {
    message: 'A text status needs text and a photo status needs a mediaUrl',
  });

function statusOut(id: string, data: any, viewerUid: string) {
  const viewers: string[] = data.viewers || [];
  const mine = data.userId === viewerUid;
  return serialize({
    id,
    userId: data.userId,
    type: data.type,
    text: data.text || '',
    backgroundColor: data.backgroundColor || '#0369a1',
    mediaUrl: data.mediaUrl || null,
    createdAt: data.createdAt,
    expiresAt: data.expiresAt,
    viewed: mine || viewers.includes(viewerUid),
    // Only the owner gets to know how many people saw it.
    viewCount: mine ? viewers.length : undefined,
  });
}

/** People who share at least one chat with `uid` (that's who can see each other's status). */
async function contactsOf(uid: string): Promise<string[]> {
  const chats = await db.collection('groups').where('memberUids', 'array-contains', uid).get();
  const set = new Set<string>();
  chats.docs.forEach((d) => (d.data().memberUids || []).forEach((u: string) => set.add(u)));
  set.delete(uid);
  return Array.from(set);
}

async function activeStatusesOf(uids: string[]) {
  const now = Date.now();
  const out: { id: string; data: any }[] = [];
  for (let i = 0; i < uids.length; i += 30) {
    const chunk = uids.slice(i, i + 30);
    const snap = await db.collection('statuses').where('userId', 'in', chunk).get();
    snap.docs.forEach((d) => {
      if (isStatusActive(toMillis(d.data().expiresAt), now)) out.push({ id: d.id, data: d.data() });
    });
  }
  out.sort((a, b) => toMillis(a.data.createdAt) - toMillis(b.data.createdAt));
  return out;
}

router.post(
  '/status',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const body = parse(createSchema, req.body);
    const uid = req.user!.uid;
    const now = Date.now();
    const data = {
      userId: uid,
      type: body.type,
      text: body.text,
      backgroundColor: body.backgroundColor || '#0369a1',
      mediaUrl: body.mediaUrl || null,
      viewers: [],
      createdAt: Timestamp.fromMillis(now),
      expiresAt: Timestamp.fromMillis(now + STATUS_TTL_MS),
    };
    const ref = await db.collection('statuses').add(data);
    res.status(201).json(statusOut(ref.id, data, uid));
  })
);

/**
 * Your own statuses plus the active ones from your contacts, grouped by person.
 * People with something you haven't seen come first.
 */
router.get(
  '/status/feed',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const contacts = await contactsOf(uid);
    const [mine, theirs, users] = await Promise.all([
      activeStatusesOf([uid]),
      activeStatusesOf(contacts),
      getUsers(contacts),
    ]);

    const byUser = new Map<string, any[]>();
    for (const s of theirs) {
      const list = byUser.get(s.data.userId) || [];
      list.push(statusOut(s.id, s.data, uid));
      byUser.set(s.data.userId, list);
    }
    const people = Array.from(byUser.entries()).map(([userId, statuses]) => ({
      user: publicProfile(userId, users.get(userId)),
      statuses,
      allViewed: statuses.every((s) => s.viewed),
      latestAt: statuses[statuses.length - 1].createdAt,
    }));
    people.sort((a, b) =>
      a.allViewed === b.allViewed
        ? Date.parse(b.latestAt) - Date.parse(a.latestAt)
        : a.allViewed
          ? 1
          : -1
    );

    res.json(serialize({ mine: mine.map((s) => statusOut(s.id, s.data, uid)), people }));
  })
);

async function loadVisibleStatus(statusId: string, uid: string) {
  const ref = db.collection('statuses').doc(statusId);
  const snap = await ref.get();
  if (!snap.exists || !isStatusActive(toMillis(snap.data()!.expiresAt))) {
    throw new AppError('Status not found', 404);
  }
  const data = snap.data()!;
  if (data.userId !== uid) {
    const contacts = await contactsOf(uid);
    if (!contacts.includes(data.userId)) throw new AppError('Status not found', 404);
  }
  return { ref, data };
}

router.post(
  '/status/:statusId/view',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const { ref, data } = await loadVisibleStatus(req.params.statusId, uid);
    if (data.userId !== uid) await ref.update({ viewers: FieldValue.arrayUnion(uid) });
    res.json({ success: true });
  })
);

router.get(
  '/status/:statusId/viewers',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const { data } = await loadVisibleStatus(req.params.statusId, uid);
    if (data.userId !== uid) throw new AppError('Only the owner can see who viewed a status', 403);
    const users = await getUsers(data.viewers || []);
    res.json(serialize((data.viewers || []).map((v: string) => publicProfile(v, users.get(v)))));
  })
);

router.delete(
  '/status/:statusId',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const { ref, data } = await loadVisibleStatus(req.params.statusId, uid);
    if (data.userId !== uid) throw new AppError('You can only delete your own status', 403);
    await ref.delete();
    res.json({ success: true });
  })
);

export default router;
