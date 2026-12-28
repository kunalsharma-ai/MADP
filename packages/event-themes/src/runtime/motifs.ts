import { ART } from './motif-art.js';

/** One painted path of a drawing, on a 100 by 100 grid. */
export interface Shape {
  /** A palette letter (a b c d), or a colour. */
  paint: string;
  /** Line width; 0 is a filled shape. */
  line: number;
  alpha: number;
  d: string;
}
export type Palette = readonly [string, string, string, string];

const FIXED: Record<string, string> = {
  w: '#ffffff',
  k: '#1f2430',
  r: '#dc2626',
  y: '#fbbf24',
  o: '#f97316',
  g: '#22a35a',
  u: '#2563eb',
  p: '#f472b6',
  v: '#8b5cf6',
  n: '#8b5a2b',
  m: '#fdf3dc',
  e: '#94a3b8',
  l: '#e5eaf2',
  t: '#14b8a6',
  f: '#e8b48a',
};
export const paintOf = (paint: string, pal: Palette) =>
  'abcd'.includes(paint) ? pal['abcd'.indexOf(paint)]! : (FIXED[paint] ?? paint);

const r1 = (n: number) => Math.round(n * 10) / 10;
const pt = (cx: number, cy: number, r: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [r1(cx + r * Math.cos(a)), r1(cy + r * Math.sin(a))] as const;
};
const poly = (n: number[]) => {
  let d = '';
  for (let i = 0; i + 1 < n.length; i += 2) d += `${i ? 'L' : 'M'}${n[i]} ${n[i + 1]}`;
  return d;
};
const ellipse = (x: number, y: number, rx: number, ry: number) =>
  `M${r1(x - rx)} ${y}A${rx} ${ry} 0 1 0 ${r1(x + rx)} ${y}A${rx} ${ry} 0 1 0 ${r1(x - rx)} ${y}Z`;

/** The shorthand shapes of the drawing language, as SVG path data. */
const SHAPES: Record<string, (n: number[]) => string> = {
  O: ([x, y, r]) => ellipse(x!, y!, r!, r!),
  E: ([x, y, rx, ry]) => ellipse(x!, y!, rx!, ry!),
  R: ([x, y, w, h, r = 0]) => {
    const q = Math.min(r, w! / 2, h! / 2);
    const [x2, y2] = [r1(x! + w!), r1(y! + h!)];
    return q
      ? `M${r1(x! + q)} ${y}L${r1(x2 - q)} ${y}Q${x2} ${y} ${x2} ${r1(y! + q)}L${x2} ${r1(y2 - q)}Q${x2} ${y2} ${r1(x2 - q)} ${y2}L${r1(x! + q)} ${y2}Q${x} ${y2} ${x} ${r1(y2 - q)}L${x} ${r1(y! + q)}Q${x} ${y} ${r1(x! + q)} ${y}Z`
      : `M${x} ${y}L${x2} ${y}L${x2} ${y2}L${x} ${y2}Z`;
  },
  S: ([x, y, big, small, n, rot = 0]) => {
    const p: number[] = [];
    for (let i = 0; i < n! * 2; i++) p.push(...pt(x!, y!, i % 2 ? small! : big!, rot + (i * 180) / n!));
    return `${poly(p)}Z`;
  },
  F: ([x, y, n, len, wide, rot = 0]) => {
    let d = '';
    for (let i = 0; i < n!; i++) {
      const at = rot + (i * 360) / n!;
      const half = (Math.atan2(wide! / 2, len! * 0.66) * 180) / Math.PI;
      const [ex, ey] = pt(x!, y!, len!, at);
      const [ax, ay] = pt(x!, y!, len! * 0.92, at - half * 1.5);
      const [bx, by] = pt(x!, y!, len! * 0.92, at + half * 1.5);
      const [lx, ly] = pt(x!, y!, len! * 0.45, at - half * 1.7);
      const [rx, ry] = pt(x!, y!, len! * 0.45, at + half * 1.7);
      d += `M${x} ${y}C${lx} ${ly} ${ax} ${ay} ${ex} ${ey}C${bx} ${by} ${rx} ${ry} ${x} ${y}Z`;
    }
    return d;
  },
  D: ([x, y, ring, r, n]) => {
    let d = '';
    for (let i = 0; i < n!; i++) d += ellipse(...pt(x!, y!, ring!, (i * 360) / n!), r!, r!);
    return d;
  },
  P: (n) => `${poly(n)}Z`,
  L: poly,
  H: ([x, y, s]) => {
    const p = (dx: number, dy: number) => `${r1(x! + dx * s!)} ${r1(y! + dy * s!)}`;
    return `M${p(0, 0.95)}C${p(-1.35, 0.1)} ${p(-1.05, -0.95)} ${p(-0.5, -0.9)}C${p(-0.2, -0.88)} ${p(-0.05, -0.65)} ${p(0, -0.45)}C${p(0.05, -0.65)} ${p(0.2, -0.88)} ${p(0.5, -0.9)}C${p(1.05, -0.95)} ${p(1.35, 0.1)} ${p(0, 0.95)}Z`;
  },
  T: ([x, y, r]) =>
    `M${r1(x! + r! * 0.45)} ${r1(y! - r! * 0.89)}A${r} ${r} 0 1 0 ${r1(x! + r! * 0.45)} ${r1(y! + r! * 0.89)}A${r1(r! * 0.92)} ${r1(r! * 0.92)} 0 1 1 ${r1(x! + r! * 0.45)} ${r1(y! - r! * 0.89)}Z`,
};
const NUMBER = /-?\d*\.?\d+/g;
const ARITY: Record<string, number> = { M: 2, L: 2, T: 2, H: 1, V: 1, Q: 4, C: 6, A: 7, Z: 0 };

/** The same path seen in a mirror: left and right change places. */
function mirror(d: string): string {
  return d.replace(/([MLTHVQCAZ])([^MLTHVQCAZ]*)/g, (_, cmd: string, rest: string) => {
    const n = (rest.match(NUMBER) ?? []).map(Number);
    const size = ARITY[cmd]!;
    if (!size || cmd === 'V') return cmd + rest;
    const out = n.map((v, i) => {
      const at = i % size;
      if (cmd === 'A') return at === 4 ? 1 - v : at === 5 ? r1(100 - v) : at === 2 ? -v : v;
      return cmd === 'H' || at % 2 === 0 ? r1(100 - v) : v;
    });
    return cmd + out.join(' ');
  });
}

const PAINT = /^(?:-(\d*\.?\d+))?([a-z]|#[0-9a-f]{6})(?:\/(\d+))?$/;

/** Reads one drawing: `paint path|paint path`. Throws on anything it does not know, so a typo fails the tests. */
export function parseArt(art: string): Shape[] {
  return art.split('|').map((part) => {
    const gap = part.indexOf(' ');
    const paint = PAINT.exec(part.slice(0, gap));
    if (!paint) throw new Error(`Unknown paint in "${part}"`);
    let d = '';
    for (const piece of part.slice(gap + 1).match(/~?[A-Z]\([^)]*\)|~?[^~(]+?(?=\s*~|\s*[A-Z]\(|$)/g) ?? []) {
      const flip = piece.startsWith('~');
      const body = (flip ? piece.slice(1) : piece).trim();
      if (!body) continue;
      const call = /^([A-Z])\(([^)]*)\)$/.exec(body);
      const path = call ? SHAPES[call[1]!]!(call[2]!.split(',').map(Number)) : body;
      if (path.includes('NaN') || /[^MLTHVQCAZ0-9 .\-]/.test(path))
        throw new Error(`Unknown path in "${part}"`);
      d += flip ? path + mirror(path) : path;
    }
    return { paint: paint[2]!, line: Number(paint[1] ?? 0), alpha: Number(paint[3] ?? 100) / 100, d };
  });
}

/** Every line of a drawing sheet as `name -> raw art`; drawings are parsed only when first used. */
export function sheet(text: string) {
  const raw = new Map<string, string>();
  for (const line of text.split('\n')) {
    const at = line.indexOf('|');
    if (at > 0) raw.set(line.slice(0, at), line.slice(at + 1));
  }
  const parsed = new Map<string, Shape[]>();
  return {
    names: [...raw.keys()],
    has: (name: string) => raw.has(name),
    get(name: string): Shape[] | undefined {
      const known = parsed.get(name);
      if (known) return known;
      const art = raw.get(name);
      if (!art) return undefined;
      const shapes = parseArt(art);
      parsed.set(name, shapes);
      return shapes;
    },
  };
}

export const MOTIFS = sheet(ART);

/** A drawing as an SVG string, for buttons, chips and the console's lists. */
export function motifSvg(name: string, pal: Palette, size = 24): string {
  const body = (MOTIFS.get(name) ?? [])
    .map((s) => {
      const colour = paintOf(s.paint, pal);
      const look = s.line
        ? `fill="none" stroke="${colour}" stroke-width="${s.line}" stroke-linecap="round" stroke-linejoin="round"`
        : `fill="${colour}"`;
      return `<path ${look}${s.alpha < 1 ? ` opacity="${s.alpha}"` : ''} d="${s.d}"/>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 108 108" width="${size}" height="${size}" aria-hidden="true">${body}</svg>`;
}
