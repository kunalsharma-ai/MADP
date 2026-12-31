import { describe, expect, it } from 'vitest';
import { SECTIONS, sectionForPath } from '@madp/contracts';
import { OLD_TABS, fromOldTab } from '../app/(app)/connect/old-links';
import { NAV, SAMPCONNECT, locate } from './nav';

const links = (g: (typeof NAV)[number]) =>
  g.items.flatMap((i) => [i, ...(i.tabs ?? [])].map((x) => ({ href: x.href, label: x.label })));
const ours = NAV.find((g) => g.label === SAMPCONNECT)!;

describe('the SampConnect section of the menu', () => {
  it('holds every SampConnect screen, and no other section has one', () => {
    const about = (x: { href: string; label: string }) =>
      /^\/(connect(-|\/|$)|library|languages|benefits)/.test(x.href) || /samp?.?connect/i.test(x.label);
    expect(
      NAV.filter((g) => g !== ours)
        .flatMap(links)
        .filter(about),
    ).toEqual([]);
    const known = new Set(links(ours).map((x) => x.href));
    expect(
      SECTIONS.filter((s) => s.group === SAMPCONNECT)
        .flatMap((s) => s.paths)
        .filter((p) => !known.has(p)),
    ).toEqual([]);
  });

  it('gives each screen rights listed under SampConnect in Users', () => {
    for (const { href } of links(ours)) expect(sectionForPath(href)?.group, href).toBe(SAMPCONNECT);
  });

  it('finds the entry and the tab of an address', () => {
    const at = (path: string) => {
      const f = locate(ours.items, path);
      return f && [f.item.label, f.tab?.label];
    };
    expect(at('/connect')).toEqual(['Overview', 'All of SampConnect']);
    expect(at('/connect/active')).toEqual(['Overview', 'Active accounts']);
    expect(at('/connect/people')).toEqual(['Members & access', 'People']);
    expect(at('/connect-access')).toEqual(['Members & access', 'Access & eligibility']);
    expect(at('/connect-duplicates')).toEqual(['Members & access', 'One account each']);
    expect(at('/connect-support/abc')).toEqual(['Messages & support', 'Support chats']);
    expect(at('/connect-grievances')).toEqual(['Safety', 'Complaints']);
    expect(at('/library/books/12')).toEqual(['Digital library', 'Books']);
    expect(at('/languages/content/fr:word:thanks')).toEqual(['Language Universe', 'Lessons & words']);
    expect(at('/benefits/games')).toEqual(['Rewards & benefits', 'Scratch cards & wheels']);
    expect(at('/connectors')).toBeNull();
  });

  it('sends an old ?tab= address to its screen, with the filters', () => {
    expect(fromOldTab({ tab: 'jobs', status: 'removed', q: 'nurse' })).toBe(
      '/connect/jobs?status=removed&q=nurse',
    );
    expect(fromOldTab({ tab: 'log' })).toBe('/connect/log');
    expect(fromOldTab({})).toBeNull();
    expect(fromOldTab({ tab: 'constructor' })).toBeNull();
    const known = new Set(links(ours).map((x) => x.href));
    expect(Object.values(OLD_TABS).filter((h) => !known.has(h))).toEqual([]);
  });
});
