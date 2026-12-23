import {
  ALL,
  Message,
  buildChatRows,
  initials,
  isGhost,
  mergePending,
  receiptFor,
  summarizeReactions,
  typingLabel,
} from '../src/lib/chat';

const msg = (over: Partial<Message>): Message => ({
  id: 'm',
  text: 'hi',
  type: 'text',
  senderId: 'me',
  visibleTo: [ALL],
  createdAt: new Date(2026, 11, 23, 10, 0).getTime(),
  ...over,
});

describe('receiptFor', () => {
  const sentAt = new Date(2026, 11, 23, 10, 0).getTime();
  const members = (annRead: number, bobRead: number) => [
    { uid: 'me', lastReadAt: sentAt },
    { uid: 'ann', lastReadAt: annRead },
    { uid: 'bob', lastReadAt: bobRead },
  ];

  it('is pending or failed while sending', () => {
    expect(receiptFor(msg({ pending: true }), members(0, 0), 'me')).toBe('pending');
    expect(receiptFor(msg({ failed: true }), members(0, 0), 'me')).toBe('failed');
  });

  it('turns blue only when everyone who can see it has read it', () => {
    expect(receiptFor(msg({}), members(sentAt + 1, 0), 'me')).toBe('sent');
    expect(receiptFor(msg({}), members(sentAt + 1, sentAt + 5), 'me')).toBe('read');
  });

  it('only waits for Ghost Mode recipients', () => {
    const ghost = msg({ visibleTo: ['me', 'ann'] });
    expect(receiptFor(ghost, members(sentAt + 1, 0), 'me')).toBe('read');
    expect(isGhost(ghost)).toBe(true);
    expect(isGhost(msg({}))).toBe(false);
  });
});

describe('summarizeReactions', () => {
  it('counts each emoji and marks mine', () => {
    expect(summarizeReactions({ me: '👍', ann: '👍', bob: '😂' }, 'me')).toEqual([
      { emoji: '👍', count: 2, mine: true },
      { emoji: '😂', count: 1, mine: false },
    ]);
    expect(summarizeReactions(undefined, 'me')).toEqual([]);
  });
});

describe('buildChatRows', () => {
  it('adds a separator for each day and shows names on the first of a run', () => {
    const rows = buildChatRows([
      msg({ id: '1', senderId: 'ann', createdAt: new Date(2026, 11, 22, 9).getTime() }),
      msg({ id: '2', senderId: 'ann', createdAt: new Date(2026, 11, 22, 9, 1).getTime() }),
      msg({ id: '3', senderId: 'bob', createdAt: new Date(2026, 11, 23, 9).getTime() }),
    ]);
    expect(rows.map((r) => r.kind)).toEqual(['day', 'message', 'message', 'day', 'message']);
    const shown = rows.filter((r) => r.kind === 'message').map((r: any) => r.showName);
    expect(shown).toEqual([true, false, true]);
  });
});

describe('mergePending', () => {
  it('drops a pending message once the server copy arrives', () => {
    const server = [msg({ id: 's1' })];
    const pending = [msg({ id: 'local-1', pending: true }), { ...msg({ id: 'local-2', pending: true }), serverId: 's1' }];
    expect(mergePending(server, pending).map((m) => m.id)).toEqual(['s1', 'local-1']);
  });
});

describe('typingLabel', () => {
  const now = Date.now();
  it('names who is typing, ignoring me and stale entries', () => {
    const docs = [
      { uid: 'me', typing: true, updatedAt: now, name: 'Me' },
      { uid: 'ann', typing: true, updatedAt: now, name: 'Ann Lee' },
      { uid: 'bob', typing: true, updatedAt: now - 60000, name: 'Bob' },
    ];
    expect(typingLabel(docs, 'me', true, now)).toBe('Ann is typing…');
    expect(typingLabel(docs, 'me', false, now)).toBe('typing…');
    expect(typingLabel([...docs, { uid: 'cy', typing: true, updatedAt: now, name: 'Cy' }], 'me', true, now)).toBe(
      'Ann and Cy are typing…'
    );
    expect(typingLabel([], 'me', true, now)).toBeNull();
  });
});

describe('initials', () => {
  it('uses up to two letters', () => {
    expect(initials('Amos Nabasa Quety')).toBe('AN');
    expect(initials('bob')).toBe('B');
    expect(initials('')).toBe('?');
  });
});
