import { blend, dot, glow, line, put, rgba, rnd, TAU, type Stage } from './draw.js';

/**
 * The patterns a special day papers the whole dashboard with. Each is painted once, on a canvas that is not touched
 * again until the window changes size, so even a rich one costs nothing while the page is used.
 * `m` are the event's own motifs: the same pattern still tells another story with another event's drawings.
 */
type Wall = (s: Stage, m: string[], a: number) => void;

const ink = (s: Stage, i: number) => s.pal[(((i % 3) + 3) % 3) as 0 | 1 | 2];
const strong = (s: Stage) => (s.dark ? s.pal[3] : s.pal[0]);
/** Calls f on a staggered grid of about `step` pixels. */
const grid = (
  s: Stage,
  step: number,
  f: (x: number, y: number, i: number, odd: boolean) => void,
  row = step,
) => {
  let i = 0;
  for (let j = 0, y = row / 2; y < s.h + row; y += row, j++)
    for (let x = j % 2 ? 0 : step / 2; x < s.w + step; x += step) f(x, y, i++, j % 2 === 1);
};
const motifs = (s: Stage, m: string[], step: number, size: number, a: number, turn = 0.3) =>
  grid(
    s,
    step,
    (x, y, i) =>
      m.length &&
      put(
        s,
        m[i % m.length]!,
        x + (rnd(i, 1) - 0.5) * 18,
        y + (rnd(i, 2) - 0.5) * 18,
        size * (0.8 + rnd(i, 3) * 0.4),
        (rnd(i, 4) - 0.5) * turn * 2,
        a,
      ),
    step * 0.8,
  );
const star = (s: Stage, x: number, y: number, R: number, r: number, n: number, rot = 0) => {
  s.c.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const [q, k] = [rot + (i * Math.PI) / n, i % 2 ? r : R];
    s.c.lineTo(x + Math.cos(q) * k, y + Math.sin(q) * k);
  }
  s.c.closePath();
};
const ring = (s: Stage, x: number, y: number, r: number, from = 0, to = TAU) => {
  s.c.beginPath();
  s.c.arc(x, y, Math.max(0, r), from, to);
  s.c.stroke();
};
const petal = (s: Stage, x: number, y: number, len: number, wide: number, at: number) => {
  const { c } = s;
  c.save();
  c.translate(x, y);
  c.rotate(at);
  c.beginPath();
  c.moveTo(0, 0);
  c.quadraticCurveTo(len * 0.5, -wide, len, 0);
  c.quadraticCurveTo(len * 0.5, wide, 0, 0);
  c.restore();
};

export const WALLS: Record<string, Wall> = {
  /** Diwali, Onam and other Indian festivals: floor drawings that open from the corners. */
  rangoli(s, m, a) {
    const { c } = s;
    const big = Math.min(s.w, s.h) * 0.62;
    for (const [x, y, r] of [
      [s.w, 0, big],
      [0, s.h, big * 0.8],
      [s.w * 0.46, s.h * 0.62, big * 0.42],
    ] as const)
      for (let k = 6; k > 0; k--) {
        const n = 10 + k * 2;
        for (let i = 0; i < n; i++) {
          petal(
            s,
            x + Math.cos((i / n) * TAU) * r * ((k - 1) / 6),
            y + Math.sin((i / n) * TAU) * r * ((k - 1) / 6),
            r / 5.2,
            r / 16,
            (i / n) * TAU,
          );
          c.fillStyle = rgba(ink(s, k), a * 0.55);
          c.fill();
          c.strokeStyle = rgba(strong(s), a * 0.9);
          c.lineWidth = 1.2;
          c.stroke();
          const q = ((i + 0.5) / n) * TAU;
          dot(c, x + Math.cos(q) * r * (k / 6), y + Math.sin(q) * r * (k / 6), 3, rgba(s.pal[2], a * 2));
        }
      }
    motifs(s, m, 320, 34, a * 1.4);
  },
  /** Winter: ice crystals of every size, and frost that creeps in from the corners. */
  frost(s, m, a) {
    const { c } = s;
    const crystal = (x: number, y: number, r: number, turn: number, k: number) => {
      c.strokeStyle = rgba(s.dark ? '#ffffff' : blend(s.pal[1], '#5aa6d8', 0.6), k);
      c.lineWidth = Math.max(1, r / 34);
      c.lineCap = 'round';
      c.beginPath();
      for (let i = 0; i < 6; i++) {
        const q = turn + (i * TAU) / 6;
        const [ux, uy] = [Math.cos(q), Math.sin(q)];
        c.moveTo(x, y);
        c.lineTo(x + ux * r, y + uy * r);
        for (const p of [0.4, 0.62, 0.82])
          for (const side of [-1, 1]) {
            const b = q + side * 0.9;
            c.moveTo(x + ux * r * p, y + uy * r * p);
            c.lineTo(
              x + ux * r * p + Math.cos(b) * r * 0.26 * (1.2 - p),
              y + uy * r * p + Math.sin(b) * r * 0.26 * (1.2 - p),
            );
          }
      }
      c.stroke();
    };
    for (const [x, y] of [
      [0, 0],
      [s.w, 0],
      [s.w, s.h * 0.7],
      [0, s.h * 0.75],
    ] as const)
      for (let i = 0; i < 9; i++) {
        const q = Math.atan2(s.h / 2 - y, s.w / 2 - x) + (rnd(i, 7) - 0.5) * 1.6;
        const d = rnd(i, x + 8) * Math.min(s.w, s.h) * 0.42;
        crystal(
          x + Math.cos(q) * d,
          y + Math.sin(q) * d,
          30 + rnd(i, 9) * 70,
          rnd(i, 3),
          a * (2.1 - d / s.h),
        );
      }
    grid(s, 190, (x, y, i) =>
      crystal(x + rnd(i, 5) * 60, y + rnd(i, 6) * 60, 10 + rnd(i, 7) * 18, rnd(i, 8), a * 1.2),
    );
    motifs(s, m, 380, 30, a * 1.2);
  },
  /** Eid, Ramadan and the days of the Gulf: the carved star lattice of a mosque window. */
  jaali(s, m, a) {
    const { c } = s;
    const step = 118;
    c.lineWidth = 1.5;
    for (let y = 0, j = 0; y < s.h + step; y += step, j++)
      for (let x = 0, i = 0; x < s.w + step; x += step, i++) {
        // Strongest at the top and thinner towards the ground, as light through a screen.
        const k = a * (1.7 - (y / s.h) * 1.1);
        c.strokeStyle = rgba(s.dark ? s.pal[2] : s.pal[0], k);
        star(s, x, y, step * 0.42, step * 0.3, 8, 0.39);
        c.stroke();
        c.fillStyle = rgba(ink(s, i + j), k * 0.45);
        c.fill();
        star(s, x + step / 2, y + step / 2, step * 0.2, step * 0.1, 4);
        c.stroke();
        c.beginPath();
        c.moveTo(x + step * 0.42, y);
        c.lineTo(x + step * 0.58, y);
        c.moveTo(x, y + step * 0.42);
        c.lineTo(x, y + step * 0.58);
        c.stroke();
      }
    motifs(s, m, 354, 34, a * 1.3, 0.1);
  },
  /** National days: broad silk bands in the country's colours, sweeping over the whole window. */
  silk(s, m, a) {
    const { c } = s;
    for (const [at, dir] of [
      [0.02, 1],
      [0.74, -1],
    ] as const)
      for (let i = 0; i < 3; i++) {
        const y = s.h * (at + i * 0.085);
        const t = s.h * 0.085;
        const bend = (x: number, o: number) =>
          y + o + dir * (x / s.w) * s.h * 0.2 + Math.sin((x / s.w) * 5 + at * 9) * s.h * 0.06;
        const g = c.createLinearGradient(0, 0, s.w, 0);
        const colour = ink(s, i);
        for (let k = 0; k <= 6; k++)
          g.addColorStop(
            k / 6,
            rgba(k % 2 ? blend(colour, '#ffffff', 0.45) : colour, a * (k % 2 ? 1.5 : 2.3)),
          );
        c.fillStyle = g;
        c.beginPath();
        for (let x = 0; x <= s.w + 20; x += 20) c.lineTo(x, bend(x, 0));
        for (let x = s.w + 20; x >= 0; x -= 20) c.lineTo(x, bend(x, t));
        c.fill();
      }
    motifs(s, m, 270, 32, a * 1.4, 0.15);
  },
  /** New Year and other nights of fireworks: great bursts that have just opened. */
  bursts(s, m, a) {
    const { c } = s;
    for (let i = 0; i < 9; i++) {
      const [x, y, r] = [
        ((i * 0.37 + 0.12) % 1) * s.w,
        (0.05 + rnd(i, 5) * 0.62) * s.h,
        70 + rnd(i, 4) * 130,
      ];
      const n = 22 + (i % 3) * 6;
      const colour = i % 2 ? s.pal[2] : ink(s, i);
      glow(c, x, y, r * 1.1, colour, a * 1.3);
      for (let j = 0; j < n; j++) {
        const q = (j / n) * TAU;
        for (let k = 3; k < 9; k++) {
          const d = (r * k) / 9;
          dot(
            c,
            x + Math.cos(q) * d,
            y + Math.sin(q) * d + k * k * 0.25,
            0.6 + k * 0.26,
            rgba(s.dark ? blend(colour, '#ffffff', 0.35) : colour, a * (0.6 + k * 0.28)),
          );
        }
      }
    }
    motifs(s, m, 360, 30, a * 1.3);
  },
  /** Holi and other days of paint: clouds of powder that have just been thrown. */
  powder(s, m, a) {
    const { c } = s;
    const colours = [s.pal[0], s.pal[1], s.pal[2], s.pal[3], '#8b5cf6', '#22a35a'];
    for (let i = 0; i < 11; i++) {
      const [x, y] = [((i * 0.41 + 0.05) % 1.05) * s.w, ((i * 0.29 + 0.08) % 1) * s.h];
      const r = Math.min(s.w, s.h) * (0.2 + rnd(i, 3) * 0.24);
      const colour = colours[i % 6]!;
      for (let k = 0; k < 7; k++)
        glow(
          c,
          x + (rnd(k, i) - 0.5) * r,
          y + (rnd(k, i + 20) - 0.5) * r,
          r * (0.4 + rnd(k, i + 40) * 0.5),
          colour,
          a * 1.5,
        );
      for (let k = 0; k < 46; k++) {
        const [q, d] = [rnd(k, i + 60) * TAU, r * (0.3 + rnd(k, i + 80) * 1.1)];
        dot(
          c,
          x + Math.cos(q) * d,
          y + Math.sin(q) * d,
          0.8 + rnd(k, i + 90) * 3.4,
          rgba(colour, a * (2.8 - d / r)),
        );
      }
    }
    motifs(s, m, 330, 32, a * 1.4);
  },
  /** Nature days: long fronds that grow in from both sides. */
  fronds(s, m, a) {
    const { c } = s;
    for (let i = 0; i < 12; i++) {
      const left = i % 2 === 0;
      const x0 = left ? -20 : s.w + 20;
      const y0 = s.h * (0.05 + (i / 12) * 1.05);
      const len = Math.min(s.w * 0.42, 420) * (0.6 + rnd(i, 3) * 0.6);
      const dir = left ? -0.55 : Math.PI + 0.55;
      const colour = [s.pal[0], '#22a35a', s.pal[2]][i % 3]!;
      const n = 15;
      const at = (t: number) =>
        [x0 + Math.cos(dir) * len * t, y0 + Math.sin(dir) * len * t + t * t * len * 0.34] as const;
      line(
        c,
        Array.from({ length: 12 }, (_, k) => at(k / 11)),
        rgba(colour, a * 1.8),
        2,
      );
      for (let k = 1; k < n; k++) {
        const [x, y] = at(k / n);
        const [nx, ny] = at((k + 1) / n);
        const q = Math.atan2(ny - y, nx - x);
        for (const side of [-1, 1]) {
          petal(s, x, y, len * 0.2 * (1.15 - k / n), len * 0.035, q + side * 0.85);
          c.fillStyle = rgba(colour, a * 1.25);
          c.fill();
        }
      }
    }
    motifs(s, m, 300, 28, a * 1.2, 0.8);
  },
  /** Health days: a calm clinic paper of rounded crosses, with one long heartbeat. */
  clinic(s, m, a) {
    const { c } = s;
    grid(s, 92, (x, y, i, odd) => {
      const r = i % 5 === 0 ? 15 : 8;
      c.fillStyle = rgba(ink(s, odd ? 1 : 0), a * (i % 5 === 0 ? 1.1 : 0.7));
      c.beginPath();
      c.roundRect(x - r, y - r / 3, r * 2, (r * 2) / 3, r / 4);
      c.roundRect(x - r / 3, y - r, (r * 2) / 3, r * 2, r / 4);
      c.fill();
    });
    for (const [y, k] of [
      [0.32, 1],
      [0.78, 0.7],
    ] as const) {
      const pts: [number, number][] = [];
      for (let x = 0; x < s.w + 260; x += 260)
        pts.push(
          [x, 0],
          [x + 90, 0],
          [x + 104, -14],
          [x + 118, 0],
          [x + 132, 8],
          [x + 146, -64],
          [x + 162, 40],
          [x + 174, 0],
          [x + 200, -18],
          [x + 224, 0],
        );
      line(
        c,
        pts.map(([x, d]) => [x, s.h * y + d * k] as const),
        rgba(s.pal[0], a * 2),
        3,
      );
    }
    motifs(s, m, 276, 34, a * 1.4, 0.15);
  },
  /** Science and night-sky days: constellations. */
  constellation(s, m, a) {
    const { c } = s;
    for (let i = 0; i < 9; i++) {
      const [x, y] = [(0.02 + (i % 5) * 0.21 + rnd(i, 1) * 0.08) * s.w, (0.06 + rnd(i, 2) * 0.72) * s.h];
      const pts = Array.from(
        { length: 6 },
        (_, k) => [x + k * 34 + rnd(k, i) * 26, y + (rnd(k, i + 9) - 0.5) * 150] as const,
      );
      line(c, pts, rgba(strong(s), a * 1.1), 1.2);
      pts.forEach(([px, py], k) => {
        glow(c, px, py, 13, s.pal[2], a * 2);
        star(s, px, py, 4 + (k % 3) * 2, 1.8, 4);
        c.fillStyle = rgba(s.dark ? '#ffffff' : s.pal[0], a * 3.2);
        c.fill();
      });
    }
    for (let i = 0; i < 170; i++)
      dot(
        c,
        rnd(i, 21) * s.w,
        rnd(i, 22) * s.h,
        0.6 + rnd(i, 23) * 1.4,
        rgba(strong(s), a * (1 + rnd(i, 24) * 2)),
      );
    motifs(s, m, 340, 34, a * 1.4);
  },
  /** Water and the east: fish-scale waves. */
  scales(s, _, a) {
    const { c } = s;
    const r = 58;
    c.lineWidth = 1.6;
    for (let y = s.h + r, j = 0; y > -r; y -= r / 2, j++)
      for (let x = j % 2 ? 0 : r; x < s.w + r; x += r * 2)
        for (let k = 3; k > 0; k--) {
          c.strokeStyle = rgba(ink(s, k + j), a * (0.5 + (y / s.h) * 1.1));
          ring(s, x, y, (r * k) / 3 - 2, Math.PI, TAU);
        }
  },
  /** Mountains, sleep and quiet days: the contour lines of a map. */
  contours(s, m, a) {
    const { c } = s;
    for (let i = 0; i < 15; i++) {
      c.strokeStyle = rgba(ink(s, i), a * (i % 4 ? 0.95 : 1.9));
      c.lineWidth = i % 4 ? 1.2 : 2;
      c.beginPath();
      for (let x = 0; x <= s.w + 14; x += 14)
        c.lineTo(
          x,
          s.h * (0.02 + i * 0.07) +
            Math.sin(x / 190 + i * 0.35) * 34 +
            Math.sin(x / 83 + i * 0.6) * 12 * Math.cos(x / 400),
        );
      c.stroke();
    }
    motifs(s, m, 370, 32, a * 1.3);
  },
  /** Family days, tailoring and highland days: a woven check. */
  tartan(s, m, a) {
    const { c } = s;
    const step = 150;
    for (const [off, w, i] of [
      [0, 44, 0],
      [60, 10, 2],
      [82, 26, 1],
      [122, 4, 2],
    ] as const) {
      c.fillStyle = rgba(ink(s, i), a * 0.75);
      for (let x = off; x < s.w; x += step) c.fillRect(x, 0, w, s.h);
      for (let y = off; y < s.h; y += step) c.fillRect(0, y, s.w, w);
    }
    motifs(s, m, 300, 36, a * 1.6, 0.15);
  },
  /** Mexico and the Day of the Dead: rows of cut paper. */
  papel(s, m, a) {
    const { c } = s;
    const colours = [s.pal[0], s.pal[2], '#14b8a6', s.pal[1], '#f472b6'];
    const [w, h] = [128, 104];
    for (let j = 0, y = 26; y < s.h; y += h + 74, j++)
      for (let x = j % 2 ? -w / 2 : 0, i = j; x < s.w; x += w + 12, i++) {
        c.fillStyle = rgba(colours[i % 5]!, a * 1.35);
        c.beginPath();
        c.rect(x, y, w, h);
        for (let k = 0; k < 6; k++) c.arc(x + (k + 0.5) * (w / 6), y + h, w / 12, Math.PI, 0, true);
        // The cut-outs: a flower in the middle and a border of holes.
        for (let k = 0; k < 8; k++) {
          const q = (k / 8) * TAU;
          c.moveTo(x + w / 2 + Math.cos(q) * 20 + 8, y + h / 2 + Math.sin(q) * 20);
          c.arc(x + w / 2 + Math.cos(q) * 20, y + h / 2 + Math.sin(q) * 20, 8, 0, TAU, true);
        }
        for (let k = 0; k < 9; k++) {
          c.moveTo(x + 10 + k * 13.5 + 3.4, y + 12);
          c.arc(x + 10 + k * 13.5, y + 12, 3.4, 0, TAU, true);
        }
        c.fill();
      }
    motifs(s, m, 300, 30, a * 1.2);
  },
  /** Technology days: tracks and joints of a printed board. */
  circuit(s, m, a) {
    const { c } = s;
    for (let i = 0; i < 34; i++) {
      let [x, y] = [Math.round(rnd(i, 1) * (s.w / 40)) * 40, Math.round(rnd(i, 2) * (s.h / 40)) * 40];
      const colour = rgba(ink(s, i), a * 1.5);
      dot(c, x, y, 5, colour);
      const pts: [number, number][] = [[x, y]];
      for (let k = 0; k < 4; k++) {
        const run = (1 + Math.floor(rnd(i * 5 + k, 3) * 4)) * 40;
        if (k % 2) [x, y] = [x + 40, y + (rnd(i, k) > 0.5 ? 40 : -40)];
        else x += run;
        pts.push([x, y]);
      }
      line(c, pts, colour, 2);
      c.lineWidth = 2;
      c.strokeStyle = colour;
      ring(s, x + 6, y, 6);
    }
    motifs(s, m, 320, 34, a * 1.4, 0);
  },
  /** Bees, chemistry and quality: honeycomb that fills in here and there. */
  honeycomb(s, m, a) {
    const { c } = s;
    const r = 46;
    const step = r * Math.sqrt(3);
    c.lineWidth = 1.5;
    let n = 0;
    for (let y = 0, j = 0; y < s.h + r; y += r * 1.5, j++)
      for (let x = j % 2 ? step / 2 : 0; x < s.w + step; x += step, n++) {
        c.beginPath();
        for (let i = 0; i < 6; i++)
          c.lineTo(x + Math.sin((i * TAU) / 6) * (r - 3), y + Math.cos((i * TAU) / 6) * (r - 3));
        c.closePath();
        c.strokeStyle = rgba(ink(s, j), a);
        c.stroke();
        if (rnd(n, 4) > 0.72) {
          c.fillStyle = rgba(s.pal[2], a * 1.5);
          c.fill();
          if (m.length) put(s, m[n % m.length]!, x, y, 36, 0, a * 2.2);
        }
      }
  },
  /** Reading, writing and law: ruled pages. */
  pages(s, m, a) {
    const { c } = s;
    for (let i = 0; i < 9; i++) {
      const [w, h] = [230, 300];
      c.save();
      c.translate((((i * 0.31 + 0.04) % 1.02) - 0.03) * s.w, ((i * 0.37 + 0.02) % 0.95) * s.h);
      c.rotate((rnd(i, 3) - 0.5) * 0.5);
      c.fillStyle = rgba(s.dark ? s.pal[3] : '#ffffff', s.dark ? a * 0.55 : 0.5);
      c.strokeStyle = rgba(s.pal[0], a * 1.4);
      c.lineWidth = 1.2;
      c.beginPath();
      c.roundRect(0, 0, w, h, 8);
      c.fill();
      c.stroke();
      c.strokeStyle = rgba(ink(s, i), a * 1.5);
      for (let y = 40; y < h - 18; y += 21) {
        c.beginPath();
        c.moveTo(24, y);
        c.lineTo(w - 24 - rnd(y, i) * 80, y);
        c.stroke();
      }
      c.strokeStyle = rgba('#dc2626', a * 1.6);
      c.beginPath();
      c.moveTo(16, 8);
      c.lineTo(16, h - 8);
      c.stroke();
      c.restore();
    }
    motifs(s, m, 300, 36, a * 1.6);
  },
  /** Music and dance: staves that wave across the window. */
  staves(s, m, a) {
    const { c } = s;
    for (let j = 0; j < 4; j++) {
      const at = (x: number) =>
        s.h * (0.12 + j * 0.23) + Math.sin(x / 230 + j * 1.6) * 46 + Math.sin(x / 90 + j) * 8;
      for (let i = 0; i < 5; i++)
        line(
          c,
          Array.from({ length: Math.ceil(s.w / 20) + 2 }, (_, k) => [k * 20, at(k * 20) + i * 13] as const),
          rgba(ink(s, j), a * 1.3),
          1.4,
        );
      for (let x = 60 + j * 50, i = 0; x < s.w; x += 170, i++) {
        const y = at(x) + (i % 5) * 13;
        c.fillStyle = rgba(ink(s, j + 1), a * 3);
        c.beginPath();
        c.ellipse(x, y, 9, 6.5, -0.4, 0, TAU);
        c.fill();
        line(
          c,
          [
            [x + 8, y - 2],
            [x + 8, y - 42],
          ],
          rgba(ink(s, j + 1), a * 3),
          2.2,
        );
      }
    }
    motifs(s, m, 380, 34, a * 1.3);
  },
  /** Building and engineering days: drawing-office paper. */
  blueprint(s, m, a) {
    const { c } = s;
    for (const [step, k] of [
      [26, 0.45],
      [130, 1.2],
    ] as const) {
      c.strokeStyle = rgba(s.pal[0], a * k);
      c.lineWidth = 1;
      c.beginPath();
      for (let x = 0.5; x < s.w; x += step) {
        c.moveTo(x, 0);
        c.lineTo(x, s.h);
      }
      for (let y = 0.5; y < s.h; y += step) {
        c.moveTo(0, y);
        c.lineTo(s.w, y);
      }
      c.stroke();
    }
    c.strokeStyle = rgba(strong(s), a * 1.7);
    c.lineWidth = 1.6;
    for (let i = 0; i < 6; i++) {
      const [x, y, r] = [((i * 0.39 + 0.1) % 1) * s.w, ((i * 0.31 + 0.15) % 0.9) * s.h, 50 + rnd(i, 3) * 80];
      ring(s, x, y, r);
      c.setLineDash([7, 6]);
      ring(s, x, y, r * 0.62);
      c.setLineDash([]);
      line(
        c,
        [
          [x - r - 20, y],
          [x + r + 20, y],
        ],
        rgba(strong(s), a * 1.4),
        1.2,
      );
      line(
        c,
        [
          [x, y - r - 20],
          [x, y + r + 20],
        ],
        rgba(strong(s), a * 1.4),
        1.2,
      );
    }
    motifs(s, m, 390, 40, a * 1.5, 0);
  },
  /** China, Korea and Japan: rolling cloud heads. */
  cloudheads(s, m, a) {
    const { c } = s;
    c.lineCap = 'round';
    c.lineWidth = 2.4;
    grid(
      s,
      250,
      (x, y, i) => {
        c.strokeStyle = rgba(ink(s, i), a * 1.35);
        for (const [dx, r] of [
          [-44, 24],
          [0, 36],
          [46, 22],
        ] as const)
          for (let k = 1; k <= 3; k++) ring(s, x + dx, y, (r * k) / 3, Math.PI * 0.95, TAU * 1.02);
        line(
          c,
          [
            [x - 86, y + 3],
            [x + 96, y + 3],
          ],
          rgba(ink(s, i), a * 1.35),
          2.4,
        );
        line(
          c,
          [
            [x - 40, y + 13],
            [x + 130, y + 13],
          ],
          rgba(ink(s, i), a * 0.9),
          2.4,
        );
      },
      150,
    );
    motifs(s, m, 330, 34, a * 1.4);
  },
  /** Happy, playful days: big soft dots. */
  dots(s, m, a) {
    grid(s, 128, (x, y, i) => {
      const r = 16 + rnd(i, 3) * 34;
      dot(s.c, x, y, r, rgba(ink(s, i), a * 0.85));
      dot(s.c, x - r * 0.3, y - r * 0.32, r * 0.26, rgba('#ffffff', a * 1.6));
    });
    motifs(s, m, 256, 36, a * 1.6);
  },
  /** Crafts, Africa and the Andes: rows of woven zigzag. */
  weave(s, _, a) {
    const { c } = s;
    for (let j = 0, y = 8; y < s.h; y += 74, j++) {
      const kind = j % 3;
      const colour = rgba(ink(s, j), a * 1.25);
      if (kind === 0) {
        const pts = Array.from(
          { length: Math.ceil(s.w / 24) + 2 },
          (_, k) => [k * 24, y + (k % 2 ? 26 : 0)] as const,
        );
        line(c, pts, colour, 7);
        line(
          c,
          pts.map(([x, q]) => [x, q + 14] as const),
          rgba(s.pal[2], a * 1.4),
          3,
        );
      } else
        for (let x = 0; x < s.w + 48; x += 48) {
          c.fillStyle = colour;
          c.beginPath();
          if (kind === 1) {
            c.moveTo(x, y);
            c.lineTo(x + 24, y + 20);
            c.lineTo(x, y + 40);
            c.lineTo(x - 24, y + 20);
          } else {
            c.moveTo(x, y + 34);
            c.lineTo(x + 24, y);
            c.lineTo(x + 48, y + 34);
          }
          c.fill();
          dot(c, x + (kind === 1 ? 0 : 24), y + 20, 5, rgba(s.pal[2], a * 2));
        }
    }
  },
  /** Mornings, unity and freedom: rays from the horizon. */
  rays(s, m, a) {
    const { c } = s;
    const [x, y, r] = [s.w * 0.62, s.h * 0.98, Math.hypot(s.w, s.h)];
    for (let i = 0; i < 28; i++) {
      const q = Math.PI + (i / 28) * Math.PI;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rgba(ink(s, i + 2), a * 1.7));
      g.addColorStop(1, rgba(ink(s, i + 2), a * 0.35));
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(x, y);
      c.arc(x, y, r, q, q + (Math.PI / 28) * (i % 2 ? 0.42 : 1));
      c.fill();
    }
    motifs(s, m, 310, 34, a * 1.4);
  },
  /** Days of love, mothers and flowers: a loose fall of petals. */
  petals(s, m, a) {
    const { c } = s;
    grid(s, 78, (x, y, i) => {
      const [px, py, q] = [x + rnd(i, 1) * 50, y + rnd(i, 2) * 50, rnd(i, 3) * TAU];
      petal(s, px, py, 20 + rnd(i, 4) * 22, 7 + rnd(i, 5) * 8, q);
      c.fillStyle = rgba(ink(s, i), a * 1.2);
      c.fill();
    });
    for (let i = 0; i < 5; i++) {
      const [x, y] = [((i * 0.43 + 0.08) % 1) * s.w, ((i * 0.33 + 0.12) % 0.9) * s.h];
      for (let k = 0; k < 3; k++)
        for (let j = 0; j < 8; j++) {
          petal(s, x, y, 92 - k * 26, 24 - k * 5, (j / 8) * TAU + k * 0.4);
          c.fillStyle = rgba(ink(s, k), a * 0.65);
          c.fill();
        }
    }
    motifs(s, m, 340, 34, a * 1.4, 0.6);
  },
  /** Medicine under the microscope. */
  cells(s, m, a) {
    const { c } = s;
    grid(s, 150, (x, y, i) => {
      const r = 26 + rnd(i, 3) * 34;
      const colour = ink(s, i);
      c.fillStyle = rgba(colour, a * 0.65);
      c.beginPath();
      for (let k = 0; k <= 24; k++) {
        const q = (k / 24) * TAU;
        const d = r * (1 + Math.sin(q * 3 + i) * 0.08);
        c.lineTo(x + Math.cos(q) * d, y + Math.sin(q) * d);
      }
      c.fill();
      c.strokeStyle = rgba(colour, a * 1.5);
      c.lineWidth = 1.8;
      c.stroke();
      dot(c, x + r * 0.15, y - r * 0.1, r * 0.3, rgba(colour, a * 1.3));
    });
    motifs(s, m, 300, 34, a * 1.5);
  },
  /** Games, travel and tickets: a harlequin of diamonds. */
  argyle(s, m, a) {
    const { c } = s;
    const [w, h] = [96, 138];
    for (let y = 0, j = 0; y < s.h + h; y += h / 2, j++)
      for (let x = j % 2 ? w / 2 : 0, i = j; x < s.w + w; x += w, i++) {
        c.beginPath();
        c.moveTo(x, y - h / 2);
        c.lineTo(x + w / 2, y);
        c.lineTo(x, y + h / 2);
        c.lineTo(x - w / 2, y);
        c.closePath();
        c.fillStyle = rgba(ink(s, i), a * (j % 2 ? 0.95 : 0.35));
        c.fill();
      }
    motifs(s, m, 288, 36, a * 1.7, 0.1);
  },
  /** Autumn and spooky nights: bare branches that reach in from the edges. */
  branches(s, m, a) {
    const { c } = s;
    const grow = (x: number, y: number, q: number, len: number, w: number, k: number, i: number) => {
      if (k > 5 || len < 10) return;
      const [nx, ny] = [x + Math.cos(q) * len, y + Math.sin(q) * len];
      line(
        c,
        [
          [x, y],
          [nx, ny],
        ],
        rgba(blend(s.pal[1], s.dark ? s.pal[0] : '#3b2a1a', 0.35), a * 2.6),
        w,
      );
      grow(nx, ny, q + 0.32 + rnd(i, k) * 0.3, len * 0.76, w * 0.68, k + 1, i * 2 + 1);
      grow(nx, ny, q - 0.28 - rnd(i, k + 9) * 0.35, len * 0.7, w * 0.62, k + 1, i * 2 + 2);
    };
    grow(-6, s.h * 0.2, 0.15, 120, 9, 0, 1);
    grow(s.w + 6, s.h * 0.08, Math.PI - 0.3, 130, 10, 0, 2);
    grow(s.w + 6, s.h * 0.66, Math.PI + 0.35, 104, 8, 0, 3);
    grow(-6, s.h * 0.78, -0.4, 100, 8, 0, 4);
    motifs(s, m, 260, 32, a * 1.5, 0.6);
  },
  /** Solemn days: nothing but a slow fall of light. */
  hush(s, _, a) {
    const { c } = s;
    for (let i = 0; i < 5; i++) {
      const g = c.createLinearGradient(0, 0, s.w * 0.25, s.h);
      g.addColorStop(0, rgba(s.pal[2], a * 0.9));
      g.addColorStop(1, rgba(s.pal[2], 0));
      c.fillStyle = g;
      const x = s.w * (0.05 + i * 0.21);
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x + s.w * 0.07, 0);
      c.lineTo(x + s.w * 0.2, s.h);
      c.lineTo(x + s.w * 0.04, s.h);
      c.fill();
    }
  },
};
