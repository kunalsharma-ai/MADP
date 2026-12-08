/**
 * Newest-first paging over a panel list that the panel sorts oldest first (Kunal, 8 Dec 2026: "jo new aaye voh upar").
 *
 * The three panels list waiting social follow requests oldest first (createdAt ascending, then _id ascending), and
 * the panels are not changed for this. MADP turns the order round itself: newest-first page p of size s is the
 * panel's oldest-first positions [total - p*s, total - (p-1)*s), read with the same filters and page size (one or
 * two panel pages) and reversed. The panel's order is total (createdAt, then _id), so the reversed order is too, and
 * every request shows on exactly one page whatever the filter.
 *
 * If a panel build already answers newest first (first row newer than the last), its pages are passed on as they are.
 */
export interface Dated {
  createdAt: string;
}
export interface ListPage<T extends Dated> {
  total: number;
  page: number;
  pageSize: number;
  items: T[];
}
export type FetchPage<P> = (page: number, limit: number) => Promise<P>;

const time = (x: Dated) => Date.parse(x.createdAt) || 0;

/** True when the rows are clearly newest first (so nothing needs turning round). */
export function alreadyNewestFirst(items: Dated[]): boolean {
  return items.length >= 2 && time(items[0]!) > time(items[items.length - 1]!);
}

/** The oldest-first positions [start, end) that make newest-first page `page` of `size`, out of `total`. */
export function newestFirstWindow(total: number, page: number, size: number): { start: number; end: number } {
  const end = Math.max(0, total - (page - 1) * size);
  return { start: Math.max(0, end - size), end };
}

export async function newestFirstPage<T extends Dated, P extends ListPage<T>>(
  fetch: FetchPage<P>,
  page: number,
  size: number,
): Promise<P> {
  const first = await fetch(1, size);
  const firstItems = Array.isArray(first.items) ? first.items : [];
  if (alreadyNewestFirst(firstItems)) return page === 1 ? first : fetch(page, size);
  const total = Math.max(0, Number(first.total) || 0);
  const { start, end } = newestFirstWindow(total, page, size);
  const out: T[] = [];
  if (end > start) {
    const from = Math.floor(start / size) + 1;
    const to = Math.floor((end - 1) / size) + 1;
    for (let k = from; k <= to; k++) {
      const r = k === 1 ? first : await fetch(k, size);
      const rows = Array.isArray(r.items) ? r.items : [];
      const offset = (k - 1) * size;
      rows.forEach((row, i) => {
        const pos = offset + i;
        if (pos >= start && pos < end) out.push(row);
      });
    }
  }
  return { ...first, page, pageSize: size, items: out.reverse() };
}
