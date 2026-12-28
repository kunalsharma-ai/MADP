import { daysBetween, type Day } from './day.js';
import type { Audience, Occurrence } from './types.js';

/** What a person chose about event themes. */
export interface EventPrefs {
  /** `all`, `essential` (without religious and cultural days) or `off`. */
  mode: 'all' | 'essential' | 'off';
  /** Events this person switched off one by one. */
  hidden: string[];
}
export const DEFAULT_PREFS: EventPrefs = { mode: 'all', hidden: [] };

export interface Viewer {
  audience: Audience;
  /** Two-letter code; unknown sees only the events that belong to every country. */
  country?: string | undefined;
  prefs?: EventPrefs | undefined;
}
export interface Choice {
  main: Occurrence;
  /** Shown as small notes beside the main event, never as a second animation. */
  also: Occurrence[];
  /** `lead` before the day itself, `on` during it. */
  phase: 'lead' | 'on';
  /** Days until the event starts, 0 once it has. */
  daysLeft: number;
  /** Day 1, 2, ... of the event. */
  dayOf: number;
  length: number;
}

export function appliesTo(o: Occurrence, v: Viewer): boolean {
  const country = v.country?.toUpperCase();
  if (o.countries.length && !(country && o.countries.includes(country))) return false;
  if (country && o.except?.includes(country)) return false;
  if (o.audiences.length && !o.audiences.includes(v.audience)) return false;
  const prefs = v.prefs ?? DEFAULT_PREFS;
  if (prefs.mode === 'off' || prefs.hidden.includes(o.id)) return false;
  return !(prefs.mode === 'essential' && o.cultural);
}

const WORK: Audience[] = ['professional', 'hcp', 'admin'];
const CARE: Audience[] = ['hcp', 'patient', 'caregiver'];
/** How strongly an event asks for the dashboard on a day. The highest wins; see docs/SPECIAL_EVENTS.md. */
export function score(o: Occurrence, day: Day, v: Viewer): number {
  const lead = day < o.start;
  let n =
    o.level === 1
      ? lead
        ? 600 - daysBetween(day, o.start) * 10
        : 1000
      : o.level === 2
        ? lead
          ? 400
          : 700
        : o.level === 3
          ? 500
          : 200;
  if (o.countries.length) n += 40;
  if (o.category === 'professional' && WORK.includes(v.audience)) n += 60;
  if (o.category === 'health' && CARE.includes(v.audience)) n += 60;
  // A one-day event is over tomorrow; a long one can give way for a day.
  if (!lead && daysBetween(o.start, o.end) > 2) n -= 60;
  return n + o.boost;
}

/** The one event a dashboard shows on a day, with up to two others named beside it. */
export function pick(list: Occurrence[], day: Day, v: Viewer): Choice | null {
  const live = list
    .filter((o) => o.from <= day && day <= o.to && appliesTo(o, v))
    .map((o) => [score(o, day, v), o] as const)
    .sort(([a, x], [b, y]) => b - a || (x.id < y.id ? -1 : 1));
  const main = live[0]?.[1];
  if (!main) return null;
  const lead = day < main.start;
  return {
    main,
    // On a day of mourning nothing festive stands beside it.
    also: live
      .slice(1)
      .map((l) => l[1])
      .filter((o) => o.id !== main.id && !(main.tone === 'solemn' && o.tone === 'celebration'))
      .slice(0, 2),
    phase: lead ? 'lead' : 'on',
    daysLeft: lead ? daysBetween(day, main.start) : 0,
    dayOf: lead ? 0 : daysBetween(main.start, day) + 1,
    length: daysBetween(main.start, main.end) + 1,
  };
}
