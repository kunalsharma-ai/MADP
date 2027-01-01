/** Page sizes every long list in the console offers ("Rows per page"). The first is the default. */
export const PAGE_SIZES = [25, 50, 100] as const;

/**
 * The page and page size asked for in the URL (?page=2&size=50), clamped to safe values. A size that is not one of
 * `sizes` falls back to the first. Use with <Pager sizes={PAGE_SIZES}>.
 */
export function readPaging(
  sp: { page?: string | string[]; size?: string | string[] } | Record<string, string | string[] | undefined>,
  opts: { sizes?: readonly number[]; pageParam?: string; sizeParam?: string } = {},
): { page: number; size: number } {
  const sizes = opts.sizes ?? PAGE_SIZES;
  const one = (v: unknown) => (Array.isArray(v) ? v[0] : v);
  const rec = sp as Record<string, string | string[] | undefined>;
  const page = Math.max(1, Math.min(100_000, Math.floor(Number(one(rec[opts.pageParam ?? 'page'])) || 1)));
  const asked = Number(one(rec[opts.sizeParam ?? 'size']));
  const size = sizes.includes(asked) ? asked : sizes[0]!;
  return { page, size };
}

/**
 * One page of a list the screen already holds in full (a panel route with no paging of its own). The page is
 * clamped to the last one, so a stale ?page= after a filter change still shows rows.
 */
export function slicePage<T>(
  items: readonly T[],
  page: number,
  size: number,
): { rows: T[]; page: number; total: number } {
  const total = items.length;
  const last = Math.max(1, Math.ceil(total / size));
  const p = Math.min(Math.max(1, page), last);
  return { rows: items.slice((p - 1) * size, p * size), page: p, total };
}

/** The most rows a screen hands to one table. Sorting, filters and graphs then cover the whole list in the browser. */
export const WHOLE_LIST = 1000;

/**
 * All rows of a list for one table, so search, sort and graphs cover all of it. A list longer than WHOLE_LIST is cut
 * into pages instead (`pager` is set then), so the screen stays fast however big it grows.
 */
export function wholeList<T>(
  items: readonly T[],
  sp: Record<string, string | string[] | undefined>,
): { rows: T[]; total: number; pager: { total: number; page: number; size: number } | null } {
  if (items.length <= WHOLE_LIST) return { rows: [...items], total: items.length, pager: null };
  const { page } = readPaging(sp);
  const cut = slicePage(items, page, 100);
  return { rows: cut.rows, total: cut.total, pager: { total: cut.total, page: cut.page, size: 100 } };
}
