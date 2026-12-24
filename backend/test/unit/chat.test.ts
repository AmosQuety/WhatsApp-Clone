import {
  ALL,
  canSee,
  directChatId,
  isStatusActive,
  nextCallStatus,
  previewText,
  recipientsOf,
  resolveVisibleTo,
  safeFileName,
} from '../../src/lib/chat';

describe('resolveVisibleTo', () => {
  const members = ['me', 'ann', 'bob'];

  it('treats a missing or empty list as everyone', () => {
    expect(resolveVisibleTo(undefined, 'me', members)).toEqual([ALL]);
    expect(resolveVisibleTo([], 'me', members)).toEqual([ALL]);
    expect(resolveVisibleTo(['ann', ALL], 'me', members)).toEqual([ALL]);
  });

  it('always lets the sender see their own Ghost Mode message', () => {
    expect(resolveVisibleTo(['ann'], 'me', members)).toEqual(['me', 'ann']);
  });

  it('removes duplicates', () => {
    expect(resolveVisibleTo(['ann', 'ann', 'me'], 'me', members)).toEqual(['me', 'ann']);
  });

  it('rejects recipients outside the chat', () => {
    expect(() => resolveVisibleTo(['stranger'], 'me', members)).toThrow(/member/);
  });
});

describe('canSee / recipientsOf', () => {
  it('works for public and ghost messages', () => {
    expect(canSee([ALL], 'x')).toBe(true);
    expect(canSee(['me', 'ann'], 'ann')).toBe(true);
    expect(canSee(['me', 'ann'], 'bob')).toBe(false);
    expect(canSee(undefined, 'bob')).toBe(false);
    expect(recipientsOf([ALL], 'me', ['me', 'ann', 'bob'])).toEqual(['ann', 'bob']);
    expect(recipientsOf(['me', 'ann'], 'me', ['me', 'ann', 'bob'])).toEqual(['ann']);
  });
});

describe('previewText', () => {
  it('describes photos and trims long text', () => {
    expect(previewText('image', '')).toBe('📷 Photo');
    expect(previewText('image', 'look')).toBe('📷 look');
    expect(previewText('text', '  hi\n there ')).toBe('hi there');
    expect(previewText('text', 'a'.repeat(200))).toHaveLength(120);
  });
});

describe('directChatId', () => {
  it('is the same whoever starts the chat', () => {
    expect(directChatId('b', 'a')).toBe(directChatId('a', 'b'));
    expect(directChatId('a', 'b')).toBe('dm_a_b');
  });
});

describe('isStatusActive', () => {
  it('expires statuses after their expiry time', () => {
    expect(isStatusActive(2000, 1000)).toBe(true);
    expect(isStatusActive(1000, 1000)).toBe(false);
  });
});

describe('safeFileName', () => {
  it('keeps the extension and strips path and odd characters', () => {
    const name = safeFileName('../../etc/my photo!.PNG');
    expect(name).toMatch(/^\d+-my-photo\.png$/);
    expect(safeFileName(undefined)).toMatch(/^\d+-file\.jpg$/);
  });
});

describe('nextCallStatus', () => {
  it('follows the ringing → accepted → ended path', () => {
    expect(nextCallStatus('ringing', 'accept', 'recipient')).toBe('accepted');
    expect(nextCallStatus('accepted', 'end', 'caller')).toBe('ended');
    expect(nextCallStatus('accepted', 'end', 'recipient')).toBe('ended');
  });

  it('handles declines, cancels and timeouts', () => {
    expect(nextCallStatus('ringing', 'decline', 'recipient')).toBe('declined');
    expect(nextCallStatus('ringing', 'cancel', 'caller')).toBe('missed');
    expect(nextCallStatus('ringing', 'timeout', 'caller')).toBe('missed');
  });

  it('refuses moves that make no sense', () => {
    expect(() => nextCallStatus('ringing', 'accept', 'caller')).toThrow();
    expect(() => nextCallStatus('ended', 'end', 'caller')).toThrow();
    expect(() => nextCallStatus('declined', 'accept', 'recipient')).toThrow();
  });
});
