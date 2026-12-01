import { describe, expect, it } from 'vitest';
import { adviseQuality, DEFAULT_POINTS, lightOf, panelScore, pointsFor, trustOf } from './quality-rules.js';

describe('quality rules', () => {
  it('scores a panel as 100 minus each check share times its points', () => {
    expect(panelScore(100, {}, DEFAULT_POINTS)).toBe(100);
    // 50% with no country (10 points) and 10% with a rejected e-mail (20 points): 100 - 5 - 2.
    expect(panelScore(100, { missing_country: 50, email_rejected: 10 }, DEFAULT_POINTS)).toBe(93);
    expect(panelScore(0, {}, DEFAULT_POINTS)).toBe(0);
  });

  it('gives each member a trust score and a traffic light', () => {
    expect(trustOf([], DEFAULT_POINTS)).toBe(100);
    expect(trustOf(['implausible_age', 'shared_email_in_panel'], DEFAULT_POINTS)).toBe(55);
    expect([lightOf(100), lightOf(79), lightOf(59)]).toEqual(['green', 'amber', 'red']);
  });

  it('uses only approved rules: a panel rule wins over every-panel, the newest wins', () => {
    const at = (d: number) => new Date(2026, 0, d);
    const rules = [
      { panel: '*', check: 'missing_country', points: 30, status: 'approved', decidedAt: at(1) },
      { panel: 'mfr', check: 'missing_country', points: 2, status: 'approved', decidedAt: at(2) },
      { panel: 'mfr', check: 'missing_country', points: 40, status: 'draft', decidedAt: null },
      { panel: 't2o', check: 'no_email', points: 1, status: 'rejected', decidedAt: at(3) },
    ];
    expect(pointsFor('mfr', rules).missing_country).toBe(2);
    expect(pointsFor('t2o', rules).missing_country).toBe(30);
    expect(pointsFor('t2o', rules).no_email).toBe(DEFAULT_POINTS.no_email);
  });

  it('advises the biggest point loss first and says when nothing is left', () => {
    const base = { members: 100, points: DEFAULT_POINTS, fixableTimezones: 0, expiringSoon: 0, pendingEvidence: 0, duplicateGroups: 0, score: 100, goals: [] };
    expect(adviseQuality({ ...base, checks: {} }).map((a) => a.id)).toEqual(['all_clean']);
    const a = adviseQuality({ ...base, checks: { missing_timezone: 4, shared_email_in_panel: 30 }, fixableTimezones: 3, duplicateGroups: 15, expiringSoon: 2 });
    expect(a[0]).toMatchObject({ id: 'shared_email_in_panel', action: 'duplicates', tone: 'bad' });
    expect(a.find((x) => x.id === 'missing_timezone')?.action).toBe('fix_timezone');
    expect(a.find((x) => x.id === 'expiring')).toBeTruthy();
    const g = adviseQuality({ ...base, checks: {}, goals: [{ metric: 'score', target: 90, value: 80 }] });
    expect(g[0]!.id).toBe('goal_score');
  });
});
