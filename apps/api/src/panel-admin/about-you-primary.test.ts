import { describe, expect, it } from 'vitest';
import type { AboutYouView } from '@madp/contracts';
import { primaryChanges, withPrimary, type PanelProfile } from './about-you-primary.js';

// DEMO shapes only: the MFR teen segment as on the Profiles screen (3 Dec 2026), ids are fake
const teenProfiles = ['teen-basic', 'teen-education', 'teen-fashion', 'teen-gaming'];
const view = (aboutYou: string[]): AboutYouView => ({
  saved: true,
  groups: [
    ['basic', 'teen-basic'],
    ['educational', 'teen-education'],
    ['fashion', 'teen-fashion'],
  ],
  defaultGroups: [],
  byCategory: {},
  categories: [
    {
      category: 'b2c-minor',
      source: 'brand',
      ownGroups: null,
      aboutYou: aboutYou.map((slug) => ({ slug, name: slug })),
      locked: teenProfiles.length - aboutYou.length,
      profiles: teenProfiles.map((slug) => ({ slug, name: slug })),
    },
  ],
  updatedBy: null,
  updatedAt: null,
  reason: null,
  history: [],
});
const profiles = (primary: string[], off: string[] = []): PanelProfile[] =>
  teenProfiles.map((slug, i) => ({
    id: `demo-${i}`,
    slug,
    name: slug,
    category: 'b2c-minor',
    sortOrder: i + 1,
    isActive: !off.includes(slug),
    isPrimary: primary.includes(slug),
  }));

describe('About You list and the primary flags', () => {
  it('shows the flagged profiles as the lock, because the panel uses them over the list', () => {
    const v = withPrimary(
      view(['teen-basic', 'teen-education', 'teen-fashion']),
      profiles(['teen-basic', 'teen-education']),
    );
    expect(v.categories[0]!.source).toBe('primary');
    expect(v.categories[0]!.aboutYou.map((p) => p.slug)).toEqual(['teen-basic', 'teen-education']);
    expect(v.categories[0]!.locked).toBe(2);
  });

  it('keeps the list view for a segment without flags, or a panel that does not report them', () => {
    const v = view(['teen-basic']);
    expect(withPrimary(v, profiles([])).categories[0]!.source).toBe('brand');
    const old = profiles([]).map(({ isPrimary: _, ...p }) => p);
    expect(withPrimary(v, old)).toBe(v);
    expect(primaryChanges(v, old)).toEqual([]);
  });

  it('turns a saved list into flag changes: adds the new one, removes the dropped one', () => {
    const changes = primaryChanges(
      view(['teen-basic', 'teen-fashion']),
      profiles(['teen-basic', 'teen-education']),
    );
    expect(changes).toEqual([
      { id: 'demo-1', slug: 'teen-education', category: 'b2c-minor', isPrimary: false },
      { id: 'demo-2', slug: 'teen-fashion', category: 'b2c-minor', isPrimary: true },
    ]);
  });

  it('leaves switched-off profiles alone and clears every flag for an empty own list', () => {
    expect(primaryChanges(view([]), profiles(['teen-basic', 'teen-gaming'], ['teen-gaming']))).toEqual([
      { id: 'demo-0', slug: 'teen-basic', category: 'b2c-minor', isPrimary: false },
    ]);
  });
});
