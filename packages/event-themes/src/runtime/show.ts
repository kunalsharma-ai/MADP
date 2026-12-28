import type { Day } from '../day.js';
import { DEFAULT_PREFS, pick, type Choice, type EventPrefs } from '../pick.js';
import type { Audience, Occurrence } from '../types.js';
import { blend, rgba } from './draw.js';
import { motifSvg } from './motifs.js';
import { mountScene, playOpening, type Scene } from './scene.js';
import { addStyles } from './style.js';
import { eventTokens, type EventTokens } from './tokens.js';

export interface ShowOptions {
  events: Occurrence[];
  prefs?: EventPrefs;
  audience: Audience;
  country?: string;
  /** First name for the greeting. */
  name?: string;
  dark?: boolean;
  /** The site's own "reduce motion" setting: a still picture, as with the device's setting. */
  still?: boolean;
  /** Box the page picture is put into, behind everything else. Leave out for a banner alone. */
  page?: HTMLElement | null;
  /** The site puts the event's colours on, or takes them off (null). */
  colours?: (tokens: EventTokens | null, choice: Choice | null) => void;
  /** The person changed what they want to see. Without it the menu is not shown. */
  onPrefs?: (prefs: EventPrefs) => void;
  /** Show this day instead of today: the console's preview and the tests. */
  day?: Day;
  /** For the console's preview: remembers nothing, and leaves the opening to the page (`playOpening`). */
  preview?: boolean;
}
export interface Show {
  /** The box the event card goes into; null when the current screen has none. */
  banner(host: HTMLElement | null): void;
  update(next: Partial<ShowOptions>): void;
  current(): Choice | null;
  destroy(): void;
}

const two = (n: number) => String(n).padStart(2, '0');
/** Today where the person is. */
export const localDay = (d = new Date()): Day =>
  `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

const keep = {
  get(key: string) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* Private window: the choice lasts until the page closes. */
    }
  },
};
const PAUSED = 'evt-paused';
const OPENED = 'evt-opened';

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
  let scenes: Scene[] = [];
  let clock: HTMLElement | null = null;
  let backdrop: HTMLCanvasElement | null = null;
  let stopOpening = () => {};
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const still = () => motion.matches || !!o.still || (!o.preview && keep.get(PAUSED) === '1');

  const clear = () => {
    scenes.forEach((s) => s.destroy());
    scenes = [];
    clock = null;
    host?.replaceChildren();
    backdrop?.remove();
    backdrop = null;
  };

  const card = (c: Choice) => {
    const { main } = c;
    const box = h('section', 'evt');
    box.setAttribute('aria-label', main.name);
    box.dataset.event = main.id;
    if (o.audience === 'professional' || o.audience === 'hcp' || o.audience === 'admin')
      box.dataset.size = 'small';
    const deep = blend(main.theme.pal[1], '#0b1020', 0.62);
    box.style.setProperty('--evt-scrim', rgba(deep, 0.74));
    box.style.setProperty('--evt-shade', rgba(deep, 0.7));
    box.style.setProperty('--evt-glow', blend(main.theme.pal[3], '#ffffff', 0.35));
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
        one.innerHTML = motifSvg(
          other.theme.hero.startsWith('flag')
            ? (other.theme.with[0] ?? 'star5')
            : other.theme.hero.split(':')[0]!,
          other.theme.pal,
          17,
        );
        one.append(` ${other.name}`);
        also.append(one);
      }
      text.append(also);
    }
    box.append(canvas, text, tools(c, box));
    host!.replaceChildren(box);
    const scene = mountScene(canvas, {
      theme: main.theme,
      tone: main.tone,
      audience: o.audience,
      place: 'banner',
      dark: true,
      still: still(),
      day: Math.max(1, c.dayOf),
    });
    scenes.push(scene);
    box.addEventListener('pointerdown', (e) => {
      if ((e.target as Element).closest('button')) return;
      const r = box.getBoundingClientRect();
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
        pause.setAttribute('aria-label', off ? 'Play the animation' : 'Pause the animation');
      };
      paint();
      pause.type = 'button';
      pause.onclick = () => {
        keep.set(PAUSED, keep.get(PAUSED) === '1' ? '0' : '1');
        render(true);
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
      const item = (label: string, next: (p: EventPrefs) => EventPrefs) => {
        const b = h('button', '', label);
        b.type = 'button';
        b.onclick = () => {
          const prefs = next(o.prefs ?? DEFAULT_PREFS);
          o.onPrefs?.(prefs);
          o = { ...o, prefs };
          render();
        };
        menu.append(b);
      };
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

  const render = (force = false) => {
    const day = o.day ?? localDay();
    choice = pick(o.events, day, { audience: o.audience, country: o.country, prefs: o.prefs });
    const key = choice
      ? [
          choice.main.id,
          choice.phase,
          choice.daysLeft,
          choice.dayOf,
          choice.also.map((a) => a.id),
          o.dark,
          o.audience,
          o.name,
          day,
          !!host,
          !!o.still,
        ].join()
      : '';
    if (key === shown && !force) return;
    const changed = !choice || !shown.startsWith(`${choice.main.id},`);
    shown = key;
    clear();
    if (!choice) {
      o.colours?.(null, null);
      return;
    }
    const { main } = choice;
    o.colours?.(eventTokens(main.theme, !!o.dark), choice);
    if (o.page) {
      backdrop = h('canvas', 'evt-page');
      backdrop.setAttribute('aria-hidden', 'true');
      o.page.prepend(backdrop);
      scenes.push(
        mountScene(backdrop, {
          theme: main.theme,
          tone: main.tone,
          audience: o.audience,
          place: 'page',
          dark: !!o.dark,
          still: still(),
        }),
      );
      requestAnimationFrame(() => backdrop?.classList.add('on'));
    }
    if (host) card(choice);
    const once = `${main.id}@${day}`;
    if (changed && !still() && !o.preview && keep.get(OPENED) !== once) {
      keep.set(OPENED, once);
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
  render();

  return {
    banner(next) {
      if (host === next) return;
      host?.replaceChildren();
      host = next;
      render(true);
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
      stopOpening();
      clear();
      o.colours?.(null, null);
    },
  };
}
