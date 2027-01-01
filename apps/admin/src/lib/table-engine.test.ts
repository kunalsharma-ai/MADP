import { describe as group, expect, it } from 'vitest';
import {
  describe,
  graphColumns,
  inferColumns,
  matches,
  order,
  passes,
  soundFilters,
  timeline,
  toNumber,
  toTime,
  type RowValues,
} from './table-engine';

const cell = (s: string) => ({ head: s.split('|')[0]!, full: s.replace('|', ' ') });
const rows = (...r: string[][]): RowValues[] => r.map((x) => x.map(cell));
const HEADS = ['Member', 'Panel', 'Points', 'Joined', 'Status', ''];
const DATA = rows(
  ['Zoya|demo-1', 'T2O', '1,284', '05\u00a0Dec\u00a02026,\u00a010:10', 'Active', 'Open'],
  ['Aman|demo-2', 'MFR', '90', '20 Dec 2026', 'On hold', 'Open'],
  ['Meera|demo-3', 'T2O', '—', '01 Jan 2027', 'Active', 'Open'],
  ['Kabir|demo-4', 'MFR', '300', '—', 'Active', 'Open'],
  ['Isla|demo-5', 'T2O', '7', '21 Dec 2026', 'Active', 'Open'],
);

group('table engine', () => {
  it('reads numbers and dates as the console writes them', () => {
    expect([
      toNumber('1,284'),
      toNumber('75%'),
      toNumber('₹ 500'),
      toNumber('60 yr'),
      toNumber('−5'),
    ]).toEqual([1284, 75, 500, 60, -5]);
    expect([toNumber('3 of 5'), toNumber('T2O'), toNumber('2027-01-01')]).toEqual([null, null, null]);
    expect(toTime('01 Jan 2027, 10:10')).toBe(new Date(2027, 0, 1, 10, 10).getTime());
    expect(toTime('2027-01-01')).toBe(new Date(2027, 0, 1).getTime());
    expect(toTime('2027-01-01T10:00:00Z')).toBe(Date.UTC(2027, 0, 1, 10));
    expect(toTime('3 h ago')).toBeNull();
  });
  it('works out what each column holds', () => {
    expect(inferColumns(DATA, HEADS).map((c) => c.kind)).toEqual([
      'text',
      'set',
      'num',
      'date',
      'set',
      'none',
    ]);
  });
  it('sorts numbers, dates and text, with empty cells last both ways', () => {
    const all = [0, 1, 2, 3, 4];
    expect(order(DATA, all, 'num', { col: 2, dir: -1 })).toEqual([0, 3, 1, 4, 2]);
    expect(order(DATA, all, 'num', { col: 2, dir: 1 })).toEqual([4, 1, 3, 0, 2]);
    expect(order(DATA, all, 'date', { col: 3, dir: 1 })).toEqual([0, 1, 4, 2, 3]);
    expect(order(DATA, all, 'text', { col: 0, dir: 1 })).toEqual([1, 4, 3, 2, 0]);
  });
  it('sorts priorities by weight, not by letter', () => {
    const p = rows(['low'], ['urgent'], ['normal'], ['high']);
    expect(order(p, [0, 1, 2, 3], 'set', { col: 0, dir: 1 })).toEqual([1, 3, 2, 0]);
  });
  it('filters by choice, number, calendar and text', () => {
    const hit = (f: Parameters<typeof passes>[1]) =>
      DATA.map((r, i) => (passes(r, f, '2027-01-01') ? i : -1)).filter((i) => i >= 0);
    expect(hit({ 1: { kind: 'set', any: ['MFR'] } })).toEqual([1, 3]);
    expect(hit({ 2: { kind: 'num', min: 90 } })).toEqual([0, 1, 3]);
    expect(hit({ 3: { kind: 'date', from: '2026-12-05', to: '2026-12-20' } })).toEqual([0, 1]);
    expect(hit({ 3: { kind: 'date', from: '2020-01-01', to: '2020-01-01', last: 7 } })).toEqual([2]);
    expect(hit({ 0: { kind: 'text', has: 'DEMO-3' } })).toEqual([2]);
    expect(DATA.filter((r) => matches(r, 't2o active')).length).toBe(3);
  });
  it('draws a timeline that counts every dated row once', () => {
    const t = timeline(DATA, 3);
    expect(t.reduce((a, b) => a + b.n, 0)).toBe(4);
    expect(t.length).toBeLessThanOrEqual(25);
    const years = timeline(rows(['01 Jan 2010'], ['01 Jan 2027']), 0);
    expect(years).toHaveLength(18);
    expect(years.at(-1)!.n).toBe(1);
  });
  it('picks state, split and date for the graphs', () => {
    expect(graphColumns(HEADS, inferColumns(DATA, HEADS))).toEqual({ state: 4, by: 1, date: 3 });
  });
  it('says filters in words and drops unsound saved ones', () => {
    expect(describe('Points', { kind: 'num', min: 5 })).toBe('Points: 5 or more');
    expect(describe('Joined', { kind: 'date', from: '2026-12-05', to: '2026-12-20' })).toBe(
      'Joined: 5 Dec 2026 to 20 Dec 2026',
    );
    expect(
      soundFilters(
        { 1: { kind: 'set', any: ['x', 3] }, 9: { kind: 'text', has: 'a' }, 2: { kind: 'date', from: 'x' } },
        5,
      ),
    ).toEqual({ 1: { kind: 'set', any: ['x'] } });
  });
});
