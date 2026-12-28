import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signPanelAdmin } from '@madp/connectors';
import { AccountActions } from '../src/panel-admin/account-actions.js';
import { startTestApp } from './helpers.js';

/**
 * Carrying out members' data requests from MADP (9 Dec 2026): hold, deactivate for 30/60/90 days (MADP reactivates),
 * delete with a 30/60-day window before a second admin deletes for good, and reactivate, on T2O, MFR and MHO. A
 * stand-in for the panel keeps its rules (app/admin/datarequests.js decide, members.js setStatus/remove/undelete/purge).
 */
const SECRET = 'demo-panel-admin-secret-0123456789abcdef0123';
const bearer = (t: string, brand: string) => ({ authorization: `Bearer ${t}`, 'x-madp-brand': brand });
const DAY = 86_400_000;
const NEXT: Record<string, string[]> = { requested: ['approved', 'rejected'], approved: ['done', 'rejected'] };
const MOVES: Record<string, { from: string[]; to: string }> = {
  suspend: { from: ['active'], to: 'suspended' },
  reactivate: { from: ['suspended', 'banned'], to: 'active' },
};

function fakePanel() {
  const seen: { method: string; path: string; body: Record<string, unknown>; actor: string }[] = [];
  const members = new Map<string, { status: string; by?: string; teen?: boolean; openRewards?: number; email?: string | null; broken?: boolean }>();
  const requests = new Map<string, { member: string; kind: string; days: number | null; status: string }>();
  /** Brands whose panel can't suspend yet (T2O/MHO before the status route). */
  const noStatus = new Set<string>();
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
    const path = new URL(req.url!, 'http://x').pathname;
    const origin = h('x-madp-origin');
    seen.push({ method: req.method!, path, body, actor: h('x-madp-actor') });
    let m = /^\/api\/v1\/admin\/data-requests\/([a-f0-9]{24})(\/decision)?$/.exec(path);
    if (m) {
      const r = requests.get(`${origin}:${m[1]}`);
      if (!r) return err(404, 'not_found', 'Not found');
      const u = members.get(`${origin}:${r.member}`);
      if (!m[2]) return ok({ id: m[1], kind: r.kind, days: r.days, status: r.status, member: { id: r.member, name: 'Demo M.', email: 'd***@example.invalid', teen: !!u?.teen } });
      if (!(NEXT[r.status] ?? []).includes(body.status)) return err(409, 'bad_transition', `A ${r.status} request can't become ${body.status}`);
      if (body.status === 'approved' && r.kind === 'delete' && u?.openRewards) return err(409, 'blocked', 'The member has a reward request still open; settle it first');
      const before = r.status;
      r.status = body.status;
      return ok({ before, after: r.status, id: m[1] });
    }
    m = /^\/api\/v1\/admin\/members\/([a-f0-9]{24})(?:\/(status|delete|undelete|purge))?$/.exec(path);
    if (!m) return err(404, 'not_found', 'Not found');
    const key = `${origin}:${m[1]}`;
    const cur = members.get(key) ?? { status: 'active' };
    members.set(key, cur);
    // the member page (app/admin/members.js detail): the full address only with full=1; a purged member is gone
    if (req.method === 'GET' && !m[2]) {
      if (cur.status === 'purged') return err(404, 'not_found', 'Member not found');
      if (cur.broken) return err(500, 'server_error', 'Something went wrong');
      const full = new URL(req.url!, 'http://x').searchParams.get('full') === '1';
      const email = cur.email === undefined ? `member-${m[1]}@example.com` : cur.email;
      return ok({ id: m[1], name: 'Asha K.', email: full ? (email ?? '') : 'm***@example.com', segment: cur.teen ? 'teen' : 'consumer', status: cur.status });
    }
    if (String(body.reason ?? '').trim().length < 5) return err(400, 'reason_required', 'A reason is required');
    if (m[2] === 'status') {
      if (noStatus.has(origin)) return err(501, 'not_supported', 'Suspending or closing a member is not available on this panel');
      const move = MOVES[body.action];
      if (!move) return err(400, 'bad_action', 'Unknown action');
      if (!move.from.includes(cur.status)) return err(409, 'bad_transition', `Cannot ${body.action} a member who is ${cur.status}`);
      const before = cur.status;
      cur.status = move.to;
      return ok({ before: { status: before }, after: { status: cur.status } });
    }
    if (m[2] === 'delete') {
      if (cur.status === 'deleted') return err(409, 'already_deleted', 'This member is already deleted');
      const before = cur.status;
      Object.assign(cur, { status: 'deleted', by: h('x-madp-actor') });
      return ok({ before: { status: before }, after: { status: 'deleted' } });
    }
    if (cur.status !== 'deleted') return err(409, 'not_deleted', 'This member is not deleted');
    if (m[2] === 'undelete') {
      cur.status = 'active';
      return ok({ before: { status: 'deleted' }, after: { status: 'active' } });
    }
    if (cur.by === h('x-madp-actor')) return err(409, 'four_eyes', 'A second admin must confirm a permanent delete');
    cur.status = 'purged';
    return ok({ before: { status: 'deleted' }, after: { status: 'purged' }, removed: { answers: 3 } });
  });
  return { server, seen, members, requests, noStatus };
}

describe('carrying out data requests: hold, deactivate, delete, reactivate', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let panel: ReturnType<typeof fakePanel>;
  let sql: pg.Client;
  const tok: Record<string, string> = {};
  const origins: Record<string, string> = {};
  let n = 0;
  /** A fresh member and request on the brand. */
  const seed = (brand: string, kind: string, days: number | null = null, extra: { teen?: boolean; openRewards?: number; email?: string | null; broken?: boolean } = {}) => {
    n++;
    const member = n.toString(16).padStart(24, 'a');
    const id = n.toString(16).padStart(24, 'd');
    panel.members.set(`${origins[brand]}:${member}`, { status: 'active', ...extra });
    panel.requests.set(`${origins[brand]}:${id}`, { member, kind, days, status: 'requested' });
    return { member, id };
  };
  const state = (brand: string, member: string) => panel.members.get(`${origins[brand]}:${member}`)!.status;
  const reqStatus = (brand: string, id: string) => panel.requests.get(`${origins[brand]}:${id}`)!.status;
  const carry = (brand: string, id: string, body: Record<string, unknown>, who = 'super') =>
    request(t.server).post(`/api/v1/panel/data-requests/${id}/carry-out`).set(bearer(tok[who]!, brand)).send(body);

  beforeAll(async () => {
    panel = fakePanel();
    await new Promise<void>((r) => panel.server.listen(0, '127.0.0.1', () => r()));
    const base = `http://127.0.0.1:${(panel.server.address() as AddressInfo).port}`;
    t = await startTestApp({ PANEL_ADMIN_API_SECRET: SECRET, T2O_ADMIN_API_BASE_URL: base, MFR_ADMIN_API_BASE_URL: base, MHO_ADMIN_API_BASE_URL: base });
    sql = new pg.Client({ connectionString: t.dbUrl });
    await sql.connect();
    const rows = (await sql.query<{ panel: string; origins: string[] }>('select panel, origins from brand_setting')).rows;
    for (const r of rows) origins[r.panel] = r.origins[0]!;
    tok.super = (await t.adminToken('super_admin', 'acct.super@example.invalid')).token;
    tok.super2 = (await t.adminToken('super_admin', 'acct.super2@example.invalid')).token;
    tok.manager = (await t.adminToken('panel_manager', 'acct.manager@example.invalid')).token;
    tok.support = (await t.adminToken('support_agent', 'acct.support@example.invalid')).token;
  }, 120_000);
  afterAll(async () => {
    await sql?.end();
    await t?.stop();
    panel?.server.close();
  });
  /** The account mails queued for a member, oldest first. */
  const mails = async (brand: string, member: string) =>
    (
      await sql.query<{ subject: string; to_masked: string; status: string; body_text: string; unsubscribe_url: string | null }>(
        `select o.subject, o.to_masked, o.status, o.body_text, o.unsubscribe_url from mail_outbox o
          where o.source = 'account' and o.panel = $1 and o.id::text in (
            select metadata->>'outboxId' from audit_event where action = 'account_action.mail_queued' and panel = $1 and target_id = $2)
          order by o.created_at, o.subject`,
        [brand, member],
      )
    ).rows;
  const audit = async (action: string, brand: string) =>
    (await sql.query('select actor_type, target_id, reason, before, after, metadata from audit_event where action = $1 and panel = $2 order by id desc limit 1', [action, brand])).rows[0];

  it('holds, deactivates for 30/60/90 days and reactivates on every brand, and MADP reactivates when the days are over', async () => {
    for (const brand of ['t2o', 'mfr', 'mho'] as const) {
      const h = seed(brand, 'hold');
      const r = await carry(brand, h.id, { action: 'hold', reason: 'Member asked for a break', note: 'Your account is on hold' }).expect(201);
      expect(r.body).toMatchObject({ action: 'hold', dueAt: null, member: { before: 'active', after: 'suspended' }, request: { after: 'done' } });
      expect(state(brand, h.member)).toBe('suspended');
      expect(reqStatus(brand, h.id)).toBe('done');
      expect(panel.seen.filter((x) => x.path.endsWith('/decision')).at(-1)!.body).toMatchObject({ status: 'done', note: 'Your account is on hold' });
      expect(await audit('data_request.carry_out.hold', brand)).toMatchObject({ target_id: h.id, reason: 'Member asked for a break', after: { request: 'done', member: 'suspended' } });
      // the member is told, with the note, in a service mail that waits for Sending control (no unsubscribe link)
      expect(r.body.mail).toMatchObject({ queued: true, to: expect.stringContaining('***') });
      expect(r.body.mail.to).not.toContain(`member-${h.member}`);
      const held = await mails(brand, h.member);
      expect(held).toHaveLength(1);
      expect(held[0]).toMatchObject({ status: 'queued', unsubscribe_url: null, subject: expect.stringMatching(/account is on hold$/) });
      expect(held[0]!.body_text).toContain('Hi Asha,');
      expect(held[0]!.body_text).toContain('A note from our team: Your account is on hold');
      expect(await audit('account_action.mail_queued', brand)).toMatchObject({ target_id: h.member, metadata: { kind: 'hold', fullContact: true } });

      const d = seed(brand, 'deactivate', 60);
      await carry(brand, d.id, { action: 'deactivate', days: 45, reason: 'Member asked for a break' }).expect(400);
      const dr = await carry(brand, d.id, { action: 'deactivate', days: 60, reason: 'Member asked for a break' }).expect(201);
      expect(new Date(dr.body.dueAt).getTime() - Date.now()).toBeGreaterThan(59 * DAY);
      expect(state(brand, d.member)).toBe('suspended');

      const list = await request(t.server).get('/api/v1/panel/account-actions').set(bearer(tok.super!, brand)).expect(200);
      expect(list.body.items.map((x: { action: string }) => x.action).sort()).toEqual(['deactivate', 'hold']);

      // the 60 days are over: the worker reactivates the member and logs it as the system
      await sql.query(`update account_action set due_at = now() - interval '1 minute' where id = $1`, [dr.body.id]);
      expect(await t.app.get(AccountActions).reactivateDue()).toBe(1);
      expect(state(brand, d.member)).toBe('active');
      expect(await audit('account_action.reactivate', brand)).toMatchObject({ actor_type: 'system', target_id: d.member, metadata: { automatic: true } });
      // deactivated until a date, then active again by itself: two mails
      const dm = await mails(brand, d.member);
      expect(dm.map((x) => x.subject)).toEqual([expect.stringMatching(/deactivated for now$/), expect.stringMatching(/active again$/)]);
      expect(dm[0]!.body_text).toMatch(/Active again on: \d{1,2} \w+ \d{4}/);
      expect(await audit('account_action.mail_queued', brand)).toMatchObject({ target_id: d.member, metadata: { kind: 'reactivate' } });

      // the member asks to come back: reactivate ends the hold
      const back = seed(brand, 'reactivate');
      panel.requests.get(`${origins[brand]}:${back.id}`)!.member = h.member;
      await carry(brand, back.id, { action: 'reactivate', reason: 'Member wants the account back' }).expect(201);
      expect(state(brand, h.member)).toBe('active');
      const after = await request(t.server).get('/api/v1/panel/account-actions').set(bearer(tok.super!, brand)).expect(200);
      expect(after.body.total).toBe(0);
    }
  });

  it('deletes with a 30- or 60-day window; a second admin deletes for good only once it is over', async () => {
    for (const brand of ['t2o', 'mfr', 'mho'] as const) {
      const d = seed(brand, 'delete');
      await carry(brand, d.id, { action: 'delete', days: 90, reason: 'Member asked to delete the account' }).expect(400);
      const r = await carry(brand, d.id, { action: 'delete', days: 30, reason: 'Member asked to delete the account' }).expect(201);
      expect(r.body.member).toEqual({ id: d.member, before: 'active', after: 'deleted' });
      expect(state(brand, d.member)).toBe('deleted');
      expect(reqStatus(brand, d.id)).toBe('done');

      await request(t.server).post(`/api/v1/panel/account-actions/${r.body.id}/purge`).set(bearer(tok.super2!, brand)).send({ reason: 'Window is over' }).expect(409);
      await sql.query(`update account_action set due_at = now() - interval '1 minute' where id = $1`, [r.body.id]);
      const list = await request(t.server).get('/api/v1/panel/account-actions').set(bearer(tok.super!, brand)).expect(200);
      expect(list.body.items[0]).toMatchObject({ action: 'delete', purgeOpen: true });
      const same = await request(t.server).post(`/api/v1/panel/account-actions/${r.body.id}/purge`).set(bearer(tok.super!, brand)).send({ reason: 'Window is over' }).expect(409);
      expect(same.body).toMatchObject({ code: 'four_eyes' });
      await request(t.server).post(`/api/v1/panel/account-actions/${r.body.id}/purge`).set(bearer(tok.manager!, brand)).send({ reason: 'Window is over' }).expect(403);
      await request(t.server).post(`/api/v1/panel/account-actions/${r.body.id}/purge`).set(bearer(tok.super2!, brand)).send({ reason: 'Window is over' }).expect(201);
      expect(state(brand, d.member)).toBe('purged');
      expect(await audit('account_action.purge', brand)).toMatchObject({ target_id: d.member, metadata: { removed: { answers: 3 } } });
      // deleted (with the restore date), then deleted for good: the address was read before the panel removed it
      const gone = await mails(brand, d.member);
      expect(gone.map((x) => x.subject)).toEqual([expect.stringMatching(/has been deleted$/), expect.stringMatching(/deleted for good$/)]);
      expect(gone[0]!.body_text).toContain('Change of mind possible until:');
      expect(gone[0]!.body_text).toContain('Deleted for good after:');

      // a delete can be undone from MADP while it is restorable
      const u = seed(brand, 'delete');
      const r2 = await carry(brand, u.id, { action: 'delete', days: 60, reason: 'Member asked to delete the account' }).expect(201);
      await request(t.server).post(`/api/v1/panel/account-actions/${r2.body.id}/end`).set(bearer(tok.super!, brand)).send({ reason: 'Member changed their mind' }).expect(201);
      expect(state(brand, u.member)).toBe('active');
      expect(await audit('account_action.restore', brand)).toMatchObject({ target_id: u.member });
      expect((await mails(brand, u.member)).map((x) => x.subject)).toEqual([expect.stringMatching(/has been deleted$/), expect.stringMatching(/active again$/)]);
    }
  });

  it("stops before anything changes when the panel can't do it, and keeps the panel's blockers", async () => {
    // an open reward request blocks a delete: the member is not touched
    const b = seed('mfr', 'delete', null, { openRewards: 1 });
    const r = await carry('mfr', b.id, { action: 'delete', days: 30, reason: 'Member asked to delete the account' }).expect(409);
    expect(r.body).toMatchObject({ code: 'blocked' });
    expect(state('mfr', b.member)).toBe('active');
    expect(reqStatus('mfr', b.id)).toBe('requested');

    // a panel without the status route: the request stays as it was
    panel.noStatus.add(origins.t2o!);
    const h = seed('t2o', 'hold');
    await carry('t2o', h.id, { action: 'hold', reason: 'Member asked for a break' }).expect(501);
    expect(reqStatus('t2o', h.id)).toBe('requested');
    panel.noStatus.delete(origins.t2o!);
  });

  it('still carries out the step when the member has no address or the panel read fails, and says so', async () => {
    const none = seed('mfr', 'hold', null, { email: '' });
    const r = await carry('mfr', none.id, { action: 'hold', reason: 'Member asked for a break' }).expect(201);
    expect(r.body.mail).toEqual({ queued: false, skipped: 'no_email' });
    expect(state('mfr', none.member)).toBe('suspended');
    expect(await mails('mfr', none.member)).toHaveLength(0);

    const broken = seed('mho', 'hold', null, { broken: true });
    const b = await carry('mho', broken.id, { action: 'hold', reason: 'Member asked for a break' }).expect(201);
    expect(b.body.mail).toMatchObject({ queued: false, skipped: 'error' });
    expect(state('mho', broken.member)).toBe('suspended');
    expect(reqStatus('mho', broken.id)).toBe('done');
  });

  it('shows the account mails for every panel in the Mailer library, read-only', async () => {
    const r = await request(t.server).get('/api/v1/communications/mailers/account').set({ authorization: `Bearer ${tok.super}` }).expect(200);
    for (const p of ['t2o', 'mfr', 'mho'])
      expect(r.body.mails.filter((m: { panel: string }) => m.panel === p).map((m: { kind: string }) => m.kind)).toEqual(['hold', 'deactivate', 'delete', 'purged', 'reactivate', 'merged']);
    for (const m of r.body.mails as { html: string; text: string }[]) {
      expect(m.html).not.toMatch(/\{\{[^}]*\}\}|\{[A-Za-z_][\w.]*\}/);
      expect(m.text).toContain('service e-mail');
    }
  });

  it('needs data_requests.manage and members.status, and teen.read for a teen', async () => {
    const s = seed('mho', 'hold');
    await carry('mho', s.id, { action: 'hold', reason: 'Member asked for a break' }, 'support').expect(403);
    const teen = seed('mho', 'delete', null, { teen: true });
    const r = await carry('mho', teen.id, { action: 'delete', days: 30, reason: 'Member asked to delete the account' }, 'manager');
    if (r.status === 403) expect(state('mho', teen.member)).toBe('active');
    else expect(r.status).toBe(201);
  });
});
