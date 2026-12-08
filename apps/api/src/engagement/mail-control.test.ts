import { describe, expect, it } from 'vitest';
import { readUnsubscribeToken, unsubscribeToken } from './mail-control.js';

describe('unsubscribe token', () => {
  const key = 'test-hash-key-0123456789';
  const id = '6b09acf9-35a9-416f-9404-94fea5000001';

  it('round-trips the membership id', () => {
    expect(readUnsubscribeToken(key, unsubscribeToken(key, id))).toBe(id);
  });

  it('refuses a changed id, a changed signature, another key and junk', () => {
    const t = unsubscribeToken(key, id);
    const other = '6b09acf9-35a9-416f-9404-94fea5000002';
    expect(readUnsubscribeToken(key, `${other}.${t.split('.')[1]}`)).toBeNull();
    expect(readUnsubscribeToken(key, `${t.slice(0, -1)}${t.endsWith('A') ? 'B' : 'A'}`)).toBeNull();
    expect(readUnsubscribeToken('another-key-0123456789', t)).toBeNull();
    expect(readUnsubscribeToken(key, 'nope')).toBeNull();
    expect(readUnsubscribeToken(key, '')).toBeNull();
  });
});
