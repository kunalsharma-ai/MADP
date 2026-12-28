import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import pg from 'pg';
import request from 'supertest';
import { signPanelAdmin } from '@madp/connectors';
import { ConnectorRegistry } from '../src/connectors/connector-registry.js';
import { startTestApp } from './helpers.js';

/**
 * Super admin step 3b (ticket desk, portal messages, help centre) through MADP. A stand-in for the panel's /api/v1/admin checks the signature the way the real one
 * does (kunalsharma-ai/MFR#52) and answers with fixed DEMO data.
 */
type T = Awaited<ReturnType<typeof startTestApp>>;
const SECRET = 'demo-panel-admin-secret-0123456789abcdef0123';
const bearer = (t: string, brand?: string) => ({
  authorization: `Bearer ${t}`,
  ...(brand ? { 'x-madp-brand': brand } : {}),
});
const ADULT = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const TEEN = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const SURVEY = 'cccccccccccccccccccccccc';
const ADJ = 'dddddddddddddddddddddddd';

interface Seen {
  method: string;
  path: string;
  origin: string;
  actor: string;
  body: Record<string, unknown> | undefined;
}

function fakePanel() {
  const seen: Seen[] = [];
  const read = (req: IncomingMessage) =>
    new Promise<string>((r) => {
      let s = '';
      req.on('data', (c) => (s += c));
      req.on('end', () => r(s));
    });
  const server: Server = createServer(async (req, res) => {
    const raw = await read(req);
    const h = (k: string) => String(req.headers[k] ?? '');
    const want = await signPanelAdmin(SECRET, {
      timestamp: h('x-madp-timestamp'),
      nonce: h('x-madp-nonce'),
      method: req.method!,
      path: req.url!,
      origin: h('x-madp-origin'),
      actor: h('x-madp-actor'),
      body: raw,
    });
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (h('x-madp-signature') !== want)
      return send(401, { status: 'error', code: 'admin_auth', message: 'Bad' });
    const url = new URL(req.url!, 'http://x');
    const body = raw ? JSON.parse(raw) : undefined;
    seen.push({
      method: req.method!,
      path: req.url!,
      origin: h('x-madp-origin'),
      actor: h('x-madp-actor'),
      body,
    });
    const ok = (data: unknown) => send(200, { status: 'success', data });
    const p = url.pathname;
    const V = '/api/v1/admin';
    if (p === `${V}/tickets`) return ok({ items: [], total: 2, page: 1, pageSize: 50, counts: { new: 2 } });
    if (p === `${V}/tickets/${ADULT}` && req.method === 'PUT')
      return ok({ before: { assignedTo: null }, after: body });
    if (p === `${V}/tickets/${ADULT}`)
      return ok({
        id: ADULT,
        no: 'MFR-T-1',
        member: { id: 'x', segment: 'b2c' },
        ...(senderEmail && url.searchParams.get('full') === '1' ? { from: { email: senderEmail } } : {}),
      });
    if (p === `${V}/tickets/${TEEN}`)
      return ok({ id: TEEN, no: 'MFR-T-2', member: { id: 'y', segment: 'teen' } });
    if (p === `${V}/tickets/${ADULT}/reply`)
      return ok({ id: 'c1', internal: body.internal, status: 'pending', emailSent: false });
    if (p === `${V}/tickets/${ADULT}/status`)
      return ok({ before: { status: 'pending' }, after: { status: body.status } });
    if (p === `${V}/messages` && req.method === 'POST') return ok({ id: MSG, before: null, after: body });
    if (p === `${V}/messages/${MSG}/preview`) return ok({ recipients: 10, teens: teensInPreview });
    if (p === `${V}/messages/${MSG}/send`)
      return ok({ before: { status: 'draft' }, after: { status: 'sent' }, recipients: 10, emailSent: false });
    if (p === `${V}/help` && req.method === 'POST') {
      if (JSON.stringify(body).includes('PayPal') && !body.types)
        return send(422, {
          status: 'error',
          code: 'teen_guardrail',
          message: 'Teen help never mentions money',
        });
      return ok({ id: HELP, before: null, after: body });
    }
    if (p === `${V}/help/${HELP}/status`)
      return ok({ before: { status: 'draft' }, after: { status: body.status } });
    return send(404, { status: 'error', code: 'not_found', message: 'Not found' });
  });
  return { server, seen };
}
const MSG = 'eeeeeeeeeeeeeeeeeeeeeeee';
const HELP = 'ffffffffffffffffffffffff';
let teensInPreview = 0;
/** The ticket sender's full address; the other tests run without one. */
let senderEmail: string | null = null;

describe('super admin step 3b through the panel admin API', () => {
  let t: T;
  let panel: ReturnType<typeof fakePanel>;
  let sql: pg.Client;
  let superToken: string;
  let agent: string;
  let manager: string;
  let brandAdmin: string;

  beforeAll(async () => {
    panel = fakePanel();
    await new Promise<void>((r) => panel.server.listen(0, '127.0.0.1', () => r()));
    const base = `http://127.0.0.1:${(panel.server.address() as AddressInfo).port}`;
    t = await startTestApp({
      PANEL_ADMIN_API_SECRET: SECRET,
      T2O_ADMIN_API_BASE_URL: base,
      MFR_ADMIN_API_BASE_URL: base,
      MHO_ADMIN_API_BASE_URL: base,
    });
    sql = new pg.Client({ connectionString: t.dbUrl });
    await sql.connect();
    superToken = (await t.adminToken('super_admin')).token;
    agent = (await t.adminToken('support_agent', 'agent@example.invalid', ['mfr'])).token;
    manager = (await t.adminToken('panel_manager', 'pm@example.invalid', ['mfr'])).token;
    brandAdmin = (await t.adminToken('brand_admin', 'ba@example.invalid', ['mfr'])).token;
  }, 120_000);

  afterAll(async () => {
    await sql?.end();
    await t?.stop();
    panel?.server.close();
  });

  const audit = async (action: string) =>
    (await sql.query('select * from audit_event where action = $1 order by id desc', [action])).rows;

  it('tickets: agents list and reply, teens are hidden without teen.read', async () => {
    const l = await request(t.server).get('/api/v1/panel/tickets').set(bearer(agent, 'mfr')).expect(200);
    expect(l.body.teensHidden).toBe(true);
    expect(panel.seen.at(-1)!.path).toContain('noTeens=1');
    await request(t.server).get(`/api/v1/panel/tickets/${TEEN}`).set(bearer(agent, 'mfr')).expect(403);
    await request(t.server).get(`/api/v1/panel/tickets/${TEEN}`).set(bearer(superToken, 'mfr')).expect(200);
    const r = await request(t.server)
      .post(`/api/v1/panel/tickets/${ADULT}/reply`)
      .set(bearer(agent, 'mfr'))
      .send({ message: 'We have asked the client to confirm.' })
      .expect(201);
    expect(r.body.emailSent).toBe(false);
    // no address on this ticket, so no support e-mail is queued (see support-mail.test.ts for one that is)
    expect(r.body.memberMail).toBe('no_address');
    const sentReply = panel.seen.filter((s) => s.path.endsWith('/reply')).at(-1)!;
    // members see the panel's support team, never the admin who answered
    expect(String(sentReply.body!.agentName)).toMatch(/^Team .+ Support$/);
    expect(String(sentReply.body!.agentName)).not.toMatch(/agent|\(support team\)/i);
    const [a] = await audit('support.ticket.reply');
    expect(JSON.stringify(a)).not.toContain('asked the client'); // the text stays in the panel, not the audit log
    await request(t.server)
      .post(`/api/v1/panel/tickets/${ADULT}/reply`)
      .set(bearer(agent, 'mfr'))
      .send({ message: 'Internal: dropout in the ledger', internal: true })
      .expect(201);
    expect((await audit('support.ticket.note')).length).toBe(1);
    await request(t.server)
      .post(`/api/v1/panel/tickets/${ADULT}/status`)
      .set(bearer(agent, 'mfr'))
      .send({ status: 'resolved' })
      .expect(201);
    expect((await audit('support.ticket.status'))[0].after).toEqual({ status: 'resolved' });
  });

  it('tickets: assign or reassign to any admin with ticket access on the brand, audited', async () => {
    const mfr = await request(t.server)
      .get('/api/v1/panel/tickets/assignees')
      .set(bearer(agent, 'mfr'))
      .expect(200);
    const emails = mfr.body.items.map((a: { email: string }) => a.email);
    expect(emails).toContain('agent@example.invalid');
    expect(emails).toContain('super_admin@example.invalid');
    expect(emails).not.toContain('pm@example.invalid'); // panel managers cannot reply to tickets
    expect(mfr.body.me).toBe('agent@example.invalid');
    const mho = await request(t.server)
      .get('/api/v1/panel/tickets/assignees')
      .set(bearer(superToken, 'mho'))
      .expect(200);
    expect(mho.body.items.map((a: { email: string }) => a.email)).not.toContain('agent@example.invalid'); // MFR only

    // the agent hands the ticket to the super admin (any case); the panel gets the lower-case e-mail
    panel.seen.length = 0;
    await request(t.server)
      .put(`/api/v1/panel/tickets/${ADULT}`)
      .set(bearer(agent, 'mfr'))
      .send({ assignedTo: 'Super_Admin@Example.invalid' })
      .expect(200);
    const put = panel.seen.find((x) => x.method === 'PUT');
    expect(put?.body).toEqual({ assignedTo: 'super_admin@example.invalid' });
    const [a] = await audit('support.ticket.assign');
    expect(a.metadata).toMatchObject({ no: 'MFR-T-1', assignedTo: 'super_admin@example.invalid' });

    // '' takes the assignment off
    await request(t.server)
      .put(`/api/v1/panel/tickets/${ADULT}`)
      .set(bearer(agent, 'mfr'))
      .send({ assignedTo: '' })
      .expect(200);
    expect((await audit('support.ticket.assign'))[0].metadata).toMatchObject({ assignedTo: null });

    // someone without ticket access, or no admin at all, is refused before the panel is called
    panel.seen.length = 0;
    for (const who of ['pm@example.invalid', 'stranger@example.invalid'])
      await request(t.server)
        .put(`/api/v1/panel/tickets/${ADULT}`)
        .set(bearer(agent, 'mfr'))
        .send({ assignedTo: who })
        .expect(400);
    expect(panel.seen.some((x) => x.method === 'PUT')).toBe(false);

    // a priority change stays a plain update
    await request(t.server)
      .put(`/api/v1/panel/tickets/${ADULT}`)
      .set(bearer(agent, 'mfr'))
      .send({ priority: 'high' })
      .expect(200);
    expect((await audit('support.ticket.update')).length).toBe(1);
  });

  it('tickets: masked for everyone, tag and overdue filters pass through; reveal needs pii.view and a reason', async () => {
    const l = await request(t.server).get('/api/v1/panel/tickets').set(bearer(agent, 'mfr')).expect(200);
    expect(l.body).toMatchObject({ canReply: true, canUnmask: false });
    const from = panel.seen.length;
    const s = await request(t.server)
      .get('/api/v1/panel/tickets?status=overdue&tag=account_deletion')
      .set(bearer(superToken, 'mfr'))
      .expect(200);
    const path = panel.seen.at(-1)!.path;
    expect(path).toContain('tag=account_deletion');
    expect(path).toContain('status=overdue');
    expect(typeof s.body.me).toBe('string');
    expect(s.body.canUnmask).toBe(true);
    const [a] = await audit('support.tickets.search');
    expect(a.metadata).toMatchObject({ tag: 'account_deletion', status: 'overdue' });
    await request(t.server).get('/api/v1/panel/tickets?tag=nope').set(bearer(superToken, 'mfr')).expect(400);
    await request(t.server).get(`/api/v1/panel/tickets/${ADULT}`).set(bearer(superToken, 'mfr')).expect(200);
    expect(panel.seen.slice(from).filter((x) => x.path.includes('full='))).toEqual([]);

    const reveal = (token: string, json: object, id = ADULT) =>
      request(t.server).post(`/api/v1/panel/tickets/${id}/reveal`).set(bearer(token, 'mfr')).send(json);
    const ask = { field: 'email', reason: 'Calling the member back', via: 'copy' };
    await reveal(agent, ask).expect(403);
    await reveal(superToken, { field: 'email', via: 'show' }).expect(400);
    senderEmail = 'demo.sender@example.invalid';
    const r = await reveal(superToken, ask).expect(200);
    senderEmail = null;
    expect(r.body).toEqual({ value: 'demo.sender@example.invalid' });
    const [u] = await audit('support.ticket.unmask');
    expect(u).toMatchObject({ reason: ask.reason, metadata: { fields: ['email'], via: 'copy' } });
    expect(JSON.stringify(u)).not.toContain('demo.sender');
  });

  it('messages: a celebration style only goes to a panel that can show it', async () => {
    const post = (brand: string, style: string) =>
      request(t.server)
        .post('/api/v1/panel/messages')
        .set(bearer(superToken, brand))
        .send({ title: 'Happy New Year', body: 'Thank you for this year', style });
    const options = (brand: string) =>
      request(t.server).get('/api/v1/panel/messages/options').set(bearer(superToken, brand)).expect(200);
    const drafts = () => panel.seen.filter((x) => x.path.endsWith('/messages') && x.method === 'POST');
    for (const brand of ['t2o', 'mfr', 'mho'] as const) {
      const before = drafts().length;
      expect((await options(brand)).body).toEqual({ styles: false });
      const r = await post(brand, 'new_year');
      expect(r.status).toBe(501);
      expect(r.body.message).toContain('nothing was saved');
      expect(drafts()).toHaveLength(before); // refused before the panel is asked

      const registry = t.app.get(ConnectorRegistry);
      const old = registry.contract(brand);
      const spy = vi
        .spyOn(registry, 'contract')
        .mockImplementation((p) =>
          p === brand ? { ...old, capabilities: [...old.capabilities, 'admin.messages.styles'] } : old,
        );
      expect((await options(brand)).body).toEqual({ styles: true });
      await post(brand, 'fireworks').expect(400);
      await post(brand, 'new_year').expect(201);
      expect(drafts().at(-1)?.body).toMatchObject({ style: 'new_year' });
      spy.mockRestore();
    }
  });

  it('messages: need messages.send and a reason; a message reaching teens needs teen.read', async () => {
    await request(t.server)
      .post('/api/v1/panel/messages')
      .set(bearer(agent, 'mfr'))
      .send({ title: 'New surveys', body: 'Three new studies' })
      .expect(403);
    await request(t.server)
      .post('/api/v1/panel/messages')
      .set(bearer(brandAdmin, 'mfr'))
      .send({ title: 'New surveys', body: 'Three new studies', cta: 'https://evil.example' })
      .expect(400);
    await request(t.server)
      .post('/api/v1/panel/messages')
      .set(bearer(brandAdmin, 'mfr'))
      .send({ title: 'New surveys', body: 'Three new studies', cta: '/member/surveys' })
      .expect(201);
    await request(t.server)
      .post(`/api/v1/panel/messages/${MSG}/send`)
      .set(bearer(brandAdmin, 'mfr'))
      .send({})
      .expect(400);
    teensInPreview = 3;
    const pm = await request(t.server)
      .post(`/api/v1/panel/messages/${MSG}/send`)
      .set(bearer(manager, 'mfr'))
      .send({ reason: 'Weekly survey round-up' });
    expect(pm.status).toBe(403); // panel managers don't send messages
    teensInPreview = 0;
    const s = await request(t.server)
      .post(`/api/v1/panel/messages/${MSG}/send`)
      .set(bearer(brandAdmin, 'mfr'))
      .send({ reason: 'Weekly survey round-up' })
      .expect(201);
    expect(s.body.emailSent).toBe(false);
    const [row] = await audit('messages.send');
    expect(row.metadata.recipients).toBe(10);
    expect(row.reason).toBe('Weekly survey round-up');
  });

  it('help centre: content.manage, the teen money guardrail comes back as 422', async () => {
    const entry = {
      slug: 'paypal-time',
      topic: 'rewards',
      title: 'When does PayPal arrive?',
      body: ['Within 5 days.'],
    };
    await request(t.server).post('/api/v1/panel/help').set(bearer(agent, 'mfr')).send(entry).expect(403);
    const g = await request(t.server)
      .post('/api/v1/panel/help')
      .set(bearer(brandAdmin, 'mfr'))
      .send(entry)
      .expect(422);
    expect(g.body.code).toBe('teen_guardrail');
    await request(t.server)
      .post('/api/v1/panel/help')
      .set(bearer(brandAdmin, 'mfr'))
      .send({ ...entry, types: ['consumer'] })
      .expect(201);
    await request(t.server)
      .post(`/api/v1/panel/help/${HELP}/status`)
      .set(bearer(brandAdmin, 'mfr'))
      .send({ status: 'published' })
      .expect(201);
    expect((await audit('content.help.published')).length).toBe(1);
  });
});
