import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';

/**
 * Engagement streaks, Rewards redemptions and Data requests for a panel whose admin API doesn't serve them (T2O and
 * MHO today): MADP answers from its own synced copy, read-only, and says so with `source: 'madp_copy'`. The stand-in
 * panel answers 404 to these routes, as an older backend does (a panel that doesn't declare the capability gets a 501
 * from MADP itself before any call, and takes the same path).
 */
const SECRET = 'demo-panel-admin-secret-0123456789abcdef0123';
const bearer = (t: string, brand: string) => ({ authorization: `Bearer ${t}`, 'x-madp-brand': brand });

function fakePanel() {
  const read = (req: IncomingMessage) =>
    new Promise<void>((r) => {
      req.on('data', () => undefined);
      req.on('end', () => r());
    });
  const server: Server = createServer(async (req, res) => {
    await read(req);
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    return send(404, { status: 'error', code: 'not_found', message: 'Not found' });
  });
  return { server };
}

describe("panel screens from MADP's synced copy", () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let panel: ReturnType<typeof fakePanel>;
  let sql: pg.Client;
  let token = '';

  beforeAll(async () => {
    panel = fakePanel();
    await new Promise<void>((r) => panel.server.listen(0, '127.0.0.1', () => r()));
    const base = `http://127.0.0.1:${(panel.server.address() as AddressInfo).port}`;
    t = await startTestApp({ PANEL_ADMIN_API_SECRET: SECRET, T2O_ADMIN_API_BASE_URL: base, MFR_ADMIN_API_BASE_URL: base, MHO_ADMIN_API_BASE_URL: base });
    sql = new pg.Client({ connectionString: t.dbUrl });
    await sql.connect();
    token = (await t.adminToken('super_admin', 'me.copy@example.invalid')).token;

    const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    for (const panelCode of ['t2o', 'mho'] as const) {
      const person = (await sql.query("insert into master_person (data_mode) values ('demo') returning id")).rows[0].id;
      const si = (
        await sql.query(
          "insert into source_identity (data_mode, panel, source_member_id, master_person_id, source_category) values ('demo', $1, $2, $3, 'b2c') returning id",
          [panelCode, `demo-${panelCode}-1`, person],
        )
      ).rows[0].id;
      const pm = (
        await sql.query("insert into panel_membership (data_mode, master_person_id, panel, source_identity_id) values ('demo', $1, $2, $3) returning id", [person, panelCode, si])
      ).rows[0].id;
      // active today, yesterday and the day before: one current streak of 3 days
      for (const [ref, ago] of [['r1', 0], ['r2', 1], ['r3', 2], ['r4', 10]] as const)
        await sql.query(
          "insert into survey_participation (data_mode, panel, panel_membership_id, source_response_id, survey_slug, status, points, started_at, source_updated_at) values ('demo', $1, $2, $3, 'demo-survey', 'complete', 100, $4, $4)",
          [panelCode, pm, `${panelCode}-${ref}`, day(ago)],
        );
      const acc = (
        await sql.query("insert into loyalty_account (data_mode, panel, panel_membership_id, source_member_id) values ('demo', $1, $2, $3) returning id", [panelCode, pm, `demo-${panelCode}-1`])
      ).rows[0].id;
      for (const [ref, bucket, points] of [['a', 'approved', 500], ['b', 'redeemed', -250], ['c', 'redeemed', -100]] as const)
        await sql.query(
          "insert into reward_ledger (data_mode, panel, account_id, source_kind, source_ref, seq, bucket, points, entry_kind, category, reference) values ('demo', $1, $2, 'reward', $3, 1, $4, $5, 'mirror', 'redemption', 'demo-gift-card')",
          [panelCode, acc, `${panelCode}-${ref}`, bucket, points],
        );
      // a second member who only signed up today (no surveys): the sign-up day is an activity day
      const p2 = (await sql.query("insert into master_person (data_mode) values ('demo') returning id")).rows[0].id;
      const si2 = (
        await sql.query(
          "insert into source_identity (data_mode, panel, source_member_id, master_person_id, source_category, source_created_at, timezone) values ('demo', $1, $2, $3, 'b2c', now() - interval '1 minute', 'Asia/Kolkata') returning id",
          [panelCode, `demo-${panelCode}-2`, p2],
        )
      ).rows[0].id;
      await sql.query("insert into panel_membership (data_mode, master_person_id, panel, source_identity_id) values ('demo', $1, $2, $3)", [p2, panelCode, si2]);
      await sql.query(
        "insert into privacy_request (data_mode, master_person_id, kind, panels, status, reference, due_at, created_by) values ('demo', $1, 'deletion', $2, 'received', $3, now() + interval '30 days', $1)",
        [person, [panelCode], `demo-ticket-${panelCode}`],
      );
      await sql.query(
        "insert into privacy_request (data_mode, master_person_id, kind, panels, status, reference, due_at, created_by) values ('demo', $1, 'access', $2, 'completed', 'demo-done', now(), $1)",
        [person, [panelCode]],
      );
    }
  }, 120_000);
  afterAll(async () => {
    await sql?.end();
    await t?.stop();
    panel?.server.close();
  });

  it('builds streaks from activity days (surveys and sign-ups) on T2O and MHO', async () => {
    for (const brand of ['t2o', 'mho']) {
      const r = await request(t.server).get('/api/v1/panel/engagement/streaks?days=14').set(bearer(token, brand)).expect(200);
      expect(r.body).toMatchObject({ source: 'madp_copy', days: 14, currentStreaks: { '1-6': 2, '7-29': 0, '30+': 0 } });
      expect(r.body.perDay).toHaveLength(14);
      expect(r.body.perDay.reduce((a: number, d: { members: number }) => a + d.members, 0)).toBe(5);
    }
  });

  it('lists redeemed points from the reward ledger, with no queue or payout details', async () => {
    for (const brand of ['t2o', 'mho']) {
      const r = await request(t.server).get('/api/v1/panel/redemptions?status=open').set(bearer(token, brand)).expect(200);
      expect(r.body).toMatchObject({ source: 'madp_copy', counts: {}, redeemed: { entries: 2, points: 350, members: 1 } });
      expect(r.body.items).toHaveLength(2);
      expect(r.body.items[0]).toMatchObject({ status: 'fulfilled', member: null, item: { title: 'demo-gift-card' } });
      expect(r.body.items.map((i: { points: number }) => i.points).sort()).toEqual([100, 250]);
    }
  });

  it("lists MADP's own open privacy requests for the panel, without names or e-mails", async () => {
    for (const brand of ['t2o', 'mho']) {
      const r = await request(t.server).get('/api/v1/panel/data-requests?status=open').set(bearer(token, brand)).expect(200);
      expect(r.body).toMatchObject({ source: 'madp_copy', total: 1 });
      expect(r.body.items[0]).toMatchObject({ kind: 'deletion', status: 'received', reason: `demo-ticket-${brand}`, member: null, ageDays: 0 });
      const all = await request(t.server).get('/api/v1/panel/data-requests?status=all').set(bearer(token, brand)).expect(200);
      expect(all.body.total).toBe(2);
    }
  });
});
