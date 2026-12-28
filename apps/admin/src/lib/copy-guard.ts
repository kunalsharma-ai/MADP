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

/**
 * Screens where ordinary copying stays on, sub-pages included (Kunal, 28 Dec 2026): solving a ticket means copying its
 * text, and connecting a panel means copying addresses and test results. E-mails and phones there still arrive masked.
 */
export const COPY_SCREENS = [
  '/tickets',
  '/auto-support',
  '/panel-connections',
  '/connectors',
  '/networks',
];

export function copyScreen(path: string): boolean {
  return COPY_SCREENS.some((s) => path === s || path.startsWith(`${s}/`));
}
