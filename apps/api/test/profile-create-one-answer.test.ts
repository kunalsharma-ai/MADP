import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SHARED_BACKEND_CAPABILITIES } from '@madp/panel-contract';
import { ConnectorRegistry } from '../src/connectors/connector-registry.js';
import { startTestApp } from './helpers.js';

/**
 * A new profile and one answer at a time from MADP (contract 1.10.0: admin.profiles.create and
 * admin.question_bank.option), for T2O, MFR and MHO. A stand-in for the panel's /api/v1/admin keeps the panels' rules
 * (app/admin/qb.js createProfile, addOption, updateOption, retireOption): a new profile starts switched off with no
 * pages, a taken slug answers 409, the value of an answer never changes and a retired answer is hidden, not removed.
 * A panel build without 1.10.0 answers 501 before anything is sent.
 */
const TOKEN = 'demo-panel-admin-token-0123456789';
const bearer = (t: string, brand: string) => ({ authorization: `Bearer ${t}`, 'x-madp-brand': brand });
const NEW_ID = 'dddddddddddddddddddddddd';
const OPT = 'eeeeeeeeeeeeeeeeeeeeeeee';

function fakePanel() {
  const seen: { method: string; path: string; body: Record<string, unknown> }[] = [];
  const profiles: Record<string, unknown>[] = [
    {
      id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
      slug: 'basic',
      name: 'basic',
      category: 'b2c',
      isActive: true,
      questions: 2,
    },
  ];
  const options = Array.from({ length: 2500 }, (_, i) => ({
    id: `${String(i).padStart(24, 'f')}`,
    value: `c${i}`,
    label: `City ${i}`,
  }));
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
    const ok = (data: unknown) => send(200, { status: 'success', data });
    const err = (status: number, code: string, message: string) =>
      send(status, { status: 'error', code, message });
    if (req.headers.authorization !== `Bearer ${TOKEN}`) return err(401, 'admin_auth', 'No token');
    const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const url = new URL(req.url!, 'http://x');
    const p = url.pathname;
    seen.push({ method: req.method!, path: p, body });
    if (req.method === 'GET' && p === '/api/v1/admin/profiles')
      return ok(
        profiles.filter(
          (x) => !url.searchParams.get('category') || x.category === url.searchParams.get('category'),
        ),
      );
    if (req.method === 'POST' && p === '/api/v1/admin/profiles') {
      if (profiles.some((x) => x.slug === body.slug && x.category === body.category))
        return err(
          409,
          'duplicate',
          `A ${String(body.category)} profile with the slug ${String(body.slug)} already exists`,
        );
      const after = {
        slug: body.slug,
        name: String(body.name).toLowerCase(),
        category: body.category,
        pages: [],
        isActive: false,
      };
      profiles.push({ id: NEW_ID, ...after, questions: 0 });
      return ok({ id: NEW_ID, before: null, after });
    }
    if (req.method === 'GET' && p === '/api/v1/admin/qb/export')
      return ok({ Profile: [], Question: [], Option: [] });
    if (req.method === 'GET' && p === '/api/v1/admin/questions/city')
      return ok({
        name: 'city',
        label: 'Your city',
        type: 'select',
        category: ['b2c'],
        options,
        profiles: [],
      });
    if (req.method === 'POST' && p === '/api/v1/admin/questions/city/options') {
      if (options.some((o) => o.value === body.value))
        return err(409, 'duplicate', `The answer ${String(body.value)} is already there`);
      return ok({
        id: OPT,
        restored: false,
        before: null,
        after: { value: body.value, label: body.label, isActive: true },
      });
    }
    if (req.method === 'PUT' && p === `/api/v1/admin/questions/city/options/${OPT}`)
      return ok({ id: OPT, value: 'noida', before: { label: 'Noida' }, after: { label: body.label } });
    if (req.method === 'POST' && p === `/api/v1/admin/questions/city/options/${OPT}/retire`)
      return ok({ id: OPT, value: 'noida', before: { isActive: true }, after: { isActive: false } });
    return err(404, 'not_found', 'Not found');
  });
  return { server, seen };
}

describe('new profile and one answer at a time from MADP (contract 1.10.0)', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let panel: ReturnType<typeof fakePanel>;
  let sql: pg.Client;
  const tok: Record<string, string> = {};
  const offer = (brand: 't2o' | 'mfr' | 'mho', on: boolean) => {
    const contracts = (t.app.get(ConnectorRegistry) as unknown as { contracts: Map<string, unknown> })
      .contracts;
    contracts.set(brand, {
      source: 'discovered',
      version: on ? '1.10.0' : '1.9.0',
      capabilities: [
        ...SHARED_BACKEND_CAPABILITIES,
        ...(on ? ['admin.profiles.create', 'admin.question_bank.option'] : []),
      ],
    });
  };
  const audit = async (action: string, brand: string) =>
    (
      await sql.query(
        'select target_id, reason, before, after, metadata from audit_event where action = $1 and panel = $2 order by id desc limit 1',
        [action, brand],
      )
    ).rows[0];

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
    tok.super = (await t.adminToken('super_admin', 'pc.super@example.invalid')).token;
    tok.support = (await t.adminToken('support_agent', 'pc.support@example.invalid')).token;
  }, 120_000);
  afterAll(async () => {
    await sql?.end();
    await t?.stop();
    panel?.server.close();
  });

  it('says what the panel build offers', async () => {
    offer('mfr', false);
    const off = await request(t.server)
      .get('/api/v1/panel/qb/features')
      .set(bearer(tok.super!, 'mfr'))
      .expect(200);
    expect(off.body).toMatchObject({
      profileCreate: false,
      oneAnswer: false,
      canCreateProfile: true,
      canEditAnswers: true,
    });
    offer('mfr', true);
    const on = await request(t.server)
      .get('/api/v1/panel/qb/features')
      .set(bearer(tok.super!, 'mfr'))
      .expect(200);
    expect(on.body).toMatchObject({ profileCreate: true, oneAnswer: true });
  });

  it('an old panel build answers 501 and nothing reaches the panel', async () => {
    offer('t2o', false);
    const before = panel.seen.length;
    const r = await request(t.server)
      .post('/api/v1/panel/profiles')
      .set(bearer(tok.super!, 't2o'))
      .send({ category: 'b2c', slug: 'travel', name: 'Travel', reason: 'A new profile for travel' })
      .expect(501);
    expect(r.body.code).toBe('capability_not_supported');
    await request(t.server)
      .post('/api/v1/panel/questions/city/options')
      .set(bearer(tok.super!, 't2o'))
      .send({ value: 'noida', label: 'Noida', reason: 'A new city' })
      .expect(501);
    expect(panel.seen.length).toBe(before);
  });

  it('adds a profile with a reason on every brand, audited; a taken slug is refused', async () => {
    for (const brand of ['t2o', 'mfr', 'mho'] as const) {
      offer(brand, true);
      await request(t.server)
        .post('/api/v1/panel/profiles')
        .set(bearer(tok.super!, brand))
        .send({ category: 'b2c', slug: 'travel', name: 'Travel' })
        .expect(400); // no reason
      await request(t.server)
        .post('/api/v1/panel/profiles')
        .set(bearer(tok.support!, brand))
        .send({ category: 'b2c', slug: 'travel', name: 'Travel', reason: 'A new profile for travel' })
        .expect(403);
    }
    const r = await request(t.server)
      .post('/api/v1/panel/profiles')
      .set(bearer(tok.super!, 'mfr'))
      .send({
        category: 'B2C',
        slug: 'Travel',
        name: 'Travel',
        points: 30,
        reason: 'A new profile for travel',
      })
      .expect(201);
    expect(r.body).toMatchObject({ id: NEW_ID, after: { slug: 'travel', isActive: false, pages: [] } });
    const sent = panel.seen.filter((s) => s.method === 'POST' && s.path === '/api/v1/admin/profiles').at(-1)!;
    expect(sent.body).toMatchObject({ category: 'b2c', slug: 'travel', name: 'Travel', points: 30 });
    const a = await audit('qb.profile.create', 'mfr');
    expect(a).toMatchObject({
      target_id: NEW_ID,
      reason: 'A new profile for travel',
      metadata: { slug: 'travel', category: 'b2c' },
    });
    await request(t.server)
      .post('/api/v1/panel/profiles')
      .set(bearer(tok.super!, 'mfr'))
      .send({ category: 'b2c', slug: 'travel', name: 'Travel', reason: 'A new profile for travel' })
      .expect(409);
  });

  it('the questionnaire builder opens the new empty profile without reading its pages', async () => {
    offer('mfr', true);
    const r = await request(t.server)
      .get('/api/v1/questionnaires/source?category=b2c&slug=travel')
      .set(bearer(tok.super!, 'mfr'))
      .expect(200);
    expect(r.body).toMatchObject({ profileId: NEW_ID, slug: 'travel', isActive: false, pages: [] });
    const d = await request(t.server)
      .post('/api/v1/questionnaires/drafts')
      .set(bearer(tok.super!, 'mfr'))
      .send({ category: 'b2c', slug: 'travel', note: 'Fill the new profile' })
      .expect(201);
    expect(d.body.status).toBe('draft');
    // an unknown profile is still not found
    await request(t.server)
      .get('/api/v1/questionnaires/source?category=b2c&slug=nosuch')
      .set(bearer(tok.super!, 'mfr'))
      .expect(404);
  });

  it('adds, changes and retires one answer of a long list, audited, with ids on the page', async () => {
    offer('mho', true);
    const page = await request(t.server)
      .get('/api/v1/panel/questions/city/options?page=2')
      .set(bearer(tok.super!, 'mho'))
      .expect(200);
    expect(page.body).toMatchObject({ total: 2500, oneAnswer: true, canEdit: true });
    expect(page.body.items[0].id).toMatch(/^[a-f0-9]{24}$/);
    const q = await request(t.server)
      .get('/api/v1/panel/questions/city')
      .set(bearer(tok.super!, 'mho'))
      .expect(200);
    expect(q.body).toMatchObject({ optionsTotal: 2500, oneAnswer: true });

    await request(t.server)
      .post('/api/v1/panel/questions/city/options')
      .set(bearer(tok.super!, 'mho'))
      .send({ value: 'noida', label: 'Noida' })
      .expect(400); // no reason
    const add = await request(t.server)
      .post('/api/v1/panel/questions/city/options')
      .set(bearer(tok.super!, 'mho'))
      .send({ value: 'noida', label: 'Noida', parentValue: ['dl'], reason: 'Members asked for Noida' })
      .expect(201);
    expect(add.body.id).toBe(OPT);
    const sent = panel.seen.filter((s) => s.path === '/api/v1/admin/questions/city/options').at(-1)!;
    expect(sent.body).toMatchObject({ value: 'noida', label: 'Noida', parentValue: ['dl'] });
    expect(await audit('qb.option.add', 'mho')).toMatchObject({
      target_id: 'city',
      reason: 'Members asked for Noida',
      metadata: { optionId: OPT, value: 'noida' },
    });
    await request(t.server)
      .post('/api/v1/panel/questions/city/options')
      .set(bearer(tok.super!, 'mho'))
      .send({ value: 'c1', label: 'City 1', reason: 'Members asked for it' })
      .expect(409);

    // the value never changes, and an empty change is refused
    await request(t.server)
      .put(`/api/v1/panel/questions/city/options/${OPT}`)
      .set(bearer(tok.super!, 'mho'))
      .send({ value: 'noida2', reason: 'Rename the value' })
      .expect(400);
    await request(t.server)
      .put(`/api/v1/panel/questions/city/options/${OPT}`)
      .set(bearer(tok.super!, 'mho'))
      .send({ reason: 'Nothing at all' })
      .expect(400);
    await request(t.server)
      .put('/api/v1/panel/questions/city/options/not-an-id')
      .set(bearer(tok.super!, 'mho'))
      .send({ label: 'X', reason: 'Bad answer id' })
      .expect(400);
    const ch = await request(t.server)
      .put(`/api/v1/panel/questions/city/options/${OPT}`)
      .set(bearer(tok.super!, 'mho'))
      .send({ label: 'Noida (NCR)', reason: 'Clearer wording' })
      .expect(200);
    expect(ch.body.after).toEqual({ label: 'Noida (NCR)' });
    expect(await audit('qb.option.update', 'mho')).toMatchObject({
      before: { label: 'Noida' },
      after: { label: 'Noida (NCR)' },
    });

    await request(t.server)
      .post(`/api/v1/panel/questions/city/options/${OPT}/retire`)
      .set(bearer(tok.support!, 'mho'))
      .send({ reason: 'Typo in the list' })
      .expect(403);
    await request(t.server)
      .post(`/api/v1/panel/questions/city/options/${OPT}/retire`)
      .set(bearer(tok.super!, 'mho'))
      .send({ reason: 'Typo in the list' })
      .expect(201);
    expect(await audit('qb.option.retire', 'mho')).toMatchObject({
      reason: 'Typo in the list',
      metadata: { optionId: OPT, value: 'noida' },
    });
  });
});
