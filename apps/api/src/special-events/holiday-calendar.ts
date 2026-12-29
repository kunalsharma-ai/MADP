import { CATALOG, addDays, datesIn, daysBetween, type EventDef } from '@madp/event-themes';

/**
 * Google's public holiday calendars (no key needed), read once a day. They confirm or correct the days that a rule can
 * only compute: moon sightings and government-announced dates. Fixed days need no check.
 */
export interface HolidayCalendar {
  key: string;
  name: string;
  id: string;
  /** Country whose dates it holds; empty means the calendar of a tradition. */
  country: string;
}
export const HOLIDAY_CALENDARS: HolidayCalendar[] = [
  {
    key: 'in',
    name: 'Holidays in India',
    id: 'en.indian#holiday@group.v.calendar.google.com',
    country: 'IN',
  },
  {
    key: 'ae',
    name: 'Holidays in United Arab Emirates',
    id: 'en.ae#holiday@group.v.calendar.google.com',
    country: 'AE',
  },
  {
    key: 'sg',
    name: 'Holidays in Singapore',
    id: 'en.singapore#holiday@group.v.calendar.google.com',
    country: 'SG',
  },
  {
    key: 'kr',
    name: 'Holidays in South Korea',
    id: 'en.south_korea#holiday@group.v.calendar.google.com',
    country: 'KR',
  },
  {
    key: 'us',
    name: 'Holidays in United States',
    id: 'en.usa#holiday@group.v.calendar.google.com',
    country: 'US',
  },
];
export const calendarUrl = (c: HolidayCalendar) =>
  `https://calendar.google.com/calendar/ical/${encodeURIComponent(c.id)}/public/basic.ics`;

export interface Holiday {
  name: string;
  day: string;
}
/** The whole-day entries of an iCalendar file. Throws when the text is not a calendar. */
export function parseIcs(text: string): Holiday[] {
  if (!text.trimStart().startsWith('BEGIN:VCALENDAR')) throw new Error('The answer is not a calendar file');
  const out: Holiday[] = [];
  // A long line is folded: it goes on after a line break and one space.
  for (const block of text
    .replace(/\r?\n[ \t]/g, '')
    .split('BEGIN:VEVENT')
    .slice(1)) {
    const day = /^DTSTART[^:\r\n]*:(\d{4})(\d{2})(\d{2})/m.exec(block);
    const name = /^SUMMARY[^:\r\n]*:(.*)$/m.exec(block);
    if (day && name)
      out.push({ day: `${day[1]}-${day[2]}-${day[3]}`, name: name[1]!.trim().replace(/\\([,;\\])/g, '$1') });
  }
  return out;
}
const plain = (name: string) =>
  name
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/\((tentative|regional holiday|estimated|observed|suspended|muslim holiday|[^)]*holiday)\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export interface DateFix {
  eventId: string;
  key: string;
  day: string;
  note: string;
}
/** Days further from the computed date than this are not believed; they are reported instead. */
const NEAR = 2;

/** Compares a calendar with the rules: which dates to correct, how many agree, and what looks wrong. */
export function compare(cal: HolidayCalendar, holidays: Holiday[], events: readonly EventDef[] = CATALOG) {
  const byName = new Map<string, Holiday[]>();
  for (const h of holidays) byName.set(plain(h.name), [...(byName.get(plain(h.name)) ?? []), h]);
  const fixes: DateFix[] = [];
  const odd: string[] = [];
  let agree = 0;
  for (const e of events) {
    if (!e.movable || !e.match.length) continue;
    if (cal.country && e.countries.length && !e.countries.includes(cal.country)) continue;
    const by = e.shift?.[cal.country] ?? 0;
    const found = e.match.flatMap((m) => byName.get(plain(m)) ?? []);
    for (const y of new Set(found.map((h) => Number(h.day.slice(0, 4)))))
      for (const [i, computed] of datesIn(e.rule, y).entries()) {
        const mine = addDays(computed, by);
        const near = found
          .map((h) => ({ h, off: Math.abs(daysBetween(mine, h.day)) }))
          .sort((a, b) => a.off - b.off || (a.h.day < b.h.day ? -1 : 1))[0];
        // Weeks away is another appearance (Eid can come twice a year) or a different day of a long feast.
        if (!near || near.off > 20) continue;
        if (near.off > NEAR) {
          odd.push(`${e.name}: the calendar says ${near.h.day}, the rule ${mine}`);
          continue;
        }
        if (near.off === 0) agree++;
        const key = `${y}${i ? `/${i + 1}` : ''}${by ? `+${by}` : ''}`;
        fixes.push({ eventId: e.id, key, day: near.h.day, note: near.h.name.slice(0, 120) });
      }
  }
  return { fixes, agree, odd };
}
