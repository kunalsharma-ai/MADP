import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';

/**
 * Teen Panel from MADP's synced copy (Kunal, 2 Dec 2026: MFR's member site serves teen profiles, but MADP's Teen
 * Panel showed 0). The stand-in panel lists nobody on MFR's Teen list (its teens are on the older "minor" category,
 * which that list leaves out) and has no Teen route on T2O (404). MADP then answers from its synced copy, read-only.
 */
const SECRET = 'demo-panel-admin-secret-0123456789abcdef0123';
const bearer = (t: string, brand: string) => ({ authorization: `Bearer ${t}`, 'x-madp-brand': brand });

function fakePanel() {
  const calls: string[] = [];
  const read = (req: IncomingMessage) =>
    new Promise<void>((r) => {
      req.on('data', () => undefined);
      req.on('end', () => r());
    });
  const server: Server = createServer(async (req, res) => {
    await read(req);
    calls.push(`${req.headers['x-madp-origin'] ?? ''} ${req.url}`);
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const origin = String(req.headers['x-madp-origin'] ?? '');
    if (req.url?.startsWith('/api/v1/admin/teens') && origin.includes('myfrequentrewards'))
      return send(200, { status: 'success', message: 'ok', data: { total: 0, due: 0, items: [] } });
    return send(404, { status: 'error', code: 'not_found', message: 'Not found' });
  });
  return { server, calls };
}

describe("Teen Panel from MADP's synced copy", () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let panel: ReturnType<typeof fakePanel>;
  let sql: pg.Client;
  let token = '';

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
    token = (await t.adminToken('super_admin', 'me.teens@example.invalid')).token;
    const year = new Date().getUTCFullYear();
    const add = async (
      panelCode: string,
      id: string,
      category: string,
      birthYear: number,
      status = 'active',
    ) => {
      const person = (await sql.query("insert into master_person (data_mode) values ('demo') returning id"))
        .rows[0].id;
      const si = (
        await sql.query(
          "insert into source_identity (data_mode, panel, source_member_id, master_person_id, source_category, birth_year) values ('demo', $1, $2, $3, $4, $5) returning id",
          [panelCode, id, person, category, birthYear],
        )
      ).rows[0].id;
      await sql.query(
        "insert into panel_membership (data_mode, master_person_id, panel, source_identity_id, status) values ('demo', $1, $2, $3, $4)",
        [person, panelCode, si, status],
      );
    };
    await add('mfr', 'demo-mfr-teen-1', 'minor', year - 15);
    await add('mfr', 'demo-mfr-teen-2', 'b2c-minor', year - 14);
    await add('mfr', 'demo-mfr-teen-gone', 'b2c-minor', year - 14, 'deleted');
    await add('mfr', 'demo-mfr-adult', 'b2c', year - 30);
    await add('t2o', 'demo-t2o-teen', 'minor', year - 16);
  }, 120_000);
  afterAll(async () => {
    await sql?.end();
    await t?.stop();
    panel?.server.close();
  });

  it("fills an empty panel Teen list from MADP's copy, read-only", async () => {
    const r = await request(t.server).get('/api/v1/panel/teens').set(bearer(token, 'mfr')).expect(200);
    expect(r.body).toMatchObject({ source: 'madp_copy', total: 2, everyTeen: 2 });
    expect(r.body.items.map((x: { id: string }) => x.id).sort()).toEqual([
      'demo-mfr-teen-1',
      'demo-mfr-teen-2',
    ]);
    expect(r.body.items[0]).toMatchObject({ registration: null, guardian: null, adultMove: null, age: 15 });
    expect(panel.calls.some((c) => c.includes('/api/v1/admin/teens'))).toBe(true);
  });

  it('keeps every-teen count on a narrow view', async () => {
    const r = await request(t.server)
      .get('/api/v1/panel/teens?turning18=30')
      .set(bearer(token, 'mfr'))
      .expect(200);
    expect(r.body.total).toBe(0);
    expect(r.body.everyTeen).toBe(2);
  });

  it('answers a panel without the Teen route from the copy', async () => {
    const r = await request(t.server).get('/api/v1/panel/teens').set(bearer(token, 't2o')).expect(200);
    expect(r.body).toMatchObject({ source: 'madp_copy', total: 1, everyTeen: 1 });
    expect(r.body.items[0]).toMatchObject({
      id: 'demo-t2o-teen',
      name: 'Teen member',
      birthYear: expect.any(Number),
    });
  });
});
