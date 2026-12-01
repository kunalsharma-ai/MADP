import { describe, expect, it } from 'vitest';
import { tokenExpiry } from '../src/connectors/token-expiry.js';

const jwt = (payload: object) =>
  ['e30', Buffer.from(JSON.stringify(payload)).toString('base64url'), 'sig'].join('.');

describe('tokenExpiry', () => {
  it('reads the exp of a JWT', () => {
    expect(tokenExpiry(jwt({ exp: 1_800_000_000 }))).toEqual({
      kind: 'date',
      at: new Date(1_800_000_000_000).toISOString(),
    });
  });
  it('treats a JWT without exp as never expiring', () => {
    expect(tokenExpiry(jwt({ sub: 'app' }))).toEqual({ kind: 'never' });
  });
  it('leaves opaque or broken tokens to the panel', () => {
    expect(tokenExpiry('opaque-token')).toEqual({ kind: 'unknown' });
    expect(tokenExpiry('a.!!!.c')).toEqual({ kind: 'unknown' });
    expect(tokenExpiry(jwt({ exp: 'soon' }))).toEqual({ kind: 'unknown' });
  });
});
