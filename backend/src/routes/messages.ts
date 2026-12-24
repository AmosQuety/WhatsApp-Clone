import { Router } from 'express';
import { z } from 'zod';
import { db, FieldValue, Timestamp } from '../config/firebase';
import { verifyToken, AuthRequest } from '../middleware/auth';
import { asyncHandler, AppError, parse } from '../utils/errors';
import { requireMember } from '../services/groups';
import { notifyUsers } from '../services/notify';
import {
  ALL,
  MAX_TEXT_LENGTH,
  canSee,
  previewText,
  recipientsOf,
  resolveVisibleTo,
} from '../lib/chat';
import { serialize } from '../lib/serialize';

const router = Router();

const sendSchema = z
  .object({
    text: z.string().max(MAX_TEXT_LENGTH).optional().default(''),
    type: z.enum(['text', 'image']).optional().default('text'),
    mediaUrl: z.string().url().nullable().optional(),
    visibleTo: z.array(z.string().min(1)).max(256).optional(),
    replyToId: z.string().min(1).nullable().optional(),
  })
  .refine((m) => m.text.trim().length > 0 || !!m.mediaUrl, {
    message: 'Message text or media is required',
  })
  .refine((m) => m.type !== 'image' || !!m.mediaUrl, { message: 'Image messages need a mediaUrl' });

function messageOut(id: string, data: any, viewerUid: string) {
  const reactions: Record<string, string> = data.reactions || {};
  return serialize({
    id,
    text: data.deleted ? '' : data.text || '',
    type: data.type || 'text',
    mediaUrl: data.deleted ? null : data.mediaUrl || null,
    replyTo: data.deleted ? null : data.replyTo || null,
    senderId: data.senderId,
    senderName: data.senderName || null,
    visibleTo: data.visibleTo || [ALL],
    reactions,
    myReaction: reactions[viewerUid] || null,
    deleted: !!data.deleted,
    createdAt: data.createdAt || null,
  });
}

router.post(
  '/groups/:groupId/messages',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const body = parse(sendSchema, req.body);
    const me = req.user!;
    const { ref, group } = await requireMember(req.params.groupId, me.uid);

    let visibleTo: string[];
    try {
      visibleTo = resolveVisibleTo(body.visibleTo, me.uid, group.memberUids);
    } catch (e: any) {
      throw new AppError(e.message, 400);
    }

    let replyTo: any = null;
    if (body.replyToId) {
      const replied = await ref.collection('messages').doc(body.replyToId).get();
      if (!replied.exists || !canSee(replied.data()!.visibleTo, me.uid)) {
        throw new AppError('The message you are replying to was not found', 404);
      }
      const r = replied.data()!;
      replyTo = {
        id: replied.id,
        senderId: r.senderId,
        senderName: r.senderName || null,
        type: r.type || 'text',
        text: r.deleted ? 'This message was deleted' : previewText(r.type, r.text),
      };
    }

    const senderName =
      group.type === 'direct' ? group.participantNames?.[me.uid] || me.name : me.name || 'Someone';
    const messageRef = ref.collection('messages').doc();
    const now = Timestamp.now();
    const messageData = {
      text: body.text.trim(),
      type: body.type,
      mediaUrl: body.mediaUrl || null,
      replyTo,
      senderId: me.uid,
      senderName: senderName || 'Someone',
      visibleTo,
      reactions: {},
      deleted: false,
      createdAt: now,
    };

    const recipients = recipientsOf(visibleTo, me.uid, group.memberUids);
    const isPublic = visibleTo.includes(ALL);
    const groupUpdate: Record<string, any> = {};
    for (const uid of recipients) groupUpdate[`unreadCounts.${uid}`] = FieldValue.increment(1);
    // Ghost Mode messages never show up in the chat list preview, so people
    // outside the chosen recipients can't tell what was said.
    if (isPublic) {
      groupUpdate.lastMessage = {
        id: messageRef.id,
        text: previewText(body.type, messageData.text),
        type: body.type,
        senderId: me.uid,
        senderName: messageData.senderName,
        createdAt: now,
      };
      groupUpdate.updatedAt = now;
    }

    // Sending a message also means you've read everything before it.
    groupUpdate[`unreadCounts.${me.uid}`] = 0;

    const batch = db.batch();
    batch.set(messageRef, messageData);
    batch.update(ref, groupUpdate);
    batch.set(ref.collection('members').doc(me.uid), { lastReadAt: now }, { merge: true });
    await batch.commit();

    void notifyUsers(
      recipients,
      {
        title: group.type === 'direct' ? messageData.senderName : `${messageData.senderName} in ${group.name}`,
        body: isPublic ? previewText(body.type, messageData.text) : '👻 Sent you a Ghost Mode message',
      },
      { groupId: ref.id, messageId: messageRef.id, type: body.type }
    );

    res.status(201).json(messageOut(messageRef.id, messageData, me.uid));
  })
);

const listSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
  before: z.string().datetime().optional(),
});

/** Messages the caller may see, newest last. Use `before` (ISO time) to load older ones. */
router.get(
  '/groups/:groupId/messages',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const { limit, before } = parse(listSchema, req.query);
    const uid = req.user!.uid;
    const { ref } = await requireMember(req.params.groupId, uid);
    let q = ref
      .collection('messages')
      .where('visibleTo', 'array-contains-any', [ALL, uid])
      .orderBy('createdAt', 'desc')
      .limit(limit);
    if (before) q = q.where('createdAt', '<', Timestamp.fromDate(new Date(before)));
    const snap = await q.get();
    const messages = snap.docs.map((d) => messageOut(d.id, d.data(), uid)).reverse();
    res.json(messages);
  })
);

/** Marks the chat as read: clears the unread badge and powers the blue ticks. */
router.post(
  '/groups/:groupId/read',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const { ref } = await requireMember(req.params.groupId, uid);
    const batch = db.batch();
    batch.set(ref.collection('members').doc(uid), { lastReadAt: FieldValue.serverTimestamp() }, { merge: true });
    batch.update(ref, { [`unreadCounts.${uid}`]: 0 });
    await batch.commit();
    res.json({ success: true });
  })
);

const reactSchema = z.object({
  emoji: z.string().min(1).max(16).nullable(),
});

/** Set your reaction on a message, or pass `emoji: null` to take it off. */
router.post(
  '/groups/:groupId/messages/:messageId/react',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const { emoji } = parse(reactSchema, req.body);
    const uid = req.user!.uid;
    const { ref } = await requireMember(req.params.groupId, uid);
    const msgRef = ref.collection('messages').doc(req.params.messageId);
    const msg = await msgRef.get();
    if (!msg.exists || !canSee(msg.data()!.visibleTo, uid)) throw new AppError('Message not found', 404);
    if (msg.data()!.deleted || msg.data()!.type === 'system') {
      throw new AppError("You can't react to this message", 400);
    }
    await msgRef.update({ [`reactions.${uid}`]: emoji === null ? FieldValue.delete() : emoji });
    res.json({ success: true });
  })
);

/** Delete for everyone. Only the sender can do it; the message stays as "deleted". */
router.delete(
  '/groups/:groupId/messages/:messageId',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const { ref, group } = await requireMember(req.params.groupId, uid);
    const msgRef = ref.collection('messages').doc(req.params.messageId);
    const msg = await msgRef.get();
    if (!msg.exists || !canSee(msg.data()!.visibleTo, uid)) throw new AppError('Message not found', 404);
    if (msg.data()!.senderId !== uid) throw new AppError('You can only delete your own messages', 403);

    const batch = db.batch();
    batch.update(msgRef, { deleted: true, text: '', mediaUrl: null, replyTo: null, reactions: {} });
    if (group.lastMessage?.id === msg.id) {
      batch.update(ref, { 'lastMessage.text': 'This message was deleted', 'lastMessage.type': 'deleted' });
    }
    await batch.commit();
    res.json({ success: true });
  })
);

export default router;
