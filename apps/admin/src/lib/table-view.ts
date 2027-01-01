/**
 * Which rows a table shows now, by the table's name, so the Download button beside it puts the same rows in the file.
 * Lives in this browser tab only.
 */
const shown = new Map<string, { of: number; rows: number[]; page: number[] }>();

/** rows: every row that matches, in order. page: the ones on screen now. */
export const setShown = (name: string, of: number, rows: number[], page: number[]) =>
  void shown.set(name, { of, rows, page });
export const clearShown = (name: string) => void shown.delete(name);

/** The same rows, in the same order, as the table on screen. Untouched when the table holds another list. */
export function asShown<T>(name: string | undefined, rows: T[]): T[] {
  const s = name ? shown.get(name) : undefined;
  return s && s.of === rows.length ? s.rows.map((i) => rows[i]!) : rows;
}

/** The rows on screen now: what "tick all" means. Never ticks a row that a filter or another page hides. */
export function onScreen<T>(name: string, rows: T[]): T[] {
  const s = shown.get(name);
  return s && s.of === rows.length ? s.page.map((i) => rows[i]!) : rows;
}
