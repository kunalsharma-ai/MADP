/**
 * Rule-based helpers for the mapping workbench. No AI: suggestions come from shared words between a panel question
 * and a common question, and from the key the ingestion already suggested. A suggestion is only ever a suggestion;
 * nothing is linked until a person approves it.
 */

const STOP = new Set(
  'a an and are as at be by do does did for from have has how i if in is it its me my no not of on or our please select the their there these this to us was we were what when where which who why will with you your yours own owned number many much any kind type types following'.split(
    ' ',
  ),
);

/** Lower-case words that carry meaning, singular-ish ("cars" and "car" match). */
export function words(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
    .filter((w) => !STOP.has(w));
}

const jaccard = (a: Set<string>, b: Set<string>) => {
  if (!a.size || !b.size) return 0;
  let both = 0;
  for (const x of a) if (b.has(x)) both++;
  return both / (a.size + b.size - both);
};

export interface AttributeLike {
  key: string;
  label: string;
  description?: string | null;
}
export interface Suggestion {
  key: string;
  /** 0 to 100. */
  score: number;
  why: string;
}

/**
 * The best common questions for one panel question. The words of its wording and key are compared with each common
 * question's label, key and description; the ingestion's own key suggestion counts as a near-certain match.
 */
export function suggest(
  q: { sourceQuestionId: string; label: string | null; suggestedAttributeKey: string | null },
  attributes: AttributeLike[],
  limit = 3,
): Suggestion[] {
  const mine = new Set([...words(q.label ?? ''), ...words(q.sourceQuestionId)]);
  const keyWords = new Set(words(q.sourceQuestionId));
  const out: Suggestion[] = [];
  for (const a of attributes) {
    const theirs = new Set([...words(a.label), ...words(a.key.split('.').pop() ?? a.key)]);
    const desc = new Set(words(a.description ?? ''));
    let score = jaccard(mine, theirs) * 0.8 + jaccard(mine, desc) * 0.2;
    let why = 'shared words in the wording';
    const tail = (a.key.split('.').pop() ?? '').replace(/[_-]/g, '');
    if (tail && q.sourceQuestionId.replace(/[_.-]/g, '').toLowerCase() === tail.toLowerCase()) {
      score = Math.max(score, 0.9);
      why = 'same key';
    } else if ([...keyWords].some((w) => theirs.has(w)) && score >= 0.1 && score < 0.5) {
      score += 0.15;
      why = 'its key matches';
    }
    if (q.suggestedAttributeKey === a.key) {
      score = Math.max(score, 0.95);
      why = 'suggested when it was imported';
    }
    if (score >= 0.2) out.push({ key: a.key, score: Math.min(100, Math.round(score * 100)), why });
  }
  return out.sort((x, y) => y.score - x.score || x.key.localeCompare(y.key)).slice(0, limit);
}

/** The folder a panel question belongs to: its key without the trailing number (automobile12 → automobile). */
export function topicOf(sourceQuestionId: string): string {
  const base = sourceQuestionId
    .toLowerCase()
    .replace(/[-_.]?\d+$/, '')
    .replace(/[-_.]+$/, '');
  return base || 'other';
}

/** A comparable form of an option or canonical value: lower case, single spaces. */
export const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
