import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import request from 'supertest';
import type * as OTPAuth from 'otpauth';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ConnectorRegistry } from '../src/connectors/connector-registry.js';
import { TokenRenewer } from '../src/connectors/token-renewer.js';
import { startTestApp } from './helpers.js';

/** A JWT-shaped token (unsigned here: MADP only reads `exp`, the panel decides). */
function jwtLike(id: string, expSeconds: number | null) {
  const b = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b({ alg: 'HS256', typ: 'JWT' })}.${b({ _id: id, app: true, ...(expSeconds ? { exp: expSeconds } : {}) })}.sig-${id}-0000`;
}

/**
 * Kunal, 2026-12-01: the owner decides on Panel connections how long the panel token lasts (days or never) and renews
 * it from there, by hand or automatically before it ends (Panel API Contract 1.5.0, admin.token). A stand-in panel
 * hands out a new token for the current one.
 */
describe('panel token lifetime and renew', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let fake: Server;
  let fakeUrl: string;
  let db: pg.Client;
  let boss: { token: string; totp: OTPAuth.TOTP | null };
  let current = jwtLike('first', Math.floor(Date.now() / 1000) + 3 * 86400);
  let answer: 'ok' | 'missing' | 'refused' = 'ok';
  const calls: { path: string; auth: string; origin: string; body: Record<string, unknown> }[] = [];
  let n = 0;

  async function code(totp: OTPAuth.TOTP | null) {
    await db.query('update admin_user set totp_last_step = null');
    return totp!.generate();
  }
  const list = async () =>
    (
      await request(t.server)
        .get('/api/v1/panel-connections')
        .set('authorization', `Bearer ${boss.token}`)
        .expect(200)
    ).body.panels.find((p: { panel: string }) => p.panel === 't2o');

  beforeAll(async () => {
    fake = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        const auth = String(req.headers.authorization ?? '');
        calls.push({
          path: req.url ?? '',
          auth,
          origin: String(req.headers['x-madp-origin'] ?? ''),
          body: raw ? JSON.parse(raw) : {},
        });
        const send = (status: number, body: unknown) => {
          res.writeHead(status, { 'content-type': 'application/json' });
          res.end(JSON.stringify(body));
        };
        if (req.url === '/api/v1/admin/token/renew' && req.method === 'POST') {
          if (answer === 'missing')
            return send(404, { status: 'error', code: 'not_found', message: 'Not a route' });
          if (answer === 'refused' || auth !== `Bearer ${current}`)
            return send(401, { status: 'error', message: 'token expired' });
          const body = JSON.parse(raw) as { lifetimeDays: number | null };
          n += 1;
          const exp =
            body.lifetimeDays === null ? null : Math.floor(Date.now() / 1000) + body.lifetimeDays * 86400;
          current = jwtLike(`renewed${n}`, exp);
          return send(200, {
            status: 'success',
            data: {
              token: current,
              kind: 'app',
              app: 'MADP',
              expiresAt: exp ? new Date(exp * 1000).toISOString() : null,
              previous: { kind: 'app', endsAt: new Date(Date.now() + 600_000).toISOString() },
            },
          });
        }
        return send(auth === `Bearer ${current}` ? 200 : 401, { status: 'success', data: [] });
      });
    });
    await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r));
    fakeUrl = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
    t = await startTestApp();
    db = new pg.Client({ connectionString: t.dbUrl });
    await db.connect();
    boss = await t.adminToken('super_admin', 'boss@example.invalid');
    await request(t.server)
      .put('/api/v1/panel-connections/t2o')
      .set('authorization', `Bearer ${boss.token}`)
      .send({ syncBaseUrl: fakeUrl, syncToken: current, reason: 'connect T2O', code: await code(boss.totp) })
      .expect(200);
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await t?.stop();
    fake?.close();
  });

  it('shows the token end date, no policy yet, and refuses a renew without one', async () => {
    const p = await list();
    expect(p.syncToken.expiry.kind).toBe('date');
    expect(p.syncToken.policy).toBeNull();
    expect(p.syncToken.nextRenewAt).toBeNull();
    expect(p.syncToken.renewOffered).toBe(true);
    await request(t.server)
      .post('/api/v1/panel-connections/t2o/token/renew')
      .set('authorization', `Bearer ${boss.token}`)
      .send({ reason: 'renew before the trip', code: await code(boss.totp) })
      .expect(400);
  });

  it('checks the policy: a lifetime of days or never, renew before it ends', async () => {
    for (const tokenPolicy of [
      { lifetimeDays: 0, autoRenewDaysBefore: null },
      { lifetimeDays: 4000, autoRenewDaysBefore: null },
      { lifetimeDays: 30, autoRenewDaysBefore: 30 },
      { lifetimeDays: 30 },
    ])
      await request(t.server)
        .put('/api/v1/panel-connections/t2o')
        .set('authorization', `Bearer ${boss.token}`)
        .send({ tokenPolicy, reason: 'pick a token lifetime', code: '123456' })
        .expect(400);
  });

  it('a Brand Admin and a wrong code cannot renew', async () => {
    const ba = await t.adminToken('brand_admin', 'ba@example.invalid');
    await request(t.server)
      .post('/api/v1/panel-connections/t2o/token/renew')
      .set('authorization', `Bearer ${ba.token}`)
      .send({ reason: 'renew it now', code: '123456' })
      .expect(403);
    await request(t.server)
      .post('/api/v1/panel-connections/t2o/token/renew')
      .set('authorization', `Bearer ${boss.token}`)
      .send({ reason: 'renew it now', code: '000000' })
      .expect(403);
  });

  it('saves a 90-day policy, renews by hand, and keeps the token out of the screen and the audit', async () => {
    await request(t.server)
      .put('/api/v1/panel-connections/t2o')
      .set('authorization', `Bearer ${boss.token}`)
      .send({
        tokenPolicy: { lifetimeDays: 90, autoRenewDaysBefore: 7 },
        reason: 'Kunal picks 90 days',
        code: await code(boss.totp),
      })
      .expect(200);
    const old = current;
    const r = await request(t.server)
      .post('/api/v1/panel-connections/t2o/token/renew')
      .set('authorization', `Bearer ${boss.token}`)
      .send({ reason: 'renew it now', code: await code(boss.totp) })
      .expect(200);
    expect(r.body.ok).toBe(true);
    const sent = calls.at(-1)!;
    expect(sent.auth).toBe(`Bearer ${old}`);
    expect(sent.origin).toBe('www.turn2opinion.com');
    expect(sent.body).toEqual({ lifetimeDays: 90, label: 'MADP', previousEndsInMinutes: 10 });
    // MADP now calls with the new token
    expect(t.app.get(ConnectorRegistry).connection('t2o').syncToken).toBe(current);

    const p = await list();
    expect(p.syncToken.policy).toEqual({ lifetimeDays: 90, autoRenewDaysBefore: 7 });
    expect(p.syncToken.expiry.kind).toBe('date');
    expect(Math.round((new Date(p.syncToken.expiry.at).getTime() - Date.now()) / 86400000)).toBe(90);
    expect(Math.round((new Date(p.syncToken.nextRenewAt).getTime() - Date.now()) / 86400000)).toBe(83);
    expect(p.syncToken.lastRenew).toMatchObject({ ok: true, auto: false });
    expect(p.syncToken.hint).toBe(`…${current.slice(-4)}`);
    const raw = JSON.stringify(p);
    expect(raw).not.toContain(current);

    const audit = await db.query("select * from audit_event where action like 'connections.token.%'");
    expect(audit.rows.map((a) => a.action)).toContain('connections.token.renewed');
    const auditRaw = JSON.stringify(audit.rows);
    expect(auditRaw).not.toContain(current);
    expect(auditRaw).not.toContain(old);
    const change = await db.query("select after from audit_event where reason = 'Kunal picks 90 days'");
    expect(change.rows[0].after.renewPolicy).toEqual({ lifetimeDays: 90, autoRenewDaysBefore: 7 });
  });

  it('never expires: the panel is asked for no end date', async () => {
    await request(t.server)
      .put('/api/v1/panel-connections/t2o')
      .set('authorization', `Bearer ${boss.token}`)
      .send({
        tokenPolicy: { lifetimeDays: null, autoRenewDaysBefore: null },
        reason: 'never expire',
        code: await code(boss.totp),
      })
      .expect(200);
    await request(t.server)
      .post('/api/v1/panel-connections/t2o/token/renew')
      .set('authorization', `Bearer ${boss.token}`)
      .send({ reason: 'renew to never', code: await code(boss.totp) })
      .expect(200);
    expect(calls.at(-1)!.body.lifetimeDays).toBeNull();
    const p = await list();
    expect(p.syncToken.expiry).toEqual({ kind: 'never' });
    expect(p.syncToken.nextRenewAt).toBeNull();
  });

  it('renews on its own inside the window, and not before', async () => {
    await request(t.server)
      .put('/api/v1/panel-connections/t2o')
      .set('authorization', `Bearer ${boss.token}`)
      .send({
        tokenPolicy: { lifetimeDays: 30, autoRenewDaysBefore: 5 },
        reason: 'thirty days, auto',
        code: await code(boss.totp),
      })
      .expect(200);
    // put a token that ends in 10 days in place: not due yet
    current = jwtLike('ten-days', Math.floor(Date.now() / 1000) + 10 * 86400);
    await request(t.server)
      .put('/api/v1/panel-connections/t2o')
      .set('authorization', `Bearer ${boss.token}`)
      .send({ syncToken: current, reason: 'paste a token', code: await code(boss.totp) })
      .expect(200);
    const renewer = t.app.get(TokenRenewer);
    expect(await renewer.due()).not.toContain('t2o');
    // six days later it is inside the 5-day window
    const later = Date.now() + 6 * 86400000;
    expect(await renewer.due(later)).toContain('t2o');
    const before = current;
    await renewer.tick(later);
    expect(current).not.toBe(before);
    const p = await list();
    expect(p.syncToken.lastRenew).toMatchObject({ ok: true, auto: true });
    const auto = await db.query(
      "select actor_type, metadata from audit_event where action = 'connections.token.renewed' order by id desc limit 1",
    );
    expect(auto.rows[0].actor_type).toBe('system');
    expect(auto.rows[0].metadata.auto).toBe(true);
  });

  it('a panel without renew, or one that refuses the token, is reported and nothing changes', async () => {
    const keep = t.app.get(ConnectorRegistry).connection('t2o').syncToken;
    answer = 'missing';
    const a = await request(t.server)
      .post('/api/v1/panel-connections/t2o/token/renew')
      .set('authorization', `Bearer ${boss.token}`)
      .send({ reason: 'renew it now', code: await code(boss.totp) })
      .expect(200);
    expect(a.body.ok).toBe(false);
    expect(a.body.message).toMatch(/contract 1\.5\.0/);
    answer = 'refused';
    const b = await request(t.server)
      .post('/api/v1/panel-connections/t2o/token/renew')
      .set('authorization', `Bearer ${boss.token}`)
      .send({ reason: 'renew it now', code: await code(boss.totp) })
      .expect(200);
    expect(b.body.ok).toBe(false);
    expect(b.body.message).toMatch(/no longer accepts/);
    expect(t.app.get(ConnectorRegistry).connection('t2o').syncToken).toBe(keep);
    const p = await list();
    expect(p.syncToken.lastRenew).toMatchObject({ ok: false, auto: false });
    answer = 'ok';
  });
});
