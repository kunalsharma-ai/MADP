import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_BENEFIT_SETTINGS, type AccessMatrix } from '@madp/contracts';
import { ConnectClient } from '../src/connect/connect-client.js';
import { Connect } from '../src/connect/connect.service.js';
import { Database } from '../src/db/database.js';
import { startTestApp } from './helpers.js';

/**
 * Rewards & Benefits. A stand-in for SampConnect keeps the shape of its API; what is tested is MADP's part: who may take
 * which step, that nothing wrong is sent on, the audit trail (without codes) and the links back to MADP's members.
 */
const KEY = 'scmadp_demo-madp-benefits-key-0123456789abcdef';
const ID = 'a'.repeat(24);
type Call = { method: string; path: string; actor: string; key: string; body: unknown; bytes: number };

const each = (n: number) => ({ beginner: n, easy: n, medium: n, hard: n, expert: n, impossible: n });
const RULES = {
  game: {
    base: { beginner: 3, easy: 5, medium: 12, hard: 25, expert: 45, impossible: 80 },
    minPct: 50,
    maxPct: each(120),
    timeSharePct: 40,
    minAccuracyPct: 40,
    partialPct: 20,
    winBonusPct: 25,
  },
  gamesOff: [],
  fullWins: 3,
  halfWins: 3,
  groupMatches: 3,
  gamesDay: 250,
  gamesWeek: 1200,
  activitiesDay: 300,
  allWeek: 2000,
  allMonth: 6000,
  streakDay: 5,
  otherStreakDay: 0,
  milestones: [{ days: 3, points: 5 }],
  weeklyBonus: 50,
  monthlyBonus: 200,
};
const ladder = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'].map((x, i) => ({
  title: `Demo ${x}`,
  from: i * 100,
  art: i + 1,
}));
const RANKS = {
  ranks: { games: ladder, brain: ladder, placement: 3 },
  streak: [{ days: 3, title: 'Demo flame', points: 15 }],
  achievements: { 'first-win': { on: true, title: 'Demo win', target: 1, coins: 10 } },
};
function fake() {
  const calls: Call[] = [];
  const ctl = { old: false };
  const rules = { current: RULES };
  const ranks = { current: RANKS };
  const desk = {
    settings: { ...DEFAULT_BENEFIT_SETTINGS },
    earning: { activitiesDay: 300, gamesDay: 600, streakDay: 10, weeklyBonus: 50, monthlyBonus: 100 },
    categories: [],
    brands: [],
    rewards: [
      {
        rewardId: ID,
        title: 'Demo voucher',
        points: 100,
        stock: null,
        on: true,
        to: null,
        countries: [],
        audience: {
          groups: ['g1', 'g999'],
          others: false,
          people: [{ panel: 't2o', externalUserId: 'demo-1' }],
        },
      },
    ],
    games: [],
    waiting: 1,
    startedAt: null,
  };
  const server: Server = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on('data', (d: Buffer) => parts.push(d));
    req.on('end', () => {
      const send = (status: number, body: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      const raw = Buffer.concat(parts);
      if (req.url === `/api/v1/benefits/pictures/${ID}`) {
        res.writeHead(200, { 'content-type': 'image/png' });
        return res.end(Buffer.from('demo-picture'));
      }
      if (req.url?.startsWith('/api/v1/benefits/pictures/')) {
        res.writeHead(200, { 'content-type': 'text/html' });
        return res.end('<script>1</script>');
      }
      if (ctl.old) return send(404, { error: { code: 'X', message: `Cannot ${req.method} ${req.url}` } });
      const path = req.url!.replace('/api/v1/panel-network/admin/benefits', '');
      const json = req.headers['content-type'] === 'application/json' && raw.length;
      const body = json ? JSON.parse(`${raw}`) : null;
      calls.push({
        method: req.method!,
        path,
        actor: String(req.headers['x-madp-actor']),
        key: String(req.headers.authorization),
        body,
        bytes: raw.length,
      });
      if (path === '/settings') Object.assign(desk.settings, body);
      if (path === '/pictures') return send(200, { pictureId: ID });
      if (path === '/rules/simulate') return send(200, { now: {}, next: {} });
      if (path === '/rules') {
        if (body) rules.current = body.rules;
        const by = `madp:${String(req.headers['x-madp-actor']).replace('madp:', '')}`;
        const history = body ? [{ id: ID, at: '2026-12-30T00:00:00.000Z', by, note: body.note }] : [];
        return send(200, { rules: rules.current, builtIn: RULES, games: [], history });
      }
      if (path === '/ranks') {
        if (body) ranks.current = body.settings;
        return send(200, { settings: ranks.current, builtIn: RANKS, achievements: [] });
      }
      if (path === '/partner') return send(200, { path: '/api/v1/benefits/partner/k?click={click}' });
      if (path.startsWith('/orders?'))
        return send(200, {
          total: 1,
          pages: 1,
          items: [
            {
              orderId: ID,
              name: 'Demo Asha',
              accounts: [
                { panel: 't2o', externalUserId: 'demo-1' },
                { panel: 'gone', externalUserId: 'demo-2' },
              ],
            },
          ],
        });
      if (path.endsWith('/decide')) return send(200, { state: 'ready' });
      if (/\/codes/.test(path))
        return send(200, req.method === 'GET' ? { items: [], total: 0 } : req.method === 'DELETE' ? { removed: 1 } : { added: body.codes.length, twice: 0, old: 0 }); // prettier-ignore
      if (path === '/conversions') return send(200, { counted: 1 });
      return send(200, desk);
    });
  });
  return { server, calls, ctl };
}

let t: Awaited<ReturnType<typeof startTestApp>>;
let sc: ReturnType<typeof fake>;
let base: string;
let owner: string;
let ownerId: string;
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
const call = (token: string, method: Method, path: string, body?: object) => {
  const r = request(t.server)[method](`/api/v1/benefits${path}`).set('authorization', `Bearer ${token}`);
  return body ? r.send(body) : r;
};
const audits = async (action: string) =>
  (
    await t.app
      .get(Database)
      .db.execute(sql`select * from audit_event where action = ${action} order by id desc`)
  ).rows as { target_id: string; before: unknown; after: unknown; metadata: unknown }[];
let n = 0;
const members = new Map<string, Promise<string>>();
/** An admin with these rights only; made once for each set. */
const member = (sections: AccessMatrix['sections']) => {
  const key = JSON.stringify(sections);
  if (!members.has(key)) members.set(key, newMember(sections));
  return members.get(key)!;
};
async function newMember(sections: AccessMatrix['sections']) {
  const { token } = await t.adminToken('standard_member', `ben${++n}@example.invalid`);
  const me = await request(t.server).get('/api/v1/auth/me').set('authorization', `Bearer ${token}`);
  await request(t.server)
    .put(`/api/v1/admins/${me.body.id}`)
    .set('authorization', `Bearer ${owner}`)
    .send({ access: { sections, locked: [], special: [] }, reason: 'Rights for the test' })
    .expect(200);
  return token;
}
const reward = {
  categoryId: ID,
  title: 'Demo voucher',
  delivery: 'shared',
  code: 'DEMO-SECRET-1',
  points: 100,
};
const game = {
  kind: 'wheel',
  title: 'Demo wheel',
  points: 10_000,
  parts: [
    { id: 'aaaa', label: 'A prize', weight: 1, rewardId: ID },
    { id: 'bbbb', label: 'Next time', weight: 9 },
  ],
};

describe('Rewards & Benefits', () => {
  beforeAll(async () => {
    sc = fake();
    await new Promise<void>((r) => sc.server.listen(0, '127.0.0.1', () => r()));
    base = `http://127.0.0.1:${(sc.server.address() as AddressInfo).port}`;
    t = await startTestApp({ REQUIRE_MFA: 'false', RATE_LIMIT_PER_MINUTE: '5000' });
    owner = (await t.adminToken('super_admin', 'ben.owner@example.invalid')).token;
    ownerId = (await request(t.server).get('/api/v1/auth/me').set('authorization', `Bearer ${owner}`)).body
      .id;
    const no = await call(owner, 'get', '').expect(503);
    expect(no.body.message).toContain('not connected');
    t.app.get(Connect).client = async () => new ConnectClient(base, KEY);
  }, 120_000);
  beforeEach(() => {
    sc.calls.length = 0;
    sc.ctl.old = false;
  });
  afterAll(async () => {
    await t?.stop();
    sc.server.close();
  });

  it('needs a login, and calls SampConnect with MADP’s key and the admin’s id', async () => {
    await request(t.server).get('/api/v1/benefits').expect(401);
    expect((await call(owner, 'get', '').expect(200)).body.settings.enabled).toBe(false);
    expect(sc.calls).toEqual([
      expect.objectContaining({ method: 'GET', path: '', actor: ownerId, key: `Bearer ${KEY}` }),
    ]);
  });

  it('keeps each step behind its own right, also by a direct address', async () => {
    const view = await member({ benefits: ['view'] });
    const shop = await member({ benefits_rewards: ['view', 'create', 'edit'] });
    const teller = await member({ benefits_rewards: ['view', 'manage'] });
    const wheels = await member({ benefits_games: ['view', 'create'], benefits_ranks: ['view', 'edit'] });
    const desk = await member({ benefits_orders: ['view', 'manage'] });
    const boss = await member({ benefits_settings: ['view', 'edit'] });
    const mint = await member({ benefits_rules: ['view', 'edit'] });
    const nobody = await member({ dashboard: ['view'] });
    const steps: [string, Method, string, object?][] = [
      ['stats', 'get', '/stats'],
      ['reward', 'post', '/rewards', reward],
      ['codes', 'post', `/rewards/${ID}/codes`, { codes: [{ code: 'DEMO-1' }] }],
      ['archive', 'post', `/rewards/${ID}/archive`],
      ['tell', 'post', `/rewards/${ID}/tell`],
      ['game', 'post', '/games', game],
      ['orders', 'get', '/orders'],
      ['decide', 'post', `/orders/${ID}/decide`, { decision: 'deliver' }],
      ['settings', 'patch', '/settings', { enabled: true }],
      ['rules', 'put', '/rules', { rules: RULES, note: 'Demo reason' }],
      ['try', 'post', '/rules/simulate', { rules: RULES, members: 100 }],
      ['ranks', 'put', '/ranks', { settings: RANKS, note: 'Demo reason' }],
    ];
    const allowed = async (token: string) => {
      const out: string[] = [];
      for (const [name, method, path, body] of steps) {
        const { status } = await call(token, method, path, body);
        expect([200, 403], `${name}: ${status}`).toContain(status);
        if (status === 200) out.push(name);
      }
      return out;
    };
    expect(await allowed(view)).toEqual(['stats']);
    expect(await allowed(shop)).toEqual(['reward', 'codes']);
    expect(await allowed(teller)).toEqual(['tell']);
    expect(await allowed(wheels)).toEqual(['game', 'ranks']);
    expect(await allowed(desk)).toEqual(['orders', 'decide']);
    expect(await allowed(boss)).toEqual(['settings']);
    expect(await allowed(mint)).toEqual(['rules', 'try']);
    expect(await allowed(nobody)).toEqual([]);
    await call(nobody, 'get', '').expect(403);
  });

  it('sends on only what makes sense', async () => {
    const bad: [Method, string, object][] = [
      ['post', '/rewards', { ...reward, points: -1 }],
      ['post', '/rewards', { ...reward, delivery: 'link', url: 'javascript:alert(1)' }],
      ['post', '/rewards', { ...reward, from: '2027-02-01T00:00:00.000Z', to: '2027-01-01T00:00:00.000Z' }],
      ['post', '/games', { ...game, parts: game.parts.map((p) => ({ ...p, weight: 0 })) }],
      ['patch', '/settings', { enabled: 'yes' }],
      ['patch', '/settings', { somethingElse: true }],
      ['post', `/rewards/${ID}/codes`, { codes: [{ code: 'a\nb' }] }],
      ['post', `/orders/${ID}/decide`, { decision: 'refuse' }],
      ['put', '/rewards/not-an-id', reward],
    ];
    for (const [m, p, b] of bad)
      expect((await call(owner, m, p, b)).status, `${m} ${p}`).toBeGreaterThanOrEqual(400);
    expect(sc.calls).toEqual([]);
  });

  it('writes down what changed, and never a code', async () => {
    await call(owner, 'patch', '/settings', { redeem: true, maxOrdersDay: 3 }).expect(200);
    const [s] = await audits('benefits.settings');
    expect(s).toMatchObject({
      before: { redeem: false, maxOrdersDay: 5 },
      after: { redeem: true, maxOrdersDay: 3 },
    });
    await call(owner, 'put', `/rewards/${ID}`, reward).expect(200);
    expect((await audits('benefits.reward.edit'))[0]).toMatchObject({
      target_id: ID,
      after: { code: 'changed' },
    });
    await call(owner, 'post', `/rewards/${ID}/codes`, {
      codes: [{ code: 'DEMO-SECRET-2', pin: '9911' }],
      batch: 'January',
    }).expect(200);
    await call(owner, 'post', `/orders/${ID}/decide`, {
      decision: 'deliver',
      code: 'DEMO-SECRET-3',
    }).expect(200);
    // A look before the codes are added is no change.
    const before = (await audits('benefits.codes.add')).length;
    await call(owner, 'post', `/rewards/${ID}/codes`, { codes: [{ code: 'DEMO-9' }], dry: true });
    expect(await audits('benefits.codes.add')).toHaveLength(before);
    const all = await t.app
      .get(Database)
      .db.execute(sql`select * from audit_event where action like 'benefits.%'`);
    expect(JSON.stringify(all.rows)).not.toMatch(/SECRET|9911/);
  });

  it('saves SampCoin rules with a reason, who did it, and both sets of numbers', async () => {
    const next = { ...RULES, gamesDay: 200 };
    await call(owner, 'put', '/rules', { rules: next }).expect(400);
    await call(owner, 'put', '/rules', { rules: { ...next, extra: 1 }, note: 'Demo reason' }).expect(400);
    const r = await call(owner, 'put', '/rules', { rules: next, note: 'Demo reason' }).expect(200);
    expect(r.body.rules.gamesDay).toBe(200);
    expect(r.body.history[0].by).not.toMatch(/madp|console/);
    expect((await audits('benefits.rules'))[0]).toMatchObject({
      before: { gamesDay: 250 },
      after: { gamesDay: 200 },
      metadata: { reason: 'Demo reason' },
    });
    const count = (await audits('benefits.rules')).length;
    await call(owner, 'post', '/rules/simulate', { rules: next, members: 1000 }).expect(200);
    expect(await audits('benefits.rules')).toHaveLength(count);
  });

  it('saves ranks with a reason and both versions, and refuses a ladder out of order', async () => {
    const at = (i: number, x: object) => ladder.map((r, j) => (i === j ? { ...r, ...x } : r));
    const next = { ...RANKS, ranks: { ...RANKS.ranks, games: at(4, { title: 'Demo star' }) } };
    const put = (settings: object, note?: string) => call(owner, 'put', '/ranks', { settings, note });
    await put(next).expect(400);
    await put({ ...RANKS, ranks: { ...RANKS.ranks, games: at(4, { from: 200 }) } }, 'Demo reason').expect(
      400,
    );
    await put({ ...RANKS, ranks: { ...RANKS.ranks, brain: at(9, { from: 1200 }) } }, 'Demo reason').expect(
      400,
    );
    const r = await put(next, 'Demo reason').expect(200);
    expect(r.body.settings.ranks.games[4].title).toBe('Demo star');
    const log = (await audits('benefits.ranks'))[0]!;
    expect(log).toMatchObject({ metadata: { reason: 'Demo reason' } });
    expect(JSON.stringify(log.before)).not.toContain('Demo star');
    expect(JSON.stringify(log.after)).toContain('Demo star');
  });

  it('saves the rules of gaming names, and works with a SampConnect that has none', async () => {
    const names = { changes: 1, days: 60, holdDays: 90, blocked: ['demo word'] };
    const put = (x: object) =>
      call(owner, 'put', '/ranks', { settings: { ...RANKS, names: x }, note: 'Demo names' });
    await put({ ...names, changes: 51 }).expect(400);
    await put({ ...names, blocked: ['ab'] }).expect(400);
    expect((await put(names).expect(200)).body.settings.names).toEqual(names);
    expect(JSON.stringify((await audits('benefits.ranks'))[0]!.after)).toContain('demo word');
    const old = await call(owner, 'put', '/ranks', { settings: RANKS, note: 'Demo old' }).expect(200);
    expect(old.body.settings.names).toBeUndefined();
  });

  it('gives MADP’s own name of a panel, and audits who looked at people', async () => {
    const r = await call(owner, 'get', '/orders?state=waiting&page=2').expect(200);
    expect(sc.calls[0]!.path).toContain('state=waiting');
    expect(r.body.items[0].accounts).toEqual([{ panel: 't2o', externalUserId: 'demo-1' }]);
    expect((await audits('benefits.orders.viewed'))[0]!.metadata).toMatchObject({ page: 2, shown: 1 });
  });

  it('shows the partner address in full, and pictures only when they are pictures', async () => {
    expect((await call(owner, 'get', '/partner').expect(200)).body.url).toBe(
      `${base}/api/v1/benefits/partner/k?click={click}`,
    );
    const p = await call(owner, 'get', `/pictures/${ID}`).expect(200);
    expect(p.headers['content-type']).toContain('image/png');
    await call(owner, 'get', `/pictures/${'b'.repeat(24)}`).expect(404);
    const up = (size: number) =>
      call(owner, 'post', '/pictures')
        .set('content-type', 'application/octet-stream')
        .send(Buffer.alloc(size, 1));
    await up(2000).expect(200);
    expect(sc.calls.at(-1)).toMatchObject({ path: '/pictures', bytes: 2000 });
    await up(901 * 1024).expect(413);
  });

  it('offers rewards to member types by a neutral code, never to one about health or for teens', async () => {
    const d = (await call(owner, 'get', '').expect(200)).body;
    const keys = d.segments.map((x: { key: string }) => x.key);
    expect(keys).toEqual(
      expect.arrayContaining(['consumer', 'business_professional', 'healthcare_professional']),
    );
    expect(keys).not.toContain('patient');
    expect(keys).not.toContain('caregiver');
    expect(keys.some((k: string) => k.includes('teen') || k.includes('minor'))).toBe(false);
    // A type that is gone stays named, so the offer never opens to everybody by itself.
    expect(d.rewards[0].audience.segments).toContain('gone:g999');
    const save = (segments: string[], people: object[] = []) =>
      call(owner, 'post', '/rewards', { ...reward, audience: { segments, others: false, people } });
    sc.calls.length = 0;
    for (const k of ['patient', 'caregiver', 'gone:g999', 'nothing']) await save([k]).expect(400);
    await save([], [{ panel: 'nowhere', externalUserId: 'demo-1' }]).expect(400);
    expect(sc.calls).toEqual([]);
    await save(['consumer'], [{ panel: 't2o', externalUserId: 'demo-77' }]).expect(200);
    const sent = sc.calls[0]!.body as { audience: { groups: string[]; people: object[] } };
    expect(sent.audience.groups).toEqual([expect.stringMatching(/^g[0-9]+$/)]);
    expect(JSON.stringify(sent)).not.toContain('consumer');
    expect(sent.audience.people).toEqual([{ panel: 't2o', externalUserId: 'demo-77' }]);
    // Chosen people are counted in the log, not named.
    const [a] = await audits('benefits.reward.add');
    expect(a!.after).toMatchObject({ audience: { segments: ['consumer'], people: 1 } });
    expect(JSON.stringify(a)).not.toContain('demo-77');
  });

  it('lets only who may tell members publish with a notice', async () => {
    const notify = { on: true, title: 'New', text: 'A new demo voucher' };
    const shop = await member({ benefits_rewards: ['view', 'create', 'edit'] });
    await call(shop, 'post', '/rewards', { ...reward, notify }).expect(403);
    await call(shop, 'put', `/rewards/${ID}`, { ...reward, notify }).expect(403);
    await call(shop, 'post', '/rewards', reward).expect(200);
    const all = await member({ benefits_rewards: ['view', 'create', 'manage'] });
    await call(all, 'post', '/rewards', { ...reward, notify }).expect(200);
    await call(owner, 'post', '/rewards', { ...reward, notify }).expect(200);
  });

  it('keeps campaigns, answers and what a shop confirmed, each behind its right', async () => {
    const shop = await member({ benefits_rewards: ['view', 'create', 'edit'] });
    const desk = await member({ benefits_orders: ['view', 'manage'] });
    const camp = { title: 'Demo new year', on: true };
    await call(shop, 'post', '/campaigns', camp).expect(200);
    await call(shop, 'delete', `/campaigns/${ID}`).expect(403);
    await call(desk, 'post', '/campaigns', camp).expect(403);
    await call(desk, 'post', `/orders/${ID}/help`, { answer: 'We look into it' }).expect(200);
    await call(desk, 'post', '/confirm', { refs: ['RB-7K3M-9QTX'] }).expect(200);
    await call(shop, 'post', '/confirm', { refs: ['RB-7K3M-9QTX'] }).expect(403);
    await call(desk, 'post', '/confirm', { refs: ['not one'] }).expect(400);
  });

  it('takes a thousand codes at once', async () => {
    const codes = Array.from({ length: 1000 }, (_, i) => ({ code: `DEMO-${i}-${'X'.repeat(60)}` }));
    expect((await call(owner, 'post', `/rewards/${ID}/codes`, { codes }).expect(200)).body.added).toBe(1000);
  });

  it('says so when SampConnect is older than this', async () => {
    sc.ctl.old = true;
    const r = await call(owner, 'get', '').expect(409);
    expect(r.body.message).toContain('older build');
  });
});
