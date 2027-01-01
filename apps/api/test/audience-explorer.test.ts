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
    await request(t.server)
      .post(`/api/v1/connectors/${panel}/import`)
      .set(auth(token))
      .send({ dryRun: false })
      .expect(200);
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
    expect(
      (await post('geo', { ageBands: [age.key], genders: [gender.key] }).expect(200)).body.uniquePeople,
    ).toBe(both.uniquePeople);
    expect(
      (await post('overlap', { ageBands: [age.key], genders: [gender.key] }).expect(200)).body.uniquePeople,
    ).toBe(both.uniquePeople);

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
    const mine = await post(
      'saved',
      { name: 'MFR and MHO, 25-34 India', filters, people: 42 },
      analyst,
    ).expect(201);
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
    expect(
      (await request(t.server).get('/api/v1/audience/saved').set(auth(token)).expect(200)).body.items,
    ).toEqual([]);

    const audit = await request(t.server).get('/api/v1/audit?action=audience.saved').set(auth(token));
    if (audit.status === 200) expect(JSON.stringify(audit.body)).toContain('audience.saved');
    // one day picked in the calendar means the whole of that day
    const today = new Date().toISOString().slice(0, 10);
    const day = await request(t.server)
      .get(`/api/v1/audit?action=audience.saved&from=${today}&to=${today}`)
      .set(auth(token));
    if (day.status === 200) expect(JSON.stringify(day.body)).toContain('audience.saved');
  });

  it('survey participation sorts and filters the whole list', async () => {
    const get = (x: string) => request(t.server).get(`/api/v1/participation?size=100${x}`).set(auth(token));
    const pts = async (dir: string) =>
      (await get(`&sort=points&dir=${dir}`).expect(200)).body.items.map((i: { points: number }) => i.points);
    const up = await pts('asc');
    expect(up).toEqual([...up].sort((a: number, b: number) => a - b));
    const down = await pts('desc');
    expect(down).toEqual([...down].sort((a: number, b: number) => b - a));
    expect((await get('&from=2000-01-01&to=2000-01-02').expect(200)).body.total).toBe(0);
    await get('&sort=secret').expect(400);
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
      expect(
        body.segments.some((s: { byPanel: Cell[] }) =>
          s.byPanel.some((b) => b.key === panel && (b.value ?? 0) > 0),
        ),
      ).toBe(true);
    expect(body.overlap.some((o: { a: string; b: string }) => o.a === o.b)).toBe(true);
    expect(Array.isArray(body.unmatched)).toBe(true);

    // A rule change shows up in the history with its reason.
    const seg = await request(t.server)
      .post('/api/v1/audience-segments')
      .set(auth(token))
      .send({ key: 'gamer', label: 'Gamers', minors: false, reason: 'Testing the history' })
      .expect(201);
    expect(seg.body.key).toBe('gamer');
    const again = (
      await request(t.server).get('/api/v1/audience-segments/insights').set(auth(token)).expect(200)
    ).body;
    expect(again.history[0]).toMatchObject({
      segment: 'gamer',
      action: 'segments.create',
      reason: 'Testing the history',
    });
    expect(again.segments.find((s: { key: string }) => s.key === 'gamer').people).toBe(0);

    // The analyst can't read connector settings, so no insights.
    await request(t.server).get('/api/v1/audience-segments/insights').set(auth(analyst)).expect(403);
  });

  it('previews what a rule does before it is added or removed', async () => {
    const { rules } = (await request(t.server).get('/api/v1/audience-segments').set(auth(token)).expect(200))
      .body;
    for (const panel of ['t2o', 'mfr', 'mho']) {
      const rule = rules.find(
        (x: { panel: string; status: string }) => x.panel === panel && x.status === 'active',
      );
      const q = { panel, sourceValue: rule.sourceValue, segment: rule.segment };
      const p = (
        await request(t.server)
          .get('/api/v1/audience-segments/rules/preview')
          .query(q)
          .set(auth(token))
          .expect(200)
      ).body;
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
    await request(t.server)
      .get('/api/v1/audience-segments/rules/preview')
      .query({ panel: 'mfr' })
      .set(auth(token))
      .expect(400);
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

describe('panellist directory: totals, smart search, needs-a-look filters, sort and load more', () => {
  const get = (q: string) => request(t.server).get(`/api/v1/panellists${q}`).set(auth(token));
  type Row = {
    id: string;
    panels: string[];
    birthYear: number | null;
    country: string | null;
    city: string | null;
    emailVerified: boolean;
    minor: boolean;
    issues: string[];
  };

  it('gives totals that match the list, on every panel', async () => {
    const all = (await get('/summary').expect(200)).body;
    expect(all.people).toBeGreaterThan(0);
    expect(all.verified).toBeLessThanOrEqual(all.people);
    expect(all.countries.length).toBeGreaterThan(0);
    for (const c of all.countries) expect(c.code).toMatch(/^[a-z]{2}$/);
    for (const panel of ['t2o', 'mfr', 'mho']) {
      const s = (await get(`/summary?panel=${panel}`).expect(200)).body;
      expect(s.people).toBeGreaterThan(0);
      const rows: Row[] = (await get(`/?panel=${panel}&limit=100`).expect(200)).body.items;
      for (const r of rows) expect(r.panels).toContain(panel);
      if (s.people <= 100) expect(rows.length).toBe(s.people);
    }
    // Filters on the tiles give the same number as the tile.
    expect((await get('/summary?verified=true').expect(200)).body.people).toBe(all.verified);
    expect((await get('/summary?multi=true').expect(200)).body.people).toBe(all.multiPanel);
    expect((await get('/summary?minor=true').expect(200)).body.people).toBe(all.teens);
    expect((await get('/summary?issue=no_location').expect(200)).body.people).toBe(all.noLocation);
    expect((await get('/summary?issue=under18_not_teen').expect(200)).body.people).toBe(all.under18NotTeen);
  });

  it('marks each row with what needs a look, and the issue filter returns only those rows', async () => {
    for (const issue of ['unverified_email', 'no_birth_year', 'under18_not_teen', 'no_location']) {
      const rows: Row[] = (await get(`/?issue=${issue}&limit=100`).expect(200)).body.items;
      for (const r of rows) expect(r.issues).toContain(issue);
    }
    const rows: Row[] = (await get('/?limit=100').expect(200)).body.items;
    for (const r of rows) {
      expect(r.issues.includes('unverified_email')).toBe(!r.emailVerified);
      expect(r.issues.includes('no_birth_year')).toBe(r.birthYear === null);
    }
    await get('/?issue=everything').expect(400);
  });

  it('finds people by the start of a city, and sorts by age with load more by offset', async () => {
    const rows: Row[] = (await get('/?limit=100').expect(200)).body.items;
    const withCity = rows.find((r) => r.city && r.city.length >= 3);
    if (withCity) {
      const start = withCity.city!.slice(0, 3);
      const found: Row[] = (await get(`/?q=${encodeURIComponent(start)}&limit=100`).expect(200)).body.items;
      expect(found.map((r) => r.id)).toContain(withCity.id);
    }
    // A search with LIKE wildcards matches them literally.
    expect((await get('/?q=%25').expect(200)).body.items).toEqual([]);

    const p1 = (await get('/?sort=youngest_born&limit=10').expect(200)).body;
    expect(p1.nextCursor).toBeNull();
    expect(p1.nextOffset).toBe(10);
    const p2 = (await get(`/?sort=youngest_born&limit=10&offset=${p1.nextOffset}`).expect(200)).body;
    const years = [...p1.items, ...p2.items]
      .map((r: Row) => r.birthYear)
      .filter((y): y is number => y !== null);
    expect(years).toEqual([...years].sort((a, b) => b - a));
    const ids = new Set([...p1.items, ...p2.items].map((r: Row) => r.id));
    expect(ids.size).toBe(p1.items.length + p2.items.length);
    await get('/?sort=random').expect(400);
  });
});
