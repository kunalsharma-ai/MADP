/** The first SampConnect screen kept ten screens in `?tab=`. Bookmarks and links from then still open the right one. */
export const OLD_TABS: Record<string, string> = {
  overview: '/connect/accounts',
  numbers: '/connect/active',
  people: '/connect/people',
  panels: '/connect/panels',
  profiles: '/connect/profiles',
  posts: '/connect/community-posts',
  jobs: '/connect/jobs',
  settings: '/connect/settings',
  reports: '/connect/reports',
  log: '/connect/log',
};

/** Where an old address goes, with its filters. Null when it is not one. */
export function fromOldTab(sp: Record<string, string | string[] | undefined>): string | null {
  const { tab, ...rest } = sp;
  if (typeof tab !== 'string' || !Object.hasOwn(OLD_TABS, tab)) return null;
  const q = new URLSearchParams(
    Object.entries(rest).filter((e): e is [string, string] => typeof e[1] === 'string'),
  ).toString();
  return OLD_TABS[tab] + (q ? `?${q}` : '');
}
