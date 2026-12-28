import { delhiSun, elongationAt, newMoonBefore, siderealMoon, siderealSun, tithiAt } from './astro.js';
import { MS, addDays, daysBetween, toDay, toMs, type Day } from './day.js';

export * from './day.js';

/** How an event finds its date in any year. No rule holds a year, so the calendar never runs out. */
export type DateRule =
  /** One day in one year only: an event an admin added by hand. */
  | { k: 'once'; day: Day }
  | { k: 'fixed'; m: number; d: number }
  /** The nth weekday of a month (0 Sunday). n = -1 is the last one. */
  | { k: 'nth'; m: number; w: number; n: number; plus?: number }
  /** Days from Western Easter Sunday. */
  | { k: 'easter'; plus: number }
  /** A day in a calendar the platform knows (Hijri, Hebrew, Chinese). Hijri days start at the sighting of the moon. */
  | {
      k: 'lunar';
      cal: 'islamic-umalqura' | 'hebrew' | 'chinese';
      m: number | string;
      d: number;
      plus?: number;
      tz?: number;
    }
  /** An Indian lunar day: amanta month (0 Chaitra), tithi (0 to 29) and the moment of the day that decides it. */
  | {
      k: 'tithi';
      m: number;
      t: number;
      at: 'rise' | 'noon' | 'afternoon' | 'set' | 'evening' | 'midnight';
      plus?: number;
    }
  /** The day after the Holika fire: lit on the full-moon evening, but not while the first half (bhadra) lasts past midnight. */
  | { k: 'holi' }
  /** The Sun enters a sidereal sign (0 Mesha); after sunset the next day counts. */
  | { k: 'sankranti'; sign: number; plus?: number }
  /** The Moon is in a nakshatra (0 to 26) at sunrise while the Sun is in a sign (Onam). */
  | { k: 'nakshatra'; sign: number; n: number }
  /** The nth day of the year (Programmers' Day). */
  | { k: 'yearday'; n: number }
  /** The Friday before the March equinox (World Sleep Day). */
  | { k: 'friday-before-equinox' };

const ymd = (y: number, m: number, d: number): Day => toDay(Date.UTC(y, m - 1, d));

export function easter(y: number): Day {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return ymd(y, Math.floor(n / 31), (n % 31) + 1);
}

function nth(y: number, m: number, w: number, n: number): Day {
  if (n > 0) {
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    return ymd(y, m, 1 + ((w - first + 7) % 7) + (n - 1) * 7);
  }
  const last = new Date(Date.UTC(y, m, 0));
  return ymd(y, m, last.getUTCDate() - ((last.getUTCDay() - w + 7) % 7));
}

/**
 * The platform's Chinese calendar can be a day off when the new moon falls near midnight (6 February 2027 is one), so
 * the month is laid on the computed new moon, in the country's own time zone: 8 for China, 9 for Korea.
 */
function realMonth(day: Day, d: number, tz: number): Day {
  const moon = newMoonBefore(toMs(addDays(day, 1 - d)) + 2.5 * MS);
  return addDays(toDay(moon + tz * 3_600_000), d - 1);
}

/** Month and day of every day of a year in another calendar, worked out once per calendar and year. */
const lunarYears = new Map<string, { day: Day; m: string; d: number }[]>();
function lunarYear(cal: string, y: number) {
  const key = `${cal}|${y}`;
  let list = lunarYears.get(key);
  if (!list) {
    const f = new Intl.DateTimeFormat(`en-u-ca-${cal}`, {
      timeZone: 'UTC',
      day: 'numeric',
      month: cal === 'hebrew' ? 'long' : 'numeric',
    });
    list = [];
    for (let t = Date.UTC(y, 0, 1); t < Date.UTC(y + 1, 0, 1); t += MS) {
      const p = f.formatToParts(t + MS / 2);
      const get = (k: string) => p.find((x) => x.type === k)?.value ?? '';
      list.push({ day: toDay(t), m: get('month'), d: Number(get('day')) });
    }
    if (lunarYears.size > 40) lunarYears.clear();
    lunarYears.set(key, list);
  }
  return list;
}

/** The amanta month of an instant: 0 Chaitra to 11 Phalguna, or null in an extra (adhika) month, which has no festivals. */
function amantaMonth(ms: number): number | null {
  const start = newMoonBefore(ms);
  const next = newMoonBefore(start + 31 * MS);
  const sign = Math.floor(siderealSun(start) / 30);
  if (Math.floor(siderealSun(next) / 30) === sign) return null;
  return (sign + 1) % 12;
}

function momentOf(day: Day, at: Extract<DateRule, { k: 'tithi' }>['at']): number {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const s = delhiSun(y, m, d);
  switch (at) {
    case 'rise':
      return s.rise;
    case 'noon':
      return s.noon;
    case 'afternoon':
      return s.rise + (s.set - s.rise) * 0.7;
    case 'set':
      return s.set + 45 * 60_000;
    case 'evening':
      return s.set + 2.5 * 3_600_000;
    case 'midnight':
      return s.noon + 12 * 3_600_000;
  }
}

function tithiDays(y: number, r: Extract<DateRule, { k: 'tithi' }>): Day[] {
  const out: Day[] = [];
  let prev = -1;
  for (let t = Date.UTC(y, 0, 1) - MS; t < Date.UTC(y + 1, 0, 1); t += MS) {
    const day = toDay(t);
    const at = momentOf(day, r.at);
    const now = tithiAt(at);
    // the tithi of the rule is current at the deciding moment, or began and ended since the same moment yesterday
    const skipped =
      prev >= 0 && now !== r.t && prev !== r.t && (now - prev + 30) % 30 === 2 && (prev + 1) % 30 === r.t;
    if ((now === r.t && prev !== r.t) || skipped) {
      const probe = skipped ? at - MS / 2 : at;
      // a tithi that touches no deciding moment is kept on the day it began
      if (amantaMonth(probe) === r.m) out.push(skipped ? addDays(day, -1) : day);
    }
    prev = now;
  }
  return out;
}

/** The dates of a rule in a civil year: usually one, sometimes two or none (Hijri years are shorter). */
export function datesIn(rule: DateRule, y: number): Day[] {
  const key = `${JSON.stringify(rule)}|${y}`;
  let days = known.get(key);
  if (!days) {
    if (known.size > 6000) known.clear();
    known.set(key, (days = work(rule, y)));
  }
  return days;
}
const known = new Map<string, Day[]>();

function work(rule: DateRule, y: number): Day[] {
  const inYear = (days: Day[]) => days.filter((d) => d.startsWith(`${y}-`));
  switch (rule.k) {
    case 'fixed':
      return [ymd(y, rule.m, rule.d)];
    case 'nth':
      return [addDays(nth(y, rule.m, rule.w, rule.n), rule.plus ?? 0)];
    case 'once':
      return rule.day.startsWith(`${y}-`) ? [rule.day] : [];
    case 'easter':
      return [addDays(easter(y), rule.plus)];
    case 'yearday':
      return [addDays(ymd(y, 1, 1), rule.n - 1)];
    case 'friday-before-equinox': {
      // the equinox is on 19, 20 or 21 March; World Sleep Society uses the Friday before it
      let d = ymd(y, 3, 19);
      while (new Date(toMs(d)).getUTCDay() !== 5) d = addDays(d, -1);
      return [d];
    }
    case 'lunar': {
      const plus = rule.plus ?? 0;
      return inYear(
        [
          ...lunarYear(rule.cal, y - 1).slice(-15),
          ...lunarYear(rule.cal, y),
          ...lunarYear(rule.cal, y + 1).slice(0, 15),
        ]
          .filter((x) => String(rule.m).split('|').includes(x.m) && x.d === rule.d)
          .map((x) => addDays(rule.cal === 'chinese' ? realMonth(x.day, x.d, rule.tz ?? 8) : x.day, plus)),
      );
    }
    case 'tithi':
      return inYear(tithiDays(y, rule).map((d) => addDays(d, rule.plus ?? 0)));
    case 'holi': {
      return tithiDays(y, { k: 'tithi', m: 11, t: 14, at: 'set' }).map((d) => {
        const late =
          elongationAt(momentOf(d, 'midnight')) < 174 && tithiAt(momentOf(addDays(d, 1), 'noon')) === 14;
        return addDays(d, late ? 2 : 1);
      });
    }
    case 'sankranti': {
      for (let t = Date.UTC(y, 0, 1); t < Date.UTC(y + 1, 0, 1); t += MS) {
        const day = toDay(t);
        if (
          Math.floor(siderealSun(momentOf(day, 'set')) / 30) === rule.sign &&
          Math.floor(siderealSun(momentOf(addDays(day, -1), 'set')) / 30) !== rule.sign
        )
          return [addDays(day, rule.plus ?? 0)];
      }
      return [];
    }
    case 'nakshatra': {
      let found: Day | null = null;
      for (let t = Date.UTC(y, 0, 1); t < Date.UTC(y + 1, 0, 1); t += MS) {
        const at = momentOf(toDay(t), 'rise');
        if (Math.floor(siderealSun(at) / 30) !== rule.sign) {
          if (found) break;
          continue;
        }
        // when the star comes twice in the solar month, the later one is kept; at two sunrises running, the first
        if (
          Math.floor(siderealMoon(at) / (360 / 27)) === rule.n &&
          (!found || daysBetween(found, toDay(t)) > 1)
        )
          found = toDay(t);
      }
      if (found) return [found];
      // In some years the star is never up at a sunrise; then the day it is up at noon counts.
      for (let t = Date.UTC(y, 0, 1); t < Date.UTC(y + 1, 0, 1); t += MS) {
        const at = momentOf(toDay(t), 'noon');
        if (
          Math.floor(siderealSun(at) / 30) === rule.sign &&
          Math.floor(siderealMoon(at) / (360 / 27)) === rule.n
        )
          return [toDay(t)];
      }
      return [];
    }
  }
}
