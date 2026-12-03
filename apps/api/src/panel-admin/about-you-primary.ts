import type { AboutYouView } from '@madp/contracts';

/**
 * The About You lock and the primary flags.
 *
 * All three panels lock surveys and the other profiles until a member finishes the segment's primary profiles
 * (Profile.isPrimary on MFR, Profile.primary on T2O and MHO, both sent as `isPrimary` by GET /admin/profiles). On MFR
 * the About You list (GET/PUT /admin/about-you) only counts for a segment that has NO primary profile: as soon as one
 * profile of the segment is flagged, the flags win (MFR api/app/member/aboutYou.js aboutYouState). The flags were set
 * on 30 Nov 2026, so a list saved from MADP changed nothing for members. These helpers make the console show what the
 * panel really uses, and turn a saved list into the matching flags.
 */
export interface PanelProfile {
  id: string;
  slug: string;
  name?: string;
  category: string;
  sortOrder?: number;
  isActive?: boolean;
  isPrimary?: boolean;
}

const low = (s: unknown) =>
  String(s ?? '')
    .trim()
    .toLowerCase();
const live = (p: PanelProfile) => p.isActive !== false;
const byOrder = (a: PanelProfile, b: PanelProfile) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0);

/** Whether the panel reports the flag at all (an old panel without it keeps the list-only behaviour). */
export const reportsPrimary = (profiles: PanelProfile[]) =>
  profiles.some((p) => typeof p.isPrimary === 'boolean');

/** The view as members get it: a segment with live primary profiles locks with those (source 'primary'). */
export function withPrimary(view: AboutYouView, profiles: PanelProfile[]): AboutYouView {
  if (!reportsPrimary(profiles)) return view;
  return {
    ...view,
    categories: view.categories.map((c) => {
      const flagged = profiles
        .filter((p) => low(p.category) === low(c.category) && live(p) && p.isPrimary === true)
        .sort(byOrder);
      if (!flagged.length) return c;
      const slugs = new Set(flagged.map((p) => p.slug));
      return {
        ...c,
        source: 'primary' as const,
        aboutYou: flagged.map((p) => ({ slug: p.slug, name: p.name || p.slug })),
        locked: c.profiles.filter((p) => !slugs.has(p.slug)).length,
      };
    }),
  };
}

/**
 * The flag changes that make every segment lock with what the About You list picks for it (`view` is the panel's own
 * answer, before withPrimary). Live profiles only: a switched-off profile is never asked, so its flag is left alone.
 */
export function primaryChanges(
  view: AboutYouView,
  profiles: PanelProfile[],
): { id: string; slug: string; category: string; isPrimary: boolean }[] {
  if (!reportsPrimary(profiles)) return [];
  const out: { id: string; slug: string; category: string; isPrimary: boolean }[] = [];
  for (const c of view.categories) {
    const want = new Set(c.aboutYou.map((p) => p.slug));
    for (const p of profiles) {
      if (low(p.category) !== low(c.category) || !live(p)) continue;
      const should = want.has(p.slug);
      if ((p.isPrimary === true) !== should)
        out.push({ id: p.id, slug: p.slug, category: p.category, isPrimary: should });
    }
  }
  return out;
}
