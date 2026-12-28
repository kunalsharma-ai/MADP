import { blend, clamp, dot, ease, glow, line, mix, put, rgba, rnd, TAU, wrap, type Stage } from './draw.js';

/** Paints one moving layer. `m` are its motifs, `n` its amount, `k` keeps two layers of one scene different. */
type Layer = (s: Stage, m: string[], n: number, k: number) => void;

const many = (s: Stage, n: number) =>
  Math.max(1, Math.round(n * s.density * clamp(Math.sqrt(s.w / 1100), 0.45, 1.25)));
const unit = (s: Stage) => clamp(Math.min(s.h, s.w * 0.5) / 260, 0.7, 1.5);
const pick = (m: string[], i: number) => m[i % m.length] ?? 'mote';
const ink = (s: Stage, i: number) => s.pal[(i % 3) as 0 | 1 | 2];
/** A bright line on a dark scene, a quiet one on a light page. */
const lit = (s: Stage) => (s.dark ? s.pal[3] : s.pal[0]);

/** Motifs that travel through the scene and come back on the other side. */
const travel =
  (o: {
    vx?: number;
    vy?: number;
    sway?: number;
    spin?: number;
    size?: number;
    tumble?: boolean;
    a?: number;
  }): Layer =>
  (s, m, n, k) => {
    const u = unit(s);
    for (let i = 0; i < many(s, n); i++) {
      const near = 0.55 + rnd(i, k + 1) * 0.75;
      const size = (o.size ?? 26) * near * u;
      const x =
        rnd(i, k + 2) * (s.w + 160) +
        (o.vx ?? 0) * near * s.t +
        Math.sin(s.t * (0.5 + rnd(i, k) * 0.6) + i) * (o.sway ?? 0) * u;
      const y = rnd(i, k + 3) * (s.h + 120) + (o.vy ?? 0) * near * s.t;
      const turn = o.spin
        ? s.t * o.spin * (rnd(i, k + 4) - 0.5) * 2 + rnd(i, k + 5) * TAU
        : Math.sin(s.t * 0.8 + i) * 0.16;
      const flat = o.tumble ? Math.cos(s.t * (0.8 + rnd(i, k + 6)) + i) : 1;
      put(
        s,
        pick(m, i),
        wrap(x, s.w + 160) - 80,
        wrap(y, s.h + 120) - 60,
        size,
        turn,
        (o.a ?? 0.95) * (0.55 + near * 0.35),
        flat,
      );
    }
  };
/** Motifs that stand still and breathe where they are. */
const scatter: Layer = (s, m, n, k) => {
  const u = unit(s);
  const count = many(s, n);
  for (let i = 0; i < count; i++) {
    const p = 0.5 + Math.sin(s.t * (0.5 + rnd(i, k) * 0.5) + i * 2) * 0.5;
    put(
      s,
      pick(m, i),
      ((i + 0.2 + rnd(i, k + 2) * 0.6) / count) * s.w,
      (0.08 + rnd(i, k + 3) * 0.7) * s.h,
      (20 + rnd(i, k + 4) * 22) * u * (0.85 + p * 0.2),
      (rnd(i, k + 5) - 0.5) * 0.7 + Math.sin(s.t * 0.4 + i) * 0.1,
      0.35 + p * 0.5,
    );
  }
};
const wave = (s: Stage, y: number, amp: number, len: number, speed: number, colour: string) => {
  const { c } = s;
  c.fillStyle = colour;
  c.beginPath();
  c.moveTo(0, s.h);
  for (let x = 0; x <= s.w + 16; x += 16)
    c.lineTo(
      x,
      y + Math.sin(x / len + s.t * speed) * amp + Math.sin(x / (len * 0.43) - s.t * speed * 0.7) * amp * 0.35,
    );
  c.lineTo(s.w, s.h);
  c.fill();
};
const FIREWORK = ['sphere', 'ring', 'willow', 'chakri', 'rocket'];
const HEXA = Math.sqrt(3) / 2;
const hexPath = (s: Stage, x: number, y: number, r: number) => {
  s.c.beginPath();
  for (let i = 0; i < 6; i++) s.c.lineTo(x + Math.cos((i * TAU) / 6) * r, y + Math.sin((i * TAU) / 6) * r);
  s.c.closePath();
};

export const LAYERS: Record<string, Layer> = {
  // Sky and light
  aurora(s, _, n) {
    for (let i = 0; i < n; i++) {
      const { c } = s;
      const colour = ink(s, i + 1);
      const g = c.createLinearGradient(0, 0, 0, s.h);
      g.addColorStop(0, rgba(colour, 0));
      g.addColorStop(0.45, rgba(blend(colour, s.pal[3], 0.35), 0.3));
      g.addColorStop(1, rgba(colour, 0));
      c.fillStyle = g;
      c.beginPath();
      for (let x = 0; x <= s.w + 24; x += 24)
        c.lineTo(x, s.h * (0.1 + i * 0.1) + Math.sin(x / 210 + s.t * 0.22 + i * 1.7) * s.h * 0.13);
      for (let x = s.w + 24; x >= 0; x -= 24)
        c.lineTo(x, s.h * (0.55 + i * 0.12) + Math.sin(x / 170 + s.t * 0.3 + i * 2.3) * s.h * 0.12);
      c.fill();
    }
  },
  sunrise(s) {
    const x = s.w * 0.72;
    const y = s.h * (0.86 - 0.12 * ease(s.t / 6));
    const { c } = s;
    glow(c, x, y, s.h * 1.15, s.pal[2], 0.6);
    c.save();
    c.translate(x, y);
    c.rotate(s.t * 0.03);
    for (let i = 0; i < 18; i++) {
      c.rotate(TAU / 18);
      c.fillStyle = rgba(s.pal[3], 0.11);
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(-s.h * 0.1, -s.h * 1.7);
      c.lineTo(s.h * 0.1, -s.h * 1.7);
      c.fill();
    }
    c.restore();
    dot(c, x, y, s.h * 0.24, rgba(blend(s.pal[2], '#ffffff', 0.35), 0.9));
  },
  moon(s) {
    const [x, y, r] = [s.w * (s.front ? 0.58 : 0.88), s.h * 0.27, Math.min(s.h * 0.16, 58)];
    glow(s.c, x, y, r * 3.6, s.pal[3], 0.4 + Math.sin(s.t * 0.6) * 0.06);
    dot(s.c, x, y, r, blend(s.pal[3], '#ffffff', 0.35));
    for (const [dx, dy, q] of [
      [-0.3, -0.2, 0.2],
      [0.25, 0.3, 0.26],
      [0.3, -0.35, 0.12],
    ] as const)
      dot(s.c, x + dx * r, y + dy * r, q * r, rgba(s.pal[2], 0.18));
  },
  stars(s, _, n, k) {
    for (let i = 0; i < many(s, n); i++) {
      const tw = 0.5 + Math.sin(s.t * (0.8 + rnd(i, k) * 1.6) + i * 3) * 0.5;
      dot(
        s.c,
        rnd(i, k + 1) * s.w,
        rnd(i, k + 2) * s.h * 0.75,
        0.7 + rnd(i, k + 3) * 1.5,
        rgba(lit(s), 0.2 + tw * 0.75),
      );
      if (i % 9 === 0)
        put(s, 'spark', rnd(i, k + 1) * s.w, rnd(i, k + 2) * s.h * 0.75, 9 + tw * 9, 0, tw * 0.9);
    }
  },
  beams(s, _, n) {
    const { c } = s;
    for (let i = 0; i < n; i++) {
      const at = ((i + 0.5) / n) * s.w;
      const lean = Math.sin(s.t * 0.35 + i * 1.9) * 0.42;
      const g = c.createLinearGradient(at, s.h, at + lean * s.h, 0);
      const colour = ink(s, i);
      g.addColorStop(0, rgba(blend(colour, s.pal[3], 0.5), 0.34));
      g.addColorStop(1, rgba(colour, 0));
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(at - 5, s.h);
      c.lineTo(at + 5, s.h);
      c.lineTo(at + lean * s.h * 1.7 + s.h * 0.17, -10);
      c.lineTo(at + lean * s.h * 1.7 - s.h * 0.17, -10);
      c.fill();
    }
  },
  bokeh(s, _, n, k) {
    for (let i = 0; i < many(s, n); i++) {
      const r = (12 + rnd(i, k) * 34) * unit(s);
      const x = rnd(i, k + 1) * s.w + Math.sin(s.t * 0.2 + i) * 22;
      const y = rnd(i, k + 2) * s.h + Math.cos(s.t * 0.17 + i * 2) * 14;
      const a = 0.1 + (0.5 + Math.sin(s.t * 0.6 + i) * 0.5) * 0.14;
      dot(s.c, x, y, r, rgba(ink(s, i + 1), a));
      s.c.strokeStyle = rgba(s.pal[3], a * 1.1);
      s.c.lineWidth = 1.2;
      s.c.stroke();
    }
  },
  breath(s, _, n) {
    const [x, y] = [s.w * 0.76, s.h * 0.52];
    for (let i = n; i > 0; i--) {
      const r = s.h * (0.16 + i * 0.15) * (1 + Math.sin(s.t * 0.75 - i * 0.5) * 0.09);
      dot(s.c, x, y, r, rgba(s.pal[(i % 2 ? 3 : 2) as 2 | 3], 0.09));
    }
  },
  fog(s, _, n) {
    for (let i = 0; i < n * 3; i++)
      glow(
        s.c,
        wrap(rnd(i, 1) * s.w + s.t * (6 + rnd(i, 2) * 8), s.w + 400) - 200,
        s.h * (0.55 + rnd(i, 3) * 0.45),
        130 + rnd(i, 4) * 130,
        blend(s.pal[3], '#ffffff', 0.5),
        0.15,
      );
  },
  smoke(s, _, n) {
    for (let i = 0; i < n * 4; i++) {
      const p = (s.t * 0.07 + rnd(i, 1)) % 1;
      const x = ((i % n) + 0.5) * (s.w / n) + Math.sin(p * 5 + i) * 34;
      glow(
        s.c,
        x,
        s.h * (1.02 - p * 0.95),
        24 + p * 90,
        blend(s.pal[3], '#ffffff', 0.4),
        0.2 * Math.sin(p * Math.PI),
      );
    }
  },
  clouds(s, _, n, k) {
    for (let i = 0; i < n; i++) {
      const size = (90 + rnd(i, k) * 110) * unit(s);
      put(
        s,
        'cloudlet',
        wrap(rnd(i, k + 1) * s.w + s.t * (5 + rnd(i, k + 2) * 9), s.w + size * 2) - size,
        s.h * (0.08 + rnd(i, k + 3) * 0.3),
        size,
        0,
        s.dark ? 0.32 : 0.75,
      );
    }
  },
  rainbow(s) {
    const [x, y, r] = [s.w * 0.7, s.h * 1.02, Math.min(s.h * 0.95, s.w * 0.42)];
    s.c.lineWidth = r * 0.055;
    ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#8b5cf6'].forEach((colour, i) => {
      s.c.strokeStyle = rgba(colour, 0.62);
      s.c.beginPath();
      s.c.arc(x, y, r - i * r * 0.055, Math.PI, Math.PI + Math.PI * ease(s.t / 3));
      s.c.stroke();
    });
  },
  prism(s) {
    const x = s.w * 0.76;
    ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#8b5cf6'].forEach((colour, i) => {
      s.c.fillStyle = rgba(colour, 0.26 + Math.sin(s.t + i) * 0.06);
      s.c.beginPath();
      s.c.moveTo(x, s.h * 0.5);
      s.c.lineTo(s.w + 20, s.h * (0.12 + i * 0.13));
      s.c.lineTo(s.w + 20, s.h * (0.24 + i * 0.13));
      s.c.fill();
    });
    line(
      s.c,
      [
        [s.w * 0.42, s.h * 0.72],
        [x, s.h * 0.5],
      ],
      rgba('#ffffff', 0.8),
      3,
    );
  },
  irisring(s, _, n) {
    for (let i = 0; i < n; i++) {
      const r = s.h * (0.3 + i * 0.16);
      s.c.save();
      s.c.translate(s.w * 0.76, s.h * 0.5);
      s.c.rotate(s.t * 0.1 * (i % 2 ? -1 : 1));
      s.c.strokeStyle = rgba(ink(s, i + 1), 0.4);
      s.c.lineWidth = 10;
      s.c.setLineDash([3, 7]);
      s.c.beginPath();
      s.c.arc(0, 0, r, 0, TAU);
      s.c.stroke();
      s.c.restore();
    }
  },

  // Fire, fireworks, party
  fireworks(s, m, n) {
    const kind = FIREWORK.indexOf(m[0] ?? 'sphere');
    const { c } = s;
    c.save();
    c.globalCompositeOperation = s.dark ? 'lighter' : 'source-over';
    for (let i = 0; i < n + 1; i++) {
      const every = 3.4 + rnd(i, 1) * 1.8;
      const round = Math.floor(s.t / every + rnd(i, 2));
      const p = (s.t / every + rnd(i, 2)) % 1;
      const x = s.w * (0.12 + rnd(i * 13 + round, 3) * 0.8);
      const y = s.h * (0.14 + rnd(i * 13 + round, 4) * 0.34);
      const colour = blend(ink(s, round + i), s.dark ? '#ffffff' : s.pal[0], 0.25);
      if (kind === 3) {
        // The ground wheel: sparks thrown off a spinning point.
        const [gx, gy] = [s.w * (0.2 + (i / (n + 1)) * 0.66), s.h * 0.86];
        for (let j = 0; j < 44; j++) {
          const life = (s.t * 1.1 + j / 44) % 1;
          const a = j * 2.4 + s.t * 7 - life * 1.6;
          dot(
            c,
            gx + Math.cos(a) * life * s.h * 0.24,
            gy + Math.sin(a) * life * s.h * 0.24,
            2.3 * (1 - life) + 0.4,
            rgba(j % 3 ? s.pal[2] : s.pal[3], 1 - life),
          );
        }
        continue;
      }
      if (p < 0.24) {
        const up = ease(p / 0.24);
        line(
          c,
          [
            [x, mix(s.h, y, Math.max(0, up - 0.16))],
            [x, mix(s.h, y, up)],
          ],
          rgba(s.pal[3], 0.85),
          2,
        );
        continue;
      }
      if (kind === 4) continue;
      const q = (p - 0.24) / 0.76;
      const size = s.h * (0.3 + rnd(i + round, 5) * 0.16) * ease(q * 1.5);
      const arms = kind === 1 ? 26 : 34;
      glow(c, x, y, size * 1.1, colour, 0.35 * (1 - q));
      for (let j = 0; j < arms; j++) {
        const a = (j / arms) * TAU;
        const r = kind === 1 ? size : size * (0.45 + rnd(j, i) * 0.55);
        const fall = q * q * s.h * (kind === 2 ? 0.36 : 0.12);
        const [ex, ey] = [x + Math.cos(a) * r, y + Math.sin(a) * r * 0.92 + fall];
        if (kind === 2)
          line(
            c,
            [
              [x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.5 + fall * 0.4],
              [ex, ey],
            ],
            rgba(s.pal[2], 0.55 * (1 - q)),
            1.4,
          );
        dot(c, ex, ey, 2.5 * (1 - q * 0.6), rgba(j % 4 ? colour : s.pal[3], clamp(1.25 - q * 1.25)));
      }
    }
    c.restore();
  },
  embers(s, _, n, k) {
    for (let i = 0; i < many(s, n); i++) {
      const p = (s.t * (0.07 + rnd(i, k) * 0.1) + rnd(i, k + 1)) % 1;
      const x = rnd(i, k + 2) * s.w + Math.sin(p * 9 + i) * 16;
      dot(
        s.c,
        x,
        s.h * (1.03 - p * 0.95),
        (1 + rnd(i, k + 3) * 2.3) * (1 - p * 0.6),
        rgba(i % 3 ? s.pal[2] : s.pal[3], Math.sin(p * Math.PI) * 0.95),
      );
    }
  },
  flames(s, m, n) {
    const count = many(s, n);
    const u = unit(s);
    for (let i = 0; i < count; i++) {
      const x = ((i + 0.5) / count) * s.w;
      const y = s.h - 17 * u - (i % 2) * 7 * u;
      const live = Math.sin(s.t * 8 + i * 5) * 0.12 + Math.sin(s.t * 13 + i) * 0.08;
      glow(s.c, x, y - 12 * u, 46 * u, s.pal[2], 0.5 + live);
      put(s, pick(m, i), x, y, 40 * u, 0, 1, 1, 1 + live * 0.12);
    }
  },
  candlecount(s) {
    // One candle more each evening.
    const u = unit(s);
    for (let i = 0; i < 9; i++) {
      const x = s.w * 0.5 + (i - 4) * 34 * u;
      const y = s.h - 26 * u - (i === 4 ? 9 * u : 0);
      const on = i === 4 || (i < 4 ? i : i - 1) < s.day;
      if (on) glow(s.c, x, y - 20 * u, 36 * u, '#fbbf24', 0.5 + Math.sin(s.t * 7 + i * 3) * 0.1);
      s.c.fillStyle = s.pal[(i % 2 ? 2 : 3) as 2 | 3];
      s.c.fillRect(x - 3.5 * u, y - 12 * u, 7 * u, 42 * u);
      if (on) put(s, 'flame', x, y - 21 * u, 18 * u, 0, 1, 1, 1 + Math.sin(s.t * 9 + i) * 0.08);
    }
  },
  countdown(s) {
    // Sixty ticks round the centrepiece, one lit each second.
    if (!s.front) return;
    const [x, y, r] = [s.w * 0.77, s.h * 0.53, Math.min(s.h * 0.44, s.w * 0.2)];
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * TAU - Math.PI / 2;
      const long = i % 5 ? 0.94 : 0.89;
      const on = i <= Math.floor(s.t) % 60;
      line(
        s.c,
        [
          [x + Math.cos(a) * r * long, y + Math.sin(a) * r * long],
          [x + Math.cos(a) * r, y + Math.sin(a) * r],
        ],
        rgba(on ? s.pal[2] : s.pal[3], on ? 0.95 : 0.3),
        3,
      );
    }
  },
  confetti(s, _, n, k) {
    for (let i = 0; i < many(s, n) * 2; i++) {
      const y = wrap(rnd(i, k) * s.h + s.t * (22 + rnd(i, k + 1) * 30), s.h + 30) - 15;
      s.c.save();
      s.c.translate(rnd(i, k + 2) * s.w + Math.sin(s.t + i) * 14, y);
      s.c.rotate(s.t * (rnd(i, k + 3) - 0.5) * 3 + i);
      s.c.scale(1, Math.cos(s.t * 2.2 + i * 2));
      s.c.fillStyle = rgba(ink(s, i), 0.9);
      if (i % 4) s.c.fillRect(-3, -5, 6, 10);
      else dot(s.c, 0, 0, 3.6, s.pal[3]);
      s.c.restore();
    }
  },
  powder(s, _, n) {
    for (let i = 0; i < n; i++) {
      const every = 5.5;
      const p = (s.t / every + rnd(i, 1)) % 1;
      const round = Math.floor(s.t / every + rnd(i, 1));
      const [x, y] = [rnd(i + round * 7, 2) * s.w, s.h * (0.2 + rnd(i + round * 7, 3) * 0.65)];
      const r = s.h * (0.12 + ease(p) * 0.42);
      const colour = i % 4 === 3 ? s.pal[3] : ink(s, i);
      for (let j = 0; j < 4; j++)
        glow(
          s.c,
          x + Math.cos(j * 1.7 + i) * r * 0.35,
          y + Math.sin(j * 1.7 + i) * r * 0.3,
          r,
          colour,
          0.34 * (1 - p),
        );
    }
  },
  splat(s, _, n) {
    for (let i = 0; i < n; i++) {
      const [x, y, r] = [
        rnd(i, 21) * s.w,
        s.h * (0.12 + rnd(i, 22) * 0.76),
        (20 + rnd(i, 23) * 30) * unit(s) * ease((s.t - i * 0.25) * 2),
      ];
      const colour = rgba(i % 4 === 3 ? s.pal[3] : ink(s, i), 0.5);
      dot(s.c, x, y, r, colour);
      for (let j = 0; j < 8; j++) {
        const a = j * 0.785 + rnd(i * 9 + j, 1);
        const d = r * (1.05 + rnd(i * 9 + j, 2) * 0.7);
        dot(s.c, x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.12 + rnd(i * 9 + j, 3) * 0.16), colour);
      }
    }
  },
  flash(s, _, n) {
    // Camera lights in the crowd: small, soft, slower than twice a second.
    for (let i = 0; i < n; i++) {
      const p = (s.t / (3 + i) + rnd(i, 1)) % 1;
      const round = Math.floor(s.t / (3 + i) + rnd(i, 1));
      const a = p < 0.3 ? Math.sin((p / 0.3) * Math.PI) : 0;
      const [x, y] = [rnd(i + round * 5, 2) * s.w, s.h * (0.2 + rnd(i + round * 5, 3) * 0.6)];
      glow(s.c, x, y, 46, '#ffffff', a * 0.4);
      put(s, 'spark', x, y, 34 * a, 0, a);
    }
  },

  // Water and weather
  waves(s, _, n) {
    for (let i = 0; i < n; i++) {
      const p = (i + 1) / n;
      wave(
        s,
        s.h * (0.74 + p * 0.17),
        5 + p * 5,
        90 - p * 30,
        (i % 2 ? -1 : 1) * (0.5 + p * 0.5),
        rgba(blend(s.pal[1], s.pal[(i % 2 ? 0 : 3) as 0 | 3], 0.22), 0.36),
      );
    }
  },
  ripples(s, _, n) {
    for (let i = 0; i < n; i++) {
      const p = (s.t * 0.2 + rnd(i, 1)) % 1;
      const round = Math.floor(s.t * 0.2 + rnd(i, 1));
      const [x, y] = [rnd(i + round * 11, 2) * s.w, s.h * (0.72 + rnd(i + round * 11, 3) * 0.24)];
      s.c.strokeStyle = rgba(s.pal[3], 0.6 * (1 - p));
      s.c.lineWidth = 2;
      for (const q of [p, p * 0.6]) {
        s.c.beginPath();
        s.c.ellipse(x, y, q * 90, q * 22, 0, 0, TAU);
        s.c.stroke();
      }
    }
  },
  splash(s, _, n) {
    for (let i = 0; i < n; i++) {
      const every = 2.4 + rnd(i, 1) * 1.6;
      const p = (s.t / every + rnd(i, 2)) % 1;
      const round = Math.floor(s.t / every + rnd(i, 2));
      const x = rnd(i + round * 3, 3) * s.w;
      for (let j = 0; j < 9; j++) {
        const vx = (rnd(j, i) - 0.5) * 130;
        const up = 120 + rnd(j, i + 9) * 150;
        dot(
          s.c,
          x + vx * p,
          s.h * 0.95 - (up * p - 230 * p * p) * unit(s),
          1.6 + rnd(j, 3) * 3.4 * (1 - p),
          rgba(j % 3 ? s.pal[3] : '#ffffff', 0.85 * (1 - p)),
        );
      }
    }
  },
  rain(s, _, n, k) {
    for (let i = 0; i < many(s, n) * 1.6; i++) {
      const near = 0.5 + rnd(i, k) * 0.6;
      const [x, y] = [rnd(i, k + 1) * s.w, wrap(rnd(i, k + 2) * s.h + s.t * 260 * near, s.h + 30) - 15];
      line(
        s.c,
        [
          [x, y],
          [x - 2, y + 15 * near],
        ],
        rgba(lit(s), 0.4 * near),
        1.5,
      );
    }
  },
  snow(s, _, n, k) {
    for (let i = 0; i < many(s, n) * 1.5; i++) {
      const near = 0.4 + rnd(i, k) * 0.9;
      const x = wrap(rnd(i, k + 1) * s.w + Math.sin(s.t * 0.5 + i) * 18 + s.t * 5, s.w + 10) - 5;
      dot(
        s.c,
        x,
        wrap(rnd(i, k + 2) * s.h + s.t * 24 * near, s.h + 10) - 5,
        near * 2.5,
        rgba(s.dark ? '#ffffff' : blend(s.pal[1], '#ffffff', 0.65), 0.35 + near * 0.5),
      );
    }
  },
  wind(s, _, n) {
    for (let i = 0; i < n; i++) {
      const p = (s.t * 0.16 + rnd(i, 1)) % 1;
      const y = s.h * (0.12 + rnd(i, 2) * 0.7);
      const x = -200 + p * (s.w + 400);
      const pts = Array.from(
        { length: 14 },
        (_, j) => [x - j * 13, y + Math.sin(j * 0.5 + s.t * 2) * 7] as const,
      );
      line(s.c, pts, rgba(lit(s), 0.4 * Math.sin(p * Math.PI)), 2.4);
    }
  },
  bubbles(s, _, n, k) {
    for (let i = 0; i < many(s, n); i++) {
      const p = (s.t * (0.05 + rnd(i, k) * 0.07) + rnd(i, k + 1)) % 1;
      put(
        s,
        'bubble',
        rnd(i, k + 2) * s.w + Math.sin(p * 8 + i) * 14,
        s.h * (1.08 - p * 1.2),
        (9 + rnd(i, k + 3) * 24) * unit(s),
        0,
        0.75 * Math.sin(p * Math.PI),
      );
    }
  },
  melt(s) {
    const { c } = s;
    c.fillStyle = '#5b2c17';
    c.beginPath();
    c.moveTo(0, 0);
    const step = 46;
    for (let x = 0, i = 0; x < s.w + step; x += step, i++) {
      const len = s.h * (0.05 + rnd(i, 4) * 0.2 * (0.75 + Math.sin(s.t * 0.4 + i) * 0.25));
      c.quadraticCurveTo(x + 4, len * 1.5, x + step / 2, len * 1.5);
      c.quadraticCurveTo(x + step - 4, len * 1.5, x + step, s.h * 0.035);
    }
    c.lineTo(s.w + step, 0);
    c.fill();
  },

  // Things that travel
  fall: travel({ vy: 26, sway: 22, spin: 0.5, tumble: true }),
  drift: travel({ vx: 17, sway: 6, size: 32 }),
  rise: travel({ vy: -24, sway: 12, size: 34 }),
  swirl: travel({ vx: 30, vy: 15, sway: 34, spin: 1, tumble: true }),
  scatter,
  float(s, m, n, k) {
    const count = many(s, n);
    const u = unit(s);
    for (let i = 0; i < count; i++) {
      const size = (n < 4 ? 86 : 42) * u;
      const x =
        wrap(((i + rnd(i, k) * 0.5) / count) * s.w + s.t * (5 + rnd(i, k + 1) * 5), s.w + size * 2) - size;
      const y = s.h * (0.86 + (i % 2) * 0.05) + Math.sin(s.t * 1.1 + i * 2) * 4 - size * 0.3;
      if (/diya|krathong|lotus/i.test(m[0] ?? ''))
        glow(s.c, x, y, size, s.pal[2], 0.4 + Math.sin(s.t * 6 + i) * 0.06);
      put(s, pick(m, i), x, y, size, Math.sin(s.t * 0.9 + i) * 0.06);
    }
  },
  skylanterns(s, m, n, k) {
    for (let i = 0; i < many(s, n); i++) {
      const near = 0.4 + rnd(i, k) * 0.8;
      const y = wrap(rnd(i, k + 1) * s.h - s.t * 11 * near, s.h + 100) - 50;
      const x = rnd(i, k + 2) * s.w + Math.sin(s.t * 0.3 + i) * 16;
      glow(s.c, x, y + 6, 44 * near * unit(s), '#fb923c', 0.42);
      put(s, pick(m, i), x, y, 42 * near * unit(s), Math.sin(s.t * 0.5 + i) * 0.06, 0.95);
    }
  },
  kites(s, m, n, k) {
    for (let i = 0; i < n; i++) {
      const size = (34 + rnd(i, k) * 26) * unit(s);
      const x = ((i + 0.5) / n) * s.w + Math.sin(s.t * 0.6 + i * 2) * 34;
      const y = s.h * (0.16 + rnd(i, k + 1) * 0.3) + Math.cos(s.t * 0.9 + i) * 14;
      s.c.strokeStyle = rgba(lit(s), 0.4);
      s.c.lineWidth = 1;
      s.c.beginPath();
      s.c.moveTo(x, y + size * 0.3);
      s.c.quadraticCurveTo(x - 26, y + s.h * 0.4, x - 60, s.h);
      s.c.stroke();
      put(s, m[0] ?? 'kite', x, y, size, Math.sin(s.t * 1.2 + i) * 0.25);
    }
  },
  hop(s, m, n) {
    const count = Math.max(1, Math.round(n * clamp(s.w / 900, 0.5, 1)));
    for (let i = 0; i < count; i++) {
      const p = (s.t * 0.55 + rnd(i, 7)) % 1;
      const size = 34 * unit(s);
      const up = p < 0.6 ? Math.sin((p / 0.6) * Math.PI) : 0;
      const x =
        wrap(
          ((i + 0.5) / count) * s.w + (Math.floor(s.t * 0.55 + rnd(i, 7)) + Math.min(1, p / 0.6)) * 26,
          s.w + size,
        ) -
        size / 2;
      put(
        s,
        pick(m, i),
        x,
        s.h - size * 0.52 - up * s.h * 0.15,
        size,
        up * 0.2 * (i % 2 ? 1 : -1),
        1,
        1,
        p > 0.6 && p < 0.72 ? 0.9 : 1,
      );
    }
  },
  swing(s, m, n) {
    const count = Math.max(1, Math.round(n * clamp(s.w / 900, 0.5, 1)));
    for (let i = 0; i < count; i++) {
      const x = ((i + 0.5) / count) * s.w;
      const size = (count < 3 ? 60 : 42) * unit(s);
      const rope = s.h * (0.12 + rnd(i, 5) * 0.16);
      s.c.save();
      s.c.translate(x, 0);
      s.c.rotate(Math.sin(s.t * (0.9 + rnd(i, 6) * 0.4) + i) * 0.12);
      line(
        s.c,
        [
          [0, -4],
          [0, rope],
        ],
        rgba(lit(s), 0.6),
        1.5,
      );
      if (/lantern|fanous/.test(m[0] ?? '')) glow(s.c, 0, rope + size / 2, size * 1.1, s.pal[2], 0.42);
      put(s, pick(m, i), 0, rope + size * 0.48, size);
      s.c.restore();
    }
  },
  swim(s, m, n, k) {
    for (let i = 0; i < n; i++) {
      const size = (30 + rnd(i, k) * 26) * unit(s);
      const right = i % 2 === 1;
      const x =
        wrap(rnd(i, k + 1) * s.w + s.t * (14 + rnd(i, k + 2) * 16) * (right ? 1 : -1), s.w + size * 2) - size;
      put(
        s,
        pick(m, i),
        x,
        s.h * (0.25 + rnd(i, k + 3) * 0.6) + Math.sin(s.t + i) * 8,
        size,
        Math.sin(s.t * 3 + i) * 0.07,
        0.92,
        right ? -1 : 1,
      );
    }
  },
  birds(s, m, n, k) {
    const flock = /goose|swallow|dove|crane/.test(m[0] ?? '');
    for (let i = 0; i < n; i++) {
      const size = (22 + rnd(i, k) * 16) * unit(s);
      const row = Math.ceil(i / 2) * (i % 2 ? 1 : -1);
      const x = flock
        ? wrap(s.t * 24 - Math.abs(row) * 34, s.w + 260) - 60
        : wrap(rnd(i, k + 1) * s.w + s.t * (18 + rnd(i, k + 2) * 18), s.w + 80) - 40;
      const y =
        (flock ? s.h * 0.26 + row * 13 : s.h * (0.12 + rnd(i, k + 3) * 0.45)) + Math.sin(s.t * 1.3 + i) * 6;
      put(s, pick(m, i), x, y, size, 0, 0.95, 1, 0.7 + Math.abs(Math.sin(s.t * 4 + i)) * 0.35);
    }
  },
  dragon(s) {
    // A dragon dance: head, then body scales following the same line.
    const u = unit(s);
    const at = (d: number) => {
      const x = wrap(s.t * 42 - d, s.w + 520) - 120;
      return [x, s.h * 0.3 + Math.sin(x / 95) * s.h * 0.12] as const;
    };
    for (let i = 26; i > 0; i--) {
      const [x, y] = at(24 * u + i * 11 * u);
      const r = (15 - i * 0.42) * u;
      dot(s.c, x, y, Math.max(2, r), i % 2 ? '#dc2626' : '#b91c1c');
      dot(s.c, x, y - r * 0.75, Math.max(1, r * 0.34), '#fbbf24');
    }
    const [x, y] = at(0);
    put(s, 'dragon', x, y, 62 * u, 0, 1, -1);
  },
  jets(s) {
    const p = (s.t / 9) % 1;
    const x = -100 + p * (s.w + 500);
    [-1, 0, 1].forEach((j, i) => {
      const [jx, y] = [x - Math.abs(j) * 34, s.h * 0.24 + j * 24];
      const g = s.c.createLinearGradient(jx - 340, 0, jx, 0);
      g.addColorStop(0, rgba(s.pal[i as 0 | 1 | 2], 0));
      g.addColorStop(1, rgba(blend(s.pal[i as 0 | 1 | 2], '#ffffff', 0.25), 0.8));
      s.c.fillStyle = g;
      s.c.fillRect(jx - 340, y - 4.5, 330, 9);
      put(s, 'jet', jx, y, 30, Math.PI / 2);
    });
  },
  shooting(s, _, n) {
    for (let i = 0; i < n; i++) {
      const every = 5 + rnd(i, 1) * 4;
      const p = (s.t / every + rnd(i, 2)) % 1;
      const round = Math.floor(s.t / every + rnd(i, 2));
      if (p > 0.22) continue;
      const q = p / 0.22;
      const [x, y] = [
        s.w * (0.1 + rnd(round + i, 3) * 0.6) + q * 260,
        s.h * (0.05 + rnd(round + i, 4) * 0.2) + q * 90,
      ];
      for (let j = 0; j < 12; j++)
        dot(s.c, x - j * 9, y - j * 3.1, 2.4 - j * 0.18, rgba(lit(s), Math.sin(q * Math.PI) * (1 - j / 12)));
    }
  },
  trail(s, m, n) {
    for (let i = 0; i < n; i++) {
      const p = (s.t / 9 + i / n) % 1;
      const at = (q: number) =>
        [-60 + q * (s.w + 120), s.h * (0.62 - Math.sin(q * Math.PI) * 0.42 + i * 0.05)] as const;
      const [x, y] = at(p);
      const [x2, y2] = at(p + 0.01);
      for (let j = 1; j < 16; j++) {
        const [tx, ty] = at(p - j * 0.012);
        dot(s.c, tx, ty, 2.2 - j * 0.1, rgba(lit(s), 0.6 * (1 - j / 16)));
      }
      const name = pick(m, i);
      const lean = Math.atan2(y2 - y, x2 - x) + (/arrow|rocket|plane/.test(name) ? Math.PI / 4 : 0);
      put(
        s,
        name,
        x,
        y,
        38 * unit(s),
        name === 'football' ? s.t * 3 : name === 'rocket' ? lean + Math.PI / 4 : lean,
      );
    }
  },
  steps(s, m, n) {
    for (let i = 0; i < n; i++) {
      const p = (s.t * 0.13 + 1 - i / n) % 1;
      const x = ((i + 0.5) / n) * s.w;
      put(
        s,
        pick(m, i),
        x,
        s.h * (0.88 + Math.sin(x / 120) * 0.05) + (i % 2 ? 9 : -9),
        25 * unit(s),
        Math.PI / 2 + (i % 2 ? 0.14 : -0.14),
        clamp(Math.sin(p * Math.PI) * 1.2) * 0.85,
      );
    }
  },
  grass(s, m, n) {
    const count = Math.round(many(s, n) * 1.3);
    for (let i = 0; i < count; i++) {
      const size = (30 + rnd(i, 3) * 24) * unit(s);
      const lean = Math.sin(s.t * 1.1 + (i / count) * 9) * 0.13;
      s.c.save();
      s.c.translate(((i + rnd(i, 4) * 0.7) / count) * s.w, s.h + 6);
      s.c.rotate(lean);
      put(s, pick(m, i), 0, -size * 0.42, size);
      s.c.restore();
    }
  },

  // Patterns
  geometry(s, _, n) {
    for (let i = 0; i < n; i++) {
      const [x, y, r] = [
        ((i + 0.5) / n) * s.w,
        s.h * (0.3 + (i % 2) * 0.35),
        s.h * (0.17 + rnd(i, 1) * 0.12),
      ];
      s.c.save();
      s.c.translate(x, y);
      s.c.rotate(s.t * 0.06 * (i % 2 ? 1 : -1));
      s.c.strokeStyle = rgba(lit(s), 0.24);
      s.c.lineWidth = 1.6;
      for (const q of [1, 0.72, 0.42]) {
        s.c.beginPath();
        for (let j = 0; j < 17; j++) {
          const a = (j * TAU) / 16;
          const d = (j % 2 ? 0.72 : 1) * r * q;
          s.c.lineTo(Math.cos(a) * d, Math.sin(a) * d);
        }
        s.c.stroke();
        for (let j = 0; j < 4; j++) {
          s.c.rotate(Math.PI / 8);
          s.c.strokeRect(-r * q * 0.62, -r * q * 0.62, r * q * 1.24, r * q * 1.24);
        }
      }
      s.c.restore();
    }
  },
  mandala(s, m) {
    const r = Math.min(s.h * 0.86, 380);
    for (const [q, dir] of [
      [1.5, 1],
      [1, -1],
    ] as const)
      put(s, m[0] ?? 'rangoli', s.w * 0.76, s.h * 0.55, r * q, s.t * 0.07 * dir, s.dark ? 0.24 : 0.2);
  },
  orbit(s, m, n) {
    const [x, y] = [s.w * 0.76, s.h * 0.52];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + s.t * 0.32;
      const near = 0.75 + (Math.sin(a) + 1) * 0.2;
      put(
        s,
        pick(m, i),
        x + Math.cos(a) * Math.min(s.w * 0.22, s.h * 0.85),
        y + Math.sin(a) * s.h * 0.36,
        25 * unit(s) * near,
        m[0] === 'garba' ? Math.sin(s.t * 3 + i) * 0.2 : 0,
        0.55 + near * 0.35,
      );
    }
  },
  tiles(s, _, n) {
    const size = s.h / 4.2;
    for (let y = 0; y < 5; y++)
      for (let x = 0; x * size < s.w; x++) {
        const i = y * 31 + x;
        if (rnd(i, 3) * 10 > n) continue;
        const a = 0.05 + (0.5 + Math.sin(s.t * 0.7 + i) * 0.5) * 0.12;
        s.c.fillStyle = rgba(ink(s, i), a + 0.05);
        s.c.beginPath();
        s.c.moveTo(x * size + size / 2, y * size);
        s.c.lineTo(x * size + size, y * size + size / 2);
        s.c.lineTo(x * size + size / 2, y * size + size);
        s.c.lineTo(x * size, y * size + size / 2);
        s.c.fill();
      }
  },
  hexes(s, _, n) {
    const r = 24 * unit(s);
    for (let i = 0; i < n * 5; i++) {
      const col = Math.floor(rnd(i, 1) * (s.w / (r * 1.5) + 1));
      const row = Math.floor(rnd(i, 2) * (s.h / (r * 2 * HEXA) + 1));
      hexPath(s, col * r * 1.5, (row + (col % 2) / 2) * r * 2 * HEXA, r * 0.92);
      const a = 0.5 + Math.sin(s.t * 0.8 + i) * 0.5;
      s.c.fillStyle = rgba(s.pal[2], a * 0.2);
      s.c.fill();
      s.c.strokeStyle = rgba(s.pal[2], 0.2 + a * 0.3);
      s.c.lineWidth = 1.6;
      s.c.stroke();
    }
  },
  checker(s) {
    const size = s.h / 6;
    for (let y = 0; y < 3; y++)
      for (let x = 0; x * size < s.w + size; x++)
        if ((x + y) % 2) {
          s.c.fillStyle = rgba(s.pal[3], 0.1 + y * 0.08 + Math.sin(s.t * 0.9 - x * 0.5) * 0.04);
          s.c.fillRect(x * size - size * 0.3 * y, s.h - (3 - y) * size * 0.6, size, size * 0.6);
        }
  },
  stripes(s, _, n) {
    const w = s.w / n / 2;
    s.c.save();
    s.c.transform(1, 0, -0.5, 1, 0, 0);
    for (let i = -1; i < n * 2 + 3; i++) {
      s.c.fillStyle = rgba('#1f2430', 0.16);
      const x = i * w * 1.35 + Math.sin(s.t * 0.4) * 12;
      s.c.beginPath();
      s.c.moveTo(x, 0);
      s.c.quadraticCurveTo(x + w * 0.9, s.h * 0.4, x + w * 0.1, s.h);
      s.c.quadraticCurveTo(x + w * 0.1, s.h * 0.5, x, 0);
      s.c.fill();
    }
    s.c.restore();
  },
  grid(s) {
    const size = 30;
    const move = (s.t * 8) % size;
    s.c.strokeStyle = rgba(lit(s), 0.13);
    s.c.lineWidth = 1;
    s.c.beginPath();
    for (let x = -size + move; x < s.w + size; x += size) {
      s.c.moveTo(x, 0);
      s.c.lineTo(x, s.h);
    }
    for (let y = 0; y < s.h; y += size) {
      s.c.moveTo(0, y);
      s.c.lineTo(s.w, y);
    }
    s.c.stroke();
  },
  blueprint(s) {
    LAYERS.grid!(s, [], 1, 0);
    const p = (s.t / 8) % 1;
    s.c.save();
    s.c.translate(s.w * 0.5, s.h * 0.5);
    s.c.strokeStyle = rgba(lit(s), 0.45);
    s.c.lineWidth = 1.5;
    s.c.setLineDash([900 * ease(p * 1.6), 900]);
    s.c.beginPath();
    s.c.arc(0, 0, s.h * 0.34, 0, TAU);
    s.c.moveTo(-s.h * 0.6, 0);
    s.c.lineTo(s.h * 0.6, 0);
    s.c.rect(-s.h * 0.28, -s.h * 0.28, s.h * 0.56, s.h * 0.56);
    s.c.stroke();
    s.c.restore();
  },
  mesh(s) {
    const size = 62;
    const at = (x: number, y: number) =>
      [
        x * size + Math.sin(s.t * 0.5 + y * 2 + x) * 14,
        y * size + Math.cos(s.t * 0.4 + x * 1.7) * 12,
      ] as const;
    for (let y = 0; y * size < s.h + size; y++)
      for (let x = 0; x * size < s.w + size; x++) {
        line(s.c, [at(x + 1, y), at(x, y), at(x, y + 1)], rgba(lit(s), 0.2), 1.1);
        dot(s.c, ...at(x, y), 2, rgba(lit(s), 0.5));
      }
  },
  dunes(s, _, n) {
    for (let i = 0; i < n; i++) {
      const p = (i + 1) / n;
      s.c.fillStyle = rgba(blend(s.pal[2], s.pal[1], 0.2 + p * 0.35), 0.5);
      s.c.beginPath();
      s.c.moveTo(0, s.h);
      for (let x = 0; x <= s.w + 20; x += 20)
        s.c.lineTo(
          x,
          s.h * (0.66 + p * 0.16) + Math.sin(x / (170 + i * 50) + i * 2 + s.t * 0.05) * s.h * 0.08,
        );
      s.c.lineTo(s.w, s.h);
      s.c.fill();
    }
  },
  ramps(s, _, n) {
    for (let i = 0; i < n; i++) {
      const [x, w, h] = [((i + 0.3) / n) * s.w, s.w / n / 2.2, s.h * (0.26 + (i % 2) * 0.12)];
      s.c.fillStyle = rgba(ink(s, i), 0.7);
      s.c.beginPath();
      s.c.moveTo(x, s.h);
      s.c.quadraticCurveTo(x + w, s.h, x + w, s.h - h);
      s.c.lineTo(x + w + 26, s.h - h);
      s.c.lineTo(x + w + 26, s.h);
      s.c.fill();
      line(
        s.c,
        [
          [x + w - 3, s.h - h],
          [x + w + 28, s.h - h],
        ],
        s.pal[3],
        4,
      );
    }
  },

  // Lines
  ribbons(s, _, n) {
    for (let i = 0; i < n; i++) {
      const pts = Array.from(
        { length: Math.ceil(s.w / 22) + 2 },
        (_, j) =>
          [
            j * 22,
            s.h * (0.2 + (i / n) * 0.55) + Math.sin(j * 0.34 + s.t * 1.1 + i * 1.3) * s.h * 0.075,
          ] as const,
      );
      line(s.c, pts, rgba(ink(s, i), 0.62), 11);
      line(
        s.c,
        pts.map(([x, y]) => [x, y - 3] as const),
        rgba('#ffffff', 0.2),
        2.5,
      );
    }
  },
  threads(s, _, n) {
    for (let i = 0; i < n; i++) {
      const pts = Array.from(
        { length: Math.ceil(s.w / 20) + 2 },
        (_, j) =>
          [
            j * 20,
            s.h * (0.28 + (i / n) * 0.5) +
              Math.sin(j * 0.2 + s.t * 0.7 + i * 2) * s.h * 0.12 +
              Math.sin(j * 0.5 - s.t) * 5,
          ] as const,
      );
      line(s.c, pts, rgba(ink(s, i), 0.75), 2.4);
      const bead = pts[Math.floor(wrap(s.t * 3 + i * 9, pts.length))]!;
      dot(s.c, bead[0], bead[1], 5, s.pal[2]);
    }
  },
  strings(s, _, n) {
    for (let i = 0; i < n; i++) {
      const y0 = s.h * (0.04 + i * 0.13);
      const step = 34;
      const at = (x: number) => y0 + Math.sin((wrap(x + i * 90, 240) / 240) * Math.PI) * s.h * 0.09;
      line(
        s.c,
        Array.from({ length: Math.ceil(s.w / 12) + 1 }, (_, j) => [j * 12, at(j * 12)] as const),
        rgba('#1f2430', 0.4),
        1.3,
      );
      for (let x = i * 11, j = 0; x < s.w; x += step, j++) {
        const on = 0.5 + Math.sin(s.t * 1.8 + j * 1.9 + i) * 0.5;
        const colour = blend(s.pal[(j % 4) as 0 | 1 | 2 | 3], '#ffffff', 0.2);
        glow(s.c, x, at(x) + 5, 15, colour, 0.25 + on * 0.55);
        dot(s.c, x, at(x) + 5, 3.4, colour);
      }
    }
  },
  rings(s, _, n) {
    const [x, y] = [s.w * 0.76, s.h * 0.52];
    for (let i = 0; i < n; i++) {
      const p = (s.t * 0.22 + i / n) % 1;
      s.c.strokeStyle = rgba(i % 2 ? s.pal[3] : s.pal[2], 0.6 * (1 - p));
      s.c.lineWidth = 3 * (1 - p) + 1;
      s.c.beginPath();
      s.c.arc(x, y, s.h * (0.2 + p * 0.85), 0, TAU);
      s.c.stroke();
    }
  },
  ecg(s, _, n) {
    for (let i = 0; i < n; i++) {
      const y0 = s.h * (0.34 + i * 0.2);
      const head = wrap(s.t * 150 + i * 260, s.w + 260);
      const at = (x: number) => {
        const p = wrap(x + i * 60, 190);
        return p < 14
          ? -Math.sin((p / 14) * Math.PI) * 7
          : p < 24
            ? 9
            : p < 32
              ? -44
              : p < 42
                ? 22
                : p > 66 && p < 92
                  ? -Math.sin(((p - 66) / 26) * Math.PI) * 11
                  : 0;
      };
      s.c.lineWidth = 2.4;
      for (let x = 0; x < s.w; x += 5) {
        const age = head - x;
        if (age < 0 || age > 420) continue;
        line(
          s.c,
          [
            [x, y0 + at(x)],
            [x + 5, y0 + at(x + 5)],
          ],
          rgba(lit(s), (1 - age / 420) * 0.8),
          2.4,
        );
      }
    }
  },
  equalizer(s) {
    const step = 17;
    for (let x = 0, i = 0; x < s.w; x += step, i++) {
      const h =
        s.h * (0.06 + Math.abs(Math.sin(s.t * 1.9 + i * 0.6) * Math.sin(s.t * 1.1 + i * 0.23)) * 0.36);
      s.c.fillStyle = rgba(ink(s, i), 0.62);
      s.c.fillRect(x, s.h - h, step - 5, h);
      s.c.fillStyle = s.pal[3];
      s.c.fillRect(x, s.h - h - 6, step - 5, 3);
    }
  },
  bars(s, _, n) {
    const w = (s.w * 0.4) / n;
    for (let i = 0; i < n; i++) {
      const h =
        s.h * (0.16 + (i / n) * 0.42) * ease(s.t * 0.8 - i * 0.12) * (0.94 + Math.sin(s.t + i) * 0.06);
      s.c.fillStyle = rgba(ink(s, i), 0.5);
      s.c.fillRect(s.w * 0.56 + i * w, s.h - h, w * 0.66, h);
    }
  },
  crayonline(s, _, n) {
    for (let i = 0; i < n; i++) {
      const len = Math.ceil(s.w / 12);
      const show = Math.floor(len * ease((s.t - i * 0.6) / 3)) + 1;
      const pts = Array.from(
        { length: Math.min(len, show) },
        (_, j) =>
          [
            j * 13,
            s.h * (0.3 + i * 0.22) + Math.sin(j * 0.8) * 13 + Math.sin(j * 2.1 + Math.floor(s.t * 3)) * 1.6,
          ] as const,
      );
      line(s.c, pts, rgba(ink(s, i), 0.62), 6.5);
    }
  },
  brush(s, _, n) {
    for (let i = 0; i < n; i++) {
      const p = ease((s.t - i * 0.4) / 2.4);
      const y = s.h * (0.14 + (i / n) * 0.76);
      for (let j = 0; j < 5; j++)
        line(
          s.c,
          [
            [s.w * 0.3, y + j * 6],
            [
              s.w * 0.3 + s.w * (0.32 + rnd(i * 5 + j, 1) * 0.36) * p,
              y + j * 6 + Math.sin(s.t * 0.5 + i) * 7 - 12 * p,
            ],
          ],
          rgba(i % 4 === 3 ? s.pal[3] : ink(s, i), 0.4),
          7,
        );
    }
  },
  gantt(s, _, n) {
    for (let i = 0; i < n; i++) {
      const p = 0.5 + Math.sin(s.t * 0.3 + i) * 0.5;
      const [x, y, w] = [s.w * (0.3 + i * 0.07), s.h * (0.16 + i * 0.115), s.w * (0.18 + rnd(i, 1) * 0.16)];
      s.c.fillStyle = rgba(ink(s, i), 0.26);
      s.c.fillRect(x, y, w, 15);
      s.c.fillStyle = rgba(ink(s, i), 0.75);
      s.c.fillRect(x, y, w * p, 15);
      line(
        s.c,
        [
          [x + w, y + 7],
          [x + w + 12, y + 7],
          [x + w + 12, y + 26],
        ],
        rgba(lit(s), 0.3),
        1.4,
      );
    }
  },
  lemniscate(s) {
    const [x, y, r] = [s.w * 0.72, s.h * 0.52, Math.min(s.h * 0.75, s.w * 0.24)];
    for (let i = 0; i < 110; i++) {
      const a = (i / 110) * TAU + s.t * 0.4;
      const d = 1 + Math.sin(a) ** 2;
      dot(
        s.c,
        x + (Math.cos(a) / d) * r,
        y + ((Math.sin(a) * Math.cos(a)) / d) * r,
        1 + (i / 110) * 4.4,
        rgba(
          `#${['ef4444', 'f59e0b', '22c55e', '3b82f6', '8b5cf6'][Math.floor(i / 22)]!}`,
          0.2 + (i / 110) * 0.7,
        ),
      );
    }
  },

  // Science and technology
  helix(s) {
    for (let x = 0, i = 0; x < s.w + 20; x += 17, i++) {
      const a = x / 62 + s.t * 0.9;
      const [y1, y2] = [s.h * 0.5 + Math.sin(a) * s.h * 0.25, s.h * 0.5 - Math.sin(a) * s.h * 0.25];
      line(
        s.c,
        [
          [x, y1],
          [x, y2],
        ],
        rgba(lit(s), 0.18),
        1.5,
      );
      dot(s.c, x, y1, 3.6 + Math.cos(a) * 1.8, rgba(s.pal[2], 0.85));
      dot(s.c, x, y2, 3.6 - Math.cos(a) * 1.8, rgba(blend(s.pal[0], '#ffffff', 0.3), 0.85));
    }
  },
  circuit(s, _, n) {
    for (let i = 0; i < n; i++) {
      const y = s.h * (0.1 + (i / n) * 0.8);
      const bend = s.w * (0.18 + rnd(i, 1) * 0.5);
      const drop = (rnd(i, 2) - 0.5) * s.h * 0.3;
      const pts = [
        [0, y],
        [bend, y],
        [bend + Math.abs(drop), y + drop],
        [s.w, y + drop],
      ] as const;
      line(s.c, pts, rgba(lit(s), 0.26), 2);
      dot(s.c, bend, y, 4, rgba(s.pal[2], 0.8));
      const x = wrap(s.t * 90 + i * 170, s.w);
      const yy =
        x < bend ? y : x > bend + Math.abs(drop) ? y + drop : y + (drop * (x - bend)) / Math.abs(drop || 1);
      glow(s.c, x, yy, 13, s.pal[2], 0.8);
      dot(s.c, x, yy, 2.6, '#ffffff');
    }
  },
  digits(s, _, n, k) {
    s.c.save();
    s.c.font = `600 ${15 * unit(s)}px ui-monospace, monospace`;
    for (let i = 0; i < many(s, n); i++) {
      const y = wrap(rnd(i, k) * s.h + s.t * (16 + rnd(i, k + 1) * 26), s.h + 90);
      for (let j = 0; j < 5; j++) {
        s.c.fillStyle = rgba(lit(s), 0.7 * (1 - j / 5));
        s.c.fillText(
          String(Math.floor(rnd(i * 7 + j + Math.floor(s.t * 2), k + 2) * 10)),
          rnd(i, k + 3) * s.w,
          y - j * 17,
        );
      }
    }
    s.c.restore();
  },
  pixels(s, _, n, k) {
    const size = 13;
    for (let i = 0; i < n * 4; i++) {
      const round = Math.floor(s.t * 0.5 + rnd(i, k));
      const p = (s.t * 0.5 + rnd(i, k)) % 1;
      s.c.fillStyle = rgba(ink(s, i + round), Math.sin(p * Math.PI) * 0.7);
      s.c.fillRect(
        Math.floor((rnd(i + round * 17, k + 1) * s.w) / size) * size,
        Math.floor((rnd(i + round * 17, k + 2) * s.h) / size) * size,
        size - 2,
        size - 2,
      );
    }
  },
  net(s, m, n, k) {
    const count = Math.max(4, Math.round(n * clamp(s.w / 1000, 0.5, 1)));
    const at = Array.from(
      { length: count },
      (_, i) =>
        [
          ((i + 0.5) / count) * s.w + Math.sin(s.t * 0.3 + i * 2) * 18,
          s.h * (0.14 + rnd(i, k) * 0.68) + Math.cos(s.t * 0.36 + i) * 11,
        ] as const,
    );
    at.forEach((a, i) => {
      for (let j = i + 1; j < Math.min(count, i + 4); j++) {
        const b = at[j]!;
        line(s.c, [a, b], rgba(lit(s), 0.22), 1.4);
        const p = (s.t * 0.28 + i * 0.37) % 1;
        if (j === i + 1) dot(s.c, mix(a[0], b[0], p), mix(a[1], b[1], p), 2.6, rgba(s.pal[2], 0.9));
      }
    });
    at.forEach(([x, y], i) => put(s, pick(m, i), x, y, (m[0] === 'mote' ? 13 : 30) * unit(s)));
  },
  synapse(s, _, n, k) {
    LAYERS.net!(s, ['mote'], n, k + 3);
    for (let i = 0; i < 5; i++)
      glow(
        s.c,
        rnd(i, k) * s.w,
        rnd(i, k + 1) * s.h * 0.8,
        58,
        s.pal[2],
        0.28 * Math.max(0, Math.sin(s.t * 1.3 + i * 2)),
      );
  },
  gears(s, _, n) {
    for (let i = 0; i < n; i++) {
      const size = s.h * (0.32 + rnd(i, 1) * 0.36);
      put(
        s,
        'gear',
        ((i + 0.5) / n) * s.w,
        s.h * (0.25 + (i % 2) * 0.5),
        size,
        s.t * (i % 2 ? 0.22 : -0.28) * (s.h / size) * 0.5,
        0.2,
      );
    }
  },
  scan(s) {
    const y = s.h * (0.5 + Math.sin(s.t * 0.8) * 0.42);
    const g = s.c.createLinearGradient(0, y - 40, 0, y + 6);
    g.addColorStop(0, rgba(s.pal[2], 0));
    g.addColorStop(1, rgba(s.pal[2], 0.34));
    s.c.fillStyle = g;
    s.c.fillRect(0, y - 40, s.w, 44);
    s.c.fillStyle = rgba(s.pal[3], 0.75);
    s.c.fillRect(0, y + 3, s.w, 2);
  },
  fingerprint(s) {
    const [x, y] = [s.w * 0.76, s.h * 0.56];
    for (let i = 1; i < 11; i++) {
      s.c.strokeStyle = rgba(lit(s), 0.2 + 0.32 * Math.max(0, Math.sin(s.t * 1.2 - i * 0.5)));
      s.c.lineWidth = 3;
      s.c.beginPath();
      s.c.ellipse(
        x,
        y,
        i * s.h * 0.052,
        i * s.h * 0.066,
        -0.2,
        Math.PI * (0.94 - rnd(i, 1) * 0.3),
        Math.PI * (2.1 + rnd(i, 2) * 0.3),
      );
      s.c.stroke();
    }
  },
  cells(s, _, n, k) {
    for (let i = 0; i < many(s, n); i++) {
      const r = (9 + rnd(i, k) * 17) * unit(s);
      const x = wrap(rnd(i, k + 1) * s.w + s.t * (7 + rnd(i, k + 2) * 14), s.w + 70) - 35;
      const y = s.h * (0.08 + rnd(i, k + 3) * 0.84) + Math.sin(s.t * 0.7 + i) * 9;
      s.c.fillStyle = rgba(i % 3 ? s.pal[0] : s.pal[2], 0.5);
      s.c.beginPath();
      s.c.ellipse(x, y, r, r * 0.72, i + s.t * 0.2, 0, TAU);
      s.c.fill();
      s.c.fillStyle = rgba(s.pal[3], 0.42);
      s.c.beginPath();
      s.c.ellipse(x, y, r * 0.45, r * 0.3, i + s.t * 0.2, 0, TAU);
      s.c.fill();
    }
  },
  petri(s, _, n) {
    const [x, y, r] = [s.w * 0.76, s.h * 0.52, s.h * 0.42];
    dot(s.c, x, y, r, rgba(s.pal[3], 0.14));
    for (let i = 0; i < n; i++) {
      const a = rnd(i, 1) * TAU + s.t * 0.05;
      const d = rnd(i, 2) * r * 0.76;
      dot(
        s.c,
        x + Math.cos(a) * d,
        y + Math.sin(a) * d,
        r * 0.13 * (0.6 + Math.sin(s.t * 0.7 + i) * 0.3),
        rgba(ink(s, i), 0.6),
      );
    }
  },
  filter(s, _, n) {
    for (let i = 0; i < 40; i++) {
      const p = (s.t * 0.1 + rnd(i, 1)) % 1;
      const side = i % 2 ? 1 : -1;
      const out = p < 0.5 ? 1 - p * 1.6 : 0.2 + (p - 0.5) * 0.2;
      dot(
        s.c,
        s.w * 0.76 + side * out * s.h * 0.7,
        s.h * (0.12 + p * 0.85),
        3.2,
        rgba(p < 0.5 ? s.pal[0] : s.pal[2], 0.75),
      );
    }
    LAYERS.waves!(s, [], n, 0);
  },
  roots(s, _, n) {
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n) * s.w;
      const show = ease((s.t - i * 0.3) / 4);
      for (const lean of [-1, -0.35, 0.4, 1]) {
        const pts = Array.from(
          { length: 9 },
          (_, j) =>
            [x + lean * j * 11 * show + Math.sin(j + i) * 4, s.h * (0.58 + (j / 8) * 0.4 * show)] as const,
        );
        line(s.c, pts, rgba(s.pal[2], 0.5), 2.6);
      }
    }
  },
  script(s, _, n) {
    // Handwriting that writes itself: loops, never real words.
    for (let i = 0; i < n; i++) {
      const every = 9;
      const p = (s.t / every + i / n) % 1;
      const len = Math.floor(260 * ease(p * 1.7));
      const y = s.h * (0.2 + (i / n) * 0.66);
      const pts = Array.from({ length: Math.max(2, len) }, (_, j) => {
        const tall =
          4 + 7 * (0.5 + 0.5 * Math.sin(j * 0.071 + i * 2)) * (0.4 + 0.6 * Math.abs(Math.sin(j * 0.019 + i)));
        return [
          s.w * 0.36 + j * s.w * 0.0022 + Math.sin(j * 0.42) * 4,
          y + Math.cos(j * 0.42) * tall,
        ] as const;
      });
      line(s.c, pts, rgba(lit(s), 0.42 * (p > 0.85 ? (1 - p) / 0.15 : 1)), 2);
    }
  },
  notes(s, _, n) {
    for (let i = 0; i < n; i++) {
      const y0 = s.h * (0.2 + i * 0.2);
      for (let j = 0; j < 5; j++)
        line(
          s.c,
          Array.from(
            { length: Math.ceil(s.w / 40) + 1 },
            (_, q) => [q * 40, y0 + j * 7 + Math.sin(q * 0.4 + s.t * 0.6 + i) * 11] as const,
          ),
          rgba(lit(s), 0.17),
          1,
        );
      for (let j = 0; j < 6; j++) {
        const x = wrap((j / 6) * s.w + s.t * 26, s.w + 50) - 25;
        put(
          s,
          'note',
          x,
          y0 + 8 + Math.sin((x / 40) * 0.4 + s.t * 0.6 + i) * 11 - (j % 3) * 8,
          27 * unit(s),
          Math.sin(s.t * 2 + j) * 0.12,
          0.9,
        );
      }
    }
  },
};
