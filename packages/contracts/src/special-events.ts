import type { EventDef, Occurrence, Theme } from '@madp/event-themes';
import { z } from 'zod';

/**
 * Special events: the calendar that dresses every member dashboard and this console. The rules, dates and themes are in
 * packages/event-themes; these are the shapes the console and the API exchange.
 */
const Day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'a date as YYYY-MM-DD')
  .refine((d) => !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d), 'not a real date');
const Reason = z.string().trim().min(3, 'Say why in a few words').max(500);
const line = (max: number) =>
  z
    .string()
    .trim()
    .min(1, 'Write something here')
    .max(max)
    .regex(/^[^<>]*$/, 'plain text, without < or >');
export const EventId = z.string().regex(/^[a-z0-9][a-z0-9-]{1,63}$/);

export const SpecialEventSettingsSave = z
  .object({
    /** Where themes show: panel codes and `console`. */
    places: z.record(z.string().regex(/^[a-z0-9_]{2,20}$/), z.boolean()),
    country: z.string().regex(/^[A-Z]{2}$/),
    /** Manual override: one event everywhere, or a pause, until a day. */
    forceEventId: EventId.nullable(),
    pause: z.boolean(),
    overrideUntil: Day.nullable(),
    reason: Reason,
  })
  .strict()
  .refine((s) => !(s.forceEventId || s.pause) || s.overrideUntil, {
    message: 'Choose the last day of the override',
    path: ['overrideUntil'],
  });
export type SpecialEventSettingsSave = z.infer<typeof SpecialEventSettingsSave>;

export const SpecialEventSave = z
  .object({
    enabled: z.boolean(),
    boost: z.number().int().min(-100).max(100),
    /** Sets the day of one appearance, or takes the admin's date away again (null). */
    date: z
      .object({ key: z.string().regex(/^\d{4}(\/2)?(\+\d)?$/), day: Day.nullable() })
      .strict()
      .optional(),
    reason: Reason,
  })
  .strict();
export type SpecialEventSave = z.infer<typeof SpecialEventSave>;

export const SPECIAL_EVENT_CATEGORIES = [
  'national',
  'international',
  'festival',
  'professional',
  'health',
  'community',
] as const;
export const SPECIAL_EVENT_AUDIENCES = [
  'consumer',
  'professional',
  'teen',
  'patient',
  'caregiver',
  'hcp',
  'admin',
] as const;

export const SpecialEventCreate = z
  .object({
    name: line(80),
    category: z.enum(SPECIAL_EVENT_CATEGORIES),
    level: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    tone: z.enum(['celebration', 'awareness', 'solemn']),
    rule: z.union([
      z.object({ k: z.literal('once'), day: Day }).strict(),
      z
        .object({
          k: z.literal('fixed'),
          m: z.number().int().min(1).max(12),
          d: z.number().int().min(1).max(31),
        })
        .strict(),
      z
        .object({
          k: z.literal('nth'),
          m: z.number().int().min(1).max(12),
          w: z.number().int().min(0).max(6),
          n: z.union([z.literal(-1), z.number().int().min(1).max(4)]),
        })
        .strict(),
    ]),
    days: z.number().int().min(1).max(31),
    countries: z.array(z.string().regex(/^[A-Z]{2}$/)).max(60),
    audiences: z.array(z.enum(SPECIAL_EVENT_AUDIENCES)).max(7),
    cultural: z.boolean(),
    greeting: line(90),
    message: line(200),
    /** Main colour; empty lets the engine choose. */
    colour: z
      .string()
      .regex(/^#[0-9a-f]{6}$/)
      .optional(),
    reason: Reason,
  })
  .strict();
export type SpecialEventCreate = z.infer<typeof SpecialEventCreate>;

export interface SpecialEventRow {
  id: string;
  name: string;
  category: EventDef['category'];
  level: EventDef['level'];
  tone: EventDef['tone'];
  countries: string[];
  audiences: EventDef['audiences'];
  cultural: boolean;
  /** Added in the console, not from the built-in calendar. */
  own: boolean;
  enabled: boolean;
  boost: number;
  /** Can still move by a day (moon sighting, computed calendar). */
  movable: boolean;
  greeting: string;
  message: string;
  source: string;
  theme: Theme;
  /** Days the theme starts early. */
  lead: number;
  /** The appearance running now, or the next one. */
  next: {
    key: string;
    start: string;
    end: string;
    from: string;
    to: string;
    dateFrom: 'rule' | 'calendar' | 'admin';
  } | null;
  last: { start: string; end: string } | null;
  status: 'active' | 'upcoming' | 'past';
}
export interface SpecialEventRun {
  job: string;
  ok: boolean;
  message: string;
  at: string;
  okAt: string | null;
}
export interface SpecialEventPlace {
  place: string;
  name: string;
  on: boolean;
  /** The console always can; a panel once its new version declares `admin.event_themes`. */
  ready: boolean;
  /** Last delivery of the schedule. */
  run: SpecialEventRun | null;
  /** The panel holds the schedule MADP has now. */
  upToDate: boolean;
}
export interface SpecialEventsView {
  today: string;
  settings: {
    places: Record<string, boolean>;
    country: string;
    forceEventId: string | null;
    pause: boolean;
    overrideUntil: string | null;
  };
  events: SpecialEventRow[];
  places: SpecialEventPlace[];
  calendars: (SpecialEventRun & { name: string })[];
  /** Plain-word problems an admin should know about. */
  alerts: string[];
  canEdit: boolean;
}
export interface SpecialEventCalendar {
  from: string;
  to: string;
  events: Occurrence[];
}
/** What the console's own shell needs to dress itself. */
export interface ConsoleEvents {
  on: boolean;
  country: string;
  events: Occurrence[];
}
