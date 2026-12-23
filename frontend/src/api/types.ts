import type { TimeLike } from '../lib/time';

export interface Profile {
  uid: string;
  name: string;
  about: string;
  avatarUrl: string | null;
  lastSeen?: TimeLike;
  email?: string;
}

export interface ChatSummary {
  id: string;
  name: string;
  type: 'group' | 'direct';
  description?: string;
  avatarUrl?: string | null;
  memberUids: string[];
  admins: string[];
  ownerId?: string | null;
  otherUid?: string | null;
  participantNames?: Record<string, string>;
  lastMessage?: {
    id?: string;
    text: string;
    type?: string;
    senderId?: string;
    senderName?: string;
    createdAt?: TimeLike;
  } | null;
  unreadCount: number;
  updatedAt?: TimeLike;
  createdAt?: TimeLike;
}

export interface GroupMember extends Profile {
  role: 'admin' | 'member';
  lastReadAt?: TimeLike;
}

export interface StatusItem {
  id: string;
  userId: string;
  type: 'text' | 'image';
  text: string;
  backgroundColor: string;
  mediaUrl: string | null;
  createdAt: string;
  expiresAt: string;
  viewed: boolean;
  viewCount?: number;
}

export interface StatusFeed {
  mine: StatusItem[];
  people: { user: Profile; statuses: StatusItem[]; allViewed: boolean; latestAt: string }[];
}

export type CallStatus = 'ringing' | 'accepted' | 'declined' | 'missed' | 'ended';

export interface CallRecord {
  id: string;
  type: 'voice' | 'video';
  status: CallStatus;
  direction: 'incoming' | 'outgoing';
  callerId: string;
  callerName: string;
  recipientId: string;
  recipientName: string;
  otherUid: string;
  otherName: string;
  durationSeconds: number | null;
  createdAt: TimeLike;
  answeredAt?: TimeLike;
  endedAt?: TimeLike;
}
