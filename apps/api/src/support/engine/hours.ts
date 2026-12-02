/**
 * Support working hours (default Mon-Sat 10:00-19:00 IST) and SLA due times. IST has no daylight saving, so a fixed
 * offset is exact.
 */
export interface BusinessHours {
  /** 0 = Sunday. */
  days: number[];
  start: string;
  end: string;
  label: string;
}

export const DEFAULT_HOURS: BusinessHours = {
  days: [1, 2, 3, 4, 5, 6],
  start: '10:00',
  end: '19:00',
  label: 'Mon–Sat, 10:00–19:00 IST',
};
export const IST_OFFSET_MIN = 330;

const mins = (hhmm: string) => {
  const [h = '0', m = '0'] = hhmm.split(':');
  return Number(h) * 60 + Number(m);
};

/** Adds working hours to a time, skipping nights, closed days and holidays (YYYY-MM-DD, local). */
export function addWorkingHours(
  from: Date,
  hours: number,
  bh: BusinessHours = DEFAULT_HOURS,
  holidays: string[] = [],
  offsetMin = IST_OFFSET_MIN,
): Date {
  const start = mins(bh.start);
  const end = mins(bh.end);
  if (end <= start || !bh.days.length) return new Date(from.getTime() + hours * 3_600_000);
  let left = Math.round(hours * 60);
  // Work in local minutes since the epoch.
  let t = Math.floor(from.getTime() / 60_000) + offsetMin;
  for (let guard = 0; guard < 4000 && left > 0; guard++) {
    const day = Math.floor(t / 1440);
    const minuteOfDay = t - day * 1440;
    const date = new Date(day * 86_400_000);
    const iso = date.toISOString().slice(0, 10);
    const open = bh.days.includes(date.getUTCDay()) && !holidays.includes(iso);
    if (!open || minuteOfDay >= end) {
      t = (day + 1) * 1440 + start;
      continue;
    }
    if (minuteOfDay < start) {
      t = day * 1440 + start;
      continue;
    }
    const step = Math.min(left, end - minuteOfDay);
    t += step;
    left -= step;
  }
  return new Date((t - offsetMin) * 60_000);
}

/** The ticket number: panel code, YYMM and a five-digit sequence, e.g. T2O-2612-00451. */
export function ticketNumber(
  panel: string,
  seq: number,
  now = new Date(),
  offsetMin = IST_OFFSET_MIN,
): string {
  const local = new Date(now.getTime() + offsetMin * 60_000);
  const yymm = `${String(local.getUTCFullYear()).slice(2)}${String(local.getUTCMonth() + 1).padStart(2, '0')}`;
  return `${panel.toUpperCase()}-${yymm}-${String(seq).padStart(5, '0')}`;
}
