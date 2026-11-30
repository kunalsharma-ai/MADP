import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signPanelAdmin } from '@madp/connectors';
import { startTestApp } from './helpers.js';

/**
 * The Archive of console content (contract 1.3.0, admin.trash) through MADP: each kind needs the permission that
 * manages it, the list only shows those kinds, and every step is audited. A stand-in for the panel's /api/v1/admin
 * (kunalsharma-ai/MFR, app/admin/trash.js) checks the signature and answers like it.
 */
const SECRET = 'demo-panel-admin-secret-0123456789abcdef0123';
const bearer = (t: string, brand: string) => ({ authorization: `Bearer ${t}`, 'x-madp-brand': brand });
const ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';

function fakePanel() {
  const seen: string[] = [];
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
    if (h('x-madp-signature') !== want) return send(401, { status: 'error', code: 'admin_auth', message: 'Bad signature' });
    seen.push(`${req.method} ${req.url}`);
    const p = new URL(req.url!, 'http://x').pathname;
    if (p === '/api/v1/admin/trash')
      return send(200, {
        status: 'success',
        data: [
          { kind: 'audience', id: ID, label: 'Delhi gamers', deletedAt: '2026-11-30T10:00:00Z', restoreUntil: '2026-12-30T10:00:00Z', deletedBy: null, reason: 'Not used' },
          { kind: 'reward', id: ID, label: 'Gift card', deletedAt: '2026-11-30T09:00:00Z', restoreUntil: '2026-12-30T09:00:00Z', deletedBy: null, reason: 'Supplier stopped' },
        ],
      });
    const m = /^\/api\/v1\/admin\/trash\/(\w+)\/([a-f0-9]{24})\/(delete|restore|purge)$/.exec(p);
    if (m) return send(200, { status: 'success', data: { before: { deleted: m[3] !== 'delete' }, after: { deleted: m[3] === 'delete' }, label: 'Delhi gamers' } });
    return send(404, { status: 'error', code: 'not_found', message: 'Not found' });
  });
  return { server, seen };
}

describe('Archive of console content', () => {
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
    tok.super = (await t.adminToken('super_admin', 'trash.super@example.invalid')).token;
    tok.support = (await t.adminToken('support_agent', 'trash.support@example.invalid')).token;
  }, 120_000);
  afterAll(async () => {
    await sql?.end();
    await t?.stop();
    panel?.server.close();
  });

  it('deletes, restores and purges with a reason and an audit entry, on every brand', async () => {
    for (const brand of ['t2o', 'mfr', 'mho'] as const) {
      await request(t.server).post(`/api/v1/panel/trash/audience/${ID}/delete`).set(bearer(tok.super!, brand)).send({}).expect(400);
      for (const step of ['delete', 'restore', 'purge'] as const) {
        await request(t.server).post(`/api/v1/panel/trash/audience/${ID}/${step}`).set(bearer(tok.super!, brand)).send({ reason: 'Not used any more' }).expect(201);
        expect(panel.seen.at(-1)).toBe(`POST /api/v1/admin/trash/audience/${ID}/${step}`);
        const a = (await sql.query('select target_id, reason, metadata from audit_event where action = $1 and panel = $2 order by id desc limit 1', [`audience.${step}`, brand])).rows[0];
        expect(a).toMatchObject({ target_id: ID, reason: 'Not used any more', metadata: { label: 'Delhi gamers' } });
      }
    }
    await request(t.server).post(`/api/v1/panel/trash/planet/${ID}/delete`).set(bearer(tok.super!, 'mfr')).send({ reason: 'Not used any more' }).expect(400);
  });

  it('lists only the kinds the admin manages, and refuses the others', async () => {
    const all = await request(t.server).get('/api/v1/panel/trash').set(bearer(tok.super!, 'mfr')).expect(200);
    expect(all.body.items.map((r: { kind: string }) => r.kind)).toEqual(['audience', 'reward']);
    const support = await request(t.server).get('/api/v1/panel/trash').set(bearer(tok.support!, 'mfr')).expect(200);
    expect(support.body.items).toEqual([]);
    const before = panel.seen.length;
    await request(t.server).post(`/api/v1/panel/trash/reward/${ID}/delete`).set(bearer(tok.support!, 'mfr')).send({ reason: 'Not used any more' }).expect(403);
    expect(panel.seen.length).toBe(before);
  });
});
