/** Where the admin keeps the side menu, which sections are closed, and their order. Kept in this browser. */
export const MENU_COOKIE = 'madp_menu';

export interface MenuLayout {
  place: 'left' | 'right' | 'float';
  /** Top left corner of the free-standing menu, in pixels. */
  x: number;
  y: number;
  /** Only the icons. */
  small: boolean;
  closed: string[];
  order: string[];
}
export const MENU_DEFAULT: MenuLayout = { place: 'left', x: 24, y: 80, small: false, closed: [], order: [] };

const labels = (v: unknown) =>
  Array.isArray(v)
    ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length <= 40))].slice(0, 30)
    : [];
const px = (v: unknown, or: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(10_000, Math.max(0, Math.round(v))) : or;

/** The cookie as a layout; whatever is missing or odd falls back to the usual menu. */
export function readMenu(raw: string | undefined): MenuLayout {
  try {
    const v = JSON.parse(decodeURIComponent(raw ?? '')) as Partial<Record<keyof MenuLayout, unknown>> | null;
    if (!v || typeof v !== 'object') return MENU_DEFAULT;
    return {
      place: v.place === 'right' || v.place === 'float' ? v.place : 'left',
      x: px(v.x, MENU_DEFAULT.x),
      y: px(v.y, MENU_DEFAULT.y),
      small: v.small === true,
      closed: labels(v.closed),
      order: labels(v.order),
    };
  } catch {
    return MENU_DEFAULT;
  }
}
export const writeMenu = (m: MenuLayout) => encodeURIComponent(JSON.stringify(m));

/** The sections in the admin's order. One they never placed (a new one) stays behind the section it usually follows. */
export function inOrder<T extends { label: string }>(groups: T[], order: string[]): T[] {
  const out = order.flatMap((l) => groups.filter((g) => g.label === l));
  groups.forEach((g, i) => {
    if (out.includes(g)) return;
    const before = groups.slice(0, i).findLast((x) => out.includes(x));
    out.splice(before ? out.indexOf(before) + 1 : 0, 0, g);
  });
  return out;
}

/** The same list with one entry moved to another place. */
export function moved<T>(list: T[], from: number, to: number): T[] {
  const out = [...list];
  const [x] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, x!);
  return out;
}
