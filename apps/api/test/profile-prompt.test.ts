import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SHARED_BACKEND_CAPABILITIES } from '@madp/panel-contract';
import { ConnectorRegistry } from '../src/connectors/connector-registry.js';
import { startTestApp } from './helpers.js';

/**
 * The "please complete your profile" pop-up (contract 1.16.0, admin.profile_prompt), for T2O, MFR and MHO, against a
 * stand-in for the panel's /api/v1/admin that keeps the answers of the panels' app/member/profilePrompt.js.
 */
const TOKEN = 'demo-panel-admin-token-0123456789';
const BRANDS = ['t2o', 'mfr', 'mho'] as const;
const bearer = (t: string, brand: string) => ({ authorization: `Bearer ${t}`, 'x-madp-brand': brand });
const DEFAULTS = {
  title: 'Hi {name}, please complete your profile',
  message: 'A few of your profile questions are still waiting for an answer.',
  button: 'Complete now',
  gapDays: 1,
  laterDays: 3,
};
const SAVE = {
  on: ['b2c'],
  title: 'Hi {name}, {left} questions left',
  message: 'Please finish them.',
  button: 'Finish now',
  gapDays: 2,
  laterDays: 5,
  reason: 'Start with Consumer members',
};

function fakePanel() {
  const seen: { method: string; body: Record<string, unknown> }[] = [];
  let saved: Record<string, unknown> & { on: string[] } = { ...DEFAULTS, on: [] };
  const read = (req: IncomingMessage) =>
    new Promise<string>((r) => {
      let s = '';
      req.on('data', (c) => (s += c));
      req.on('end', () => r(s));
    });
  const server: Server = createServer(async (req, res) => {
    const raw = await read(req);
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.headers.authorization !== `Bearer ${TOKEN}`)
      return send(401, { status: 'error', code: 'admin_auth', message: 'No token' });
    if (new URL(req.url!, 'http://x').pathname !== '/api/v1/admin/profile-prompt')
      return send(404, { status: 'error', code: 'not_found', message: 'Not found' });
    const body = raw ? JSON.parse(raw) : {};
    seen.push({ method: req.method!, body });
    if (req.method === 'PUT') {
      const unknown = body.on.find((c: string) => !['b2b', 'b2c'].includes(c));
      if (unknown)
        return send(400, {
          status: 'error',
          code: 'invalid_value',
          message: `"${unknown}" is not a segment of this panel`,
        });
      saved = body;
    }
    const { on, reason, ...texts } = saved;
    return send(200, {
      status: 'success',
      data: {
        ...texts,
        segments: ['b2b', 'b2c'].map((category) => ({
          category,
          on: on.includes(category),
          members: 4,
          shown: 9,
          opened: 3,
          later: 1,
          completed: 2,
        })),
        defaults: DEFAULTS,
        updatedBy: null,
        updatedAt: null,
        reason: reason ?? null,
      },
    });
  });
  return { server, seen, reset: () => (saved = { ...DEFAULTS, on: [] }) };
}

describe('the "please complete your profile" pop-up from MADP (contract 1.16.0)', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let panel: ReturnType<typeof fakePanel>;
  let sql: pg.Client;
  const tok: Record<string, string> = {};
  const offer = (brand: string, on: boolean) => {
    const contracts = (t.app.get(ConnectorRegistry) as unknown as { contracts: Map<string, unknown> })
      .contracts;
    contracts.set(brand, {
      source: 'discovered',
      version: on ? '1.16.0' : '1.15.0',
      capabilities: [...SHARED_BACKEND_CAPABILITIES, ...(on ? ['admin.profile_prompt'] : [])],
    });
  };
  const put = (brand: string, token: string, body: object) =>
    request(t.server).put('/api/v1/panel/profile-prompt').set(bearer(token, brand)).send(body);

  beforeAll(async () => {
    panel = fakePanel();
    await new Promise<void>((r) => panel.server.listen(0, '127.0.0.1', () => r()));
    const base = `http://127.0.0.1:${(panel.server.address() as AddressInfo).port}`;
    t = await startTestApp({
      T2O_API_BASE_URL: base,
      MFR_API_BASE_URL: base,
      MHO_API_BASE_URL: base,
      T2O_API_TOKEN: TOKEN,
      MFR_API_TOKEN: TOKEN,
      MHO_API_TOKEN: TOKEN,
    });
    sql = new pg.Client({ connectionString: t.dbUrl });
    await sql.connect();
    tok.super = (await t.adminToken('super_admin', 'prompt.super@example.invalid')).token;
    tok.support = (await t.adminToken('support_agent', 'prompt.support@example.invalid')).token;
  }, 120_000);
  afterAll(async () => {
    await sql?.end();
    await t?.stop();
    panel?.server.close();
  });

  it.each(BRANDS)('%s: shows the counts, saves the settings and audits old and new values', async (brand) => {
    offer(brand, true);
    panel.reset();
    const before = await request(t.server)
      .get('/api/v1/panel/profile-prompt')
      .set(bearer(tok.super!, brand))
      .expect(200);
    expect(before.body).toMatchObject({ ...DEFAULTS, canEdit: true });
    expect(before.body.segments.map((s: { on: boolean }) => s.on)).toEqual([false, false]);
    expect(before.body.segments[1]).toMatchObject({ members: 4, opened: 3, later: 1, completed: 2 });

    const after = await put(brand, tok.super!, SAVE).expect(200);
    expect(panel.seen.at(-1)).toEqual({ method: 'PUT', body: SAVE });
    expect(after.body.segments).toMatchObject([
      { category: 'b2b', on: false },
      { category: 'b2c', on: true },
    ]);
    const { rows } = await sql.query(
      "select reason, before, after from audit_event where action = 'qb.profile_prompt.update' and panel = $1",
      [brand],
    );
    const { reason, ...settings } = SAVE;
    expect(rows).toEqual([{ reason, before: { ...DEFAULTS, on: [] }, after: settings }]);
  });

  it('refuses bad values and people without the permission before the panel hears of it', async () => {
    offer('t2o', true);
    const calls = panel.seen.length;
    for (const bad of [
      { reason: '' },
      { title: '' },
      { title: 'x'.repeat(81) },
      { message: '<b>Hi</b>' },
      { gapDays: 0 },
      { laterDays: 61 },
      { gapDays: 1.5 },
      { extra: 1 },
    ])
      await put('t2o', tok.super!, { ...SAVE, ...bad }).expect(400);
    await put('t2o', tok.support!, SAVE).expect(403);
    expect(panel.seen.length).toBe(calls);
  });

  it("passes on the panel's own refusal", async () => {
    offer('mho', true);
    const r = await put('mho', tok.super!, { ...SAVE, on: ['pilots'] });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(r.status).toBeLessThan(500);
    expect(r.body.message).toContain('pilots');
  });

  it.each(BRANDS)('%s: a panel that does not offer it answers 501 and is not called', async (brand) => {
    offer(brand, false);
    const calls = panel.seen.length;
    await request(t.server).get('/api/v1/panel/profile-prompt').set(bearer(tok.super!, brand)).expect(501);
    await put(brand, tok.super!, SAVE).expect(501);
    expect(panel.seen.length).toBe(calls);
  });
});
