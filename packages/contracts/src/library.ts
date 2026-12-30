import { z } from 'zod';

/**
 * Digital Library Management (Kunal, 29 Dec 2026): the free e-books, comics and children's stories members read in
 * SampConnect, run from MADP. SampConnect keeps the books, the files and the readers' notes (its
 * docs/learning-hub.md → Digital library) and checks every value again; MADP decides who may do what.
 */

// ─── words for the screens ──────────────────────────────────────────────────

export const LIBRARY_STATES = {
  waiting: 'Being fetched',
  draft: 'Draft',
  review: 'Waiting for approval',
  scheduled: 'Scheduled',
  published: 'Published',
  hidden: 'Unpublished',
  archived: 'Archived',
  removed: 'Removed',
  failed: 'Did not pass the checks',
} as const;
export type LibraryState = keyof typeof LIBRARY_STATES;
export const LIBRARY_RATINGS = {
  all: 'Suitable for everybody',
  guide: 'Parents may want to look first',
  '12': 'From 12 years',
  '16': 'From 16 years',
} as const;
export const LIBRARY_LEVELS = { easy: 'Easy', medium: 'Medium', hard: 'Advanced' } as const;
export const LIBRARY_FORMS = {
  text: 'E-book',
  pages: 'Comic, picture book or PDF',
  link: 'On its own site',
} as const;
export type LibraryForm = keyof typeof LIBRARY_FORMS;
/** `keep`: the licence lets us hold the file and show it inside the app. The others can only be a link. */
export const LIBRARY_LICENCES = {
  pd: { name: 'Public domain', keep: true },
  cc0: { name: 'CC0 (public domain)', keep: true },
  'cc-by': { name: 'CC BY', keep: true },
  'cc-by-sa': { name: 'CC BY-SA', keep: true },
  'cc-by-nd': { name: 'CC BY-ND', keep: true },
  'cc-by-nc': { name: 'CC BY-NC', keep: false },
  'cc-by-nc-sa': { name: 'CC BY-NC-SA', keep: false },
  'cc-by-nc-nd': { name: 'CC BY-NC-ND', keep: false },
  open: { name: 'Free licence of its publisher', keep: false },
  owner: { name: 'Ours, or with the rights holder’s permission', keep: true },
} as const;
export type LibraryLicence = keyof typeof LIBRARY_LICENCES;

/** Every field of the one upload template, in its order. */
export const LIBRARY_FIELDS = {
  title: 'Book Title',
  subtitle: 'Subtitle',
  authors: 'Author',
  publisher: 'Publisher',
  lang: 'Language',
  country: 'Country of Origin',
  genre: 'Genre',
  sub: 'Subcategory',
  text: 'Description',
  cover: 'Cover Image',
  file: 'Book File',
  year: 'Publication Date',
  edition: 'Edition',
  isbn: 'ISBN',
  age: 'Reading Age',
  rating: 'Content Rating',
  licence: 'Copyright/Licensing Status',
  source: 'Source/Rights Holder',
  permission: 'Publication Permission',
  featured: 'Featured Book',
  state: 'Publication Status',
} as const;
export type LibraryField = keyof typeof LIBRARY_FIELDS;
const FieldId = z.enum(Object.keys(LIBRARY_FIELDS) as [LibraryField, ...LibraryField[]]);
/** Without these nothing can be published, whatever the template says. */
export const LIBRARY_ALWAYS: readonly LibraryField[] = [
  'title',
  'lang',
  'genre',
  'file',
  'licence',
  'source',
  'state',
];

/** How the covers and tiles of a genre are drawn: like one of the genres that come with the app. */
export const LIBRARY_LOOKS = {
  classics: 'Classic Novels',
  fiction: 'Stories & Fiction',
  mystery: 'Mystery & Detective',
  adventure: 'Adventure',
  fantasy: 'Fantasy & Science Fiction',
  poetry: 'Poetry & Drama',
  children: 'Children & Young Readers',
  folktales: 'Folk Tales & Fables',
  mythology: 'Epics & Mythology',
  comics: 'Comics & Graphic Stories',
  biography: 'Biographies',
  history: 'History',
  geography: 'Geography & Travel',
  culture: 'Society & Culture',
  philosophy: 'Philosophy & Spirituality',
  psychology: 'Psychology',
  growth: 'Personal Development',
  business: 'Business & Management',
  science: 'Science',
  environment: 'Environment & Nature',
  health: 'Medicine & Health',
  education: 'Education & Learning',
  language: 'Language Learning',
  reference: 'Reference & Knowledge',
  arts: 'Arts & Music',
  hobbies: 'Cooking, Craft & Hobbies',
} as const;

// ─── ids ────────────────────────────────────────────────────────────────────

export const LibraryBookId = z.string().regex(/^[A-Za-z0-9._~-]{1,80}$/, 'an id');
const GenreId = z.string().regex(/^[a-z0-9-]{2,40}$/, 'Use small letters, digits and -');
const LangId = z.string().regex(/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i, 'A language code such as hi or bho');
const Name = z.string().trim().min(2).max(60);
export const LIBRARY_BULK_MOST = 200;
/** Every request with a file in it stays under this, so no server in between refuses it. */
export const LIBRARY_PIECE_BYTES = 900_000;
export const LIBRARY_FILE_BYTES = 40_000_000;
export const LIBRARY_PAGES_MOST = 600;

// ─── books ──────────────────────────────────────────────────────────────────

export const LibraryBookInput = z
  .object({
    title: z.string().trim().min(1, 'A title is needed').max(300),
    subtitle: z.string().trim().max(300),
    authors: z.array(z.string().trim().min(1).max(160)).max(12),
    publisher: z.string().trim().max(160),
    lang: LangId,
    country: z.union([z.literal(''), z.string().regex(/^[A-Z]{2}$/, 'Two letters, such as IN')]),
    genres: z.array(GenreId).min(1, 'Choose a genre').max(6),
    text: z.string().trim().max(600),
    year: z.number().int().min(-3000).max(2200).nullable(),
    edition: z.string().trim().max(120),
    isbn: z.string().trim().max(20),
    age: z.string().max(40),
    level: z.enum(['easy', 'medium', 'hard']).nullable(),
    rating: z.enum(['all', 'guide', '12', '16']),
    licence: z.enum(Object.keys(LIBRARY_LICENCES) as [LibraryLicence, ...LibraryLicence[]]),
    source: z.object({ name: z.string().trim().max(160), url: z.string().trim().max(500) }).strict(),
    credit: z.string().trim().max(600),
    holder: z.string().trim().max(200),
    permission: z.string().trim().max(600),
    featured: z.boolean(),
  })
  .partial()
  .strict();
export type LibraryBookInput = z.infer<typeof LibraryBookInput>;
export const LibraryAdd = z.object({ book: LibraryBookInput, again: z.boolean().default(false) }).strict();
export const LibraryBulk = z
  .object({
    /** Checked row by row on the other side, so one wrong row does not stop the sheet. */
    books: z.array(z.record(z.string(), z.unknown())).min(1).max(LIBRARY_BULK_MOST),
    dry: z.boolean().default(true),
  })
  .strict();
export interface LibraryBulkRow {
  row: number;
  title: string;
  errors: string[];
  missing: string[];
  twin: { id: string; title: string } | null;
  id: string | null;
}
export interface LibraryBulkResult {
  rows: LibraryBulkRow[];
  added: number;
}

/** The steps of a book, split by the right that each needs. */
export const LIBRARY_STEPS = {
  submit: ['review', 'draft'],
  publish: ['published', 'scheduled', 'hidden'],
  remove: ['archived', 'removed'],
} as const;
export type LibraryStep = keyof typeof LIBRARY_STEPS;
export type LibraryMove = (typeof LIBRARY_STEPS)[LibraryStep][number];
export const LIBRARY_MOVES: Record<LibraryMove, string> = {
  published: 'Publish now',
  scheduled: 'Publish later',
  review: 'Send for approval',
  draft: 'Back to draft',
  hidden: 'Unpublish',
  archived: 'Archive',
  removed: 'Remove',
};
/** From where each step can be taken; SampConnect has the last word. */
export const LIBRARY_FROM: Record<LibraryMove, readonly LibraryState[]> = {
  published: ['draft', 'review', 'scheduled', 'hidden', 'archived'],
  scheduled: ['draft', 'review', 'scheduled', 'hidden'],
  review: ['draft', 'hidden', 'failed'],
  draft: ['review', 'scheduled', 'hidden', 'archived', 'removed', 'failed'],
  hidden: ['published', 'scheduled'],
  archived: ['draft', 'review', 'published', 'hidden', 'failed'],
  removed: ['draft', 'review', 'scheduled', 'published', 'hidden', 'archived', 'failed'],
};
export const stepOf = (to: LibraryMove): LibraryStep =>
  (Object.keys(LIBRARY_STEPS) as LibraryStep[]).find((s) =>
    (LIBRARY_STEPS[s] as readonly string[]).includes(to),
  )!;
export const LibraryMoveBody = z
  .object({
    ids: z.array(LibraryBookId).min(1).max(LIBRARY_BULK_MOST),
    to: z.enum(Object.keys(LIBRARY_MOVES) as [LibraryMove, ...LibraryMove[]]),
    at: z.iso.datetime({ offset: true }).optional(),
    note: z.string().trim().max(300).default(''),
  })
  .strict()
  .refine((m) => m.to !== 'scheduled' || m.at, { message: 'Choose a day and a time' })
  .refine((m) => m.to !== 'removed' || m.note.length >= 5, { message: 'Say why, in a few words' });
export type LibraryMoveBody = z.infer<typeof LibraryMoveBody>;
export interface LibraryMoved {
  moved: string[];
  stayed: { id: string; title: string; why: string[] }[];
}

const One = z.literal('yes').optional();
export const LibraryBooksQuery = z
  .object({
    q: z.string().trim().max(120).optional(),
    state: z.enum(Object.keys(LIBRARY_STATES) as [LibraryState, ...LibraryState[]]).optional(),
    lang: LangId.optional(),
    genre: GenreId.optional(),
    age: GenreId.optional(),
    form: z.enum(['text', 'pages', 'link']).optional(),
    licence: z.string().max(20).optional(),
    featured: One,
    reported: One,
    sort: z.enum(['new', 'read', 'title', 'changed']).default('new'),
    page: z.coerce.number().int().min(0).max(5000).default(0),
    size: z.coerce.number().int().min(10).max(100).default(25),
  })
  .strict();
export type LibraryBooksQuery = z.infer<typeof LibraryBooksQuery>;

export interface LibraryRow extends Required<LibraryBookInput> {
  id: string;
  form: LibraryForm;
  /** Id of its own cover; without one the app draws a cover. */
  cover: string | null;
  coverOwn: boolean;
  look: string;
  state: LibraryState;
  /** Why it did not pass, or what the last admin wrote. */
  note: string;
  /** What is still needed before it can be published. */
  missing: string[];
  readers: number;
  openReports: number;
  /** False when the site of a linked book no longer answers. */
  linkOk: boolean;
  words: number;
  parts: number;
  publishAt: string | null;
  addedAt: string;
  createdAt: string;
  changedAt: string;
  by: string;
}
export interface LibraryList {
  items: LibraryRow[];
  total: number;
}
export interface LibraryReport {
  id: string;
  book: string;
  title: string;
  text: string;
  open: boolean;
  note: string;
  createdAt: string;
}
export const LibraryReportAnswer = z
  .object({ open: z.boolean(), note: z.string().trim().max(500).default('') })
  .strict();
export interface LibraryLogRow {
  id: string;
  at: string;
  by: string;
  action: string;
  book: string | null;
  title: string;
  detail: string;
}
export interface LibraryLog {
  items: LibraryLogRow[];
  total: number;
}
export interface LibraryBookPage extends LibraryRow {
  /**
   * `aid`: something was written for the end of this chapter. `pictures`: shown between its paragraphs; `waiting`: the
   * team should look at them first. An older SampConnect says none of this.
   */
  contents: {
    n: number;
    title: string;
    words: number;
    aid?: boolean;
    pictures?: number;
    waiting?: number;
  }[];
  /** Cards with the book's own lines, names and dates between its paragraphs. */
  cards?: boolean;
  pages: { id: string; w: number; h: number }[];
  reports: LibraryReport[];
  log: LibraryLogRow[];
}
export interface LibraryPart {
  n: number;
  title: string;
  /** Every second string of `s` is in italics. */
  blocks: { t: 'h' | 'p' | 'q' | 'v' | 'r'; s: string[] }[];
  aid?: LibraryAid | null;
  /** Missing: this SampConnect can't show pictures between the paragraphs yet. */
  art?: LibraryPicture[];
}
/** Pictures between the paragraphs of a book. The same words and limits as in SampConnect. */
export const LIBRARY_PICTURE_KINDS = {
  drawing: 'Drawing from the book',
  photo: 'Matched by name',
  picture: 'Picture of the team',
  diagram: 'Diagram of the team',
} as const;
export const LIBRARY_PICTURE_STATES = { on: 'Shown', off: 'Hidden', wait: 'Please check' } as const;
export const LIBRARY_PICTURE_LICENCES = ['owner', 'pd', 'cc0', 'cc-by', 'cc-by-sa'] as const;
export interface LibraryPicture {
  id: string;
  pic: string;
  kind: keyof typeof LIBRARY_PICTURE_KINDS;
  state: keyof typeof LIBRARY_PICTURE_STATES;
  /** It stands after the paragraph with this number; -1: before the first one. */
  after: number;
  w: number;
  h: number;
  alt: string;
  caption: string;
  credit: string;
  licence: string;
  link: string;
  /** Why it is here, or why somebody should look at it. */
  why: string;
}
const PictureAfter = z.number().int().min(-1).max(20_000);
const PictureAlt = z.string().trim().min(3, 'Say in a few words what it shows').max(300);
export const LibraryPictureAdd = z
  .object({
    pic: z.uuid(),
    kind: z.enum(['picture', 'diagram']),
    after: PictureAfter,
    alt: PictureAlt,
    caption: z.string().trim().max(300).default(''),
    credit: z.string().trim().min(2, 'Say who made it').max(200),
    licence: z.enum(LIBRARY_PICTURE_LICENCES),
    link: z.union([z.literal(''), z.url({ protocol: /^https$/ })]).default(''),
    /** Id of the picture it takes the place of. */
    instead: z.string().min(1).max(80).optional(),
  })
  .strict();
export type LibraryPictureAdd = z.infer<typeof LibraryPictureAdd>;
export const LibraryPictureEdit = z
  .object({
    state: z.enum(['on', 'off']),
    after: PictureAfter,
    alt: PictureAlt,
    caption: z.string().trim().max(300),
  })
  .partial()
  .strict();
export type LibraryPictureEdit = z.infer<typeof LibraryPictureEdit>;
/** Shown after a chapter: key points, words worth knowing and one question. The same limits as in SampConnect. */
export const LIBRARY_AID_MOST = 8;
export const LibraryAid = z
  .object({
    points: z.array(z.string().trim().min(1).max(300)).max(LIBRARY_AID_MOST).default([]),
    words: z
      .array(
        z
          .object({ word: z.string().trim().min(1).max(80), means: z.string().trim().min(1).max(300) })
          .strict(),
      )
      .max(LIBRARY_AID_MOST)
      .default([]),
    question: z.string().trim().max(300).default(''),
  })
  .strict();
export type LibraryAid = z.infer<typeof LibraryAid>;
/** What a file said about itself, to fill the form with. */
export interface LibraryFileRead {
  book: LibraryBookPage;
  about: { title: string; authors: string[]; lang: string };
}
export const LibraryPagesDone = z
  .object({
    set: z.string().regex(/^[\w-]{6,50}$/),
    count: z.number().int().min(1).max(LIBRARY_PAGES_MOST),
    /** In how many pieces the words of the pages were sent, as the set `<set>-words`. */
    pieces: z.number().int().min(0).max(200).default(0),
  })
  .strict();

// ─── languages, genres, age groups, collections and the template ────────────

export const LIBRARY_SHELF_KINDS = ['langs', 'genres', 'ages'] as const;
export type LibraryShelfKind = (typeof LIBRARY_SHELF_KINDS)[number];
export const LibraryLangSave = z
  .object({
    own: z.string().trim().min(1).max(60),
    name: Name,
    rtl: z.boolean().default(false),
    region: z.enum(['india', 'world']).default('world'),
    on: z.boolean().default(true),
  })
  .strict();
export const LibraryGenreSave = z
  .object({
    name: Name,
    parent: GenreId.nullable().default(null),
    look: z
      .string()
      .regex(/^[a-z]{2,20}$/)
      .default('fiction'),
    on: z.boolean().default(true),
  })
  .strict();
export const LibraryAgeSave = z.object({ name: Name, on: z.boolean().default(true) }).strict();
export interface LibraryLang extends z.infer<typeof LibraryLangSave> {
  id: string;
}
export interface LibraryGenre extends z.infer<typeof LibraryGenreSave> {
  id: string;
}
export interface LibraryAge extends z.infer<typeof LibraryAgeSave> {
  id: string;
}

export const LIBRARY_SHELF_LOOKS = {
  shelf: 'A plain shelf',
  langs: 'One card for each language',
  comics: 'Comics: bright, with pages',
  kids: 'Children: playful colours',
  heritage: 'Heritage: gold and red',
} as const;
export type LibraryShelfLook = keyof typeof LIBRARY_SHELF_LOOKS;
export const LibraryCollection = z
  .object({
    id: GenreId,
    name: Name,
    text: z.string().trim().max(160).default(''),
    art: z
      .string()
      .regex(/^[a-z0-9]{2,20}$/)
      .default('books'),
    /** Chosen one by one, in this order; or, when empty, by the rules below. */
    books: z.array(LibraryBookId).max(60).default([]),
    genre: GenreId.nullable().default(null),
    genres: z.array(GenreId).max(20).default([]),
    words: z.string().trim().max(80).default(''),
    langs: z.array(LangId).max(60).default([]),
    region: z.enum(['', 'india', 'world']).default(''),
    ages: z.array(GenreId).max(20).default([]),
    form: z.enum(['', 'text', 'pages']).default(''),
    look: z
      .enum(Object.keys(LIBRARY_SHELF_LOOKS) as [LibraryShelfLook, ...LibraryShelfLook[]])
      .default('shelf'),
    /** A row of its own on the E-Books home page. */
    home: z.boolean().default(false),
    on: z.boolean().default(true),
  })
  .strict();
export type LibraryCollection = z.infer<typeof LibraryCollection>;
export const LIBRARY_COLLECTIONS_MOST = 40;

export const LibraryTemplate = z
  .object({
    must: z.array(FieldId).max(30),
    off: z.array(FieldId).max(30),
    start: z
      .object({
        lang: LangId,
        genre: GenreId,
        publisher: z.string().trim().max(160),
        country: z.string().regex(/^[A-Z]{2}$/),
        age: GenreId,
      })
      .partial()
      .strict(),
  })
  .strict();
export type LibraryTemplate = z.infer<typeof LibraryTemplate>;
export const libraryMust = (t: LibraryTemplate, f: LibraryField) =>
  LIBRARY_ALWAYS.includes(f) || (t.must.includes(f) && !t.off.includes(f));

/** The dashboard, and everything the forms need. */
export interface LibraryDesk {
  total: number;
  states: Partial<Record<LibraryState, number>>;
  langs: (LibraryLang & { n: number })[];
  genres: (LibraryGenre & { n: number })[];
  ages: (LibraryAge & { n: number })[];
  collections: LibraryCollection[];
  template: LibraryTemplate;
  forms: Partial<Record<LibraryForm, number>>;
  recent: LibraryRow[];
  mostRead: LibraryRow[];
  openReports: number;
  broken: number;
}

// ─── a spreadsheet of books ─────────────────────────────────────────────────

/** Columns of the sheet and the other names people give them. */
export const LIBRARY_COLUMNS: Record<string, { label: string; also: string[]; example: string }> = {
  title: { label: 'Book Title', also: ['title', 'name', 'book'], example: 'पंच परमेश्वर' },
  subtitle: { label: 'Subtitle', also: ['english title'], example: 'Panch Parmeshwar' },
  authors: {
    label: 'Author',
    also: ['authors', 'writer', 'writers'],
    example: 'Munshi Premchand; Second Author',
  },
  publisher: { label: 'Publisher', also: ['publication'], example: '' },
  lang: { label: 'Language', also: ['lang', 'language code'], example: 'Hindi' },
  country: { label: 'Country of Origin', also: ['country'], example: 'IN' },
  genre: { label: 'Genre', also: ['category', 'genres'], example: 'Stories & Fiction' },
  sub: { label: 'Subcategory', also: ['subgenre', 'sub genre', 'sub category'], example: '' },
  text: {
    label: 'Description',
    also: ['about', 'summary'],
    example: 'Two friends, one judge’s chair and a fair answer.',
  },
  year: { label: 'Publication Date', also: ['year', 'published', 'publication year'], example: '1916' },
  edition: { label: 'Edition', also: [], example: '' },
  isbn: { label: 'ISBN', also: ['isbn13', 'isbn10'], example: '' },
  age: { label: 'Reading Age', also: ['age', 'age group'], example: 'Everybody' },
  level: { label: 'Reading Level', also: ['level', 'difficulty'], example: 'Easy' },
  rating: { label: 'Content Rating', also: ['rating'], example: 'Suitable for everybody' },
  licence: {
    label: 'Copyright/Licensing Status',
    also: ['licence', 'license', 'copyright'],
    example: 'Public domain',
  },
  source: { label: 'Source/Rights Holder', also: ['source', 'source name'], example: 'Wikisource' },
  url: {
    label: 'Source Address',
    also: ['url', 'link', 'source url'],
    example: 'https://hi.wikisource.org/wiki/…',
  },
  credit: { label: 'Credit Line', also: ['credit', 'translator', 'illustrator'], example: '' },
  holder: { label: 'Rights Holder', also: ['holder', 'copyright holder'], example: '' },
  permission: { label: 'Publication Permission', also: ['permission'], example: '' },
  featured: { label: 'Featured Book', also: ['featured'], example: 'No' },
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\s_\-()/.,’']+/g, '');
type Shelves = Pick<LibraryDesk, 'langs' | 'genres' | 'ages'>;

/** Which column of a sheet each field is in, by its heading. */
export function libraryColumns(head: readonly string[]): Record<string, number> {
  const at: Record<string, number> = {};
  for (const [key, c] of Object.entries(LIBRARY_COLUMNS)) {
    const names = [c.label, key, ...c.also].map(norm);
    const i = head.findIndex((h) => names.includes(norm(h.replace(/\*/g, ''))));
    if (i >= 0) at[key] = i;
  }
  return at;
}

/**
 * One row of a sheet as a book. Languages, genres and the rest are written as people say them ("Hindi", "हिन्दी",
 * "hi"); a word nobody knows is passed on as it is, so the check on the other side names it.
 */
export function libraryFromRow(
  cells: readonly string[],
  at: Record<string, number>,
  desk: Shelves,
  start: LibraryBookInput = {},
): Record<string, unknown> {
  const get = (k: string) => (at[k] === undefined ? '' : (cells[at[k]] ?? '').trim());
  const byName = (list: readonly { id: string; name: string; own?: string }[], v: string) =>
    list.find((x) => [x.id, x.name, x.own ?? ''].some((n) => n && norm(n) === norm(v)))?.id ?? v;
  const pick = (names: Record<string, string>, v: string) =>
    Object.entries(names).find(([id, n]) => norm(id) === norm(v) || norm(n) === norm(v))?.[0] ?? v;
  const many = (v: string) =>
    v
      .split(/[;|]/)
      .map((x) => x.trim())
      .filter(Boolean);
  const out: Record<string, unknown> = { ...start };
  for (const k of [
    'title',
    'subtitle',
    'publisher',
    'text',
    'edition',
    'isbn',
    'credit',
    'holder',
    'permission',
  ])
    if (get(k)) out[k] = get(k);
  if (get('authors')) out.authors = many(get('authors'));
  if (get('lang')) out.lang = byName(desk.langs, get('lang'));
  if (get('country')) out.country = get('country').toUpperCase();
  const genres = [...many(get('genre')), ...many(get('sub'))].map((g) => byName(desk.genres, g));
  if (genres.length) out.genres = [...new Set(genres)];
  const year = /-?\d{1,4}(?!\d)/.exec(get('year').replace(/^\d{1,2}[/.-]\d{1,2}[/.-](?=\d{4})/, ''))?.[0];
  if (year) out.year = Number(year);
  if (get('age')) out.age = byName(desk.ages, get('age'));
  if (get('level')) out.level = pick(LIBRARY_LEVELS, get('level'));
  if (get('rating')) out.rating = pick(LIBRARY_RATINGS, get('rating'));
  if (get('licence'))
    out.licence = pick(
      Object.fromEntries(Object.entries(LIBRARY_LICENCES).map(([id, l]) => [id, l.name])),
      get('licence'),
    );
  if (get('source') || get('url')) out.source = { name: get('source'), url: get('url') };
  if (get('featured')) out.featured = /^(yes|y|true|1|हाँ|haan)$/i.test(get('featured'));
  return out;
}
/** A short id from a name: "Indian Folk Tales" is indian-folk-tales. */
export const libraryId = (name: string) =>
  name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
