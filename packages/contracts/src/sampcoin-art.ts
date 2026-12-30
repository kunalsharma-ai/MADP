/** How the SampCoin looks: a copy of SampConnect's packages/contracts/src/sampcoin-art.ts, like benefit-art.ts. */

/** Gold is the coin; silver marks coins that are on their way, rose coins that were used. */
export const COIN_FINISHES = {
  gold: ['#fff1b8', '#f8bb33', '#c67c0c', '#8a4b06'],
  silver: ['#ffffff', '#c9d8de', '#8097a0', '#546970'],
  rose: ['#ffe3d6', '#ee9c80', '#c25f45', '#7c3223'],
} as const;
export type CoinFinish = keyof typeof COIN_FINISHES;

/** SampConnect's own mark, two people joined: what stands in the middle of the coin. */
const MARK =
  '<path d="M45 57V59A29 29 0 0 0 103 59V57M17 57V59A29 29 0 0 0 75 59V57" stroke="INK"/><g fill="INK" stroke="none"><circle cx="79" cy="31" r="13"/><circle cx="41" cy="31" r="13"/></g>';

/** The coin in a box of 120 × 120, for the web and the phone. `uid` keeps the colours of two coins apart. */
export function coinParts(uid: string, finish: CoinFinish = 'gold'): string {
  const [a, b, c, d] = COIN_FINISHES[finish];
  const metal = (id: string, up: boolean) =>
    `<linearGradient id="${id}" x1="${up ? '.85' : '.15'}" y1="${up ? 1 : 0}" x2="${up ? '.15' : '.85'}" y2="${up ? 0 : 1}"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`;
  const mark = (ink: string, down: number) =>
    `<g transform="translate(0 ${down})">${MARK.replaceAll('INK', ink)}</g>`;
  return (
    `<defs>${metal(`${uid}o`, false)}${metal(`${uid}i`, true)}</defs>` +
    `<circle cx="60" cy="63" r="54" fill="${d}"/><circle cx="60" cy="59" r="54" fill="url(#${uid}o)"/><circle cx="60" cy="59" r="44" fill="url(#${uid}i)"/>` +
    `<g transform="translate(20.5 17.5) scale(.66)" fill="none" stroke-linecap="round" stroke-width="13">${mark(d, 4)}${mark('#fff6d6', 0)}</g>` +
    `<path d="M22 46A40 40 0 0 1 60 16" stroke="#ffffff" stroke-opacity=".75" stroke-width="4" stroke-linecap="round" fill="none"/>`
  );
}
export const coinSvg = (uid: string, finish: CoinFinish = 'gold') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">${coinParts(uid, finish)}</svg>`;
