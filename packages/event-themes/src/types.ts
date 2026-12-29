import type { DateRule, Day } from './dates.js';

/** 1 major celebration (a week ahead), 2 important day, 3 minor day, 4 month-long campaign. */
export type Level = 1 | 2 | 3 | 4;
/** What kind of moment it is. A solemn day is never festive: calm motion, no bursts, no "Happy". */
export type Tone = 'celebration' | 'awareness' | 'solemn';
export type Category = 'national' | 'international' | 'festival' | 'professional' | 'health' | 'community';
/** Whose dashboard it is. `admin` is the MADP console. */
export const AUDIENCES = [
  'consumer',
  'professional',
  'teen',
  'patient',
  'caregiver',
  'hcp',
  'admin',
] as const;
export type Audience = (typeof AUDIENCES)[number];

/**
 * The look of one event, as data: the panels draw it with the same engine, so a new event needs no new site code.
 * Every name is one of the engine's own (motifs.ts, layers.ts, scenery.ts); unknown names are skipped, never an error.
 */
export interface Theme {
  /** Main, second, accent and glow colour, as #rrggbb. */
  pal: [string, string, string, string];
  /** Centrepiece `motif:movement`, or `flag:<country>`. */
  hero: string;
  /** Smaller motifs around the centrepiece. */
  with: string[];
  /** The ground the scene stands on. */
  land: string;
  /** Moving layers, back to front: `kind:motif+motif:amount`. */
  layers: string[];
  /** What hangs from the top edge: `bulbs`, `icicles`, `bunting`, `toran`, `pulse` or `hang:<motif>`. */
  trim: string;
  /** How the theme arrives, once a day. */
  open: string;
  /** What a tap sends up. */
  tap: string[];
}

export interface EventDef {
  id: string;
  name: string;
  category: Category;
  level: Level;
  tone: Tone;
  rule: DateRule;
  /** Length in days, or `month` for the whole month the rule's date is in. */
  days: number | 'month';
  /** Days the theme starts before the event. Level 1 is 7, all others 0 unless set. */
  lead: number;
  /** Two-letter codes of the countries it belongs to; empty is everywhere. */
  countries: string[];
  /** Dashboards it is for; empty is all. */
  audiences: Audience[];
  /** Set on religious and cultural festivals: members can leave these out. */
  cultural: boolean;
  /** Days to add in some countries (the new moon is usually sighted a day later in South Asia). */
  shift?: Record<string, number>;
  /** The day depends on a moon sighting or a computed calendar, so it can still move by a day. */
  movable: boolean;
  greeting: string;
  message: string;
  source: string;
  /** Names this day has in the public holiday calendars used to check and correct the date. */
  match: string[];
  theme: Theme;
}

/** One dated appearance of an event, ready for a dashboard. */
export interface Occurrence {
  id: string;
  name: string;
  category: Category;
  level: Level;
  tone: Tone;
  /** First and last day of the event itself. */
  start: Day;
  end: Day;
  /** First and last day of the theme. */
  from: Day;
  to: Day;
  countries: string[];
  /** Countries that have their own date for it, so this one does not apply there. */
  except?: string[];
  audiences: Audience[];
  cultural: boolean;
  /** Admin's own nudge, -100 to 100. */
  boost: number;
  greeting: string;
  message: string;
  theme: Theme;
}
