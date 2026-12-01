import { describe, expect, it } from 'vitest';
import { bankOverview, groupOf } from '../src/panel-admin/bank-overview.js';

describe('bankOverview', () => {
  const bank = {
    Profile: [
      { slug: 'automobile', category: 'b2c', pages: [['automobile0', 'automobile1'], ['automobile9']] },
    ],
    Question: [
      { name: 'automobile0', label: 'Do you own a vehicle', type: 'select', category: ['b2c', 'b2b'] },
      {
        name: 'automobile1',
        label: 'Which vehicles',
        type: 'multiselect',
        category: 'b2c',
        parent: 'automobile0',
      },
      {
        name: 'automobile9',
        label: 'Number of Convertibles',
        type: 'select',
        category: ['b2c'],
        parent: 'automobile1',
        translations: { hi: { label: 'कन्वर्टिबल' }, fr: { label: '' } },
      },
      {
        name: 'ghost',
        label: 'Points at nothing',
        type: 'radio',
        category: ['b2c'],
        parent: 'gone',
        isRequired: false,
      },
      { name: '', label: '', type: 'text', category: ['b2c'] },
    ],
    Option: [
      { question: 'automobile0', value: 'yes' },
      { question: 'automobile0', value: 'no' },
      { question: 'automobile1', value: 'car' },
      { question: 'automobile9', value: '1-2' },
      { question: 'automobile9', value: 'old', isActive: false },
    ],
  };
  const o = bankOverview(bank);
  const q = (n: string) => o.questions.find((x) => x.name === n)!;

  it('counts options, languages, profiles and the parent wording', () => {
    expect(q('automobile9')).toMatchObject({
      options: 1,
      langs: ['hi'],
      profiles: ['automobile (b2c)'],
      parentLabel: 'Which vehicles',
      group: 'automobile',
      required: true,
      issues: [],
    });
    expect(q('automobile1').category).toEqual(['b2c']);
  });

  it('flags problems', () => {
    expect(q('ghost').issues).toEqual(['no_options', 'missing_parent', 'not_in_profile']);
    expect(q('ghost').required).toBe(false);
    expect(q('').issues).toEqual(['no_key', 'no_wording']);
    expect(o.counts.byIssue).toMatchObject({ no_key: 1, no_options: 1, missing_parent: 1 });
    expect(o.counts.byType).toMatchObject({ select: 2, multiselect: 1, radio: 1, text: 1 });
    expect(o.counts.byCategory.b2c).toBe(5);
    expect(o.counts.languages).toEqual({ hi: 1 });
  });

  it('puts a question in a folder by subject or key', () => {
    expect(groupOf('automotive-mobility12', null)).toBe('automotive-mobility');
    expect(groupOf('air-travel-count', null)).toBe('air-travel-count');
    expect(groupOf('ac001', null)).toBe('ac');
    expect(groupOf('anything', 'Health')).toBe('health');
    expect(groupOf('123', null)).toBe('other');
  });
});
