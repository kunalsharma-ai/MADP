/**
 * The drawings of Rewards & Benefits (docs/rewards-benefits.md → Look): our own artwork for cards,
 * wheels and prizes, so nothing needs a brand's picture. SVG text, the same on the web, on the phone
 * and in MADP. Every drawing is 100 × 100; `uid` keeps the colours of two drawings on one page apart.
 */

export const BENEFIT_ARTS = [
  'gift',
  'bag',
  'food',
  'film',
  'fly',
  'ear',
  'home',
  'book',
  'ticket',
  'coin',
  'star',
  'luck',
  'again',
] as const;
export type BenefitArt = (typeof BENEFIT_ARTS)[number];
export const BENEFIT_ART_LABELS: Record<BenefitArt, string> = {
  gift: 'Gift',
  bag: 'Shopping',
  food: 'Food',
  film: 'Cinema',
  fly: 'Travel',
  ear: 'Electronics',
  home: 'Home',
  book: 'Books',
  ticket: 'Ticket',
  coin: 'Points',
  star: 'Star',
  luck: 'Better luck next time',
  again: 'Try again',
};
/** Two colours that suit each drawing, for a card without colours of its own. */
export const BENEFIT_ART_COLORS: Record<BenefitArt, [string, string]> = {
  gift: ['#FF4F7B', '#8D1168'],
  bag: ['#FF4F7B', '#8D1168'],
  food: ['#E05A00', '#A8121B'],
  film: ['#6A35FF', '#240A6E'],
  fly: ['#0A80D8', '#0A2F8F'],
  ear: ['#0E8F77', '#075A66'],
  home: ['#B4530A', '#6B1D3C'],
  book: ['#2563EB', '#312E81'],
  ticket: ['#B44CFF', '#5E14A8'],
  coin: ['#C27C00', '#7A3A00'],
  star: ['#DB2777', '#6D28D9'],
  luck: ['#0B7DDA', '#0B3F8F'],
  again: ['#4C6BFF', '#1D2FA8'],
};

const line = (id: string, stops: [number, string][], x2 = 1, y2 = 1) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops
    .map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`)
    .join('')}</linearGradient>`;
const defs = (u: string) =>
  line(`${u}au`, [
    [0, '#fff3b0'],
    [0.35, '#ffc933'],
    [0.7, '#d98200'],
    [1, '#ffe07a'],
  ]) +
  line(`${u}rd`, [
    [0, '#ff7a8f'],
    [1, '#c5103f'],
  ]) +
  line(`${u}bl`, [
    [0, '#8fe0ff'],
    [1, '#1668e0'],
  ]) +
  line(
    `${u}wt`,
    [
      [0, '#ffffff'],
      [1, '#d9d4ea'],
    ],
    0,
  ) +
  line(`${u}dk`, [
    [0, '#5d5a78'],
    [1, '#1d1a33'],
  ]);

const DRAW: Record<BenefitArt, (u: string) => string> = {
  coin: (u) =>
    `<circle cx="50" cy="55" r="42" fill="#a95f00"/><circle cx="50" cy="48" r="42" fill="url(#${u}au)"/><circle cx="50" cy="48" r="32" fill="#f2a900" stroke="#fff0a8" stroke-width="3"/><path d="M50 25l7 15 16 2-12 11 3 16-14-8-14 8 3-16-12-11 16-2z" fill="#fff6cf"/>`,
  star: (u) =>
    `<path d="M50 10l13 27 30 4-22 21 6 30-27-15-27 15 6-30L7 41l30-4z" fill="#a95f00"/><path d="M50 5l13 27 30 4-22 21 6 30-27-15-27 15 6-30L7 36l30-4z" fill="url(#${u}au)"/><path d="M50 5l13 27L50 72 37 32z" fill="#ffffff" fill-opacity=".28"/>`,
  gift: (u) =>
    `<path d="M14 46h72v44a5 5 0 0 1-5 5H19a5 5 0 0 1-5-5z" fill="url(#${u}rd)"/><path d="M14 46h72v9H14z" fill="#000000" fill-opacity=".2"/><rect x="8" y="31" width="84" height="19" rx="5" fill="#ff5c78"/><path d="M42 31h16v64H42z" fill="url(#${u}au)"/><path d="M50 31C36 32 22 26 26 15s21-4 24 16c3-20 20-27 24-16s-10 17-24 16z" fill="none" stroke="url(#${u}au)" stroke-width="7"/><path d="M14 34h26v5H14z" fill="#ffffff" fill-opacity=".4"/>`,
  bag: (u) =>
    `<path d="M46 38h44l6 56H42z" fill="url(#${u}bl)"/><path d="M56 44V32a12 12 0 0 1 24 0v12" fill="none" stroke="#0d4aa8" stroke-width="4"/><path d="M8 30h50l6 64H4z" fill="url(#${u}rd)"/><path d="M8 30h12l-4 64H4z" fill="#ffffff" fill-opacity=".27"/><path d="M20 40V24a14 14 0 0 1 28 0v16" fill="none" stroke="#7d0a2a" stroke-width="5"/><path d="M34 54l4 8 9 1-7 6 2 9-8-4-8 4 2-9-7-6 9-1z" fill="#ffffff"/>`,
  food: (u) =>
    `<ellipse cx="50" cy="90" rx="38" ry="6" fill="#000000" fill-opacity=".2"/><path d="M12 42h76c0 28-14 46-38 46S12 70 12 42z" fill="url(#${u}wt)"/><path d="M16 56h68c-1 4-2 8-4 12H20c-2-4-3-8-4-12z" fill="#e8364f"/><ellipse cx="50" cy="42" rx="38" ry="12" fill="#a63c10"/><ellipse cx="50" cy="40" rx="33" ry="9" fill="#ffb53c"/><circle cx="36" cy="37" r="9" fill="#ffffff"/><circle cx="36" cy="37" r="5" fill="#ff8a00"/><path d="M52 33q12-13 22 2-10 9-22-2z" fill="#38a852"/><path d="M62 30L88 4M68 33L95 10" stroke="#7a3d12" stroke-width="4" stroke-linecap="round"/>`,
  film: (u) =>
    `<path d="M24 40h52l-8 54H32z" fill="url(#${u}wt)"/><path d="M24 40h11l3 54h-6zM45 40h10l-1 54h-8zM65 40h11l-8 54h-6z" fill="#e41d48"/><g fill="#ffe9a6" stroke="#eab54a" stroke-width="1.5"><circle cx="30" cy="33" r="11"/><circle cx="70" cy="33" r="11"/><circle cx="41" cy="22" r="12"/><circle cx="59" cy="21" r="12"/><circle cx="50" cy="34" r="13"/></g>`,
  fly: (u) =>
    `<g fill="#ffffff" fill-opacity=".85"><circle cx="20" cy="82" r="11"/><circle cx="36" cy="78" r="15"/><circle cx="53" cy="84" r="10"/></g><path d="M92 8c-7-5-15 0-22 7L54 31 14 21l-7 8 34 17-15 17-13-2-5 6 16 8 8 16 6-5-2-13 17-15 17 34 8-7-10-40 16-16c7-7 10-16 4-21z" fill="url(#${u}wt)"/><path d="M54 31L14 21l-7 8 34 17zM70 47l10 40-8 7-17-34z" fill="#2f7ff0"/>`,
  ear: (u) =>
    `<path d="M16 60V48a34 34 0 0 1 68 0v12" fill="none" stroke="url(#${u}dk)" stroke-width="10"/><path d="M20 44a31 31 0 0 1 25-26" stroke="#ffffff" stroke-opacity=".6" stroke-width="3" fill="none"/><rect x="7" y="50" width="24" height="40" rx="12" fill="url(#${u}rd)"/><rect x="69" y="50" width="24" height="40" rx="12" fill="url(#${u}rd)"/><rect x="26" y="52" width="10" height="36" rx="5" fill="#201c36"/><rect x="64" y="52" width="10" height="36" rx="5" fill="#201c36"/>`,
  home: (u) =>
    `<ellipse cx="50" cy="92" rx="40" ry="5" fill="#000000" fill-opacity=".2"/><path d="M60 8l22 26H38z" fill="url(#${u}au)"/><path d="M58 34h4v22h-4z" fill="#7a3d12"/><rect x="10" y="50" width="80" height="30" rx="12" fill="url(#${u}bl)"/><rect x="4" y="58" width="20" height="28" rx="9" fill="#0d4aa8"/><rect x="76" y="58" width="20" height="28" rx="9" fill="#0d4aa8"/><rect x="22" y="64" width="28" height="16" rx="6" fill="#bfeaff"/><rect x="50" y="64" width="28" height="16" rx="6" fill="#8fd4ff"/><path d="M14 86h6v7h-6zM80 86h6v7h-6z" fill="#7a3d12"/>`,
  book: (u) =>
    `<path d="M8 72h70l12 10H20z" fill="#0d4aa8"/><path d="M8 60h70l12 10v12L78 72H8z" fill="url(#${u}wt)"/><path d="M8 58h70l12 10H20z" fill="url(#${u}bl)"/><path d="M14 20l58-8 10 44-60 6z" fill="url(#${u}rd)"/><path d="M14 20l8-1 9 43-9 0z" fill="#7d0a2a"/><path d="M42 28l5 9 10 1-7 7 3 9-10-4-8 6 1-10-9-5 10-3z" fill="url(#${u}au)"/>`,
  ticket: (u) =>
    `<g transform="rotate(-14 50 50)"><path d="M8 33h88v14a9 9 0 0 0 0 18v14H8V65a9 9 0 0 0 0-18z" fill="#000000" fill-opacity=".25"/><path d="M6 28h88v14a9 9 0 0 0 0 18v14H6V60a9 9 0 0 0 0-18z" fill="url(#${u}au)"/><path d="M66 32v38" stroke="#a45c00" stroke-width="3" stroke-dasharray="5 4"/><circle cx="26" cy="43" r="6" fill="none" stroke="#7a2f00" stroke-width="5"/><circle cx="46" cy="60" r="6" fill="none" stroke="#7a2f00" stroke-width="5"/><path d="M47 37L25 66" stroke="#7a2f00" stroke-width="5" stroke-linecap="round"/></g>`,
  luck: () =>
    `<g fill="#3cc66b" stroke="#128442" stroke-width="2"><path d="M50 50C30 48 18 34 28 24s22 2 22 26z"/><path d="M50 50c2-20 16-32 26-22s-2 22-26 22z"/><path d="M50 50c20 2 32 16 22 26s-22-2-22-26z"/><path d="M50 50c-2 20-16 32-26 22s2-22 26-22z"/></g><path d="M50 50q3 26 20 42" stroke="#128442" stroke-width="5" fill="none" stroke-linecap="round"/>`,
  again: () =>
    `<path d="M82 50a32 32 0 1 1-10-23" fill="none" stroke="#ffffff" stroke-width="12" stroke-linecap="round"/><path d="M84 8v27H57z" fill="#ffffff"/>`,
};

/** One drawing as a whole SVG. */
export const benefitArtSvg = (art: BenefitArt, uid: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>${defs(uid)}</defs>${DRAW[art](uid)}</svg>`;

// ─── the wheel ───────────────────────────────────────────────────────────────

export interface WheelPart {
  label: string;
  color: string;
  art: BenefitArt;
  /** Address of a picture that was put up: shown in place of the drawing. */
  picture?: string | null;
}
/** What a part shows when MADP chose no drawing. */
export const partArt = (p: { art: BenefitArt | null; points: number; prize: boolean }): BenefitArt =>
  p.art ?? (p.points ? 'coin' : p.prize ? 'gift' : 'luck');

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const at = (deg: number, r: number): [string, string] => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [(200 + r * Math.cos(a)).toFixed(2), (200 + r * Math.sin(a)).toFixed(2)];
};
const dark = (hex: string, by: number) =>
  `#${[1, 3, 5]
    .map((i) =>
      Math.round(parseInt(hex.slice(i, i + 2), 16) * by)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
/** A label in at most two lines that fit into a part. */
export function wheelLines(label: string, most: number): string[] {
  const cut = (v: string) => (v.length > most ? `${v.slice(0, most - 1).trimEnd()}…` : v);
  if (label.length <= most) return [label];
  const words = label.split(' ');
  let first = words.shift()!;
  while (words.length && `${first} ${words[0]}`.length <= most) first += ` ${words.shift()!}`;
  return words.length ? [cut(first), cut(words.join(' '))] : [cut(first)];
}

/** Degrees the disc has to stand at, so that the middle of a part is under the pointer. */
export const wheelStop = (index: number, of: number): number => (360 - ((index + 0.5) * 360) / of) % 360;

/**
 * Where the disc stands after a share `x` (0 to 1) of a spin: it picks up speed, then slows down
 * for long. Pure, and never turns back.
 */
export function wheelTurn(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  const up = 0.12;
  const k = 3.2;
  // Both halves meet with the same place and the same speed.
  const share = (k * up) / (2 * (1 - up) + k * up);
  return t < up ? share * (t / up) ** 2 : 1 - (1 - share) * ((1 - t) / (1 - up)) ** k;
}

/**
 * The wheel in three layers of 400 × 452: the stand and the rim, the disc that turns around
 * (200, 200), and what lies on top (gloss, hub, pointer). Parts have the same size; their real
 * chances are written beside the wheel, never hidden.
 */
export function wheelSvg(
  parts: readonly WheelPart[],
  uid: string,
): { back: string; disc: string; front: string } {
  const n = Math.max(1, parts.length);
  const step = 360 / n;
  const size = n <= 6 ? 21 : n <= 8 ? 17 : n <= 10 ? 14 : n <= 12 ? 12 : 10;
  const art = n <= 8 ? 46 : n <= 12 ? 36 : 28;
  const most = n <= 6 ? 13 : n <= 8 ? 12 : n <= 12 ? 9 : 8;
  const wrap = (body: string, more = '') =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 452"><defs>${defs(uid)}${more}</defs>${body}</svg>`;
  const back = wrap(
    `<ellipse cx="200" cy="438" rx="150" ry="13" fill="#000000" fill-opacity=".35"/>` +
      `<path d="M150 372h100l32 58H118z" fill="url(#${uid}au)"/><path d="M118 430h164v10a6 6 0 0 1-6 6H124a6 6 0 0 1-6-6z" fill="#9c5600"/><path d="M165 380h70l12 40H153z" fill="#c5103f"/>` +
      `<circle cx="200" cy="208" r="192" fill="#6d3500"/><circle cx="200" cy="203" r="192" fill="#a45b00"/><circle cx="200" cy="200" r="192" fill="url(#${uid}au)"/>` +
      `<circle cx="200" cy="200" r="181" fill="#7a0f3c"/><circle cx="200" cy="200" r="181" fill="none" stroke="#ffffff" stroke-opacity=".3" stroke-width="2"/><circle cx="200" cy="200" r="164" fill="url(#${uid}au)"/>`,
  );
  const shade = parts
    .map(
      (p, i) =>
        `<radialGradient id="${uid}p${i}" gradientUnits="userSpaceOnUse" cx="200" cy="200" r="160"><stop offset=".12" stop-color="${dark(p.color, 0.55)}"/><stop offset=".7" stop-color="${p.color}"/><stop offset="1" stop-color="${dark(p.color, 0.7)}"/></radialGradient>`,
    )
    .join('');
  const face = parts.map((p, i) => {
    const mid = (i + 0.5) * step;
    const [x1, y1] = at(i * step, 158);
    const [x2, y2] = at((i + 1) * step, 158);
    const slice =
      n === 1
        ? `<circle cx="200" cy="200" r="158" fill="url(#${uid}p0)"/>`
        : `<path d="M200 200L${x1} ${y1}A158 158 0 ${step > 180 ? 1 : 0} 1 ${x2} ${y2}Z" fill="url(#${uid}p${i})" stroke="#ffe08a" stroke-width="2.5"/>`;
    const words = wheelLines(p.label, most);
    const text = words
      .map((w, k) => {
        const y = 62 + k * (size + 2);
        const common = `x="200" y="${y}" text-anchor="middle" font-family="Outfit, Inter, Arial, sans-serif" font-weight="${k ? 700 : 900}" font-size="${k ? Math.round(size * 0.82) : size}"`;
        // A dark edge under white words: readable on every colour MADP chooses.
        return `<text ${common} fill="none" stroke="#000000" stroke-opacity=".55" stroke-width="4" stroke-linejoin="round">${esc(w)}</text><text ${common} fill="#ffffff">${esc(w)}</text>`;
      })
      .join('');
    const top = 62 + (words.length - 1) * (size + 2) + 8;
    const picture = p.picture
      ? `<image href="${esc(p.picture)}" x="${200 - art / 2}" y="${top}" width="${art}" height="${art}" preserveAspectRatio="xMidYMid meet"/>`
      : `<g transform="translate(${200 - art / 2} ${top}) scale(${art / 100})">${DRAW[p.art](uid)}</g>`;
    return [slice, `<g transform="rotate(${mid.toFixed(3)} 200 200)">${text}${picture}</g>`];
  });
  const disc = wrap(face.map((f) => f[0]).join('') + face.map((f) => f[1]).join(''), shade);
  const front = wrap(
    `<path d="M42 200a158 158 0 0 1 316 0c-60-44-230-60-316 0z" fill="url(#${uid}gl)"/>` +
      `<circle cx="200" cy="206" r="37" fill="#000000" fill-opacity=".3"/><circle cx="200" cy="200" r="37" fill="url(#${uid}hub)" stroke="#fff3b0" stroke-width="2"/><circle cx="200" cy="200" r="26" fill="#c5103f"/><path d="M200 181l6 12 13 2-9 9 2 13-12-6-12 6 2-13-9-9 13-2z" fill="#fff3b0"/>` +
      `<path d="M203 72l-24-46a26 26 0 1 1 48 0z" fill="#000000" fill-opacity=".25"/><path d="M200 66l-24-46a26 26 0 1 1 48 0z" fill="url(#${uid}rd)" stroke="#fff3b0" stroke-width="3"/><circle cx="200" cy="12" r="9" fill="#ffffff"/>`,
    `<linearGradient id="${uid}gl" x1="0" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".45"/><stop offset=".5" stop-color="#ffffff" stop-opacity="0"/></linearGradient><radialGradient id="${uid}hub" cx=".35" cy=".28" r=".8"><stop offset="0" stop-color="#fffbe0"/><stop offset=".45" stop-color="#ffc52e"/><stop offset="1" stop-color="#a85800"/></radialGradient>`,
  );
  return { back, disc, front };
}
/** Where the bulbs of the rim sit, in the same 400 × 452. */
export const WHEEL_BULBS: readonly { x: number; y: number }[] = Array.from({ length: 24 }, (_, i) => {
  const [x, y] = at(i * 15, 172.5);
  return { x: Number(x), y: Number(y) };
});
