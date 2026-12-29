import { readFileSync } from 'node:fs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { Database } from '../src/db/database.js';
import { startTestApp } from './helpers.js';

/** Kunal, 29 Dec 2026: the existing login is the Primary Super Admin and no other admin can change it. */
let t: Awaited<ReturnType<typeof startTestApp>>;
let owner: string;
let second: string;
let ownerId: string;
const auth = (tok: string) => ({ authorization: `Bearer ${tok}` });
const exec = (q: ReturnType<typeof sql>) => t.app.get(Database).db.execute(q);
const me = (tok: string) => request(t.server).get('/api/v1/auth/me').set(auth(tok));
const sidOf = (tok: string) =>
  JSON.parse(Buffer.from(tok.split('.')[1]!, 'base64url').toString()).sid as string;
const primaries = async () =>
  (await exec(sql`select email from admin_user where is_primary`)).rows.map((r) => r.email);

beforeAll(async () => {
  t = await startTestApp({ DEMO_POPULATION_SIZE: '10' });
  await t.adminToken('super_admin', 'mfr-only@example.invalid', ['mfr']);
  owner = (await t.adminToken('super_admin', 'owner@example.invalid')).token;
  second = (await t.adminToken('super_admin', 'second@example.invalid')).token;
  ownerId = (await me(owner).expect(200)).body.id;
});
afterAll(async () => t?.stop());

describe('Primary Super Admin', () => {
  it('is the first Super Admin of every brand, and only one', async () => {
    expect(await primaries()).toEqual(['owner@example.invalid']);
    expect((await me(owner)).body.isPrimary).toBe(true);
    expect((await me(second)).body.isPrimary).toBe(false);
    await expect(
      exec(sql`update admin_user set is_primary = true where email = 'second@example.invalid'`),
    ).rejects.toThrow();
  });

  it('the migration picks the oldest active Super Admin of every brand on an existing database', async () => {
    const file = readFileSync(new URL('../drizzle/0057_primary_super_admin.sql', import.meta.url), 'utf8');
    const pick = sql.raw(file.split('--> statement-breakpoint').at(-1)!);
    await exec(sql`update admin_user set is_primary = false`);
    await exec(pick);
    expect(await primaries()).toEqual(['owner@example.invalid']);
  });

  it('cannot be changed, disabled, reset or signed out by another Super Admin, and the try is audited', async () => {
    const put = (body: object) =>
      request(t.server).put(`/api/v1/admins/${ownerId}`).set(auth(second)).send(body);
    await put({ isActive: false, reason: 'taking over' }).expect(403);
    await put({ displayName: 'Someone else', reason: 'taking over' }).expect(403);
    await put({ grants: [{ role: 'analyst', brands: null }], reason: 'taking over' }).expect(403);
    await request(t.server)
      .post(`/api/v1/admins/${ownerId}/reset-password`)
      .set(auth(second))
      .send({ reason: 'taking over' })
      .expect(403);
    const revoke = (tok: string, body: object) =>
      request(t.server).post('/api/v1/security/sessions/revoke').set(auth(tok)).send(body);
    await revoke(second, { sessionId: sidOf(owner), reason: 'taking over' }).expect(403);
    await revoke(second, { everyone: true, reason: 'taking over' }).expect(200);
    await me(owner).expect(200);
    const denied = await exec(
      sql`select action from audit_event where outcome = 'denied' and target_id = ${ownerId}`,
    );
    expect(denied.rows.length).toBe(4);
  });

  it('keeps full control over the other Super Admins', async () => {
    const id = (await me(second).expect(200)).body.id;
    await request(t.server)
      .put(`/api/v1/admins/${id}`)
      .set(auth(owner))
      .send({ isActive: false, reason: 'left the company' })
      .expect(200);
    await me(second).expect(401);
  });
});
