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
