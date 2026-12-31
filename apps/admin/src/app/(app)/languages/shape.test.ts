import { describe, expect, it } from 'vitest';
import { SHAPES, tidy } from './shape';

describe('the form of an entry', () => {
  it('leaves out what nobody filled in', () => {
    expect(
      tidy(SHAPES.word, {
        text: ' merci ',
        mean: { en: 'thank you', hi: ' ' },
        type: 'phrase',
        topic: 'greetings',
        ipa: '',
        example: { text: '', mean: { en: '' } },
        also: ['', ' merci bien '],
      }),
    ).toEqual({ text: 'merci', mean: { en: 'thank you' }, type: 'phrase', topic: 'greetings', also: ['merci bien'] }); // prettier-ignore
  });

  it('keeps the right answer, the first speaker and a test', () => {
    const q = { q: { en: 'Which?' }, opts: ['a', 'b'], right: 1 };
    expect(tidy(SHAPES.reading, { quiz: [q, {}] })).toMatchObject({ quiz: [q, { opts: [], right: 0 }] });
    expect(tidy(SHAPES.talk, { lines: [{ who: 0, text: 'Bonjour' }] })).toEqual({
      lines: [{ who: 0, text: 'Bonjour' }],
    });
    expect(tidy(SHAPES.lesson, { test: true, words: [''] })).toEqual({ test: true });
  });
});
