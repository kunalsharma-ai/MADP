import type { Audience, Theme, Tone } from '../types.js';
import type { World } from '../worlds.js';
import {
  blend,
  canvas,
  clamp,
  dot,
  glow,
  liftAll,
  put,
  rgba,
  rnd,
  spriteCache,
  TAU,
  type Stage,
} from './draw.js';
import { drawFlag } from './flags.js';
import { drawLand, moveLand } from './land.js';
import { LAYERS } from './layers.js';
import { MOTIFS, motifSvg } from './motifs.js';
import { poseAt } from './moves.js';
import { OPENERS } from './openers.js';
import { skyOf } from './tokens.js';
import { drawTrim } from './trims.js';
import { WALLS } from './walls.js';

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

/** The four layers of the background. Each can be left out on its own; all of them lie behind the dashboard. */
export interface WorldLayers {
  /** 1. Sky colours, pattern and landscape: painted once. */
  base: boolean;
  /** 2. The event's large drawings at the edges. */
  art: boolean;
  /** 3. What falls, floats and flickers. */
  air: boolean;
  /** 4. What hangs under the top bar. */
  accents: boolean;
}
export const ALL_LAYERS: WorldLayers = { base: true, art: true, air: true, accents: true };

export interface SceneOptions {
  theme: Theme;
  tone: Tone;
  audience: Audience;
  /** The dashboard shows its dark colours. */
  dark: boolean;
  /** Draw one still picture and nothing else. */
  still: boolean;
  day?: number;
}
export interface WorldOptions extends SceneOptions {
  world: World;
  layers?: Partial<WorldLayers>;
  /** The dashboard's own top bar and side menu, so nothing is drawn where they would hide it. */
  frame?: () => { top: number; left: number };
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

const split = (theme: Theme) => theme.layers.map((l) => l.split(':') as [string, string?, string?]);
/** Long lines run behind headings, so they stay thin and pale; what is small may be bright. */
const LONG = new Set(
  'ribbons threads strings notes ecg script circuit gantt roots brush rings net'.split(' '),
);
const paintLayer = (s: Stage, l: [string, string?, string?], i: number) => {
  s.c.save();
  if (LONG.has(l[0])) s.c.globalAlpha *= s.dark ? 0.5 : 0.38;
  LAYERS[l[0]]?.(s, l[1] ? l[1].split('+') : [], Number(l[2] || 4), i * 50 + 1);
  s.c.restore();
};
/** How tall the landscape at the foot of the window is. */
const landOf = (h: number, w: number) => Math.min(380, h * 0.44, w * 0.62);
/** The drawings of an event, the most telling first. */
export const motifsOf = (theme: Theme): string[] => {
  const [hero, more] = theme.hero.split(':') as [string, string?];
  const hang = theme.trim.startsWith('hang:') ? [theme.trim.slice(5)] : [];
  const flying = split(theme).flatMap(([, m]) => (m && !/^[\d]*$/.test(m) ? m.split('+') : []));
  return [
    ...new Set([
      hero === 'flag' ? `flag/${more}` : hero,
      ...theme.with.filter((m) => !m.startsWith('flag')),
      ...hang,
      ...flying,
      ...theme.tap,
    ]),
  ].filter((m) => m.startsWith('flag/') || MOTIFS.has(m));
};

/** Layer 1: everything that stands still, painted once per window size. */
function paintBase(s: Stage, o: WorldOptions) {
  const { c, w, h, pal } = s;
  const { theme } = o;
  const quiet = CALM.has(o.audience) || o.audience === 'professional' || o.audience === 'admin' ? 0.8 : 1;
  const sky = c.createLinearGradient(0, 0, w * 0.2, h);
  skyOf(theme, o.dark, o.world.sky).forEach((colour, i) => sky.addColorStop(i / 2, colour));
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  const far = Math.max(w, h);
  glow(c, w * 0.04, h * 0.05, far * 0.42, pal[0], o.dark ? 0.34 : 0.2);
  glow(c, w * 0.94, h * 0.2, far * 0.4, pal[2], o.dark ? 0.24 : 0.34);
  glow(c, w * 0.6, h * 1.02, far * 0.5, o.dark ? pal[2] : pal[3], o.dark ? 0.2 : 0.5);
  if (o.world.night && o.dark)
    for (let i = 0; i < (w * h) / 9000; i++)
      dot(
        c,
        rnd(i, 31) * w,
        rnd(i, 32) * h * 0.8,
        0.4 + rnd(i, 33) * 1.2,
        rgba('#ffffff', 0.15 + rnd(i, 34) * 0.5),
      );
  const layers = split(theme);
  c.save();
  c.globalAlpha = (o.dark ? 0.8 : 0.9) * quiet;
  layers.forEach((l, i) => SKY.has(l[0]) && paintLayer(s, l, i));
  c.restore();
  // The pattern takes the smaller drawings: the centrepiece has places of its own.
  const [, ...small] = motifsOf(theme);
  WALLS[o.world.wall]?.(s, small.slice(0, 3), (o.dark ? 0.15 : 0.17) * quiet);
  const strip = landOf(h, w);
  c.save();
  c.translate(0, h - strip);
  drawLand({ ...s, h: strip }, theme.land);
  c.restore();
}

/** Layers 3 and 4: one frame of what moves. */
function paintAir(s: Stage, o: WorldOptions, on: WorldLayers, frame: { top: number; left: number }) {
  const { c, w, h } = s;
  if (on.air) {
    const strip = landOf(h, w);
    c.save();
    c.translate(0, h - strip);
    moveLand({ ...s, h: strip }, o.theme.land);
    c.restore();
    const layers = split(o.theme).filter(([kind]) => !SKY.has(kind));
    // First what stands on the ground, then what flies in front of it.
    layers.forEach((l, i) => !FRONT.has(l[0]) && paintLayer(s, l, i));
    layers.forEach((l, i) => FRONT.has(l[0]) && paintLayer(s, l, i));
  }
  if (on.accents && o.theme.trim !== 'none') {
    c.save();
    c.translate(frame.left, frame.top);
    drawTrim({ ...s, w: w - frame.left }, o.theme.trim);
    c.restore();
  }
}

/** The centrepiece on its own, for the greeting line. */
function paintHero(s: Stage, o: SceneOptions, puffs: Puff[]) {
  hero(s, o, o.tone === 'solemn' || CALM.has(o.audience));
  for (const p of puffs) taps(s, o.theme, p);
}

function hero(s: Stage, o: SceneOptions, calm: boolean) {
  const { c, w, h, t, pal } = s;
  const { theme } = o;
  const [name, move] = theme.hero.split(':') as [string, string?];
  const mates = w > h * 1.5;
  const size = Math.min(h * 0.74, w * 0.72);
  const [x, y] = [w * 0.5, h * 0.53];
  if (name === 'flag') {
    glow(c, x, y, size * 1.1, pal[3], 0.3);
    drawFlag(c, move!, x - size * 0.62, y - size * 0.46, size * 1.25, calm ? t * 0.6 : t, s.dpr);
  } else {
    const p = poseAt(move, t, calm);
    glow(c, x, y, size * (0.66 + p.glow * 0.2), pal[2], 0.22 + p.glow * 0.4);
    c.save();
    c.translate(x + p.x * size, y + p.y * size + p.pivot * size);
    c.rotate(p.turn);
    c.scale(p.sx, p.sy);
    c.shadowColor = rgba(blend(pal[3], '#ffffff', 0.5), 0.85);
    c.shadowBlur = 8 * s.dpr;
    put(s, name, 0, -p.pivot * size, size, 0, p.a);
    c.restore();
    if (p.emit) emits(s, p.emit, x + p.x * size, y + p.y * size, size);
  }
  if (!mates) return;
  theme.with.forEach((mate, i) => {
    const side = i % 2 ? 1 : -1;
    const mx = x + side * size * 0.8 + Math.sin(t * 0.5 + i) * 4;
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
  /** Another part of the dashboard: other drawings at the edges, light from another side. */
  section(n: number): void;
  destroy(): void;
}

/** Keeps a canvas at the size of its box and, unless it stands still, in the shared loop. */
function run(
  el: HTMLCanvasElement,
  o: SceneOptions,
  how: { dpr: number; fps: number; amount: number; still: number },
  paint: (s: Stage) => void,
) {
  const c = el.getContext('2d');
  if (!c) return { at: () => 0, stop() {} };
  let dpr = Math.min(window.devicePixelRatio || 1, how.dpr);
  let gap = 1000 / how.fps;
  const density = DENSITY[o.audience] * (o.tone === 'solemn' ? 0.55 : 1) * how.amount;
  const colours = o.dark ? liftAll(o.theme.pal) : o.theme.pal;
  let sprite = spriteCache(colours, dpr);
  let [w, h] = [0, 0];
  let seen = true;
  let born = 0;
  let last = 0;
  let slow = 0;
  let drawn = 0;
  const draw = (t: number) => {
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    paint({
      c,
      w,
      h,
      t,
      pal: o.theme.pal,
      density,
      front: false,
      dark: o.dark,
      dpr,
      day: o.day ?? 1,
      sprite,
    });
  };
  const size = () => {
    const [nw, nh] = [el.clientWidth, el.clientHeight];
    // Phones hide their address bar while scrolling; a slightly taller box is no reason to paint again.
    if (nw === w && nh <= h && h - nh < 120 && drawn) return;
    [w, h] = [nw, nh];
    el.width = Math.max(1, Math.round(w * dpr));
    el.height = Math.max(1, Math.round(h * dpr));
    if (w && h) draw(o.still ? how.still : last);
    drawn = 1;
  };
  const tick = (now: number) => {
    if (!seen || !w || now - drawn < gap - 2) return;
    born ||= now - 4000;
    const cost = performance.now();
    last = (now - born) / 1000;
    drawn = now;
    draw(last);
    // A slow device first gets a coarser picture, then fewer frames, instead of a stuttering page.
    slow = slow * 0.95 + (performance.now() - cost) * 0.05;
    if (slow > 7) {
      if (dpr > 0.75) {
        dpr = Math.max(0.75, dpr * 0.75);
        sprite = spriteCache(colours, dpr);
        w = 0;
        size();
      } else gap = Math.min(1000 / 12, gap * 1.4);
      slow = 0;
    }
  };
  const resize = new ResizeObserver(size);
  resize.observe(el);
  const sight = new IntersectionObserver(([e]) => {
    seen = !!e?.isIntersecting;
  });
  sight.observe(el);
  size();
  if (!o.still && how.fps) {
    running.add(tick);
    wake();
  }
  return {
    at: () => last,
    stop() {
      running.delete(tick);
      resize.disconnect();
      sight.disconnect();
      // Gives the picture's memory back at once.
      el.width = el.height = 0;
    },
  };
}

/** The centrepiece of the greeting line, moving on a small canvas of its own. */
export function mountHero(el: HTMLCanvasElement, o: SceneOptions): Pick<Scene, 'tap' | 'destroy'> {
  let puffs: Puff[] = [];
  const it = run(el, o, { dpr: 2, fps: 40, amount: 1, still: 12 }, (s) => {
    puffs = puffs.filter((p) => s.t - p.at < 1.2);
    paintHero({ ...s, front: true }, o, puffs);
  });
  return {
    tap(x, y) {
      if (!o.still && o.tone !== 'solemn')
        puffs = [...puffs.slice(-4), { x, y, at: it.at(), seed: Math.floor(x + y) % 7 }];
    },
    destroy: it.stop,
  };
}

/** Where the large drawings stand: share of the free width and height, size, and how they move. */
const PLACES = [
  [97, 96, 1, 'sway'],
  [3, 30, 0.42, 'float'],
  [98, 34, 0.5, 'float'],
  [2, 97, 0.56, 'sway'],
] as const;

/** The background of a whole dashboard: layer upon layer in one box that never takes a click. */
export function mountWorld(host: HTMLElement, o: WorldOptions): Scene {
  const on = { ...ALL_LAYERS, ...o.layers };
  const box = document.createElement('div');
  box.className = 'evt-page';
  box.setAttribute('aria-hidden', 'true');
  box.toggleAttribute('data-still', o.still);
  const stops: (() => void)[] = [];
  const add = (cls: string) => {
    const el = document.createElement('canvas');
    el.className = cls;
    box.append(el);
    return el;
  };
  host.prepend(box);
  if (on.base) {
    const el = add('evt-sky');
    stops.push(
      run(el, { ...o, still: true }, { dpr: 1.5, fps: 0, amount: 1, still: 12 }, (s) => paintBase(s, o)).stop,
    );
  }
  const light = document.createElement('i');
  light.className = 'evt-light';
  light.style.setProperty('--evt-c', rgba(o.theme.pal[2], o.dark ? 0.2 : 0.3));
  box.append(light);
  const art = document.createElement('div');
  art.className = 'evt-art';
  box.append(art);
  const names = motifsOf(o.theme);
  const pal = o.dark ? liftAll(o.theme.pal) : o.theme.pal;
  let shown = -1;
  const section = (n: number) => {
    if (n === shown) return;
    shown = n;
    light.dataset.at = String(n % 4);
    if (!on.art) return;
    art.replaceChildren(
      ...PLACES.slice(0, o.tone === 'solemn' ? 1 : 4).map(([x, y, size, move], i) => {
        // The centrepiece keeps its corner; the others change from section to section.
        const small = names.slice(1);
        const name = i === 0 || !small.length ? names[0] : small[(n + i - 1) % small.length];
        const el = document.createElement('span');
        el.className = `evt-${move}`;
        el.style.cssText = `--x:${n % 2 && i ? 100 - x : x};--y:${y};--s:${size};--d:${-i * 2.3}s`;
        const pic = name?.startsWith('flag/') ? spriteCache(pal, 2)(name, 260) : undefined;
        if (pic) el.append(pic);
        else if (name) el.innerHTML = motifSvg(name, pal, 100);
        return el;
      }),
    );
  };
  section(0);
  if (on.air || on.accents) {
    const el = add('evt-air');
    let frame = { top: 0, left: 0 };
    let read = -9;
    stops.push(
      run(el, o, { dpr: 1.25, fps: 31, amount: 0.72, still: 12 }, (s) => {
        if (s.t - read > 1 || s.t < read) {
          read = s.t;
          const at = o.frame?.() ?? frame;
          const own = box.getBoundingClientRect();
          frame = { top: Math.max(0, at.top - own.top), left: Math.max(0, at.left - own.left) };
        }
        paintAir(s, o, on, frame);
      }).stop,
    );
  }
  requestAnimationFrame(() => box.classList.add('on'));
  return {
    tap() {},
    section,
    destroy() {
      stops.forEach((stop) => stop());
      box.remove();
    },
  };
}

/** The landscape and the pattern as pictures for the side menu and the top bar, which are dark in both modes. */
export async function barPictures(o: WorldOptions): Promise<{ side: string; top: string } | null> {
  const deep = { ...o, dark: true };
  const paint = (w: number, h: number, f: (s: Stage) => void) => {
    const el = canvas(w * 1.5, h * 1.5);
    const c = el.getContext('2d')!;
    c.scale(1.5, 1.5);
    const sprite = spriteCache(liftAll(o.theme.pal), 1.5);
    f({ c, w, h, t: 12, pal: o.theme.pal, density: 1, front: false, dark: true, dpr: 1.5, day: 1, sprite });
    return new Promise<string>((done) =>
      el.toBlob((b) => done(b ? URL.createObjectURL(b) : ''), 'image/webp', 0.86),
    );
  };
  const small = motifsOf(o.theme).slice(0, 4);
  const [side, top] = await Promise.all([
    paint(300, 640, (s) => {
      WALLS[deep.world.wall]?.(s, small.slice(1), 0.13);
      const strip = 210;
      s.c.translate(0, s.h - strip);
      drawLand({ ...s, h: strip }, o.theme.land);
      moveLand({ ...s, h: strip }, o.theme.land);
    }),
    paint(720, 84, (s) => {
      for (let i = 0; i < 12; i++)
        put(
          s,
          small[i % small.length] ?? 'spark',
          (i + 0.5) * 60,
          42 + (i % 2 ? 20 : -20),
          i % 3 ? 20 : 30,
          (rnd(i, 2) - 0.5) * 0.7,
          0.34,
        );
    }),
  ]);
  return { side, top };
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
