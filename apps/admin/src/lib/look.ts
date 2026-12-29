import type { Look, LookKey } from '@madp/contracts';

/**
 * The console's colour themes (Kunal, 29 Dec 2026). A theme is four colours, first to last in every gradient; the
 * page, cards, menu, buttons, icons and charts are all mixed from them in globals.css. Panel colours, green for good
 * and red for errors never change with the theme.
 */
export const LOOKS: { key: Exclude<LookKey, 'custom'>; name: string; colors: [string, string, string, string] }[] = [
  { key: 'classic', name: 'MADP classic', colors: ['#6366f1', '#8b5cf6', '#ec4899', '#f97316'] },
  { key: 'ocean', name: 'Ocean', colors: ['#0284c7', '#0891b2', '#2563eb', '#14b8a6'] },
  { key: 'sunset', name: 'Sunset', colors: ['#ea580c', '#e11d48', '#f59e0b', '#c026d3'] },
  { key: 'emerald', name: 'Emerald', colors: ['#059669', '#0d9488', '#65a30d', '#0ea5e9'] },
  { key: 'royal', name: 'Royal purple', colors: ['#7c3aed', '#a21caf', '#4f46e5', '#f59e0b'] },
  { key: 'rose', name: 'Rose', colors: ['#e11d62', '#db2777', '#f97390', '#8b5cf6'] },
  { key: 'saffron', name: 'Saffron', colors: ['#d97706', '#ea580c', '#ca8a04', '#15803d'] },
  { key: 'cherry', name: 'Cherry', colors: ['#be123c', '#9f1239', '#ea580c', '#7c2d92'] },
  { key: 'lavender', name: 'Lavender', colors: ['#8b6fd8', '#a77bd6', '#d67bb8', '#6f9be0'] },
  { key: 'tropical', name: 'Tropical', colors: ['#0d9488', '#16a34a', '#f97316', '#ec4899'] },
  { key: 'mocha', name: 'Mocha', colors: ['#92603a', '#a8653c', '#c2853b', '#7a8450'] },
  { key: 'midnight', name: 'Midnight blue', colors: ['#1d4ed8', '#4338ca', '#0ea5e9', '#7c3aed'] },
  { key: 'graphite', name: 'Graphite', colors: ['#475569', '#64748b', '#334155', '#0891b2'] },
];

export const DEFAULT_LOOK: Look = { mode: 'system', theme: 'classic', custom: null };
/** The look of this browser, so the first paint (and the sign-in page) already has it. Also saved on the account. */
export const LOOK_COOKIE = 'madp_look';

/** A hex colour with its hue turned and its lightness kept where white text and a white page both work. */
export function turn(hex: string, degrees: number): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = Math.min(0.56, Math.max(0.34, (max + min) / 2));
  const s = d === 0 ? 0 : d / (1 - Math.abs(max + min - 1));
  const h =
    d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const hue = (h * 60 + degrees + 360) % 360;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + hue / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

export function lookColors(look: Pick<Look, 'theme' | 'custom'>): [string, string, string, string] {
  if (look.theme === 'custom' && look.custom)
    return [turn(look.custom, 0), turn(look.custom, 28), turn(look.custom, 62), turn(look.custom, 165)];
  return (LOOKS.find((l) => l.key === look.theme) ?? LOOKS[0]!).colors;
}

/** What goes on <html>: nothing for the classic look, else the theme's four colours. */
export function lookVars(look: Pick<Look, 'theme' | 'custom'>): Record<string, string> {
  if (look.theme === 'classic') return {};
  return Object.fromEntries(lookColors(look).map((c, i) => [`--v${i + 1}`, c]));
}

/** `color` at `percent` strength. Works for theme variables too, where adding two hex digits does not. */
export const mixIn = (color: string, percent: number) =>
  `color-mix(in srgb, ${color} ${percent}%, transparent)`;
