import { TimeLike, sameDay, toMillis } from './time';

export const ALL = 'ALL';
export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

export interface Message {
  id: string;
  text: string;
  type: 'text' | 'image' | 'system' | string;
  mediaUrl?: string | null;
  replyTo?: { id: string; senderId: string; senderName: string | null; type: string; text: string } | null;
  senderId: string;
  senderName?: string | null;
  visibleTo: string[];
  reactions?: Record<string, string>;
  deleted?: boolean;
  createdAt: TimeLike;
  /** Only on messages still being sent from this phone. */
  pending?: boolean;
  failed?: boolean;
}

export interface Member {
  uid: string;
  lastReadAt?: TimeLike;
}

export type Receipt = 'pending' | 'failed' | 'sent' | 'read';

export function isGhost(message: Pick<Message, 'visibleTo'>): boolean {
  return !!message.visibleTo && !message.visibleTo.includes(ALL);
}

/**
 * The ticks on my own messages.
 * - pending: still sending (clock)
 * - sent: on the server (grey double tick)
 * - read: everyone who can see it has opened the chat since (blue double tick)
 */
export function receiptFor(message: Message, members: Member[], myUid: string): Receipt {
  if (message.failed) return 'failed';
  if (message.pending) return 'pending';
  const recipients = members.filter(
    (m) => m.uid !== myUid && (message.visibleTo.includes(ALL) || message.visibleTo.includes(m.uid))
  );
  if (!recipients.length) return 'sent';
  const sentAt = toMillis(message.createdAt);
  const allRead = recipients.every((m) => toMillis(m.lastReadAt) >= sentAt);
  return allRead ? 'read' : 'sent';
}

export interface ReactionCount {
  emoji: string;
  count: number;
  mine: boolean;
}

export function summarizeReactions(reactions: Record<string, string> | undefined, myUid: string): ReactionCount[] {
  const counts = new Map<string, ReactionCount>();
  for (const [uid, emoji] of Object.entries(reactions || {})) {
    const entry = counts.get(emoji) || { emoji, count: 0, mine: false };
    entry.count += 1;
    if (uid === myUid) entry.mine = true;
    counts.set(emoji, entry);
  }
  return Array.from(counts.values()).sort((a, b) => b.count - a.count || a.emoji.localeCompare(b.emoji));
}

export type ChatRow =
  | { kind: 'day'; key: string; at: TimeLike }
  | { kind: 'message'; key: string; message: Message; showName: boolean };

/**
 * Turns messages (oldest first) into list rows with a day separator wherever the
 * day changes. The sender's name shows on the first of a run of their messages.
 */
export function buildChatRows(messages: Message[]): ChatRow[] {
  const rows: ChatRow[] = [];
  let prev: Message | null = null;
  for (const m of messages) {
    if (!prev || !sameDay(prev.createdAt, m.createdAt)) {
      rows.push({ kind: 'day', key: `day-${m.id}`, at: m.createdAt || Date.now() });
      prev = null;
    }
    const showName = !prev || prev.senderId !== m.senderId || prev.type === 'system';
    rows.push({ kind: 'message', key: m.id, message: m, showName });
    prev = m;
  }
  return rows;
}

/** Puts unsent messages after the ones from the server, dropping any the server now has. */
export function mergePending(serverMessages: Message[], pending: (Message & { serverId?: string })[]): Message[] {
  const ids = new Set(serverMessages.map((m) => m.id));
  return [...serverMessages, ...pending.filter((p) => !(p.serverId && ids.has(p.serverId)))];
}

export interface TypingDoc {
  uid: string;
  name?: string;
  typing: boolean;
  updatedAt: TimeLike;
}

/** "typing…", "Ann is typing…", "Ann and Bob are typing…", "3 people are typing…". */
export function typingLabel(docs: TypingDoc[], myUid: string, isGroup: boolean, now = Date.now()): string | null {
  const active = docs.filter((d) => d.uid !== myUid && d.typing && now - toMillis(d.updatedAt) < 8000);
  if (!active.length) return null;
  if (!isGroup) return 'typing…';
  const names = active.map((d) => (d.name || 'Someone').split(' ')[0]);
  if (names.length === 1) return `${names[0]} is typing…`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
  return `${names.length} people are typing…`;
}

export function initials(name: string | null | undefined): string {
  const parts = (name || '?').trim().split(/\s+/).filter(Boolean);
  return (parts.slice(0, 2).map((p) => p[0]).join('') || '?').toUpperCase();
}
