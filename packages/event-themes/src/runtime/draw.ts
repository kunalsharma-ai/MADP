import { flagSprite } from './flags.js';
import { MOTIFS, paintOf, type Palette, type Shape } from './motifs.js';

export const TAU = Math.PI * 2;
export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => 1 - (1 - clamp(t)) ** 3;
export const wrap = (v: number, n: number) => ((v % n) + n) % n;

/** A fixed "random" number 0..1 for item i: the same scene every time, with nothing to remember between frames. */
export const rnd = (i: number, salt = 0) => {
  const x = Math.sin(i * 127.1 + salt * 311.7 + 74.7) * 43758.5453;
  return x - Math.floor(x);
};

export const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255] as const;
};
export const rgba = (hex: string, a: number) => `rgba(${rgb(hex).join(',')},${a})`;
/** Colour a, moved towards colour b by t. */
export const blend = (a: string, b: string, t: number) => {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x
    .map((v, i) =>
      Math.round(mix(v, y[i]!, t))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
};

/** WCAG relative luminance. */
export const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) =>
    v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** The palette for drawings on a dark ground: the same hues, never so deep that they sink into it. */
export const liftAll = (pal: Palette): Palette => {
  const lift = (hex: string, least: number) => {
    let out = hex;
    for (let i = 0; i < 12 && luminance(out) < least; i++) out = blend(out, '#ffffff', 0.1);
    return out;
  };
  return [lift(pal[0], 0.24), lift(pal[1], 0.17), pal[2], pal[3]];
};

export type Ctx = CanvasRenderingContext2D;
const paths = new WeakMap<Shape, Path2D>();
export function drawShapes(c: Ctx, shapes: Shape[], pal: Palette) {
  const alpha = c.globalAlpha;
  c.lineCap = c.lineJoin = 'round';
  for (const s of shapes) {
    let p = paths.get(s);
    if (!p) paths.set(s, (p = new Path2D(s.d)));
    c.globalAlpha = alpha * s.alpha;
    if (s.line) {
      c.strokeStyle = paintOf(s.paint, pal);
      c.lineWidth = s.line;
      c.stroke(p);
    } else {
      c.fillStyle = paintOf(s.paint, pal);
      c.fill(p);
    }
  }
  c.globalAlpha = alpha;
}

export function canvas(w: number, h: number) {
  const el = document.createElement('canvas');
  el.width = Math.max(1, Math.round(w));
  el.height = Math.max(1, Math.round(h));
  return el;
}

/** Everything a layer needs to paint one frame. Time is the only thing that changes, so a frame can be drawn alone. */
export interface Stage {
  c: Ctx;
  w: number;
  h: number;
  /** Seconds since the scene started. */
  t: number;
  pal: Palette;
  /** 0..1.5: how much there is of everything. */
  density: number;
  /** 1 on the banner, 0 behind the page, where things stay in the margins and pale. */
  front: boolean;
  /** Dark ground under the drawing. */
  dark: boolean;
  dpr: number;
  /** Where the event stands: day 1, 2, ... of its run. */
  day: number;
  sprite(name: string, size: number): HTMLCanvasElement | undefined;
}

/** Keeps each drawing as a small picture, so a hundred moving things cost a hundred copies and not a thousand paths. */
export function spriteCache(pal: Palette, dpr: number) {
  const kept = new Map<string, HTMLCanvasElement | undefined>();
  return (name: string, size: number) => {
    const px = Math.max(8, Math.ceil((size * dpr) / 8) * 8);
    const key = `${name}@${px}`;
    if (kept.has(key)) return kept.get(key);
    let el: HTMLCanvasElement | undefined;
    if (name.startsWith('flag/')) el = flagSprite(name.slice(5), px);
    else {
      const shapes = MOTIFS.get(name);
      if (shapes) {
        el = canvas(px, px);
        const c = el.getContext('2d')!;
        c.scale(px / 108, px / 108);
        c.translate(4, 4);
        drawShapes(c, shapes, pal);
      }
    }
    kept.set(key, el);
    return el;
  };
}

/** Draws a motif centred on x, y. */
export function put(
  s: Stage,
  name: string,
  x: number,
  y: number,
  size: number,
  turn = 0,
  alpha = 1,
  sx = 1,
  sy = 1,
) {
  if (alpha <= 0.01 || size <= 0) return;
  const pic = s.sprite(name, size);
  if (!pic) return;
  const { c } = s;
  c.save();
  // Behind the page a large drawing is pale, so a heading it passes stays easy to read.
  c.globalAlpha *= clamp(alpha) * (s.front || size <= 32 ? 1 : Math.max(0.36, (32 / size) ** 1.4));
  c.translate(x, y);
  if (turn) c.rotate(turn);
  if (sx !== 1 || sy !== 1) c.scale(sx, sy);
  c.drawImage(pic, -size / 2, -size / 2, size, size);
  c.restore();
}

/** A soft round glow. */
export function glow(c: Ctx, x: number, y: number, r: number, colour: string, a: number) {
  if (a <= 0 || r <= 0) return;
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(colour, a));
  g.addColorStop(0.45, rgba(colour, a * 0.4));
  g.addColorStop(1, rgba(colour, 0));
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}
export function dot(c: Ctx, x: number, y: number, r: number, fill: string) {
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, Math.max(0, r), 0, TAU);
  c.fill();
}
export function line(c: Ctx, pts: readonly (readonly [number, number])[], stroke: string, w: number) {
  c.strokeStyle = stroke;
  c.lineWidth = w;
  c.lineCap = c.lineJoin = 'round';
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.stroke();
}
