import { basicClean, hasPhrase, levenshtein, normalise, type Synonym } from './normalise.js';

export interface Keyword {
  keyword: string;
  weight: number;
}

/** Everything intent detection needs for one panel: only intents active for that panel. */
export interface Bank {
  synonyms: Synonym[];
  sensitiveWords: string[];
  /** `${category}|${subCategory}` (lower case) to intent code. */
  categoryMap: Map<string, string>;
  keywordsByIntent: Map<string, Keyword[]>;
  /** The most common intents of the panel, for the clarify menu. */
  topIntents: string[];
}

export type Detection =
  | { result: 'SENSITIVE'; text: string; word: string }
  | { result: 'MATCH'; intent: string; text: string; via: 'category' | 'keywords'; scores: Score[] }
  | { result: 'CLARIFY'; options: string[]; text: string; scores: Score[] }
  | { result: 'NONE'; text: string; scores: Score[] };

export interface Score {
  intent: string;
  score: number;
  hits: string[];
}

/** Thresholds from spec 7.1: a clear winner needs 6 points and a 2-point lead; 3 to 6 asks the member. */
export const MATCH_SCORE = 6;
export const MATCH_LEAD = 2;
export const CLARIFY_SCORE = 3;

export const categoryKey = (category: string | null | undefined, sub: string | null | undefined) =>
  `${basicClean(category)}|${basicClean(sub)}`;

/** Finds the first sensitive word or phrase in the text (checked before anything else). */
export function findSensitive(text: string, words: string[]): string | null {
  for (const w of words) {
    const n = basicClean(w);
    if (n && hasPhrase(text, n)) return w;
  }
  return null;
}

/** Same word, or a misspelling of a long word: within 2 letters for words of 5 or more (spec 7.1, "pionts"). */
const near = (w: string, kw: string) =>
  w === kw || (kw.length >= 5 && w.length >= 4 && levenshtein(w, kw, 2) <= 2);

/** A phrase matches when its words appear in a row, each exactly or as a near misspelling. */
function phraseHit(words: string[], phrase: string[]): boolean {
  for (let i = 0; i + phrase.length <= words.length; i++)
    if (phrase.every((p, j) => near(words[i + j]!, p))) return true;
  return false;
}

export function scoreText(text: string, bank: Pick<Bank, 'keywordsByIntent'>): Score[] {
  const words = text.split(' ').filter(Boolean);
  const scores: Score[] = [];
  for (const [intent, keywords] of bank.keywordsByIntent) {
    let score = 0;
    const hits: string[] = [];
    for (const k of keywords) {
      const kw = basicClean(k.keyword);
      if (!kw) continue;
      const hit = kw.includes(' ')
        ? hasPhrase(text, kw) || phraseHit(words, kw.split(' '))
        : words.some((w) => near(w, kw));
      if (hit) {
        score += k.weight;
        hits.push(kw);
      }
    }
    if (score > 0) scores.push({ intent, score, hits });
  }
  return scores.sort((a, b) => b.score - a.score || a.intent.localeCompare(b.intent));
}

export function detectIntent(
  ticket: { message?: string | null; category?: string | null; subCategory?: string | null },
  bank: Bank,
): Detection {
  // The raw text is checked for sensitive words before synonyms change it ("side effect" must never be rewritten).
  const raw = basicClean(ticket.message);
  const text = normalise(ticket.message, bank.synonyms);
  const word = findSensitive(raw, bank.sensitiveWords) ?? findSensitive(text, bank.sensitiveWords);
  if (word) return { result: 'SENSITIVE', text, word };

  const mapped = bank.categoryMap.get(categoryKey(ticket.category, ticket.subCategory));
  if (mapped) return { result: 'MATCH', intent: mapped, text, via: 'category', scores: [] };

  const scores = scoreText(text, bank);
  const [first, second] = scores;
  if (first && first.score >= MATCH_SCORE && first.score - (second?.score ?? 0) >= MATCH_LEAD)
    return { result: 'MATCH', intent: first.intent, text, via: 'keywords', scores };
  if (first && first.score >= CLARIFY_SCORE)
    return { result: 'CLARIFY', options: scores.slice(0, 3).map((s) => s.intent), text, scores };
  return { result: 'NONE', text, scores };
}
