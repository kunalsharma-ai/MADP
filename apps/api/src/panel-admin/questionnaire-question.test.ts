import { describe, expect, it } from 'vitest';
import { liveRule } from '@madp/contracts';
import { QuestionnaireService } from './questionnaire.service.js';

type Build = (
  q: Record<string, unknown>,
  options: Record<string, unknown>[],
) => {
  options: { value: string; parentValue: string[] }[];
  optionsTotal?: number;
  parent: string | null;
  type: string;
};

describe('questionnaire builder: one question', () => {
  const svc = new QuestionnaireService({} as never, {} as never, {} as never) as unknown as {
    question: Build;
  };
  const build: Build = (q, options) => svc.question(q, options);

  it('keeps a sample of a 129k city list fast, with one option per state so its show logic reads the same', () => {
    const states = Array.from({ length: 36 }, (_, i) => `state-${i}`);
    const options = Array.from({ length: 129_338 }, (_, i) => ({
      question: 'city',
      value: `city-${i}`,
      label: `City ${i}`,
      parentValue: [states[i % states.length]],
      sortOrder: i,
    }));
    const t0 = Date.now();
    const q = build(
      { name: 'city', label: 'City', type: 'select', parent: 'state', category: ['b2c'] },
      options,
    );
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(q.optionsTotal).toBe(129_338);
    expect(q.options.length).toBeLessThan(1000);
    expect(new Set(q.options.map((o) => o.parentValue[0])).size).toBe(36);
    expect(liveRule(q as never)).toBe('dependent');
  });

  it('keeps a normal list whole', () => {
    const q = build({ name: 'gender', label: 'Gender', type: 'radio' }, [
      { value: 'm', label: 'Male', sortOrder: 2 },
      { value: 'f', label: 'Female', sortOrder: 1 },
    ]);
    expect(q.optionsTotal).toBeUndefined();
    expect(q.options.map((o) => o.value)).toEqual(['f', 'm']);
  });
});
