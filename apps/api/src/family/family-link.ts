import { createHmac, timingSafeEqual } from 'node:crypto';

/** `parent`: surveys of the parent's own. `teen`: the surveys for their teen, which MADP mails the parent about. */
export type FamilyLinkKind = 'parent' | 'teen';

/**
 * The signed link in a mail to a parent: their own yes or no to surveys, or stopping the ones for a teen. Its own
 * signature, so a member's unsubscribe link can't be turned into one and the other way round.
 */
export function familyToken(key: string, kind: FamilyLinkKind, membership: string): string {
  return `${kind === 'parent' ? 'p' : 't'}.${membership}.${sign(key, kind, membership)}`;
}

export function readFamilyToken(
  key: string,
  token: string,
): { kind: FamilyLinkKind; membership: string } | null {
  const m = /^([pt])\.([0-9a-f-]{36})\.([A-Za-z0-9_-]{20,64})$/.exec(token.trim());
  if (!m) return null;
  const kind = m[1] === 'p' ? 'parent' : 'teen';
  const want = Buffer.from(sign(key, kind, m[2]!));
  const got = Buffer.from(m[3]!);
  return want.length === got.length && timingSafeEqual(want, got) ? { kind, membership: m[2]! } : null;
}

export const familyUrl = (origin: string, key: string, kind: FamilyLinkKind, membership: string) =>
  `${origin}/api/v1/mail/parent-surveys?t=${encodeURIComponent(familyToken(key, kind, membership))}`;

const sign = (key: string, kind: FamilyLinkKind, membership: string) =>
  createHmac('sha256', key).update(`parent-surveys:${kind}:${membership}`).digest('base64url').slice(0, 32);
