import type { AboutYouLockProfile, AboutYouLockSegment, AboutYouView } from '@madp/contracts';

/**
 * The About You lock as members get it, from the profiles' primary flags.
 *
 * All three panels keep surveys and the other profiles closed until a member's primary profiles are complete:
 * - MFR: profiles flagged isPrimary win; only a segment with no flag uses the About You list (api/app/member/aboutYou.js).
 * - T2O and MHO: Profile.primary, and a profile without the flag is primary when its slug (T2O) or name (MHO) is one of
 *   the defaults. Their admin list reports an unset flag as false, so before a first save from MADP the default names
 *   are shown. A save writes the flag on every live profile of the segment, so afterwards the view is exact.
 * GET /admin/profiles sends the flag as `isPrimary` on all three.
 */
export interface PanelProfile {
  id: string;
  slug: string;
  name?: string;
  category?: string | null;
  sortOrder?: number;
  isActive?: boolean;
  isPrimary?: boolean;
}

/** One key per segment however a panel spells it ("care giver", "Caregiver"). */
export const segmentKey = (c: unknown) =>
  String(c ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
const low = (s: unknown) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/** The panels' built-in primary profiles (T2O by slug, MHO by name, MFR's default groups). */
const DEFAULT_SLUGS = new Set([
  'basic',
  'teen-basic',
  'educational',
  'education',
  'teen-education',
  'professional',
  'financial',
  'finance',
  'banking-financial-services',
]);
const DEFAULT_NAMES = new Set([
  'basic profile',
  'financial profile',
  'educational profile',
  'professional profile',
  'screener',
]);
const isDefault = (p: PanelProfile) => DEFAULT_SLUGS.has(low(p.slug)) || DEFAULT_NAMES.has(low(p.name));

const live = (p: PanelProfile) => p.isActive !== false;
const view = (p: PanelProfile): AboutYouLockProfile => ({
  id: p.id,
  slug: p.slug,
  name: p.name || p.slug,
  isPrimary: p.isPrimary === true,
});

/**
 * One card per segment. `list` is MFR's About You answer (null on a panel without that route): it only counts for a
 * segment where no profile is flagged.
 */
export function lockSegments(profiles: PanelProfile[], list: AboutYouView | null): AboutYouLockSegment[] {
  const by = new Map<string, PanelProfile[]>();
  for (const p of profiles) {
    if (!live(p)) continue;
    const k = segmentKey(p.category);
    if (!by.has(k)) by.set(k, []);
    by.get(k)!.push(p);
  }
  const out: AboutYouLockSegment[] = [];
  for (const [key, rows] of by) {
    rows.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    const category = String(rows[0]!.category ?? '').trim();
    let source: AboutYouLockSegment['source'];
    let first: PanelProfile[];
    const flagged = rows.filter((p) => p.isPrimary === true);
    if (!key) {
      // no member has an empty segment, so these profiles lock nothing and nobody sees them
      source = 'none';
      first = [];
    } else if (flagged.length) {
      source = 'primary';
      first = flagged;
    } else {
      const cat = list?.categories.find((c) => segmentKey(c.category) === key);
      if (cat) {
        source = 'list';
        const want = new Set(cat.aboutYou.map((x) => x.slug));
        first = rows.filter((p) => want.has(p.slug));
      } else {
        source = 'default';
        first = rows.filter(isDefault);
      }
    }
    out.push({
      key,
      category,
      source,
      first: first.map(view),
      profiles: rows.map(view),
      locked: source === 'none' ? 0 : rows.length - first.length,
    });
  }
  // named segments first, by name; the one without a segment last
  return out.sort((a, b) => (!a.key ? 1 : !b.key ? -1 : a.key.localeCompare(b.key)));
}

/**
 * The flag writes that make exactly `ids` the segment's primary profiles. Every live profile of the segment is written,
 * including ones already reported false: on T2O and MHO "false" may be an unset flag that still counts as primary.
 */
export function primaryWrites(
  profiles: PanelProfile[],
  category: string,
  ids: string[],
): { writes: { id: string; slug: string; isPrimary: boolean }[] } | { error: string } {
  const key = segmentKey(category);
  if (!key) return { error: 'Pick a segment' };
  const rows = profiles.filter((p) => live(p) && segmentKey(p.category) === key);
  if (!rows.length) return { error: `No live profile in segment "${category}"` };
  const want = new Set(ids);
  const unknown = ids.filter((id) => !rows.some((p) => p.id === id));
  if (unknown.length) return { error: `Not a live profile of this segment: ${unknown.join(', ')}` };
  if (!want.size) return { error: 'Tick at least one profile' };
  return { writes: rows.map((p) => ({ id: p.id, slug: p.slug, isPrimary: want.has(p.id) })) };
}
