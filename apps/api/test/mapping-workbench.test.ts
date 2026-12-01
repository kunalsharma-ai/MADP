import { describe, expect, it } from 'vitest';
import { norm, suggest, topicOf, words } from '../src/registry/workbench.js';

const attrs = [
  { key: 'lifestyle.owns_car', label: 'Owns a car', description: 'Whether the member owns a car.' },
  {
    key: 'demographics.gender',
    label: 'Gender (self-reported)',
    description: 'Voluntarily provided gender.',
  },
  { key: 'household.personal_income_band', label: 'Personal income band', description: '' },
  { key: 'patient.smoking', label: 'Smoking status', description: '' },
];

describe('mapping workbench rules', () => {
  it('keeps meaningful words and folds simple plurals', () => {
    expect(words('Which of the following CARS do you own?')).toEqual(['car']);
    expect(words('Business class')).toEqual(['business', 'class']);
  });

  it('suggests by shared words, best first, and never more than the limit', () => {
    const s = suggest(
      { sourceQuestionId: 'automobile3', label: 'Do you own a car?', suggestedAttributeKey: null },
      attrs,
    );
    expect(s[0]).toMatchObject({ key: 'lifestyle.owns_car', why: 'shared words in the wording' });
    expect(s[0]!.score).toBeGreaterThanOrEqual(40);
    expect(s.length).toBeLessThanOrEqual(3);
  });

  it('treats the same key and the import suggestion as near-certain', () => {
    expect(
      suggest({ sourceQuestionId: 'gender', label: 'You are', suggestedAttributeKey: null }, attrs)[0],
    ).toEqual({
      key: 'demographics.gender',
      score: 90,
      why: 'same key',
    });
    expect(
      suggest(
        {
          sourceQuestionId: 'smoke',
          label: 'Do you currently smoke?',
          suggestedAttributeKey: 'patient.smoking',
        },
        attrs,
      )[0],
    ).toEqual({ key: 'patient.smoking', score: 95, why: 'suggested when it was imported' });
  });

  it('does not suggest from a lone shared key word', () => {
    const s = suggest(
      {
        sourceQuestionId: 'beauty-personal-care8',
        label: 'What SPF level do you usually purchase?',
        suggestedAttributeKey: null,
      },
      attrs,
    );
    expect(s).toEqual([]);
  });

  it('files questions by their key without the number', () => {
    expect(topicOf('automobile12')).toBe('automobile');
    expect(topicOf('beauty-personal-care8')).toBe('beauty-personal-care');
    expect(topicOf('q_7')).toBe('q');
    expect(topicOf('42')).toBe('other');
    expect(norm('  Two   Wheeler ')).toBe('two wheeler');
  });
});
