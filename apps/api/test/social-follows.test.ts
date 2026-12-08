import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SHARED_BACKEND_CAPABILITIES } from '@madp/panel-contract';
import { ConnectorRegistry } from '../src/connectors/connector-registry.js';
import { startTestApp } from './helpers.js';

/**
 * Social follows (Panel API Contract 1.11.0, admin.social_follows) for T2O, MFR and MHO. A stand-in for the panel's
 * /api/v1/admin keeps the panels' rules (app/admin/socialfollows.js): one page at a time, approve credits once, an
 * approved request is final, a reason is needed. A panel build without 1.11.0 answers 501 before anything is sent.
 * MADP's own parts: audit of every look and decision, four eyes at the brand's amount, the copy behind the Panellists
 * "social follow verified" filter.
 */
const TOKEN = 'demo-panel-admin-token-0123456789';
const bearer = (t: string, brand: string) => ({ authorization: `Bearer ${t}`, 'x-madp-brand': brand });
const A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const MEMBER = 'cccccccccccccccccccccccc';
const PNG = Buffer.from('89504e470d0a1a0a', 'hex').toString('base64');

function fakePanel() {
  const seen: { method: string; path: string; body: Record<string, unknown>; query: string }[] = [];
  const rows = () => [
    {
      id: A,
      member: { id: MEMBER, name: 'Asha D.', email: 'a***@example.invalid' },
      platform: 'instagram',
      handle: '@asha',
      status: 'pending',
      points: 50,
      hasScreenshot: true,
      createdAt: '2026-12-08T05:00:00.000Z',
      decidedAt: null,
      decidedBy: null,
      reason: '',
    },
    {
      id: B,
      member: { id: 'dddddddddddddddddddddddd', name: 'Ravi D.', email: 'r***@example.invalid' },
      platform: 'facebook',
      handle: 'ravi.demo',
      status: 'pending',
      points: 30,
      hasScreenshot: false,
      createdAt: '2026-12-08T06:00:00.000Z',
      decidedAt: null,
      decidedBy: null,
      reason: '',
    },
  ];
  const state: Record<string, ReturnType<typeof rows>> = {};
  const read = (req: IncomingMessage) =>
    new Promise<string>((r) => {
      let s = '';
      req.on('data', (c) => (s += c));
      req.on('end', () => r(s));
    });
  const server: Server = createServer(async (req, res) => {
    const raw = await read(req);
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const ok = (data: unknown) => send(200, { status: 'success', data });
    const err = (status: number, code: string, message: string) =>
      send(status, { status: 'error', code, message });
    if (req.headers.authorization !== `Bearer ${TOKEN}`) return err(401, 'admin_auth', 'No token');
    const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const url = new URL(req.url!, 'http://x');
    const p = url.pathname;
    seen.push({ method: req.method!, path: p, body, query: url.search });
    const brand = String(req.headers['x-madp-origin'] ?? 'x');
    const list = (state[brand] ??= rows());
    if (req.method === 'GET' && p === '/api/v1/admin/social-follows') {
      const st = url.searchParams.get('status') ?? 'pending';
      const items = list.filter((x) => st === 'all' || x.status === st);
      return ok({
        total: items.length,
        page: Number(url.searchParams.get('page') ?? 1),
        pageSize: Number(url.searchParams.get('limit') ?? 50),
        counts: {
          pending: list.filter((x) => x.status === 'pending').length,
          approved: list.filter((x) => x.status === 'approved').length,
          rejected: list.filter((x) => x.status === 'rejected').length,
        },
        platforms: ['facebook', 'instagram'],
        items,
      });
    }
    const one = /^\/api\/v1\/admin\/social-follows\/([a-f0-9]{24})(\/decision)?$/.exec(p);
    if (one) {
      const row = list.find((x) => x.id === one[1]);
      if (!row) return err(404, 'not_found', 'Not found');
      if (req.method === 'GET' && !one[2])
        return ok({ ...row, screenshot: row.hasScreenshot ? { contentType: 'image/png', data: PNG } : null });
      if (req.method === 'POST' && one[2]) {
        if (row.status === 'approved') return err(409, 'bad_transition', 'Already approved');
        const before = row.status;
        row.status = body.decision === 'approve' ? 'approved' : 'rejected';
        row.reason = String(body.reason);
        return ok({
          id: row.id,
          member: row.member.id,
          before: { status: before },
          after: { status: row.status },
          points: row.points,
          credited: row.status === 'approved',
        });
      }
    }
    return err(404, 'not_found', 'Not found');
  });
  return { server, seen };
}

describe('social follows in MADP (contract 1.11.0)', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let panel: ReturnType<typeof fakePanel>;
  let sql: pg.Client;
  const tok: Record<string, string> = {};
  const offer = (brand: 't2o' | 'mfr' | 'mho', on: boolean) => {
    const contracts = (t.app.get(ConnectorRegistry) as unknown as { contracts: Map<string, unknown> })
      .contracts;
    contracts.set(brand, {
      source: 'discovered',
      version: on ? '1.11.0' : '1.10.0',
      capabilities: [...SHARED_BACKEND_CAPABILITIES, ...(on ? ['admin.social_follows'] : [])],
    });
  };
  const audit = async (action: string, brand: string) =>
    (
      await sql.query(
        'select target_id, reason, before, after, metadata, actor_id from audit_event where action = $1 and panel = $2 order by id desc limit 1',
        [action, brand],
      )
    ).rows[0];

  beforeAll(async () => {
    panel = fakePanel();
    await new Promise<void>((r) => panel.server.listen(0, '127.0.0.1', () => r()));
    const base = `http://127.0.0.1:${(panel.server.address() as AddressInfo).port}`;
    t = await startTestApp({
      T2O_API_BASE_URL: base,
      MFR_API_BASE_URL: base,
      MHO_API_BASE_URL: base,
      T2O_API_TOKEN: TOKEN,
      MFR_API_TOKEN: TOKEN,
      MHO_API_TOKEN: TOKEN,
    });
    sql = new pg.Client({ connectionString: t.dbUrl });
    await sql.connect();
    tok.super = (await t.adminToken('super_admin', 'sf.super@example.invalid')).token;
    tok.super2 = (await t.adminToken('super_admin', 'sf.super2@example.invalid')).token;
    tok.support = (await t.adminToken('support_agent', 'sf.support@example.invalid')).token;
  }, 120_000);
  afterAll(async () => {
    await sql?.end();
    await t?.stop();
    panel?.server.close();
  });

  it('an old panel build answers 501 with a "needs an update" message, and nothing reaches the panel', async () => {
    for (const brand of ['t2o', 'mfr', 'mho'] as const) {
      offer(brand, false);
      const before = panel.seen.length;
      const r = await request(t.server)
        .get('/api/v1/panel/social-follows')
        .set(bearer(tok.super!, brand))
        .expect(501);
      expect(r.body.code).toBe('capability_not_supported');
      expect(r.body.message).toMatch(/needs an update/);
      await request(t.server)
        .post(`/api/v1/panel/social-follows/${A}/decision`)
        .set(bearer(tok.super!, brand))
        .send({ decision: 'approve', reason: 'Screenshot shows the follow' })
        .expect(501);
      expect(panel.seen.length).toBe(before);
    }
  });

  it('lists each brand’s queue, keeps a copy and audits the look', async () => {
    for (const brand of ['t2o', 'mfr', 'mho'] as const) {
      offer(brand, true);
      const r = await request(t.server)
        .get('/api/v1/panel/social-follows?status=pending&platform=Instagram&page=1&limit=20')
        .set(bearer(tok.super!, brand))
        .expect(200);
      expect(r.body.total).toBe(2);
      expect(r.body.items[0]).toMatchObject({ id: A, handle: '@asha', awaiting: null });
      expect(r.body.fourEyesAt).toBeGreaterThan(0);
      const sent = panel.seen.at(-1)!;
      expect(sent.query).toContain('platform=instagram');
      expect(sent.query).toContain('limit=20');
      const a = await audit('social_follows.queue.view', brand);
      expect(a.metadata).toMatchObject({ status: 'pending', total: 2 });
      const copy = await sql.query(
        'select source_member_id, status, points from social_follow where panel = $1 order by source_id',
        [brand],
      );
      expect(copy.rows).toEqual([
        { source_member_id: MEMBER, status: 'pending', points: 50 },
        { source_member_id: 'dddddddddddddddddddddddd', status: 'pending', points: 30 },
      ]);
    }
    await request(t.server)
      .get('/api/v1/panel/social-follows?status=nope')
      .set(bearer(tok.super!, 'mfr'))
      .expect(400);
    await request(t.server)
      .get('/api/v1/panel/social-follows?member=x')
      .set(bearer(tok.super!, 'mfr'))
      .expect(400);
  });

  it('shows one request with its screenshot; the look is audited', async () => {
    const r = await request(t.server)
      .get(`/api/v1/panel/social-follows/${A}`)
      .set(bearer(tok.support!, 'mho'))
      .expect(200);
    expect(r.body.screenshot).toEqual({ contentType: 'image/png', data: PNG });
    const a = await audit('social_follow.view', 'mho');
    expect(a).toMatchObject({ target_id: A, metadata: { member: MEMBER, screenshot: true } });
  });

  it('a decision needs points.adjust and a reason', async () => {
    await request(t.server)
      .post(`/api/v1/panel/social-follows/${A}/decision`)
      .set(bearer(tok.support!, 't2o'))
      .send({ decision: 'approve', reason: 'Screenshot shows the follow' })
      .expect(403);
    await request(t.server)
      .post(`/api/v1/panel/social-follows/${A}/decision`)
      .set(bearer(tok.super!, 't2o'))
      .send({ decision: 'approve' })
      .expect(400);
  });

  it('approves (credited once) and rejects on each brand, audited; approved is final', async () => {
    for (const brand of ['t2o', 'mfr'] as const) {
      const r = await request(t.server)
        .post(`/api/v1/panel/social-follows/${A}/decision`)
        .set(bearer(tok.super!, brand))
        .send({ decision: 'approve', reason: 'Screenshot shows the follow' })
        .expect(201);
      expect(r.body).toMatchObject({ after: { status: 'approved' }, credited: true, points: 50 });
      expect(panel.seen.at(-1)!.body).toEqual({ decision: 'approve', reason: 'Screenshot shows the follow' });
      const a = await audit('social_follow.approve', brand);
      expect(a).toMatchObject({
        target_id: A,
        reason: 'Screenshot shows the follow',
        before: { status: 'pending' },
        after: { status: 'approved' },
        metadata: { member: MEMBER, platform: 'instagram', points: 50, credited: true },
      });
      await request(t.server)
        .post(`/api/v1/panel/social-follows/${A}/decision`)
        .set(bearer(tok.super!, brand))
        .send({ decision: 'reject', reason: 'Changed my mind later' })
        .expect(409);
      await request(t.server)
        .post(`/api/v1/panel/social-follows/${B}/decision`)
        .set(bearer(tok.super!, brand))
        .send({ decision: 'reject', reason: 'No screenshot was attached' })
        .expect(201);
      expect((await audit('social_follow.reject', brand)).target_id).toBe(B);
    }
  });

  it('at the brand’s four-eyes amount an approval waits for a second admin', async () => {
    await sql.query("update brand_setting set four_eyes_points = 40 where panel = 'mho'");
    const before = panel.seen.filter((s) => s.method === 'POST').length;
    const first = await request(t.server)
      .post(`/api/v1/panel/social-follows/${A}/decision`)
      .set(bearer(tok.super!, 'mho'))
      .send({ decision: 'approve', reason: 'Screenshot shows the follow' })
      .expect(201);
    expect(first.body).toMatchObject({ awaitingSecondAdmin: true, fourEyesAt: 40 });
    expect(panel.seen.filter((s) => s.method === 'POST').length).toBe(before);
    const q = await request(t.server)
      .get('/api/v1/panel/social-follows')
      .set(bearer(tok.super!, 'mho'))
      .expect(200);
    expect(q.body.items[0].awaiting).toMatchObject({ reason: 'Screenshot shows the follow' });
    const same = await request(t.server)
      .post(`/api/v1/panel/social-follows/${A}/decision`)
      .set(bearer(tok.super!, 'mho'))
      .send({ decision: 'approve', reason: 'Approving it again myself' })
      .expect(409);
    expect(same.body.code).toBe('four_eyes');
    // 30 points is under the amount: no second admin needed
    await request(t.server)
      .post(`/api/v1/panel/social-follows/${B}/decision`)
      .set(bearer(tok.super!, 'mho'))
      .send({ decision: 'approve', reason: 'Screenshot shows the follow' })
      .expect(201);
    const second = await request(t.server)
      .post(`/api/v1/panel/social-follows/${A}/decision`)
      .set(bearer(tok.super2!, 'mho'))
      .send({ decision: 'approve', reason: 'Checked the screenshot too' })
      .expect(201);
    expect(second.body).toMatchObject({ after: { status: 'approved' }, credited: true });
    const a = await audit('social_follow.approve', 'mho');
    expect(a.target_id).toBe(A);
    expect(a.metadata).toMatchObject({ requestReason: 'Screenshot shows the follow' });
    const copy = await sql.query(
      "select status, awaiting_by from social_follow where panel = 'mho' and source_id = $1",
      [A],
    );
    expect(copy.rows[0]).toEqual({ status: 'approved', awaiting_by: null });
  });

  it('Panellists filters people with a verified social follow', async () => {
    const mode = (await sql.query("select data_mode from social_follow where panel = 'mfr' limit 1")).rows[0]
      .data_mode;
    const person = (await sql.query('insert into master_person (data_mode) values ($1) returning id', [mode]))
      .rows[0].id;
    const si = (
      await sql.query(
        "insert into source_identity (data_mode, panel, source_member_id, master_person_id, source_category) values ($1, 'mfr', $2, $3, 'b2c') returning id",
        [mode, MEMBER, person],
      )
    ).rows[0].id;
    await sql.query(
      'insert into panel_membership (data_mode, master_person_id, panel, source_identity_id) values ($1, $2, $3, $4)',
      [mode, person, 'mfr', si],
    );
    const r = await request(t.server)
      .get('/api/v1/panellists?social=verified')
      .set(bearer(tok.super!, 'all'))
      .expect(200);
    expect(r.body.items.map((x: { id: string }) => x.id)).toEqual([person]);
    const sum = await request(t.server)
      .get('/api/v1/panellists/summary?social=verified&panel=mfr')
      .set(bearer(tok.super!, 'all'))
      .expect(200);
    expect(sum.body).toMatchObject({ people: 1, socialVerified: 1 });
    const none = await request(t.server)
      .get('/api/v1/panellists?social=verified&panel=t2o')
      .set(bearer(tok.super!, 'all'))
      .expect(200);
    expect(none.body.items).toEqual([]);
  });

  it('Refresh from the panel reads every page into the copy', async () => {
    const r = await request(t.server)
      .post('/api/v1/panel/social-follows/refresh')
      .set(bearer(tok.super!, 't2o'))
      .expect(201);
    expect(r.body).toMatchObject({ read: 2, total: 2, complete: true });
    expect((await audit('social_follows.refresh', 't2o')).metadata).toMatchObject({ read: 2 });
  });
});
