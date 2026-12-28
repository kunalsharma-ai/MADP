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
  deep2: string;
  /** A card's surface: white by day, a night shade of the event in the dark. */
  card: string;
  /** Text and quieter text that sit straight on the background picture. */
  ink: string;
  mute: string;
}

/** The sky of the background picture, top to bottom: always light enough for dark text, or dark enough for white. */
export function skyOf(theme: Theme, dark: boolean, own?: [string, string, string]): [string, string, string] {
  const [a, b, c] = theme.pal;
  if (dark) {
    const least = (hex: string) => {
      let out = hex;
      for (let i = 0; i < 20 && luminance(out) > 0.055; i++) out = blend(out, '#000000', 0.08);
      return out;
    };
    return [
      least(blend('#060a18', b, 0.46)),
      least(blend('#070b1a', blend(a, b, 0.5), 0.46)),
      least(blend('#0a0d1c', a, 0.6)),
    ];
  }
  const airy = (hex: string) => {
    let out = hex;
    for (let i = 0; i < 20 && luminance(out) < 0.63; i++) out = blend(out, '#ffffff', 0.08);
    return out;
  };
  if (own) return own.map(airy) as [string, string, string];
  // A country's day has its two colours with a pale field between them, as a flag has.
  if (theme.hero.startsWith('flag:'))
    return [airy(blend('#ffffff', a, 0.36)), airy(theme.pal[3]), airy(blend('#ffffff', b, 0.36))];
  return [
    airy(blend('#ffffff', a, 0.26)),
    airy(blend('#ffffff', c, 0.34)),
    airy(blend('#ffffff', blend(b, c, 0.35), 0.3)),
  ];
}
/** A deep shade that keeps its colour and still carries white text easily. */
const deepOf = (hex: string) => {
  let out = blend('#0b1024', hex, 0.62);
  for (let i = 0; i < 20 && luminance(out) > 0.045; i++) out = blend(out, '#080b18', 0.1);
  return out;
};
export function eventTokens(theme: Theme, dark: boolean, own?: [string, string, string]): EventTokens {
  const [a, b, c] = theme.pal;
  const base = dark ? '#111827' : '#ffffff';
  const soft = blend(base, a, dark ? 0.24 : 0.1);
  // The accent has to read on the card and on its own pale fill, and carry white (or dark) text itself.
  const accent = readable(readable(a, base), soft);
  const accent2 = readable(readable(b, base), soft);
  const sky = skyOf(theme, dark, own);
  const worst = [...sky].sort((x, y) => (luminance(x) - luminance(y)) * (dark ? -1 : 1))[0]!;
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
    deep: deepOf(a),
    deep2: deepOf(b),
    card: dark ? blend('#0e1424', b, 0.2) : '#ffffff',
    ink: dark ? '#f8fafc' : '#161c2d',
    mute: readable(dark ? '#c3cbdc' : '#465066', worst, 5.2),
  };
}
