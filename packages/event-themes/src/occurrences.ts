import { addDays, datesIn, type Day } from './dates.js';
import type { EventDef, Occurrence } from './types.js';

const monthEnd = (day: Day) => {
  const [y, m] = day.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

/** Every dated appearance of an event whose theme touches the days from..to. `fixed` holds corrected dates by year. */
export function occurrencesOf(
  e: EventDef,
  from: Day,
  to: Day,
  fixed: Record<string, Day> = {},
  boost = 0,
): Occurrence[] {
  const out: Occurrence[] = [];
  const years: number[] = [];
  for (let y = Number(from.slice(0, 4)) - 1; y <= Number(to.slice(0, 4)) + 1; y++) years.push(y);
  const shifts = new Map<number, string[]>();
  for (const [cc, by] of Object.entries(e.shift ?? {}))
    if (!e.countries.length || e.countries.includes(cc)) shifts.set(by, [...(shifts.get(by) ?? []), cc]);
  const moved = [...shifts.values()].flat();
  const add = (first: Day, countries: string[], except?: string[]) => {
    const start = e.days === 'month' ? `${first.slice(0, 8)}01` : first;
    const end = e.days === 'month' ? monthEnd(first) : addDays(first, e.days - 1);
    const begin = addDays(start, -e.lead);
    if (end < from || begin > to) return;
    const { id, name, category, level, tone, audiences, cultural, greeting, message, theme } = e;
    out.push({
      id,
      name,
      category,
      level,
      tone,
      start,
      end,
      from: begin,
      to: end,
      countries,
      ...(except?.length ? { except } : {}),
      audiences,
      cultural,
      boost,
      greeting,
      message,
      theme,
    });
  };
  for (const y of years)
    for (const [i, day] of datesIn(e.rule, y).entries()) {
      // A correction is for one appearance; the second in a year (a lunar date can come twice) has its own key, and so
      // have the countries that keep the day later: `2027`, `2027/2`, `2027+1`.
      const key = i ? `${y}/${i + 1}` : `${y}`;
      const home = e.countries.filter((c) => !moved.includes(c));
      if (home.length || !e.countries.length)
        add(fixed[key] ?? day, home, e.countries.length ? undefined : moved);
      for (const [by, countries] of shifts)
        add(fixed[`${key}+${by}`] ?? addDays(fixed[key] ?? day, by), countries);
    }
  return out.sort((a, b) => (a.from < b.from ? -1 : 1));
}
