import type { Day } from '../day.js';
import { DEFAULT_PREFS, pick, type Choice, type EventPrefs } from '../pick.js';
import type { Audience, Occurrence } from '../types.js';
import { deviceChoice, kept, onDeviceChoice, setDeviceChoice } from '../device.js';
import { worldOf } from '../worlds.js';
import { blend, rgba } from './draw.js';
import { motifSvg } from './motifs.js';
import {
  barPictures,
  motifsOf,
  mountHero,
  mountWorld,
  playOpening,
  type Scene,
  type WorldLayers,
  type WorldOptions,
} from './scene.js';
import { mountSkin, type Parts } from './skin.js';
import { addStyles } from './style.js';
import { eventTokens, type EventTokens } from './tokens.js';

export interface ShowOptions {
  events: Occurrence[];
  prefs?: EventPrefs;
  audience: Audience;
  country?: string;
  /** First name for the greeting. */
  name?: string;
  /** The person's own choice of dark mode. On a night festival the dashboard goes dark whatever this says. */
  dark?: boolean;
  /** The site's own "reduce motion" setting: a still picture, as with the device's setting. */
  still?: boolean;
  /** Box the background is put into, behind everything else. Leave out for a greeting line alone. */
  page?: HTMLElement | null;
  /** Layers of the background to leave out. */
  layers?: Partial<WorldLayers>;
  /** The element that is dressed (bars, cards, icons, buttons), and where its parts are. */
  skin?: { target: HTMLElement; parts: Parts };
  /** The part of the dashboard that is open, such as its path: each has its own drawings. */
  section?: string;
  /** The site puts the event's colours on, or takes them off (null). `dark` in them: show the dark look. */
  colours?: (tokens: (EventTokens & { dark: boolean }) | null, choice: Choice | null) => void;
  /** The person changed what they want to see. Without it the menu is not shown. */
  onPrefs?: (prefs: EventPrefs) => void;
  /** Show this day instead of today: the console's preview and the tests. */
  day?: Day;
  /** For the console's preview: remembers nothing, and leaves the opening to the page (`playOpening`). */
  preview?: boolean;
}
export interface Show {
  /** The box the greeting line goes into; null when the current screen has none. */
  banner(host: HTMLElement | null): void;
  update(next: Partial<ShowOptions>): void;
  current(): Choice | null;
  destroy(): void;
}

const two = (n: number) => String(n).padStart(2, '0');
/** Today where the person is. */
export const localDay = (d = new Date()): Day =>
  `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

const OPENED = 'evt-opened';
const indexOf = (section = '') => [...section].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 0) % 8;

export const greet = (text: string, name?: string) =>
  name ? text.replaceAll('{name}', name) : text.replace(/,?\s*\{name\}/g, '');
export function headline(c: Choice, name?: string): string {
  if (c.phase === 'on' || c.main.tone === 'solemn') return greet(c.main.greeting, name);
  return greet(
    c.daysLeft === 1 ? `${c.main.name} is tomorrow, {name}` : `${c.main.name} is almost here, {name}`,
    name,
  );
}
export function when(c: Choice, now = new Date(), live = true): string {
  if (c.phase === 'lead') return c.daysLeft === 1 ? 'Tomorrow' : `${c.daysLeft} days to go`;
  if (live && c.main.id === 'new-years-eve') {
    const left = Math.max(
      0,
      Math.floor((new Date(now.getFullYear() + 1, 0, 1).getTime() - now.getTime()) / 1000),
    );
    return `${two(Math.floor(left / 3600))}:${two(Math.floor(left / 60) % 60)}:${two(left % 60)} to midnight`;
  }
  if (c.length === 1) return 'Today';
  if (c.main.level === 4) return 'This month';
  return `Day ${c.dayOf} of ${c.length}`;
}

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text) el.textContent = text;
  return el;
};
const icon = (d: string) =>
  `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const PAUSE = icon('M9 5v14M15 5v14');
const PLAY = icon('M7 5l12 7-12 7z');
const MORE = icon('M5 12h.01M12 12h.01M19 12h.01');

/** Puts the right event on a dashboard and keeps it right: at midnight, on a new screen, and when a choice changes. */
export function startShow(first: ShowOptions): Show {
  addStyles();
  let o = first;
  let host: HTMLElement | null = null;
  let choice: Choice | null = null;
  let shown = '';
  let stops: (() => void)[] = [];
  let place: Scene | null = null;
  let clock: HTMLElement | null = null;
  let stopOpening = () => {};
  /** Ends the greeting line's own small animation. */
  let drop: (() => void) | null = null;
  let isDark = false;
  const skin = o.skin && mountSkin(o.skin.target, o.skin.parts);
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const saver = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  const still = () => motion.matches || !!saver || !!o.still || (!o.preview && deviceChoice('still'));

  const clear = () => {
    stops.forEach((stop) => stop());
    stops = [];
    drop?.();
    drop = null;
    place = null;
    clock = null;
    host?.replaceChildren();
  };

  const line = (c: Choice, dark: boolean) => {
    const { main } = c;
    const box = h('section', 'evt');
    box.setAttribute('aria-label', main.name);
    box.dataset.event = main.id;
    box.toggleAttribute('data-still', still());
    const t = eventTokens(main.theme, dark, worldOf(main).sky);
    box.style.setProperty('--evt-ink', t.ink);
    box.style.setProperty('--evt-mute', t.mute);
    box.style.setProperty('--evt-halo', rgba(t.ground, 0.92));
    box.style.setProperty('--evt-chip', t.fill);
    box.style.setProperty('--evt-glow', blend(main.theme.pal[2], '#ffffff', 0.35));
    const canvas = h('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    const text = h('div', 'evt-text');
    const eye = h('div', 'evt-eye');
    clock = h('span', 'evt-when', when(c, new Date(), !o.day));
    eye.append(h('span', '', main.name), clock);
    text.append(eye, h('h2', '', headline(c, o.name)), h('p', '', main.message));
    if (c.also.length) {
      const also = h('div', 'evt-also');
      for (const other of c.also) {
        const one = h('i');
        const name = motifsOf(other.theme).find((m) => !m.startsWith('flag/')) ?? 'star5';
        one.innerHTML = motifSvg(name, other.theme.pal, 17);
        one.append(` ${other.name}`);
        also.append(one);
      }
      text.append(also);
    }
    box.append(canvas, text, tools(c, box));
    host!.replaceChildren(box);
    const scene = mountHero(canvas, {
      theme: main.theme,
      tone: main.tone,
      audience: o.audience,
      dark,
      still: still(),
      day: Math.max(1, c.dayOf),
    });
    drop = scene.destroy;
    canvas.addEventListener('pointerdown', (e) => {
      const r = canvas.getBoundingClientRect();
      scene.tap(e.clientX - r.left, e.clientY - r.top);
    });
  };

  const tools = (c: Choice, box: HTMLElement) => {
    const bar = h('div', 'evt-tools');
    if (!motion.matches && !o.still) {
      const pause = h('button');
      const paint = () => {
        const off = still();
        pause.innerHTML = off ? PLAY : PAUSE;
        pause.setAttribute('aria-label', off ? 'Play the animations' : 'Stop the animations');
      };
      paint();
      pause.type = 'button';
      pause.onclick = () => {
        setDeviceChoice('still', !deviceChoice('still'));
        host?.querySelector<HTMLElement>('.evt-tools button')?.focus();
      };
      if (!o.preview) bar.append(pause);
    }
    if (o.onPrefs) {
      const more = h('button');
      more.type = 'button';
      more.innerHTML = MORE;
      more.setAttribute('aria-label', 'Choose which special days you see');
      more.setAttribute('aria-expanded', 'false');
      const menu = h('div', 'evt-menu');
      menu.hidden = true;
      const open = (on: boolean) => {
        menu.toggleAttribute('hidden', !on);
        more.setAttribute('aria-expanded', String(on));
        if (on) menu.querySelector('button')?.focus();
      };
      more.onclick = () => open(menu.hasAttribute('hidden'));
      box.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || menu.hidden) return;
        open(false);
        more.focus();
      });
      const button = (label: string, act: () => void) => {
        const b = h('button', '', label);
        b.type = 'button';
        b.onclick = act;
        menu.append(b);
      };
      const item = (label: string, next: (p: EventPrefs) => EventPrefs) =>
        button(label, () => {
          const prefs = next(o.prefs ?? DEFAULT_PREFS);
          o.onPrefs?.(prefs);
          o = { ...o, prefs };
          render();
        });
      if (!o.dark && worldOf(c.main).night)
        button(deviceChoice('light') ? 'Show the evening colours' : 'Keep my light colours', () =>
          setDeviceChoice('light', !deviceChoice('light')),
        );
      item(`Hide ${c.main.name}`, (p) => ({
        ...p,
        hidden: [...new Set([...p.hidden, c.main.id])].slice(-200),
      }));
      if (c.main.cultural) item('Hide all religious and cultural days', (p) => ({ ...p, mode: 'essential' }));
      item('Turn off special-day themes', (p) => ({ ...p, mode: 'off' }));
      bar.append(more);
      box.append(menu);
    }
    return bar;
  };

  /** Where the dashboard's bars end, so ornaments hang under the top bar and not behind it. */
  const frame = () => {
    const at = (sel?: string) => {
      const el = sel ? o.skin!.target.querySelector(sel) : null;
      const r = el?.getBoundingClientRect();
      return r && r.width && r.height ? r : null;
    };
    const [top, side] = [at(o.skin?.parts.header), at(o.skin?.parts.side)];
    return {
      top: top?.bottom ?? 0,
      left: side && side.left >= 0 && side.width < innerWidth / 2 ? side.right : 0,
    };
  };

  const render = (force = false) => {
    const day = o.day ?? localDay();
    choice = pick(o.events, day, { audience: o.audience, country: o.country, prefs: o.prefs });
    const world = choice && worldOf(choice.main);
    // A night festival brings the evening with it, unless the person wants to keep the light look.
    const evening = !!world?.night && (o.preview || !deviceChoice('light'));
    const dark = !!o.dark || evening;
    const key = choice
      ? [
          choice.main.id,
          choice.phase,
          choice.daysLeft,
          choice.dayOf,
          choice.also.map((a) => a.id),
          dark,
          o.audience,
          o.name,
          day,
          still(),
        ].join()
      : '';
    if (key === shown && !force) {
      place?.section(indexOf(o.section));
      if (choice) skin?.section(indexOf(o.section), choice.main.theme);
      return;
    }
    const changed = !choice || !shown.startsWith(`${choice.main.id},`);
    shown = key;
    clear();
    if (!choice || !world) {
      skin?.off();
      o.colours?.(null, null);
      return;
    }
    const { main } = choice;
    o.colours?.({ ...eventTokens(main.theme, dark, worldOf(main).sky), dark: evening }, choice);
    const scene: WorldOptions = {
      theme: main.theme,
      tone: main.tone,
      audience: o.audience,
      dark,
      still: still(),
      day: Math.max(1, choice.dayOf),
      world,
      layers: o.layers,
      frame,
    };
    if (skin) {
      skin.put(main.theme, world, dark, still());
      const mine = shown;
      void barPictures(scene).then((p) => {
        // The day may have changed while the pictures were made.
        if (mine === shown) skin.pictures(p);
        else if (p) [p.side, p.top].forEach((url) => URL.revokeObjectURL(url));
      });
    }
    if (o.page) {
      place = mountWorld(o.page, scene);
      stops.push(place.destroy);
      place.section(indexOf(o.section));
      skin?.section(indexOf(o.section), main.theme);
    }
    isDark = dark;
    if (host) line(choice, dark);
    const once = `${main.id}@${day}`;
    if (changed && !still() && !o.preview && kept.get(OPENED) !== once) {
      kept.set(OPENED, once);
      stopOpening();
      stopOpening = playOpening({ theme: main.theme, tone: main.tone, audience: o.audience });
    }
  };

  // The minute hand finds midnight, a laptop that slept, and a changed time zone alike.
  const every = window.setInterval(() => render(), 30_000);
  const second = window.setInterval(() => {
    if (clock && choice && choice.main.id === 'new-years-eve' && !document.hidden) {
      const text = when(choice, new Date(), !o.day);
      if (clock.textContent !== text) clock.textContent = text;
    }
  }, 1000);
  const back = () => {
    if (!document.hidden) render();
  };
  const again = () => render(true);
  document.addEventListener('visibilitychange', back);
  motion.addEventListener('change', again);
  const offDevice = onDeviceChoice(again);
  render();

  return {
    banner(next) {
      if (host === next) return;
      host?.replaceChildren();
      host = next;
      // Only the line changes: the background and the look stay as they are from page to page.
      drop?.();
      drop = null;
      if (host && choice) line(choice, isDark);
    },
    update(next) {
      o = { ...o, ...next };
      render();
    },
    current: () => choice,
    destroy() {
      clearInterval(every);
      clearInterval(second);
      document.removeEventListener('visibilitychange', back);
      motion.removeEventListener('change', again);
      offDevice();
      stopOpening();
      clear();
      skin?.off();
      o.colours?.(null, null);
    },
  };
}
