import { describe, expect, it } from 'vitest';
import { LU_PACK } from '@madp/contracts';
import { piecesOf, readPack, readSheet } from './language-files';

const all = { lang: 'fr', level: 'a1' as const, source: 'Demo sheet', licence: 'Own work' };

describe('files of Language Universe', () => {
  it('reads a course, and refuses another file', () => {
    expect(readPack(JSON.stringify({ format: LU_PACK, entries: [1] }))).toEqual({ languages: [], entries: [1] }); // prettier-ignore
    expect(() => readPack('{}')).toThrow('not a Language Universe file');
    expect(() => readPack('{')).toThrow('can’t be read');
  });

  it('turns a sheet into words and sentences', () => {
    const { entries } = readSheet(
      [
        ['kind', 'key', 'text', 'mean_en', 'mean_pt-BR', 'type', 'topic', 'example', 'example_en', 'also'],
        ['', 'thanks', 'merci', 'thank you', 'obrigado', 'phrase', 'greetings', 'Merci, Anne.', 'Thank you, Anne.', 'merci bien; mille mercis'], // prettier-ignore
        [
          'sentence',
          's.thanks',
          'Merci beaucoup.',
          'Thank you very much.',
          '',
          'phrase',
          'greetings',
          '',
          '',
          '',
        ],
      ],
      all,
    );
    expect(entries[0]).toEqual({
      ...all,
      kind: 'word',
      key: 'thanks',
      data: {
        text: 'merci',
        type: 'phrase',
        topic: 'greetings',
        mean: { en: 'thank you', 'pt-BR': 'obrigado' },
        example: { text: 'Merci, Anne.', mean: { en: 'Thank you, Anne.' } },
        also: ['merci bien', 'mille mercis'],
      },
    });
    // a sentence has no word type
    expect(entries[1]).toMatchObject({
      kind: 'sentence',
      data: { text: 'Merci beaucoup.', topic: 'greetings', mean: { en: 'Thank you very much.' } },
    });
    expect((entries[1] as { data: object }).data).not.toHaveProperty('type');
    expect(() => readSheet([['key', 'text', 'colour']], all)).toThrow('colour');
    expect(() => readSheet([['key']], all)).toThrow('text');
  });

  it('cuts a large file by number and by size, and loses nothing', () => {
    const list = Array.from({ length: 450 }, (_, i) => ({ i }));
    const p = piecesOf(list);
    expect(p.map((x) => [x.from, x.entries.length])).toEqual([[0, 200], [200, 200], [400, 50]]); // prettier-ignore
    const big = piecesOf(Array(5).fill('अ'.repeat(100)), 200, 700);
    expect(big.map((x) => x.entries.length)).toEqual([2, 2, 1]);
  });
});
