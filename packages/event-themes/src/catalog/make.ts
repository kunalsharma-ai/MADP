import type { DateRule } from '../dates.js';
import type { Audience, Category, EventDef, Level, Theme, Tone } from '../types.js';

export const on = (m: number, d: number): DateRule => ({ k: 'fixed', m, d });
/** The nth weekday of a month: w 0 is Sunday, n -1 is the last. */
export const nth = (m: number, w: number, n: number, plus = 0): DateRule => ({ k: 'nth', m, w, n, plus });
export const easter = (plus: number): DateRule => ({ k: 'easter', plus });
export const hijri = (m: number, d: number): DateRule => ({ k: 'lunar', cal: 'islamic-umalqura', m, d });
export const hebrew = (m: string, d: number, plus = 0): DateRule => ({
  k: 'lunar',
  cal: 'hebrew',
  m,
  d,
  plus,
});
export const chinese = (m: number, d: number, plus = 0): DateRule => ({
  k: 'lunar',
  cal: 'chinese',
  m,
  d,
  plus,
});
export const tithi = (
  m: number,
  t: number,
  at: Extract<DateRule, { k: 'tithi' }>['at'],
  plus = 0,
): DateRule => ({ k: 'tithi', m, t, at, plus });

/** `look('#a #b #c #d', 'hero:move with+with', 'land', 'trim', 'open', 'tap+tap', ...layers)` */
export function look(
  pal: string,
  hero: string,
  land: string,
  trim: string,
  open: string,
  tap: string,
  ...layers: string[]
): Theme {
  const [h, w] = hero.split(' ') as [string, string | undefined];
  return {
    pal: pal.split(' ') as Theme['pal'],
    hero: h,
    with: w ? w.split('+') : [],
    land,
    layers,
    trim,
    open,
    tap: tap.split('+'),
  };
}

interface More {
  in?: string;
  to?: Audience[];
  tone?: Tone;
  days?: number | 'month';
  lead?: number;
  cultural?: boolean;
  shift?: Record<string, number>;
  match?: string[];
  source?: string;
}
const SOURCES: Record<Category, string> = {
  national: 'National holiday law of the country',
  international: 'United Nations list of international days',
  festival: 'Traditional calendar, computed',
  professional: 'Professional body observance',
  health: 'World Health Organization or patient-organisation campaign',
  community: 'Widely kept observance, not an official holiday',
};

export function event(
  category: Category,
  level: Level,
  id: string,
  name: string,
  rule: DateRule,
  greeting: string,
  message: string,
  theme: Theme,
  more: More = {},
): EventDef {
  const tone: Tone = more.tone ?? (category === 'health' ? 'awareness' : 'celebration');
  return {
    id,
    name,
    category,
    level,
    tone,
    rule,
    days: more.days ?? (level === 4 ? 'month' : 1),
    lead: more.lead ?? (level === 1 ? 7 : 0),
    countries: more.in ? more.in.split(' ') : [],
    audiences: more.to ?? [],
    cultural: more.cultural ?? category === 'festival',
    ...(more.shift ? { shift: more.shift } : {}),
    movable: !['once', 'fixed', 'nth', 'easter', 'yearday', 'friday-before-equinox'].includes(rule.k),
    greeting,
    message,
    source: more.source ?? SOURCES[category],
    match: more.match ?? [],
    theme,
  };
}
