import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { Database } from '../src/db/database.js';
import { startTestApp } from './helpers.js';

/**
 * Quality thresholds per panel (2026-12-04): draft with a reason, four eyes, audit with old and new values, MADP's
 * numbers apply on approval, and the panel numbers wait in MADP while a panel lacks `admin.quality_settings`.
 */
let t: Awaited<ReturnType<typeof startTestApp>>;
const tok: Record<string, string> = {};
const as = (who: string, brand: string) => ({ authorization: `Bearer ${tok[who]}`, 'x-madp-brand': brand });
const api = '/api/v1/quality-thresholds';

beforeAll(async () => {
  t = await startTestApp();
  tok.a = (await t.adminToken('super_admin')).token;
  tok.b = (await t.adminToken('panel_manager', 'pm.quality@example.invalid')).token;
  tok.analyst = (await t.adminToken('read_only_analyst')).token;
  tok.mfrOnly = (await t.adminToken('panel_manager', 'pm.mfr@example.invalid', ['mfr'])).token;
});
afterAll(async () => t?.stop());

const settingsOf = async (panel: string) =>
  (await request(t.server).get(`${api}?panel=${panel}`).set(as('a', panel)).expect(200)).body;

describe('quality thresholds', () => {
  it('starts from the built-in values for each of the three panels', async () => {
    for (const panel of ['t2o', 'mfr', 'mho']) {
      const v = await settingsOf(panel);
      expect(v.source).toBe('default');
      expect(v.effective.madp.flagBelow).toBe(60);
      expect(v.effective.panel.tiers.map((x: { min: number }) => x.min)).toEqual([0, 90, 120, 160]);
      expect(v.effective.panel.perSurvey).toBe(panel === 'mfr' ? 1 : 0);
      expect(v.panelTakesSettings).toBe(false);
      expect(v.pending).toEqual([]);
    }
  });

  it('needs a reason and a second admin; MADP numbers apply on approval, panel numbers wait for the panel', async () => {
    const v = await settingsOf('t2o');
    const next = structuredClone(v.effective);
    next.madp.flagBelow = 70;
    next.madp.ruleDeltas.speeding = -20;
    next.madp.surveyMinDefault = 80;
    next.panel.perProfile = 2;

    await request(t.server)
      .post(api)
      .set(as('a', 't2o'))
      .send({ panel: 't2o', settings: next, reason: 'short' })
      .expect(400);
    await request(t.server)
      .post(api)
      .set(as('analyst', 't2o'))
      .send({ panel: 't2o', settings: next, reason: 'Raise the review bar' })
      .expect(403);
    const bad = structuredClone(next);
    bad.panel.tiers[2].min = 50;
    await request(t.server)
      .post(api)
      .set(as('a', 't2o'))
      .send({ panel: 't2o', settings: bad, reason: 'Tiers out of order' })
      .expect(400);

    const d = await request(t.server)
      .post(api)
      .set(as('a', 't2o'))
      .send({ panel: 't2o', settings: next, reason: 'Raise the review bar' })
      .expect(201);
    // one open draft per panel
    await request(t.server)
      .post(api)
      .set(as('b', 't2o'))
      .send({ panel: 't2o', settings: next, reason: 'A second draft' })
      .expect(409);
    // nothing changes before approval
    expect((await settingsOf('t2o')).effective.madp.flagBelow).toBe(60);
    expect((await settingsOf('t2o')).pending).toHaveLength(1);

    // four eyes: the drafter can't decide; another brand's admin can't see it
    await request(t.server)
      .post(`${api}/${d.body.id}/decision`)
      .set(as('a', 't2o'))
      .send({ decision: 'approve' })
      .expect(403);
    await request(t.server)
      .post(`${api}/${d.body.id}/decision`)
      .set(as('mfrOnly', 'mfr'))
      .send({ decision: 'approve' })
      .expect(404);
    const ok = await request(t.server)
      .post(`${api}/${d.body.id}/decision`)
      .set(as('b', 't2o'))
      .send({ decision: 'approve' })
      .expect(200);
    expect(ok.body.status).toBe('approved');
    expect(ok.body.pushState).toBe('not_supported');
    await request(t.server)
      .post(`${api}/${d.body.id}/decision`)
      .set(as('b', 't2o'))
      .send({ decision: 'reject' })
      .expect(409);

    const after = await settingsOf('t2o');
    expect(after.source).toBe('approved');
    expect(after.effective.madp).toMatchObject({ flagBelow: 70, surveyMinDefault: 80 });
    expect(after.effective.madp.ruleDeltas.speeding).toBe(-20);
    expect(after.history[0]).toMatchObject({
      status: 'approved',
      pushState: 'not_supported',
      reason: 'Raise the review bar',
    });
    const eff = await request(t.server).get(`${api}/effective?panel=t2o`).set(as('b', 't2o')).expect(200);
    expect(eff.body.settings.madp.flagBelow).toBe(70);
    // other panels are untouched
    expect((await settingsOf('mfr')).effective.madp.flagBelow).toBe(60);

    const audit = (
      await t.app.get(Database).db.execute<{
        action: string;
        before: unknown;
        after: unknown;
        reason: string | null;
      }>(sql`
        select action, before, after, reason from audit_event where target_id = ${d.body.id} order by id`)
    ).rows;
    expect(audit.map((r) => r.action)).toEqual(['quality.thresholds.draft', 'quality.thresholds.approve']);
    expect(audit[0]!.reason).toBe('Raise the review bar');
    expect(JSON.stringify(audit[1]!.after)).toContain('"flagBelow":70');
  });

  it('a rejected change changes nothing', async () => {
    const v = await settingsOf('mho');
    const next = structuredClone(v.effective);
    next.panel.scale = 300;
    const d = await request(t.server)
      .post(api)
      .set(as('b', 'mho'))
      .send({ panel: 'mho', settings: next, reason: 'Try a bigger scale' })
      .expect(201);
    await request(t.server)
      .post(`${api}/${d.body.id}/decision`)
      .set(as('a', 'mho'))
      .send({ decision: 'reject', note: 'Not now' })
      .expect(200);
    const after = await settingsOf('mho');
    expect(after.source).toBe('default');
    expect(after.effective.panel.scale).toBe(200);
    expect(after.history[0]).toMatchObject({ status: 'rejected', decisionNote: 'Not now' });
  });
});
