import { clamp, ease, TAU } from './draw.js';

/** How the centrepiece moves: offsets are shares of its size, turns are radians. */
export interface Pose {
  x: number;
  y: number;
  turn: number;
  sx: number;
  sy: number;
  a: number;
  /** Extra light behind it, 0..1. */
  glow: number;
  /** Point it turns and stretches about: -0.5 is the top, 0.5 the foot. */
  pivot: number;
  /** How many sparks, drops or puffs leave it, and what they are. */
  emit?: 'spark' | 'drop' | 'steam' | 'ring' | 'note';
}
type Move = (t: number) => Partial<Pose>;

const sin = (t: number, every: number, off = 0) => Math.sin((t / every + off) * TAU);
/** 0 to 1 and back in the first `share` of each round, then rest. */
const beat = (t: number, every: number, share = 0.35) => {
  const p = (t / every) % 1;
  return p < share ? Math.sin((p / share) * Math.PI) : 0;
};
const sway =
  (deg: number, every: number, pivot = 0.5, extra?: (t: number) => Partial<Pose>): Move =>
  (t) => ({
    turn: (sin(t, every) * deg * Math.PI) / 180,
    pivot,
    ...extra?.(t),
  });
const pulse =
  (by: number, every: number, extra?: (t: number) => Partial<Pose>): Move =>
  (t) => {
    const b = beat(t, every, 0.22) + beat(t - every * 0.28, every, 0.22) * 0.6;
    return { sx: 1 + b * by, sy: 1 + b * by, glow: 0.3 + b * 0.4, ...extra?.(t) };
  };
const hover =
  (by: number, every: number, deg = 2, extra?: (t: number) => Partial<Pose>): Move =>
  (t) => ({
    y: sin(t, every) * by,
    turn: (sin(t, every * 1.3, 0.2) * deg * Math.PI) / 180,
    ...extra?.(t),
  });
const jump =
  (by: number, every: number, deg = 0): Move =>
  (t) => {
    const p = (t / every) % 1;
    const up = p < 0.55 ? Math.sin((p / 0.55) * Math.PI) : 0;
    const land = p >= 0.55 && p < 0.75 ? Math.sin(((p - 0.55) / 0.2) * Math.PI) : 0;
    return {
      y: -up * by,
      sx: 1 + land * 0.08,
      sy: 1 - land * 0.1,
      turn: (up * deg * Math.PI) / 180,
      pivot: 0.5,
    };
  };
const shake =
  (deg: number, every: number, share = 0.4, extra?: (t: number) => Partial<Pose>): Move =>
  (t) => {
    const p = (t / every) % 1;
    const on = p < share ? Math.sin((p / share) * Math.PI) : 0;
    return { turn: (on * Math.sin(p * every * 34) * deg * Math.PI) / 180, ...extra?.(t) };
  };
const shine =
  (every: number, extra?: (t: number) => Partial<Pose>): Move =>
  (t) => ({
    y: sin(t, every * 1.7) * 0.025,
    glow: 0.55 + sin(t, every) * 0.3,
    ...extra?.(t),
  });
const spin =
  (every: number): Move =>
  (t) => ({ turn: (t / every) * TAU, glow: 0.35 });
const push =
  (every: number, x: number, y: number, extra?: (t: number) => Partial<Pose>): Move =>
  (t) => {
    const b = beat(t, every, 0.5);
    return { x: b * x, y: b * y, ...extra?.(t) };
  };
const grow =
  (every: number): Move =>
  (t) => {
    const p = ease(((t / every) % 1) * 2.2);
    return { sy: 0.72 + p * 0.28 + sin(t, 3) * 0.012, sx: 0.86 + p * 0.14, pivot: 0.5, glow: 0.3 };
  };
const emit =
  (what: NonNullable<Pose['emit']>, base: Move): Move =>
  (t) => ({ ...base(t), emit: what });
const flicker: Move = (t) => ({
  sy: 1 + Math.sin(t * 9) * 0.012 + Math.sin(t * 14.3) * 0.01,
  pivot: 0.5,
  glow: 0.6 + Math.sin(t * 7) * 0.12 + Math.sin(t * 11.7) * 0.1,
  emit: 'spark',
});

/** Every movement a centrepiece can have. */
export const MOVES: Record<string, Move> = {
  beat: pulse(0.09, 1.1),
  bend: (t) => ({ turn: sin(t, 4.5) * 0.12, sy: 1 + sin(t, 4.5) * 0.05, pivot: 0.5 }),
  blink: (t) => ({ sy: 1 - beat(t, 4.2, 0.05) * 0.85, y: sin(t, 5) * 0.015 }),
  bloom: (t) => ({
    sx: 0.94 + sin(t, 6) * 0.06,
    sy: 0.96 + sin(t, 6, 0.1) * 0.05,
    glow: 0.5 + sin(t, 6) * 0.3,
    pivot: 0.5,
  }),
  boil: emit('steam', shake(1.6, 1.5, 0.8)),
  bounce: jump(0.2, 1.5),
  breach: (t) => {
    const p = (t / 6) % 1;
    const up = p < 0.5 ? Math.sin((p / 0.5) * Math.PI) : 0;
    return { y: 0.12 - up * 0.34, turn: (0.5 - p * 2) * up * 0.5, emit: 'drop' };
  },
  breathe: (t) => ({ sx: 1 + sin(t, 7) * 0.045, sy: 1 + sin(t, 7) * 0.045, glow: 0.4 + sin(t, 7) * 0.3 }),
  build: (t) => ({ sy: 0.8 + ease(((t / 5) % 1) * 2) * 0.2, pivot: 0.5 }),
  burst: emit('spark', pulse(0.12, 2.2)),
  buzz: (t) => ({ x: sin(t, 3.4) * 0.16, y: sin(t, 1.7) * 0.1, turn: Math.sin(t * 40) * 0.02 }),
  candles: flicker,
  chalk: hover(0.012, 4, 0.7),
  chug: emit('steam', (t) => ({ x: sin(t, 6) * 0.13, y: Math.abs(Math.sin(t * 7)) * -0.018 })),
  clash: (t) => ({
    turn: sin(t, 1.6) * 0.18,
    sx: 1 + beat(t, 0.8, 0.2) * 0.06,
    sy: 1 + beat(t, 0.8, 0.2) * 0.06,
    emit: 'spark',
  }),
  count: shake(1.2, 1.8, 0.3),
  culture: (t) => ({ turn: sin(t, 9) * 0.3, glow: 0.4 }),
  dance: (t) => ({ turn: sin(t, 1) * 0.12, y: -Math.abs(sin(t, 1)) * 0.07, pivot: 0.5 }),
  draw: (t) => {
    const p = (t / 3) % 1;
    const pull = p < 0.6 ? ease(p / 0.6) : Math.max(0, 1 - (p - 0.6) * 14);
    return { sx: 1 - pull * 0.13, turn: -0.12 + pull * 0.03, glow: pull * 0.5 };
  },
  drip: emit('drop', hover(0.02, 4, 1)),
  drop: push(2.6, 0, 0.05),
  fade: (t) => ({ a: 0.72 + sin(t, 7) * 0.24, glow: 0.2 }),
  fill: hover(0.02, 5, 0.6),
  fizz: flicker,
  flash: (t) => ({ glow: 0.2 + beat(t, 4.5, 0.16) * 0.6, sx: 1 + beat(t, 4.5, 0.1) * 0.03 }),
  flicker,
  flip: (t) => {
    const p = (t / 3.2) % 1;
    const on = p < 0.35 ? p / 0.35 : 0;
    return { turn: ease(on) * TAU * (on ? 1 : 0), y: -Math.sin(on * Math.PI) * 0.26 };
  },
  float: hover(0.055, 4.4, 3),
  flutter: (t) => ({
    sx: 0.72 + Math.abs(Math.sin(t * 3.6)) * 0.28,
    y: sin(t, 3.1) * 0.08,
    x: sin(t, 5.3) * 0.08,
  }),
  fly: (t) => ({ x: sin(t, 6.5) * 0.14, y: sin(t, 2.6) * 0.075, turn: sin(t, 6.5, 0.25) * 0.1 }),
  focus: (t) => ({ sx: 1 + sin(t, 4) * 0.03, sy: 1 + sin(t, 4) * 0.03, glow: 0.4 + sin(t, 4) * 0.3 }),
  glow: shine(3.6),
  grin: emit(
    'spark',
    shake(3, 3.4, 0.35, (t) => ({ glow: 0.6 + Math.sin(t * 8) * 0.15 })),
  ),
  grind: (t) => ({ x: sin(t, 1.5) * 0.02, turn: sin(t, 1.5, 0.25) * 0.05, pivot: 0.5 }),
  grow: grow(8),
  hop: jump(0.16, 1.8, 6),
  launch: emit('steam', (t) => {
    const p = (t / 7) % 1;
    const up = clamp((p - 0.25) / 0.5);
    return {
      y: -up * up * 1.6,
      x: Math.sin(t * 30) * 0.006 * (p < 0.3 ? 1 : 0),
      a: p > 0.72 ? clamp((p - 0.9) * 10) : 1,
      glow: 0.5,
    };
  }),
  letters: emit('note', hover(0.03, 4.5, 1.5)),
  lift: push(3.4, 0, -0.12, (t) => ({ glow: 0.35 + beat(t, 3.4, 0.5) * 0.4 })),
  listen: emit('ring', hover(0.02, 3.6, 3)),
  lock: push(3, 0, 0.02, (t) => ({ sx: 1 + beat(t, 3, 0.12) * 0.07, sy: 1 + beat(t, 3, 0.12) * 0.07 })),
  loop: (t) => ({ sx: Math.cos(t * 0.9), glow: 0.3 }),
  measure: (t) => ({ x: sin(t, 4) * 0.09 }),
  needle: shake(4, 2.6, 0.5),
  nod: sway(5, 2.2),
  open: (t) => ({
    sy: 1 + beat(t, 3.4, 0.3) * 0.07,
    sx: 1 - beat(t, 3.4, 0.3) * 0.03,
    pivot: 0.5,
    glow: 0.4,
    emit: 'spark',
  }),
  orbit: (t) => ({ x: sin(t, 8) * 0.16, y: sin(t, 8, 0.25) * 0.08, turn: sin(t, 8) * 0.18 }),
  paint: sway(6, 3.2, 0),
  play: emit('note', sway(4, 2.1, 0)),
  pour: emit('drop', (t) => ({ turn: -0.1 - (sin(t, 4.4) + 1) * 0.12 })),
  press: push(2.8, -0.05, 0.05),
  prowl: (t) => ({ x: sin(t, 9) * 0.2, y: Math.abs(Math.sin(t * 2.4)) * -0.02 }),
  puff: emit('steam', push(2.8, 0.03, 0)),
  pulse: pulse(0.05, 2.4),
  raise: push(2.4, 0, -0.1),
  refract: shine(4),
  ride: (t) => ({ x: sin(t, 8) * 0.22, y: Math.sin(t * 6) * 0.008 }),
  ring: emit(
    'ring',
    shake(8, 2.6, 0.45, () => ({ pivot: -0.5 })),
  ),
  rise: (t) => ({ y: 0.05 - (sin(t, 8) + 1) * 0.05, glow: 0.65 + sin(t, 4) * 0.2 }),
  rock: sway(7, 3),
  roll: (t) => ({ x: sin(t, 7) * 0.2, y: Math.abs(Math.sin(t * 5)) * -0.01 }),
  row: (t) => ({
    x: sin(t, 7) * 0.16 + sin(t, 1.4) * 0.02,
    y: sin(t, 1.4) * 0.018,
    turn: sin(t, 2.8) * 0.04,
    emit: 'drop',
  }),
  rub: (t) => ({ x: sin(t, 0.9) * 0.03, turn: sin(t, 0.9) * 0.05 }),
  sail: (t) => ({ x: sin(t, 10) * 0.18, y: sin(t, 3) * 0.025, turn: sin(t, 3.6) * 0.07 }),
  scan: shine(2.4),
  shimmy: (t) => ({ turn: sin(t, 1.3) * 0.09, x: sin(t, 2.6) * 0.05, glow: 0.4 }),
  shine: shine(3),
  snap: push(3.2, 0, 0, (t) => ({ sx: 1 + beat(t, 3.2, 0.1) * 0.08, sy: 1 - beat(t, 3.2, 0.1) * 0.05 })),
  spark: emit('spark', shine(2.2)),
  sparkle: emit('spark', shine(2.8)),
  speak: emit('ring', hover(0.015, 2.2, 2)),
  spin: spin(16),
  splash: emit('drop', hover(0.03, 2.8, 2)),
  stack: (t) => ({ sy: 1 - beat(t, 2.8, 0.2) * 0.05, y: 0, pivot: 0.5 }),
  stamp: push(2.4, 0, 0, (t) => ({
    sx: 1.08 - beat(t, 2.4, 0.3) * 0.12,
    sy: 1.08 - beat(t, 2.4, 0.3) * 0.12,
  })),
  steam: emit('steam', hover(0.012, 5, 0.8)),
  strum: emit('note', shake(3, 1.8, 0.5)),
  strut: (t) => ({
    x: sin(t, 6) * 0.13,
    y: -Math.abs(Math.sin(t * 4)) * 0.035,
    turn: Math.sin(t * 4) * 0.05,
    pivot: 0.5,
  }),
  sway: sway(5, 4),
  swim: (t) => ({ x: sin(t, 7) * 0.18, y: sin(t, 3.4) * 0.05, turn: sin(t, 1.6) * 0.06 }),
  swing: sway(9, 3.6, -0.5, () => ({ glow: 0.5 })),
  switch: (t) => ({ glow: 0.25 + ((t / 4) % 1 > 0.25 ? 0.6 : 0.1), y: sin(t, 5) * 0.02 }),
  talk: emit('ring', pulse(0.04, 1.9)),
  tick: (t) => ({
    turn: Math.round(sin(t, 2)) * 0.03,
    sx: 1 + beat(t, 1, 0.12) * 0.03,
    sy: 1 + beat(t, 1, 0.12) * 0.03,
    glow: 0.4,
  }),
  tie: sway(4, 2.6, 0),
  tip: (t) => ({ turn: -beat(t, 3.6, 0.45) * 0.32, y: -beat(t, 3.6, 0.45) * 0.12, pivot: 0.5 }),
  toss: (t) => {
    const p = (t / 3.4) % 1;
    const on = p < 0.6 ? Math.sin((p / 0.6) * Math.PI) : 0;
    return { y: -on * 0.36, turn: p < 0.6 ? (p / 0.6) * TAU : 0 };
  },
  trace: shine(3.2, (t) => ({ sx: 1 + sin(t, 5) * 0.04 })),
  tug: (t) => ({ turn: sin(t, 3) * 0.12, y: sin(t, 2.1) * 0.05, x: sin(t, 4.7) * 0.06, pivot: 0.5 }),
  tune: emit('ring', shake(1, 2, 0.6)),
  turn: sway(14, 7, 0),
  twirl: (t) => ({ sx: Math.cos(t * 1.4) * 0.9 + 0.1, y: -Math.abs(sin(t, 4)) * 0.03 }),
  type: hover(0.02, 4, 0),
  unroll: (t) => ({ sy: 0.7 + ease(((t / 7) % 1) * 3) * 0.3, pivot: -0.5 }),
  wave: sway(9, 2.4),
  wiggle: (t) => ({ turn: sin(t, 1.6) * 0.09, sx: 1 + sin(t, 0.8) * 0.05 }),
  wobble: sway(10, 2),
  write: emit('note', (t) => ({
    x: sin(t, 3.2) * 0.12,
    y: sin(t, 1.1) * 0.02,
    turn: sin(t, 1.6) * 0.06,
    pivot: 0.5,
  })),
};

export function poseAt(move: string | undefined, t: number, calm: boolean): Pose {
  const pose = {
    x: 0,
    y: 0,
    turn: 0,
    sx: 1,
    sy: 1,
    a: 1,
    glow: 0.35,
    pivot: 0,
    ...(MOVES[move ?? ''] ?? MOVES.float!)(calm ? t * 0.5 : t),
  };
  if (calm) delete pose.emit;
  return pose;
}
