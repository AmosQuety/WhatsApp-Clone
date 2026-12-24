import { Router } from 'express';
import { z } from 'zod';
import { db, FieldValue } from '../config/firebase';
import { verifyToken, AuthRequest } from '../middleware/auth';
import { asyncHandler, AppError, parse } from '../utils/errors';
import { getUsers, groupRef, publicProfile, requireAdmin, requireMember } from '../services/groups';
import { directChatId, ALL } from '../lib/chat';
import { serialize } from '../lib/serialize';

const router = Router();

const MAX_GROUP_SIZE = 256;

function chatSummary(id: string, data: any, viewerUid: string) {
  const other = data.type === 'direct' ? (data.memberUids || []).find((u: string) => u !== viewerUid) : null;
  return serialize({
    id,
    name: data.type === 'direct' ? data.participantNames?.[other] || data.name : data.name,
    type: data.type,
    description: data.description || '',
    avatarUrl: data.avatarUrl || null,
    memberUids: data.memberUids || [],
    admins: data.admins || [],
    ownerId: data.ownerId || null,
    otherUid: other,
    participantNames: data.participantNames || {},
    lastMessage: data.lastMessage || null,
    unreadCount: data.unreadCounts?.[viewerUid] || 0,
    createdAt: data.createdAt || null,
    updatedAt: data.updatedAt || null,
  });
}

/** Every chat (direct and group) the user is in, newest activity first. */
router.get(
  '/groups/my',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const snap = await db.collection('groups').where('memberUids', 'array-contains', uid).get();
    const chats = snap.docs.map((d) => chatSummary(d.id, d.data(), uid)) as any[];
    chats.sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0));
    res.json(chats);
  })
);

const directSchema = z.object({ recipientUid: z.string().min(1, 'Recipient UID is required') });

/** Opens the 1:1 chat with someone, creating it the first time. */
router.post(
  '/chats/direct',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const { recipientUid } = parse(directSchema, req.body);
    const me = req.user!;
    if (recipientUid === me.uid) throw new AppError("You can't start a chat with yourself", 400);

    const users = await getUsers([me.uid, recipientUid]);
    if (!users.has(recipientUid)) throw new AppError('That user does not exist', 404);

    const id = directChatId(me.uid, recipientUid);
    const ref = groupRef(id);
    const created = await db.runTransaction(async (tx) => {
      const existing = await tx.get(ref);
      if (existing.exists) return false;
      const myName = users.get(me.uid)?.name || me.name || 'Prism user';
      const theirName = users.get(recipientUid)?.name || 'Prism user';
      tx.set(ref, {
        name: `${myName} & ${theirName}`,
        type: 'direct',
        memberUids: [me.uid, recipientUid],
        participantNames: { [me.uid]: myName, [recipientUid]: theirName },
        unreadCounts: { [me.uid]: 0, [recipientUid]: 0 },
        lastMessage: null,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      for (const uid of [me.uid, recipientUid]) {
        tx.set(ref.collection('members').doc(uid), {
          uid,
          role: 'member',
          joinedAt: FieldValue.serverTimestamp(),
          lastReadAt: FieldValue.serverTimestamp(),
        });
      }
      return true;
    });

    res.status(created ? 201 : 200).json({ id });
  })
);

const createGroupSchema = z.object({
  name: z.string().trim().min(1, 'Group name is required').max(60),
  description: z.string().trim().max(500).optional(),
  members: z.array(z.string().min(1)).max(MAX_GROUP_SIZE - 1).optional(),
});

router.post(
  '/groups',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const body = parse(createGroupSchema, req.body);
    const me = req.user!;
    const requested = Array.from(new Set([me.uid, ...(body.members || [])]));
    const users = await getUsers(requested);
    const unknown = requested.filter((uid) => uid !== me.uid && !users.has(uid));
    if (unknown.length) throw new AppError(`Unknown user: ${unknown[0]}`, 400);

    const ref = db.collection('groups').doc();
    const myName = users.get(me.uid)?.name || me.name || 'Someone';
    const batch = db.batch();
    batch.set(ref, {
      name: body.name,
      description: body.description || '',
      type: 'group',
      ownerId: me.uid,
      admins: [me.uid],
      memberUids: requested,
      unreadCounts: Object.fromEntries(requested.map((u) => [u, 0])),
      lastMessage: {
        text: `${myName} created the group`,
        type: 'system',
        senderId: 'system',
        createdAt: FieldValue.serverTimestamp(),
      },
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    batch.set(ref.collection('messages').doc(), {
      text: `${myName} created the group "${body.name}"`,
      type: 'system',
      senderId: 'system',
      visibleTo: [ALL],
      createdAt: FieldValue.serverTimestamp(),
    });
    for (const uid of requested) {
      batch.set(ref.collection('members').doc(uid), {
        uid,
        role: uid === me.uid ? 'admin' : 'member',
        joinedAt: FieldValue.serverTimestamp(),
        lastReadAt: FieldValue.serverTimestamp(),
      });
    }
    await batch.commit();
    res.status(201).json({ id: ref.id });
  })
);

router.get(
  '/groups/:groupId',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const { group } = await requireMember(req.params.groupId, req.user!.uid);
    res.json(chatSummary(req.params.groupId, group, req.user!.uid));
  })
);

const updateGroupSchema = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    description: z.string().trim().max(500).optional(),
    avatarUrl: z.string().url().nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

router.patch(
  '/groups/:groupId',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const body = parse(updateGroupSchema, req.body);
    const { ref } = await requireAdmin(req.params.groupId, req.user!.uid);
    const batch = db.batch();
    batch.update(ref, { ...body, updatedAt: FieldValue.serverTimestamp() });
    if (body.name) {
      batch.set(ref.collection('messages').doc(), {
        text: `${req.user!.name || 'An admin'} renamed the group to "${body.name}"`,
        type: 'system',
        senderId: 'system',
        visibleTo: [ALL],
        createdAt: FieldValue.serverTimestamp(),
      });
    }
    await batch.commit();
    const snap = await ref.get();
    res.json(chatSummary(ref.id, snap.data(), req.user!.uid));
  })
);

/** Members with their names, roles and when they last read the chat (for read receipts). */
router.get(
  '/groups/:groupId/members',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const { ref, group } = await requireMember(req.params.groupId, req.user!.uid);
    const [membersSnap, users] = await Promise.all([
      ref.collection('members').get(),
      getUsers(group.memberUids),
    ]);
    const admins = new Set(group.admins || []);
    const members = membersSnap.docs
      .filter((d) => group.memberUids.includes(d.id))
      .map((d) => ({
        ...publicProfile(d.id, users.get(d.id)),
        role: admins.has(d.id) ? 'admin' : 'member',
        lastReadAt: d.data().lastReadAt || null,
        joinedAt: d.data().joinedAt || null,
      }));
    res.json(serialize(members));
  })
);

const addMembersSchema = z.object({ uids: z.array(z.string().min(1)).min(1).max(50) });

router.post(
  '/groups/:groupId/members',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const { uids } = parse(addMembersSchema, req.body);
    const { ref, group } = await requireAdmin(req.params.groupId, req.user!.uid);
    const toAdd = Array.from(new Set(uids)).filter((u) => !group.memberUids.includes(u));
    if (!toAdd.length) return res.json({ added: [] });
    if (group.memberUids.length + toAdd.length > MAX_GROUP_SIZE) {
      throw new AppError(`Groups can have at most ${MAX_GROUP_SIZE} members`, 400);
    }
    const users = await getUsers(toAdd);
    const unknown = toAdd.filter((u) => !users.has(u));
    if (unknown.length) throw new AppError(`Unknown user: ${unknown[0]}`, 400);

    const batch = db.batch();
    batch.update(ref, {
      memberUids: FieldValue.arrayUnion(...toAdd),
      ...Object.fromEntries(toAdd.map((u) => [`unreadCounts.${u}`, 0])),
      updatedAt: FieldValue.serverTimestamp(),
    });
    for (const uid of toAdd) {
      batch.set(ref.collection('members').doc(uid), {
        uid,
        role: 'member',
        joinedAt: FieldValue.serverTimestamp(),
        lastReadAt: FieldValue.serverTimestamp(),
      });
    }
    const names = toAdd.map((u) => users.get(u)?.name || 'Someone').join(', ');
    batch.set(ref.collection('messages').doc(), {
      text: `${req.user!.name || 'An admin'} added ${names}`,
      type: 'system',
      senderId: 'system',
      visibleTo: [ALL],
      createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    res.status(201).json({ added: toAdd });
  })
);

/** Leave a group (your own uid) or, as an admin, remove someone else. */
router.delete(
  '/groups/:groupId/members/:uid',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const me = req.user!.uid;
    const target = req.params.uid;
    const { ref, group } = await requireMember(req.params.groupId, me);
    if (group.type !== 'group') throw new AppError("You can't leave a direct chat", 400);
    if (!group.memberUids.includes(target)) throw new AppError('That person is not in this group', 404);
    const leaving = target === me;
    if (!leaving && !(group.admins || []).includes(me)) {
      throw new AppError('Only group admins can remove people', 403);
    }

    const remaining = group.memberUids.filter((u) => u !== target);
    let admins = (group.admins || []).filter((u) => u !== target);
    // A group always keeps an admin while it has members.
    if (!admins.length && remaining.length) admins = [remaining[0]];

    const users = await getUsers([target]);
    const targetName = users.get(target)?.name || 'Someone';
    const batch = db.batch();
    batch.update(ref, {
      memberUids: FieldValue.arrayRemove(target),
      admins,
      ownerId: group.ownerId === target ? admins[0] || null : group.ownerId,
      [`unreadCounts.${target}`]: FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    batch.delete(ref.collection('members').doc(target));
    batch.set(ref.collection('messages').doc(), {
      text: leaving ? `${targetName} left` : `${req.user!.name || 'An admin'} removed ${targetName}`,
      type: 'system',
      senderId: 'system',
      visibleTo: [ALL],
      createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    res.json({ success: true });
  })
);

const adminSchema = z.object({ admin: z.boolean() });

router.post(
  '/groups/:groupId/members/:uid/admin',
  verifyToken,
  asyncHandler(async (req: AuthRequest, res) => {
    const { admin } = parse(adminSchema, req.body);
    const target = req.params.uid;
    const { ref, group } = await requireAdmin(req.params.groupId, req.user!.uid);
    if (!group.memberUids.includes(target)) throw new AppError('That person is not in this group', 404);
    const admins = new Set(group.admins || []);
    if (admin) admins.add(target);
    else admins.delete(target);
    if (!admins.size) throw new AppError('A group needs at least one admin', 400);
    await ref.update({ admins: Array.from(admins) });
    await ref.collection('members').doc(target).set({ role: admin ? 'admin' : 'member' }, { merge: true });
    res.json({ admins: Array.from(admins) });
  })
);

export default router;
