import { describe, expect, it } from 'vitest';
import { QualityThresholds, QualityThresholdDraft } from '@madp/contracts';
import { defaultsFor, effectiveOf, tierOf } from './quality-thresholds.service.js';

describe('quality thresholds', () => {
  it('built-in values match what the panels use today', () => {
    const t2o = defaultsFor('t2o');
    expect(t2o.panel).toMatchObject({ scale: 200, startScore: 100, perProfile: 1, perSurvey: 0 });
    expect(t2o.panel.tiers.map((t) => t.min)).toEqual([0, 90, 120, 160]);
    expect(t2o.madp.flagBelow).toBe(60);
    // MHO's member area also adds 1 per completed survey
    expect(defaultsFor('mho').panel.perSurvey).toBe(1);
    expect(defaultsFor('mfr').panel.perSurvey).toBe(0);
    expect(QualityThresholds.safeParse(t2o).success).toBe(true);
  });

  it('uses the newest approved change, ignoring drafts and rejected ones', () => {
    const a = defaultsFor('mfr');
    const b = structuredClone(a);
    b.madp.flagBelow = 70;
    const c = structuredClone(a);
    c.madp.flagBelow = 80;
    const rows = [
      { status: 'draft', settings: { ...c }, decidedAt: null },
      { status: 'rejected', settings: c, decidedAt: new Date('2026-12-04') },
      { status: 'approved', settings: b, decidedAt: new Date('2026-12-03') },
      { status: 'approved', settings: a, decidedAt: new Date('2026-12-01') },
    ];
    const e = effectiveOf('mfr', rows);
    expect(e.source).toBe('approved');
    expect(e.settings.madp.flagBelow).toBe(70);
    expect(effectiveOf('mfr', []).source).toBe('default');
  });

  it('refuses tiers out of order, a first tier above 0 and numbers above the scale', () => {
    const s = defaultsFor('t2o');
    const bad = (f: (x: typeof s) => void) => {
      const x = structuredClone(s);
      f(x);
      return QualityThresholds.safeParse(x).success;
    };
    expect(bad((x) => (x.panel.tiers[2]!.min = 80))).toBe(false);
    expect(bad((x) => (x.panel.tiers[0]!.min = 5))).toBe(false);
    expect(bad((x) => (x.madp.flagBelow = 250))).toBe(false);
    expect(bad((x) => (x.panel.startScore = 300))).toBe(false);
    expect(bad((x) => (x.panel.tiers[1]!.key = 'bronze'))).toBe(false);
    expect(
      bad(
        (x) => (
          (x.panel.scale = 100),
          (x.panel.startScore = 50),
          (x.panel.tiers = [{ key: 'a', label: 'A', min: 0 }])
        ),
      ),
    ).toBe(true);
  });

  it('needs a reason of at least 10 characters', () => {
    expect(
      QualityThresholdDraft.safeParse({ panel: 't2o', settings: defaultsFor('t2o'), reason: 'short' })
        .success,
    ).toBe(false);
    expect(
      QualityThresholdDraft.safeParse({
        panel: 't2o',
        settings: defaultsFor('t2o'),
        reason: 'Raise the bar for B2B',
      }).success,
    ).toBe(true);
  });

  it('finds the tier of a score', () => {
    const tiers = defaultsFor('t2o').panel.tiers;
    expect(tierOf(0, tiers)?.key).toBe('bronze');
    expect(tierOf(119, tiers)?.key).toBe('silver');
    expect(tierOf(200, tiers)?.key).toBe('platinum');
  });
});
