import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CORE_CAPABILITIES, SHARED_BACKEND_CAPABILITIES } from '@madp/panel-contract';
import { ageOn, connectName } from '../src/connect/connect-people.js';
import { Connect } from '../src/connect/connect.service.js';
import { ConnectorRegistry } from '../src/connectors/connector-registry.js';
import { FieldCrypto } from '../src/crypto/field-crypto.js';
import { startTestApp } from './helpers.js';

/**
 * Connect (SampConnect) run from MADP for T2O, MFR and MHO. A stand-in for SampConnect keeps its admin API's shapes
 * (its docs/panel-network.md) and one for the panels keeps contract 1.20.0. What is tested is MADP's part: who gets an
 * account, one per person, what leaves MADP, the switches, retries, roles and the audit trail. People are made up.
 */
const BRANDS = ['t2o', 'mfr', 'mho'] as const;
type Brand = (typeof BRANDS)[number];
const PANEL_TOKEN = 'demo-panel-admin-token-0123456789';
const KEY = 'scmadp_demo-madp-connect-key-0123456789abcdef';
/** What SampConnect's Console gives (its packages/contracts/src/partner.ts → makeConnectionCode). */
const codeFor = (url: string, k = KEY) =>
  `scc1_${Buffer.from(JSON.stringify({ u: `${url}/api`, k })).toString('base64url')}`;
const REASON = 'Asked for by the owner';
const NOTICE = {
  title: 'Meet people in Connect',
  message: 'Your name will be shown to other members. You can say no.',
};

interface Person {
  personId: string;
  displayName: string;
  audience: string;
  active: boolean;
  accounts: { panel: string; externalUserId: string }[];
  noticeAt: string | null;
  optedOutAt: string | null;
  guardianConsentAt: string | null;
  groups: string[];
  host: boolean;
  mergedFrom: string[];
}
const readBody = (req: IncomingMessage) =>
  new Promise<Buffer>((r) => {
    const c: Buffer[] = [];
    req.on('data', (d: Buffer) => c.push(d));
    req.on('end', () => r(Buffer.concat(c)));
  });
const listen = async (s: Server) => {
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', () => r()));
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
};

function fakeConnect() {
  const people = new Map<string, Person>();
  const panels = new Map<string, Record<string, unknown>>();
  const keys = new Map<string, string>();
  const posts: Record<string, unknown>[] = [];
  const settings: Record<string, unknown> = {
    enabled: false,
    sectionsOff: [],
    sectionsOffFor: {},
    teenSections: ['games', 'publish'],
    connectionRequests: true,
    messaging: true,
    attachments: true,
    maxFileBytes: 1048576,
    noticeDays: 14,
  };
  const calls: { method: string; path: string; actor: string; body: unknown }[] = [];
  const ctl = {
    fail: new Set<string>(),
    down: false,
    slow: 0,
    answeredBy: '',
    door: [] as { panel: string; externalUserId: string; state: string; at: string }[],
    old: false,
  };
  const AT = '2026-12-29T03:00:00.000Z';
  const support = ['t2o', 'mfr', 'mho'].map((panel) => ({
    chatId: `${panel}:demo-${panel}`,
    panel,
    externalUserId: `demo-${panel}`,
    personId: 'demo-person',
    displayName: 'Demo Member',
    audience: 'adult',
    state: 'open',
    waiting: true,
    unread: 1,
    last: { from: 'member', text: 'Where are my points?', at: AT },
  }));
  const stateOf = (p: Person) =>
    !p.active ? 'off' : p.audience === 'teen' ? (p.guardianConsentAt ? 'teen' : 'guardian') : 'waiting';
  const server = createServer(async (req, res) => {
    const raw = await readBody(req);
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const no = (status: number, message: string) => send(status, { error: { code: 'X', message } });
    const auth = String(req.headers.authorization ?? '').replace('Bearer ', '');
    const path = req.url!.replace('/api/v1/panel-network', '');
    const json =
      req.headers['content-type'] === 'application/json' && raw.length ? JSON.parse(raw.toString()) : raw;
    if (path === '/launch') {
      const panel = [...keys].find(([, k]) => k === auth)?.[0];
      if (!panel) return no(401, 'Unknown key');
      return send(200, {
        url: `https://connect.example.invalid/launch#code=${panel}-${json.externalUserId}`,
        code: 'x',
        expiresAt: '',
      });
    }
    if (auth !== KEY) return no(401, 'Wrong key');
    if (ctl.down) return no(500, 'Down');
    calls.push({ method: req.method!, path, actor: String(req.headers['x-madp-actor']), body: json });
    const p = path.replace('/admin/', '');
    let m: RegExpExecArray | null;
    if (p === 'settings') {
      if (req.method === 'PATCH') Object.assign(settings, json);
      return send(200, settings);
    }
    if (p === 'knocks' && !ctl.old) return send(200, { knocks: ctl.door });
    if (p === 'knocks/answers') {
      for (const a of json.answers)
        ctl.door = ctl.door.filter((k) => k.panel !== a.panel || k.externalUserId !== a.externalUserId);
      return send(200, { answered: json.answers.length });
    }
    if (p === 'people' && ctl.slow > 0) {
      ctl.slow--;
      return no(500, 'Busy');
    }
    if (p === 'counts') {
      const byState: Record<string, number> = {
        listed: 0,
        waiting: 0,
        left: 0,
        teen: 0,
        guardian: 0,
        suspended: 0,
        off: 0,
      };
      for (const x of people.values()) byState[stateOf(x)]!++;
      return send(200, { people: people.size, byState, matched: 0, accountsByPanel: {} });
    }
    if ((m = /^panels\/([a-z0-9-]+)$/.exec(p))) {
      panels.set(m[1]!, json);
      return send(200, json);
    }
    if ((m = /^panels\/([a-z0-9-]+)\/key$/.exec(p))) {
      if (!panels.has(m[1]!)) return no(404, 'Panel');
      const key = `spk_${m[1]}_${keys.size}_${'k'.repeat(30)}`;
      keys.set(m[1]!, key);
      return send(200, { key });
    }
    if (p === 'people') {
      const outcomes = (json.people as Person[]).map((x) => {
        const bad = ctl.fail.has(x.personId)
          ? 'Not today'
          : x.accounts.some((a) => !panels.has(a.panel))
            ? 'Unknown panel'
            : null;
        if (bad) return { personId: x.personId, result: 'failed', state: null, movedFrom: [], error: bad };
        const had = people.get(x.personId);
        const result = !had ? 'created' : JSON.stringify(had) === JSON.stringify(x) ? 'unchanged' : 'updated';
        if (!json.dryRun) people.set(x.personId, x);
        return { personId: x.personId, result, state: stateOf(x), movedFrom: [], error: null };
      });
      return send(200, { dryRun: Boolean(json.dryRun), outcomes });
    }
    if ((m = /^people\/([^/]+)\/(suspend|restore)$/.exec(p)))
      return people.has(m[1]!)
        ? send(200, { state: m[2] === 'suspend' ? 'suspended' : 'waiting' })
        : no(404, 'Person not found');
    if (p === 'posts' && req.method === 'POST') {
      const post = {
        ...json,
        postId: (posts.length + 1).toString(16).padStart(24, 'a'),
        media: json.mediaIds.map((id: string) => ({
          mediaId: id,
          url: `/v1/connect/media/k${id}`,
          kind: 'image',
        })),
        options: [],
        reactions: {},
        publishedAt: '',
        saves: 0,
        createdBy: 'madp:x',
        updatedAt: '',
      };
      posts.push(post);
      return send(201, post);
    }
    if (p.startsWith('posts?')) return send(200, { items: posts, next: null });
    if (p === 'media') return send(201, { mediaId: 'b'.repeat(24), url: `/v1/connect/media/${raw.length}` });
    if (p.startsWith('reports?'))
      return send(200, { counts: { open: 0, actioned: 0, dismissed: 0 }, reports: [] });
    if (p.startsWith('support?')) {
      const asked = new URL(p, 'http://x').searchParams.get('panels')!.split(',');
      const items = support.filter((c) => asked.includes(c.panel));
      return send(200, {
        items,
        total: items.length,
        page: 1,
        limit: 30,
        counts: { waiting: 1, open: 1, closed: 0 },
      });
    }
    if ((m = /^support\/([^/?]+)(\/messages|\/files\/[\w-]+)?$/.exec(p))) {
      const chat = support.find((c) => c.chatId === decodeURIComponent(m![1]!));
      if (!chat) return no(404, 'Chat not found');
      if (m[2]?.startsWith('/files')) {
        res.writeHead(200, {
          'content-type': 'image/png',
          'content-disposition': `inline; filename*=UTF-8''my%20screen.png`,
        });
        return res.end('png');
      }
      if (req.method === 'PATCH') return send(200, json);
      if (m[2]) return send(200, { messageId: 'x' });
      return send(200, {
        ...chat,
        before: null,
        seenAt: null,
        messages: [
          { messageId: '1', from: 'member', by: null, text: 'Where are my points?', file: null, at: AT },
          { messageId: '2', from: 'team', by: ctl.answeredBy, text: 'Today.', file: null, at: AT },
        ],
      });
    }
    return no(404, 'Not found');
  });
  return { server, people, panels, keys, settings, calls, ctl, posts };
}

/** The panels' side of contract 1.20.0. */
function fakePanels() {
  const saved: Record<string, Record<string, unknown>> = {};
  const answers: Record<string, Record<string, string | null>[]> = { t2o: [], mfr: [], mho: [] };
  const ctl = { contract: false };
  const server = createServer(async (req, res) => {
    const raw = await readBody(req);
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.headers.authorization !== `Bearer ${PANEL_TOKEN}`)
      return send(401, { status: 'error', code: 'admin_auth' });
    const origin = String(req.headers['x-madp-origin']);
    const brand = /healthopinions/.test(origin) ? 'mho' : /frequent/.test(origin) ? 'mfr' : 't2o';
    const url = new URL(req.url!, 'http://x');
    if (url.pathname.endsWith('/connect/settings')) {
      if (req.method === 'PUT') saved[brand] = JSON.parse(raw.toString());
      return send(200, { status: 'success', data: saved[brand] ?? {} });
    }
    if (url.pathname === '/api/v1/contract') {
      if (!ctl.contract) return send(404, { status: 'error', message: 'Not found' });
      const capabilities = [...CORE_CAPABILITIES, ...SHARED_BACKEND_CAPABILITIES, 'admin.connect'];
      return send(200, {
        status: 'success',
        data: {
          contract: 'madp-panel-api',
          version: '1.20.0',
          implementation: { name: 'demo-panel', version: 'demo' },
          brands: [{ origin: 'www.myhealthopinions.com' }],
          capabilities: [...new Set(capabilities)],
        },
      });
    }
    const since = url.searchParams.get('since');
    const items = answers[brand]!.filter((x) => !since || x.changedAt! >= since);
    return send(200, { status: 'success', data: { total: items.length, page: 1, pageSize: 500, items } });
  });
  return { server, saved, answers, ctl };
}

describe('names and ages', () => {
  it('never shows contact data as a name', () => {
    expect(connectName('Asha', 'Devi', 'initial')).toBe('Asha D.');
    expect(connectName('Asha', 'Devi', 'full')).toBe('Asha Devi');
    expect(connectName('asha@example.invalid', 'Devi', 'full')).toBe('Devi');
    expect(connectName('Asha', '9876543210', 'full')).toBe('Asha');
    expect(connectName(null, null, 'full')).toBe('Member');
  });
  it('counts full years, and stays careful with only a birth year', () => {
    const now = new Date('2026-12-28T00:00:00Z');
    expect(ageOn('2008-12-28', null, now)).toEqual([18, 18]);
    expect(ageOn('2008-12-29', null, now)).toEqual([17, 17]);
    expect(ageOn(null, 2008, now)).toEqual([17, 18]);
    expect(ageOn(null, null, now)).toBeNull();
  });
});

describe('Connect, run from MADP', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let sc: ReturnType<typeof fakeConnect>;
  let panels: ReturnType<typeof fakePanels>;
  let base: string;
  let sql: pg.Client;
  let connect: Connect;
  const tok: Record<string, string> = {};
  const call = (method: 'get' | 'post' | 'put' | 'patch', path: string, body?: object, who = 'super') => {
    const r = request(t.server)[method](`/api/v1/connect${path}`).set('authorization', `Bearer ${tok[who]}`);
    return body ? r.send(body) : r;
  };
  const panelBody = (more: object = {}) => ({
    enabled: true,
    listing: 'notice',
    origins: ['https://www.example.invalid'],
    notice: NOTICE,
    guardianMails: false,
    privacyPageUpdated: true,
    reason: REASON,
    ...more,
  });
  const run = async (kind: 'dry_run' | 'provision') => {
    const { done, id } = await connect.start(kind, '00000000-0000-4000-8000-000000000001');
    await done;
    return (await sql.query('select * from connect_run where id = $1', [id])).rows[0];
  };
  const audit = async (action: string) =>
    (await sql.query('select * from audit_event where action = $1 order by id desc limit 1', [action]))
      .rows[0];
  const account = async (id: string) =>
    (await sql.query('select * from connect_account where person_id = $1', [id])).rows[0];
  const offer = (brand: Brand, on: boolean) =>
    (t.app.get(ConnectorRegistry) as unknown as { contracts: Map<string, unknown> }).contracts.set(brand, {
      source: 'discovered',
      version: on ? '1.20.0' : '1.18.0',
      capabilities: [...SHARED_BACKEND_CAPABILITIES, ...(on ? ['admin.connect'] : [])],
    });

  let n = 0;
  /** One made-up person with accounts on these panels. */
  async function person(
    accounts: Partial<Record<Brand, string>>,
    o: {
      category?: string | null;
      minor?: boolean;
      dob?: string;
      active?: boolean;
      first?: string;
      last?: string;
      photo?: string;
    } = {},
  ) {
    const enc = (v: string) => t.app.get(FieldCrypto).encrypt(v);
    const id = (await sql.query(`insert into master_person (data_mode) values ('live') returning id`)).rows[0]
      .id as string;
    for (const [panel, member] of Object.entries(accounts)) {
      await sql.query(
        `insert into source_identity (data_mode, panel, source_member_id, master_person_id, source_category, email_enc, phone_enc, first_name_enc, last_name_enc, date_of_birth_enc, source_active, country, state, city, photo_path_enc)
         values ('live', $1, $2, $3, 'x', $4, $5, $6, $7, $8, $9, 'in', 'IN-MH', 'Pune', $10)`,
        [
          panel,
          member,
          id,
          enc(`secret${++n}@example.invalid`),
          enc('+15550001111'),
          enc(o.first ?? 'Asha'),
          enc(o.last ?? 'Devi'),
          enc(o.dob ?? '1990-01-01'),
          o.active ?? true,
          enc(o.photo ?? `/storage/1/images/${member}.webp`),
        ],
      );
      if (o.category !== null)
        await sql.query(
          `insert into category_membership (data_mode, master_person_id, category, panel, basis, is_minor) values ('live', $1, $2, $3, 'test', $4)`,
          [id, o.category ?? 'consumer', panel, o.minor ?? false],
        );
    }
    return id;
  }

  beforeAll(async () => {
    sc = fakeConnect();
    panels = fakePanels();
    base = await listen(sc.server);
    const p = await listen(panels.server);
    t = await startTestApp({
      ...Object.fromEntries(
        BRANDS.flatMap((b) => [
          [`${b.toUpperCase()}_API_BASE_URL`, p],
          [`${b.toUpperCase()}_API_TOKEN`, PANEL_TOKEN],
        ]),
      ),
      LIVE_SOURCE_APPROVED_PANELS: 't2o,mfr,mho',
    });
    sql = new pg.Client({ connectionString: t.dbUrl });
    await sql.connect();
    tok.super = (await t.adminToken('super_admin', 'c.super@example.invalid')).token;
    tok.support = (await t.adminToken('support_agent', 'c.support@example.invalid')).token;
    tok.manager = (await t.adminToken('panel_manager', 'c.manager@example.invalid')).token;
    tok.mfrOnly = (await t.adminToken('brand_admin', 'c.mfr@example.invalid', ['mfr'])).token;
    connect = t.app.get(Connect);
    for (const b of BRANDS) offer(b, true);
  }, 120_000);
  beforeEach(() => {
    sc.ctl.down = false;
    sc.ctl.fail.clear();
    sc.calls.length = 0;
  });
  afterAll(async () => {
    await sql?.end();
    await t?.stop();
    sc.server.close();
    panels.server.close();
  });

  it('starts off, unconnected, and says so', async () => {
    const o = (await call('get', '').expect(200)).body;
    expect(o).toMatchObject({
      auto: false,
      eligible: 0,
      provisioned: 0,
      rules: null,
      connection: { baseUrl: null, keySet: false },
    });
    expect(
      o.panels.map((p: { panel: string; enabled: boolean; listing: string }) => [
        p.panel,
        p.enabled,
        p.listing,
      ]),
    ).toEqual([
      ['t2o', false, 'notice'],
      ['mfr', false, 'notice'],
      ['mho', false, 'join'],
    ]);
    await call('post', '/runs', { kind: 'provision', reason: REASON }).expect(503);
    expect(await connect.tick()).toBeNull();
  });

  it('is run with MADP roles: only a Super Admin manages it, and one brand is not enough', async () => {
    await call('get', '', undefined, 'support').expect(403);
    await call('get', '', undefined, 'mfrOnly').expect(403);
    expect((await call('get', '', undefined, 'manager').expect(200)).body.can).toEqual({
      manage: false,
      publish: true,
      moderate: false,
    });
    await call('patch', '/rules', { enabled: true, reason: REASON }, 'manager').expect(403);
    await call('get', '/reports', undefined, 'manager').expect(403);
  });

  it('saves the connection only when SampConnect takes the key, and never shows the key', async () => {
    const body = { baseUrl: base, nameStyle: 'full', reason: REASON };
    await call('put', '/connection', body).expect(400);
    await call('put', '/connection', { ...body, key: 'x'.repeat(40) }).expect(502);
    await call('put', '/connection', { ...body, key: KEY, baseUrl: 'http://example.invalid' }).expect(400);
    const paste = { nameStyle: 'full', reason: REASON };
    await call('put', '/connection', paste).expect(400);
    for (const code of ['scc1_abc', KEY, codeFor(base, 'scp_sampforce_0123456789abcdef0123456789abcdef')])
      await call('put', '/connection', { ...paste, code }).expect(400);
    await call('put', '/connection', { ...body, code: codeFor(base) }).expect(400);
    await call('put', '/connection', { ...paste, code: codeFor(base, `scmadp_${'x'.repeat(40)}`) }).expect(
      502,
    );
    expect((await sql.query('select key_enc from connect_setting')).rows[0]?.key_enc ?? null).toBeNull();
    // The code alone sets up all three panels on both sides, and leaves every one of them off.
    const done = await call('put', '/connection', { ...paste, code: codeFor(base) }).expect(200);
    expect(done.body).toEqual({ panels: { t2o: null, mfr: null, mho: null }, problem: null });
    for (const b of BRANDS) {
      expect(sc.panels.get(b)).toMatchObject({ enabled: false, listing: b === 'mho' ? 'join' : 'notice' });
      expect(panels.saved[b]).toMatchObject({ live: false, url: base, key: sc.keys.get(b) });
    }
    // Saving again makes no second keys.
    const keys = new Map(sc.keys);
    await call('put', '/connection', paste).expect(200);
    expect(sc.keys).toEqual(keys);
    const o = await call('get', '').expect(200);
    expect(o.body.connection).toMatchObject({ baseUrl: base, keySet: true, reachable: true });
    expect(o.text).not.toContain(KEY);
    const { rows } = await sql.query('select key_enc from connect_setting');
    expect(rows[0].key_enc).not.toContain(KEY);
    expect(JSON.stringify(await audit('connect.connection'))).not.toContain(KEY);
  });

  it('switches a panel on only after its privacy page, keeps MHO on Join, and tells the panel', async () => {
    await call('put', '/panels/t2o', panelBody({ privacyPageUpdated: false })).expect(409);
    await call('put', '/panels/mho', panelBody()).expect(400);
    for (const b of BRANDS)
      expect(
        (
          await call('put', `/panels/${b}`, panelBody({ listing: b === 'mho' ? 'join' : 'notice' })).expect(
            200,
          )
        ).body,
      ).toEqual({ problem: null });
    expect(sc.panels.get('mho')).toMatchObject({ enabled: true, listing: 'join' });
    // Connect itself is still off, so the dashboards show nothing yet
    expect(panels.saved.t2o).toMatchObject({
      live: false,
      url: base,
      key: sc.keys.get('t2o'),
      listing: 'notice',
      noticeDays: 14,
    });
    await call('patch', '/rules', { enabled: true, reason: REASON }).expect(200);
    for (const b of BRANDS) expect(panels.saved[b]).toMatchObject({ live: true, key: sc.keys.get(b) });
    expect(panels.saved.mfr!.categories).toContain('b2c');
    expect(await audit('connect.rules')).toMatchObject({
      before: { enabled: false },
      after: { enabled: true },
      reason: REASON,
    });
  });

  it('refuses files over 1 MB and more than games and posts for teens', async () => {
    await call('patch', '/rules', { maxFileBytes: 1048577, reason: REASON }).expect(400);
    await call('patch', '/rules', { teenSections: ['messages'], reason: REASON }).expect(400);
    await call('post', '/media', { data: Buffer.alloc(1048577).toString('base64') }).expect(413);
    expect(
      (await call('post', '/media', { data: Buffer.alloc(1048576).toString('base64') }).expect(201)).body.url,
    ).toBe(`${base}/api/v1/connect/media/1048576`);
  });

  let multi: string;
  let teen: string;
  let patient: string;
  it('counts first and writes nothing, then makes one account per person', async () => {
    multi = await person({ t2o: 'u1', mfr: 'u2', mho: 'u3' });
    patient = await person({ mho: 'u4' }, { category: 'patient' });
    teen = await person({ mfr: 'u5' }, { category: 'teen', minor: true, dob: '2011-05-05' });
    const closed = await person({ t2o: 'u6' }, { active: false });
    const untyped = await person({ t2o: 'u7' }, { category: null });
    const child = await person({ t2o: 'u8' }, { dob: '2020-01-01' });

    expect(await run('dry_run')).toMatchObject({
      status: 'succeeded',
      counts: { total: 5, created: 3, failed: 0, held: 2 },
    });
    expect(sc.people.size).toBe(0);
    expect((await sql.query('select count(*)::int n from connect_account')).rows[0].n).toBe(0);

    expect(await run('provision')).toMatchObject({
      status: 'succeeded',
      counts: { created: 3, failed: 0, held: 2 },
    });
    expect([...sc.people.keys()].sort()).toEqual([multi, patient, teen].sort());
    expect(sc.people.get(multi)!.accounts).toEqual([
      { panel: 'mfr', externalUserId: 'u2' },
      { panel: 'mho', externalUserId: 'u3' },
      { panel: 't2o', externalUserId: 'u1' },
    ]);
    expect(await account(closed)).toBeUndefined();
    expect((await account(untyped)).problem).toMatch(/adult from a teen/);
    expect((await account(child)).problem).toMatch(/13/);
    // again: nobody twice
    expect(await run('provision')).toMatchObject({ counts: { created: 0, updated: 0, unchanged: 3 } });
    const o = (await call('get', '').expect(200)).body;
    expect(o).toMatchObject({ provisioned: 3, matched: 1, held: 2, failed: 0, dataMode: 'live' });
    expect(o.panels.map((p: { people: number }) => p.people)).toEqual([1, 2, 2]);
  });

  it('sends the name, photo, city and country of the panel profile, and no more', () => {
    const sent =
      JSON.stringify(sc.people.get(patient)) +
      JSON.stringify([...sc.people.values()].map(({ personId: _, ...p }) => p));
    expect(sent).not.toMatch(/@|\+1555|patient|teen_|1990|2011|IN-MH/);
    expect(sc.people.get(patient)).toMatchObject({
      displayName: 'Asha Devi',
      place: { country: 'IN', city: 'Pune' },
      photo: { path: expect.stringMatching(/^\/storage\/1\/images\/\w+\.webp$/) },
    });
    expect(sc.people.get(teen)).toMatchObject({
      displayName: 'Asha',
      audience: 'teen',
      guardianConsentAt: null,
      place: null,
      photo: null,
    });
    expect(sc.people.get(patient)!.groups[0]).toMatch(/^g\d+$/);
  });

  it('picks new members and their answers up by itself, and carries only what changed', async () => {
    await call('put', '/auto', { on: true, reason: REASON }).expect(200);
    const fresh = await person({ mfr: 'u20' });
    const at = '2026-12-28T10:00:00.000Z';
    const none = {
      noticeAt: null,
      optedOutAt: null,
      guardianConsentAt: null,
      guardianDeclinedAt: null,
      changedAt: at,
    };
    panels.answers.mfr = [
      { id: 'u5', ...none, guardianConsentAt: at },
      { id: 'u2', ...none, noticeAt: at },
    ];
    panels.answers.t2o = [{ id: 'u1', ...none, optedOutAt: at }];
    expect(await connect.tick()).toMatchObject({ created: 1, updated: 2, unchanged: 1 });
    expect(sc.people.has(fresh)).toBe(true);
    expect(sc.people.get(multi)).toMatchObject({ noticeAt: at, optedOutAt: at });
    expect((await account(teen)).state).toBe('teen');
    // a parent's later no wins
    panels.answers.mfr.push({
      id: 'u5',
      ...none,
      guardianConsentAt: at,
      guardianDeclinedAt: '2026-12-28T11:00:00.000Z',
      changedAt: '2026-12-28T11:00:00.000Z',
    });
    await connect.tick();
    expect((await account(teen)).state).toBe('guardian');
    sc.calls.length = 0;
    expect(await connect.tick()).toMatchObject({ created: 0, updated: 0 });
    expect(sc.calls.filter((c) => c.path.endsWith('/people'))).toEqual([]);
  });

  it('makes the account at once for a member who stands at the door, and says why it makes none', async () => {
    const early = await person({ t2o: 'd50' });
    await person({ t2o: 'd51' }, { dob: '2020-01-01' });
    await person({ t2o: 'd52' }, { active: false });
    const knock = (externalUserId: string) => ({
      panel: 't2o',
      externalUserId,
      state: 'missing',
      at: new Date().toISOString(),
    });
    sc.ctl.door = ['d50', 'd51', 'd52', 'd53'].map(knock);
    expect((await call('get', '').expect(200)).body.atDoor).toBe(4);
    sc.calls.length = 0;
    expect(await connect.answerDoor()).toMatchObject({ made: 1, refused: 2, unknown: 1 });
    expect(sc.people.has(early)).toBe(true);
    // nobody else is sent for it
    expect(
      sc.calls
        .filter((c) => c.path.endsWith('/people'))
        .flatMap((c) => (c.body as { people: Person[] }).people.map((p) => p.personId)),
    ).toEqual([early]);
    expect(sc.calls.find((c) => c.path.endsWith('/knocks/answers'))?.body).toEqual({
      answers: [
        { panel: 't2o', externalUserId: 'd51', reason: 'held' },
        { panel: 't2o', externalUserId: 'd52', reason: 'left_out' },
      ],
    });
    // the next full round has nothing left to do for them
    sc.ctl.door = [];
    expect(await connect.tick()).toMatchObject({ created: 0 });
  });

  it('leaves the door alone while automatic accounts are off, or SampConnect is an older build', async () => {
    sc.ctl.door = [{ panel: 't2o', externalUserId: 'u1', state: 'missing', at: '' }];
    await call('put', '/auto', { on: false, reason: REASON }).expect(200);
    expect(await connect.answerDoor()).toBeNull();
    await call('put', '/auto', { on: true, reason: REASON }).expect(200);
    sc.ctl.old = true;
    expect(await connect.answerDoor()).toBeNull();
    sc.ctl.old = false;
    // not asked again right away
    expect(await connect.answerDoor()).toBeNull();
    expect(await connect.answerDoor(Date.now() + 11 * 60_000)).toMatchObject({ refused: 0 });
    sc.ctl.door = [];
  });

  it('goes on with the other people when one batch gets no answer', async () => {
    const many = [];
    for (let i = 0; i < 120; i++) many.push(await person({ mfr: `many${i}` }));
    sc.ctl.slow = 1;
    await expect(connect.tick()).rejects.toThrow();
    const there = many.filter((id) => sc.people.has(id)).length;
    expect(there).toBeGreaterThan(0);
    expect(there).toBeLessThan(120);
    await connect.tick();
    expect(many.every((id) => sc.people.has(id))).toBe(true);
    for (const id of many) sc.people.delete(id);
    await sql.query(`delete from connect_account where person_id = any($1)`, [many]);
    await sql.query(`delete from source_identity where master_person_id = any($1)`, [many]);
  });

  it('keeps a failure with its reason, tries again later, and at once when an admin asks', async () => {
    const bad = await person({ t2o: 'u30' });
    sc.ctl.fail.add(bad);
    expect(await connect.tick()).toMatchObject({ failed: 1 });
    expect(await account(bad)).toMatchObject({ sync: 'failed', problem: 'Not today', attempts: 1 });
    sc.ctl.fail.clear();
    expect(await connect.tick()).toMatchObject({ created: 0 }); // not its turn yet
    expect((await call('get', '/people?show=failed').expect(200)).body).toMatchObject({
      total: 1,
      items: [{ personId: bad }],
    });
    expect((await call('post', '/retry', { reason: REASON }).expect(202)).body.failed).toBe(1);
    await expect.poll(async () => (await account(bad)).sync).toBe('done');
    await expect
      .poll(async () => (await sql.query(`select 1 from connect_run where status = 'running'`)).rowCount)
      .toBe(0);
  });

  it('says when SampConnect is down and catches up afterwards', async () => {
    const late = await person({ t2o: 'u40' });
    sc.ctl.down = true;
    expect(await run('provision')).toMatchObject({ status: 'failed' });
    expect((await call('get', '').expect(200)).body.connection).toMatchObject({
      reachable: false,
      problem: 'Down',
    });
    sc.ctl.down = false;
    await connect.tick();
    expect(sc.people.has(late)).toBe(true);
  });

  it('carries a merged person over and closes who left', async () => {
    const a = await person({ t2o: 'u50' });
    const b = await person({ mfr: 'u51' });
    await connect.tick();
    const { rows } = await sql.query(
      `update source_identity set master_person_id = $1 where master_person_id = $2 returning id`,
      [a, b],
    );
    await sql.query(`update category_membership set master_person_id = $1 where master_person_id = $2`, [
      a,
      b,
    ]);
    await sql.query(`update master_person set status = 'merged' where id = $1`, [b]);
    await sql.query(
      `insert into identity_link_event (data_mode, action, source_identity_id, from_person_id, to_person_id) values ('live', 'merge', $1, $2, $3)`,
      [rows[0].id, b, a],
    );
    await connect.tick();
    expect(sc.people.get(a)).toMatchObject({ mergedFrom: [b], active: true });
    expect(sc.people.get(a)!.accounts).toHaveLength(2);
    expect(await account(b)).toMatchObject({ active: false, state: 'off' });

    await sql.query(`update source_identity set source_active = false where master_person_id = $1`, [a]);
    await connect.tick();
    expect(sc.people.get(a)!.active).toBe(false);
  });

  it('takes a segment out, hides sections for it, and closes a whole panel', async () => {
    const list = (await call('get', '').expect(200)).body.segments as { key: string }[];
    expect(list.map((s) => s.key)).toEqual(expect.arrayContaining(['consumer', 'patient', 'teen']));
    await call('put', '/segments/patient', { enabled: false, sectionsOff: [], reason: REASON }).expect(200);
    await call('put', '/segments/consumer', { enabled: true, sectionsOff: ['live'], reason: REASON }).expect(
      200,
    );
    expect(Object.values(sc.settings.sectionsOffFor as object)).toEqual([['live']]);
    await connect.tick();
    expect(sc.people.get(patient)!.active).toBe(false);
    await call('put', '/panels/mfr', panelBody({ enabled: false })).expect(200);
    expect(panels.saved.mfr).toMatchObject({ live: false });
    await connect.tick();
    expect(sc.people.get(teen)!.active).toBe(false);
    expect(sc.people.get(multi)!.accounts.map((a) => a.panel)).toEqual(['mho', 't2o']);
    await call('put', '/panels/mfr', panelBody()).expect(200);
    await connect.tick();
    expect(sc.people.get(teen)!.active).toBe(true);
  });

  it('waits for a panel whose build does not know Connect yet', async () => {
    offer('mho', false);
    const r = await call('put', '/panels/mho', panelBody({ listing: 'join' })).expect(200);
    expect(r.body.problem).toMatch(/1\.20\.0/);
    offer('mho', true);
    await connect.tick();
    expect((await call('get', '').expect(200)).body.panels[2]).toMatchObject({
      supported: true,
      problem: null,
    });
  });

  it('finds out by itself that a panel was updated', async () => {
    offer('mho', false);
    panels.ctl.contract = true;
    try {
      const r = await call('put', '/panels/mho', panelBody({ listing: 'join' })).expect(200);
      expect(r.body.problem).toBeNull();
      expect(t.app.get(ConnectorRegistry).contract('mho')).toMatchObject({
        source: 'discovered',
        version: '1.20.0',
      });
    } finally {
      panels.ctl.contract = false;
      for (const b of BRANDS) offer(b, true);
    }
  });

  it('never mixes DEMO and live people', async () => {
    const mode = (v: string) =>
      sql.query(`update connect_account set data_mode = $1 where person_id = $2`, [v, multi]);
    await mode('demo');
    await call('post', '/runs', { kind: 'dry_run', reason: REASON }).expect(409);
    await mode('live');
  });

  it('publishes with segments as neutral codes, and only publishers may', async () => {
    const post = {
      place: 'publish',
      communityId: null,
      title: 'Welcome',
      body: 'Hello',
      mediaIds: ['b'.repeat(24)],
      options: [],
      audience: { adults: true, teens: false, segments: ['patient'] },
      status: 'published',
      publishAt: null,
      pinned: false,
    };
    await call('post', '/posts', post, 'support').expect(403);
    const r = (await call('post', '/posts', post, 'manager').expect(201)).body;
    expect(r.audience).toEqual({ adults: true, teens: false, segments: ['patient'] });
    expect(r.media[0].url).toBe(`${base}/api/v1/connect/media/k${'b'.repeat(24)}`);
    expect(JSON.stringify(sc.posts[0])).not.toContain('patient');
    await call('post', '/posts', { ...post, audience: { ...post.audience, segments: ['nobody'] } }).expect(
      400,
    );
    expect(await audit('connect.post.create')).toMatchObject({ target_id: r.postId });
  });

  it('suspends and restores with a reason, on the record', async () => {
    await call('post', `/people/${multi}/suspend`, { reason: REASON }, 'manager').expect(403);
    await call('post', `/people/${multi}/suspend`, {}).expect(400);
    expect((await call('post', `/people/${multi}/suspend`, { reason: REASON }).expect(200)).body.state).toBe(
      'suspended',
    );
    expect((await account(multi)).state).toBe('suspended');
    expect(await audit('connect.person.suspend')).toMatchObject({ target_id: multi, reason: REASON });
    await call('post', `/people/${multi}/restore`, { reason: REASON }).expect(200);
  });

  it('opens Connect for the team as themselves, and closes it when they leave MADP', async () => {
    const r = (await call('post', '/open', {}, 'support').expect(200)).body;
    const [{ id }] = (await sql.query(`select id from admin_user where email = 'c.support@example.invalid'`))
      .rows;
    expect(r.url).toBe(`https://connect.example.invalid/launch#code=madp-${id}`);
    expect(sc.people.get(`staff-${id}`)).toMatchObject({ host: false, audience: 'adult', active: true });
    expect(JSON.stringify(sc.people.get(`staff-${id}`))).not.toContain('@');
    await call('post', '/open', {}).expect(200);
    expect([...sc.people.values()].filter((p) => p.host)).toHaveLength(1);
    await sql.query('update admin_user set is_active = false where id = $1', [id]);
    await connect.tick();
    expect(sc.people.get(`staff-${id}`)!.active).toBe(false);
  });

  describe('the support chat', () => {
    // an earlier test closes the first support agent's account
    beforeAll(async () => {
      tok.support = (await t.adminToken('support_agent', 'c.support2@example.invalid')).token;
    });
    const ask = (method: 'get' | 'post' | 'patch', path: string, who: string, brand: string, body?: object) =>
      call(method, `/support${path}`, body, who).set('x-madp-brand', brand);
    const MINE = `/${encodeURIComponent('mfr:demo-mfr')}`;

    it('shows the questions of all panels together, or of the panels the admin has', async () => {
      const all = await ask('get', '', 'support', 'all');
      expect(all.status, JSON.stringify(all.body)).toBe(200);
      expect(all.body.items.map((x: { panel: string }) => x.panel)).toEqual(['t2o', 'mfr', 'mho']);
      expect(all.body.items[0].memberId).toBe('demo-t2o');
      const one = await ask('get', '?state=open', 'support', 'mho');
      expect(one.body.items.map((x: { panel: string }) => x.panel)).toEqual(['mho']);
      expect((await ask('get', '', 'mfrOnly', 'all')).status).toBe(403);
      expect((await ask('get', '', 'mfrOnly', 'mfr')).body.items).toHaveLength(1);
      expect((await ask('get', `/${encodeURIComponent('t2o:demo-t2o')}`, 'mfrOnly', 'mfr')).status).toBe(403);
    });

    it('is answered under the team name, with the admin only in MADP, and audited without the words', async () => {
      const text = 'They arrive today.';
      const body = { clientId: 'demo-client-1', text, close: false };
      expect((await ask('post', `${MINE}/reply`, 'support', 'all', body)).status).toBe(200);
      const sent = sc.calls.at(-1)!;
      expect(sent.body).toEqual(body);
      expect(sent.actor).toMatch(/^[0-9a-f-]{36}$/);
      sc.ctl.answeredBy = sent.actor;
      const chat = await ask('get', MINE, 'support', 'all');
      expect(chat.body.messages[1].by).toBeTruthy();
      expect(chat.body.messages[1].by).not.toBe(sent.actor);
      const row = await audit('connect.support.reply');
      expect(row.panel).toBe('mfr');
      expect(JSON.stringify(row)).not.toContain(text);
      const open = { ...body, text: 'Hello {name}' };
      expect((await ask('post', `${MINE}/reply`, 'support', 'all', open)).status).toBe(422);
    });

    it('is closed and its files opened by who may, and both are audited', async () => {
      expect((await ask('patch', MINE, 'support', 'mfr', { state: 'closed' })).status).toBe(200);
      expect((await audit('connect.support.state')).target_id).toBe('mfr:demo-mfr');
      const f = await ask('get', `${MINE}/files/0123456789`, 'support', 'mfr');
      expect(f.status).toBe(200);
      expect(f.headers['content-type']).toBe('image/png');
      expect(f.headers['content-disposition']).toContain('my%20screen.png');
      expect((await audit('connect.support.file')).target_id).toBe('mfr:demo-mfr');
    });
  });
});
