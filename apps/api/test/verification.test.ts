import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { Database } from '../src/db/database.js';
import { IngestionService } from '../src/ingestion/ingestion.service.js';
import { startTestApp } from './helpers.js';

/**
 * Verification and data quality center (screen 8) on DEMO data for all three panels: source-reported verification
 * and quality, MADP's own checks with a drill-down that holds no personal data, brand scoping, four-eyes evidence,
 * expiry and revocation, and erasure of evidence with the membership.
 */
type Panel = 't2o' | 'mfr' | 'mho';
let t: Awaited<ReturnType<typeof startTestApp>>;
const tok: Record<string, string> = {};
const as = (who: string, brand?: string) => ({
  authorization: `Bearer ${tok[who]}`,
  ...(brand ? { 'x-madp-brand': brand } : {}),
});
const q = async <R extends Record<string, unknown>>(query: ReturnType<typeof sql>) =>
  (await t.app.get(Database).db.execute<R>(query)).rows;
const get = (who: string, path: string, brand?: string) => request(t.server).get(`/api/v1/verification${path}`).set(as(who, brand));
const post = (who: string, path: string, body: object, brand?: string) =>
  request(t.server).post(`/api/v1/verification${path}`).set(as(who, brand)).send(body);

async function members(panel: Panel, n: number, where = sql`true`) {
  return q<{ person: string; identity: string; member: string }>(sql`
    select m.master_person_id as person, s.id as identity, s.source_member_id as member
    from panel_membership m join source_identity s on s.id = m.source_identity_id
    where m.panel = ${panel} and m.status = 'active' and s.email_hash is not null and ${where} order by m.id limit ${n}`);
}
type Summary = { panels: { panel: Panel; members: number; checks: Record<string, number>; evidence: Record<string, Record<string, number>> }[] };
const panelOf = (s: Summary, p: Panel) => s.panels.find((x) => x.panel === p)!;

beforeAll(async () => {
  t = await startTestApp({ DEMO_POPULATION_SIZE: '60' });
  for (const role of ['super_admin', 'data_steward', 'privacy_officer', 'panel_manager', 'read_only_analyst'] as const)
    tok[role] = (await t.adminToken(role)).token;
  tok.mfrSteward = (await t.adminToken('data_steward', 'mfr.steward@example.invalid', ['mfr'])).token;
  for (const panel of ['t2o', 'mfr', 'mho'])
    await request(t.server).post(`/api/v1/connectors/${panel}/import`).set(as('super_admin')).send({ dryRun: false }).expect(200);
});
afterAll(async () => t?.stop());

describe('verification and data quality', () => {
  it('reports source-reported verification, quality and MADP checks for every panel', async () => {
    const before = (await get('data_steward', '/summary').expect(200)).body as Summary;
    expect(before.panels.map((p) => p.panel)).toEqual(['t2o', 'mfr', 'mho']);
    for (const p of before.panels) expect(p.members).toBeGreaterThan(0);

    // Plant one problem per panel.
    const [t2o] = await members('t2o', 1);
    const [mfrA, mfrB] = await members('mfr', 2);
    const [mho] = await members('mho', 1, sql`s.quality_score >= 100`);
    await q(sql`update source_identity set timezone = 'Mars/Olympus' where id = ${t2o!.identity}`);
    await q(sql`update source_identity set birth_year = 1850 where id = ${mfrA!.identity}`);
    await q(sql`update source_identity set email_hash = (select email_hash from source_identity where id = ${mfrA!.identity}) where id = ${mfrB!.identity}`);
    await q(sql`update source_identity set quality_score = 40 where id = ${mho!.identity}`);

    const after = (await get('data_steward', '/summary').expect(200)).body as Summary;
    expect(panelOf(after, 't2o').checks.unknown_timezone).toBe(panelOf(before, 't2o').checks.unknown_timezone! + 1);
    expect(panelOf(after, 'mfr').checks.implausible_age).toBe(panelOf(before, 'mfr').checks.implausible_age! + 1);
    expect(panelOf(after, 'mfr').checks.shared_email_in_panel).toBeGreaterThanOrEqual(2);
    expect(panelOf(after, 'mho').checks.quality_below_default).toBe(panelOf(before, 'mho').checks.quality_below_default! + 1);

    const drill = await get('data_steward', '/checks?panel=t2o&check=unknown_timezone').expect(200);
    expect(drill.body.items.map((i: { personId: string }) => i.personId)).toContain(t2o!.person);
    expect(drill.body.items.find((i: { personId: string }) => i.personId === t2o!.person).timezone).toBe('Mars/Olympus');
    // Masked panel ids, and no e-mail, phone or names anywhere.
    const text = JSON.stringify(drill.body);
    expect(text).not.toContain(t2o!.member);
    expect(text).not.toMatch(/@|email_hash|first_?name|phone/i);
    const age = await get('data_steward', '/checks?panel=mfr&check=implausible_age').expect(200);
    expect(age.body.items.map((i: { personId: string }) => i.personId)).toContain(mfrA!.person);
    const low = await get('data_steward', '/checks?panel=mho&check=quality_below_default').expect(200);
    expect(low.body.items.find((i: { personId: string }) => i.personId === mho!.person).qualityScore).toBe(40);
  });

  it('counts each check in the summary exactly as the drill-down finds it, per panel', async () => {
    // An e-mail shared across two panels is not a duplicate in either. The MFR member picked has an e-mail no MHO
    // member has yet (DEMO people can be in both panels with one e-mail, which would make a real MHO duplicate).
    const [mfr] = await members('mfr', 1, sql`s.email_hash not in (select s2.email_hash from source_identity s2 where s2.panel = 'mho' and s2.email_hash is not null)`);
    const [mho] = await members('mho', 1);
    const before = (await get('data_steward', '/summary').expect(200)).body as Summary;
    await q(sql`update source_identity set email_hash = (select email_hash from source_identity where id = ${mfr!.identity}) where id = ${mho!.identity}`);
    const s = (await get('data_steward', '/summary').expect(200)).body as Summary;
    for (const p of ['mfr', 'mho'] as const)
      expect(panelOf(s, p).checks.shared_email_in_panel).toBe(panelOf(before, p).checks.shared_email_in_panel);
    for (const p of s.panels)
      for (const [check, n] of Object.entries(p.checks)) {
        const d = await get('data_steward', `/checks?panel=${p.panel}&check=${check}&limit=200`).expect(200);
        expect(d.body.items.length, `${p.panel} ${check}`).toBe(n);
      }
    expect(s.panels.flatMap((p) => Object.values(p.checks)).some((n) => n > 0)).toBe(true);
  });

  it('checks permissions and the selected brand', async () => {
    await get('read_only_analyst', '/summary').expect(403);
    await get('panel_manager', '/summary').expect(200);
    const [m] = await members('t2o', 1);
    await post('panel_manager', '/evidence', { personId: m!.person, panel: 't2o', claim: 'identity', method: 'video_call', reference: 'Ticket 1' }).expect(403);
    // A steward granted MFR only sees MFR, cannot pick every brand, and cannot act on another brand.
    const mfr = (await get('mfrSteward', '/summary', 'mfr').expect(200)).body as Summary;
    expect(mfr.panels.map((p) => p.panel)).toEqual(['mfr']);
    await get('mfrSteward', '/summary', 'all').expect(403);
    await get('mfrSteward', '/summary?panel=t2o', 'mfr').expect(403);
    await post('mfrSteward', '/evidence', { personId: m!.person, panel: 't2o', claim: 'identity', method: 'video_call', reference: 'Ticket 1' }, 'mfr').expect(403);
  });

  it('needs a second admin to decide evidence, on every panel', async () => {
    for (const panel of ['t2o', 'mfr', 'mho'] as const) {
      const [m] = await members(panel, 1);
      const claim = panel === 'mho' ? 'hcp_licence' : 'identity';
      const r = await post('data_steward', '/evidence', {
        personId: m!.person, panel, claim, method: 'registry_lookup', reference: `Registry lookup ${panel}-77`, expiresOn: '2030-01-31',
      }).expect(201);
      expect(r.body).toMatchObject({ status: 'pending', panel, claim, personId: m!.person });
      await post('data_steward', `/evidence/${r.body.id}/decision`, { decision: 'verified', note: 'Looks right' }).expect(403);
      const d = await post('privacy_officer', `/evidence/${r.body.id}/decision`, { decision: 'verified', note: 'Registry entry matches' }).expect(200);
      expect(d.body.status).toBe('verified');
      await post('privacy_officer', `/evidence/${r.body.id}/decision`, { decision: 'rejected', note: 'Second try' }).expect(409);
      const s = (await get('data_steward', `/summary?panel=${panel}`).expect(200)).body as Summary;
      expect(panelOf(s, panel).evidence[claim]).toMatchObject({ verified: 1, pending: 0 });
    }
    // Someone who is not a member of the panel.
    const [mho] = await members('mho', 1);
    const onlyMho = await q<{ n: string }>(sql`select count(*) as n from panel_membership where master_person_id = ${mho!.person} and panel = 't2o'`);
    if (Number(onlyMho[0]!.n) === 0)
      await post('data_steward', '/evidence', { personId: mho!.person, panel: 't2o', claim: 'age', method: 'document_check', reference: 'Ticket 3' }).expect(404);
    const audit = await q<{ action: string }>(sql`select action from audit_event where action like 'verification.%'`);
    expect(audit.filter((a) => a.action === 'verification.evidence_verified')).toHaveLength(3);
  });

  it('counts expired evidence apart, and revokes and rejects', async () => {
    const [m] = await members('mfr', 1);
    const list = await get('data_steward', `/evidence?panel=mfr&personId=${m!.person}`).expect(200);
    const id = list.body.items[0].id as string;
    await q(sql`update verification_evidence set expires_on = '2020-01-01' where id = ${id}`);
    let s = (await get('data_steward', '/summary?panel=mfr').expect(200)).body as Summary;
    expect(panelOf(s, 'mfr').evidence.identity).toMatchObject({ verified: 0, expired: 1 });
    expect((await get('data_steward', `/evidence?panel=mfr&personId=${m!.person}`).expect(200)).body.items[0].expired).toBe(true);
    await post('data_steward', `/evidence/${id}/revoke`, { note: 'Licence lapsed' }).expect(200);
    await post('data_steward', `/evidence/${id}/revoke`, { note: 'Again' }).expect(409);
    s = (await get('data_steward', '/summary?panel=mfr').expect(200)).body as Summary;
    expect(panelOf(s, 'mfr').evidence.identity).toMatchObject({ revoked: 1, expired: 0 });

    const r = await post('privacy_officer', '/evidence', { personId: m!.person, panel: 'mfr', claim: 'employment', method: 'work_email', reference: 'Ticket 12' }).expect(201);
    await post('data_steward', `/evidence/${r.body.id}/decision`, { decision: 'rejected', note: 'Domain does not match' }).expect(200);
    s = (await get('data_steward', '/summary?panel=mfr').expect(200)).body as Summary;
    expect(panelOf(s, 'mfr').evidence.employment).toMatchObject({ rejected: 1 });
  });

  it('erases evidence with the membership on a privacy deletion', async () => {
    const [m] = await members('t2o', 1);
    expect((await get('data_steward', `/evidence?personId=${m!.person}`).expect(200)).body.items.length).toBeGreaterThan(0);
    await t.app.get(IngestionService).removeMember('t2o', 'demo', null, m!.member, 'privacy_request');
    const left = await q(sql`select 1 from verification_evidence e join panel_membership pm on pm.id = e.panel_membership_id
      where pm.source_identity_id = ${m!.identity}`);
    expect(left).toHaveLength(0);
  });
});

describe('quality center: score, advice, members, fixes and rules', () => {
  const put = (who: string, path: string, body: object) =>
    request(t.server).put(`/api/v1/verification${path}`).set(as(who)).send(body);
  type Overview = {
    panels: {
      panel: Panel; members: number; score: number; light: string; flagged: number; histogram: number[];
      fixableTimezones: number; advice: { id: string; action: string }[]; goals: { metric: string; target: number; value: number }[];
      points: Record<string, number>;
    }[];
    trend: { panel: string; day: string; score: number }[];
    rules: { id: string; status: string }[];
  };

  it('scores every panel, saves the trend and advises what to fix first', async () => {
    const o = (await get('data_steward', '/overview').expect(200)).body as Overview;
    expect(o.panels.map((p) => p.panel)).toEqual(['t2o', 'mfr', 'mho']);
    for (const p of o.panels) {
      expect(p.score).toBeGreaterThanOrEqual(0);
      expect(p.score).toBeLessThanOrEqual(100);
      expect(p.histogram.reduce((s, n) => s + n, 0)).toBe(p.members);
      expect(p.advice.length).toBeGreaterThan(0);
    }
    expect(new Set(o.trend.map((r) => r.panel))).toEqual(new Set(['t2o', 'mfr', 'mho']));
    // A filtered view does not save a snapshot.
    await q(sql`delete from quality_snapshot`);
    await get('data_steward', '/overview?panel=t2o').expect(200);
    expect(await q(sql`select 1 from quality_snapshot`)).toHaveLength(0);
  });

  it('previews a time zone fix, needs a second admin, and changes only the matching members', async () => {
    const [m] = await members('t2o', 1);
    await q(sql`update source_identity set timezone = null, country = 'in' where id = ${m!.identity}`);
    const pre = await post('data_steward', '/fixes/preview', { panel: 't2o', kind: 'timezone_from_country' }).expect(200);
    expect(pre.body.affected).toBeGreaterThanOrEqual(1);
    expect(pre.body.sample.some((s: { timezone: string }) => s.timezone === 'Asia/Kolkata')).toBe(true);
    expect(JSON.stringify(pre.body)).not.toContain(m!.member);
    // The preview changed nothing.
    expect((await q<{ tz: string | null }>(sql`select timezone as tz from source_identity where id = ${m!.identity}`))[0]!.tz).toBeNull();
    const o = (await get('data_steward', '/overview?panel=t2o').expect(200)).body as Overview;
    expect(o.panels[0]!.advice.some((a) => a.action === 'fix_timezone')).toBe(true);

    const f = await post('data_steward', '/fixes', { panel: 't2o', kind: 'timezone_from_country' }).expect(201);
    expect(f.body.status).toBe('draft');
    await post('data_steward', `/fixes/${f.body.id}/decision`, { decision: 'approve' }).expect(403);
    await post('mfrSteward', `/fixes/${f.body.id}/decision`, { decision: 'approve' }, 'mfr').expect(404);
    const d = await post('privacy_officer', `/fixes/${f.body.id}/decision`, { decision: 'approve' }).expect(200);
    expect(d.body).toMatchObject({ status: 'applied' });
    expect(d.body.applied).toBeGreaterThanOrEqual(1);
    expect((await q<{ tz: string }>(sql`select timezone as tz from source_identity where id = ${m!.identity}`))[0]!.tz).toBe('Asia/Kolkata');
    await post('privacy_officer', `/fixes/${f.body.id}/decision`, { decision: 'reject' }).expect(409);
    await post('data_steward', '/fixes', { panel: 't2o', kind: 'timezone_from_country' }).expect(400);
  });

  it('changes scores only through approved sentence rules', async () => {
    const [m] = await members('mho', 1);
    await q(sql`update source_identity set country = null where id = ${m!.identity}`);
    const before = (await get('data_steward', `/member/${m!.person}?panel=mho`).expect(200)).body;
    expect(before.failing.map((c: { check: string }) => c.check)).toContain('missing_country');
    const r = await post('data_steward', '/rules', { panel: 'mho', check: 'missing_country', points: 40, note: 'Country is needed for quotas' }).expect(201);
    expect((await get('data_steward', `/member/${m!.person}?panel=mho`).expect(200)).body.trust).toBe(before.trust);
    await post('data_steward', `/rules/${r.body.id}/decision`, { decision: 'approve' }).expect(403);
    await post('privacy_officer', `/rules/${r.body.id}/decision`, { decision: 'approve' }).expect(200);
    const after = (await get('data_steward', `/member/${m!.person}?panel=mho`).expect(200)).body;
    expect(after.trust).toBe(Math.max(0, before.trust - 40 + 10));
    const audit = await q<{ action: string }>(sql`select action from audit_event where action = 'verification.member.read' and target_id = ${m!.person}`);
    expect(audit.length).toBeGreaterThanOrEqual(3);
    const red = await get('data_steward', '/members?panel=mho&check=missing_country').expect(200);
    expect(red.body.items.map((i: { personId: string }) => i.personId)).toContain(m!.person);
    expect(JSON.stringify(red.body)).not.toMatch(/@|email_hash|phone/i);
    await get('read_only_analyst', '/members?panel=mho').expect(403);
  });

  it('lists duplicate e-mails with masked ids, sets goals and counts the team', async () => {
    const [a, b] = await members('t2o', 2);
    await q(sql`update source_identity set email_hash = (select email_hash from source_identity where id = ${a!.identity}) where id = ${b!.identity}`);
    const d = await get('data_steward', '/duplicates?panel=t2o').expect(200);
    const all = d.body.groups.flatMap((g: { members: { personId: string }[] }) => g.members.map((x) => x.personId));
    expect(all).toEqual(expect.arrayContaining([a!.person, b!.person]));
    expect(JSON.stringify(d.body)).not.toContain(a!.member);
    await put('data_steward', '/goals', { panel: 't2o', metric: 'score', target: 100 }).expect(200);
    const o = (await get('data_steward', '/overview?panel=t2o').expect(200)).body as Overview;
    expect(o.panels[0]!.goals).toEqual([{ metric: 'score', target: 100, value: o.panels[0]!.score }]);
    if (o.panels[0]!.score < 100) expect(o.panels[0]!.advice[0]!.id).toBe('goal_score');
    await put('data_steward', '/goals', { panel: 't2o', metric: 'score', target: null }).expect(200);
    const team = await get('data_steward', '/team').expect(200);
    expect(team.body.admins.length).toBeGreaterThan(0);
    expect(team.body.admins[0]).toHaveProperty('streak');
  });
});
