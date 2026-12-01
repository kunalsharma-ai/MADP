import { describe, expect, it } from 'vitest';
import { advise, healthScore, maxAgeFor, metricValue } from './freshness-rules.js';

const base = { staleDays: 180, topics: [], leastAnswered: [], goals: [], lastSync: new Date() };

describe('freshness rules', () => {
  it('scores 100 when everyone is profiled, fresh and deep, and 0 with nobody', () => {
    expect(healthScore({ active: 10, withAnswers: 10, due: 0, deep: 10 })).toBe(100);
    expect(healthScore({ active: 10, withAnswers: 0, due: 0, deep: 0 })).toBe(0);
    // 35% profiled weight * 1 + 40% * 0.5 fresh + 25% * 0 deep
    expect(healthScore({ active: 10, withAnswers: 10, due: 5, deep: 0 })).toBe(55);
    expect(metricValue('profiled', { active: 10, withAnswers: 12, due: 0, deep: 0 })).toBe(100);
  });

  it('picks the panel rule over the all-panels rule over the default', () => {
    const rules = [
      { panel: '*', topic: 'income', maxAgeDays: 365 },
      { panel: 't2o', topic: 'income', maxAgeDays: 90 },
    ];
    expect(maxAgeFor('income', 't2o', rules, 180)).toBe(90);
    expect(maxAgeFor('income', 'mfr', rules, 180)).toBe(365);
    expect(maxAgeFor('cars', 'mfr', rules, 180)).toBe(180);
  });

  it('advises the worst first and says all fresh when nothing is wrong', () => {
    expect(advise({ active: 10, withAnswers: 10, due: 0, deep: 10 }, base)).toEqual([
      expect.objectContaining({ id: 'all_fresh', tone: 'good' }),
    ]);
    const a = advise(
      { active: 100, withAnswers: 50, due: 30, deep: 10 },
      {
        ...base,
        topics: [{ topic: 'automobile', questions: 3, answered: 40, stale: 30 }],
        goals: [{ metric: 'health', target: 90 }],
      },
    );
    expect(a.map((x) => x.id)).toEqual(['goal_missed', 'never_profiled', 'due', 'old_topic']);
    expect(a.find((x) => x.id === 'old_topic')!.topic).toBe('automobile');
  });

  it('warns when the last sync is over a week old', () => {
    const a = advise(
      { active: 10, withAnswers: 10, due: 0, deep: 10 },
      { ...base, lastSync: new Date(Date.now() - 9 * 86_400_000) },
    );
    expect(a[0]!.id).toBe('no_sync');
  });
});
