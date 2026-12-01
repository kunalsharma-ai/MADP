/** Shapes from `GET /mappings/workbench` and the rule-based helpers the screens share. No AI anywhere. */

export type Status = 'pending' | 'needs_info' | 'approved' | 'rejected';

export interface Suggestion {
  key: string;
  score: number;
  why: string;
}

export interface WbItem {
  id: string;
  panel: string;
  sourceQuestionId: string;
  version: number;
  status: Status;
  label: string | null;
  type: string | null;
  sensitivity: string | null;
  options: { value: string; label: string }[];
  optionCount: number;
  answers: number;
  topic: string;
  attributeKey: string | null;
  suggestedAttributeKey: string | null;
  valueMap: Record<string, string> | null;
  notes: string | null;
  decidedBy: { id: string; name: string } | null;
  decidedAt: string | null;
  suggestions: Suggestion[];
}

export interface WbAttribute {
  key: string;
  label: string;
  category: string | null;
  valueType: string;
  sensitivity: string;
  description: string;
  knownValues: string[];
  linked: Record<string, number>;
}

export interface WbHistory {
  at: string;
  by: string;
  action: string;
  mappingId: string | null;
  panel: string | null;
  sourceQuestionId: string | null;
  attributeKey: string | null;
}

export interface Workbench {
  dataMode: 'live' | 'demo';
  items: WbItem[];
  attributes: WbAttribute[];
  categories: { key: string; label: string }[];
  assignments: { topic: string; adminId: string; name: string }[];
  admins: { id: string; name: string }[];
  history: WbHistory[];
}

export const STATUS_LABEL: Record<Status, string> = {
  pending: 'To review',
  needs_info: 'Needs info',
  approved: 'Linked',
  rejected: 'Not mappable',
};

export const isOpen = (s: Status) => s === 'pending' || s === 'needs_info';

/** A comparable form of an option or a shared value: lower case, single spaces, no punctuation at the ends. */
export const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[_\s]+/g, ' ')
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '')
    .trim();

/** The shared value a source option gets by default: lower case, words joined by "_". */
export const slug = (s: string) =>
  norm(s.split(',')[0] ?? s)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);

/**
 * Matches each option to a value the common question already uses: same value or same wording wins; otherwise the
 * option keeps its own slug (a new value). Returns the map and which options matched an existing value.
 */
export function autoMap(options: { value: string; label: string }[], known: string[]) {
  const byNorm = new Map(known.map((k) => [norm(k), k]));
  const map: Record<string, string> = {};
  const matched = new Set<string>();
  for (const o of options) {
    const hit =
      byNorm.get(norm(o.value)) ?? byNorm.get(norm(o.label)) ?? byNorm.get(slug(o.label).replace(/_/g, ' '));
    if (hit) {
      map[o.value] = hit;
      matched.add(o.value);
    } else map[o.value] = slug(o.label) || slug(o.value);
  }
  return { map, matched };
}

/** Options whose shared value the common question has never had: a sign the two questions may not be the same. */
export function mismatches(map: Record<string, string>, known: string[]) {
  if (!known.length) return [];
  const k = new Set(known);
  return Object.entries(map).filter(([, v]) => v && !k.has(v));
}

/** Questions that hold answers come first, then by key in natural order. */
const natural = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare;
export const byPriority = (a: WbItem, b: WbItem) =>
  b.answers - a.answers || natural(a.sourceQuestionId, b.sourceQuestionId);
export const byKey = (a: WbItem, b: WbItem) =>
  a.panel.localeCompare(b.panel) || natural(a.sourceQuestionId, b.sourceQuestionId);

/** The best suggestion, or none. */
export const top = (i: WbItem) => i.suggestions[0] ?? null;

export const isToday = (d: string | null) => {
  if (!d) return false;
  const x = new Date(d);
  const n = new Date();
  return x.getFullYear() === n.getFullYear() && x.getMonth() === n.getMonth() && x.getDate() === n.getDate();
};

export const scoreTone = (s: number) =>
  s >= 90
    ? 'bg-[#ecfdf5] text-[#047857] ring-[#a7f3d0]'
    : s >= 60
      ? 'bg-[#eff6ff] text-[#1d4ed8] ring-[#bfdbfe]'
      : 'bg-[#fffbeb] text-[#b45309] ring-[#fde68a]';
