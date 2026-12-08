import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SHARED_BACKEND_CAPABILITIES } from '@madp/panel-contract';
import { ConnectorRegistry } from '../src/connectors/connector-registry.js';
import { startTestApp } from './helpers.js';

/**
 * Member ratings (Panel API Contract 1.12.0, admin.ratings) for T2O, MFR and MHO. A stand-in for the panel's
 * /api/v1/admin keeps the panels' rules (app/admin/ratings.js): newest first, approve shows a rating on the site,
 * reject hides it, the same decision twice is 409, a reason is needed. A panel build without 1.12.0 answers 501 before
 * anything is sent. MADP's own parts: audit of every look and decision, permissions.
 */
const TOKEN = 'demo-panel-admin-token-0123456789';
const bearer = (t: string, brand: string) => ({ authorization: `Bearer ${t}`, 'x-madp-brand': brand });
const A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const MEMBER = 'cccccccccccccccccccccccc';

function fakePanel() {
  const seen: { method: string; path: string; body: Record<string, unknown>; query: string }[] = [];
  const rows = () => [
    {
      id: B,
      member: {
        id: 'dddddddddddddddddddddddd',
        name: 'Ravi D.',
        email: 'r***@example.invalid',
        country: 'IN',
      },
      rating: 2,
      message: 'Too many screen-outs this week.',
      status: 'pending',
      createdAt: '2026-12-08T06:00:00.000Z',
      decidedAt: null as string | null,
      decidedBy: null as string | null,
      reason: '',
    },
    {
      id: A,
      member: { id: MEMBER, name: 'Asha D.', email: 'a***@example.invalid', country: 'IN' },
      rating: 5,
      message: 'Quick payouts and friendly support.',
      status: 'pending',
      createdAt: '2026-12-08T05:00:00.000Z',
      decidedAt: null as string | null,
      decidedBy: null as string | null,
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
    if (req.method === 'GET' && p === '/api/v1/admin/ratings') {
      const st = url.searchParams.get('status') ?? 'pending';
      const stars = Number(url.searchParams.get('rating') ?? 0);
      const items = list.filter((x) => (st === 'all' || x.status === st) && (!stars || x.rating === stars));
      const live = list.filter((x) => x.status === 'approved');
      return ok({
        total: items.length,
        page: Number(url.searchParams.get('page') ?? 1),
        pageSize: Number(url.searchParams.get('limit') ?? 50),
        counts: {
          pending: list.filter((x) => x.status === 'pending').length,
          approved: live.length,
          rejected: list.filter((x) => x.status === 'rejected').length,
        },
        average: live.length ? live.reduce((a, x) => a + x.rating, 0) / live.length : null,
        items,
      });
    }
    const one = /^\/api\/v1\/admin\/ratings\/([a-f0-9]{24})(\/decision)?$/.exec(p);
    if (one) {
      const row = list.find((x) => x.id === one[1]);
      if (!row) return err(404, 'not_found', 'Not found');
      if (req.method === 'GET' && !one[2]) return ok(row);
      if (req.method === 'POST' && one[2]) {
        const to = body.decision === 'approve' ? 'approved' : 'rejected';
        if (row.status === to) return err(409, 'bad_transition', 'Already');
        const before = row.status;
        row.status = to;
        row.reason = String(body.reason);
        row.decidedAt = new Date().toISOString();
        row.decidedBy = 'madp:admin';
        return ok({ id: row.id, member: row.member.id, before: { status: before }, after: { status: to } });
      }
    }
    return err(404, 'not_found', 'Not found');
  });
  return { server, seen };
}

describe('member ratings in MADP (contract 1.12.0)', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let panel: ReturnType<typeof fakePanel>;
  let sql: pg.Client;
  const tok: Record<string, string> = {};
  const offer = (brand: 't2o' | 'mfr' | 'mho', on: boolean) => {
    const contracts = (t.app.get(ConnectorRegistry) as unknown as { contracts: Map<string, unknown> })
      .contracts;
    contracts.set(brand, {
      source: 'discovered',
      version: on ? '1.12.0' : '1.11.0',
      capabilities: [...SHARED_BACKEND_CAPABILITIES, ...(on ? ['admin.ratings'] : [])],
    });
  };
  const audit = async (action: string, brand: string) =>
    (
      await sql.query(
        'select target_id, reason, before, after, metadata from audit_event where action = $1 and panel = $2 order by id desc limit 1',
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
    tok.super = (await t.adminToken('super_admin', 'rt.super@example.invalid')).token;
    tok.support = (await t.adminToken('support_agent', 'rt.support@example.invalid')).token;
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
        .get('/api/v1/panel/ratings')
        .set(bearer(tok.super!, brand))
        .expect(501);
      expect(r.body.code).toBe('capability_not_supported');
      expect(r.body.message).toMatch(/needs an update/);
      await request(t.server)
        .post(`/api/v1/panel/ratings/${A}/decision`)
        .set(bearer(tok.super!, brand))
        .send({ decision: 'approve', reason: 'Fair and polite review' })
        .expect(501);
      expect(panel.seen.length).toBe(before);
    }
  });

  it('lists each brand’s ratings newest first and audits the look', async () => {
    for (const brand of ['t2o', 'mfr', 'mho'] as const) {
      offer(brand, true);
      const r = await request(t.server)
        .get('/api/v1/panel/ratings?status=pending&page=1&limit=20')
        .set(bearer(tok.support!, brand))
        .expect(200);
      expect(r.body.total).toBe(2);
      expect(r.body.items.map((x: { id: string }) => x.id)).toEqual([B, A]);
      expect(r.body.average).toBeNull();
      expect(panel.seen.at(-1)!.query).toContain('limit=20');
      expect((await audit('ratings.queue.view', brand)).metadata).toMatchObject({
        status: 'pending',
        total: 2,
      });
    }
    const five = await request(t.server)
      .get(`/api/v1/panel/ratings?status=all&rating=5&member=${MEMBER}`)
      .set(bearer(tok.super!, 'mfr'))
      .expect(200);
    expect(five.body.items.map((x: { id: string }) => x.id)).toEqual([A]);
    expect(panel.seen.at(-1)!.query).toContain('rating=5');
    expect(panel.seen.at(-1)!.query).toContain(`member=${MEMBER}`);
    await request(t.server)
      .get('/api/v1/panel/ratings?status=nope')
      .set(bearer(tok.super!, 'mfr'))
      .expect(400);
    await request(t.server).get('/api/v1/panel/ratings?rating=6').set(bearer(tok.super!, 'mfr')).expect(400);
    await request(t.server).get('/api/v1/panel/ratings').expect(401);
  });

  it('shows one rating, audited', async () => {
    const r = await request(t.server)
      .get(`/api/v1/panel/ratings/${A}`)
      .set(bearer(tok.support!, 'mho'))
      .expect(200);
    expect(r.body).toMatchObject({ id: A, rating: 5, status: 'pending' });
    expect(await audit('rating.view', 'mho')).toMatchObject({ target_id: A, metadata: { member: MEMBER } });
    await request(t.server).get('/api/v1/panel/ratings/nope').set(bearer(tok.super!, 'mho')).expect(400);
  });

  it('a decision needs content.manage and a reason', async () => {
    await request(t.server)
      .post(`/api/v1/panel/ratings/${A}/decision`)
      .set(bearer(tok.support!, 't2o'))
      .send({ decision: 'approve', reason: 'Fair and polite review' })
      .expect(403);
    await request(t.server)
      .post(`/api/v1/panel/ratings/${A}/decision`)
      .set(bearer(tok.super!, 't2o'))
      .send({ decision: 'approve' })
      .expect(400);
    await request(t.server)
      .post(`/api/v1/panel/ratings/${A}/decision`)
      .set(bearer(tok.super!, 't2o'))
      .send({ decision: 'approve', reason: 'ok' })
      .expect(400);
  });

  it('approves, takes down and rejects on every brand, audited; the same decision twice is refused', async () => {
    for (const brand of ['t2o', 'mfr', 'mho'] as const) {
      const r = await request(t.server)
        .post(`/api/v1/panel/ratings/${A}/decision`)
        .set(bearer(tok.super!, brand))
        .send({ decision: 'approve', reason: 'Fair and polite review' })
        .expect(201);
      expect(r.body).toMatchObject({ before: { status: 'pending' }, after: { status: 'approved' } });
      expect(panel.seen.at(-1)!.body).toEqual({ decision: 'approve', reason: 'Fair and polite review' });
      expect(await audit('rating.approve', brand)).toMatchObject({
        target_id: A,
        reason: 'Fair and polite review',
        before: { status: 'pending' },
        after: { status: 'approved' },
        metadata: { member: MEMBER, rating: 5 },
      });
      const posts = panel.seen.filter((s) => s.method === 'POST').length;
      const again = await request(t.server)
        .post(`/api/v1/panel/ratings/${A}/decision`)
        .set(bearer(tok.super!, brand))
        .send({ decision: 'approve', reason: 'Approving it once more' })
        .expect(409);
      expect(again.body.code).toBe('bad_transition');
      expect(panel.seen.filter((s) => s.method === 'POST').length).toBe(posts);
      const list = await request(t.server)
        .get('/api/v1/panel/ratings?status=approved')
        .set(bearer(tok.super!, brand))
        .expect(200);
      expect(list.body.average).toBe(5);
      // an approved rating can be taken down later
      await request(t.server)
        .post(`/api/v1/panel/ratings/${A}/decision`)
        .set(bearer(tok.super!, brand))
        .send({ decision: 'reject', reason: 'Member asked to remove it' })
        .expect(201);
      expect(await audit('rating.reject', brand)).toMatchObject({
        target_id: A,
        before: { status: 'approved' },
        after: { status: 'rejected' },
      });
      await request(t.server)
        .post(`/api/v1/panel/ratings/${B}/decision`)
        .set(bearer(tok.super!, brand))
        .send({ decision: 'reject', reason: 'Not about the panel' })
        .expect(201);
    }
  });
});
