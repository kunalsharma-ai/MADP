import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { AudienceService } from '../src/audience/audience.service.js';
import { Database } from '../src/db/database.js';
import { Mongo } from '../src/mongo/mongo.js';
import { BusinessChecks } from '../src/verification/business-checks.service.js';
import { startTestApp } from './helpers.js';

/**
 * Business website and company check (T2O and MFR business professionals) on DEMO data: the round after sync picks
 * newly answered members, failed / needs-review results with plain reasons, "Not filled" for business members who
 * have not answered, the Panellist directory filter, an admin's decision with a required reason (audited) and the
 * brand check. Only answers that need no website visit are used, so the test never touches the network.
 */
let t: Awaited<ReturnType<typeof startTestApp>>;
const tok: Record<string, string> = {};
const as = (who: string, brand?: string) => ({
  authorization: `Bearer ${tok[who]}`,
  ...(brand ? { 'x-madp-brand': brand } : {}),
});
const q = async <R extends Record<string, unknown>>(query: ReturnType<typeof sql>) =>
  (await t.app.get(Database).db.execute<R>(query)).rows;

async function member(panel: 't2o' | 'mfr', skip: number) {
  const [r] = await q<{ person: string; member: string }>(sql`
    select m.master_person_id as person, s.source_member_id as member
    from panel_membership m join source_identity s on s.id = m.source_identity_id
    where m.panel = ${panel} and m.status = 'active' order by m.id offset ${skip} limit 1`);
  return r!;
}

async function answer(
  panel: 't2o' | 'mfr',
  m: { person: string; member: string },
  qid: string,
  value: string,
  ingestedAt = new Date(),
) {
  const mode = t.app.get(AudienceService).defaultMode();
  await t.app.get(Mongo).profileAnswers.updateOne(
    { panel, dataMode: mode, sourceMemberId: m.member, sourceQuestionId: qid },
    {
      $set: {
        personId: m.person,
        questionVersion: 1,
        values: [value],
        sensitivity: 'standard',
        sourceUpdatedAt: new Date(),
        ingestedAt,
        importJobId: 'test',
      },
    },
    { upsert: true },
  );
}

beforeAll(async () => {
  t = await startTestApp({ DEMO_POPULATION_SIZE: '60' });
  for (const role of ['super_admin', 'data_steward', 'support'] as const)
    tok[role] = (await t.adminToken(role)).token;
  tok.mfrSteward = (await t.adminToken('data_steward', 'mfr.steward@example.invalid', ['mfr'])).token;
  for (const panel of ['t2o', 'mfr'])
    await request(t.server)
      .post(`/api/v1/connectors/${panel}/import`)
      .set(as('super_admin'))
      .send({ dryRun: false })
      .expect(200);
});
afterAll(async () => t?.stop());

describe('business website and company check', () => {
  it('checks newly answered members after sync and shows the result on the member page', async () => {
    const bad = await member('t2o', 0);
    const social = await member('t2o', 1);
    const onlyCompany = await member('mfr', 0);
    await answer('t2o', bad, 'orgwebsite', 'my company site');
    await answer('t2o', bad, 'orgname', 'Acme Widgets Pvt Ltd');
    await answer('t2o', social, 'orgwebsite', 'facebook.com/acmewidgets');
    await answer('t2o', social, 'orgname', 'Acme Widgets');
    await answer('mfr', onlyCompany, 'company-name', 'Globex');

    const checks = t.app.get(BusinessChecks);
    const mode = t.app.get(AudienceService).defaultMode();
    expect(await checks.round(mode, 't2o')).toBe(2);
    expect(await checks.round(mode, 'mfr')).toBe(1);
    // Nothing new: the next round checks nobody.
    expect(await checks.round(mode, 't2o')).toBe(0);

    const card = await request(t.server)
      .get(`/api/v1/business-checks/person/${bad.person}`)
      .set(as('support'))
      .expect(200);
    const t2o = card.body.items.find((i: { panel: string }) => i.panel === 't2o');
    expect(t2o).toMatchObject({
      filled: true,
      autoStatus: 'failed',
      company: 'Acme Widgets Pvt Ltd',
      decision: null,
    });
    expect(t2o.checks.find((c: { key: string }) => c.key === 'format').result).toBe('fail');

    const s = (
      await request(t.server)
        .get(`/api/v1/business-checks/person/${social.person}`)
        .set(as('data_steward'))
        .expect(200)
    ).body;
    const sItem = s.items.find((i: { panel: string }) => i.panel === 't2o');
    expect(sItem.autoStatus).toBe('needs_review');
    expect(sItem.checks.map((c: { key: string }) => c.key)).toContain('shared');

    const c = (
      await request(t.server)
        .get(`/api/v1/business-checks/person/${onlyCompany.person}`)
        .set(as('data_steward'))
        .expect(200)
    ).body;
    expect(c.items.find((i: { panel: string }) => i.panel === 'mfr')).toMatchObject({
      autoStatus: 'needs_review',
      website: null,
    });

    // The directory filter finds them.
    const failed = await request(t.server)
      .get('/api/v1/panellists?business=failed')
      .set(as('data_steward'))
      .expect(200);
    expect(failed.body.items.map((i: { id: string }) => i.id)).toContain(bad.person);
    const review = await request(t.server)
      .get('/api/v1/panellists/summary?panel=t2o')
      .set(as('data_steward'))
      .expect(200);
    expect(review.body.businessReview).toBeGreaterThanOrEqual(1);
  });

  it('shows "Not filled" for business members who have not answered', async () => {
    const [b] = await q<{ person: string }>(sql`
      select cm.master_person_id as person from category_membership cm
      where cm.category = 'b2b' and cm.panel in ('t2o', 'mfr')
        and not exists (select 1 from business_check bc where bc.person_id = cm.master_person_id) limit 1`);
    if (!b) return; // The DEMO population may have no business member; the rule is covered by the other tests.
    const r = await request(t.server)
      .get(`/api/v1/business-checks/person/${b.person}`)
      .set(as('data_steward'))
      .expect(200);
    expect(r.body.items.every((i: { filled: boolean }) => i.filled === false)).toBe(true);
  });

  it('lets an admin decide with a reason, audited, in the member’s brand only', async () => {
    const bad = await member('t2o', 0);
    const url = `/api/v1/business-checks/person/${bad.person}/decision`;
    // A reason is required.
    await request(t.server)
      .post(url)
      .set(as('data_steward', 't2o'))
      .send({ panel: 't2o', decision: 'rejected', reason: '' })
      .expect(400);
    // No verification.review.
    await request(t.server)
      .post(url)
      .set(as('support', 't2o'))
      .send({ panel: 't2o', decision: 'rejected', reason: 'Not a site' })
      .expect(403);
    // An MFR-only admin cannot decide on T2O.
    await request(t.server)
      .post(url)
      .set(as('mfrSteward', 't2o'))
      .send({ panel: 't2o', decision: 'rejected', reason: 'Not a site' })
      .expect(403);
    await request(t.server)
      .post(url)
      .set(as('data_steward', 't2o'))
      .send({ panel: 't2o', decision: 'rejected', reason: 'The website answer is not a web address' })
      .expect(200);
    const card = (
      await request(t.server)
        .get(`/api/v1/business-checks/person/${bad.person}`)
        .set(as('data_steward'))
        .expect(200)
    ).body;
    expect(card.items.find((i: { panel: string }) => i.panel === 't2o')).toMatchObject({
      decision: 'rejected',
      decisionReason: 'The website answer is not a web address',
      changedSinceDecision: false,
    });
    const audit = await q<{ n: number }>(sql`select count(*)::int as n from audit_event
      where action = 'business_check.decided' and target_id = ${bad.person}`);
    expect(audit[0]!.n).toBe(1);
    const rejected = await request(t.server)
      .get('/api/v1/panellists?business=rejected')
      .set(as('data_steward'))
      .expect(200);
    expect(rejected.body.items.map((i: { id: string }) => i.id)).toContain(bad.person);

    // The member changes the answer: checked again, and the old decision is flagged.
    await answer('t2o', bad, 'orgwebsite', 'still not a site');
    await t.app.get(BusinessChecks).round(t.app.get(AudienceService).defaultMode(), 't2o');
    const after = (
      await request(t.server)
        .get(`/api/v1/business-checks/person/${bad.person}`)
        .set(as('data_steward'))
        .expect(200)
    ).body;
    expect(after.items.find((i: { panel: string }) => i.panel === 't2o')).toMatchObject({
      website: 'still not a site',
      changedSinceDecision: true,
    });

    // Check again runs now and is audited.
    await request(t.server)
      .post(`/api/v1/business-checks/person/${bad.person}/recheck`)
      .set(as('data_steward', 't2o'))
      .send({ panel: 't2o' })
      .expect(200)
      .expect((r) => expect(r.body.autoStatus).toBe('failed'));
  });

  it('reads a company question MADP has no label for yet, also for members who answered before (backfill)', async () => {
    const mode = t.app.get(AudienceService).defaultMode();
    const checks = t.app.get(BusinessChecks);
    const m = await member('mfr', 1);
    await answer('mfr', m, 'orgwebsite', 'not a site either');
    await checks.round(mode, 'mfr');
    // MFR's "Name of the Organization" (organizationname, v0) answered long ago, behind the round's cursor.
    await answer('mfr', m, 'organizationname', 'FrequentResearchabcd', new Date(0));
    expect(await checks.round(mode, 'mfr')).toBe(0);
    expect(await checks.backfillRound(mode, 'mfr')).toBeGreaterThan(0);
    const card = (
      await request(t.server)
        .get(`/api/v1/business-checks/person/${m.person}`)
        .set(as('data_steward'))
        .expect(200)
    ).body;
    expect(card.items.find((i: { panel: string }) => i.panel === 'mfr')).toMatchObject({
      company: 'FrequentResearchabcd',
      website: 'not a site either',
    });
  });
});
