import { describe, expect, it } from 'vitest';
import {
  LIBRARY_COLUMNS,
  LIBRARY_FROM,
  LIBRARY_MOVES,
  LIBRARY_STEPS,
  LibraryBookInput,
  LibraryMoveBody,
  libraryColumns,
  libraryFromRow,
  libraryId,
  stepOf,
  type LibraryMove,
} from './library.js';

const desk = {
  langs: [
    { id: 'hi', name: 'Hindi', own: 'हिन्दी' },
    { id: 'pt', name: 'Portuguese', own: 'Português' },
  ],
  genres: [
    { id: 'fiction', name: 'Stories & Fiction' },
    { id: 'folk', name: 'Folk Tales' },
  ],
  ages: [{ id: 'kids', name: '6 to 9 years' }],
} as unknown as Parameters<typeof libraryFromRow>[2];

describe('a sheet of books', () => {
  it('finds its columns by any usual heading, with or without the star of a mandatory field', () => {
    expect(libraryColumns(['Author *', 'BOOK TITLE*', 'License', 'Something else'])).toMatchObject({
      authors: 0,
      title: 1,
      licence: 2,
    });
    const own = Object.values(LIBRARY_COLUMNS).map((c) => c.label);
    expect(Object.values(libraryColumns(own))).toEqual(own.map((_, i) => i));
  });

  it('reads the words people use', () => {
    const head = ['Title', 'Author', 'Language', 'Genre', 'Subcategory', 'Publication Date', 'Reading Age', 'Licence', 'Source', 'Featured', 'Country']; // prettier-ignore
    const row = ['पंच परमेश्वर', 'Premchand; Somebody', 'हिन्दी', 'stories & fiction', 'Folk tales', '31/07/1916', '6 to 9 years', 'Public domain', 'Wikisource', 'Yes', 'in']; // prettier-ignore
    const b = libraryFromRow(row, libraryColumns(head), desk);
    expect(b).toEqual({
      title: 'पंच परमेश्वर',
      authors: ['Premchand', 'Somebody'],
      lang: 'hi',
      genres: ['fiction', 'folk'],
      year: 1916,
      age: 'kids',
      licence: 'pd',
      source: { name: 'Wikisource', url: '' },
      featured: true,
      country: 'IN',
    });
    expect(LibraryBookInput.safeParse(b).success).toBe(true);
  });

  it('keeps a word nobody knows, so the check can name it, and fills empty cells from the start values', () => {
    const at = libraryColumns(['Title', 'Language', 'Genre']);
    expect(libraryFromRow(['A', 'Klingon', ''], at, desk, { genres: ['folk'] })).toEqual({
      title: 'A',
      lang: 'Klingon',
      genres: ['folk'],
    });
  });
});

describe('the steps of a book', () => {
  it('gives every step exactly one right', () => {
    const all = Object.values(LIBRARY_STEPS).flat();
    expect([...all].sort()).toEqual(Object.keys(LIBRARY_MOVES).sort());
    expect(Object.keys(LIBRARY_FROM).sort()).toEqual([...all].sort());
    expect((['review', 'published', 'removed'] as LibraryMove[]).map(stepOf)).toEqual([
      'submit',
      'publish',
      'remove',
    ]);
  });
  it('asks for the time of a later publication and for the reason of a removal', () => {
    const ok = (b: object) => LibraryMoveBody.safeParse({ ids: ['a'], ...b }).success;
    expect(ok({ to: 'published' })).toBe(true);
    expect(ok({ to: 'scheduled' })).toBe(false);
    expect(ok({ to: 'scheduled', at: '2027-01-01T09:00:00+05:30' })).toBe(true);
    expect(ok({ to: 'removed' })).toBe(false);
    expect(ok({ to: 'removed', note: 'Rights withdrawn' })).toBe(true);
  });
});

it('makes an id from a name', () => {
  expect(libraryId('Indian Folk Tales')).toBe('indian-folk-tales');
  expect(libraryId('  Séries & More! ')).toBe('se-ries-and-more');
});
