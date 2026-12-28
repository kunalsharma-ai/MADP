import { describe, expect, it } from 'vitest';
import {
  NO_FILTERS,
  matchesFilters,
  sortProfiles,
  stopNotes,
  type CompletionRow,
  type ProfileRow,
} from './profile-list';

const p = (slug: string, o: Partial<ProfileRow> = {}): ProfileRow => ({
  id: slug,
  slug,
  name: slug,
  category: 'b2c',
  icon: null,
  sortOrder: 1,
  isActive: true,
  points: null,
  estimatedMinutes: null,
  questions: 1,
  ...o,
});
const c = (slug: string, started: number, finished: number): CompletionRow => ({
  slug,
  members: 100,
  started,
  finished,
  dropOff: null,
});
const slugs = (r: ProfileRow[]) => r.map((x) => x.slug);

describe('sortProfiles', () => {
  const rows = [
    p('b', { estimatedMinutes: 9 }),
    p('A', { points: 80 }),
    p('c', { estimatedMinutes: 2, points: 10 }),
  ];
  const done = new Map([
    ['b', c('b', 10, 9)],
    ['c', c('c', 10, 1)],
  ]);
  it('keeps the member order without a sort', () =>
    expect(slugs(sortProfiles(rows, done, null))).toEqual(['b', 'A', 'c']));
  it('sorts names whatever the case', () =>
    expect(slugs(sortProfiles(rows, done, { key: 'name', dir: 'asc' }))).toEqual(['A', 'b', 'c']));
  it('counts missing points as the 50 the panel gives', () =>
    expect(slugs(sortProfiles(rows, done, { key: 'points', dir: 'desc' }))).toEqual(['A', 'b', 'c']));
  it('keeps rows without a value last in both directions', () => {
    expect(slugs(sortProfiles(rows, done, { key: 'minutes', dir: 'asc' }))).toEqual(['c', 'b', 'A']);
    expect(slugs(sortProfiles(rows, done, { key: 'minutes', dir: 'desc' }))).toEqual(['b', 'c', 'A']);
    expect(slugs(sortProfiles(rows, done, { key: 'rate', dir: 'asc' }))).toEqual(['c', 'b', 'A']);
  });
});

describe('matchesFilters', () => {
  const f = (o: Partial<typeof NO_FILTERS>) => ({ ...NO_FILTERS, ...o });
  it('lets everything through without filters', () =>
    expect(matchesFilters(p('a'), undefined, NO_FILTERS)).toBe(true));
  it('filters on the status, finish rate, points and minutes', () => {
    expect(matchesFilters(p('a', { isActive: false }), undefined, f({ status: 'on' }))).toBe(false);
    expect(matchesFilters(p('a'), c('a', 10, 4), f({ rate: 'mid' }))).toBe(true);
    expect(matchesFilters(p('a'), c('a', 0, 0), f({ rate: 'none' }))).toBe(true);
    expect(matchesFilters(p('a'), undefined, f({ points: 'mid' }))).toBe(true);
    expect(matchesFilters(p('a', { points: 100 }), undefined, f({ points: 'high' }))).toBe(true);
    expect(matchesFilters(p('a', { estimatedMinutes: 5 }), undefined, f({ minutes: 'low' }))).toBe(true);
    expect(matchesFilters(p('a', { estimatedMinutes: 11 }), undefined, f({ minutes: 'high' }))).toBe(true);
    expect(matchesFilters(p('a'), undefined, f({ minutes: 'none' }))).toBe(true);
  });
});

describe('stopNotes', () => {
  const q = {
    label: 'Q',
    type: 'radio',
    parent: null,
    parentLabel: null,
    required: true,
    active: true,
    options: 3,
    issues: [],
  };
  it('says nothing about a normal question or an unknown one', () => {
    expect(stopNotes(q)).toEqual([]);
    expect(stopNotes(undefined)).toEqual([]);
  });
  it('flags a follow-up, an optional question and one without answers', () => {
    expect(stopNotes({ ...q, parent: 'x', required: false }).map((n) => n.text)).toEqual([
      'Follow-up, not everyone sees it',
      'Optional',
    ]);
    expect(stopNotes({ ...q, options: 0, issues: ['no_options'] })[0]).toEqual({
      text: 'No answer options',
      tone: 'warn',
    });
  });
});
