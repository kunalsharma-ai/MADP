import type { MemberRow } from './shared';

export const SORT_COLUMNS = [
  'name',
  'memberId',
  'email',
  'phone',
  'segment',
  'country',
  'born',
  'gender',
  'age',
  'quality',
  'status',
  'marketing',
  'signedUp',
  'lastActivity',
] as const;
export type SortColumn = (typeof SORT_COLUMNS)[number];
export type SortDir = 'asc' | 'desc';

const value = (m: MemberRow, c: SortColumn): string | number | null => {
  switch (c) {
    case 'name':
      return m.name?.toLowerCase() || null;
    case 'memberId':
      return m.memberId ?? m.id;
    case 'email':
      return m.email?.toLowerCase() ?? null;
    case 'phone':
      return m.phone ?? null;
    case 'segment':
      return m.category;
    case 'country':
      return m.country;
    case 'born':
      return m.birthYear;
    case 'gender':
      return m.gender ?? null;
    case 'age':
      return m.age ?? null;
    case 'quality':
      return m.qualityScore;
    case 'status':
      return m.status;
    case 'marketing':
      return !m.marketingOptIn?.asked ? 0 : m.marketingOptIn.granted ? 2 : 1;
    case 'signedUp':
      return m.signedUpAt ? Date.parse(m.signedUpAt) : null;
    case 'lastActivity':
      return m.lastActivityAt ? Date.parse(m.lastActivityAt) : null;
  }
};

/** Sorts the rows on screen. Used while the panel does not sort the whole list itself. Empty values go last. */
export function sortPage(rows: MemberRow[], c: SortColumn, dir: SortDir): MemberRow[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = value(a, c);
    const y = value(b, c);
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * sign;
    return String(x).localeCompare(String(y)) * sign;
  });
}
