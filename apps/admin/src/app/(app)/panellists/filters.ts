import { AGE_BANDS, BUSINESS_FILTERS, type AgeBand, type BusinessFilter } from '@madp/contracts';
import type { PanellistIssue } from '@/lib/types';

/** The directory's filters, read from the address and written back to it, so a link opens the same view. */
export interface DirFilters {
  panel?: string;
  category?: string;
  country?: string;
  age?: AgeBand;
  verified?: 'true' | 'false';
  minor?: 'true';
  multi?: 'true';
  /** People with an approved (verified) or waiting social follow request on a panel. */
  social?: 'verified' | 'pending';
  /** Business website & company check (T2O/MFR): the auto result, or the admin's decision. */
  business?: BusinessFilter;
  membership?: 'active' | 'inactive' | 'deleted';
  guardian?: 'granted' | 'unknown' | 'denied' | 'withdrawn';
  issue?: PanellistIssue;
  q?: string;
  sort?: DirSort;
}

export const SORTS = ['id', 'newest', 'oldest_born', 'youngest_born', 'country'] as const;
export type DirSort = (typeof SORTS)[number];
export const ISSUES: PanellistIssue[] = [
  'under18_not_teen',
  'unverified_email',
  'no_location',
  'no_birth_year',
];

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const pick = <T extends string>(v: string | undefined, list: readonly T[]) =>
  v && (list as readonly string[]).includes(v) ? (v as T) : undefined;

export function readDirFilters(sp: SP, panelCodes: string[], segmentKeys: string[]): DirFilters {
  const country = one(sp.country)?.toLowerCase();
  const q = (one(sp.q) ?? one(sp.search))?.trim().slice(0, 200);
  return clean({
    panel: pick(one(sp.panel), panelCodes),
    category: pick(one(sp.category), segmentKeys),
    country: country && /^[a-z]{2}$/.test(country) ? country : undefined,
    age: pick(one(sp.age), AGE_BANDS),
    verified: pick(one(sp.verified), ['true', 'false'] as const),
    minor: pick(one(sp.minor), ['true'] as const),
    multi: pick(one(sp.multi), ['true'] as const),
    social: pick(one(sp.social), ['verified', 'pending'] as const),
    business: pick(one(sp.business), BUSINESS_FILTERS),
    membership: pick(one(sp.membership), ['active', 'inactive', 'deleted'] as const),
    guardian: pick(one(sp.guardian), ['granted', 'unknown', 'denied', 'withdrawn'] as const),
    issue: pick(one(sp.issue), ISSUES),
    q: q || undefined,
    sort: pick(one(sp.sort), SORTS),
  });
}

export function clean(f: DirFilters): DirFilters {
  const out: DirFilters = {};
  for (const [k, v] of Object.entries(f))
    if (v !== undefined && v !== '' && !(k === 'sort' && v === 'id')) {
      (out as Record<string, string>)[k] = v;
    }
  return out;
}

export function dirQuery(f: DirFilters, extra: Record<string, string | number | undefined> = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(clean(f))) q.set(k, String(v));
  for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== '') q.set(k, String(v));
  return q.toString();
}
