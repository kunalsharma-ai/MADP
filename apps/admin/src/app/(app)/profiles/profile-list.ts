import type { BankQuestion } from '@madp/contracts';

export interface ProfileRow {
  id: string;
  slug: string;
  name: string;
  category: string;
  icon: string | null;
  sortOrder: number;
  isActive: boolean;
  points: number | null;
  estimatedMinutes: number | null;
  questions: number;
}
export interface CompletionRow {
  slug: string;
  members: number;
  started: number;
  finished: number;
  dropOff: { question: string; members: number } | null;
  stops?: { question: string; members: number }[];
}
/** What the question bank says about a question members left unanswered. */
export type StopInfo = Pick<
  BankQuestion,
  'label' | 'type' | 'parent' | 'parentLabel' | 'required' | 'active' | 'options' | 'issues'
>;

/** The panels give 50 points for finishing a profile that has no points of its own. */
export const DEFAULT_POINTS = 50;
export const rate = (c?: CompletionRow) =>
  c && c.started ? Math.round((c.finished / c.started) * 100) : null;

export const SORT_KEYS = ['name', 'questions', 'points', 'minutes', 'rate', 'stop', 'status'] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export interface Sort {
  key: SortKey;
  dir: 'asc' | 'desc';
}

const byText = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare;

/**
 * Sorts rows by one column. Rows without a value for it (no minutes, no completion data) stay at the end in both
 * directions, and equal rows keep the order members see.
 */
export function sortProfiles<T extends ProfileRow>(
  rows: T[],
  completion: Map<string, CompletionRow>,
  sort: Sort | null,
): T[] {
  if (!sort) return rows;
  const value = (p: T): string | number | null => {
    const c = completion.get(p.slug);
    switch (sort.key) {
      case 'name':
        return p.name;
      case 'questions':
        return p.questions;
      case 'points':
        return p.points ?? DEFAULT_POINTS;
      case 'minutes':
        return p.estimatedMinutes;
      case 'rate':
        return rate(c);
      case 'stop':
        return c?.dropOff?.members ?? null;
      case 'status':
        return p.isActive ? 1 : 0;
    }
  };
  const sign = sort.dir === 'asc' ? 1 : -1;
  return rows
    .map((row, i) => ({ row, i, v: value(row) }))
    .sort((a, b) => {
      if (a.v === null || b.v === null) return a.v === b.v ? a.i - b.i : a.v === null ? 1 : -1;
      const d =
        typeof a.v === 'string' && typeof b.v === 'string' ? byText(a.v, b.v) : Number(a.v) - Number(b.v);
      return d * sign || a.i - b.i;
    })
    .map((x) => x.row);
}

export const FILTER_OPTIONS = {
  status: [
    ['', 'On and off'],
    ['on', 'On'],
    ['off', 'Off'],
  ],
  rate: [
    ['', 'Any finish rate'],
    ['low', 'Under 40%'],
    ['mid', '40% to 69%'],
    ['high', '70% and over'],
    ['none', 'Nobody started'],
  ],
  points: [
    ['', 'Any points'],
    ['low', 'Under 50'],
    ['mid', '50 to 99'],
    ['high', '100 and over'],
  ],
  minutes: [
    ['', 'Any minutes'],
    ['low', 'Up to 5'],
    ['mid', '6 to 10'],
    ['high', 'Over 10'],
    ['none', 'Not set'],
  ],
} as const;
export type FilterKey = keyof typeof FILTER_OPTIONS;
export type ProfileFilters = Record<FilterKey, string>;
export const NO_FILTERS: ProfileFilters = { status: '', rate: '', points: '', minutes: '' };

/** low/mid/high by two limits; "none" when there is no value. */
const band = (v: number | null, mid: number, high: number) =>
  v === null ? 'none' : v < mid ? 'low' : v < high ? 'mid' : 'high';

export function matchesFilters(p: ProfileRow, c: CompletionRow | undefined, f: ProfileFilters): boolean {
  if (f.status && f.status !== (p.isActive ? 'on' : 'off')) return false;
  if (f.rate && f.rate !== band(rate(c), 40, 70)) return false;
  if (f.points && f.points !== band(p.points ?? DEFAULT_POINTS, 50, 100)) return false;
  if (f.minutes && f.minutes !== band(p.estimatedMinutes || null, 6, 11)) return false;
  return true;
}

/**
 * Why a question may be left unanswered without members "stopping" there: the panel reports the first question in
 * list order without a saved answer, also when it was never shown to the member.
 */
export function stopNotes(q: StopInfo | undefined): { text: string; tone: 'warn' | 'neutral' }[] {
  if (!q) return [];
  const notes: { text: string; tone: 'warn' | 'neutral' }[] = [];
  if (q.issues.includes('no_options')) notes.push({ text: 'No answer options', tone: 'warn' });
  if (!q.active) notes.push({ text: 'Switched off', tone: 'warn' });
  if (q.parent) notes.push({ text: 'Follow-up, not everyone sees it', tone: 'neutral' });
  if (!q.required) notes.push({ text: 'Optional', tone: 'neutral' });
  return notes;
}
