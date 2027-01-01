/**
 * The reading, sorting and filtering behind every table of the console (components/data-table.tsx). It works on the
 * text a table shows, in the browser, so a list gets search, filters, sorting and graphs with no extra request.
 */
export type ColKind = 'num' | 'date' | 'set' | 'text' | 'none';
/** What one cell shows: the first line, everything, and its number or time when it has one. */
export interface CellValue {
  /** First piece of text, e.g. the name without the id under it. */
  head: string;
  full: string;
  /** The cell holds a button, a link that only acts, or a field: nothing to sort by. */
  control?: boolean;
  /** An exact value the screen gave (data-v, or a <time>). */
  raw?: string;
}
export type RowValues = CellValue[];
export type ColFilter =
  | { kind: 'set'; any: string[] }
  | { kind: 'num'; min?: number | undefined; max?: number | undefined }
  | { kind: 'date'; from: string; to: string; last?: number | undefined }
  | { kind: 'text'; has: string };
export type Filters = Record<number, ColFilter>;
export interface SortBy {
  col: number;
  dir: 1 | -1;
}
export interface ColInfo {
  kind: ColKind;
  /** The choices of a 'set' column, most used first. */
  options: string[];
}

const EMPTY = new Set(['', '—', '–', '-', 'n/a', '…']);
export const isEmpty = (c: CellValue | undefined) => !c || EMPTY.has(c.head.trim().toLowerCase());

/** "1,284", "75%", "₹ 500", "60 yr" → the number. Anything with other words in it is not a number. */
export function toNumber(s: string): number | null {
  const m = /^[~+]?([-−]?)\s*[₹$€£]?\s*(\d[\d,]*(?:\.\d+)?)\s*(%|[a-zA-Z]{1,9}\.?)?$/.exec(s.trim());
  if (!m) return null;
  const n = Number(m[2]!.replaceAll(',', ''));
  return Number.isFinite(n) ? (m[1] ? -n : n) : null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** The dates the console writes: "01 Jan 2027, 10:10", "1 January 2027", "2027-01-01", an ISO time. Local time. */
export function toTime(s: string): number | null {
  const t = s.replaceAll('\u00a0', ' ').trim();
  let m = /^(?:[a-z]{3,9},? )?(\d{1,2}) ([a-z]{3,9})\.?,? (\d{4})(?:(?:,| at)? (\d{1,2}):(\d{2}))?/i.exec(t);
  if (m) {
    const mon = MONTHS.indexOf(m[2]!.slice(0, 3).toLowerCase());
    return mon < 0 ? null : new Date(+m[3]!, mon, +m[1]!, +(m[4] ?? 0), +(m[5] ?? 0)).getTime();
  }
  m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(t);
  if (!m) return null;
  if (/T.*(Z|[+-]\d{2}:?\d{2})$/.test(t)) return Date.parse(t) || null;
  return new Date(+m[1]!, +m[2]! - 1, +m[3]!, +(m[4] ?? 0), +(m[5] ?? 0)).getTime();
}

const num = (c: CellValue) => toNumber(c.raw ?? c.head);
const time = (c: CellValue) => toTime(c.raw ?? c.head);

/** The local calendar day of a time, as yyyy-mm-dd. */
export function dayKey(t: number | Date): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function addDays(key: string, n: number): string {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y!, m! - 1, d! + n));
}

/** What kind of column this is, read from what it shows. */
export function inferColumn(rows: readonly RowValues[], i: number, head: string): ColInfo {
  const none: ColInfo = { kind: 'none', options: [] };
  if (!head.trim() || /\bactions?$/i.test(head)) return none;
  const cells = rows.map((r) => r[i]).filter((c): c is CellValue => !!c);
  if (cells.some((c) => c.control)) return none;
  const full = cells.filter((c) => !isEmpty(c));
  if (!full.length) return { kind: 'text', options: [] };
  const need = full.length * 0.9;
  if (full.filter((c) => num(c) !== null).length >= need) return { kind: 'num', options: [] };
  if (full.filter((c) => time(c) !== null).length >= need) return { kind: 'date', options: [] };
  const seen = new Map<string, number>();
  for (const c of full) seen.set(c.head, (seen.get(c.head) ?? 0) + 1);
  const short = [...seen.keys()].every((k) => k.length <= 40);
  // A name column of a short list has as many values as rows: that is text, not a choice.
  if (short && seen.size <= 15 && (seen.size === 1 ? full.length > 1 : seen.size <= full.length * 0.6))
    return {
      kind: 'set',
      options: [...seen].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k]) => k),
    };
  return { kind: 'text', options: [] };
}

export function inferColumns(rows: readonly RowValues[], heads: readonly string[]): ColInfo[] {
  return heads.map((h, i) => inferColumn(rows, i, h));
}

/** A rolling date filter ("last 7 days") worked out for today. */
export const rangeOf = (f: Extract<ColFilter, { kind: 'date' }>, today = dayKey(Date.now())) =>
  f.last ? { from: addDays(today, 1 - f.last), to: today } : { from: f.from, to: f.to };

export function passes(row: RowValues, filters: Filters, today?: string): boolean {
  for (const [k, f] of Object.entries(filters)) {
    const c = row[Number(k)];
    if (f.kind === 'text') {
      if (!c || !c.full.toLowerCase().includes(f.has.trim().toLowerCase())) return false;
      continue;
    }
    if (!c || isEmpty(c)) return false;
    if (f.kind === 'set') {
      if (f.any.length && !f.any.includes(c.head)) return false;
    } else if (f.kind === 'num') {
      const n = num(c);
      if (n === null || (f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max))
        return false;
    } else {
      const t = time(c);
      if (t === null) return false;
      const d = dayKey(t);
      const r = rangeOf(f, today);
      if (d < r.from || d > r.to) return false;
    }
  }
  return true;
}

/** Every word typed must be somewhere in the row. */
export function matches(row: RowValues, q: string): boolean {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const all = row
    .filter((c) => !c.control)
    .map((c) => c.full)
    .join(' ')
    .toLowerCase();
  return words.every((w) => all.includes(w));
}

/** Ranks that should not sort by letter. */
const RANKS = [
  ['urgent', 'high', 'normal', 'medium', 'low'],
  ['new', 'open', 'pending', 'resolved', 'closed'],
];
const rankOf = (s: string) => {
  const k = s.toLowerCase();
  const r = RANKS.find((x) => x.includes(k));
  return r ? r.indexOf(k) : -1;
};

/** The order of the rows, as indexes. Empty cells stay last either way; equal rows keep their order. */
export function order(
  rows: readonly (RowValues | undefined)[],
  idx: number[],
  kind: ColKind,
  s: SortBy | null,
) {
  if (!s) return idx;
  const key = (i: number): string | number | null => {
    const c = rows[i]?.[s.col];
    if (!c || isEmpty(c)) return null;
    if (kind === 'num') return num(c);
    if (kind === 'date') return time(c);
    return c.head.toLowerCase();
  };
  const ranked =
    kind === 'set' && idx.every((i) => isEmpty(rows[i]?.[s.col]) || rankOf(rows[i]![s.col]!.head) >= 0);
  const keyed = idx.map((i) => {
    const k = key(i);
    return [i, ranked && typeof k === 'string' ? rankOf(k) : k] as const;
  });
  keyed.sort(([ia, a], [ib, b]) => {
    if (a === null || b === null) return a === b ? ia - ib : a === null ? 1 : -1;
    const d =
      typeof a === 'number' && typeof b === 'number'
        ? a - b
        : String(a).localeCompare(String(b), undefined, { numeric: true });
    return d * s.dir || ia - ib;
  });
  return keyed.map(([i]) => i);
}

/** The first click on a heading: newest and biggest first, text from A. */
export const firstDir = (kind: ColKind): 1 | -1 => (kind === 'num' || kind === 'date' ? -1 : 1);

// ---- graphs -----------------------------------------------------------------------------------------------------

export interface Bucket {
  label: string;
  from: string;
  to: string;
  n: number;
}
/** How many rows fall in each day, week or month, whichever gives a readable number of bars (at most 24). */
export function timeline(rows: readonly RowValues[], col: number): Bucket[] {
  const days = rows
    .map((r) => (r[col] && !isEmpty(r[col]) ? time(r[col]!) : null))
    .filter((t): t is number => t !== null)
    .map(dayKey)
    .sort();
  if (days.length < 2 || days[0] === days.at(-1)) return [];
  const first = days[0]!;
  const last = days.at(-1)!;
  const span = Math.round((Date.parse(last) - Date.parse(first)) / 86_400_000) + 1;
  const at = (k: string) => {
    const [y, m, d] = k.split('-').map(Number);
    return new Date(y!, m! - 1, d!);
  };
  const say = (k: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', o).format(at(k));
  const out: Bucket[] = [];
  if (span <= 24) {
    for (let k = first; k <= last; k = addDays(k, 1))
      out.push({ label: say(k, { day: 'numeric', month: 'short' }), from: k, to: k, n: 0 });
  } else if (span <= 24 * 7) {
    for (let k = addDays(first, -((at(first).getDay() + 6) % 7)); k <= last; k = addDays(k, 7))
      out.push({ label: say(k, { day: 'numeric', month: 'short' }), from: k, to: addDays(k, 6), n: 0 });
  } else {
    const months = span / 30.4;
    const step = months <= 24 ? 1 : months <= 72 ? 3 : 12;
    const d = at(first);
    d.setDate(1);
    d.setMonth(Math.floor(d.getMonth() / step) * step);
    for (let guard = 0; dayKey(d) <= last && guard < 60; guard++) {
      const from = dayKey(d);
      d.setMonth(d.getMonth() + step);
      out.push({
        label: say(from, step === 12 ? { year: 'numeric' } : { month: 'short', year: '2-digit' }),
        from,
        to: addDays(dayKey(d), -1),
        n: 0,
      });
    }
  }
  let b = 0;
  for (const k of days) {
    while (b < out.length - 1 && k > out[b]!.to) b++;
    out[b]!.n++;
  }
  return out;
}

export function split(rows: readonly RowValues[], col: number): { label: string; n: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) if (!isEmpty(r[col])) m.set(r[col]!.head, (m.get(r[col]!.head) ?? 0) + 1);
  return [...m]
    .map(([label, n]) => ({ label, n }))
    .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
}

const pickSet = (heads: readonly string[], cols: readonly ColInfo[], want: RegExp, not: number[]) => {
  const ok = cols.flatMap((c, i) =>
    c.kind === 'set' && c.options.length > 1 && !not.includes(i) ? [i] : [],
  );
  return ok.find((i) => want.test(heads[i]!)) ?? ok.find((i) => cols[i]!.options.length <= 8);
};
/** Which columns make the clearest graphs: a state, a second split and a date. */
export function graphColumns(heads: readonly string[], cols: readonly ColInfo[]) {
  const state = pickSet(heads, cols, /status|state|result|outcome|what you get|live/i, []);
  const by = pickSet(
    heads,
    cols,
    /panel|brand|segment|topic|group|kind|type|country|reason/i,
    state === undefined ? [] : [state],
  );
  const dates = cols.flatMap((c, i) => (c.kind === 'date' ? [i] : []));
  return { state, by, date: dates[0] };
}

const WORDS: [RegExp, string][] = [
  [/^(urgent|blocked|banned|failed|failure|denied|rejected|refused|error|expired|breach|lost)/i, '#e0406a'],
  [
    /^(not |no\b|off\b|on hold|held|suspended|paused|pending|waiting|asked|high|warn|draft|queued|partial)/i,
    '#f0a429',
  ],
  [
    /^(active|live|on\b|approved|success|complete|completed|done|sent|solved|resolved|published|paid|yes|verified|open now|ready|granted|working)/i,
    '#12b394',
  ],
  [/^(closed|cancel|archived|withdrawn|ended|low|inactive|skipped)/i, '#94a0b8'],
  [/^(t2o|turn2)/i, 'var(--panel-t2o)'],
  [/^(mfr|myfreq)/i, 'var(--panel-mfr)'],
  [/^(mho|myhealth)/i, 'var(--panel-mho)'],
];
const TINTS = ['#6366f1', '#0ea5e9', '#ec4899', '#f97316', '#14b8a6', '#a855f7', '#eab308', '#64748b'];
/** The same word keeps the same colour on every screen. */
export const colourOf = (label: string, i: number) =>
  WORDS.find(([w]) => w.test(label))?.[1] ?? TINTS[i % TINTS.length]!;

/** A filter in plain words, for its chip. */
export function describe(head: string, f: ColFilter): string {
  const d = (k: string) => {
    const [y, m, day] = k.split('-').map(Number);
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(
      new Date(y!, m! - 1, day!),
    );
  };
  if (f.kind === 'set') return `${head}: ${f.any.join(', ')}`;
  if (f.kind === 'text') return `${head} has “${f.has}”`;
  if (f.kind === 'date')
    return `${head}: ${f.last ? (f.last === 1 ? 'today' : `last ${f.last} days`) : f.from === f.to ? d(f.from) : `${d(f.from)} to ${d(f.to)}`}`;
  if (f.min !== undefined && f.max !== undefined) return `${head}: ${f.min} to ${f.max}`;
  return f.min !== undefined ? `${head}: ${f.min} or more` : `${head}: ${f.max} or less`;
}

/** Filters read back from this browser's storage may be from an older version of the screen: keep only sound ones. */
export function soundFilters(x: unknown, cols: number): Filters {
  const out: Filters = {};
  if (!x || typeof x !== 'object') return out;
  for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
    const i = Number(k);
    const f = v as Record<string, unknown> | null;
    if (!Number.isInteger(i) || i < 0 || i >= cols || !f) continue;
    const day = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
    if (f.kind === 'set' && Array.isArray(f.any))
      out[i] = { kind: 'set', any: f.any.filter((s) => typeof s === 'string') };
    else if (f.kind === 'text' && typeof f.has === 'string') out[i] = { kind: 'text', has: f.has };
    else if (f.kind === 'num')
      out[i] = {
        kind: 'num',
        min: typeof f.min === 'number' ? f.min : undefined,
        max: typeof f.max === 'number' ? f.max : undefined,
      };
    else if (f.kind === 'date' && day(f.from) && day(f.to))
      out[i] = {
        kind: 'date',
        from: f.from,
        to: f.to,
        last: typeof f.last === 'number' ? f.last : undefined,
      };
  }
  return out;
}
