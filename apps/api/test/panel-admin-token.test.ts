import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { startTestApp } from './helpers.js';

/**
 * Kunal, 2026-11-30: "token se sara kaam ho raha hai": with no admin secret set, MADP runs the panel admin screens
 * with the panel's token (the one it syncs with), sent as a Bearer token, on the sync address. A stand-in panel
 * accepts only that token, the way the shared backend's admin API does since token sign-in (contract 1.2.0).
 */
const TOKEN = 'demo-panel-admin-token-0123456789';

describe('panel admin screens with the panel token and no secret', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let server: Server;
  const seen: { auth: string; origin: string; signature: string; path: string }[] = [];

  beforeAll(async () => {
    server = createServer((req, res) => {
      seen.push({
        auth: String(req.headers.authorization ?? ''),
        origin: String(req.headers['x-madp-origin'] ?? ''),
        signature: String(req.headers['x-madp-signature'] ?? ''),
        path: req.url ?? '',
      });
      res.writeHead(req.headers.authorization === `Bearer ${TOKEN}` ? 200 : 401, {
        'content-type': 'application/json',
      });
      res.end(
        req.headers.authorization === `Bearer ${TOKEN}`
          ? JSON.stringify({ status: 'success', data: { items: [], total: 0, page: 1, pageSize: 50 } })
          : JSON.stringify({ status: 'error', code: 'admin_auth', message: 'Unauthorized' }),
      );
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    t = await startTestApp({ T2O_API_BASE_URL: base, T2O_API_TOKEN: TOKEN });
  }, 120_000);

  afterAll(async () => {
    await t?.stop();
    server?.close();
  });

  it('sends the token, names the brand, and signs nothing', async () => {
    const admin = await t.adminToken('super_admin');
    const res = await request(t.server)
      .get('/api/v1/panel/members')
      .set({ authorization: `Bearer ${admin.token}`, 'x-madp-brand': 't2o' })
      .expect(200);
    expect(res.body.total).toBe(0);
    const last = seen.at(-1)!;
    expect(last.path.startsWith('/api/v1/admin/members')).toBe(true);
    expect(last.auth).toBe(`Bearer ${TOKEN}`);
    expect(last.origin).toBe('www.turn2opinion.com');
    expect(last.signature).toBe('');
  });

  it('a brand with neither a token nor a secret still says it is not connected', async () => {
    const admin = await t.adminToken('super_admin', 'second@example.invalid');
    const res = await request(t.server)
      .get('/api/v1/panel/members')
      .set({ authorization: `Bearer ${admin.token}`, 'x-madp-brand': 'mho' })
      .expect(503);
    expect(res.body.code).toBe('panel_admin_not_configured');
  });
});
