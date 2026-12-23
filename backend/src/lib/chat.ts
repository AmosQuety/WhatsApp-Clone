/**
 * Pure chat helpers (no Firebase), shared by the routes and covered by unit tests.
 */

export const ALL = 'ALL';
export const STATUS_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_TEXT_LENGTH = 4096;

export type MessageType = 'text' | 'image' | 'system';

/**
 * Works out who may see a message.
 *
 * - No list, an empty list, or a list containing 'ALL' means everyone in the chat.
 * - Otherwise it is a Ghost Mode message: only the chosen members see it. The sender
 *   is always added, so they can read their own message back.
 *
 * Throws if a chosen recipient is not a member of the chat.
 */
export function resolveVisibleTo(
  requested: string[] | undefined | null,
  senderUid: string,
  memberUids: string[]
): string[] {
  if (!requested || requested.length === 0 || requested.includes(ALL)) {
    return [ALL];
  }
  const members = new Set(memberUids);
  const outsiders = requested.filter((uid) => !members.has(uid));
  if (outsiders.length) {
    throw new Error('Every Ghost Mode recipient must be a member of this chat');
  }
  return Array.from(new Set([senderUid, ...requested]));
}

export function canSee(visibleTo: string[] | undefined, uid: string): boolean {
  if (!visibleTo || visibleTo.length === 0) return false;
  return visibleTo.includes(ALL) || visibleTo.includes(uid);
}

/** The members (other than the sender) who will receive a message. */
export function recipientsOf(visibleTo: string[], senderUid: string, memberUids: string[]): string[] {
  return memberUids.filter((uid) => uid !== senderUid && canSee(visibleTo, uid));
}

export function previewText(type: MessageType | string, text: string | undefined): string {
  if (type === 'image') return text ? `📷 ${text}` : '📷 Photo';
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  return clean.length > 120 ? `${clean.slice(0, 117)}...` : clean;
}

/** Same id for the same pair of people, whoever starts the chat, so duplicates can't happen. */
export function directChatId(uidA: string, uidB: string): string {
  const [a, b] = [uidA, uidB].sort();
  return `dm_${a}_${b}`;
}

export function isStatusActive(expiresAtMs: number, nowMs = Date.now()): boolean {
  return expiresAtMs > nowMs;
}

/** Safe storage file name: keeps the extension, drops anything odd. */
export function safeFileName(original: string | undefined, fallbackExt = 'jpg'): string {
  const base = (original || '').split(/[\\/]/).pop() || '';
  const match = /\.([a-zA-Z0-9]{1,8})$/.exec(base);
  const ext = (match ? match[1] : fallbackExt).toLowerCase();
  const stem = base
    .replace(/\.[^.]*$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${Date.now()}-${stem || 'file'}.${ext}`;
}

export type CallStatus = 'ringing' | 'accepted' | 'declined' | 'missed' | 'ended';
export type CallAction = 'accept' | 'decline' | 'cancel' | 'timeout' | 'end';

/**
 * Call state machine. Returns the next status, or throws when the move isn't allowed.
 * - Only the person being called can accept or decline.
 * - The caller cancelling a ringing call, or nobody answering, makes it a missed call.
 * - Either side can end an accepted call.
 */
export function nextCallStatus(
  current: CallStatus,
  action: CallAction,
  actor: 'caller' | 'recipient'
): CallStatus {
  if (current === 'ringing') {
    if (action === 'accept' && actor === 'recipient') return 'accepted';
    if (action === 'decline' && actor === 'recipient') return 'declined';
    if (action === 'cancel' && actor === 'caller') return 'missed';
    if (action === 'timeout') return 'missed';
    if (action === 'end') return actor === 'caller' ? 'missed' : 'declined';
  }
  if (current === 'accepted' && action === 'end') return 'ended';
  throw new Error(`Can't ${action} a call that is ${current}`);
}
