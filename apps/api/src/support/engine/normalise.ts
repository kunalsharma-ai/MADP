/**
 * Text clean-up for keyword matching (spec 7.1). Lower case, Unicode letters, marks and digits only (Hindi matras are
 * kept), single spaces, then synonyms, longest phrase first, so "amazon card" becomes "voucher" before "card" is seen.
 */
export interface Synonym {
  word: string;
  mapsTo: string;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function basicClean(text: string | null | undefined): string {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sortSynonyms(list: Synonym[]): Synonym[] {
  return [...list].sort((a, b) => b.word.length - a.word.length || a.word.localeCompare(b.word));
}

export function normalise(text: string | null | undefined, synonyms: Synonym[] = []): string {
  let t = basicClean(text);
  for (const { word, mapsTo } of synonyms) {
    const w = basicClean(word);
    if (!w) continue;
    t = t.replace(new RegExp(`(?<=^|\\s)${escapeRe(w)}(?=\\s|$)`, 'gu'), basicClean(mapsTo));
  }
  return t.replace(/\s+/g, ' ').trim();
}

/** Edit distance (insert, delete, substitute), with an early stop once it passes `max`. */
export function levenshtein(a: string, b: string, max = Infinity): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length]!;
}

/** Whether a phrase (one or more words) occurs as whole words in a normalised text. */
export const hasPhrase = (text: string, phrase: string) => ` ${text} `.includes(` ${phrase} `);
