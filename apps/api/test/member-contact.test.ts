import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SHARED_BACKEND_CAPABILITIES } from '@madp/panel-contract';
import { ConnectorRegistry } from '../src/connectors/connector-registry.js';
import { startTestApp } from './helpers.js';

/**
 * Editing a member's e-mail, phone, date of birth or address from MADP on the member's request (contract 1.9.0,
 * admin.members.contact), for T2O, MFR and MHO. A stand-in for the panel's /api/v1/admin keeps the panels' rules
 * (kunalsharma-ai/turn2opinion, MFR, MHO app/admin/members.js updateContact): a reason, an e-mail another member uses
 * is refused, and the answer carries masked values only.
 */
const TOKEN = 'demo-panel-admin-token-0123456789';
const bearer = (t: string, brand: string) => ({ authorization: `Bearer ${t}`, 'x-madp-brand': brand });
const A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const TEEN = 'cccccccccccccccccccccccc'; // a teen record answers segment 'teen'

function fakePanel() {
  const seen: { method: string; url: string; body: Record<string, unknown> }[] = [];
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
    const m = /^\/api\/v1\/admin\/members\/([a-f0-9]{24})(\/contact)?$/.exec(p);
    if (!m) return err(404, 'not_found', 'Not found');
    if (!m[2])
      return ok({ id: m[1], name: 'Demo', segment: m[1] === TEEN ? 'teen' : 'consumer', status: 'active' });
    if (String(body.reason ?? '').trim().length < 5)
      return err(400, 'reason_required', 'A reason is required');
    if (body.email === 'taken@example.invalid')
      return err(409, 'email_in_use', 'Another member of this panel already uses this e-mail');
    const changed = ['email', 'phone', 'dob', 'address'].filter((k) => body[k] !== undefined);
    return ok({
      changed,
      before: { email: 'o***@example.invalid', phone: '+91******10' },
      after: { email: 'n***@example.invalid', phone: '+91******99', 'isVerified.email': 'unverified' },
    });
  });
  return { server, seen };
}

describe('member contact details from MADP (contract 1.9.0)', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let panel: ReturnType<typeof fakePanel>;
  let sql: pg.Client;
  const tok: Record<string, string> = {};
  const offer = (brand: 't2o' | 'mfr' | 'mho', on: boolean) => {
    const contracts = (t.app.get(ConnectorRegistry) as unknown as { contracts: Map<string, unknown> })
      .contracts;
    contracts.set(brand, {
      source: 'discovered',
      version: on ? '1.9.0' : '1.8.0',
      capabilities: [...SHARED_BACKEND_CAPABILITIES, ...(on ? ['admin.members.contact'] : [])],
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
    tok.super = (await t.adminToken('super_admin', 'contact.super@example.invalid')).token;
    tok.manager = (await t.adminToken('panel_manager', 'contact.manager@example.invalid')).token;
    tok.support = (await t.adminToken('support_agent', 'contact.support@example.invalid')).token;
  }, 120_000);
  afterAll(async () => {
    await sql?.end();
    await t?.stop();
    panel?.server.close();
  });
  const audit = async (brand: string) =>
    (
      await sql.query(
        "select target_id, reason, before, after, metadata from audit_event where action = 'members.contact.edit' and panel = $1 order by id desc limit 1",
        [brand],
      )
    ).rows[0];

  it('changes phone, e-mail, date of birth and address with a reason and ticket, on every brand', async () => {
    for (const brand of ['t2o', 'mfr', 'mho'] as const) {
      offer(brand, true);
      const d = await request(t.server)
        .get(`/api/v1/panel/members/${A}`)
        .set(bearer(tok.super!, brand))
        .expect(200);
      expect(d.body).toMatchObject({ canEdit: true, canEditContact: true, contactEditOffered: true });

      await request(t.server)
        .put(`/api/v1/panel/members/${A}/contact`)
        .set(bearer(tok.super!, brand))
        .send({ phone: '+91 98765 43299' })
        .expect(400);
      await request(t.server)
        .put(`/api/v1/panel/members/${A}/contact`)
        .set(bearer(tok.super!, brand))
        .send({ reason: 'Member asked' })
        .expect(400);
      const r = await request(t.server)
        .put(`/api/v1/panel/members/${A}/contact`)
        .set(bearer(tok.super!, brand))
        .send({
          email: ' New@Example.invalid ',
          phone: '+91 98765 43299',
          dob: '1990-04-21',
          address: { city: 'Delhi', zipcode: '110085' },
          ticketNo: 'TKT-1001',
          reason: 'Member asked in a ticket',
        })
        .expect(200);
      expect(r.body.changed).toEqual(['email', 'phone', 'dob', 'address']);
      const sent = panel.seen.at(-1)!;
      expect(sent).toMatchObject({ method: 'PUT', url: `/api/v1/admin/members/${A}/contact` });
      expect(sent.body).toEqual({
        email: 'new@example.invalid',
        phone: '+91 98765 43299',
        dob: '1990-04-21',
        address: { city: 'Delhi', zipcode: '110085' },
        reason: 'Member asked in a ticket',
        ticket_no: 'TKT-1001',
      });
      expect(await audit(brand)).toMatchObject({
        target_id: A,
        reason: 'Member asked in a ticket',
        before: { email: 'o***@example.invalid' },
        after: { 'isVerified.email': expect.any(String) },
        metadata: { fields: ['email', 'phone', 'dob', 'address'], ticketNo: 'TKT-1001' },
      });

      const taken = await request(t.server)
        .put(`/api/v1/panel/members/${A}/contact`)
        .set(bearer(tok.super!, brand))
        .send({ email: 'taken@example.invalid', reason: 'Member asked in a ticket' })
        .expect(409);
      expect(taken.body).toMatchObject({ code: 'email_in_use' });
    }
  });

  it('says so, without calling the panel, when the panel build does not offer it', async () => {
    offer('mho', false);
    const before = panel.seen.length;
    const d = await request(t.server)
      .get(`/api/v1/panel/members/${A}`)
      .set(bearer(tok.super!, 'mho'))
      .expect(200);
    expect(d.body.contactEditOffered).toBe(false);
    const r = await request(t.server)
      .put(`/api/v1/panel/members/${A}/contact`)
      .set(bearer(tok.super!, 'mho'))
      .send({ phone: '+91 98765 43299', reason: 'Member asked in a ticket' })
      .expect(501);
    expect(r.body).toMatchObject({ code: 'capability_not_supported' });
    expect(panel.seen.slice(before).some((s) => s.url.endsWith('/contact'))).toBe(false);
    offer('mho', true);
  });

  it('needs members.edit and pii.view: a panel manager edits the name but not contact details', async () => {
    const d = await request(t.server)
      .get(`/api/v1/panel/members/${A}`)
      .set(bearer(tok.manager!, 'mfr'))
      .expect(200);
    expect(d.body).toMatchObject({ canEdit: true, canEditContact: false });
    await request(t.server)
      .put(`/api/v1/panel/members/${A}/contact`)
      .set(bearer(tok.manager!, 'mfr'))
      .send({ phone: '+91 98765 43299', reason: 'Member asked in a ticket' })
      .expect(403);
    await request(t.server)
      .put(`/api/v1/panel/members/${A}/contact`)
      .set(bearer(tok.support!, 'mfr'))
      .send({ phone: '+91 98765 43299', reason: 'Member asked in a ticket' })
      .expect(403);
  });
});
