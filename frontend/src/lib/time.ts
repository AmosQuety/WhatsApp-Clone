/**
 * Date helpers. Firestore Timestamps, ISO strings, Dates and millis all work.
 */
export type TimeLike = { toDate?: () => Date; seconds?: number } | Date | string | number | null | undefined;

export function toDate(value: TimeLike): Date | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'number') return new Date(value);
  if (typeof value === 'string') {
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof value.toDate === 'function') return value.toDate();
  if (typeof value.seconds === 'number') return new Date(value.seconds * 1000);
  return null;
}

export function toMillis(value: TimeLike): number {
  return toDate(value)?.getTime() ?? 0;
}

const pad = (n: number) => String(n).padStart(2, '0');

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function daysBetween(a: Date, b: Date) {
  return Math.round((startOfDay(b) - startOfDay(a)) / 86400000);
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function formatClock(value: TimeLike): string {
  const d = toDate(value);
  if (!d) return '';
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDate(d: Date): string {
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** Chat list style: "14:05" today, "Yesterday", a weekday this week, else 23/12/2026. */
export function formatChatTime(value: TimeLike, now: Date = new Date()): string {
  const d = toDate(value);
  if (!d) return '';
  const days = daysBetween(d, now);
  if (days <= 0) return formatClock(d);
  if (days === 1) return 'Yesterday';
  if (days < 7) return WEEKDAYS[d.getDay()];
  return formatDate(d);
}

/** Day separators inside a chat: "Today", "Yesterday", a weekday, or the date. */
export function formatDayLabel(value: TimeLike, now: Date = new Date()): string {
  const d = toDate(value);
  if (!d) return '';
  const days = daysBetween(d, now);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return WEEKDAYS[d.getDay()];
  return formatDate(d);
}

export function sameDay(a: TimeLike, b: TimeLike): boolean {
  const da = toDate(a);
  const db = toDate(b);
  return !!da && !!db && startOfDay(da) === startOfDay(db);
}

/** 65 -> "1:05", 3725 -> "1:02:05". */
export function formatDuration(totalSeconds: number | null | undefined): string {
  const s = Math.max(0, Math.round(totalSeconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** "online" within 2 minutes, then "last seen today at 14:05" and so on. */
export function formatLastSeen(value: TimeLike, now: Date = new Date()): string {
  const d = toDate(value);
  if (!d) return '';
  if (now.getTime() - d.getTime() < 2 * 60 * 1000) return 'online';
  const days = daysBetween(d, now);
  if (days <= 0) return `last seen today at ${formatClock(d)}`;
  if (days === 1) return `last seen yesterday at ${formatClock(d)}`;
  return `last seen ${formatDate(d)}`;
}

/** "Just now", "5 minutes ago", "Today, 14:05", "Yesterday, 09:30". */
export function formatRelative(value: TimeLike, now: Date = new Date()): string {
  const d = toDate(value);
  if (!d) return '';
  const mins = Math.floor((now.getTime() - d.getTime()) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
  const days = daysBetween(d, now);
  if (days <= 0) return `Today, ${formatClock(d)}`;
  if (days === 1) return `Yesterday, ${formatClock(d)}`;
  return `${formatDate(d)}, ${formatClock(d)}`;
}
