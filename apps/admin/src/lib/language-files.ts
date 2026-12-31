import { LU_IMPORT_BYTES, LU_IMPORT_MOST, LU_PACK, type LuLevel } from '@madp/contracts';

/** Reads a file of Language Universe in the browser: a course (JSON), or a sheet of words and sentences (CSV). */
export interface LanguageFile {
  languages: unknown[];
  entries: unknown[];
}

export function readPack(text: string): LanguageFile {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    throw new Error('This JSON file can’t be read');
  }
  const p = v as { format?: unknown; languages?: unknown; entries?: unknown } | null;
  if (p?.format !== LU_PACK || !Array.isArray(p.entries))
    throw new Error('This is not a Language Universe file');
  return { languages: Array.isArray(p.languages) ? p.languages : [], entries: p.entries };
}

/** Columns of the sheet. `mean`, `sound`, `when` and `example` take a language: `mean_en`, `mean_hi`, `sound_hi`… */
export const SHEET_COLUMNS = ['kind', 'key', 'text', 'mean_en', 'mean_hi', 'type', 'topic', 'gender', 'ipa', 'sound_hi', 'tone', 'when_en', 'example', 'example_en', 'also'] as const; // prettier-ignore
const PLAIN = ['text', 'type', 'topic', 'gender', 'ipa', 'tone'];
const FOR_WORDS = ['type', 'gender', 'ipa', 'when', 'example'];
const COLUMN = /^(mean|sound|when|example)_([a-z]{2,3}(?:-[A-Z][A-Za-z]{1,3})?)$/;

export function readSheet(
  rows: string[][],
  all: { lang: string; level: LuLevel; source: string; licence: string },
): LanguageFile {
  const [head = [], ...body] = rows;
  const cols = head.map((h) => h.trim());
  const unknown = cols.filter((c) => c && !PLAIN.includes(c) && !['kind', 'key', 'level', 'also', 'example'].includes(c) && !COLUMN.test(c)); // prettier-ignore
  if (unknown.length) throw new Error(`This column is not known: ${unknown.join(', ')}`);
  for (const must of ['key', 'text'])
    if (!cols.includes(must)) throw new Error(`The column “${must}” is missing`);
  const entries = body.map((row) => {
    const cell = (c: string) => (row[cols.indexOf(c)] ?? '').trim();
    const kind = cell('kind') || 'word';
    const data: Record<string, unknown> = {};
    const say = (field: string) => {
      const texts = cols.flatMap((c, i) => {
        const m = COLUMN.exec(c);
        const v = (row[i] ?? '').trim();
        return m?.[1] === field && v ? [[m[2]!, v] as const] : [];
      });
      return texts.length ? Object.fromEntries(texts) : null;
    };
    const wanted = (f: string) => kind === 'word' || !FOR_WORDS.includes(f);
    for (const c of PLAIN) if (cols.includes(c) && cell(c) && wanted(c)) data[c] = cell(c);
    for (const f of ['mean', 'sound', 'when']) {
      const texts = wanted(f) ? say(f) : null;
      if (texts) data[f] = texts;
    }
    if (cols.includes('example') && cell('example') && wanted('example'))
      data.example = { text: cell('example'), mean: say('example') ?? {} };
    if (cols.includes('also') && cell('also')) data.also = cell('also').split(';').map((x) => x.trim()).filter(Boolean); // prettier-ignore
    const level = cols.includes('level') && cell('level') ? cell('level').toLowerCase() : all.level;
    return { lang: all.lang, kind, key: cell('key'), level, data, source: all.source, licence: all.licence };
  });
  return { languages: [], entries };
}

/** Pieces that SampConnect takes in one request each, with where each piece starts in the file. */
export function piecesOf(entries: unknown[], most = LU_IMPORT_MOST, bytes = LU_IMPORT_BYTES) {
  const out: { from: number; entries: unknown[] }[] = [];
  const enc = new TextEncoder();
  let size = 0;
  entries.forEach((e, i) => {
    const n = enc.encode(JSON.stringify(e)).length + 1;
    const last = out.at(-1);
    if (!last || last.entries.length >= most || size + n > bytes) {
      out.push({ from: i, entries: [e] });
      size = n;
    } else {
      last.entries.push(e);
      size += n;
    }
  });
  return out;
}
