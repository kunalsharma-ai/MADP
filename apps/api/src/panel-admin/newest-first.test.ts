import { describe, expect, it } from 'vitest';
import { alreadyNewestFirst, newestFirstPage, newestFirstWindow, type ListPage } from './newest-first.js';

type Row = { id: string; createdAt: string };
/** A panel that lists oldest first, like the three panels' waiting social follow requests. */
function panel(rows: Row[], newestFirst = false) {
  const sorted = [...rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  if (newestFirst) sorted.reverse();
  const calls: [number, number][] = [];
  const fetch = async (page: number, limit: number): Promise<ListPage<Row>> => {
    calls.push([page, limit]);
    return {
      total: sorted.length,
      page,
      pageSize: limit,
      items: sorted.slice((page - 1) * limit, page * limit),
    };
  };
  return { fetch, calls };
}
const day = (n: number) => new Date(Date.UTC(2026, 8, 1 + n)).toISOString();
const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `r${String(i).padStart(3, '0')}`, createdAt: day(i) }));

describe('newest-first paging over an oldest-first panel list', () => {
  it('puts the newest request on top and the oldest at the bottom (one page)', async () => {
    const { fetch, calls } = panel(rows(29));
    const r = await newestFirstPage(fetch, 1, 50);
    expect(r.items.map((x) => x.id)).toEqual(
      rows(29)
        .map((x) => x.id)
        .reverse(),
    );
    expect(r.total).toBe(29);
    expect(calls).toEqual([[1, 50]]);
  });

  it('shows every request exactly once across pages, newest first', async () => {
    for (const total of [0, 1, 7, 10, 11, 23, 30]) {
      const { fetch } = panel(rows(total));
      const seen: string[] = [];
      for (let page = 1; page <= Math.ceil(total / 10) + 1; page++) {
        const r = await newestFirstPage(fetch, page, 10);
        expect(r.page).toBe(page);
        seen.push(...r.items.map((x) => x.id));
      }
      expect(seen).toEqual(
        rows(total)
          .map((x) => x.id)
          .reverse(),
      );
    }
  });

  it('keeps a stable order when requests share the same time (id breaks the tie)', async () => {
    const same = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, createdAt: day(0) }));
    const { fetch } = panel(same);
    const p1 = await newestFirstPage(fetch, 1, 2);
    const p2 = await newestFirstPage(fetch, 2, 2);
    const p3 = await newestFirstPage(fetch, 3, 2);
    expect([...p1.items, ...p2.items, ...p3.items].map((x) => x.id)).toEqual(['e', 'd', 'c', 'b', 'a']);
  });

  it('passes pages on unchanged when the panel already lists newest first', async () => {
    const { fetch } = panel(rows(15), true);
    const p1 = await newestFirstPage(fetch, 1, 10);
    const p2 = await newestFirstPage(fetch, 2, 10);
    expect([...p1.items, ...p2.items].map((x) => x.id)).toEqual(
      rows(15)
        .map((x) => x.id)
        .reverse(),
    );
  });

  it('works out the oldest-first window for a page', () => {
    expect(newestFirstWindow(29, 1, 10)).toEqual({ start: 19, end: 29 });
    expect(newestFirstWindow(29, 3, 10)).toEqual({ start: 0, end: 9 });
    expect(newestFirstWindow(29, 4, 10)).toEqual({ start: 0, end: 0 });
    expect(alreadyNewestFirst([{ createdAt: day(2) }, { createdAt: day(1) }])).toBe(true);
    expect(alreadyNewestFirst([{ createdAt: day(1) }, { createdAt: day(2) }])).toBe(false);
  });
});
