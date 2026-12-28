import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SHARED_BACKEND_CAPABILITIES } from '@madp/panel-contract';
import { ConnectorRegistry } from '../src/connectors/connector-registry.js';
import { SocialLinkCheck } from '../src/panel-admin/social-link-check.js';
import { SocialRewards } from '../src/panel-admin/social-rewards.service.js';
import { startTestApp } from './helpers.js';

/**
 * Social Media Rewards (Panel API Contract 1.18.0, admin.social_rewards) for T2O, MFR and MHO. A stand-in for the panel
 * keeps the panels' rules (app/member/socialRewards.js): the status moves, no credit before the day, once per
 * transaction id. MADP's own parts are what is tested: link checks, four eyes, the release worker, duplicates across
 * panels, audit.
 */
const TOKEN = 'demo-panel-admin-token-0123456789';
const BRANDS = ['t2o', 'mfr', 'mho'] as const;
type Brand = (typeof BRANDS)[number];
const DAY = 86_400_000;
const PNG = Buffer.from('89504e470d0a1a0a', 'hex').toString('base64');
const REASON = 'The post is about us and public';
const bearer = (t: string, brand: string) => ({ authorization: `Bearer ${t}`, 'x-madp-brand': brand });

interface Sub {
  id: string;
  member: { id: string; name: string; email: string; segment: string };
  activity: string;
  platform: string;
  url: string;
  linkKey: string;
  handle: string;
  handleKey: string;
  comment: string;
  hasScreenshot: boolean;
  shotHash: string;
  status: string;
  points: number;
  finalPoints: number | null;
  transactionId: string | null;
  submittedAt: string;
  keepUntil: string;
  dueAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  reason: string;
  creditedAt: string | null;
  log: unknown[];
}
let seq = 0;
const hex = (n: number) => n.toString(16).padStart(24, '0');
/** A demo submission sent `ago` days ago. */
function sub(more: Partial<Sub> = {}, ago = 0): Sub {
  const n = ++seq;
  const at = Date.now() - ago * DAY;
  return {
    id: hex(n),
    member: { id: hex(0xaaa), name: 'Asha D.', email: 'a***@example.invalid', segment: 'demo' },
    activity: 'video',
    platform: 'youtube',
    url: `https://www.youtube.com/watch?v=demo${n}`,
    linkKey: `youtube:demo${n}`,
    handle: '',
    handleKey: '',
    comment: '',
    hasScreenshot: false,
    shotHash: '',
    status: 'submitted',
    points: 300,
    finalPoints: null,
    transactionId: null,
    submittedAt: new Date(at).toISOString(),
    keepUntil: new Date(at + 7 * DAY).toISOString(),
    dueAt: new Date(at + 7 * DAY).toISOString(),
    decidedAt: null,
    decidedBy: null,
    reason: '',
    creditedAt: null,
    log: [],
    ...more,
  };
}

function fakePanel() {
  const state: Record<string, Sub[]> = { t2o: [], mfr: [], mho: [] };
  const ledger: { brand: string; txId: string; points: number }[] = [];
  const settings: Record<string, unknown> = {};
  const seen: { method: string; path: string; actor: string; body: Record<string, unknown> }[] = [];
  const ctl = { failCredit: false };
  const read = (req: IncomingMessage) =>
    new Promise<string>((r) => {
      let s = '';
      req.on('data', (c) => (s += c));
      req.on('end', () => r(s));
    });
  const MOVES: Record<string, [string[], string]> = {
    check: [['submitted'], 'under_verification'],
    approve: [['submitted', 'under_verification'], 'approved'],
    reject: [['submitted', 'under_verification', 'approved'], 'rejected'],
    resubmit: [['submitted', 'under_verification'], 'resubmit'],
    recheck: [['approved'], 'under_verification'],
  };
  const server: Server = createServer(async (req, res) => {
    const raw = await read(req);
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const ok = (data: unknown) => send(200, { status: 'success', data });
    const err = (status: number, code: string) => send(status, { status: 'error', code, message: code });
    if (req.headers.authorization !== `Bearer ${TOKEN}`) return err(401, 'admin_auth');
    const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const url = new URL(req.url!, 'http://x');
    const p = url.pathname.replace('/api/v1/admin/social-rewards', '');
    seen.push({ method: req.method!, path: p, actor: String(req.headers['x-madp-actor']), body });
    const origin = String(req.headers['x-madp-origin']);
    const brand = /opinion.*health|healthopinions/.test(origin)
      ? 'mho'
      : /frequent/.test(origin)
        ? 'mfr'
        : 't2o';
    const list = state[brand]!;
    if (p === '/settings') {
      if (req.method === 'PUT') settings[brand] = body;
      return ok({
        ...((settings[brand] as object) ?? SETTINGS),
        segments: [],
        counts: {},
        points: { waiting: 0, credited: 0 },
        platforms: [],
        updatedBy: null,
        updatedAt: null,
      });
    }
    if (p === '') {
      const st = url.searchParams.get('status') ?? 'all';
      const want = st === 'waiting' ? ['submitted', 'under_verification'] : st.split(',');
      const items = list
        .filter((x) => st === 'all' || want.includes(x.status))
        .filter((x) => url.searchParams.get('due') !== '1' || new Date(x.dueAt) <= new Date());
      return ok({ total: items.length, page: 1, pageSize: 100, counts: {}, items });
    }
    const m = /^\/([a-f0-9]{24})(\/status)?$/.exec(p);
    const row = m && list.find((x) => x.id === m[1]);
    if (!m || !row) return err(404, 'not_found');
    if (!m[2])
      return ok({
        ...row,
        memberCounts: { credited: 1 },
        screenshot: row.hasScreenshot ? { contentType: 'image/png', data: PNG } : null,
      });
    const before = row.status;
    const answer = (credited: boolean) =>
      ok({
        id: row.id,
        member: row.member.id,
        before: { status: before },
        after: { status: row.status },
        points: row.finalPoints ?? row.points,
        transactionId: row.transactionId,
        credited,
      });
    if (body.action === 'credit') {
      if (ctl.failCredit) return err(409, 'member_inactive');
      if (row.transactionId !== body.transactionId) return err(409, 'other_transaction');
      if (row.status === 'credited') return answer(false);
      if (!['approved', 'reward_processing'].includes(row.status)) return err(409, 'bad_transition');
      if (new Date(row.dueAt) > new Date()) return err(409, 'too_early');
      if (body.points !== row.finalPoints) return err(409, 'other_points');
      ledger.push({ brand, txId: String(body.transactionId), points: Number(body.points) });
      row.status = 'credited';
      return answer(true);
    }
    const [from, to] = MOVES[String(body.action)]!;
    if (!from.includes(row.status)) return err(409, 'bad_transition');
    if (body.action === 'approve') {
      row.finalPoints = Number(body.points);
      row.transactionId = String(body.transactionId);
    }
    row.status = to;
    row.reason = String(body.reason ?? '');
    return answer(false);
  });
  return { server, seen, state, ledger, ctl };
}
const KEYS = ['video', 'post', 'story', 'subscribe', 'follow', 'share'] as const;
const SETTINGS = {
  live: false,
  activities: KEYS.map((key) => ({ key, on: [] as string[], points: 100, keepHours: 24, perMonth: 4 })),
  accounts: [{ platform: 'youtube', url: 'https://www.youtube.com/@demo' }],
  tag: '#ad',
  waitDays: 7,
  teensConfirmed: false,
  popup: { on: [], title: 'Earn', message: 'Post about us', button: 'Explore', laterDays: 3, maxShown: 3 },
};

describe('Social Media Rewards in MADP (contract 1.18.0)', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let panel: ReturnType<typeof fakePanel>;
  let sql: pg.Client;
  let worker: SocialRewards;
  let answers: Record<string, number>;
  let asked: string[];
  const tok: Record<string, string> = {};
  const offer = (brand: Brand, on: boolean) =>
    (t.app.get(ConnectorRegistry) as unknown as { contracts: Map<string, unknown> }).contracts.set(brand, {
      source: 'discovered',
      version: on ? '1.18.0' : '1.17.0',
      capabilities: [...SHARED_BACKEND_CAPABILITIES, ...(on ? ['admin.social_rewards'] : [])],
    });
  const get = (path: string, brand: Brand, who = 'super') =>
    request(t.server).get(`/api/v1/panel/social-rewards${path}`).set(bearer(tok[who]!, brand));
  const decide = (id: string, brand: Brand, body: object, who = 'super') =>
    request(t.server)
      .post(`/api/v1/panel/social-rewards/${id}/decision`)
      .set(bearer(tok[who]!, brand))
      .send(body);
  const row = async (id: string) =>
    (await sql.query('select * from social_reward where source_id = $1', [id])).rows[0];
  const audit = async (action: string) =>
    (await sql.query('select * from audit_event where action = $1 order by id desc limit 1', [action]))
      .rows[0];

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
      LIVE_SOURCE_APPROVED_PANELS: 't2o,mfr,mho',
    });
    sql = new pg.Client({ connectionString: t.dbUrl });
    await sql.connect();
    tok.super = (await t.adminToken('super_admin', 'sr.super@example.invalid')).token;
    tok.super2 = (await t.adminToken('super_admin', 'sr.super2@example.invalid')).token;
    tok.support = (await t.adminToken('support_agent', 'sr.support@example.invalid')).token;
    worker = t.app.get(SocialRewards);
    t.app.get(SocialLinkCheck).fetchImpl = (async (u: string) => {
      asked.push(u);
      const link = new URL(u).searchParams.get('url')!;
      return new Response('{}', { status: answers[link] ?? 200 });
    }) as typeof fetch;
  }, 120_000);
  beforeEach(() => {
    answers = {};
    asked = [];
    panel.ctl.failCredit = false;
    for (const b of BRANDS) {
      panel.state[b] = [];
      offer(b, true);
    }
    panel.ledger.length = 0;
  });
  afterAll(async () => {
    await sql?.end();
    await t?.stop();
    panel?.server.close();
  });

  it('an old panel build answers 501, and neither the screen nor the worker sends it anything', async () => {
    for (const b of BRANDS) offer(b, false);
    const before = panel.seen.length;
    for (const b of BRANDS)
      expect((await get('/settings', b).expect(501)).body.message).toMatch(/needs an update/);
    await worker.tick();
    expect(panel.seen.length).toBe(before);
  });

  it('settings: read by support, saved only with points.adjust and a reason, and audited', async () => {
    for (const b of BRANDS) {
      expect((await get('/settings', b, 'support').expect(200)).body).toMatchObject({
        live: false,
        canEdit: false,
      });
      const put = (body: object, who = 'super') =>
        request(t.server).put('/api/v1/panel/social-rewards/settings').set(bearer(tok[who]!, b)).send(body);
      await put({ ...SETTINGS, reason: REASON }, 'support').expect(403);
      await put(SETTINGS).expect(400);
      await put({ ...SETTINGS, reason: REASON, activities: SETTINGS.activities.slice(1) }).expect(400);
      await put({ ...SETTINGS, reason: REASON, accounts: [{ platform: 'x', url: 'http://x.com/a' }] }).expect(
        400,
      );
      const r = await put({ ...SETTINGS, live: true, reason: REASON }).expect(200);
      expect(r.body.live).toBe(true);
      expect(await audit('social_rewards.settings.update')).toMatchObject({
        panel: b,
        reason: REASON,
        before: { live: false },
        after: { live: true },
      });
    }
  });

  it('new submissions get a link check and move to "under verification" on every panel', async () => {
    for (const b of BRANDS)
      panel.state[b] = [sub(), sub({ url: '', linkKey: '', activity: 'story', hasScreenshot: true })];
    const gone = panel.state.mfr![0]!;
    answers[gone.url] = 404;
    expect(await worker.tick()).toMatchObject({ checked: 6, credited: 0, failed: 0 });
    expect(asked).toHaveLength(3);
    expect(asked.every((u) => u.startsWith('https://www.youtube.com/oembed?'))).toBe(true);
    for (const b of BRANDS) {
      const r = await get('?status=waiting', b).expect(200);
      expect(r.body.items.map((x: Sub) => x.status)).toEqual(['under_verification', 'under_verification']);
      expect(r.body.items[0].link.state).toBe(b === 'mfr' ? 'gone' : 'live');
      expect(r.body.items[1].link).toBeNull();
      // the keys used for comparing stay on the server
      expect(JSON.stringify(r.body)).not.toMatch(/linkKey|handleKey|shotHash/);
    }
    expect((await audit('social_rewards.queue.view')).metadata).toMatchObject({ total: 2 });
  });

  it('approve, wait, credit once: the member gets exactly what MADP approved, with MADP’s transaction id', async () => {
    for (const b of BRANDS) {
      const s = sub();
      panel.state[b] = [s];
      await decide(s.id, b, { decision: 'approve', points: 250, reason: REASON }, 'support').expect(403);
      await decide(s.id, b, { decision: 'approve', reason: REASON }).expect(400);
      const r = await decide(s.id, b, { decision: 'approve', points: 250, reason: REASON }).expect(200 + 1);
      expect(r.body).toMatchObject({ after: { status: 'approved' }, credited: false });
      const db = await row(s.id);
      expect(s.transactionId).toBe(db.id);
      expect(db.approved_points).toBe(250);
      expect(await audit('social_reward.approve')).toMatchObject({
        target_id: s.id,
        metadata: { transactionId: db.id },
      });
      await worker.tick();
      expect(s.status).toBe('approved'); // the days are not over
      s.dueAt = s.keepUntil = new Date(Date.now() - 1000).toISOString();
      await worker.tick();
      await worker.tick();
      expect(s.status).toBe('credited');
      expect(panel.ledger.filter((l) => l.brand === b)).toEqual([{ brand: b, txId: db.id, points: 250 }]);
      expect(await audit('social_reward.credit')).toMatchObject({
        target_id: s.id,
        actor_type: 'system',
        metadata: { points: 250, transactionId: db.id },
      });
    }
  });

  it('a post that was taken down, or can’t be checked, goes back for a final look instead of being paid', async () => {
    const [down, linkedin] = [
      sub(),
      sub({ platform: 'linkedin', url: 'https://www.linkedin.com/posts/demo/' }),
    ];
    panel.state.mfr = [down, linkedin];
    for (const s of [down, linkedin])
      await decide(s.id, 'mfr', { decision: 'approve', points: 200, reason: REASON }).expect(201);
    // approved early, while the post still had days to stay
    await sql.query(
      "update social_reward set approved_at = now() - interval '6 days' where source_id = any($1)",
      [[down.id, linkedin.id]],
    );
    for (const s of [down, linkedin]) s.dueAt = s.keepUntil = new Date(Date.now() - 1000).toISOString();
    answers[down.url] = 404;
    expect(await worker.tick()).toMatchObject({ credited: 0, sentBack: 2 });
    expect(panel.ledger).toEqual([]);
    const list = (await get('?status=waiting', 'mfr').expect(200)).body.items;
    expect(list.map((x: { finalCheck: boolean }) => x.finalCheck)).toEqual([true, true]);
    expect(down.reason).toMatch(/not public any more/);
    expect(linkedin.reason).toMatch(/could not confirm/);
    // the admin opens the LinkedIn post, sees it, and approves: the days are over, so the points go at once
    const r = await decide(linkedin.id, 'mfr', { decision: 'approve', points: 200, reason: REASON }).expect(
      201,
    );
    expect(r.body).toMatchObject({ after: { status: 'credited' }, credited: true });
    await decide(down.id, 'mfr', { decision: 'reject', reason: 'The post was removed' }).expect(201);
    expect(down.status).toBe('rejected');
    expect(panel.ledger).toHaveLength(1);
  });

  it('a story approved from its screenshot is paid on day 7 although it is gone by then', async () => {
    const s = sub({ activity: 'story', platform: 'instagram', url: '', linkKey: '', hasScreenshot: true });
    panel.state.mho = [s];
    await decide(s.id, 'mho', { decision: 'approve', points: 150, reason: REASON }).expect(201);
    await sql.query("update social_reward set approved_at = now() - interval '7 days' where source_id = $1", [
      s.id,
    ]);
    s.keepUntil = new Date(Date.now() - 6 * DAY).toISOString();
    s.dueAt = new Date(Date.now() - 1000).toISOString();
    expect(await worker.tick()).toMatchObject({ credited: 1 });
  });

  it('a failed release keeps the reason, waits, and then goes through once', async () => {
    const s = sub({}, 8);
    panel.state.t2o = [s];
    panel.ctl.failCredit = true;
    const r = await decide(s.id, 't2o', { decision: 'approve', points: 100, reason: REASON }).expect(201);
    expect(r.body).toMatchObject({ after: { status: 'approved' }, credited: false });
    expect((await get(`/${s.id}`, 't2o').expect(200)).body.problem).toBe('member_inactive');
    panel.ctl.failCredit = false;
    await worker.tick();
    expect(s.status).toBe('approved');
    await worker.tick(new Date(Date.now() + 2 * 3_600_000));
    expect(s.status).toBe('credited');
    expect(panel.ledger).toHaveLength(1);
  });

  it('nothing is released that MADP did not approve, whatever the panel says', async () => {
    const s = sub({ status: 'approved', finalPoints: 99_999, transactionId: 'made-up-on-the-panel' }, 9);
    panel.state.t2o = [s];
    expect(await worker.tick()).toMatchObject({ credited: 0, failed: 1 });
    expect(panel.ledger).toEqual([]);
    expect((await row(s.id)).problem).toMatch(/no approval/);
  });

  it('four eyes: a large amount needs a second admin, for the same points', async () => {
    const s = sub();
    panel.state.t2o = [s];
    const body = { decision: 'approve', points: 60_000, reason: REASON };
    expect((await decide(s.id, 't2o', body).expect(201)).body.awaitingSecondAdmin).toBe(true);
    expect(s.status).toBe('submitted');
    expect((await decide(s.id, 't2o', body).expect(409)).body.code).toBe('four_eyes');
    expect((await get(`/${s.id}`, 't2o').expect(200)).body.awaiting).toMatchObject({ points: 60_000 });
    const other = await decide(s.id, 't2o', { ...body, points: 70_000 }, 'super2').expect(201);
    expect(other.body.awaitingSecondAdmin).toBe(true); // another amount starts again
    await decide(s.id, 't2o', { ...body, points: 70_000 }).expect(201);
    expect(s).toMatchObject({ status: 'approved', finalPoints: 70_000 });
  });

  it('warns about the same post, screenshot or account name, also on another panel', async () => {
    const a = sub({ linkKey: 'youtube:same', shotHash: 'shot-1', hasScreenshot: true });
    const b = sub({ linkKey: 'youtube:same', member: { ...a.member, id: hex(0xbbb) } });
    const c = sub({ shotHash: 'shot-1', member: { ...a.member, id: hex(0xccc) } });
    panel.state.t2o = [a, c];
    panel.state.mfr = [b];
    await worker.tick();
    const r = await get(`/${a.id}`, 't2o').expect(200);
    expect(r.body.matches.map((m: { kind: string; panel: string }) => [m.kind, m.panel]).sort()).toEqual([
      ['link', 'mfr'],
      ['screenshot', 't2o'],
    ]);
    expect(r.body).toMatchObject({ shotState: 'ok', canDecide: true, memberCounts: { credited: 1 } });
    const img = await get(`/${a.id}/screenshot`, 't2o').expect(200);
    expect(img.headers['content-type']).toBe('image/png');
    expect((await get(`/${b.id}`, 'mfr', 'support').expect(200)).body.canDecide).toBe(false);
    // MADP keeps no link, account name or screenshot, only keyed hashes
    expect(JSON.stringify(await row(a.id))).not.toMatch(/same|shot-1|youtube\.com/);
  });
});

describe('the link check', () => {
  const ask = async (platform: string, url: string, status: number | Error) => {
    const c = new SocialLinkCheck();
    const calls: string[] = [];
    c.fetchImpl = (async (u: string) => {
      calls.push(u);
      if (status instanceof Error) throw status;
      return new Response('{}', { status });
    }) as typeof fetch;
    return { state: await c.check(platform, url), calls };
  };
  it('only says "gone" when the platform clearly says so, and never opens the member’s link', async () => {
    expect((await ask('youtube', 'https://www.youtube.com/watch?v=a', 200)).state).toBe('live');
    expect((await ask('youtube', 'https://www.youtube.com/watch?v=a', 404)).state).toBe('gone');
    expect((await ask('youtube', 'https://www.youtube.com/watch?v=a', 403)).state).toBe('unknown');
    expect((await ask('instagram', 'https://www.instagram.com/p/abcde/', 404)).state).toBe('unknown');
    expect((await ask('x', 'https://x.com/a/status/1', new Error('timeout'))).state).toBe('unknown');
    for (const [p, u] of [
      ['linkedin', 'https://www.linkedin.com/posts/a/'],
      ['instagram', 'https://www.instagram.com/stories/a/1/'],
      ['youtube', ''],
    ] as const)
      expect(await ask(p, u, 200)).toEqual({ state: 'unknown', calls: [] });
    const { calls } = await ask('x', 'https://x.com/a/status/1?u=http://127.0.0.1', 200);
    expect(new URL(calls[0]!).hostname).toBe('publish.twitter.com');
  });
});
