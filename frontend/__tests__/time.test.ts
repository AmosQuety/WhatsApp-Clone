import {
  formatChatTime,
  formatDayLabel,
  formatDuration,
  formatLastSeen,
  formatRelative,
  sameDay,
  toDate,
  toMillis,
} from '../src/lib/time';

// Wednesday 23 Dec 2026, 15:30 local time
const now = new Date(2026, 11, 23, 15, 30, 0);

describe('toDate', () => {
  it('reads Firestore timestamps, ISO strings, numbers and Dates', () => {
    const d = new Date(2026, 0, 1, 10, 0);
    expect(toDate({ toDate: () => d })).toBe(d);
    expect(toMillis({ seconds: 100 })).toBe(100000);
    expect(toDate(d.toISOString())?.getTime()).toBe(d.getTime());
    expect(toDate(5)?.getTime()).toBe(5);
    expect(toDate(null)).toBeNull();
    expect(toDate('not a date')).toBeNull();
  });
});

describe('chat list times', () => {
  it('shows a clock today, Yesterday, a weekday this week, then the date', () => {
    expect(formatChatTime(new Date(2026, 11, 23, 9, 5), now)).toBe('09:05');
    expect(formatChatTime(new Date(2026, 11, 22, 23, 59), now)).toBe('Yesterday');
    expect(formatChatTime(new Date(2026, 11, 19, 12, 0), now)).toBe('Saturday');
    expect(formatChatTime(new Date(2026, 10, 2, 12, 0), now)).toBe('02/11/2026');
    expect(formatChatTime(null, now)).toBe('');
  });

  it('labels day separators', () => {
    expect(formatDayLabel(new Date(2026, 11, 23, 1, 0), now)).toBe('Today');
    expect(formatDayLabel(new Date(2026, 11, 22, 1, 0), now)).toBe('Yesterday');
    expect(sameDay(new Date(2026, 11, 23, 1), new Date(2026, 11, 23, 23))).toBe(true);
    expect(sameDay(new Date(2026, 11, 23, 1), new Date(2026, 11, 22, 23))).toBe(false);
  });
});

describe('durations and presence', () => {
  it('formats call durations', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatDuration(null)).toBe('0:00');
  });

  it('says online, then last seen', () => {
    expect(formatLastSeen(new Date(now.getTime() - 30 * 1000), now)).toBe('online');
    expect(formatLastSeen(new Date(2026, 11, 23, 14, 5), now)).toBe('last seen today at 14:05');
    expect(formatLastSeen(new Date(2026, 11, 22, 8, 0), now)).toBe('last seen yesterday at 08:00');
    expect(formatLastSeen(new Date(2026, 11, 1, 8, 0), now)).toBe('last seen 01/12/2026');
  });

  it('formats relative times for status updates', () => {
    expect(formatRelative(new Date(now.getTime() - 20 * 1000), now)).toBe('Just now');
    expect(formatRelative(new Date(now.getTime() - 5 * 60 * 1000), now)).toBe('5 minutes ago');
    expect(formatRelative(new Date(2026, 11, 23, 9, 0), now)).toBe('Today, 09:00');
    expect(formatRelative(new Date(2026, 11, 22, 9, 0), now)).toBe('Yesterday, 09:00');
  });
});
