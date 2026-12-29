import { blend, dot, glow, line, put, rgba, rnd, wrap, type Stage } from './draw.js';

const sag = (x: number, span: number, deep: number) => Math.sin((wrap(x, span) / span) * Math.PI) * deep;
const rope = (s: Stage, span: number, deep: number, colour: string, w = 1.6) =>
  line(
    s.c,
    Array.from({ length: Math.ceil(s.w / 10) + 2 }, (_, j) => [j * 10, 3 + sag(j * 10, span, deep)] as const),
    colour,
    w,
  );

type Trim = (s: Stage) => void;
/** What hangs from the top edge of the banner. `hang:<motif>` works for every drawing. */
export const TRIMS: Record<string, Trim> = {
  none() {},
  bulbs(s) {
    rope(s, 150, 17, '#14532d', 3);
    const colours = [s.pal[0], s.pal[2], '#22a35a', '#3b82f6', s.pal[3]];
    for (let x = 13, i = 0; x < s.w; x += 27, i++) {
      const on = 0.55 + Math.sin(s.t * 1.7 + i * 2.1) * 0.45;
      const [y, colour] = [3 + sag(x, 150, 17), colours[i % 5]!];
      glow(s.c, x, y + 11, 21, colour, 0.2 + on * 0.55);
      s.c.fillStyle = '#334155';
      s.c.fillRect(x - 2.5, y, 5, 5);
      s.c.fillStyle = blend(colour, '#ffffff', on * 0.3);
      s.c.beginPath();
      s.c.ellipse(x, y + 12, 5, 8, 0, 0, 7);
      s.c.fill();
      dot(s.c, x - 1.6, y + 9, 1.5, 'rgba(255,255,255,.8)');
    }
  },
  bunting(s) {
    rope(s, 200, 15, rgba(s.pal[3], 0.8));
    for (let x = 8, i = 0; x < s.w; x += 30, i++) {
      const y = 3 + sag(x + 12, 200, 15);
      const wave = Math.sin(s.t * 2 + i * 0.8) * 3.5;
      s.c.fillStyle = [s.pal[0], '#ffffff', s.pal[1], s.pal[2]][i % 4]!;
      s.c.beginPath();
      s.c.moveTo(x, y);
      s.c.lineTo(x + 24, y);
      s.c.lineTo(x + 12 + wave, y + 25);
      s.c.fill();
    }
  },
  toran(s) {
    rope(s, 120, 11, '#b45309', 2);
    for (let x = 9, i = 0; x < s.w; x += 19, i++) {
      const y = 3 + sag(x, 120, 11);
      const turn = Math.sin(s.t * 1.4 + i * 0.6) * 0.09;
      if (i % 3) put(s, 'mangoleaf', x, y + 14, 27, turn);
      else {
        for (let j = 0; j < 3; j++)
          put(s, 'marigold', x + turn * j * 12, y + 5 + j * 12, 17 - j * 2, s.t * 0.1);
      }
    }
  },
  papel(s) {
    rope(s, 170, 9, rgba(s.pal[3], 0.85));
    const colours = [s.pal[0], s.pal[2], '#14b8a6', s.pal[1], '#f472b6'];
    for (let x = 6, i = 0; x < s.w; x += 42, i++) {
      const y = 3 + sag(x + 18, 170, 9);
      s.c.save();
      s.c.translate(x + 18, y);
      s.c.rotate(Math.sin(s.t * 1.5 + i * 0.7) * 0.07);
      s.c.fillStyle = colours[i % 5]!;
      s.c.beginPath();
      s.c.moveTo(-18, 0);
      s.c.lineTo(18, 0);
      s.c.lineTo(18, 24);
      for (let j = 0; j < 6; j++) s.c.arc(15 - j * 6, 24, 3, 0, Math.PI);
      s.c.lineTo(-18, 0);
      for (const [hx, hy, r] of [
        [0, 12, 5],
        [-11, 8, 2.4],
        [11, 8, 2.4],
        [-11, 17, 2.4],
        [11, 17, 2.4],
      ] as const) {
        s.c.moveTo(hx + r, hy);
        s.c.arc(hx, hy, r, 0, 7, true);
      }
      s.c.fill();
      s.c.restore();
    }
  },
  awning(s) {
    for (let x = 0, i = 0; x < s.w; x += 32, i++) {
      s.c.fillStyle = i % 2 ? '#ffffff' : s.pal[0];
      s.c.fillRect(x, 0, 32, 13);
      s.c.beginPath();
      s.c.ellipse(x + 16, 13, 16, 10 + Math.sin(s.t * 1.6 + i * 0.5) * 1.6, 0, 0, Math.PI);
      s.c.fill();
    }
  },
  drip(s) {
    s.c.fillStyle = s.pal[2];
    s.c.fillRect(0, 0, s.w, 6);
    for (let x = 12, i = 0; x < s.w; x += 25, i++) {
      const p = (s.t * 0.17 + rnd(i, 1)) % 1;
      const len = 6 + rnd(i, 2) * 16 + p * 7;
      s.c.beginPath();
      s.c.moveTo(x - 10, 5);
      s.c.quadraticCurveTo(x - 4, 7, x - 4, len);
      s.c.arc(x, len, 4, Math.PI, 0, true);
      s.c.quadraticCurveTo(x + 4, 7, x + 10, 5);
      s.c.fill();
      if (p > 0.72) dot(s.c, x, len + (p - 0.72) * 190, 2.8, rgba(s.pal[2], 1 - (p - 0.72) / 0.28));
    }
  },
  circuit(s) {
    for (let x = 14, i = 0; x < s.w; x += 38, i++) {
      const len = 10 + rnd(i, 1) * 17;
      line(
        s.c,
        [
          [x, 0],
          [x, len * 0.5],
          [x + 8, len],
        ],
        rgba(s.pal[3], 0.5),
        2,
      );
      dot(s.c, x + 8, len, 3.6, rgba(s.pal[2], 0.45 + Math.sin(s.t * 1.8 + i * 1.7) * 0.4));
    }
  },
  hazard(s) {
    for (let x = -30, i = 0; x < s.w + 30; x += 21, i++) {
      s.c.fillStyle = i % 2 ? '#1f2430' : '#facc15';
      s.c.beginPath();
      const o = (s.t * 5) % 42;
      s.c.moveTo(x + o, 0);
      s.c.lineTo(x + 21 + o, 0);
      s.c.lineTo(x + 9 + o, 12);
      s.c.lineTo(x - 12 + o, 12);
      s.c.fill();
    }
  },
  net(s) {
    s.c.strokeStyle = rgba('#ffffff', 0.45);
    s.c.lineWidth = 1.2;
    s.c.beginPath();
    for (let x = -30; x < s.w + 30; x += 15) {
      const m = Math.sin(s.t + x * 0.02) * 2;
      s.c.moveTo(x, 0);
      s.c.lineTo(x + 28 + m, 28);
      s.c.moveTo(x + 28, 0);
      s.c.lineTo(x + m, 28);
    }
    s.c.stroke();
  },
  pulse(s) {
    const pts = Array.from({ length: Math.ceil(s.w / 4) }, (_, j) => {
      const p = (j * 4) % 130;
      return [j * 4, 15 + (p < 6 ? 5 : p < 12 ? -12 : p < 18 ? 9 : 0)] as const;
    });
    line(s.c, pts, rgba(s.pal[3], 0.3), 2);
    const head = Math.floor(wrap(s.t * 42, pts.length));
    line(
      s.c,
      pts.slice(Math.max(0, head - 36), head + 1).concat(head < 2 ? [pts[0]!, pts[1]!] : []),
      s.pal[2],
      2.8,
    );
  },
  soundline(s) {
    for (let x = 4, i = 0; x < s.w; x += 8, i++) {
      const y = 3 + Math.abs(Math.sin(s.t * 1.6 + i * 0.4) * Math.sin(i * 0.13 + s.t * 0.4)) * 23;
      s.c.fillStyle = rgba(s.pal[i % 2 ? 2 : 3], 0.75);
      s.c.fillRect(x, 0, 4, y);
    }
  },
};

export function drawTrim(s: Stage, trim: string) {
  if (!trim.startsWith('hang:')) return (TRIMS[trim] ?? TRIMS.none!)(s);
  const motif = trim.slice(5);
  const step = 62;
  rope(s, step * 2, 6, rgba(s.pal[3], 0.55), 1.4);
  for (let x = step / 2, i = 0; x < s.w; x += step, i++) {
    const long = 6 + (i % 3) * 9;
    const size = 29 - (i % 3) * 2;
    s.c.save();
    s.c.translate(x, 3 + sag(x, step * 2, 6));
    s.c.rotate(Math.sin(s.t * 1.15 + i * 0.9) * 0.13);
    line(
      s.c,
      [
        [0, 0],
        [0, long],
      ],
      rgba(s.pal[3], 0.6),
      1.3,
    );
    put(s, motif, 0, long + size * 0.46, size);
    s.c.restore();
  }
}
