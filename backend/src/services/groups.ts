import { db } from '../config/firebase';
import { AppError } from '../utils/errors';

export interface GroupDoc {
  name: string;
  type: 'group' | 'direct';
  description?: string;
  ownerId?: string;
  admins?: string[];
  memberUids: string[];
  participantNames?: Record<string, string>;
  unreadCounts?: Record<string, number>;
  lastMessage?: any;
  createdAt?: any;
  updatedAt?: any;
}

export const groupRef = (groupId: string) => db.collection('groups').doc(groupId);

/** Loads a chat and checks that `uid` is in it. 404 if missing, 403 if not a member. */
export async function requireMember(groupId: string, uid: string) {
  const ref = groupRef(groupId);
  const snap = await ref.get();
  if (!snap.exists) throw new AppError('Chat not found', 404);
  const group = snap.data() as GroupDoc;
  if (!(group.memberUids || []).includes(uid)) {
    throw new AppError('You are not a member of this chat', 403);
  }
  return { ref, group };
}

export async function requireAdmin(groupId: string, uid: string) {
  const result = await requireMember(groupId, uid);
  if (result.group.type !== 'group') throw new AppError('Only groups have admins', 400);
  if (!(result.group.admins || []).includes(uid)) {
    throw new AppError('Only group admins can do that', 403);
  }
  return result;
}

/** Fetches user profiles by uid. Missing users are left out of the map. */
export async function getUsers(uids: string[]) {
  const unique = Array.from(new Set(uids)).filter(Boolean);
  const map = new Map<string, any>();
  if (!unique.length) return map;
  const refs = unique.map((uid) => db.collection('users').doc(uid));
  const snaps = await db.getAll(...refs);
  for (const snap of snaps) {
    if (snap.exists) map.set(snap.id, snap.data());
  }
  return map;
}

export function publicProfile(uid: string, data: any) {
  return {
    uid,
    name: data?.name || 'Unknown user',
    about: data?.about || '',
    avatarUrl: data?.avatarUrl || null,
    lastSeen: data?.lastSeen || null,
  };
}
