/**
 * Sun and Moon longitudes, good to about a hundredth of a degree (Meeus, "Astronomical Algorithms", chapters 25 and
 * 47, main terms). That places a tithi boundary within a couple of minutes, which is enough to say on which day an
 * Indian lunar festival falls in any year, so no list of dates has to be kept up by hand.
 */
const RAD = Math.PI / 180;
const norm = (x: number) => ((x % 360) + 360) % 360;
const sin = (d: number) => Math.sin(d * RAD);

/** Julian centuries of dynamical time since J2000 for a UTC instant (delta T taken as 70 seconds). */
const centuries = (ms: number) => ((ms + 70_000) / 86_400_000 + 2440587.5 - 2451545) / 36525;

export function sunLongitude(ms: number): number {
  const T = centuries(ms);
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
  const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
  const C =
    (1.914602 - 0.004817 * T) * sin(M) + (0.019993 - 0.000101 * T) * sin(2 * M) + 0.000289 * sin(3 * M);
  return norm(L0 + C - 0.00569 - 0.00478 * sin(125.04 - 1934.136 * T));
}

/** [coefficient in 1e-6 degree, D, M, M', F] */
const MOON: [number, number, number, number, number][] = [
  [6288774, 0, 0, 1, 0],
  [1274027, 2, 0, -1, 0],
  [658314, 2, 0, 0, 0],
  [213618, 0, 0, 2, 0],
  [-185116, 0, 1, 0, 0],
  [-114332, 0, 0, 0, 2],
  [58793, 2, 0, -2, 0],
  [57066, 2, -1, -1, 0],
  [53322, 2, 0, 1, 0],
  [45758, 2, -1, 0, 0],
  [-40923, 0, 1, -1, 0],
  [-34720, 1, 0, 0, 0],
  [-30383, 0, 1, 1, 0],
  [15327, 2, 0, 0, -2],
  [-12528, 0, 0, 1, 2],
  [10980, 0, 0, 1, -2],
  [10675, 4, 0, -1, 0],
  [10034, 0, 0, 3, 0],
  [8548, 4, 0, -2, 0],
  [-7888, 2, 1, -1, 0],
  [-6766, 2, 1, 0, 0],
  [-5163, 1, 0, -1, 0],
  [4987, 1, 1, 0, 0],
  [4036, 2, -1, 1, 0],
  [3994, 2, 0, 2, 0],
  [3861, 4, 0, 0, 0],
  [3665, 2, 0, -3, 0],
];
export function moonLongitude(ms: number): number {
  const T = centuries(ms);
  const L = 218.3164477 + 481267.88123421 * T - 0.0015786 * T * T;
  const D = 297.8501921 + 445267.1114034 * T - 0.0018819 * T * T;
  const M = 357.5291092 + 35999.0502909 * T;
  const Mp = 134.9633964 + 477198.8675055 * T + 0.0087414 * T * T;
  const F = 93.272095 + 483202.0175233 * T - 0.0036539 * T * T;
  const E = 1 - 0.002516 * T;
  let s = 0;
  for (const [k, d, m, mp, f] of MOON)
    s += k * (m ? E ** Math.abs(m) : 1) * sin(d * D + m * M + mp * Mp + f * F);
  return norm(L + s / 1e6 - 0.00478 * sin(125.04 - 1934.136 * T));
}

/** Lahiri ayanamsa: what separates the sidereal signs of the Indian calendars from the tropical ones. */
const ayanamsa = (ms: number) => 23.85675 + 1.39697 * centuries(ms);
export const siderealSun = (ms: number) => norm(sunLongitude(ms) - ayanamsa(ms));
export const siderealMoon = (ms: number) => norm(moonLongitude(ms) - ayanamsa(ms));
/** 0 to 29: 0 is Shukla Pratipada, 14 the full moon, 29 the new moon. */
export const elongationAt = (ms: number) => norm(moonLongitude(ms) - sunLongitude(ms));
export const tithiAt = (ms: number) => Math.floor(elongationAt(ms) / 12);

const DAY = 86_400_000;
/** The new moon at or before an instant. */
export function newMoonBefore(ms: number): number {
  let t = ms - (norm(moonLongitude(ms) - sunLongitude(ms)) / 12.190749) * DAY;
  for (let i = 0; i < 6; i++) {
    let e = norm(moonLongitude(t) - sunLongitude(t));
    if (e > 180) e -= 360;
    t -= (e / 12.190749) * DAY;
  }
  return t;
}

/** Sunrise and sunset in New Delhi, the reference place of the Indian national calendar, in ms UTC. */
export function delhiSun(y: number, m: number, d: number): { rise: number; set: number; noon: number } {
  const lat = 28.61;
  const lon = 77.21;
  const noonGuess = Date.UTC(y, m - 1, d, 12) - (lon / 15) * 3_600_000;
  const n = noonGuess / DAY + 2440587.5 - 2451545;
  const g = norm(357.528 + 0.9856003 * n);
  const q = norm(280.46 + 0.9856474 * n);
  const l = q + 1.915 * sin(g) + 0.02 * sin(2 * g);
  const dec = Math.asin(sin(23.439) * sin(l));
  const ra = Math.atan2(Math.cos(23.439 * RAD) * sin(l), Math.cos(l * RAD)) / RAD;
  let eq = norm(q - ra);
  if (eq > 180) eq -= 360;
  const noon = noonGuess - eq * 4 * 60_000;
  const h =
    Math.acos(
      (sin(-0.833) - Math.sin(lat * RAD) * Math.sin(dec)) / (Math.cos(lat * RAD) * Math.cos(dec)),
    ) / RAD;
  return { rise: noon - (h / 15) * 3_600_000, set: noon + (h / 15) * 3_600_000, noon };
}
