import { describe, expect, it } from 'vitest';
import { MENU_DEFAULT, inOrder, moved, readMenu, writeMenu } from './menu-layout';

const g = (...xs: string[]) => xs.map((label) => ({ label }));
const names = (xs: { label: string }[]) => xs.map((x) => x.label).join('');

describe('the side menu of an admin', () => {
  it('comes back as it was kept', () => {
    const m = {
      place: 'float' as const,
      x: 300,
      y: 90,
      small: true,
      closed: ['Panel'],
      order: ['B', 'A & C'],
    };
    expect(readMenu(writeMenu(m))).toEqual(m);
  });

  it('falls back to the usual menu when the cookie is missing or odd', () => {
    for (const raw of [undefined, '', '%', 'null', '7', '"x"']) expect(readMenu(raw)).toEqual(MENU_DEFAULT);
    expect(
      readMenu(JSON.stringify({ place: 'moon', x: 'a', y: -5, small: 1, closed: 'x', order: [1, 'A', 'A'] })),
    ).toEqual({ ...MENU_DEFAULT, y: 0, order: ['A'] });
  });

  it('keeps every section, puts a new one where it usually stands, and drops unknown names', () => {
    expect(names(inOrder(g('A', 'B', 'C'), []))).toBe('ABC');
    expect(names(inOrder(g('A', 'B', 'C', 'D'), ['D', 'B', 'A']))).toBe('DBCA');
    expect(names(inOrder(g('N', 'A', 'B'), ['B', 'A', 'gone']))).toBe('NBA');
  });

  it('moves one entry and never past the ends', () => {
    expect(moved([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(moved([1, 2, 3], 2, -4)).toEqual([3, 1, 2]);
    expect(moved([1, 2, 3], 0, 9)).toEqual([2, 3, 1]);
  });
});
