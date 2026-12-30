import { readFileSync } from 'node:fs';
import request from 'supertest';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AccessMatrix } from '@madp/contracts';
import { SECTION_ROLES, rolePermissions } from '../src/auth/section-roles.js';
import { Database } from '../src/db/database.js';
import { SupportMailer } from '../src/support/support-mailer.js';
import { startTestApp } from './helpers.js';

/**
 * Kunal, 29 Dec 2026: the Primary Super Admin makes users, picks their rights section by section, and the API enforces
 * them on every address; new users set their own password from a link in an e-mail.
 */
let t: Awaited<ReturnType<typeof startTestApp>>;
let owner: string;
let ownerId: string;
const mails: { to: { address: string }; html: string; text: string; subject: string }[] = [];
let mailWorks = true;

type Method = 'get' | 'post' | 'put' | 'delete';
const call = (
  token: string,
  method: Method,
  path: string,
  body?: object,
  headers: Record<string, string> = {},
) => {
  const r = request(t.server)[method](`/api/v1${path}`).set('authorization', `Bearer ${token}`).set(headers);
  return body ? r.send(body) : r;
};
const on = (panel: string) => ({ 'x-madp-brand': panel });
const exec = (q: ReturnType<typeof sql>) => t.app.get(Database).db.execute(q);
const linkIn = (m: (typeof mails)[number]) => /\/invite#([A-Za-z0-9_-]{43})/.exec(m.text)![1]!;
const matrix = (sections: AccessMatrix['sections'], more: Partial<AccessMatrix> = {}): AccessMatrix => ({
  sections,
  locked: [],
  special: [],
  ...more,
});
const PASSWORD = 'a password of my own';

let n = 0;
/** Adds a user the way the console does and signs them in through the link in the e-mail. */
async function join(
  by: string,
  role: string,
  brands: string[] | null,
  access: AccessMatrix | null = null,
): Promise<{ id: string; token: string; email: string }> {
  const email = `user${++n}@example.invalid`;
  const made = await call(by, 'post', '/admins', {
    email,
    displayName: `User ${n}`,
    grants: [{ role, brands }],
    access,
    invite: true,
  }).expect(201);
  expect(made.body.invite.sent).toBe(true);
  expect(JSON.stringify(made.body)).not.toMatch(/password/i);
  const token = linkIn(mails.at(-1)!);
  const r = await request(t.server)
    .post('/api/v1/invite/accept')
    .send({ token, password: PASSWORD })
    .expect(200);
  return { id: made.body.id, token: r.body.token, email };
}

beforeAll(async () => {
  t = await startTestApp({ DEMO_POPULATION_SIZE: '30', REQUIRE_MFA: 'false', RATE_LIMIT_PER_MINUTE: '5000' });
  owner = (await t.adminToken('super_admin', 'owner@example.invalid')).token;
  ownerId = (await call(owner, 'get', '/auth/me')).body.id;
  t.app.get(SupportMailer).houseSender = async () =>
    mailWorks
      ? ({
          address: 'support@example.invalid',
          from: 'support@example.invalid',
          t: { sendMail: async (m: (typeof mails)[number]) => void mails.push(m) },
        } as never)
      : null;
});
afterAll(async () => t?.stop());

describe('ready-made roles', () => {
  it('are seeded as in section-roles.ts', async () => {
    const rows = (await call(owner, 'get', '/roles').expect(200)).body as {
      key: string;
      access: AccessMatrix;
      permissions: string[];
      defaultBrands: string[] | null;
    }[];
    for (const [key, def] of Object.entries(SECTION_ROLES)) {
      const row = rows.find((r) => r.key === key)!;
      expect(row.access).toEqual(def.access);
      expect(row.defaultBrands).toEqual(def.defaultBrands);
      expect(row.permissions).toEqual(rolePermissions(def.access));
    }
  });

  it('T2O Manager works on T2O only', async () => {
    const u = await join(owner, 't2o_manager', ['t2o']);
    const me = (await call(u.token, 'get', '/auth/me').expect(200)).body;
    expect(me.brands).toEqual(['t2o']);
    expect(me.sections.t2o.sections.members).toContain('manage');
    expect((await call(u.token, 'get', '/panel/audiences', undefined, on('mfr'))).status).toBe(403);
    expect((await call(u.token, 'get', '/reports', undefined, on('t2o'))).status).toBe(200);
    expect((await call(u.token, 'get', '/reports', undefined, on('mho'))).status).toBe(403);
    // Screens that add every panel together, and accounts, stay closed.
    for (const path of ['/dashboard/summary', '/panellists', '/admins', '/roles', '/security/sessions'])
      expect((await call(u.token, 'get', path)).status).toBe(403);
  });

  it('Standard Member looks and changes nothing', async () => {
    const u = await join(owner, 'standard_member', null);
    await call(u.token, 'get', '/dashboard/summary').expect(200);
    await call(u.token, 'post', '/audience/counts', {}).expect(200);
    await call(u.token, 'post', '/audience/saved', { name: 'Mine', filter: {} }).expect(403);
    expect((await call(u.token, 'get', '/connectors')).status).toBe(403);
    expect((await call(u.token, 'get', '/communications/campaigns')).status).toBe(403);
  });
});

describe('rights section by section', () => {
  it('gives whoever had "SampConnect control" the same rights on each of its parts (migration 0066)', async () => {
    const file = readFileSync(new URL('../drizzle/0066_connect_sections.sql', import.meta.url), 'utf8');
    const u = await join(owner, 'standard_member', null, matrix({ dashboard: ['view'] }));
    const after = async (access: object) => {
      await exec(sql`update admin_user set access = ${JSON.stringify(access)}::jsonb where id = ${u.id}`);
      for (const q of file.split('--> statement-breakpoint')) await exec(sql.raw(q));
      const r = await exec(sql`select access from admin_user where id = ${u.id}`);
      return (r.rows[0] as { access: AccessMatrix }).access;
    };
    const parts = ['people', 'panels', 'posts', 'profiles', 'jobs', 'games', 'settings'];
    const each = (a: string[]) => Object.fromEntries(parts.map((p) => [`connect_${p}`, a]));

    const looks = await after(matrix({ dashboard: ['view'], connect: ['view'] }));
    expect(looks.sections).toEqual({ dashboard: ['view'], connect: ['view'], ...each(['view']) });
    expect(looks.locked).toEqual([]);

    const runs = await after(matrix({ connect: ['view', 'manage'] }));
    expect(runs.sections).toEqual({
      connect: ['view', 'manage'],
      ...each(['view', 'manage']),
      connect_reports: ['view', 'manage'],
      connect_log: ['view'],
    });
    expect(rolePermissions(runs)).toEqual([
      'audit.read',
      'connect.manage',
      'connect.moderate',
      'connect.read',
    ]);

    const shut = await after(matrix({ dashboard: ['view'], connect: ['view'] }, { locked: ['connect'] }));
    expect([...shut.locked].sort()).toEqual(['connect', ...Object.keys(each([]))].sort());

    const none = matrix({ dashboard: ['view'] });
    expect(await after(none)).toEqual(none);
  });

  it('can give one part of SampConnect without the others', async () => {
    const u = await join(owner, 'standard_member', null, matrix({ connect_games: ['view', 'manage'] }));
    const status = async (method: Method, path: string, body?: object) =>
      (await call(u.token, method, path, body)).status;
    expect(await status('get', '/connect')).toBe(200);
    // allowed, but the body is not right: the right is checked first
    expect(await status('put', '/connect/games', {})).toBe(400);
    expect(await status('put', '/connect/connection', {})).toBe(403);
    expect(await status('get', '/connect/people')).toBe(403);
    expect(await status('get', '/connect/community-posts')).toBe(403);
    expect(await status('get', '/connect/reports')).toBe(403);
    expect(await status('get', '/connect/audit')).toBe(403);
    const me = await call(u.token, 'get', '/auth/me', undefined, { 'x-madp-screen': '/connect/games' });
    expect(me.body.permissions).toContain('connect.manage');
    const other = await call(u.token, 'get', '/auth/me', undefined, { 'x-madp-screen': '/connect/settings' });
    expect(other.body.permissions).not.toContain('connect.manage');
  });

  it('opens the sections and actions that are ticked and nothing else, also by a direct address', async () => {
    const u = await join(
      owner,
      'standard_member',
      null,
      matrix({ special_events: ['view'], reports: ['view'] }),
    );
    await call(u.token, 'get', '/special-events').expect(200);
    const no = await call(u.token, 'post', '/special-events/sync', {}).expect(403);
    expect(no.body.message).toContain('You can open Special events');
    // The role alone would open the dashboard: rights chosen for the user replace it.
    const hidden = await call(u.token, 'get', '/dashboard/summary').expect(403);
    expect(hidden.body.message).toContain('Executive dashboard');
    const denied = await exec(
      sql`select metadata from audit_event where action = 'authz.denied' and actor_id = ${u.id}::uuid`,
    );
    expect(denied.rows.map((r) => (r.metadata as { section: string }).section)).toContain('dashboard');
  });

  it('does not lend a permission from one section to another', async () => {
    // Site pages and Special events both use content.manage underneath.
    const u = await join(
      owner,
      'standard_member',
      null,
      matrix({ special_events: ['view'], site_pages: ['view', 'create', 'edit', 'manage'] }),
    );
    await call(u.token, 'put', '/special-events/settings', {}).expect(403);
    const all = (await call(u.token, 'get', '/auth/me')).body;
    expect(all.permissions).toContain('content.manage');
    const there = await call(u.token, 'get', '/auth/me', undefined, { 'x-madp-screen': '/special-events' });
    expect(there.body.permissions).not.toContain('content.manage');
  });

  it('locks and unlocks a section, at once and without losing its rights', async () => {
    const rights = matrix({ dashboard: ['view'], insights: ['view', 'manage'] });
    const u = await join(owner, 'standard_member', null, rights);
    await call(u.token, 'get', '/insights', undefined, on('t2o')).expect(200);
    await call(owner, 'put', `/admins/${u.id}`, {
      access: { ...rights, locked: ['insights'] },
      reason: 'closed for now',
    }).expect(200);
    const r = await call(u.token, 'get', '/insights', undefined, on('t2o')).expect(403);
    expect(r.body.message).toContain('locked');
    const me = (await call(u.token, 'get', '/auth/me')).body;
    expect(me.sections.t2o.locked).toEqual(['insights']);
    expect(me.permissions).not.toContain('insights.read');
    await call(owner, 'put', `/admins/${u.id}`, { access: rights, reason: 'open again' }).expect(200);
    await call(u.token, 'get', '/insights', undefined, on('t2o')).expect(200);
  });

  it('a download needs Export on the section of its screen', async () => {
    const u = await join(
      owner,
      'standard_member',
      null,
      matrix({ freshness: ['view', 'export'], geography: ['view'] }),
    );
    const file = (screen: string) =>
      call(
        u.token,
        'post',
        '/files/export/table',
        { screen, format: 'csv', title: 'x', columns: [{ key: 'a', label: 'A' }], rows: [{ a: 1 }] },
        { 'x-madp-download-reason': encodeURIComponent('Weekly check for the team') },
      );
    expect((await file('freshness')).status).toBe(202);
    expect((await file('geo')).status).toBe(403);
    expect((await file('members')).status).toBe(403);
  });

  it('refuses a matrix that makes no sense', async () => {
    const bad = (access: object) =>
      call(owner, 'post', '/admins', {
        email: 'bad@example.invalid',
        displayName: 'Bad',
        grants: [{ role: 'standard_member', brands: null }],
        access,
        invite: true,
      });
    expect((await bad(matrix({}))).status).toBe(400);
    expect((await bad(matrix({ reports: ['export'] }))).status).toBe(400);
    expect((await bad(matrix({ reports: ['view', 'delete'] }))).status).toBe(400);
    expect((await bad({ ...matrix({ reports: ['view'] }), special: ['admins.manage'] })).status).toBe(400);
  });

  it('custom roles: made, given, changed, and deleted once nobody has them', async () => {
    const role = {
      name: 'Ratings desk',
      description: '',
      access: matrix({ dashboard: ['view'], reports: ['view'] }),
    };
    await call(owner, 'post', '/roles', { key: 'ratings_desk', ...role }).expect(201);
    const u = await join(owner, 'ratings_desk', null);
    await call(u.token, 'get', '/dashboard/summary').expect(200);
    await call(owner, 'put', '/roles/ratings_desk', {
      ...role,
      access: matrix({ reports: ['view'] }),
      reason: 'no dashboard',
    }).expect(200);
    await call(u.token, 'get', '/dashboard/summary').expect(403);
    await call(owner, 'delete', '/roles/ratings_desk', { reason: 'not needed' }).expect(409);
    await call(owner, 'delete', `/admins/${u.id}`, { reason: 'left the team' }).expect(200);
    await call(owner, 'delete', '/roles/ratings_desk', { reason: 'not needed' }).expect(200);
    await call(owner, 'delete', '/roles/standard_member', { reason: 'not needed' }).expect(403);
  });
});

describe('Super Admins under the Primary', () => {
  const newUser = (email: string, role = 'standard_member', access: AccessMatrix | null = null) => ({
    email,
    displayName: 'New User',
    grants: [{ role, brands: null }],
    access,
    invite: true,
  });

  it('nobody but the Primary makes, changes or removes a Super Admin, and nobody touches the Primary', async () => {
    const a = await join(owner, 'super_admin', null);
    const b = await join(owner, 'super_admin', null);
    await call(a.token, 'post', '/admins', newUser('boss@example.invalid', 'super_admin')).expect(403);
    await call(a.token, 'put', `/admins/${b.id}`, { isActive: false, reason: 'taking over' }).expect(403);
    await call(a.token, 'delete', `/admins/${b.id}`, { reason: 'taking over' }).expect(403);
    await call(a.token, 'delete', `/admins/${ownerId}`, { reason: 'taking over' }).expect(403);
    await call(a.token, 'put', `/admins/${ownerId}`, {
      access: matrix({ dashboard: ['view'] }),
      reason: 'taking over',
    }).expect(403);
    // A full Super Admin still runs the members.
    const u = await join(a.token, 'standard_member', null);
    await call(a.token, 'put', `/admins/${u.id}`, { isActive: false, reason: 'on leave' }).expect(200);
    await call(owner, 'delete', `/admins/${b.id}`, { reason: 'left the team' }).expect(200);
  });

  it('a Super Admin can be limited to some sections, and cannot hand out more', async () => {
    const s = await join(
      owner,
      'super_admin',
      null,
      matrix({ users: ['view', 'create'], dashboard: ['view'], audience: ['view'] }),
    );
    await call(s.token, 'get', '/dashboard/summary').expect(200);
    await call(s.token, 'get', '/connectors').expect(403);
    await call(s.token, 'get', '/admins').expect(200);
    // Standard Member holds more sections than this Super Admin does.
    await call(s.token, 'post', '/admins', newUser('more@example.invalid')).expect(403);
    // Choosing rights needs Manage on Users.
    await call(
      s.token,
      'post',
      '/admins',
      newUser('own@example.invalid', 'standard_member', matrix({ dashboard: ['view'] })),
    ).expect(403);
    await call(s.token, 'post', '/roles', {
      key: 'sneaky',
      name: 'Sneaky',
      access: matrix({ dashboard: ['view'] }),
    }).expect(403);
    await call(owner, 'put', `/admins/${s.id}`, {
      access: matrix({ users: ['view', 'create', 'edit', 'manage'], dashboard: ['view'] }),
      reason: 'may manage now',
    }).expect(200);
    const made = await call(
      s.token,
      'post',
      '/admins',
      newUser('own@example.invalid', 'standard_member', matrix({ dashboard: ['view'] })),
    ).expect(201);
    await call(s.token, 'put', `/admins/${made.body.id}`, {
      access: matrix({ dashboard: ['view'], connectors: ['view'] }),
      reason: 'a bit more',
    }).expect(403);
    await call(s.token, 'delete', `/admins/${made.body.id}`, { reason: 'no delete right' }).expect(403);
    await call(s.token, 'put', `/admins/${s.id}`, { access: null, reason: 'give me all' }).expect(403);
  });
});

describe('invitations', () => {
  it('carries no password, says what they can open, and shows who has not joined', async () => {
    await call(owner, 'post', '/admins', {
      email: 'asha@example.invalid',
      displayName: 'Asha <b>Rao</b>',
      grants: [{ role: 'mho_manager', brands: ['mho'] }],
      invite: true,
    }).expect(201);
    const m = mails.at(-1)!;
    expect(m.to.address).toBe('asha@example.invalid');
    expect(m.html).toContain('MHO Manager');
    expect(m.html).toContain('/brands/mho.png');
    expect(m.html).not.toContain('/brands/t2o.png');
    expect(m.html).not.toContain('<b>Rao');
    const list = (await call(owner, 'get', '/admins').expect(200)).body as {
      email: string;
      status: string;
    }[];
    expect(list.find((x) => x.email === 'asha@example.invalid')?.status).toBe('invited');
    // The token is not kept, only its hash.
    const kept = await exec(sql`select token_hash from admin_invite`);
    expect(kept.rows.map((r) => r.token_hash)).not.toContain(linkIn(m));
  });

  it('the link works once, a new one replaces it, and it ends after 48 hours', async () => {
    const made = await call(owner, 'post', '/admins', {
      email: 'ravi@example.invalid',
      displayName: 'Ravi',
      grants: [{ role: 'standard_member', brands: null }],
      invite: true,
    }).expect(201);
    const first = linkIn(mails.at(-1)!);
    const post = (path: string, body: object) => request(t.server).post(`/api/v1/invite/${path}`).send(body);
    expect((await post('look', { token: first }).expect(200)).body.email).toBe('ravi@example.invalid');
    await call(owner, 'post', `/admins/${made.body.id}/invite`).expect(200);
    const second = linkIn(mails.at(-1)!);
    await post('look', { token: first }).expect(410);
    await exec(sql`update admin_invite set expires_at = now() - interval '1 minute' where used_at is null`);
    await post('accept', { token: second, password: PASSWORD }).expect(410);
    await call(owner, 'post', `/admins/${made.body.id}/invite`).expect(200);
    const third = linkIn(mails.at(-1)!);
    await post('accept', { token: third, password: 'short' }).expect(400);
    await post('accept', { token: third, password: PASSWORD }).expect(200);
    await post('accept', { token: third, password: 'another password' }).expect(410);
    await call(owner, 'post', `/admins/${made.body.id}/invite`).expect(409);
    await request(t.server)
      .post('/api/v1/auth/login')
      .send({ email: 'ravi@example.invalid', password: PASSWORD })
      .expect(200);
  });

  it('says so when no mail server is set, and can be sent later', async () => {
    mailWorks = false;
    const made = await call(owner, 'post', '/admins', {
      email: 'late@example.invalid',
      displayName: 'Late',
      grants: [{ role: 'standard_member', brands: null }],
      invite: true,
    }).expect(201);
    expect(made.body.invite).toMatchObject({ sent: false, problem: 'no_mail_server' });
    mailWorks = true;
    expect((await call(owner, 'post', `/admins/${made.body.id}/invite`).expect(200)).body.sent).toBe(true);
  });
});

describe('suspend, restore, delete', () => {
  it('ends sessions at once, frees the e-mail and keeps the audit trail', async () => {
    const u = await join(owner, 'standard_member', null);
    await call(owner, 'put', `/admins/${u.id}`, { isActive: false, reason: 'on leave' }).expect(200);
    await call(u.token, 'get', '/auth/me').expect(401);
    await call(owner, 'put', `/admins/${u.id}`, { isActive: true, reason: 'back again' }).expect(200);
    const again = await request(t.server)
      .post('/api/v1/auth/login')
      .send({ email: u.email, password: PASSWORD })
      .expect(200);
    await call(owner, 'delete', `/admins/${u.id}`, { reason: 'left the team' }).expect(200);
    await call(again.body.token, 'get', '/auth/me').expect(401);
    await request(t.server)
      .post('/api/v1/auth/login')
      .send({ email: u.email, password: PASSWORD })
      .expect(401);
    await call(owner, 'put', `/admins/${u.id}`, { isActive: true, reason: 'undo delete' }).expect(404);
    await call(owner, 'post', '/admins', {
      email: u.email,
      displayName: 'Same mail',
      grants: [{ role: 'standard_member', brands: null }],
      invite: true,
    }).expect(201);
    const log = await exec(
      sql`select action from audit_event where target_id = ${u.id} and outcome = 'success' order by id`,
    );
    expect(log.rows.map((r) => r.action)).toEqual([
      'admins.create',
      'admins.invite',
      'admins.invite_accepted',
      'admins.suspend',
      'admins.restore',
      'admins.delete',
    ]);
  });
});
