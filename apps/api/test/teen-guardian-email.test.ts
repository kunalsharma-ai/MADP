import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SHARED_BACKEND_CAPABILITIES } from '@madp/panel-contract';
import { ConnectorRegistry } from '../src/connectors/connector-registry.js';
import { startTestApp } from './helpers.js';

/**
 * Changing a teen's guardian e-mail from MADP when the teen typed it wrong (contract 1.14.0,
 * admin.teens.guardian_address), for T2O, MFR and MHO. A stand-in for the panel's /api/v1/admin keeps the panels' rules
 * (MFR app/teen/service.js adminChangeGuardianEmail, T2O and MHO app/admin/guardianEmail.js): a reason, only while the
 * guardian has not answered, masked addresses in the answer, and linkReason when no link went out.
 */
const TOKEN = 'demo-panel-admin-token-0123456789';
const bearer = (t: string, brand: string) => ({ authorization: `Bearer ${t}`, 'x-madp-brand': brand });
const WAITING = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const ANSWERED = 'bbbbbbbbbbbbbbbbbbbbbbbb';

function fakePanel() {
  const seen: { method: string; url: string; body: Record<string, unknown> }[] = [];
  let mailOn = true;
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
    const body = raw ? JSON.parse(raw) : {};
    seen.push({ method: req.method!, url: req.url!, body });
    const p = new URL(req.url!, 'http://x').pathname;
    if (p === '/api/v1/admin/teens/registrations')
      return ok({ counts: { pending_guardian_approval: 1 }, items: [] });
    const m = /^\/api\/v1\/admin\/teens\/registrations\/([a-f0-9]{24})\/guardian-email$/.exec(p);
    if (!m || req.method !== 'PUT') return err(404, 'not_found', 'Not found');
    if (String(body.reason ?? '').trim().length < 5)
      return err(400, 'reason_required', 'Give a reason of at least 5 characters');
    if (m[1] === ANSWERED)
      return err(
        409,
        'bad_state',
        "Only a registration still waiting for the guardian's first answer can get a new guardian e-mail (now pending_onboarding). Cancel it instead.",
      );
    return ok({
      id: m[1],
      reference: 'TR-TEST-0001',
      status: 'pending_guardian_approval',
      before: { email: 'w••••r@e••••.invalid' },
      after: { email: 'f••••r@e••••.invalid' },
      linkSent: mailOn,
      linkReason: mailOn ? null : 'email_off',
    });
  });
  return { server, seen, setMail: (on: boolean) => (mailOn = on) };
}

describe("a teen's guardian e-mail from MADP (contract 1.14.0)", () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let panel: ReturnType<typeof fakePanel>;
  let sql: pg.Client;
  const tok: Record<string, string> = {};
  const offer = (brand: 't2o' | 'mfr' | 'mho', on: boolean) => {
    const contracts = (t.app.get(ConnectorRegistry) as unknown as { contracts: Map<string, unknown> })
      .contracts;
    contracts.set(brand, {
      source: 'discovered',
      version: on ? '1.14.0' : '1.13.0',
      capabilities: [...SHARED_BACKEND_CAPABILITIES, ...(on ? ['admin.teens.guardian_address'] : [])],
    });
  };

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
    tok.super = (await t.adminToken('super_admin', 'guardian.super@example.invalid')).token;
    tok.manager = (await t.adminToken('panel_manager', 'guardian.manager@example.invalid')).token;
    tok.support = (await t.adminToken('support_agent', 'guardian.support@example.invalid')).token;
  }, 120_000);
  afterAll(async () => {
    await sql?.end();
    await t?.stop();
    panel?.server.close();
  });
  const audit = async (brand: string) =>
    (
      await sql.query(
        "select target_id, reason, before, after, metadata from audit_event where action = 'teen.registration.guardian_email' and panel = $1 order by id desc limit 1",
        [brand],
      )
    ).rows[0];

  it('changes the address with a reason and ticket, on every brand, and audits masked values', async () => {
    for (const brand of ['t2o', 'mfr', 'mho'] as const) {
      offer(brand, true);
      const list = await request(t.server)
        .get('/api/v1/panel/teens/registrations')
        .set(bearer(tok.super!, brand))
        .expect(200);
      expect(list.body).toMatchObject({ canChangeGuardianEmail: true, guardianEmailOffered: true });

      await request(t.server)
        .put(`/api/v1/panel/teens/registrations/${WAITING}/guardian-email`)
        .set(bearer(tok.super!, brand))
        .send({ email: 'father@example.invalid' })
        .expect(400);
      await request(t.server)
        .put(`/api/v1/panel/teens/registrations/${WAITING}/guardian-email`)
        .set(bearer(tok.super!, brand))
        .send({ email: 'not-an-email', reason: 'Teen typed it wrong' })
        .expect(400);
      const r = await request(t.server)
        .put(`/api/v1/panel/teens/registrations/${WAITING}/guardian-email`)
        .set(bearer(tok.super!, brand))
        .send({ email: ' Father@Example.invalid ', reason: 'Teen typed it wrong', ticketNo: 'T-1001' })
        .expect(200);
      expect(r.body).toMatchObject({ linkSent: true, linkReason: null, status: 'pending_guardian_approval' });
      const sent = panel.seen.at(-1)!;
      expect(sent).toMatchObject({
        method: 'PUT',
        url: `/api/v1/admin/teens/registrations/${WAITING}/guardian-email`,
      });
      expect(sent.body).toEqual({
        email: 'father@example.invalid',
        reason: 'Teen typed it wrong',
        ticket_no: 'T-1001',
      });
      const a = await audit(brand);
      expect(a).toMatchObject({
        target_id: WAITING,
        reason: 'Teen typed it wrong',
        before: { email: expect.stringMatching(/^w.*@/) },
        after: { email: expect.stringMatching(/^f.*@/) },
        metadata: { reference: 'TR-TEST-0001', linkSent: true, ticketNo: 'T-1001' },
      });
      expect(JSON.stringify(a)).not.toContain('father@example.invalid');
    }
  });

  it('passes on the panel refusing an answered registration, and says when no link went out', async () => {
    offer('mfr', true);
    offer('t2o', true);
    const refused = await request(t.server)
      .put(`/api/v1/panel/teens/registrations/${ANSWERED}/guardian-email`)
      .set(bearer(tok.super!, 'mfr'))
      .send({ email: 'father@example.invalid', reason: 'Teen typed it wrong' })
      .expect(409);
    expect(refused.body).toMatchObject({ code: 'bad_state' });
    panel.setMail(false);
    const r = await request(t.server)
      .put(`/api/v1/panel/teens/registrations/${WAITING}/guardian-email`)
      .set(bearer(tok.super!, 't2o'))
      .send({ email: 'father@example.invalid', reason: 'Teen typed it wrong' })
      .expect(200);
    expect(r.body).toMatchObject({ linkSent: false, linkReason: 'email_off' });
    expect((await audit('t2o')).metadata).toMatchObject({ linkSent: false, linkReason: 'email_off' });
    panel.setMail(true);
  });

  it('says so, without calling the panel, when the panel build does not offer it', async () => {
    offer('mho', false);
    const before = panel.seen.length;
    const list = await request(t.server)
      .get('/api/v1/panel/teens/registrations')
      .set(bearer(tok.super!, 'mho'))
      .expect(200);
    expect(list.body.guardianEmailOffered).toBe(false);
    const r = await request(t.server)
      .put(`/api/v1/panel/teens/registrations/${WAITING}/guardian-email`)
      .set(bearer(tok.super!, 'mho'))
      .send({ email: 'father@example.invalid', reason: 'Teen typed it wrong' })
      .expect(501);
    expect(r.body).toMatchObject({ code: 'capability_not_supported' });
    expect(panel.seen.slice(before).some((s) => s.url.endsWith('/guardian-email'))).toBe(false);
    offer('mho', true);
  });

  it('needs teen.review and pii.view', async () => {
    for (const who of ['manager', 'support'] as const) {
      await request(t.server)
        .put(`/api/v1/panel/teens/registrations/${WAITING}/guardian-email`)
        .set(bearer(tok[who]!, 'mfr'))
        .send({ email: 'father@example.invalid', reason: 'Teen typed it wrong' })
        .expect(403);
    }
  });
});
