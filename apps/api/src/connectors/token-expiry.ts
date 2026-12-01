import type { PanelConnectionView } from '@madp/contracts';

type TokenExpiry = PanelConnectionView['syncToken']['expiry'];

/** Reads a JWT's `exp` without trusting it; the panel still decides. Never returns any other claim. */
export function tokenExpiry(token: string): TokenExpiry {
  const parts = token.split('.');
  if (parts.length !== 3) return { kind: 'unknown' };
  try {
    const payload = JSON.parse(Buffer.from(parts[1]!, 'base64url').toString('utf8')) as { exp?: unknown };
    if (payload === null || typeof payload !== 'object') return { kind: 'unknown' };
    if (payload.exp === undefined) return { kind: 'never' };
    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) return { kind: 'unknown' };
    return { kind: 'date', at: new Date(payload.exp * 1000).toISOString() };
  } catch {
    return { kind: 'unknown' };
  }
}
