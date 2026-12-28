import type { Audience, Theme, Tone } from '../types.js';
import { blend, clamp, dot, glow, liftAll, put, rgba, rnd, spriteCache, TAU, type Stage } from './draw.js';
import { drawFlag } from './flags.js';
import { drawLand } from './land.js';
import { LAYERS } from './layers.js';
import { poseAt } from './moves.js';
import { OPENERS } from './openers.js';
import { drawTrim } from './trims.js';

/** How lively each audience's dashboard is. */
export const DENSITY: Record<Audience, number> = {
  consumer: 1,
  teen: 1.15,
  professional: 0.6,
  hcp: 0.5,
  patient: 0.6,
  caregiver: 0.6,
  admin: 0.55,
};
/** Audiences whose centrepiece and scenes move at half pace. */
const CALM = new Set<Audience>(['patient', 'caregiver', 'hcp']);

export interface SceneOptions {
  theme: Theme;
  tone: Tone;
  audience: Audience;
  /** `banner` is the event card, `page` sits behind the whole dashboard. */
  place: 'banner' | 'page';
  /** The dashboard itself is in dark mode. */
  dark: boolean;
  /** Draw one still picture and nothing else. */
  still: boolean;
  day?: number;
}
interface Puff {
  x: number;
  y: number;
  at: number;
  seed: number;
}

const SKY = new Set(
  'aurora sunrise moon stars beams clouds rainbow mandala geometry tiles grid blueprint mesh stripes breath gears hexes irisring bars fingerprint bokeh prism powder splat brush'.split(
    ' ',
  ),
);
const FRONT = new Set(
  'fall drift rise swirl snow rain confetti embers flames hop grass float splash bubbles orbit swim trail birds shooting candlecount fireworks'.split(
    ' ',
  ),
);

/** Paints one whole frame. Kept apart from the loop so a still picture and a test can use it too. */
export function paintScene(s: Stage, o: SceneOptions, puffs: Puff[] = []) {
  const { theme, tone } = o;
  const calm = tone === 'solemn' || CALM.has(o.audience);
  const { c, w, h, pal } = s;
  if (s.front) {
    const sky = c.createLinearGradient(0, 0, w * 0.35, h);
    sky.addColorStop(0, blend(pal[1], '#0b1020', 0.18));
    sky.addColorStop(0.55, blend(pal[1], pal[0], 0.55));
    sky.addColorStop(1, blend(pal[0], pal[2], 0.16));
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);
    glow(c, w * 0.77, h * 0.45, h * 1.05, pal[2], 0.34);
  } else {
    // Behind the page only a breath of colour: the dashboard's own ground stays in charge.
    glow(c, w * 0.02, 0, Math.max(w, h) * 0.5, pal[0], s.dark ? 0.2 : 0.13);
    glow(c, w * 0.98, h * 0.12, Math.max(w, h) * 0.45, pal[2], s.dark ? 0.17 : 0.17);
    glow(c, w * 0.6, h, Math.max(w, h) * 0.5, pal[1], s.dark ? 0.2 : 0.1);
  }
  const layers = theme.layers.map((l) => l.split(':') as [string, string?, string?]);
  // Sky first, then the ground, then patterns, the centrepiece, and last what flies in front of it.
  const depth = (kind: string) => (SKY.has(kind) ? 0 : FRONT.has(kind) ? 2 : 1);
  const paint = (l: [string, string?, string?], i: number) => {
    c.save();
    LAYERS[l[0]]?.(s, l[1] ? l[1].split('+') : [], Number(l[2] || 4), i * 50 + 1);
    c.restore();
  };
  if (!s.front) c.globalAlpha = s.dark ? 0.75 : 0.85;
  layers.forEach((l, i) => depth(l[0]) === 0 && paint(l, i));
  if (s.front) drawLand(s, theme.land);
  else {
    // A low strip of the landscape at the foot of the window.
    const strip = Math.min(200, h * 0.26);
    c.save();
    c.translate(0, h - strip);
    c.globalAlpha = s.dark ? 0.6 : 0.7;
    drawLand({ ...s, h: strip }, theme.land);
    c.restore();
  }
  layers.forEach((l, i) => depth(l[0]) === 1 && paint(l, i));
  if (s.front) hero(s, o, calm);
  layers.forEach((l, i) => depth(l[0]) === 2 && paint(l, i));
  c.globalAlpha = 1;
  if (s.front) drawTrim(s, theme.trim);
  for (const p of puffs) taps(s, theme, p);
}

function hero(s: Stage, o: SceneOptions, calm: boolean) {
  const { c, w, h, t, pal } = s;
  const { theme } = o;
  const [name, move] = theme.hero.split(':') as [string, string?];
  const narrow = w < 620;
  const size = Math.min(h * (narrow ? 0.4 : 0.66), w * 0.34);
  const [x, y] = [w * (narrow ? 0.78 : 0.77), h * (narrow ? 0.7 : 0.53)];
  if (name === 'flag') {
    glow(c, x, y, size * 1.1, pal[3], 0.3);
    drawFlag(c, move!, x - size * 0.62, y - size * 0.46, size * 1.25, calm ? t * 0.6 : t, s.dpr);
  } else {
    const p = poseAt(move, t, calm);
    glow(c, x, y, size * (0.75 + p.glow * 0.35), pal[3], 0.25 + p.glow * 0.4);
    c.save();
    c.translate(x + p.x * size, y + p.y * size + p.pivot * size);
    c.rotate(p.turn);
    c.scale(p.sx, p.sy);
    c.shadowColor = rgba(blend(pal[3], '#ffffff', 0.5), 0.85);
    c.shadowBlur = 14 * s.dpr;
    put(s, name, 0, -p.pivot * size, size, 0, p.a);
    c.restore();
    if (p.emit) emits(s, p.emit, x + p.x * size, y + p.y * size, size);
  }
  theme.with.forEach((mate, i) => {
    const side = i % 2 ? 1 : -1;
    const mx = x + side * size * (narrow ? 0.62 : 0.86) + Math.sin(t * 0.5 + i) * 5;
    put(
      s,
      mate,
      mx,
      y + size * (0.26 - i * 0.12) + Math.sin(t * (calm ? 0.6 : 1.1) + i * 2) * 7,
      size * 0.36,
      Math.sin(t * 0.8 + i) * 0.13,
    );
  });
}

function emits(s: Stage, what: string, x: number, y: number, size: number) {
  const { c, t, pal } = s;
  for (let i = 0; i < 9; i++) {
    const p = (t * (what === 'spark' ? 0.6 : 0.32) + i / 9) % 1;
    const a = Math.sin(p * Math.PI);
    if (what === 'spark') {
      const dir = i * 2.4 + Math.floor(t * 0.6 + i / 9);
      put(
        s,
        'spark',
        x + Math.cos(dir) * size * (0.35 + p * 0.45),
        y + Math.sin(dir) * size * (0.35 + p * 0.42),
        17 * a,
        dir,
        a,
      );
    } else if (what === 'steam')
      glow(
        c,
        x + Math.sin(p * 6 + i) * size * 0.13,
        y - size * (0.3 + p * 0.55),
        size * (0.07 + p * 0.13),
        '#ffffff',
        a * 0.34,
      );
    else if (what === 'drop')
      put(s, 'drop', x + (rnd(i, 3) - 0.5) * size * 0.75, y + size * (0.2 + p * 0.5), 12 * a, 0, a);
    else if (what === 'note')
      put(
        s,
        'spark',
        x - size * 0.3 + p * size * 0.8,
        y - size * (0.25 + p * 0.4) + Math.sin(p * 9 + i) * 9,
        12 * a,
        p * 3,
        a,
      );
    else if (i < 3) {
      c.strokeStyle = rgba(pal[3], 0.55 * (1 - p));
      c.lineWidth = 2.5;
      c.beginPath();
      c.arc(x, y, size * (0.42 + ((t * 0.32 + i / 3) % 1) * 0.45), 0, TAU);
      c.stroke();
    }
  }
}

/** What a tap sends up: this event's own small drawings. */
function taps(s: Stage, theme: Theme, p: Puff) {
  const q = (s.t - p.at) / 1.1;
  if (q < 0 || q >= 1) return;
  dot(s.c, p.x, p.y, 30 * q, rgba(s.pal[2], 0.25 * (1 - q)));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + p.seed;
    const d = (1 - (1 - q) ** 3) * (46 + rnd(i, p.seed) * 40);
    put(
      s,
      theme.tap[i % theme.tap.length] ?? 'spark',
      p.x + Math.cos(a) * d,
      p.y + Math.sin(a) * d + q * q * 46,
      25,
      q * 3 * (i % 2 ? 1 : -1),
      clamp((1 - q) * 1.8),
    );
  }
}

/** All scenes share one animation loop, and it stops when nothing is on screen. */
const running = new Set<(now: number) => void>();
let frame = 0;
const loop = (now: number) => {
  for (const f of running) f(now);
  frame = running.size && !document.hidden ? requestAnimationFrame(loop) : 0;
};
const wake = () => {
  if (!frame && running.size && !document.hidden) frame = requestAnimationFrame(loop);
};
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', wake);

export interface Scene {
  /** A tap at a point of the canvas, in CSS pixels. */
  tap(x: number, y: number): void;
  destroy(): void;
}

/** Runs a scene on a canvas that fills its parent box. */
export function mountScene(el: HTMLCanvasElement, o: SceneOptions): Scene {
  const c = el.getContext('2d');
  if (!c) return { tap() {}, destroy() {} };
  const front = o.place === 'banner';
  let dpr = Math.min(window.devicePixelRatio || 1, front ? 2 : 1.25);
  const density = DENSITY[o.audience] * (o.tone === 'solemn' ? 0.55 : 1) * (front ? 1 : 0.6);
  const colours = front || o.dark ? liftAll(o.theme.pal) : o.theme.pal;
  let sprite = spriteCache(colours, dpr);
  let [w, h] = [0, 0];
  let seen = true;
  let born = 0;
  let last = 0;
  let slow = 0;
  let puffs: Puff[] = [];
  const draw = (t: number) => {
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    paintScene(
      { c, w, h, t, pal: o.theme.pal, density, front, dark: front || o.dark, dpr, day: o.day ?? 1, sprite },
      o,
      puffs,
    );
  };
  const size = () => {
    const box = el.getBoundingClientRect();
    [w, h] = [Math.round(box.width), Math.round(box.height)];
    el.width = Math.max(1, Math.round(w * dpr));
    el.height = Math.max(1, Math.round(h * dpr));
    if (w && h) draw(o.still ? 12 : last);
  };
  // The page behind the cards needs fewer frames than the banner.
  const gap = front ? 1000 / 62 : 1000 / 31;
  let drawn = 0;
  const tick = (now: number) => {
    if (!seen || !w || now - drawn < gap - 2) return;
    born ||= now - 4000;
    const cost = performance.now();
    last = (now - born) / 1000;
    drawn = now;
    puffs = puffs.filter((p) => last - p.at < 1.2);
    draw(last);
    // A slow device gets a coarser picture instead of a stuttering page.
    slow = slow * 0.95 + (performance.now() - cost) * 0.05;
    if (slow > 9 && dpr > 0.75) {
      dpr = Math.max(0.75, dpr * 0.75);
      slow = 0;
      sprite = spriteCache(colours, dpr);
      size();
    }
  };
  const resize = new ResizeObserver(size);
  resize.observe(el);
  const sight = new IntersectionObserver(([e]) => {
    seen = !!e?.isIntersecting;
  });
  sight.observe(el);
  size();
  if (!o.still) {
    running.add(tick);
    wake();
  }
  return {
    tap(x, y) {
      if (!o.still && o.tone !== 'solemn')
        puffs = [...puffs.slice(-4), { x, y, at: last, seed: Math.floor(x + y) % 7 }];
    },
    destroy() {
      running.delete(tick);
      resize.disconnect();
      sight.disconnect();
    },
  };
}

/** Plays the opening once over the whole window. It never takes a click, and removes itself. */
export function playOpening(
  o: Pick<SceneOptions, 'theme' | 'tone' | 'audience'>,
  host: HTMLElement = document.body,
): () => void {
  const open = OPENERS[o.tone === 'solemn' ? 'fade' : o.theme.open] ?? OPENERS.fade!;
  const el = document.createElement('canvas');
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText =
    'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2147483000;contain:strict';
  const c = el.getContext('2d');
  if (!c) return () => {};
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const [w, h] = [window.innerWidth, window.innerHeight];
  [el.width, el.height] = [Math.round(w * dpr), Math.round(h * dpr)];
  const sprite = spriteCache(o.theme.pal, dpr);
  const long = CALM.has(o.audience) || o.tone === 'solemn' ? 1500 : 2100;
  let start = 0;
  const stop = () => {
    running.delete(tick);
    el.remove();
  };
  const tick = (now: number) => {
    start ||= now;
    const p = (now - start) / long;
    if (p >= 1) return stop();
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    open(
      {
        c,
        w,
        h,
        t: (now - start) / 1000,
        pal: o.theme.pal,
        density: 1,
        front: true,
        dark: true,
        dpr,
        day: 1,
        sprite,
      },
      p,
      o.theme.tap,
    );
  };
  host.append(el);
  running.add(tick);
  wake();
  return stop;
}
