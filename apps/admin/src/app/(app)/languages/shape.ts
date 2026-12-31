import { LU_ART, LU_KIND_ONE, type LuKind } from '@madp/contracts';

/**
 * The form of each kind of entry, as data: one form draws them all (fields.tsx). SampConnect checks the values
 * (its packages/contracts/src/language-universe.ts → LU_DATA), so a field that is wrong here is refused, never kept.
 */
export type Shape =
  | { t: 'text'; label: string; must?: boolean; area?: boolean; hint?: string; target?: boolean }
  /** The same thing in the languages of the learners. */
  | { t: 'langs'; label: string; must?: boolean; area?: boolean; hint?: string }
  | { t: 'pick'; label: string; of: Record<string, string>; must?: boolean; num?: boolean; hint?: string }
  | { t: 'yes'; label: string; hint?: string }
  /** Names of other entries of the same language. */
  | { t: 'keys'; label: string; kind: LuKind; hint?: string }
  | { t: 'key'; label: string; kind: LuKind }
  /** Several short texts, one on each line. */
  | { t: 'lines'; label: string; hint?: string }
  | { t: 'pair'; label: string; names: [string, string] }
  /** Answers of a question, and which one is right. */
  | { t: 'answers'; label: string }
  | { t: 'obj'; label: string; fields: Fields }
  | { t: 'list'; label: string; one: string; fields: Fields; hint?: string };
export type Fields = Record<string, Shape>;

const cap = (x: string) => x[0]!.toUpperCase() + x.slice(1);
const pick = (...l: string[]) => Object.fromEntries(l.map((x) => [x, cap(x)]));
const TONE = pick('any', 'formal', 'informal');
const ART = pick(...LU_ART);
const text = (label: string, more: Partial<Extract<Shape, { t: 'text' }>> = {}): Shape => ({ t: 'text', label, ...more }); // prettier-ignore
const langs = (label: string, more: Partial<Extract<Shape, { t: 'langs' }>> = {}): Shape => ({ t: 'langs', label, ...more }); // prettier-ignore
const topic = text('Topic', { must: true, hint: 'Small letters, such as greetings or food' });
const said: Fields = {
  text: text('In the language', { must: true, target: true }),
  mean: langs('Meaning', { must: true }),
};
const quiz = (label: string): Shape => ({
  t: 'list',
  label,
  one: 'question',
  fields: {
    q: langs('Question', { must: true }),
    opts: { t: 'answers', label: 'Answers' },
    why: langs('Why, shown after the answer'),
  },
});
const also: Shape = { t: 'lines', label: 'Also right', hint: 'Other ways that count as right, one on each line' }; // prettier-ignore

export const SHAPES: Record<LuKind, Fields> = {
  word: {
    text: text('Word', { must: true, target: true }),
    type: { t: 'pick', label: 'Type', must: true, of: pick('noun', 'verb', 'adjective', 'adverb', 'pronoun', 'number', 'question word', 'preposition', 'conjunction', 'article', 'phrase', 'letter') }, // prettier-ignore
    mean: langs('Meaning', { must: true }),
    topic,
    gender: { t: 'pick', label: 'Gender', of: { m: 'Masculine', f: 'Feminine', n: 'Neuter', mf: 'Both' } },
    ipa: text('Phonetic spelling (IPA)'),
    tone: { t: 'pick', label: 'Tone', of: TONE },
    sound: langs('Roughly how it sounds', {
      hint: 'In letters the learner can read. A help beside the voice.',
    }),
    when: langs('When to use it', { area: true }),
    example: { t: 'obj', label: 'Example sentence', fields: said },
    also,
  },
  sentence: {
    text: text('Sentence', { must: true, target: true }),
    topic,
    mean: langs('Meaning', { must: true }),
    sound: langs('Roughly how it sounds'),
    tone: { t: 'pick', label: 'Tone', of: TONE },
    also,
  },
  grammar: {
    title: langs('Title', { must: true }),
    text: langs('Explanation', { must: true, area: true }),
    parts: {
      t: 'list',
      label: 'Parts',
      one: 'part',
      fields: {
        title: langs('Title', { must: true }),
        text: langs('Explanation', { area: true }),
        examples: { t: 'list', label: 'Examples', one: 'example', fields: said },
      },
    },
    watch: langs('Watch out', { area: true }),
    quiz: quiz('Questions'),
  },
  talk: {
    title: langs('Title', { must: true }),
    scene: langs('Where it happens', { must: true }),
    topic,
    art: { t: 'pick', label: 'Picture', of: ART },
    roles: { t: 'pair', label: 'Who speaks', names: ['The app', 'The learner'] },
    lines: {
      t: 'list',
      label: 'Lines',
      one: 'line',
      hint: 'At least four',
      fields: {
        who: { t: 'pick', label: 'Speaker', must: true, num: true, of: { 0: 'The app', 1: 'The learner' } },
        ...said,
        not: text('Real language, but wrong here', { must: true, target: true }),
      },
    },
  },
  reading: {
    title: langs('Title', { must: true }),
    topic,
    lines: { t: 'list', label: 'Lines', one: 'line', fields: { who: text('Speaker'), ...said } },
    quiz: quiz('Questions'),
  },
  lab: {
    mean: langs('What somebody wants to say', { must: true }),
    ways: {
      t: 'list',
      label: 'Ways to say it',
      one: 'way',
      fields: {
        text: text('In the language', { must: true, target: true }),
        tone: { t: 'pick', label: 'Tone', must: true, of: TONE },
        note: langs('When people say it so', { must: true }),
      },
    },
    note: langs('Good to know'),
  },
  lesson: {
    title: langs('Title', { must: true }),
    aim: langs('What the learner can do afterwards', { must: true }),
    art: { t: 'pick', label: 'Picture', of: ART },
    test: { t: 'yes', label: 'This is a test', hint: 'It asks about everything since the last test and teaches nothing new' }, // prettier-ignore
    words: { t: 'keys', label: 'Words', kind: 'word', hint: 'At least 3, unless it is a test' },
    sentences: { t: 'keys', label: 'Sentences', kind: 'sentence', hint: 'At least 2, unless it is a test' },
    grammar: { t: 'key', label: 'Grammar topic', kind: 'grammar' },
    talk: { t: 'key', label: 'Conversation', kind: 'talk' },
    reading: { t: 'key', label: 'Reading', kind: 'reading' },
  },
  course: {
    title: langs('Title', { must: true }),
    aim: langs('What the learner can do afterwards', { must: true }),
    units: {
      t: 'list',
      label: 'Units',
      one: 'unit',
      fields: {
        title: langs('Title', { must: true }),
        lessons: { t: 'keys', label: 'Lessons, in this order', kind: 'lesson' },
      },
    },
  },
};

type Value = Record<string, unknown>;
const blank = (v: unknown): boolean =>
  v === undefined ||
  v === null ||
  v === '' ||
  (Array.isArray(v) ? !v.length : typeof v === 'object' && !Object.keys(v as object).length);

/** What the form holds, without the fields left empty: an example nobody wrote is no example. */
export function tidy(fields: Fields, data: Value): Value {
  const out: Value = {};
  for (const [k, s] of Object.entries(fields)) {
    let v = data[k];
    if (s.t === 'text' && typeof v === 'string') v = v.trim();
    else if (s.t === 'langs' && v) v = Object.fromEntries(Object.entries(v as Record<string, string>).flatMap(([l, x]) => (x.trim() ? [[l, x.trim()]] : []))); // prettier-ignore
    else if (s.t === 'keys' || s.t === 'lines') v = ((v as string[] | undefined) ?? []).map((x) => x.trim()).filter(Boolean); // prettier-ignore
    else if (s.t === 'obj' && v) v = tidy(s.fields, v as Value);
    else if (s.t === 'list') v = ((v as Value[] | undefined) ?? []).map((x) => tidy(s.fields, x)).filter((x) => !blank(x)); // prettier-ignore
    if (s.t === 'answers') {
      out[k] = v ?? [];
      out.right = data.right ?? 0;
    } else if (!blank(v)) out[k] = v;
  }
  return out;
}

export const kindName = (k: LuKind) => cap(LU_KIND_ONE[k]);
