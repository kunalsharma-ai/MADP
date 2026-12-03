import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { startTestApp } from './helpers.js';

/**
 * Kunal, 2026-11-30 ("still getting the same"): a secret left saved from before (an old value, or a URL pasted by
 * mistake) must not block the panel screens. The panel refuses the signed call, MADP retries once with the panel
 * token, and later calls go straight to the token.
 */
const TOKEN = 'demo-panel-admin-token-0123456789';
const WRONG_SECRET = 'demo-wrong-secret-0123456789abcdef0123456789';

describe('a wrong saved admin secret falls back to the panel token', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let server: Server;
  const seen: { auth: string; signature: string }[] = [];

  beforeAll(async () => {
    server = createServer((req, res) => {
      seen.push({
        auth: String(req.headers.authorization ?? ''),
        signature: String(req.headers['x-madp-signature'] ?? ''),
      });
      const ok = req.headers.authorization === `Bearer ${TOKEN}`;
      // Like T2O: a screen this panel doesn't have answers 404 to the token (and 401 to the old secret).
      if (ok && req.url?.includes('/data-requests')) {
        res.writeHead(404, { 'content-type': 'application/json' });
        return res.end(
          JSON.stringify({
            status: 'error',
            code: 'not_found',
            message: "Not a route of this panel's admin API",
          }),
        );
      }
      res.writeHead(ok ? 200 : 401, { 'content-type': 'application/json' });
      res.end(
        ok
          ? JSON.stringify({ status: 'success', data: { items: [], total: 0, page: 1, pageSize: 50 } })
          : JSON.stringify({ status: 'error', code: 'admin_auth', message: 'Bad signature' }),
      );
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    t = await startTestApp({
      T2O_API_BASE_URL: base,
      T2O_API_TOKEN: TOKEN,
      T2O_ADMIN_API_BASE_URL: base,
      PANEL_ADMIN_API_SECRET: WRONG_SECRET,
    });
  }, 120_000);

  afterAll(async () => {
    await t?.stop();
    server?.close();
  });

  it('calls with the token first, so a wrong saved secret is never sent while the token works', async () => {
    const admin = await t.adminToken('super_admin');
    const get = () =>
      request(t.server)
        .get('/api/v1/panel/members')
        .set({ authorization: `Bearer ${admin.token}`, 'x-madp-brand': 't2o' })
        .expect(200);

    await get();
    expect(seen).toHaveLength(1);
    expect(seen[0]!.auth).toBe(`Bearer ${TOKEN}`);
    expect(seen[0]!.signature).toBe('');

    await get();
    expect(seen).toHaveLength(2);
    expect(seen[1]!.auth).toBe(`Bearer ${TOKEN}`);
    expect(seen[1]!.signature).toBe('');
  });

  it("keeps the panel's 404 for a screen it lacks, so MADP answers from its copy instead of 'refused'", async () => {
    const admin = await t.adminToken('super_admin', 'fallback-404@example.invalid');
    const r = await request(t.server)
      .get('/api/v1/panel/data-requests?status=open')
      .set({ authorization: `Bearer ${admin.token}`, 'x-madp-brand': 't2o' })
      .expect(200);
    expect(r.body.source).toBe('madp_copy');
  });
});
