/** Where copying still works while the console blocks it: what the admin types, and parts marked data-copyable. */
export const COPYABLE =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], [data-copyable]';

export function copyAllowed(target: unknown): boolean {
  const t = target as {
    closest?: (s: string) => unknown;
    parentElement?: { closest(s: string): unknown } | null;
  } | null;
  // a text node has no closest(); its parent has
  const el = typeof t?.closest === 'function' ? t : t?.parentElement;
  return Boolean(el?.closest?.(COPYABLE));
}
