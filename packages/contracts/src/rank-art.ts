// A copy of SampConnect's packages/contracts/src/rank-art.ts: change both.
/**
 * Emblems (docs/player-ranks.md → Emblems), drawn once for web and phone: a shield with wings and
 * a crown for Games, a lit mind crystal for Brain Arena, a growing flame for streak titles. Each
 * returns an SVG document; `uid` keeps the gradients of two emblems on one screen apart.
 */
type Pair = readonly [string, string];
const GAME: readonly Pair[] = [
  ['#a9b3b8', '#5d6a71'],
  ['#c98a56', '#7a451f'],
  ['#d9a06b', '#94501f'],
  ['#c7d3d8', '#6c8088'],
  ['#7fd0c4', '#1b7a70'],
  ['#ffd45e', '#b97908'],
  ['#ff9d5c', '#b8400f'],
  ['#ff7a7a', '#a5182d'],
  ['#c49bff', '#5b2bb0'],
  ['#ffe27a', '#d02f2f'],
];
const BRAIN = [
  '#8fb8d9',
  '#6fc3df',
  '#49b6c9',
  '#3aa0e0',
  '#4b7cf0',
  '#6a63ee',
  '#8a55e6',
  '#b14fd6',
  '#e04fa8',
  '#ffc93d',
];
const FLAME: readonly Pair[] = [
  ['#ffd36b', '#ff9a2e'],
  ['#ffcf5a', '#ff7a1f'],
  ['#ffc648', '#f55b17'],
  ['#ffbd3f', '#e8400f'],
  ['#ff9d5c', '#cf1f2a'],
  ['#ff8fc0', '#a81a7d'],
  ['#9fe8ff', '#2a55d8'],
];
export const STREAK_ART_COUNT = FLAME.length;
const at = (n: number, count: number) => Math.min(count, Math.max(1, Math.round(n))) - 1;
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 140">${body}</svg>`;
const star = (x: number, y: number, r: number, fill: string) =>
  `<path transform="translate(${x} ${y}) scale(${r})" fill="${fill}" d="M0-1 .28-.38.95-.31.45.15.59.81 0 .46-.59.81-.45.15-.95-.31-.28-.38Z"/>`;

/** The two colours an emblem glows in (backgrounds, bars, light on a new rank). */
export function rankColors(system: 'games' | 'brain' | 'streak', art: number): Pair {
  if (system === 'games') return GAME[at(art, GAME.length)]!;
  if (system === 'streak') return FLAME[at(art, FLAME.length)]!;
  return [BRAIN[at(art, BRAIN.length)]!, '#1d2f73'];
}

export function gamesEmblem(art: number, uid: string): string {
  const l = at(art, GAME.length);
  const [a, b] = GAME[l]!;
  const wings: string[] = [];
  for (let k = 0; k < Math.min(5, Math.ceil(l / 2)); k++)
    for (const s of [1, -1])
      wings.push(
        `<path transform="translate(70 ${62 + k * 11}) scale(${s} 1)" d="M20 0C38-4 ${56 - k * 5} ${-(20 - k * 3)} ${64 - k * 7} ${-(30 - k * 4)}C${66 - k * 7}-8 ${50 - k * 4} 14 20 14Z" fill="${k % 2 ? a : b}"/>`,
      );
  const crown =
    l > 4
      ? `<path d="M50 24 47 4 60 13 70 0 80 13 93 4 90 24Z" fill="${l > 7 ? '#ffe27a' : a}" stroke="${b}" stroke-width="3" stroke-linejoin="round"/>`
      : '';
  const chevron = (y: number) =>
    `<path d="M54 ${y} 70 ${y + 16} 86 ${y}" stroke="#fff" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  const mark =
    l < 2
      ? chevron(62) + (l ? chevron(80) : '')
      : l < 5
        ? `<g stroke="#fff" stroke-width="7" stroke-linecap="round"><path d="M54 52 86 90M86 52 54 90M50 82 60 92M90 82 80 92"/></g>${l > 3 ? star(70, 44, 9, '#fff') : ''}`
        : star(70, 70, l > 8 ? 27 : 23, '#fff') +
          (l > 8 ? star(70, 70, 14, b) : l > 6 ? star(52, 96, 7, '#fff') + star(88, 96, 7, '#fff') : '');
  return svg(
    `<defs><linearGradient id="${uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>${wings.reverse().join('')}<path d="M70 22 106 34V72C106 98 88 112 70 122 52 112 34 98 34 72V34Z" fill="${b}"/><path d="M70 29 100 39V72C100 93 85 105 70 114 55 105 40 93 40 72V39Z" fill="url(#${uid})"/><path d="M70 29V114C55 105 40 93 40 72V39Z" fill="#fff" opacity="0.2"/>${crown}${mark}`,
  );
}

export function brainEmblem(art: number, uid: string): string {
  const l = at(art, BRAIN.length);
  const c = BRAIN[l]!;
  const n = 3 + Math.min(l, 7);
  const pt = (k: number, r: number, turn = 0) => {
    const t = -Math.PI / 2 + (2 * Math.PI * k) / n + turn;
    return [(70 + r * Math.cos(t)).toFixed(1), (70 + r * Math.sin(t)).toFixed(1)] as const;
  };
  const outer = Array.from({ length: n }, (_, k) => pt(k, 46));
  const inner = Array.from({ length: n }, (_, k) => pt(k, 24, Math.PI / n));
  const orbits =
    l > 2
      ? `<g fill="none" stroke="${c}" stroke-width="2.5" opacity="0.8">${Array.from(
          { length: Math.min(3, Math.ceil((l - 2) / 2)) },
          (_, k) => `<ellipse cx="70" cy="70" rx="60" ry="22" transform="rotate(${k * 60 + 30} 70 70)"/>`,
        ).join('')}</g>`
      : '';
  const links = outer
    .map((p, k) =>
      [inner[k]!, inner[(k + n - 1) % n]!]
        .map((q) => `<path d="M${p[0]} ${p[1]}L${q[0]} ${q[1]}"/>`)
        .join(''),
    )
    .join('');
  const halo =
    l > 8
      ? '<circle cx="70" cy="70" r="65" fill="none" stroke="#ffc93d" stroke-width="5" stroke-dasharray="3 9" stroke-linecap="round"/>'
      : '';
  return svg(
    `<defs><radialGradient id="${uid}" cx="0.4" cy="0.35" r="0.6"><stop offset="0" stop-color="#fff"/><stop offset="0.45" stop-color="${c}"/><stop offset="1" stop-color="#14224f"/></radialGradient></defs><circle cx="70" cy="70" r="62" fill="#14224f"/>${orbits}<polygon points="${outer.map((p) => p.join(',')).join(' ')}" fill="${c}" fill-opacity="0.3" stroke="${c}" stroke-width="3" stroke-linejoin="round"/><g stroke="#fff" stroke-width="2" opacity="0.85">${links}</g><circle cx="70" cy="70" r="${(17 + l * 0.9).toFixed(1)}" fill="url(#${uid})"/>${outer.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="6" fill="#fff"/>`).join('')}${l > 7 ? star(70, 71, 14, '#fff') : ''}${halo}`,
  );
}

/** A streak title's flame (1-7). */
export function streakEmblem(art: number): string {
  const l = at(art, FLAME.length);
  const [a, b] = FLAME[l]!;
  const scale = (0.62 + l * 0.063).toFixed(3);
  const sparks = Array.from({ length: l }, (_, k) => {
    const t = Math.PI * (1.12 + 0.76 * (l < 2 ? 0.5 : k / (l - 1)));
    return `<circle cx="${(70 + 61 * Math.cos(t)).toFixed(1)}" cy="${(84 + 66 * Math.sin(t)).toFixed(1)}" r="${3 + (k % 2)}" fill="${b}"/>`;
  }).join('');
  const sides =
    l > 2
      ? `<path d="M-46-20C-62-52-40-62-42-88-20-74-14-50-20-24ZM46-20C62-52 40-62 42-88 20-74 14-50 20-24Z" fill="${b}" opacity="0.75"/>`
      : '';
  return svg(
    `${sparks}<ellipse cx="70" cy="128" rx="${24 + l * 4}" ry="6" fill="#000" opacity="0.18"/><g transform="translate(70 126) scale(${scale})">${sides}<path d="M0 0C-34 0-46-22-40-46-36-64-20-70-18-92-16-108-8-114 2-122 0-102 16-94 26-78 32-84 32-92 30-98 46-80 48-56 42-34 36-12 22 0 0 0Z" fill="${b}"/><path d="M0-2C-22-2-30-18-26-34-22-50-8-54-6-76 10-62 28-50 26-28 24-12 14-2 0-2Z" fill="${a}"/><path d="M0-4C-12-4-16-14-13-23-10-32-2-34 0-46 8-36 15-30 14-19 12-9 8-4 0-4Z" fill="#fff"/></g>`,
  );
}
export const rankEmblem = (system: 'games' | 'brain' | 'streak', art: number, uid: string) =>
  system === 'games' ? gamesEmblem(art, uid) : system === 'brain' ? brainEmblem(art, uid) : streakEmblem(art);
