/**
 * Teen Panel text that must not crash on a panel's shape. Panels fill a guardian's relation and a teen's name only
 * when they hold them: T2O sends `relation: null` for a guardian who gave none, and "" for a teen with no first name
 * (Kunal, 7 Dec 2026: the whole Teen Panel screen failed on T2O because of one such guardian).
 */
export interface GuardianLike {
  relation?: string | null;
  email?: string | null;
}

/** "step parent · a***@x.com" for the Teens table, or a dash when the panel has no guardian on file. */
export function guardianLine(g: GuardianLike | null | undefined): string {
  if (!g) return '—';
  const relation = (g.relation ?? '').replaceAll('_', ' ').trim() || 'guardian';
  return g.email ? `${relation} · ${g.email}` : relation;
}

/** The teen's short name, or a neutral label when the panel sent none. */
export function teenName(name: string | null | undefined): string {
  return name?.trim() || 'Teen member';
}
