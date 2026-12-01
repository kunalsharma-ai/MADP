import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { Database } from '../src/db/database.js';
import { startTestApp } from './helpers.js';

/**
 * Sessions & tokens: a Super Admin of every brand decides the console's idle time and longest sign-in (or never),
 * the API enforces them on sessions already open, and can sign out one session or everyone else. All audited.
 */
let t: Awaited<ReturnType<typeof startTestApp>>;
let boss: string;
const auth = (tok: string) => ({ authorization: `Bearer ${tok}` });
const exec = (q: ReturnType<typeof sql>) => t.app.get(Database).db.execute(q);
const me = (tok: string) => request(t.server).get('/api/v1/auth/me').set(auth(tok));
const policy = (body: object, tok = boss) =>
  request(t.server).put('/api/v1/security/session-policy').set(auth(tok)).send(body);
const sidOf = (tok: string) =>
  JSON.parse(Buffer.from(tok.split('.')[1]!, 'base64url').toString()).sid as string;

beforeAll(async () => {
  t = await startTestApp({ DEMO_POPULATION_SIZE: '10' });
  boss = (await t.adminToken('super_admin')).token;
});
afterAll(async () => t?.stop());

describe('session policy', () => {
  it('only a Super Admin of every brand reads or changes it', async () => {
    const p = (await request(t.server).get('/api/v1/security/session-policy').set(auth(boss)).expect(200))
      .body;
    expect(p).toMatchObject({ updatedAt: null, defaults: { idleMinutes: 120 } });
    expect(p.idleMinutes).toBe(120);
    const mfrBoss = (await t.adminToken('super_admin', 'mfr-boss@example.invalid', ['mfr'])).token;
    await request(t.server).get('/api/v1/security/session-policy').set(auth(mfrBoss)).expect(403);
    const analyst = (await t.adminToken('analyst')).token;
    await request(t.server).get('/api/v1/security/sessions').set(auth(analyst)).expect(403);
    await policy({ idleMinutes: 30, lifetimeMinutes: null, reason: 'x' }).expect(400);
    await policy({ idleMinutes: 600, lifetimeMinutes: 60, reason: 'longer idle than sign-in' }).expect(400);
    await policy({ idleMinutes: 1, lifetimeMinutes: null, reason: 'too short' }).expect(400);
  });

  it('applies the idle time and the longest sign-in to sessions already open, and never means never', async () => {
    const other = (await t.adminToken('analyst', 'worker@example.invalid')).token;
    const sid = sidOf(other);
    await me(other).expect(200);
    // Idle for 3 hours: over the default 120 minutes, fine once idle is "never".
    await policy({ idleMinutes: null, lifetimeMinutes: null, reason: 'owner wants no time-outs' }).expect(
      200,
    );
    await exec(
      sql`update admin_session set last_seen_at = now() - interval '3 hours', created_at = now() - interval '400 days' where id = ${sid}`,
    );
    await me(other).expect(200);
    // Now 30 minutes idle: the same session ends.
    await exec(sql`update admin_session set last_seen_at = now() - interval '3 hours' where id = ${sid}`);
    const p = (
      await policy({ idleMinutes: 30, lifetimeMinutes: null, reason: 'back to a short idle time' }).expect(
        200,
      )
    ).body;
    expect(p).toMatchObject({ idleMinutes: 30, lifetimeMinutes: null });
    expect(p.updatedBy).toBeTruthy();
    expect((await me(other).expect(401)).body.message).toMatch(/inactivity/);

    // Longest sign-in: an active session older than the limit ends too.
    const third = (await t.adminToken('analyst', 'third@example.invalid')).token;
    await exec(
      sql`update admin_session set created_at = now() - interval '2 hours' where id = ${sidOf(third)}`,
    );
    await policy({ idleMinutes: 30, lifetimeMinutes: 60, reason: 'one hour at most' }).expect(200);
    expect((await me(third).expect(401)).body.message).toMatch(/time limit/);
    await me(boss).expect(200);

    const audit = await exec(
      sql`select metadata from audit_event where action = 'security.session_policy.updated' order by at`,
    );
    expect(audit.rows.length).toBe(3);
    expect((audit.rows[2] as { metadata: { reason: string } }).metadata.reason).toBe('one hour at most');
    await policy({ idleMinutes: null, lifetimeMinutes: null, reason: 'reset for the next test' }).expect(200);
  });

  it('lists open sessions and signs out one, or everyone else', async () => {
    const a = (await t.adminToken('analyst', 'a@example.invalid')).token;
    const b = (await t.adminToken('analyst', 'b@example.invalid')).token;
    const list = (await request(t.server).get('/api/v1/security/sessions').set(auth(boss)).expect(200)).body;
    expect(list.find((s: { current: boolean }) => s.current).id).toBe(sidOf(boss));
    expect(list.map((s: { id: string }) => s.id)).toEqual(expect.arrayContaining([sidOf(a), sidOf(b)]));
    const revoke = (body: object) =>
      request(t.server).post('/api/v1/security/sessions/revoke').set(auth(boss)).send(body);
    await revoke({ sessionId: sidOf(boss), reason: 'myself' }).expect(403);
    await revoke({ sessionId: sidOf(a), reason: 'left the company' }).expect(200);
    await me(a).expect(401);
    await me(b).expect(200);
    await revoke({ sessionId: sidOf(a), reason: 'again' }).expect(404);
    const all = (await revoke({ everyone: true, reason: 'rotating everything' }).expect(200)).body;
    expect(all.ended).toBeGreaterThanOrEqual(1);
    await me(b).expect(401);
    await me(boss).expect(200);
  });
});
