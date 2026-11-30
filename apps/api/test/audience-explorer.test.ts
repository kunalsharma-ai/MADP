import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';

/**
 * Audience explorer additions on DEMO data for all three panels: age and gender breakdowns that add up to the unique
 * people, age and gender filters that match their own breakdown cell (on counts, geo and overlap alike), and saved
 * searches that keep filters only and can be removed by their author or a Super Admin.
 */
let t: Awaited<ReturnType<typeof startTestApp>>;
let token: string;
let analyst: string;
const auth = (tok: string) => ({ authorization: `Bearer ${tok}` });
const post = (path: string, body: object, tok = token) =>
  request(t.server).post(`/api/v1/audience/${path}`).set(auth(tok)).send(body);
type Cell = { key: string; value: number | null; suppressed: boolean };
const sum = (cells: Cell[]) => cells.reduce((a, c) => a + (c.value ?? 0), 0);

beforeAll(async () => {
  t = await startTestApp({ DEMO_POPULATION_SIZE: '80', MIN_CELL_SIZE: '0' });
  token = (await t.adminToken('super_admin')).token;
  analyst = (await t.adminToken('analyst')).token;
  for (const panel of ['t2o', 'mfr', 'mho'])
    await request(t.server).post(`/api/v1/connectors/${panel}/import`).set(auth(token)).send({ dryRun: false }).expect(200);
});
afterAll(async () => t?.stop());

describe('audience explorer: age and gender', () => {
  it('breaks the count down by age and gender, and each filter matches its own cell', async () => {
    const all = (await post('counts', {}).expect(200)).body;
    expect(all.uniquePeople).toBeGreaterThan(0);
    // A person has one birth year and one gender, so each breakdown adds up to the unique people.
    expect(sum(all.byAge)).toBe(all.uniquePeople);
    expect(sum(all.byGender)).toBe(all.uniquePeople);
    for (const c of all.byAge as Cell[])
      expect(['under-18', '18-24', '25-34', '35-44', '45-54', '55-64', '65+', 'unknown']).toContain(c.key);
    for (const c of all.byGender as Cell[]) expect(['female', 'male', 'other', 'unknown']).toContain(c.key);

    const age = (all.byAge as Cell[]).find((c) => (c.value ?? 0) > 0)!;
    const byAge = (await post('counts', { ageBands: [age.key] }).expect(200)).body;
    expect(byAge.uniquePeople).toBe(age.value);
    expect(byAge.byAge).toEqual([age]);

    const gender = (all.byGender as Cell[]).find((c) => (c.value ?? 0) > 0)!;
    const byGender = (await post('counts', { genders: [gender.key] }, analyst).expect(200)).body;
    expect(byGender.uniquePeople).toBe(gender.value);

    // Both together narrow further; geo and overlap use the same filters.
    const both = (await post('counts', { ageBands: [age.key], genders: [gender.key] }).expect(200)).body;
    expect(both.uniquePeople).toBeLessThanOrEqual(Math.min(age.value!, gender.value!));
    expect((await post('geo', { ageBands: [age.key], genders: [gender.key] }).expect(200)).body.uniquePeople).toBe(
      both.uniquePeople,
    );
    expect((await post('overlap', { ageBands: [age.key], genders: [gender.key] }).expect(200)).body.uniquePeople).toBe(
      both.uniquePeople,
    );

    // Per panel too: each panel's age split adds up to its people.
    for (const panel of ['t2o', 'mfr', 'mho']) {
      const p = (await post('counts', { panels: [panel] }).expect(200)).body;
      expect(sum(p.byAge)).toBe(p.uniquePeople);
    }

    await post('counts', { ageBands: ['12-14'] }).expect(400);
    await post('counts', { genders: ['robot'] }).expect(400);
  });
});

describe('audience explorer: saved searches', () => {
  it('keeps filters only, lists them for every counter, and only the author or a Super Admin removes one', async () => {
    const filters = { panels: ['mfr', 'mho'], ageBands: ['25-34'], countries: ['in'] };
    const mine = await post('saved', { name: 'MFR and MHO, 25-34 India', filters, people: 42 }, analyst).expect(201);
    await post('saved', { name: 'x', filters }).expect(400);
    await post('saved', { name: 'Bad filter', filters: { genders: ['robot'] } }).expect(400);

    const list = await request(t.server).get('/api/v1/audience/saved').set(auth(analyst)).expect(200);
    const item = list.body.items.find((i: { id: string }) => i.id === mine.body.id);
    expect(item).toMatchObject({ name: 'MFR and MHO, 25-34 India', filters, people: 42, mine: true });
    expect(Object.keys(item).sort()).toEqual(
      ['createdAt', 'createdBy', 'createdByName', 'filters', 'id', 'mine', 'name', 'people'].sort(),
    );
    const asAdmin = await request(t.server).get('/api/v1/audience/saved').set(auth(token)).expect(200);
    expect(asAdmin.body.items.find((i: { id: string }) => i.id === mine.body.id).mine).toBe(false);

    // The Super Admin's own search cannot be removed by the analyst.
    const theirs = await post('saved', { name: 'Everyone on T2O', filters: { panels: ['t2o'] } }).expect(201);
    await request(t.server).delete(`/api/v1/audience/saved/${theirs.body.id}`).set(auth(analyst)).expect(403);
    await request(t.server).delete(`/api/v1/audience/saved/${mine.body.id}`).set(auth(analyst)).expect(200);
    await request(t.server).delete(`/api/v1/audience/saved/${theirs.body.id}`).set(auth(token)).expect(200);
    await request(t.server).delete(`/api/v1/audience/saved/${theirs.body.id}`).set(auth(token)).expect(404);
    expect((await request(t.server).get('/api/v1/audience/saved').set(auth(token)).expect(200)).body.items).toEqual([]);

    const audit = await request(t.server).get('/api/v1/audit?action=audience.saved').set(auth(token));
    if (audit.status === 200) expect(JSON.stringify(audit.body)).toContain('audience.saved');
  });
});

describe('audience segments: insights and rule preview', () => {
  it('gives each segment its people, panels, profile and trend, plus overlap, gaps and history', async () => {
    const r = await request(t.server).get('/api/v1/audience-segments/insights').set(auth(token)).expect(200);
    const body = r.body;
    expect(body.dataMode).toBe('demo');
    const keys = body.segments.map((s: { key: string }) => s.key);
    expect(keys).toEqual(expect.arrayContaining(['consumer', 'patient', 'teen']));
    for (const s of body.segments) {
      // Same number as the explorer for that segment.
      const c = (await post('counts', { categories: [s.key] }).expect(200)).body;
      expect(s.people).toBe(c.uniquePeople);
      expect(sum(s.byAge)).toBe(s.people);
      expect(s.weekly).toHaveLength(12);
      expect(s.topCountries.length).toBeLessThanOrEqual(5);
    }
    // Every panel feeds some segment.
    for (const panel of ['t2o', 'mfr', 'mho'])
      expect(body.segments.some((s: { byPanel: Cell[] }) => s.byPanel.some((b) => b.key === panel && (b.value ?? 0) > 0))).toBe(true);
    expect(body.overlap.some((o: { a: string; b: string }) => o.a === o.b)).toBe(true);
    expect(Array.isArray(body.unmatched)).toBe(true);

    // A rule change shows up in the history with its reason.
    const seg = await request(t.server)
      .post('/api/v1/audience-segments')
      .set(auth(token))
      .send({ key: 'gamer', label: 'Gamers', minors: false, reason: 'Testing the history' })
      .expect(201);
    expect(seg.body.key).toBe('gamer');
    const again = (await request(t.server).get('/api/v1/audience-segments/insights').set(auth(token)).expect(200)).body;
    expect(again.history[0]).toMatchObject({ segment: 'gamer', action: 'segments.create', reason: 'Testing the history' });
    expect(again.segments.find((s: { key: string }) => s.key === 'gamer').people).toBe(0);

    // The analyst can't read connector settings, so no insights.
    await request(t.server).get('/api/v1/audience-segments/insights').set(auth(analyst)).expect(403);
  });

  it('previews what a rule does before it is added or removed', async () => {
    const { rules } = (await request(t.server).get('/api/v1/audience-segments').set(auth(token)).expect(200)).body;
    for (const panel of ['t2o', 'mfr', 'mho']) {
      const rule = rules.find((x: { panel: string; status: string }) => x.panel === panel && x.status === 'active');
      const q = { panel, sourceValue: rule.sourceValue, segment: rule.segment };
      const p = (await request(t.server).get('/api/v1/audience-segments/rules/preview').query(q).set(auth(token)).expect(200)).body;
      expect(p.accounts).toBeGreaterThanOrEqual(0);
      // An active rule already brought its accounts in.
      expect(p.alreadyIn).toBeLessThanOrEqual(p.accounts);
      expect(p.viaThisRule).toBeGreaterThanOrEqual(0);
    }
    const none = (
      await request(t.server)
        .get('/api/v1/audience-segments/rules/preview')
        .query({ panel: 'mfr', sourceValue: 'no-such-value', segment: 'consumer' })
        .set(auth(token))
        .expect(200)
    ).body;
    expect(none).toEqual({ accounts: 0, alreadyIn: 0, viaThisRule: 0 });
    await request(t.server).get('/api/v1/audience-segments/rules/preview').query({ panel: 'mfr' }).set(auth(token)).expect(400);
  });
});

describe('geography: one row per country and time zone', () => {
  it('folds country names into their code and old time zone names into the current one', async () => {
    const before = (await post('geo', {}).expect(200)).body;
    const india = before.rows.find((r: { key: string }) => r.key === 'in')?.uniquePeople ?? 0;
    // Rows synced before names were folded: a person stored as "India" and an identity on Asia/Calcutta.
    const db = new pg.Client({ connectionString: t.dbUrl });
    await db.connect();
    try {
      const { rows } = await db.query(
        `select mp.id, si.id as si from master_person mp join source_identity si on si.master_person_id = mp.id
         join panel_membership pm on pm.source_identity_id = si.id and pm.status = 'active'
         where mp.data_mode = 'demo' and mp.country <> 'in' limit 1`,
      );
      await db.query(`update master_person set country = 'India' where id = $1`, [rows[0].id]);
      await db.query(`update source_identity set timezone = 'Asia/Calcutta' where id = $1`, [rows[0].si]);
    } finally {
      await db.end();
    }
    const after = (await post('geo', {}).expect(200)).body;
    expect(after.rows.some((r: { key: string }) => r.key === 'India' || r.key === 'india')).toBe(false);
    expect(after.rows.find((r: { key: string }) => r.key === 'in').uniquePeople).toBe(india + 1);
    expect(after.timezones.some((z: { key: string }) => z.key === 'Asia/Calcutta')).toBe(false);
    // Filtering on the code finds the folded row too, on counts and geo.
    const inCount = (await post('counts', { countries: ['in'] }).expect(200)).body;
    expect(inCount.uniquePeople).toBe(india + 1);
    expect(inCount.byCountry).toEqual([expect.objectContaining({ key: 'in' })]);
    expect((await post('geo', { country: 'IN' }).expect(200)).body.uniquePeople).toBe(india + 1);
  });
});
