import { canvas, TAU, type Ctx } from './draw.js';
import { MOTIFS, type Palette } from './motifs.js';
import { drawShapes } from './draw.js';

/**
 * National flags (Saudi Arabia's carries the declaration of faith, so it is not used as a decoration) on a 90 by 60 field, as data. `h`/`v`: stripes across or down, colour*weight. Then parts:
 *
 * `circle x y r colour`, `star x y r colour [turn]`, `star7`, `box x y w h colour`, `tri colour`, `cross colour w x`,
 * `poly colour x y ...`, `motif name x y size a [b c d]`, `ring`, `jack x y w h`, `moon x y r colour back`.
 */
const FLAGS: Record<string, string> = {
  AE: 'h #00732f #ffffff #000000;box 0 0 22 60 #ff0000',
  AR: 'h #74acdf #ffffff #74acdf;motif sunofmay 45 30 18 #f6b40e',
  AU: 'h #00247d;jack 0 0 45 30;star7 22 45 9 #ffffff;star7 68 50 4 #ffffff;star7 58 27 4 #ffffff;star7 68 11 4 #ffffff;star7 79 22 4 #ffffff;star 73 32 2 #ffffff',
  BD: 'h #006a4e;circle 40 30 18 #f42a41',
  BE: 'v #000000 #fae042 #ed2939',
  BR: 'h #009b3a;poly #fedf00 45 5 84 30 45 55 6 30;circle 45 30 13 #002776;arc 45 48 22 #ffffff',
  CA: 'v #d52b1e #ffffff*2 #d52b1e;motif maple 45 30 36 #d52b1e',
  CH: 'h #d52b1e;box 39 13 12 34 #ffffff;box 28 24 34 12 #ffffff',
  CL: 'h #ffffff #d52b1e;box 0 0 30 30 #0039a6;star 15 15 9 #ffffff',
  CN: 'h #de2910;star 15 15 9 #ffde00;star 30 6 3 #ffde00 20;star 36 12 3 #ffde00 45;star 36 21 3 #ffde00;star 30 27 3 #ffde00 20',
  CO: 'h #fcd116*2 #003893 #ce1126',
  DE: 'h #000000 #dd0000 #ffce00',
  DK: 'h #c60c30;cross #ffffff 9 32',
  EG: 'h #ce1126 #ffffff #000000;motif falcon 45 30 17 #c09300',
  ES: 'h #aa151b #f1bf00*2 #aa151b;box 24 22 9 13 #aa151b;box 26 24 5 5 #f1bf00;motif crown 28.5 17 10 #aa151b',
  FI: 'h #ffffff;cross #003580 13 32',
  FR: 'v #0055a4 #ffffff #ef4135',
  GH: 'h #ce1126 #fcd116 #006b3f;star 45 30 10 #000000',
  GR: 'h #0d5eaf #ffffff #0d5eaf #ffffff #0d5eaf #ffffff #0d5eaf #ffffff #0d5eaf;box 0 0 33 33.3 #0d5eaf;box 13.3 0 6.7 33.3 #ffffff;box 0 13.3 33 6.7 #ffffff',
  ID: 'h #ce1126 #ffffff',
  IN: 'h #ff9933 #ffffff #138808;motif chakra 45 30 20 #000080',
  IT: 'v #009246 #ffffff #ce2b37',
  JP: 'h #ffffff;circle 45 30 17 #bc002d',
  KE: 'h #000000*6 #ffffff #bb0000*6 #ffffff #006600*6;motif maasaishield 45 30 44 #bb0000',
  KR: 'h #ffffff;yin 45 30 14;bars 18 15 -34;bars 72 45 -34;bars 72 15 34;bars 18 45 34',
  KW: 'h #007a3d #ffffff #ce1126;poly #000000 0 0 22 20 22 40 0 60',
  LK: 'h #ffbe29;box 4 4 11 52 #00534e;box 15 4 11 52 #eb7400;box 30 4 56 52 #8d153a;motif tiger 58 31 38 #ffbe29',
  MA: 'h #c1272d;pent 45 30 14 #006233',
  MX: 'v #006847 #ffffff #ce1126;motif falcon 45 28 17 #8b5a2b;motif laurel 45 34 17 #006847',
  MY: 'h #cc0001 #ffffff #cc0001 #ffffff #cc0001 #ffffff #cc0001 #ffffff #cc0001 #ffffff #cc0001 #ffffff #cc0001 #ffffff;box 0 0 45 34.3 #010066;moon 18 17 11 #ffcc00 #010066;star14 31 17 8 #ffcc00',
  NG: 'v #008751 #ffffff #008751',
  NL: 'h #ae1c28 #ffffff #21468b',
  NO: 'h #ba0c2f;cross #ffffff 15 32;cross #00205b 7 32',
  NZ: 'h #00247d;jack 0 0 45 30;star 68 48 5 #ffffff;star 68 48 3.6 #cc142b;star 58 26 4.4 #ffffff;star 58 26 3 #cc142b;star 68 12 4.4 #ffffff;star 68 12 3 #cc142b;star 78 23 4 #ffffff;star 78 23 2.7 #cc142b',
  PE: 'v #d91023 #ffffff #d91023',
  PH: 'h #0038a8 #ce1126;tri #ffffff;motif sunface 16 30 16 #fcd116;star 5 7 3.6 #fcd116;star 5 53 3.6 #fcd116;star 42 30 3.6 #fcd116 90',
  PK: 'h #01411c;box 0 0 22 60 #ffffff;moon 55 30 16 #ffffff #01411c;star 64 21 6 #ffffff 20',
  PL: 'h #ffffff #dc143c',
  PT: 'v #006600*2 #ff0000*3;circle 36 30 12 #ffe000;circle 36 30 8.5 #ffffff;box 31 24 10 11 #ff0000;box 33 26 6 7 #ffffff',
  QA: 'h #8a1538;poly #ffffff 0 0 26 0 34 3.3 26 6.7 34 10 26 13.3 34 16.7 26 20 34 23.3 26 26.7 34 30 26 33.3 34 36.7 26 40 34 43.3 26 46.7 34 50 26 53.3 34 56.7 26 60 0 60',
  SE: 'h #006aa7;cross #fecc00 12 32',
  SG: 'h #ed2939 #ffffff;moon 17 15 10 #ffffff #ed2939;star 28 7 2.6 #ffffff;star 34 12 2.6 #ffffff;star 32 19 2.6 #ffffff;star 24 19 2.6 #ffffff;star 22 12 2.6 #ffffff',
  TR: 'h #e30a17;moon 33 30 15 #ffffff #e30a17;star 53 30 7.5 #ffffff -18',
  UA: 'h #0057b7 #ffd700',
  US: 'h #b22234 #ffffff #b22234 #ffffff #b22234 #ffffff #b22234 #ffffff #b22234 #ffffff #b22234 #ffffff #b22234;box 0 0 38 32.3 #3c3b6e;stars',
  VN: 'h #da251d;star 45 30 17 #ffff00',
  ZA: 'h #de3831 #002395;za',
};
export const FLAG_CODES = Object.keys(FLAGS);

function star(c: Ctx, x: number, y: number, r: number, colour: string, n = 5, turn = 0, inner = 0.4) {
  c.fillStyle = colour;
  c.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = (i * Math.PI) / n - Math.PI / 2 + (turn * Math.PI) / 180;
    const q = i % 2 ? r * inner : r;
    c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  c.fill();
}
function disc(c: Ctx, x: number, y: number, r: number, colour: string) {
  c.fillStyle = colour;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
}
function seg(c: Ctx, colour: string, w: number, ...p: number[]) {
  c.strokeStyle = colour;
  c.lineWidth = w;
  c.lineCap = 'butt';
  c.beginPath();
  for (let i = 0; i < p.length; i += 4) {
    c.moveTo(p[i]!, p[i + 1]!);
    c.lineTo(p[i + 2]!, p[i + 3]!);
  }
  c.stroke();
}
function jack(c: Ctx, x: number, y: number, w: number, h: number) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.fillStyle = '#00247d';
  c.fillRect(x, y, w, h);
  const [mx, my] = [x + w / 2, y + h / 2];
  seg(c, '#ffffff', h / 5, x, y, x + w, y + h, x + w, y, x, y + h);
  seg(c, '#cf142b', h / 13, x, y, x + w, y + h, x + w, y, x, y + h);
  seg(c, '#ffffff', h / 3, mx, y, mx, y + h, x, my, x + w, my);
  seg(c, '#cf142b', h / 5, mx, y, mx, y + h, x, my, x + w, my);
  c.restore();
}

function paint(c: Ctx, code: string) {
  const [field, ...parts] = FLAGS[code]!.split(';');
  const [dir, ...bands] = field!.split(' ');
  const sized = bands.map((b) => [b.split('*')[0]!, Number(b.split('*')[1] ?? 1)] as const);
  const total = sized.reduce((n, b) => n + b[1], 0);
  let at = 0;
  for (const [colour, size] of sized) {
    c.fillStyle = colour;
    const from = (at / total) * (dir === 'h' ? 60 : 90);
    const len = (size / total) * (dir === 'h' ? 60 : 90) + 0.4;
    if (dir === 'h') c.fillRect(0, from, 90, len);
    else c.fillRect(from, 0, len, 60);
    at += size;
  }
  for (const part of parts) {
    const [kind, ...raw] = part.split(' ');
    const n = raw.map(Number);
    const col = raw.filter((v) => v.startsWith('#'));
    switch (kind) {
      case 'circle':
        disc(c, n[0]!, n[1]!, n[2]!, col[0]!);
        break;
      case 'star':
        star(c, n[0]!, n[1]!, n[2]!, col[0]!, 5, n[4] ?? 0);
        break;
      case 'star7':
        star(c, n[0]!, n[1]!, n[2]!, col[0]!, 7, 0, 0.45);
        break;
      case 'star14':
        star(c, n[0]!, n[1]!, n[2]!, col[0]!, 14, 0, 0.55);
        break;
      case 'box':
        c.fillStyle = col[0]!;
        c.fillRect(n[0]!, n[1]!, n[2]!, n[3]!);
        break;
      case 'poly': {
        c.fillStyle = col[0]!;
        c.beginPath();
        for (let i = 1; i < n.length; i += 2) c.lineTo(n[i]!, n[i + 1]!);
        c.fill();
        break;
      }
      case 'tri':
        c.fillStyle = col[0]!;
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(48, 30);
        c.lineTo(0, 60);
        c.fill();
        break;
      case 'cross':
        seg(c, col[0]!, n[1]!, n[2]!, 0, n[2]!, 60, 0, 30, 90, 30);
        break;
      case 'jack':
        jack(c, n[0]!, n[1]!, n[2]!, n[3]!);
        break;
      case 'moon':
        disc(c, n[0]!, n[1]!, n[2]!, col[0]!);
        disc(c, n[0]! + n[2]! * 0.28, n[1]!, n[2]! * 0.8, col[1]!);
        break;
      case 'arc':
        c.strokeStyle = col[0]!;
        c.lineWidth = 2.4;
        c.beginPath();
        c.arc(n[0]!, n[1]!, n[2]!, -2.12, -1.02);
        c.stroke();
        break;
      case 'pent': {
        c.strokeStyle = col[0]!;
        c.lineWidth = 2.6;
        c.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i * 2 * TAU) / 5 - Math.PI / 2;
          c.lineTo(n[0]! + Math.cos(a) * n[2]!, n[1]! + Math.sin(a) * n[2]!);
        }
        c.stroke();
        break;
      }
      case 'yin': {
        const [x, y, r] = n as [number, number, number];
        c.save();
        c.translate(x, y);
        c.rotate(0.58);
        disc(c, 0, 0, r, '#0047a0');
        c.fillStyle = '#cd2e3a';
        c.beginPath();
        c.arc(0, 0, r, Math.PI, 0);
        c.fill();
        disc(c, -r / 2, 0, r / 2, '#cd2e3a');
        disc(c, r / 2, 0, r / 2, '#0047a0');
        c.restore();
        break;
      }
      case 'bars':
        c.save();
        c.translate(n[0]!, n[1]!);
        c.rotate((n[2]! * Math.PI) / 180);
        c.fillStyle = '#111111';
        for (const x of [-4.4, -1.3, 1.8]) c.fillRect(x, -7, 2.2, 14);
        c.restore();
        break;
      case 'stars':
        for (let y = 0; y < 9; y++)
          for (let x = 0; x < (y % 2 ? 5 : 6); x++)
            star(c, 3.4 + x * 6.2 + (y % 2 ? 3.1 : 0), 3.5 + y * 3.2, 1.5, '#ffffff');
        break;
      case 'za':
        seg(c, '#ffffff', 20, 30, 30, 90, 30, -6, -4, 34, 30, -6, 64, 34, 30);
        c.fillStyle = '#ffb612';
        c.beginPath();
        c.moveTo(0, 5);
        c.lineTo(32, 30);
        c.lineTo(0, 55);
        c.fill();
        seg(c, '#007a4d', 12, 30, 30, 90, 30, -6, -4, 36, 31, -6, 64, 36, 29);
        c.fillStyle = '#000000';
        c.beginPath();
        c.moveTo(0, 13);
        c.lineTo(22, 30);
        c.lineTo(0, 47);
        c.fill();
        break;
      case 'motif': {
        const size = n[3]!;
        const one = col[0]!;
        c.save();
        c.translate(n[1]! - size / 2, n[2]! - size / 2);
        c.scale(size / 100, size / 100);
        const flat = code === 'CA' || code === 'EG' || code === 'LK' || raw[0] === 'crown';
        const shapes = MOTIFS.get(raw[0]!)!.map((s) => (flat ? { ...s, paint: one } : s));
        drawShapes(c, shapes, [one, one, one, one] as Palette);
        c.restore();
      }
    }
  }
}

/** The flat flag, 3 by 2, drawn once and kept. */
const flat = new Map<string, HTMLCanvasElement>();
export function flagCloth(code: string, width: number): HTMLCanvasElement | undefined {
  if (!FLAGS[code]) return undefined;
  const px = Math.ceil(width / 60) * 60;
  const key = `${code}@${px}`;
  let el = flat.get(key);
  if (!el) {
    el = canvas(px, (px * 2) / 3);
    const c = el.getContext('2d')!;
    c.scale(px / 90, px / 90);
    paint(c, code);
    flat.set(key, el);
  }
  return el;
}

/** The flag inside a square, for use as a motif. */
export function flagSprite(code: string, size: number) {
  const cloth = flagCloth(code, size);
  if (!cloth) return undefined;
  const el = canvas(size, size);
  el.getContext('2d')!.drawImage(cloth, 0, size / 6, size, (size * 2) / 3);
  return el;
}

/** A flag on a pole, moving in the wind. x, y is the top of the pole. */
export function drawFlag(c: Ctx, code: string, x: number, y: number, w: number, t: number, dpr: number) {
  const cloth = flagCloth(code, w * dpr);
  if (!cloth) return;
  const h = (w * 2) / 3;
  c.save();
  c.fillStyle = '#b8a06a';
  c.fillRect(x - 3, y - 6, 4.5, h * 2.3);
  disc(c, x - 0.7, y - 8, 5, '#e0c066');
  const n = Math.round(w / 3);
  const step = cloth.width / n;
  for (let i = 0; i < n; i++) {
    const p = i / n;
    const phase = p * 7 - t * 3.2;
    const dy = Math.sin(phase) * h * 0.075 * Math.min(1, p * 2.4);
    const left = Math.round(x) + i * 3;
    c.drawImage(cloth, i * step, 0, step, cloth.height, left, y + dy, 3, h);
    const shade = Math.cos(phase) * 0.17 * Math.min(1, p * 3);
    c.fillStyle = shade > 0 ? `rgba(255,255,255,${shade})` : `rgba(0,0,0,${-shade})`;
    c.fillRect(left, y + dy, 3, h);
  }
  c.restore();
}
