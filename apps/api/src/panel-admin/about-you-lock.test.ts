import { describe, expect, it } from 'vitest';
import type { AboutYouView } from '@madp/contracts';
import { lockSegments, primaryWrites, segmentKey, type PanelProfile } from './about-you-lock.js';

// DEMO shapes only (fake ids and slugs shaped like the panels' profile lists)
const id = (n: number) => `demo${String(n).padStart(20, '0')}`;
const prof = (
  n: number,
  slug: string,
  category: string | null,
  extra: Partial<PanelProfile> = {},
): PanelProfile => ({
  id: id(n),
  slug,
  name: slug,
  category,
  sortOrder: n,
  isActive: true,
  isPrimary: false,
  ...extra,
});
const mfrList = (category: string, aboutYou: string[]): AboutYouView => ({
  saved: true,
  groups: [],
  defaultGroups: [],
  byCategory: {},
  categories: [
    {
      category,
      source: 'brand',
      ownGroups: null,
      aboutYou: aboutYou.map((slug) => ({ slug, name: slug })),
      locked: 0,
      profiles: [],
    },
  ],
  updatedBy: null,
  updatedAt: null,
  reason: null,
  history: [],
});

describe('About You lock from the primary flags', () => {
  it('uses the flagged profiles even when the MFR list says otherwise (the panel does the same)', () => {
    const rows = [
      prof(1, 'basic', 'b2c', { isPrimary: true }),
      prof(2, 'fashion', 'b2c'),
      prof(3, 'gaming', 'b2c'),
    ];
    const [s] = lockSegments(rows, mfrList('b2c', ['fashion']));
    expect(s!.source).toBe('primary');
    expect(s!.first.map((p) => p.slug)).toEqual(['basic']);
    expect(s!.locked).toBe(2);
  });

  it('uses the MFR list for a segment with no flag, and the built-in default where no list exists', () => {
    const rows = [prof(1, 'basic', 'b2c'), prof(2, 'fashion', 'b2c')];
    expect(lockSegments(rows, mfrList('b2c', ['fashion']))[0]!.first.map((p) => p.slug)).toEqual(['fashion']);
    const t2o = lockSegments(rows, null)[0]!;
    expect(t2o.source).toBe('default');
    expect(t2o.first.map((p) => p.slug)).toEqual(['basic']);
    // MHO names its defaults by name, not slug
    const mho = lockSegments(
      [prof(1, 'p-1', 'patient', { name: 'Basic Profile' }), prof(2, 'p-2', 'patient')],
      null,
    )[0]!;
    expect(mho.first.map((p) => p.slug)).toEqual(['p-1']);
  });

  it('puts profiles without a segment in their own card that locks nothing, and skips switched-off ones', () => {
    const segs = lockSegments(
      [prof(1, 'basic', 'b2c'), prof(2, 'orphan', ''), prof(3, 'old', 'b2c', { isActive: false })],
      null,
    );
    expect(segs.map((s) => s.key)).toEqual(['b2c', '']);
    expect(segs[1]!.source).toBe('none');
    expect(segs[1]!.locked).toBe(0);
    expect(segs[0]!.profiles.map((p) => p.slug)).toEqual(['basic']);
  });

  it('treats spellings of one segment as one ("care giver", "Caregiver")', () => {
    expect(segmentKey('care giver')).toBe(segmentKey('Caregiver'));
    expect(lockSegments([prof(1, 'a', 'care giver'), prof(2, 'b', 'Caregiver')], null)).toHaveLength(1);
  });

  it('writes the flag on every live profile of the segment, cleared ones too', () => {
    const rows = [
      prof(1, 'basic', 'b2c'),
      prof(2, 'fashion', 'b2c', { isPrimary: true }),
      prof(3, 'x', 'b2b'),
      prof(4, 'off', 'b2c', { isActive: false }),
    ];
    const r = primaryWrites(rows, 'b2c', [id(1)]);
    expect(r).toEqual({
      writes: [
        { id: id(1), slug: 'basic', isPrimary: true },
        { id: id(2), slug: 'fashion', isPrimary: false },
      ],
    });
  });

  it('refuses a profile of another segment, a switched-off one, or no segment', () => {
    const rows = [prof(1, 'basic', 'b2c'), prof(3, 'x', 'b2b'), prof(4, 'off', 'b2c', { isActive: false })];
    expect(primaryWrites(rows, 'b2c', [id(3)])).toHaveProperty('error');
    expect(primaryWrites(rows, 'b2c', [id(4)])).toHaveProperty('error');
    expect(primaryWrites(rows, '', [id(1)])).toHaveProperty('error');
  });
});
