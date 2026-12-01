import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { BUILT_IN_PANEL_CODES } from '@madp/contracts';
import { Database } from '../src/db/database.js';
import { startTestApp } from './helpers.js';

/**
 * What the Connectors & sync screen reads, on DEMO data for all three panels: the history with load more and a panel
 * filter, the 24-hour and 7-day activity with each run's data mode, and the alert for three failed runs in a row.
 */
let t: Awaited<ReturnType<typeof startTestApp>>;
let token: string;
const get = (path: string) =>
  request(t.server)
    .get(`/api/v1${path}`)
    .set({ authorization: `Bearer ${token}` });
const exec = (q: ReturnType<typeof sql>) => t.app.get(Database).db.execute(q);

beforeAll(async () => {
  t = await startTestApp({ DEMO_POPULATION_SIZE: '40' });
  token = (await t.adminToken('super_admin')).token;
  for (const panel of BUILT_IN_PANEL_CODES) {
    await request(t.server)
      .post(`/api/v1/connectors/${panel}/import`)
      .set({ authorization: `Bearer ${token}` })
      .send({ dryRun: false })
      .expect(200);
    await request(t.server)
      .post(`/api/v1/connectors/${panel}/import`)
      .set({ authorization: `Bearer ${token}` })
      .send({ dryRun: true })
      .expect(200);
  }
});
afterAll(async () => t?.stop());

describe('connectors screen', () => {
  it('pages the history with before, and filters it by panel', async () => {
    const all = (await get('/imports?limit=200').expect(200)).body as {
      id: string;
      panel: string;
      createdAt: string;
    }[];
    expect(all.length).toBeGreaterThanOrEqual(6);
    const first = (await get('/imports?limit=2').expect(200)).body;
    expect(first.map((j: { id: string }) => j.id)).toEqual(all.slice(0, 2).map((j) => j.id));
    const next = (await get(`/imports?limit=2&before=${encodeURIComponent(first[1].createdAt)}`).expect(200))
      .body;
    for (const j of next) expect(Date.parse(j.createdAt)).toBeLessThan(Date.parse(first[1].createdAt));
    for (const panel of BUILT_IN_PANEL_CODES) {
      const rows = (await get(`/imports?panel=${panel}`).expect(200)).body;
      expect(rows.length).toBeGreaterThanOrEqual(2);
      for (const r of rows) expect(r.panel).toBe(panel);
      // A finished import keeps its final counts, without the progress stage.
      for (const r of rows.filter((x: { status: string }) => x.status === 'succeeded'))
        expect(r.counts.stage).toBeUndefined();
    }
    await get('/imports?limit=500').expect(400);
    await get('/imports?before=yesterday').expect(400);
  });

  it('gives each run of the last 24 hours and per day totals, with their data mode, for every panel', async () => {
    const a = (await get('/imports/activity').expect(200)).body;
    for (const panel of BUILT_IN_PANEL_CODES) {
      const runs = a.recent.filter((r: { panel: string }) => r.panel === panel);
      expect(runs.length).toBeGreaterThanOrEqual(2);
      for (const r of runs) expect(r.dataMode).toBe('demo');
      expect(runs.some((r: { dryRun: boolean }) => r.dryRun)).toBe(true);
      const real = runs.find((r: { dryRun: boolean }) => !r.dryRun);
      expect(real.people).toBeGreaterThan(0);
      const day = a.days.find((d: { panel: string }) => d.panel === panel);
      expect(day).toMatchObject({ dataMode: 'demo', failed: 0 });
      expect(day.runs).toBeGreaterThanOrEqual(2);
      // Test runs are left out of what changed.
      expect(day.people).toBe(
        runs
          .filter((r: { dryRun: boolean }) => !r.dryRun)
          .reduce((s: number, r: { people: number }) => s + r.people, 0),
      );
    }
  });

  it('raises an alert after three failed runs in a row, ignores test runs, and clears after a good run', async () => {
    expect((await get('/sync-alerts').expect(200)).body.items).toEqual([]);
    const fail = (dry: boolean, err = 'connect ECONNREFUSED') =>
      exec(sql`insert into import_job (data_mode, panel, kind, dry_run, status, error, started_at, finished_at)
        values ('demo', 'mfr', 'sync', ${dry}, 'failed', ${err}, now(), now())`);
    await fail(false);
    await fail(false);
    await fail(true);
    expect((await get('/sync-alerts').expect(200)).body.items).toEqual([]);
    await fail(false, 'HTTP 401 token expired');
    const items = (await get('/sync-alerts').expect(200)).body.items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ panel: 'mfr', failedInARow: 3, lastError: 'HTTP 401 token expired' });
    // Live-mode failures do not count while the panel runs on DEMO data.
    await exec(sql`insert into import_job (data_mode, panel, kind, dry_run, status, error, started_at, finished_at)
      select 'live', 't2o', 'sync', false, 'failed', 'x', now(), now() from generate_series(1, 3)`);
    expect((await get('/sync-alerts').expect(200)).body.items.map((i: { panel: string }) => i.panel)).toEqual(
      ['mfr'],
    );
    await exec(sql`insert into import_job (data_mode, panel, kind, dry_run, status, started_at, finished_at)
      values ('demo', 'mfr', 'sync', false, 'succeeded', now(), now())`);
    expect((await get('/sync-alerts').expect(200)).body.items).toEqual([]);
  });
});
