import { blend, clamp, dot, ease, glow, line, mix, put, rgba, rnd, TAU, type Stage } from './draw.js';

/**
 * How a theme arrives, once a day: p runs 0 to 1 over the whole page and everything is gone at 1. Nothing flashes: what
 * covers the page only ever uncovers it. `m` are the event's own small drawings.
 */
type Opener = (s: Stage, p: number, m: string[]) => void;
const at = (m: string[], i: number) => m[i % m.length] ?? 'spark';
const tone = (s: Stage, i: number) => s.pal[(i % 3) as 0 | 1 | 2];
const out = (p: number, from = 0.7) => clamp((1 - p) / (1 - from));
const veil = (s: Stage, a: number, colour = s.pal[1]) => {
  s.c.fillStyle = rgba(colour, a);
  s.c.fillRect(0, 0, s.w, s.h);
};
/** Cells uncover one after another; `order` says when, 0..1. */
const cells = (
  s: Stage,
  p: number,
  size: number,
  order: (x: number, y: number, i: number) => number,
  draw: (x: number, y: number, q: number, i: number) => void,
) => {
  for (let y = 0, i = 0; y * size < s.h; y++)
    for (let x = 0; x * size < s.w; x++, i++) {
      const q = clamp((p * 1.5 - order((x * size) / s.w, (y * size) / s.h, i) * 0.9) / 0.5);
      if (q < 1) draw(x * size, y * size, q, i);
    }
};
/** Drawings thrown out from a point. */
const throwOut = (
  s: Stage,
  p: number,
  m: string[],
  n: number,
  o: { x?: number; y?: number; from?: number; to?: number; fall?: number; size?: number; spin?: number } = {},
) => {
  const [x, y] = [s.w * (o.x ?? 0.5), s.h * (o.y ?? 0.45)];
  const far = Math.hypot(s.w, s.h) * 0.55;
  for (let i = 0; i < n; i++) {
    const a = mix(o.from ?? 0, o.to ?? TAU, (i + rnd(i, 1) * 0.7) / n);
    const d = ease(p * 1.1) * far * (0.25 + rnd(i, 2) * 0.8);
    put(
      s,
      at(m, i),
      x + Math.cos(a) * d,
      y + Math.sin(a) * d + (o.fall ?? 0) * p * p * s.h,
      (o.size ?? 44) * (0.6 + rnd(i, 3) * 0.8),
      (o.spin ?? 2) * p * (i % 2 ? 1 : -1),
      out(p, 0.55),
    );
  }
};
const shower = (s: Stage, p: number, m: string[], n: number, dir: 1 | -1, size = 42) => {
  for (let i = 0; i < n; i++) {
    const q = clamp(p * 1.5 - rnd(i, 1) * 0.5);
    const y = dir > 0 ? mix(-60, s.h + 60, q) : mix(s.h + 60, -60, q);
    put(
      s,
      at(m, i),
      rnd(i, 2) * s.w + Math.sin(q * 6 + i) * 38,
      y,
      size * (0.6 + rnd(i, 3) * 0.8),
      q * 4 * (rnd(i, 4) - 0.5),
      1,
      Math.cos(q * 7 + i) * 0.6 + 0.4,
    );
  }
};
const strokes = (
  s: Stage,
  p: number,
  n: number,
  w: number,
  colour: (i: number) => string,
  path: (i: number, q: number) => readonly [number, number],
  fade = 0.7,
) => {
  for (let i = 0; i < n; i++) {
    const head = clamp(p * 1.7 - (i / n) * 0.5);
    const pts = Array.from({ length: Math.max(2, Math.round(70 * head)) }, (_, j) => path(i, j / 70));
    s.c.globalAlpha = out(p, fade);
    line(s.c, pts, colour(i), w);
  }
  s.c.globalAlpha = 1;
};

export const OPENERS: Record<string, Opener> = {
  arrow(s, p, m) {
    for (let i = 0; i < 5; i++) {
      const q = clamp(p * 1.7 - i * 0.12);
      const [x, y] = [mix(-80, s.w + 90, q), s.h * (0.75 - i * 0.13) - Math.sin(q * Math.PI) * s.h * 0.16];
      line(
        s.c,
        [
          [x - 230, y + 34],
          [x, y],
        ],
        rgba(s.pal[2], 0.7),
        3,
      );
      put(s, 'arrow', x, y, 78, 0.9);
      if (q > 0.5) put(s, at(m, i + 1), x - 260 * (q - 0.5), y + 40, 26, q * 5, 1 - q);
    }
  },
  bloom(s, p, m) {
    for (let ring = 0; ring < 4; ring++) {
      const q = ease(p * 1.6 - ring * 0.16);
      const n = 6 + ring * 5;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + ring * 0.3 + p * 0.7;
        const d = q * (70 + ring * Math.min(s.w, s.h) * 0.17);
        put(s, at(m, ring), s.w / 2 + Math.cos(a) * d, s.h * 0.45 + Math.sin(a) * d, 56 * q, a, out(p));
      }
    }
  },
  blueprint(s, p) {
    veil(s, 0.55 * out(p, 0.25), '#1e3a8a');
    s.c.globalAlpha = out(p);
    for (let x = 0; x < s.w; x += 44)
      line(
        s.c,
        [
          [x, 0],
          [x, s.h * clamp(p * 2.4 - x / s.w)],
        ],
        rgba('#ffffff', 0.35),
        1,
      );
    for (let y = 0; y < s.h; y += 44)
      line(
        s.c,
        [
          [0, y],
          [s.w * clamp(p * 2.4 - y / s.h), y],
        ],
        rgba('#ffffff', 0.35),
        1,
      );
    s.c.globalAlpha = 1;
  },
  bounce(s, p, m) {
    for (let i = 0; i < 14; i++) {
      const q = clamp(p * 1.3 - rnd(i, 1) * 0.3);
      const hop = Math.abs(Math.cos(q * Math.PI * 2.5)) * (1 - q);
      put(
        s,
        at(m, i),
        rnd(i, 2) * s.w + q * 60,
        s.h * (0.94 - hop * 0.95),
        66 + rnd(i, 3) * 36,
        q * 5,
        out(p, 0.8),
      );
    }
  },
  breath(s, p) {
    for (let i = 0; i < 4; i++)
      dot(
        s.c,
        s.w / 2,
        s.h * 0.45,
        Math.hypot(s.w, s.h) * 0.6 * ease(p * 1.3 - i * 0.12),
        rgba(s.pal[i % 2 ? 3 : 2], 0.16 * out(p, 0.3)),
      );
  },
  brush(s, p) {
    strokes(
      s,
      p,
      6,
      s.h / 8,
      (i) => rgba(i % 4 === 3 ? s.pal[3] : tone(s, i), 0.8),
      (i, q) => [
        (i % 2 ? 1 - q : q) * s.w * 1.1 - s.w * 0.05,
        s.h * ((i + 0.5) / 6) + Math.sin(q * 5 + i) * 18,
      ],
      0.45,
    );
  },
  burst(s, p, m) {
    glow(s.c, s.w / 2, s.h * 0.45, s.h * 0.8 * ease(p), s.pal[2], 0.45 * (1 - p));
    throwOut(s, p, m, 46, { fall: 0.3 });
  },
  chalk(s, p) {
    veil(s, 0.6 * out(p, 0.3), '#14532d');
    strokes(
      s,
      p,
      5,
      5,
      () => 'rgba(255,255,255,.85)',
      (i, q) => [s.w * (0.15 + q * 0.7), s.h * (0.2 + i * 0.15) + Math.sin(q * 34 + i) * 20 * (1 - q * 0.5)],
    );
  },
  checker(s, p) {
    const size = Math.max(70, s.w / 12);
    cells(
      s,
      p,
      size,
      (x, y) => (x + y) / 2,
      (x, y, q, i) => {
        s.c.fillStyle = rgba((Math.round(x / size) + Math.round(y / size)) % 2 ? s.pal[0] : s.pal[3], 0.92);
        const k = size * (1 - q);
        s.c.fillRect(x + (size - k) / 2, y, k, size);
        void i;
      },
    );
  },
  claw(s, p) {
    veil(s, 0.5 * out(p, 0.2), s.pal[0]);
    for (let i = 0; i < 4; i++) {
      const q = ease(p * 2.2 - i * 0.08);
      const w = 26 * Math.sin(Math.PI * clamp(p * 1.1));
      const [x, y] = [s.w * (0.28 + i * 0.13), s.h * 0.08];
      s.c.fillStyle = rgba('#1f2430', 0.85);
      s.c.beginPath();
      s.c.moveTo(x + s.w * 0.12, y);
      s.c.quadraticCurveTo(
        x + s.w * 0.1 - w,
        y + s.h * 0.4 * q,
        x + s.w * 0.12 * (1 - q),
        y + s.h * 0.82 * q,
      );
      s.c.quadraticCurveTo(x + s.w * 0.1 + w, y + s.h * 0.4 * q, x + s.w * 0.12, y);
      s.c.fill();
    }
  },
  clear(s, p) {
    // Smoke that thins out and leaves clean air.
    for (let i = 0; i < 26; i++)
      glow(
        s.c,
        rnd(i, 1) * s.w + (rnd(i, 1) - 0.5) * p * s.w,
        rnd(i, 2) * s.h - p * 90,
        210 + p * 130,
        '#94a3b8',
        0.55 * (1 - ease(p)),
      );
  },
  confetti(s, p, m) {
    for (const side of [0, 1])
      throwOut(s, p, m, 26, {
        x: side,
        y: 0.95,
        from: side ? Math.PI : -Math.PI / 2,
        to: side ? Math.PI * 1.5 : 0,
        fall: 0.6,
        size: 32,
        spin: 6,
      });
    for (let i = 0; i < 90; i++) {
      const side = i % 2;
      const a = side ? Math.PI + rnd(i, 1) * 1.4 : -rnd(i, 1) * 1.4;
      const d = ease(p) * s.w * (0.2 + rnd(i, 2) * 0.6);
      s.c.save();
      s.c.translate(side * s.w + Math.cos(a) * d, s.h * 0.95 + Math.sin(a) * d + p * p * s.h * 0.7);
      s.c.rotate(p * 12 + i);
      s.c.fillStyle = rgba(tone(s, i), out(p));
      s.c.fillRect(-5, -8, 10, 16 * Math.cos(p * 9 + i));
      s.c.restore();
    }
  },
  crayon(s, p) {
    strokes(
      s,
      p,
      7,
      26,
      (i) => rgba(['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#14b8a6'][i]!, 0.75),
      (i, q) => [q * s.w * 1.05, s.h * ((i + 0.5) / 7) + Math.sin(q * 26 + i * 2) * 30],
      0.5,
    );
  },
  curtain(s, p) {
    const open = ease(clamp((p - 0.12) / 0.88)) * (s.w / 2 + 60);
    for (const side of [-1, 1])
      for (let i = 0; i < 9; i++) {
        const w = s.w / 18;
        const x = side < 0 ? i * w - open : s.w - (i + 1) * w + open;
        const g = s.c.createLinearGradient(x, 0, x + w, 0);
        g.addColorStop(0, blend(s.pal[0], '#000000', 0.38));
        g.addColorStop(0.5, s.pal[0]);
        g.addColorStop(1, blend(s.pal[0], '#000000', 0.38));
        s.c.fillStyle = g;
        s.c.beginPath();
        s.c.moveTo(x, 0);
        s.c.lineTo(x + w + 1, 0);
        s.c.lineTo(x + w + 1, s.h - 12);
        s.c.quadraticCurveTo(x + w / 2, s.h + 16, x, s.h - 12);
        s.c.fill();
      }
  },
  dusk(s, p) {
    const g = s.c.createLinearGradient(0, 0, 0, s.h);
    const a = out(p, 0.25);
    g.addColorStop(0, rgba(blend(s.pal[1], '#000000', 0.35), 0.85 * a));
    g.addColorStop(1, rgba(s.pal[0], 0.3 * a));
    s.c.fillStyle = g;
    s.c.fillRect(0, 0, s.w, s.h);
    for (let i = 0; i < 60; i++)
      dot(
        s.c,
        rnd(i, 1) * s.w,
        rnd(i, 2) * s.h * 0.8,
        1 + rnd(i, 3) * 2,
        rgba(s.pal[3], a * clamp(p * 5 - rnd(i, 4) * 2)),
      );
  },
  fade(s, p) {
    veil(s, 0.6 * (1 - ease(p)));
  },
  flight(s, p, m) {
    for (let i = 0; i < 3; i++) {
      const q = clamp(p * 1.35 - i * 0.14);
      const pos = (v: number) =>
        [mix(-90, s.w + 90, v), s.h * (0.85 - i * 0.2) - Math.sin(v * 2.4) * s.h * 0.42] as const;
      const [x, y] = pos(q);
      s.c.setLineDash([12, 12]);
      line(
        s.c,
        Array.from({ length: 24 }, (_, j) => pos((q * j) / 23)),
        rgba(s.pal[0], 0.6 * out(p)),
        3,
      );
      s.c.setLineDash([]);
      put(s, at(m, 0), x, y, 90, 0.5 - q * 0.6);
    }
  },
  frost(s, p) {
    // Ice creeps in from the corners, then melts away.
    const q = p < 0.45 ? ease(p / 0.45) : 1;
    const a = out(p, 0.45);
    const branch = (x: number, y: number, dir: number, len: number, depth: number) => {
      const [x2, y2] = [x + Math.cos(dir) * len * q, y + Math.sin(dir) * len * q];
      line(
        s.c,
        [
          [x, y],
          [x2, y2],
        ],
        rgba('#ffffff', 0.85 * a),
        depth * 1.3,
      );
      if (depth > 1) for (const k of [-0.55, 0, 0.55]) branch(x2, y2, dir + k, len * 0.62, depth - 1);
    };
    s.c.save();
    s.c.shadowColor = rgba('#7dd3fc', a);
    s.c.shadowBlur = 9;
    const len = Math.min(s.w, s.h) * 0.2;
    branch(0, 0, 0.75, len, 4);
    branch(s.w, 0, 2.4, len, 4);
    branch(0, s.h, -0.75, len, 4);
    branch(s.w, s.h, -2.4, len, 4);
    s.c.restore();
    for (let i = 0; i < 24; i++)
      put(s, 'snowflake', rnd(i, 1) * s.w, rnd(i, 2) * s.h + p * 80, 26 + rnd(i, 3) * 36, p * 2, a * 0.9);
  },
  gantt(s, p) {
    for (let i = 0; i < 9; i++) {
      const q = ease(p * 2.2 - i * 0.12);
      s.c.fillStyle = rgba(tone(s, i), 0.8 * out(p, 0.6));
      s.c.fillRect(
        s.w * (0.04 + i * 0.07),
        s.h * (0.08 + i * 0.1),
        s.w * (0.22 + rnd(i, 1) * 0.2) * q,
        s.h * 0.055,
      );
    }
  },
  glitch(s, p) {
    // Slabs slide apart. Steps are slow, under three a second.
    const step = Math.floor(p * 6);
    for (let i = 0; i < 12; i++) {
      s.c.fillStyle = rgba(tone(s, i + step), 0.5 * (1 - p));
      s.c.fillRect(
        (rnd(i, step) - 0.3) * s.w,
        (i / 12) * s.h,
        s.w * (0.3 + rnd(i, step + 9) * 0.5),
        s.h / 18,
      );
    }
  },
  grow(s, p, m) {
    for (let i = 0; i < 11; i++) {
      const [x, q] = [((i + 0.5) / 11) * s.w, ease(p * 1.8 - rnd(i, 1) * 0.5)];
      const top = s.h * (1 - q * (0.4 + rnd(i, 2) * 0.45));
      const pts = Array.from(
        { length: 14 },
        (_, j) => [x + Math.sin(j * 0.7 + i) * 15, mix(s.h, top, j / 13)] as const,
      );
      s.c.globalAlpha = out(p);
      line(s.c, pts, '#22a35a', 5);
      for (let j = 3; j < 13; j += 3)
        put(s, 'leaf', pts[j]![0] + (j % 2 ? 17 : -17), pts[j]![1], 36 * q, j % 2 ? 0 : -1.6);
      put(s, at(m, i), x, top, 50 * q);
      s.c.globalAlpha = 1;
    }
  },
  hatch(s, p, m) {
    const q = ease((p - 0.2) / 0.8);
    s.c.save();
    s.c.globalAlpha = out(p, 0.6);
    for (const side of [-1, 1]) {
      s.c.fillStyle = blend(s.pal[3], '#ffffff', 0.4);
      s.c.beginPath();
      const mid = s.h / 2 + side * q * s.h * 0.62;
      s.c.moveTo(0, mid);
      for (let i = 0; i <= 16; i++) s.c.lineTo((i / 16) * s.w, mid + (i % 2 ? 34 : -34) * clamp(p * 5));
      s.c.lineTo(s.w, side < 0 ? -40 : s.h + 40);
      s.c.lineTo(0, side < 0 ? -40 : s.h + 40);
      s.c.fill();
      for (let i = 0; i < 16; i++)
        dot(
          s.c,
          rnd(i, 3) * s.w,
          mid + side * (60 + rnd(i, side + 5) * s.h * 0.3),
          9 + rnd(i, 4) * 12,
          rgba(tone(s, i), 0.7),
        );
    }
    s.c.restore();
    throwOut(s, q, m, 16, { size: 50 });
  },
  hexes(s, p) {
    const r = Math.max(38, s.w / 22);
    cells(
      s,
      p,
      r * 1.55,
      (x, y) => Math.hypot(x - 0.5, y - 0.45) * 1.3,
      (x, y, q) => {
        const cy = y + ((Math.round(x / (r * 1.55)) % 2) * r * 1.55) / 2;
        s.c.fillStyle = rgba(s.pal[2], 0.9);
        s.c.strokeStyle = rgba(s.pal[1], 0.7);
        s.c.lineWidth = 2;
        s.c.beginPath();
        for (let i = 0; i < 6; i++)
          s.c.lineTo(x + Math.cos((i * TAU) / 6) * r * (1 - q), cy + Math.sin((i * TAU) / 6) * r * (1 - q));
        s.c.closePath();
        s.c.fill();
        s.c.stroke();
      },
    );
  },
  ink(s, p) {
    for (let i = 0; i < 9; i++) {
      const q = ease(p * 1.8 - i * 0.08);
      const [x, y] = [rnd(i, 1) * s.w, rnd(i, 2) * s.h];
      for (let j = 0; j < 5; j++)
        glow(
          s.c,
          x + Math.cos(j * 1.3 + i) * q * 90,
          y + Math.sin(j * 1.3 + i) * q * 70,
          60 + q * 190,
          s.pal[1],
          0.24 * out(p, 0.3),
        );
    }
  },
  iris(s, p) {
    const r = ease(p) * Math.hypot(s.w, s.h) * 0.62;
    s.c.fillStyle = blend(s.pal[1], '#000000', 0.25);
    s.c.beginPath();
    s.c.rect(0, 0, s.w, s.h);
    s.c.arc(s.w / 2, s.h * 0.45, r, 0, TAU, true);
    s.c.fill();
    s.c.strokeStyle = s.pal[2];
    s.c.lineWidth = 6 * (1 - p);
    s.c.beginPath();
    s.c.arc(s.w / 2, s.h * 0.45, r + 4, 0, TAU);
    s.c.stroke();
  },
  launch(s, p, m) {
    const y = mix(s.h + 90, -190, ease(p) * ease(p));
    for (let i = 0; i < 34; i++)
      glow(
        s.c,
        s.w / 2 + (rnd(i, 1) - 0.5) * 120 * (0.4 + p),
        mix(y + 80, s.h + 30, rnd(i, 2)),
        38 + rnd(i, 3) * 58,
        i % 3 ? '#e2e8f0' : s.pal[2],
        0.5 * out(p, 0.4),
      );
    put(s, 'rocket', s.w / 2, y, 170);
    throwOut(s, p, m, 14, { y: 0.9, from: Math.PI, to: TAU, size: 28 });
  },
  leaves(s, p, m) {
    for (let i = 0; i < 70; i++) {
      const q = clamp(p * 1.35 - rnd(i, 1) * 0.35);
      put(
        s,
        at(m, i),
        mix(-90, s.w + 90, q),
        s.h * (rnd(i, 2) + Math.sin(q * 7 + i) * 0.09),
        34 + rnd(i, 3) * 46,
        q * 7 + i,
        1,
        Math.cos(q * 8 + i),
      );
    }
  },
  lights(s, p, m) {
    veil(s, 0.72 * (1 - ease(p)), blend(s.pal[1], '#000000', 0.45));
    const n = 24;
    for (let i = 0; i < n; i++) {
      const on = clamp(p * 4 - (i / n) * 2);
      const a = (i / n) * TAU - Math.PI / 2;
      const [x, y] = [s.w / 2 + Math.cos(a) * s.w * 0.4, s.h / 2 + Math.sin(a) * s.h * 0.39];
      glow(s.c, x, y, 105, s.pal[2], 0.6 * on * out(p, 0.5));
      put(s, at(m, 0), x, y, 54 * on, 0, out(p, 0.65));
    }
  },
  melt(s, p) {
    s.c.fillStyle = '#5b2c17';
    s.c.beginPath();
    s.c.moveTo(0, -20);
    for (let x = 0, i = 0; x < s.w + 60; x += 60, i++) {
      const y = s.h * 1.1 * ease(p * 1.5 - 0.05) + rnd(i, 1) * 110;
      s.c.lineTo(x, y - 70);
      s.c.quadraticCurveTo(x + 30, y - 170 * rnd(i, 2), x + 60, y - 70);
    }
    s.c.lineTo(s.w + 60, s.h + 200);
    s.c.lineTo(0, s.h + 200);
    s.c.fill();
  },
  page(s, p) {
    const q = ease(p);
    for (let i = 0; i < 4; i++) {
      const k = clamp(q * 1.45 - i * 0.14);
      if (k >= 1) continue;
      const w = s.w * Math.cos((k * Math.PI) / 2);
      const g = s.c.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, '#fffdf7');
      g.addColorStop(1, blend(s.pal[3], '#d6cbb8', 0.5));
      s.c.fillStyle = g;
      s.c.beginPath();
      s.c.moveTo(0, 0);
      s.c.lineTo(w, -k * 90);
      s.c.lineTo(w, s.h + k * 90);
      s.c.lineTo(0, s.h);
      s.c.fill();
      s.c.fillStyle = rgba(s.pal[1], 0.13);
      for (let y = 70; y < s.h - 40; y += 34) s.c.fillRect(w * 0.12, y, w * (0.5 + rnd(y, i) * 0.3), 6);
      break;
    }
  },
  papercut(s, p) {
    const n = 7;
    for (let i = 0; i < n; i++) {
      const q = ease(p * 1.7 - i * 0.09);
      const [w, x] = [s.w / n, (i * s.w) / n];
      const y = -s.h * 1.15 * q;
      s.c.fillStyle = [s.pal[0], s.pal[2], '#14b8a6', s.pal[1], '#f472b6'][i % 5]!;
      s.c.beginPath();
      s.c.rect(x, y, w + 1, s.h);
      for (let j = 0; j < 6; j++) {
        const cy = y + s.h * (0.1 + j * 0.16);
        for (const dx of [0.28, 0.72]) {
          s.c.moveTo(x + w * dx + 13, cy);
          s.c.arc(x + w * dx, cy, 13, 0, TAU, true);
        }
        s.c.moveTo(x + w * 0.5, cy + 24);
        s.c.lineTo(x + w * 0.5 - 14, cy + 44);
        s.c.lineTo(x + w * 0.5, cy + 64);
        s.c.lineTo(x + w * 0.5 + 14, cy + 44);
      }
      for (let j = 0; j < 4; j++) {
        s.c.moveTo(x + w * (j / 4), y + s.h);
        s.c.arc(x + w * ((j + 0.5) / 4), y + s.h, w / 8, 0, Math.PI);
      }
      s.c.fill('evenodd');
    }
  },
  part(s, p) {
    const q = ease(p) * (s.w / 2 + 80);
    for (const side of [-1, 1]) {
      const g = s.c.createLinearGradient(side < 0 ? 0 : s.w, 0, s.w / 2, 0);
      g.addColorStop(0, s.pal[1]);
      g.addColorStop(1, s.pal[0]);
      s.c.fillStyle = g;
      s.c.beginPath();
      const edge = s.w / 2 + side * q;
      s.c.moveTo(edge, 0);
      for (let y = 0; y <= s.h + 20; y += 20) s.c.lineTo(edge + Math.sin(y / 46 + p * 10) * 22, y);
      s.c.lineTo(side < 0 ? -10 : s.w + 10, s.h);
      s.c.lineTo(side < 0 ? -10 : s.w + 10, 0);
      s.c.fill();
    }
  },
  pixels(s, p) {
    const size = Math.max(30, s.w / 26);
    cells(
      s,
      p,
      size,
      (_, __, i) => rnd(i, 1),
      (x, y, q, i) => {
        s.c.fillStyle = rgba(i % 5 ? tone(s, i) : s.pal[3], 0.85);
        const k = size * (1 - q);
        s.c.fillRect(x + (size - k) / 2, y + (size - k) / 2, k, k);
      },
    );
  },
  pulse(s, p) {
    const y0 = s.h * 0.45;
    const shape = (x: number) => {
      const v = ((x / s.w) * 4) % 1;
      return v < 0.36 ? 0 : v < 0.42 ? 26 : v < 0.5 ? -150 : v < 0.57 ? 90 : v < 0.62 ? -20 : 0;
    };
    strokes(
      s,
      p,
      1,
      6,
      () => s.pal[0],
      (_, q) => [q * s.w * 1.02, y0 + shape(q * s.w)],
      0.6,
    );
    for (let i = 0; i < 3; i++) {
      s.c.strokeStyle = rgba(s.pal[2], 0.5 * (1 - p));
      s.c.lineWidth = 5;
      s.c.beginPath();
      s.c.arc(s.w / 2, y0, Math.max(0, ease(p - i * 0.12)) * s.w * 0.6, 0, TAU);
      s.c.stroke();
    }
  },
  rays(s, p) {
    s.c.save();
    s.c.translate(s.w / 2, s.h * 0.45);
    s.c.rotate(p * 0.7);
    for (let i = 0; i < 16; i++) {
      s.c.rotate(TAU / 16);
      s.c.fillStyle = rgba(
        ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#8b5cf6'][i % 5]!,
        0.34 * out(p, 0.35),
      );
      s.c.beginPath();
      s.c.moveTo(0, 0);
      s.c.lineTo(-s.w * 0.09, -s.w * ease(p * 1.5));
      s.c.lineTo(s.w * 0.09, -s.w * ease(p * 1.5));
      s.c.fill();
    }
    s.c.restore();
  },
  ribbons(s, p, m) {
    strokes(
      s,
      p,
      3,
      s.h * 0.075,
      (i) => rgba(tone(s, i), 0.85),
      (i, q) => [q * s.w * 1.1 - 20, s.h * (0.28 + i * 0.2) + Math.sin(q * 6 + i) * s.h * 0.12],
      0.6,
    );
    shower(s, p, m, 16, 1, 34);
  },
  rise(s, p, m) {
    const y = mix(s.h * 1.2, s.h * 0.3, ease(p));
    glow(s.c, s.w / 2, y, s.h * 0.95, s.pal[2], 0.75 * out(p, 0.35));
    dot(s.c, s.w / 2, y, s.h * 0.15, rgba(blend(s.pal[2], '#ffffff', 0.4), out(p, 0.4)));
    shower(s, p, m, 22, -1);
  },
  scanline(s, p) {
    const y = mix(-30, s.h + 30, ease(p));
    s.c.fillStyle = rgba('#0b1020', 0.62 * out(p, 0.8));
    s.c.fillRect(0, y, s.w, s.h);
    s.c.fillStyle = '#a5f3fc';
    s.c.fillRect(0, y - 3, s.w, 6);
    const g = s.c.createLinearGradient(0, y - 90, 0, y);
    g.addColorStop(0, 'rgba(165,243,252,0)');
    g.addColorStop(1, 'rgba(165,243,252,.42)');
    s.c.fillStyle = g;
    s.c.fillRect(0, y - 90, s.w, 90);
  },
  scrub(s, p) {
    for (let i = 0; i < 70; i++) {
      const q = clamp(p * 1.7 - (rnd(i, 1) * 0.35 + (i % 7) * 0.05));
      put(
        s,
        'bubble',
        rnd(i, 2) * s.w + Math.sin(q * 9) * 34,
        rnd(i, 3) * s.h - q * 90,
        (60 + rnd(i, 4) * 90) * Math.sin(q * Math.PI),
        0,
        0.9,
      );
    }
  },
  shutter(s, p) {
    const n = 12;
    for (let i = 0; i < n; i++) {
      const q = ease(p * 1.6 - (i / n) * 0.45);
      s.c.fillStyle = i % 2 ? s.pal[1] : blend(s.pal[1], s.pal[0], 0.35);
      const h = s.h / n;
      s.c.fillRect(0, i * h, s.w, (h + 1) * (1 - q));
    }
  },
  splash(s, p, m) {
    const y = s.h * (1 - Math.sin(Math.PI * clamp(p * 1.15)) * 0.85);
    s.c.fillStyle = rgba(blend(s.pal[0], '#38bdf8', 0.4), 0.72);
    s.c.beginPath();
    s.c.moveTo(0, s.h);
    for (let x = 0; x <= s.w + 20; x += 20)
      s.c.lineTo(x, y + Math.sin(x / 90 + p * 9) * 26 + Math.sin(x / 37 + p * 13) * 11);
    s.c.lineTo(s.w, s.h);
    s.c.fill();
    throwOut(s, p, ['drop', ...m], 34, { y: 1, from: Math.PI, to: TAU, fall: 0.9 });
  },
  stamps(s, p, m) {
    for (let i = 0; i < 16; i++) {
      const q = clamp(p * 2.4 - (i / 16) * 1.3);
      if (q <= 0) continue;
      put(
        s,
        at(m, i),
        s.w * (0.06 + (i / 16) * 0.9),
        s.h * (0.3 + (i % 2) * 0.24 + Math.sin(i * 0.6) * 0.1),
        82 * mix(1.7, 1, ease(q * 2.5)),
        rnd(i, 1) - 0.5,
        Math.min(1, q * 4) * out(p),
      );
    }
  },
  steam(s, p) {
    for (let i = 0; i < 22; i++) {
      const q = clamp(p * 1.4 - rnd(i, 1) * 0.4);
      glow(
        s.c,
        ((i + 0.5) / 22) * s.w + Math.sin(q * 6 + i) * 44,
        s.h * (1.1 - q * 1.1),
        90 + q * 150,
        '#ffffff',
        0.62 * Math.sin(q * Math.PI),
      );
    }
    strokes(
      s,
      p,
      5,
      9,
      () => rgba(s.pal[2], 0.55),
      (i, q) => [s.w * (0.18 + i * 0.16) + Math.sin(q * 9 + i) * 34, s.h * (1 - q)],
    );
  },
  sweep(s, p, m) {
    const x = mix(-0.4, 1.3, ease(p)) * s.w;
    const g = s.c.createLinearGradient(x - s.w * 0.34, 0, x + 40, 0);
    g.addColorStop(0, rgba(s.pal[2], 0));
    g.addColorStop(0.75, rgba(s.pal[2], 0.6));
    g.addColorStop(1, rgba(s.pal[3], 0));
    s.c.fillStyle = g;
    s.c.save();
    s.c.transform(1, 0, -0.25, 1, s.h * 0.12, 0);
    s.c.fillRect(x - s.w * 0.4, 0, s.w * 0.5, s.h);
    s.c.restore();
    for (let i = 0; i < 26; i++)
      put(
        s,
        at(m, i),
        x - rnd(i, 1) * s.w * 0.28,
        rnd(i, 2) * s.h,
        30 + rnd(i, 3) * 36,
        p * 4 + i,
        Math.sin(p * Math.PI),
      );
  },
  thread(s, p, m) {
    strokes(
      s,
      p,
      5,
      4,
      (i) => tone(s, i),
      (i, q) => [q * s.w * 1.04, s.h * (0.45 + Math.sin(q * 8 + i * 1.26) * 0.23 * (1 - q * 0.55))],
    );
    const q = clamp(p * 1.7);
    if (q < 1) put(s, at(m, 0), q * s.w * 1.04, s.h * 0.45, 84, q * 5);
  },
  tiles(s, p) {
    const size = Math.max(64, s.w / 14);
    cells(
      s,
      p,
      size,
      (x, y) => Math.abs(x - 0.5) + Math.abs(y - 0.5),
      (x, y, q, i) => {
        const k = (size / 2) * (1 - q);
        const [cx, cy] = [x + size / 2, y + size / 2];
        s.c.fillStyle = tone(s, i);
        s.c.fillRect(cx - k, cy - k, k * 2, k * 2);
        s.c.fillStyle = s.pal[3];
        s.c.beginPath();
        s.c.moveTo(cx, cy - k * 0.8);
        s.c.lineTo(cx + k * 0.8, cy);
        s.c.lineTo(cx, cy + k * 0.8);
        s.c.lineTo(cx - k * 0.8, cy);
        s.c.fill();
      },
    );
  },
  wash(s, p) {
    for (let i = 0; i < 16; i++) {
      const q = ease(p * 1.7 - rnd(i, 1) * 0.45);
      const [x, y] = [rnd(i, 2) * s.w, rnd(i, 3) * s.h];
      const colour = i % 4 === 3 ? s.pal[3] : tone(s, i);
      for (let j = 0; j < 4; j++)
        glow(
          s.c,
          x + Math.cos(j * 1.6 + i) * q * 90,
          y + Math.sin(j * 1.6 + i) * q * 70,
          q * s.h * 0.34,
          colour,
          0.55 * out(p, 0.35),
        );
    }
  },
  wave(s, p, m) {
    const x = mix(-0.1, 1.25, ease(p)) * s.w;
    for (let i = 0; i < 3; i++) {
      s.c.fillStyle = rgba(i === 1 ? s.pal[3] : tone(s, i), 0.8);
      s.c.beginPath();
      const from = x - i * 60;
      s.c.moveTo(s.w + 40, 0);
      for (let y = 0; y <= s.h + 20; y += 20) s.c.lineTo(from + Math.sin(y / 80 + p * 7 + i) * 44, y);
      s.c.lineTo(s.w + 40, s.h + 20);
      if (from < s.w + 60) s.c.fill();
    }
    for (let i = 0; i < 14; i++)
      put(s, at(m, i), x - 80 - rnd(i, 1) * 190, rnd(i, 2) * s.h, 42, p * 4 + i, out(p));
  },
  wing(s, p, m) {
    for (let i = 0; i < 13; i++) {
      const q = clamp(p * 1.35 - rnd(i, 1) * 0.3);
      put(
        s,
        at(m, i),
        mix(-80, s.w + 80, q),
        s.h * (0.85 - q * 0.55 - rnd(i, 2) * 0.3) + Math.sin(q * 11 + i) * 22,
        52 + rnd(i, 3) * 40,
        -0.15,
        1,
        1,
        0.65 + Math.abs(Math.sin(q * 20 + i)) * 0.4,
      );
    }
  },
};
