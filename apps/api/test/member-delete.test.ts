import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signPanelAdmin } from '@madp/connectors';
import { startTestApp } from './helpers.js';

/**
 * Delete, restore within 30 days, and permanent delete of members (contract 1.3.0, admin.members.delete), for T2O, MFR
 * and MHO. A stand-in for the panel's /api/v1/admin (kunalsharma-ai/MFR, app/admin/members.js remove/undelete/purge)
 * keeps its rules: a reason, restore only while deleted, permanent delete only by another admin than the deleter.
 */
const SECRET = 'demo-panel-admin-secret-0123456789abcdef0123';
const bearer = (t: string, brand: string) => ({ authorization: `Bearer ${t}`, 'x-madp-brand': brand });
const A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const TEEN = 'cccccccccccccccccccccccc';

function fakePanel() {
  const seen: { method: string; url: string; actor: string }[] = [];
  const state = new Map<string, { status: string; by?: string }>();
  const read = (req: IncomingMessage) =>
    new Promise<string>((r) => {
      let s = '';
      req.on('data', (c) => (s += c));
      req.on('end', () => r(s));
    });
  const server: Server = createServer(async (req, res) => {
    const raw = await read(req);
    const h = (k: string) => String(req.headers[k] ?? '');
    const want = await signPanelAdmin(SECRET, { timestamp: h('x-madp-timestamp'), nonce: h('x-madp-nonce'), method: req.method!, path: req.url!, origin: h('x-madp-origin'), actor: h('x-madp-actor'), body: raw });
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const ok = (data: unknown) => send(200, { status: 'success', data });
    const err = (status: number, code: string, message: string) => send(status, { status: 'error', code, message });
    if (h('x-madp-signature') !== want) return err(401, 'admin_auth', 'Bad signature');
    const body = raw ? JSON.parse(raw) : {};
    seen.push({ method: req.method!, url: req.url!, actor: h('x-madp-actor') });
    const p = new URL(req.url!, 'http://x').pathname;
    const m = /^\/api\/v1\/admin\/members\/([a-f0-9]{24})(?:\/(delete|undelete|purge|status))?$/.exec(p);
    if (!m) return err(404, 'not_found', 'Not found');
    const key = `${h('x-madp-origin')}:${m[1]}`;
    const cur = state.get(key) ?? { status: 'active' };
    if (cur.status === 'purged') return err(404, 'not_found', 'Member not found');
    const full = new URL(req.url!, 'http://x').searchParams.get('full') === '1';
    if (!m[2]) return ok({ id: m[1], name: 'Demo M.', email: full ? `${m[1]}@example.com` : 'a***@example.com', segment: m[1] === TEEN ? 'teen' : 'consumer', status: cur.status });
    if (m[2] === 'status') {
      const to = body.action === 'reactivate' ? 'active' : body.action === 'ban' ? 'banned' : 'suspended';
      state.set(key, { status: to });
      return ok({ before: { status: cur.status }, after: { status: to } });
    }
    if (String(body.reason ?? '').trim().length < 5) return err(400, 'reason_required', 'A reason is required');
    if (m[2] === 'delete') {
      if (cur.status === 'deleted') return err(409, 'already_deleted', 'This member is already deleted');
      state.set(key, { status: 'deleted', by: h('x-madp-actor') });
      return ok({ before: { status: cur.status }, after: { status: 'deleted', restoreUntil: '2026-12-30T00:00:00.000Z' } });
    }
    if (cur.status !== 'deleted') return err(409, 'not_deleted', 'This member is not deleted');
    if (m[2] === 'undelete') {
      state.set(key, { status: 'active' });
      return ok({ before: { status: 'deleted' }, after: { status: 'active' } });
    }
    if (cur.by === h('x-madp-actor')) return err(409, 'four_eyes', 'A second admin must confirm a permanent delete');
    state.set(key, { status: 'purged' });
    return ok({ before: { status: 'deleted' }, after: { status: 'purged' }, removed: { answers: 4 } });
  });
  return { server, seen };
}

describe('delete, restore and permanent delete of members', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let panel: ReturnType<typeof fakePanel>;
  let sql: pg.Client;
  const tok: Record<string, string> = {};

  beforeAll(async () => {
    panel = fakePanel();
    await new Promise<void>((r) => panel.server.listen(0, '127.0.0.1', () => r()));
    const base = `http://127.0.0.1:${(panel.server.address() as AddressInfo).port}`;
    t = await startTestApp({ PANEL_ADMIN_API_SECRET: SECRET, T2O_ADMIN_API_BASE_URL: base, MFR_ADMIN_API_BASE_URL: base, MHO_ADMIN_API_BASE_URL: base });
    sql = new pg.Client({ connectionString: t.dbUrl });
    await sql.connect();
    tok.super = (await t.adminToken('super_admin', 'del.super@example.invalid')).token;
    tok.super2 = (await t.adminToken('super_admin', 'del.super2@example.invalid')).token;
    tok.manager = (await t.adminToken('panel_manager', 'del.manager@example.invalid')).token;
    tok.support = (await t.adminToken('support_agent', 'del.support@example.invalid')).token;
  }, 120_000);
  afterAll(async () => {
    await sql?.end();
    await t?.stop();
    panel?.server.close();
  });
  const audit = async (action: string, brand: string) =>
    (await sql.query('select target_id, reason, before, after, metadata from audit_event where action = $1 and panel = $2 order by id desc limit 1', [action, brand])).rows[0];

  /** The account mails queued for one member, oldest first. */
  const mails = async (brand: string, member: string) =>
    (
      await sql.query<{ kind: string; subject: string; status: string }>(
        `select a.metadata->>'kind' as kind, o.subject, o.status from audit_event a join mail_outbox o on o.id::text = a.metadata->>'outboxId'
          where a.action = 'account_action.mail_queued' and a.panel = $1 and a.target_id = $2 order by a.id`,
        [brand, member],
      )
    ).rows;

  it('deletes, restores, deletes again and removes for good with a second admin, on every brand', async () => {
    for (const brand of ['t2o', 'mfr', 'mho'] as const) {
      await request(t.server).post(`/api/v1/panel/members/${A}/delete`).set(bearer(tok.super!, brand)).send({}).expect(400);
      const d = await request(t.server).post(`/api/v1/panel/members/${A}/delete`).set(bearer(tok.super!, brand)).send({ reason: 'Duplicate sign-up' }).expect(201);
      expect(d.body.after).toMatchObject({ status: 'deleted' });
      expect(panel.seen.filter((x) => x.method === 'POST').at(-1)!.url).toBe(`/api/v1/admin/members/${A}/delete`);
      expect(d.body.memberMail).toMatchObject({ queued: true });
      expect(await audit('members.delete', brand)).toMatchObject({ target_id: A, reason: 'Duplicate sign-up', after: { status: 'deleted' } });

      await request(t.server).post(`/api/v1/panel/members/${A}/undelete`).set(bearer(tok.super!, brand)).send({ reason: 'Deleted by mistake' }).expect(201);
      expect(await audit('members.undelete', brand)).toMatchObject({ target_id: A, after: { status: 'active' } });
      const again = await request(t.server).post(`/api/v1/panel/members/${A}/undelete`).set(bearer(tok.super!, brand)).send({ reason: 'Deleted by mistake' }).expect(409);
      expect(again.body).toMatchObject({ code: 'not_deleted' });

      await request(t.server).post(`/api/v1/panel/members/${A}/delete`).set(bearer(tok.super!, brand)).send({ reason: 'Duplicate sign-up' }).expect(201);
      const same = await request(t.server).post(`/api/v1/panel/members/${A}/purge`).set(bearer(tok.super!, brand)).send({ reason: 'Remove for good' }).expect(409);
      expect(same.body).toMatchObject({ code: 'four_eyes' });
      const p = await request(t.server).post(`/api/v1/panel/members/${A}/purge`).set(bearer(tok.super2!, brand)).send({ reason: 'Remove for good' }).expect(201);
      expect(p.body.after).toEqual({ status: 'purged' });
      expect(p.body.memberMail).toMatchObject({ queued: true });
      expect((await mails(brand, A)).map((m) => m.kind)).toEqual(['delete', 'reactivate', 'delete', 'purged']);
      expect(await audit('members.purge', brand)).toMatchObject({ target_id: A, reason: 'Remove for good', metadata: { removed: { answers: 4 } } });
    }
  });

  it('mails the member on a hold and a reactivation from the member page, not on a ban', async () => {
    const C = 'dddddddddddddddddddddddd';
    for (const brand of ['t2o', 'mfr', 'mho'] as const) {
      const go = (action: string) =>
        request(t.server).post(`/api/v1/panel/members/${C}/status`).set(bearer(tok.super!, brand)).send({ action, reason: 'Member asked for it' }).expect(201);
      expect((await go('suspend')).body.memberMail).toMatchObject({ queued: true });
      expect((await go('reactivate')).body.memberMail).toMatchObject({ queued: true });
      expect((await go('ban')).body.memberMail).toBeUndefined();
      const m = await mails(brand, C);
      expect(m.map((x) => x.kind)).toEqual(['hold', 'reactivate']);
      expect(m[0]!.subject).toMatch(/on hold/);
      expect(m[0]!.status).toBe('queued');
    }
  });

  it('needs members.status to delete and privacy.execute too for a permanent delete', async () => {
    await request(t.server).post(`/api/v1/panel/members/${B}/delete`).set(bearer(tok.support!, 'mfr')).send({ reason: 'Duplicate sign-up' }).expect(403);
    await request(t.server).post(`/api/v1/panel/members/${B}/delete`).set(bearer(tok.manager!, 'mfr')).send({ reason: 'Duplicate sign-up' }).expect(201);
    await request(t.server).post(`/api/v1/panel/members/${B}/purge`).set(bearer(tok.manager!, 'mfr')).send({ reason: 'Remove for good' }).expect(403);
    await request(t.server).post(`/api/v1/panel/members/${B}/undelete`).set(bearer(tok.manager!, 'mfr')).send({ reason: 'Deleted by mistake' }).expect(201);
  });

  it('bulk delete of ticked members goes to the panel one by one and skips teens for admins without teen access', async () => {
    const r = await request(t.server)
      .post('/api/v1/member-bulk')
      .set(bearer(tok.manager!, 'mho'))
      .send({ action: 'delete', ids: [B, TEEN], reason: 'Fake duplicate sign-ups' })
      .expect(200);
    expect(r.body).toMatchObject({ done: 1, mailsNotQueued: 0 });
    expect((await mails('mho', B)).at(-1)).toMatchObject({ kind: 'delete' });
    expect(r.body.skipped).toEqual([{ id: TEEN, why: 'Teen record: needs teen access' }]);
    expect(await audit('members.delete', 'mho')).toMatchObject({ target_id: B, metadata: { bulk: true } });
    await request(t.server).post('/api/v1/member-bulk').set(bearer(tok.support!, 'mho')).send({ action: 'delete', ids: [B], reason: 'Fake duplicate sign-ups' }).expect(403);
  });
});
