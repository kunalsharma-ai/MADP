import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SHARED_BACKEND_CAPABILITIES } from '@madp/panel-contract';
import { ConnectorRegistry } from '../src/connectors/connector-registry.js';
import { startTestApp } from './helpers.js';

/**
 * Team chat (Panel API Contract 1.13.0, admin.chat). A stand-in for the panel's /api/v1/admin/chat keeps MFR's rules
 * (app/admin/chat.js): open and waiting by default, a team reply makes the conversation waiting (or closed with close)
 * and clears the team's unread count, the same clientId twice stores one message. T2O and MHO have no member chat:
 * their builds do not declare admin.chat and MADP answers 501 before anything is sent. MADP's own parts: permissions,
 * the {placeholder} guard, and an audit of every look and change without the message text.
 */
const TOKEN = 'demo-panel-admin-token-0123456789';
const bearer = (t: string, brand: string) => ({ authorization: `Bearer ${t}`, 'x-madp-brand': brand });
const T = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const MEMBER = 'cccccccccccccccccccccccc';

function fakePanel() {
  const seen: { method: string; path: string; body: Record<string, unknown>; query: string }[] = [];
  const thread = {
    id: T,
    status: 'open',
    topic: 'points',
    segment: 'consumer',
    assignedTo: '',
    messages: 1,
    unread: 1,
    memberUnread: 0,
    last: { at: '2026-12-09T05:00:00.000Z', from: 'member', text: 'My points did not arrive' },
    late: false,
    member: {
      id: MEMBER,
      name: 'Asha D.',
      email: 'a***@example.invalid',
      segment: 'consumer',
      country: 'IN',
    },
    createdAt: '2026-12-09T05:00:00.000Z',
    updatedAt: '2026-12-09T05:00:00.000Z',
  };
  const conversation: Record<string, unknown>[] = [
    {
      id: 'dddddddddddddddddddddddd',
      from: 'member',
      text: 'My points did not arrive',
      agent: null,
      at: '2026-12-09T05:00:00.000Z',
      readAt: null,
      clientId: null,
    },
  ];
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
    if (req.method === 'GET' && p === '/api/v1/admin/chat/summary')
      return ok({
        unread: thread.unread ? 1 : 0,
        open: thread.status === 'open' ? 1 : 0,
        late: 0,
        lateHours: 24,
      });
    if (req.method === 'GET' && p === '/api/v1/admin/chat/threads') {
      const st = url.searchParams.get('status');
      const match = st === 'all' || (st ? thread.status === st : thread.status !== 'closed');
      const items = match && (url.searchParams.get('unread') !== '1' || thread.unread) ? [thread] : [];
      return ok({
        items,
        total: items.length,
        page: 1,
        pageSize: 30,
        summary: { open: 1, waiting: 0, closed: 0, unread: 1, late: 0, lateHours: 24 },
      });
    }
    const one = /^\/api\/v1\/admin\/chat\/threads\/([a-f0-9]{24})(\/reply|\/read|\/status)?$/.exec(p);
    if (one) {
      if (one[1] !== T) return err(404, 'not_found', 'Conversation not found');
      if (req.method === 'GET' && !one[2]) return ok({ ...thread, conversation, more: false });
      if (req.method === 'PUT' && !one[2]) {
        thread.assignedTo = String(body.assignedTo ?? '').toLowerCase();
        return ok({ id: T, assignedTo: thread.assignedTo, topic: thread.topic });
      }
      if (req.method === 'POST' && one[2] === '/reply') {
        const dup = conversation.find((m) => body.clientId && m.clientId === body.clientId);
        if (dup)
          return ok({
            message: dup,
            status: thread.status,
            duplicate: true,
            emailSent: false,
            pushSent: false,
            emailReason: '',
          });
        const m = {
          id: `e${String(conversation.length).padStart(23, '0')}`,
          from: 'team',
          text: String(body.message),
          agent: 'MFR team',
          at: new Date().toISOString(),
          readAt: null,
          clientId: (body.clientId as string) ?? null,
        };
        conversation.push(m);
        thread.status = body.close ? 'closed' : 'waiting';
        thread.unread = 0;
        return ok({
          message: m,
          status: thread.status,
          duplicate: false,
          emailSent: false,
          pushSent: false,
          emailReason: 'switch_off',
        });
      }
      if (req.method === 'POST' && one[2] === '/read') {
        thread.unread = 0;
        return ok({ id: T, unread: 0, teamReadAt: new Date().toISOString() });
      }
      if (req.method === 'POST' && one[2] === '/status') {
        const before = thread.status;
        thread.status = String(body.status);
        return ok({ before: { status: before }, after: { status: thread.status } });
      }
    }
    return err(404, 'not_found', 'Not found');
  });
  return { server, seen, thread };
}

describe('team chat in MADP (contract 1.13.0)', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let panel: ReturnType<typeof fakePanel>;
  let sql: pg.Client;
  const tok: Record<string, string> = {};
  const offer = (brand: 't2o' | 'mfr' | 'mho', on: boolean) => {
    const contracts = (t.app.get(ConnectorRegistry) as unknown as { contracts: Map<string, unknown> })
      .contracts;
    contracts.set(brand, {
      source: 'discovered',
      version: on ? '1.13.0' : '1.12.0',
      capabilities: [...SHARED_BACKEND_CAPABILITIES, ...(on ? ['admin.chat'] : [])],
    });
  };
  const audit = async (action: string, brand: string) =>
    (
      await sql.query(
        'select target_id, before, after, metadata from audit_event where action = $1 and panel = $2 order by id desc limit 1',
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
    tok.super = (await t.adminToken('super_admin', 'tc.super@example.invalid')).token;
    tok.support = (await t.adminToken('support_agent', 'tc.support@example.invalid')).token;
    tok.analyst = (await t.adminToken('read_only_analyst', 'tc.analyst@example.invalid')).token;
  }, 120_000);
  afterAll(async () => {
    await sql?.end();
    await t?.stop();
    panel?.server.close();
  });

  it('a panel without admin.chat (T2O, MHO today) answers 501 and nothing reaches the panel', async () => {
    for (const brand of ['t2o', 'mfr', 'mho'] as const) {
      offer(brand, false);
      const before = panel.seen.length;
      const r = await request(t.server)
        .get('/api/v1/panel/chat/threads')
        .set(bearer(tok.super!, brand))
        .expect(501);
      expect(r.body.code).toBe('capability_not_supported');
      await request(t.server).get('/api/v1/panel/chat/summary').set(bearer(tok.super!, brand)).expect(501);
      await request(t.server)
        .post(`/api/v1/panel/chat/threads/${T}/reply`)
        .set(bearer(tok.super!, brand))
        .send({ message: 'Hello' })
        .expect(501);
      expect(panel.seen.length).toBe(before);
    }
  });

  it('lists conversations and counts, audited; reading needs support.read', async () => {
    offer('mfr', true);
    const s = await request(t.server)
      .get('/api/v1/panel/chat/summary')
      .set(bearer(tok.support!, 'mfr'))
      .expect(200);
    expect(s.body).toEqual({ unread: 1, open: 1, late: 0, lateHours: 24 });
    const r = await request(t.server)
      .get('/api/v1/panel/chat/threads?unread=1')
      .set(bearer(tok.support!, 'mfr'))
      .expect(200);
    expect(r.body.items.map((x: { id: string }) => x.id)).toEqual([T]);
    expect(r.body.summary).toMatchObject({ open: 1, unread: 1 });
    // "active" (the default) leaves status to the panel: open and waiting
    expect(panel.seen.at(-1)!.query).not.toContain('status=');
    expect(panel.seen.at(-1)!.query).toContain('unread=1');
    expect((await audit('chat.queue.view', 'mfr')).metadata).toMatchObject({
      status: 'active',
      unread: true,
    });
    await request(t.server)
      .get('/api/v1/panel/chat/threads?status=closed')
      .set(bearer(tok.super!, 'mfr'))
      .expect(200);
    expect(panel.seen.at(-1)!.query).toContain('status=closed');
    await request(t.server)
      .get('/api/v1/panel/chat/threads?status=nope')
      .set(bearer(tok.super!, 'mfr'))
      .expect(400);
    await request(t.server).get('/api/v1/panel/chat/threads').set(bearer(tok.analyst!, 'mfr')).expect(403);
    await request(t.server).get('/api/v1/panel/chat/threads').expect(401);
  });

  it('opens one conversation, audited without the text', async () => {
    const r = await request(t.server)
      .get(`/api/v1/panel/chat/threads/${T}`)
      .set(bearer(tok.support!, 'mfr'))
      .expect(200);
    expect(r.body.conversation).toHaveLength(1);
    expect(r.body.member.email).toBe('a***@example.invalid');
    const a = await audit('chat.view', 'mfr');
    expect(a).toMatchObject({ target_id: T, metadata: { member: MEMBER } });
    expect(JSON.stringify(a)).not.toContain('points did not arrive');
    await request(t.server).get('/api/v1/panel/chat/threads/nope').set(bearer(tok.super!, 'mfr')).expect(400);
  });

  it('replies (support.reply), refuses {placeholders}, keeps one message per clientId, audits without the text', async () => {
    await request(t.server)
      .post(`/api/v1/panel/chat/threads/${T}/reply`)
      .set(bearer(tok.analyst!, 'mfr'))
      .send({ message: 'Hello' })
      .expect(403);
    const before = panel.seen.length;
    const bad = await request(t.server)
      .post(`/api/v1/panel/chat/threads/${T}/reply`)
      .set(bearer(tok.support!, 'mfr'))
      .send({ message: 'Hi {{member_first_name}}, we checked it.' })
      .expect(422);
    expect(bad.body.message).toMatch(/member_first_name/);
    await request(t.server)
      .post(`/api/v1/panel/chat/threads/${T}/reply`)
      .set(bearer(tok.support!, 'mfr'))
      .send({ message: '   ' })
      .expect(400);
    expect(panel.seen.length).toBe(before);
    const r = await request(t.server)
      .post(`/api/v1/panel/chat/threads/${T}/reply`)
      .set(bearer(tok.support!, 'mfr'))
      .send({ message: 'Hi Asha, your points are on the way.', clientId: 'click-123456' })
      .expect(201);
    expect(r.body).toMatchObject({ status: 'waiting', duplicate: false, emailSent: false });
    expect(panel.seen.at(-1)!.body).toEqual({
      message: 'Hi Asha, your points are on the way.',
      agentName: expect.stringMatching(/^Team .+ Support$/), // the team, never the admin's own name
      close: false,
      clientId: 'click-123456',
    });
    const a = await audit('chat.reply', 'mfr');
    expect(a).toMatchObject({
      target_id: T,
      after: { status: 'waiting' },
      metadata: { closed: false, emailReason: 'switch_off' },
    });
    expect(JSON.stringify(a)).not.toContain('points are on the way');
    const again = await request(t.server)
      .post(`/api/v1/panel/chat/threads/${T}/reply`)
      .set(bearer(tok.support!, 'mfr'))
      .send({ message: 'Hi Asha, your points are on the way.', clientId: 'click-123456' })
      .expect(201);
    expect(again.body.duplicate).toBe(true);
    const closed = await request(t.server)
      .post(`/api/v1/panel/chat/threads/${T}/reply`)
      .set(bearer(tok.support!, 'mfr'))
      .send({ message: 'Done, closing this chat.', close: true })
      .expect(201);
    expect(closed.body.status).toBe('closed');
  });

  it('marks read, reopens and assigns, audited', async () => {
    await request(t.server)
      .post(`/api/v1/panel/chat/threads/${T}/read`)
      .set(bearer(tok.support!, 'mfr'))
      .expect(201);
    expect(await audit('chat.read', 'mfr')).toMatchObject({ target_id: T });
    const s = await request(t.server)
      .post(`/api/v1/panel/chat/threads/${T}/status`)
      .set(bearer(tok.support!, 'mfr'))
      .send({ status: 'open' })
      .expect(201);
    expect(s.body).toEqual({ before: { status: 'closed' }, after: { status: 'open' } });
    expect(await audit('chat.status', 'mfr')).toMatchObject({
      before: { status: 'closed' },
      after: { status: 'open' },
    });
    await request(t.server)
      .post(`/api/v1/panel/chat/threads/${T}/status`)
      .set(bearer(tok.support!, 'mfr'))
      .send({ status: 'deleted' })
      .expect(400);
    const a = await request(t.server)
      .put(`/api/v1/panel/chat/threads/${T}`)
      .set(bearer(tok.support!, 'mfr'))
      .send({ assignedTo: 'Riya@Example.invalid' })
      .expect(200);
    expect(a.body.assignedTo).toBe('riya@example.invalid');
    expect(await audit('chat.assign', 'mfr')).toMatchObject({
      after: { assignedTo: 'riya@example.invalid' },
    });
    await request(t.server)
      .post(`/api/v1/panel/chat/threads/${T}/status`)
      .set(bearer(tok.analyst!, 'mfr'))
      .send({ status: 'closed' })
      .expect(403);
  });
});
