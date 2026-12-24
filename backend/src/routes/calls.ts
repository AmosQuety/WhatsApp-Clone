import { Router } from 'express';
import { z } from 'zod';
import { db, FieldValue, Timestamp } from '../config/firebase';
import { verifyToken, AuthRequest } from '../middleware/auth';
import { asyncHandler, AppError, parse } from '../utils/errors';
import { getUsers } from '../services/groups';
import { notifyUsers } from '../services/notify';
import { CallStatus, nextCallStatus } from '../lib/chat';
import { serialize, toMillis } from '../lib/serialize';

const router = Router();

/** A call nobody answers within this time counts as missed. */
export const RING_TIMEOUT_MS = 45 * 1000;

function callOut(id: string, data: any, viewerUid: string) {
  const outgoing = data.callerId === viewerUid;
  return serialize({
    id,
    type: data.type,
    status: data.status,
    direction: outgoing ? 'outgoing' : 'incoming',
    callerId: data.callerId,
    callerName: data.callerName,
    recipientId: data.recipientId,
    recipientName: data.recipientName,
    otherUid: outgoing ? data.recipientId : data.callerId,
    otherName: outgoing ? data.recipientName : data.callerName,
    durationSeconds: data.durationSeconds ?? null,
    createdAt: data.createdAt,
    answeredAt: data.answeredAt || null,
    endedAt: data.endedAt || null,
  });
}

const startSchema = z.object({
  recipientUid: z.string().min(1, 'Recipient UID is required'),
  type: z.enum(['voice', 'video']),
});

/** Starts ringing someone. The other phone sees it through its live listener (and a push). */
router.post(
  '/calls',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const { recipientUid, type } = parse(startSchema, req.body);
    const me = req.user!;
    if (recipientUid === me.uid) throw new AppError("You can't call yourself", 400);
    const users = await getUsers([me.uid, recipientUid]);
    if (!users.has(recipientUid)) throw new AppError('That user does not exist', 404);

    const data = {
      callerId: me.uid,
      callerName: users.get(me.uid)?.name || me.name || 'Someone',
      recipientId: recipientUid,
      recipientName: users.get(recipientUid)?.name || 'Someone',
      participants: [me.uid, recipientUid],
      type,
      status: 'ringing' as CallStatus,
      createdAt: Timestamp.now(),
    };
    const ref = await db.collection('calls').add(data);

    void notifyUsers(
      [recipientUid],
      { title: data.callerName, body: type === 'video' ? 'Incoming video call' : 'Incoming voice call' },
      { callId: ref.id, type: 'call' }
    );

    res.status(201).json(callOut(ref.id, data, me.uid));
  })
);

const actionSchema = z.object({ action: z.enum(['accept', 'decline', 'cancel', 'timeout', 'end']) });

router.patch(
  '/calls/:callId',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const { action } = parse(actionSchema, req.body);
    const uid = req.user!.uid;
    const ref = db.collection('calls').doc(req.params.callId);

    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new AppError('Call not found', 404);
      const data = snap.data()!;
      if (!data.participants.includes(uid)) throw new AppError('Call not found', 404);
      const actor = data.callerId === uid ? 'caller' : 'recipient';

      let status: CallStatus;
      try {
        status = nextCallStatus(data.status, action, actor);
      } catch (e: any) {
        throw new AppError(e.message, 409);
      }

      const now = Timestamp.now();
      const update: Record<string, any> = { status };
      if (status === 'accepted') update.answeredAt = now;
      if (status !== 'accepted') update.endedAt = now;
      if (status === 'ended') {
        update.durationSeconds = Math.max(0, Math.round((now.toMillis() - toMillis(data.answeredAt)) / 1000));
      }
      tx.update(ref, update);
      return { ...data, ...update };
    });

    res.json(callOut(ref.id, result, uid));
  })
);

/** Call history, newest first. Calls left ringing too long are closed as missed here. */
router.get(
  '/calls',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const snap = await db
      .collection('calls')
      .where('participants', 'array-contains', uid)
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get();

    const now = Date.now();
    const stale = snap.docs.filter(
      (d) => d.data().status === 'ringing' && now - toMillis(d.data().createdAt) > RING_TIMEOUT_MS
    );
    if (stale.length) {
      const batch = db.batch();
      stale.forEach((d) => batch.update(d.ref, { status: 'missed', endedAt: FieldValue.serverTimestamp() }));
      await batch.commit();
    }
    const staleIds = new Set(stale.map((d) => d.id));
    res.json(
      snap.docs.map((d) =>
        callOut(d.id, staleIds.has(d.id) ? { ...d.data(), status: 'missed' } : d.data(), uid)
      )
    );
  })
);

export default router;
