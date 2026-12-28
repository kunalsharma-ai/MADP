import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DownloadApprovals } from '../src/exports/download-approvals.js';
import { REASON, startTestApp } from './helpers.js';

/**
 * Every download waits for a second admin (28 Dec 2026): asked with a reason, decided by a different admin who holds
 * export.approve on the brand, downloaded once by the admin who asked, within 24 hours, and the file is then erased.
 */
let t: Awaited<ReturnType<typeof startTestApp>>;
let sql: pg.Client;
const tok: Record<string, string> = {};
const as = (who: string) => ({ authorization: `Bearer ${tok[who]}` });
const ask = (who: string, brand = 'mfr', screen = 'tickets') =>
  request(t.server)
    .post('/api/v1/files/export/table')
    .set(as(who))
    .set('x-madp-brand', brand)
    .set(REASON)
    .send({
      screen,
      format: 'csv',
      title: 'Ticket desk',
      columns: [{ key: 'no', label: 'Ticket' }],
      rows: [{ no: 'demo-secret-1' }],
    });
const decide = (who: string, id: string, body: object) =>
  request(t.server).post(`/api/v1/downloads/${id}/decision`).set(as(who)).send(body);
const file = (who: string, id: string) => request(t.server).post(`/api/v1/downloads/${id}/file`).set(as(who));
const list = async (who: string) => (await request(t.server).get('/api/v1/downloads').set(as(who)).expect(200)).body;
const row = async (id: string) => (await sql.query('select * from download_request where id = $1', [id])).rows[0];

beforeAll(async () => {
  t = await startTestApp({ DEMO_POPULATION_SIZE: '20' });
  for (const [who, role, brands] of [
    ['asker', 'super_admin', null],
    ['second', 'super_admin', null],
    ['mhoSuper', 'super_admin', ['mho']],
    ['brandAdmin', 'brand_admin', null],
    ['analyst', 'read_only_analyst', null],
  ] as const)
    tok[who] = (
      await t.adminToken(role, `dl.${who.toLowerCase()}@example.invalid`, brands ? [...brands] : null)
    ).token;
  sql = new pg.Client({ connectionString: t.dbUrl });
  await sql.connect();
}, 120_000);
afterAll(async () => {
  await sql?.end();
  await t?.stop();
});

describe('second-admin approval for downloads', () => {
  it('needs a reason, sends no file, and keeps the file encrypted', async () => {
    const none = await ask('asker').set('x-madp-download-reason', 'abc').expect(400);
    expect(none.body.code).toBe('reason_required');
    const r = await ask('asker').expect(202);
    expect(r.body).toEqual({ requested: true, id: expect.any(String), title: 'Ticket desk' });
    const saved = await row(r.body.id);
    expect(saved).toMatchObject({ state: 'pending', reason: 'Weekly check for the team', pii: true, rows: 1 });
    expect(JSON.stringify(saved)).not.toContain('demo-secret-1');
    expect(JSON.stringify(await list('second'))).not.toContain('demo-secret-1');
    const early = await file('asker', r.body.id).expect(409);
    expect(early.body.code).toBe('not_approved');
  });

  it('is decided only by a different admin with the permission on that brand', async () => {
    const { id } = (await ask('asker').expect(202)).body;
    const own = await decide('asker', id, { decision: 'approve' }).expect(409);
    expect(own.body.code).toBe('four_eyes');
    await decide('brandAdmin', id, { decision: 'approve' }).expect(403);
    await decide('mhoSuper', id, { decision: 'approve' }).expect(403);
    expect((await list('asker')).waiting.map((x: { id: string }) => x.id)).not.toContain(id);
    expect((await list('mhoSuper')).waiting).toEqual([]);
    expect((await list('second')).waiting.find((x: { id: string }) => x.id === id)).toMatchObject({
      canDecide: true,
      columns: ['Ticket'],
      reason: 'Weekly check for the team',
    });
    await decide('second', id, { decision: 'approve' }).expect(200);
    await decide('second', id, { decision: 'approve' }).expect(409);
  });

  it('gives the file once, only to the admin who asked, then erases it', async () => {
    const { id } = (await ask('asker').expect(202)).body;
    await decide('second', id, { decision: 'approve' }).expect(200);
    expect((await request(t.server).get('/api/v1/downloads/alerts').set(as('asker')).expect(200)).body.ready).toBeGreaterThan(0);
    await file('second', id).expect(404);
    // two clicks at once: one file
    const both = await Promise.all([file('asker', id), file('asker', id)]);
    expect(both.map((x) => x.status).sort()).toEqual([200, 410]);
    expect(both.find((x) => x.status === 200)!.text).toContain('demo-secret-1');
    await file('asker', id).expect(410);
    expect(await row(id)).toMatchObject({ state: 'downloaded', file_enc: null });
    const a = await sql.query(
      `select action, metadata from audit_event where target_id = $1 or metadata->>'downloadRequestId' = $1 order by id`,
      [id],
    );
    expect(a.rows.map((x) => x.action)).toEqual(['download.requested', 'download.approved', 'screen.exported']);
    expect(a.rows[2].metadata.approvedBy).toBeTruthy();
  });

  it('a rejection needs a note and erases the file', async () => {
    const { id } = (await ask('asker').expect(202)).body;
    await decide('second', id, { decision: 'reject' }).expect(400);
    await decide('second', id, { decision: 'reject', note: 'Not needed for this' }).expect(200);
    await file('asker', id).expect(410);
    expect(await row(id)).toMatchObject({ state: 'rejected', file_enc: null });
    expect((await list('asker')).mine.find((x: { id: string }) => x.id === id).decisionNote).toBe('Not needed for this');
  });

  it('closes after 24 hours, and after 7 days without a decision', async () => {
    const a = (await ask('asker').expect(202)).body.id;
    const b = (await ask('asker').expect(202)).body.id;
    await decide('second', a, { decision: 'approve' }).expect(200);
    const hours = (new Date((await row(a)).expires_at).getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);
    await t.app.get(DownloadApprovals).sweep(new Date(Date.now() + 23 * 3_600_000));
    expect((await row(a)).state).toBe('approved');
    await sql.query(`update download_request set expires_at = now() - interval '1 minute' where id = $1`, [a]);
    await sql.query(`update download_request set requested_at = now() - interval '8 days' where id = $1`, [b]);
    await file('asker', a).expect(410);
    await decide('second', b, { decision: 'approve' }).expect(409);
    for (const id of [a, b]) expect(await row(id)).toMatchObject({ state: 'expired', file_enc: null });
  });

  it('checks the requester still holds the permission when they download', async () => {
    const { id } = (await ask('analyst', 'all', 'geo').expect(202)).body;
    await decide('second', id, { decision: 'approve' }).expect(200);
    await sql.query(`update download_request set needs = array['export.read', 'export.pii'] where id = $1`, [id]);
    await file('analyst', id).expect(403);
    expect((await row(id)).state).toBe('approved');
  });

  it('covers a CSV or guide the browser makes itself', async () => {
    const send = (who: string, screen: string) =>
      request(t.server)
        .post('/api/v1/files/export/text')
        .set(as(who))
        .set('x-madp-brand', 'all')
        .set(REASON)
        .send({ screen, title: 'Quality members', name: 'quality-members-t2o.csv', content: 'person_id\n1\n', rows: 1 });
    const r = await t.release(tok.asker!, await send('asker', 'verification').expect(202));
    expect(r.text).toBe('person_id\n1\n');
    await send('analyst', 'network_rows').expect(403);
  });
});
