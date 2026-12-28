import type { Theme } from '../types.js';
import { blend, luminance } from './draw.js';

/** Contrast ratio of two colours, 1 to 21 (WCAG 2). */
export const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};
/** Moves a colour towards black or white until it reads on the ground it sits on. */
export const readable = (colour: string, ground: string, least = 4.5): string => {
  const to = luminance(ground) > 0.4 ? '#000000' : '#ffffff';
  let out = colour;
  for (let i = 0; i < 24 && contrast(out, ground) < least; i++) out = blend(out, to, 0.08);
  return out;
};

/** The dashboard colours of an event. Each site maps these onto its own CSS variables. */
export interface EventTokens {
  accent: string;
  /** Text and icons on `accent`. */
  onAccent: string;
  accent2: string;
  /** The two accents as button fills that carry white text in both modes. */
  fill: string;
  fill2: string;
  /** Pale fill behind accent text. */
  soft: string;
  /** Page ground with a breath of the event in it. */
  ground: string;
  line: string;
  glow: string;
  /** Dark shade of the event, for bars and panels that are dark in both modes. White text reads on it. */
  deep: string;
}
export function eventTokens(theme: Theme, dark: boolean): EventTokens {
  const [a, b, c] = theme.pal;
  const base = dark ? '#111827' : '#ffffff';
  const soft = blend(base, a, dark ? 0.24 : 0.1);
  // The accent has to read on the card and on its own pale fill, and carry white (or dark) text itself.
  const accent = readable(readable(a, base), soft);
  const accent2 = readable(readable(b, base), soft);
  const onAccent = contrast('#ffffff', accent) >= 4.5 ? '#ffffff' : '#111827';
  return {
    accent,
    onAccent,
    accent2,
    fill: readable(a, '#ffffff'),
    fill2: readable(b, '#ffffff'),
    soft,
    ground: dark ? blend('#0b1120', b, 0.12) : blend('#ffffff', blend(a, c, 0.4), 0.055),
    line: blend(base, a, dark ? 0.34 : 0.2),
    glow: c,
    deep: blend('#0b1024', a, 0.22),
  };
}
