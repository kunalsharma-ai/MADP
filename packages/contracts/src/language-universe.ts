import { z } from 'zod';

/**
 * Language Universe (docs/LANGUAGE_UNIVERSE.md): the language courses of SampConnect's My Library, run from MADP.
 * SampConnect owns the entries and checks what each kind holds; here is only what MADP needs to pass a request on and
 * to draw the screens.
 */
const Code = z
  .string()
  .regex(/^[a-z]{2,3}(-[A-Z][A-Za-z]{1,3})?$/, 'Use a language code such as fr or pt-BR');
const Key = z
  .string()
  .max(60)
  .regex(/^[a-z0-9]+([.-][a-z0-9]+)*$/, 'Use small letters, digits, dots and dashes');
const LU_ID = /^[a-z]{2,3}(-[A-Z][A-Za-z]{1,3})?:[a-z]+:[a-z0-9.-]{1,60}$/;
export const LuId = z.string().regex(LU_ID, 'This is not an entry of Language Universe');
export const LuAudioId = z.string().regex(/^[a-f0-9]{24}$/);
export const LuCode = Code;

export const LU_KINDS = {
  course: 'Courses',
  lesson: 'Lessons',
  word: 'Words',
  sentence: 'Sentences',
  grammar: 'Grammar',
  talk: 'Conversations',
  reading: 'Readings',
  lab: 'Translation Lab',
} as const;
export type LuKind = keyof typeof LU_KINDS;
export const LU_KIND_ONE: Record<LuKind, string> = {
  course: 'course',
  lesson: 'lesson',
  word: 'word',
  sentence: 'sentence',
  grammar: 'grammar topic',
  talk: 'conversation',
  reading: 'reading',
  lab: 'translation',
};
export const LU_LEVELS = { a1: 'A1', a2: 'A2', b1: 'B1', b2: 'B2', c1: 'C1', c2: 'C2' } as const;
export type LuLevel = keyof typeof LU_LEVELS;
/** draft → review → approved → published; a published entry that is changed is a draft again, and members keep the old one. */
export const LU_STATES = {
  draft: 'Draft',
  review: 'Waiting for a check',
  approved: 'Approved',
  published: 'Published',
} as const;
export type LuState = keyof typeof LU_STATES;
export const LU_REGIONS = {
  india: 'India',
  europe: 'Europe',
  'middle-east': 'Middle East',
  asia: 'East and Southeast Asia',
  africa: 'Africa',
  more: 'More languages',
} as const;
/** SampConnect's own 3D pictures (its learning-covers.ts), for a language, a lesson or a conversation. */
export const LU_ART = [
  'ship',
  'chest',
  'island',
  'lighthouse',
  'anchor',
  'shipwheel',
  'compass',
  'globe',
  'scroll',
  'whale',
  'submarine',
  'balloon',
  'castle',
  'crown',
  'shield',
  'helmet',
  'cannon',
  'lamp',
  'wizardhat',
  'potion',
  'nightmoon',
  'candle',
  'lantern',
  'skull',
  'magnifier',
  'pipe',
  'key',
  'watch',
  'chart',
  'coins',
  'growcoin',
  'vault',
  'briefcase',
  'towers',
  'target',
  'megaphone',
  'chess',
  'stairs',
  'bulb',
  'headgears',
  'brain',
  'mountain',
  'rocket',
  'robot',
  'chip',
  'network',
  'laptop',
  'cloud',
  'servers',
  'lock',
  'aichip',
  'drone',
  'gears',
  'crane',
  'bridge',
  'factory',
  'train',
  'plane',
  'oilpump',
  'atom',
  'flask',
  'dna',
  'microscope',
  'telescope',
  'planet',
  'prism',
  'magnet',
  'solids',
  'pisign',
  'abacus',
  'stethoscope',
  'heartbeat',
  'pills',
  'tree',
  'leaf',
  'turbine',
  'wave',
  'bear',
  'rose',
  'books',
  'openbook',
  'gradcap',
  'blocks',
  'teddy',
  'carousel',
  'temple',
  'column',
  'scales',
  'gavel',
  'ballot',
  'dove',
  'mask',
  'palette',
  'violin',
  'note',
  'quill',
  'camera',
  'filmreel',
  'bubbles',
  'letters',
  'envelope',
  'teacup',
  'cards',
  'rabbit',
  'horse',
  'tiger',
  'moonstar',
  'chefpot',
  'wheat',
  'anvil',
  'pyramid',
  'pagoda',
  'tajdome',
  'lotus',
  'drum',
  'flagglobe',
  'pin',
  'bird',
  'fox',
  'windmill',
  'cabin',
  'gables',
  'gingerhouse',
  'gate',
  'frame',
  'storm',
  'coil',
  'cake',
  'butterfly',
  'elephant',
  'snowflake',
  'tent',
  'piano',
  'eiffel',
  'bigben',
  'tricolour',
  'dragon',
  'umbrella',
  'people',
  'puzzle',
  'virus',
  'drop',
  'solar',
  'battery',
  'recycle',
  'newspaper',
  'phone',
  'suitcase',
  'hourglass',
  'amphora',
  'ammonite',
  'sword',
  'rowboat',
  'sunrise',
  'zen',
  'tools',
  'dumbbell',
  'emerald',
  'rath',
  'shankh',
  'dhanush',
  'morpankh',
  'pothi',
] as const;
export const LU_VOICES = { native: 'Native speaker', computer: 'Computer voice' } as const;
export const LU_PAGE = 50;
export const LU_PACK = 'language-universe/1';
/** Entries SampConnect takes in one request, and how large that request may be. */
export const LU_IMPORT_MOST = 200;
export const LU_IMPORT_BYTES = 200 * 1024;
export const LU_AUDIO_BYTES = 900 * 1024;

const keys = <T extends string>(o: Record<T, unknown>) => Object.keys(o) as [T, ...T[]];
const Kind = z.enum(keys(LU_KINDS));
const Level = z.enum(keys(LU_LEVELS));

export const LuLanguageSave = z
  .object({
    code: Code,
    name: z.string().trim().min(2).max(60),
    native: z.string().trim().min(1).max(60),
    hello: z.string().trim().min(1).max(60),
    rtl: z.boolean(),
    region: z.enum(keys(LU_REGIONS)),
    voice: z.string().trim().min(2).max(30),
    script: z.string().trim().min(2).max(60),
    keys: z.string().trim().max(120),
    /** The picture on its card; SampConnect knows the names. */
    art: z.string().max(40).optional(),
    color: z.string().regex(/^#[0-9a-f]{6}$/, 'Use a colour such as #1746b8'),
    hidden: z.boolean(),
    order: z.number().int().min(0).max(999),
  })
  .strict();
export type LuLanguageSave = z.infer<typeof LuLanguageSave>;
export type LuLanguage = Required<LuLanguageSave>;

export const LuPolicy = z
  .object({
    /** Off: members don't see Language Universe at all. */
    on: z.boolean(),
    /** The browser's own speech recognition. In Chrome it sends the member's voice to Google. */
    speechCheck: z.boolean(),
  })
  .strict();
export type LuPolicy = z.infer<typeof LuPolicy>;

export const LuEntrySave = z
  .object({
    lang: Code,
    kind: Kind,
    key: Key,
    level: Level,
    /** What it says; SampConnect checks it kind by kind. */
    data: z.record(z.string().max(40), z.unknown()),
    source: z.string().trim().min(3, 'Say where it comes from').max(300),
    licence: z.string().trim().min(2, 'Say under which licence').max(120),
  })
  .strict();
export type LuEntrySave = z.infer<typeof LuEntrySave>;
/** The version that was open while editing, so nobody overwrites somebody else's change. */
export const LuVersion = z.object({ version: z.coerce.number().int().min(1).optional() });

export const LuEntriesQuery = z.object({
  lang: Code.optional(),
  kind: Kind.optional(),
  level: Level.optional(),
  state: z.enum(['all', ...keys(LU_STATES), 'changed', 'live', 'no-audio']).optional(),
  lesson: Key.optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(0).max(2000).default(0),
});
export type LuEntriesQuery = z.infer<typeof LuEntriesQuery>;

const Ids = z.array(LuId).min(1).max(500);
export const LuIdsBody = z.object({ ids: Ids }).strict();
/** Members see a language before it is checked, with the label Beta. */
export const LuBetaBody = z.object({ on: z.boolean() }).strict();
/** The checker's answer: it is right, or it goes back with a word on what is wrong. */
export const LuCheckBody = z
  .object({ ids: Ids, ok: z.boolean(), note: z.string().trim().max(500).default('') })
  .strict()
  .refine((b) => b.ok || b.note.length >= 3, { path: ['note'], error: 'Say what is wrong with it' });
export type LuCheckBody = z.infer<typeof LuCheckBody>;
export const LuImportBody = z
  .object({
    format: z.literal(LU_PACK, 'This is not a Language Universe file'),
    dry: z.boolean(),
    languages: z.array(z.unknown()).max(50).default([]),
    entries: z.array(z.unknown()).max(LU_IMPORT_MOST),
  })
  .strict();
export type LuImportBody = z.infer<typeof LuImportBody>;
export const LuExportBody = z.object({ lang: Code, kind: Kind.optional(), level: Level.optional() }).strict();
export type LuExportBody = z.infer<typeof LuExportBody>;
export const LuAudioAdd = z
  .object({
    entry: LuId,
    kind: z.enum(keys(LU_VOICES)),
    speaker: z.string().trim().min(2, 'Say who speaks').max(120),
    licence: z.string().trim().min(2, 'Say under which licence').max(120),
    source: z.string().trim().min(3, 'Say where it comes from').max(300),
  })
  .strict();
export type LuAudioAdd = z.infer<typeof LuAudioAdd>;
export const LuAudioCheck = z.object({ ok: z.boolean() }).strict();
export const LuReportAnswer = z
  .object({ open: z.boolean(), answer: z.string().trim().max(500).default('') })
  .strict();
export type LuReportAnswer = z.infer<typeof LuReportAnswer>;

// ─── what SampConnect answers ───────────────────────────────────────────────

export interface LuDeskLanguage extends LuLanguage {
  counts: Record<LuState | 'live' | 'changed', number>;
  kinds: Record<LuKind, number>;
  votes: number;
  learners: number;
  /** Entries of a course that comes with SampConnect and is not loaded yet. */
  prepared: number;
  /** Members see it before the check, labelled. A SampConnect from before this leaves it out. */
  beta?: boolean;
}
export interface LuDesk {
  policy: LuPolicy;
  languages: LuDeskLanguage[];
  /** Totals only. */
  learners: number;
  activeWeek: number;
  lessonsDone: number;
  openReports: number;
}
export interface LuEntryRow {
  id: string;
  lang: string;
  kind: LuKind;
  key: string;
  level: LuLevel;
  source: string;
  licence: string;
  state: LuState;
  live: boolean;
  changed: boolean;
  version: number;
  note: string;
  by: string;
  updatedAt: string;
  checkedBy: string | null;
  checkedAt: string | null;
  publishedBy: string | null;
  publishedAt: string | null;
  title: string;
  about: string;
  audio: number;
  native: boolean;
}
export interface LuEntryPage {
  items: LuEntryRow[];
  total: number;
}
export interface LuAudioRow {
  id: string;
  kind: keyof typeof LU_VOICES;
  speaker: string;
  licence: string;
  source: string;
  ok: boolean;
  by: string;
  checkedBy: string | null;
  at: string;
}
export interface LuEntry extends Omit<LuEntryRow, 'title' | 'about' | 'audio' | 'native'> {
  data: Record<string, unknown>;
  audio: LuAudioRow[];
  issues: { stop: boolean; text: string }[];
}
export interface LuDone {
  done: number;
  left: { id: string; why: string }[];
}
export interface LuImported {
  added: number;
  changed: number;
  same: number;
  wrong: { at: number; id: string; why: string }[];
}
export interface LuPack {
  format: typeof LU_PACK;
  languages: LuLanguage[];
  entries: LuEntrySave[];
}
export interface LuReport {
  id: string;
  entry: string;
  title: string;
  text: string;
  open: boolean;
  answer: string;
  at: string;
}
export interface LuHistoryRow {
  at: string;
  by: string;
  did: string;
  lang: string;
  text: string;
}
