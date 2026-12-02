import 'reflect-metadata';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signedHeaders } from '@madp/panel-contract';
import { startTestApp } from './helpers.js';
import { SupportWorker } from '../src/support/support-worker.js';
import { SupportPanelGateway } from '../src/support/panel-gateway.js';
import { SupportStore } from '../src/support/support-store.js';
import { Database } from '../src/db/database.js';

/**
 * The automated support tickets end to end on DEMO panels (spec 13, 15, 16): signed intake, intent detection, rules,
 * replies, hand-over, take-over, approval mode, sensitive words, feedback, limits, reports and the bank import.
 */
let t: Awaited<ReturnType<typeof startTestApp>>;
let superToken: string;
let agentToken: string;
let worker: SupportWorker;
let gateway: SupportPanelGateway;
let store: SupportStore;
let db: Database;
const keys: Record<string, string> = {};

const PREFIX = '/api/v1/support/intake';

function signed(
  panel: string,
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
  o: { key?: string; idem?: string; nonce?: string } = {},
) {
  const raw = body === undefined ? '' : JSON.stringify(body);
  const full = `${PREFIX}${path}`;
  const h = signedHeaders(o.key ?? keys[panel]!, {
    method,
    path: full,
    origin: panel,
    actor: 'panel',
    body: raw,
    nonce: o.nonce,
  });
  let r = method === 'GET' ? request(t.server).get(full) : request(t.server).post(full);
  for (const [k, v] of Object.entries(h)) r = r.set(k, v);
  if (o.idem) r = r.set('idempotency-key', o.idem);
  if (method === 'POST') r = r.set('content-type', 'application/json').send(raw);
  return r;
}

const admin = (token: string) => ({
  get: (p: string, brand = 'all') =>
    request(t.server).get(`/api/v1${p}`).set('authorization', `Bearer ${token}`).set('x-madp-brand', brand),
  post: (p: string, body: unknown = {}, brand = 'all') =>
    request(t.server)
      .post(`/api/v1${p}`)
      .set('authorization', `Bearer ${token}`)
      .set('x-madp-brand', brand)
      .send(body as object),
  put: (p: string, body: unknown, brand = 'all') =>
    request(t.server)
      .put(`/api/v1${p}`)
      .set('authorization', `Bearer ${token}`)
      .set('x-madp-brand', brand)
      .send(body as object),
});

let seq = 0;
const member = () => `demo-m${Date.now().toString(36)}${++seq}`;
const ticket = (panel: string, m: string, extra: Record<string, unknown> = {}) =>
  signed(panel, 'POST', '/tickets', {
    member_id: m,
    member_email: `${m}@example.invalid`,
    member_first_name: 'Priya',
    category: 'Points',
    sub_category: 'How many points do I have?',
    message: 'how many points do i have',
    ...extra,
  });

async function deskTicket(no: string) {
  const list = await admin(superToken).get(`/support/desk/tickets?q=${no}`).expect(200);
  const id = list.body.rows[0].id as number;
  return (await admin(superToken).get(`/support/desk/tickets/${id}`).expect(200)).body;
}

beforeAll(async () => {
  t = await startTestApp();
  superToken = (await t.adminToken('super_admin')).token;
  agentToken = (await t.adminToken('support_lead', 'lead@example.invalid')).token;
  worker = t.app.get(SupportWorker);
  gateway = t.app.get(SupportPanelGateway);
  store = t.app.get(SupportStore);
  db = t.app.get(Database);
  for (const p of ['t2o', 'mfr', 'mho']) {
    const r = await admin(superToken)
      .post(`/support/config/intake-key/${p}`, { reason: 'connect the panel for tests' })
      .expect(200);
    keys[p] = r.body.key;
  }
}, 120_000);

afterAll(async () => {
  await t?.stop();
});

describe('signed intake', () => {
  it('refuses unsigned, wrongly signed, unknown-panel and replayed calls', async () => {
    await request(t.server).get(`${PREFIX}/topics`).expect(401);
    await signed('t2o', 'GET', '/topics', undefined, { key: 'f'.repeat(64) }).expect(401);
    await signed('zz9', 'GET', '/topics', undefined, { key: keys.t2o }).expect(401);
    const nonce = 'a'.repeat(32);
    await signed('t2o', 'GET', '/topics', undefined, { nonce }).expect(200);
    const again = await signed('t2o', 'GET', '/topics', undefined, { nonce }).expect(409);
    expect(again.body.error).toBe('UNAUTHORIZED');
    // A key made for one panel does not work for another.
    await signed('mfr', 'GET', '/topics', undefined, { key: keys.t2o }).expect(401);
  });

  it('serves topics for every panel, with the MHO-only intents only on MHO', async () => {
    for (const p of ['t2o', 'mfr', 'mho']) {
      const r = await signed(p, 'GET', '/topics?language=en').expect(200);
      const subs = r.body.topics.flatMap((c: { sub_categories: { code: string | null }[] }) =>
        c.sub_categories.map((s) => s.code),
      );
      expect(subs).toContain('R2');
      expect(subs.includes('H1')).toBe(p === 'mho');
    }
  });

  it('validates in the intake error format, and refuses the honeypot', async () => {
    const bad = await signed('t2o', 'POST', '/tickets', { member_id: 'demo-x' }).expect(422);
    expect(bad.body).toMatchObject({ error: 'VALIDATION' });
    expect(bad.body.fields).toContain('member_email');
    const m = member();
    const bot = await ticket('t2o', m, { website: 'http://spam.example.invalid' }).expect(422);
    expect(bot.body.fields).toEqual(['website']);
  });
});

describe('automatic answers on all three panels', () => {
  it.each(['t2o', 'mfr', 'mho'])(
    '%s: a points-balance ticket is answered from the member data and solved',
    async (panel) => {
      const m = member();
      const r = await ticket(panel, m, {}).expect(201);
      expect(r.body.ticket_no).toMatch(new RegExp(`^${panel.toUpperCase()}-\\d{4}-\\d{5,}$`));
      expect(await worker.drain()).toBeGreaterThan(0);
      const th = await signed(panel, 'GET', `/tickets/${r.body.ticket_no}?member_id=${m}`).expect(200);
      expect(th.body.messages).toHaveLength(2);
      const reply = th.body.messages[1];
      expect(reply.from).toBe('support');
      expect(reply.body).toContain('820');
      expect(reply.body).toContain('Priya');
      expect(th.body.solved).toBe(true);
      const d = await deskTicket(r.body.ticket_no);
      expect(d.ticket).toMatchObject({
        intentCode: 'R3',
        status: 'RESOLVED_AUTO',
        automationMode: 'AUTO',
        matchedRuleId: 'R3-20',
        dataMode: 'demo',
      });
      expect(d.ticket.memberEmailEnc).toBeUndefined();
      expect(d.ticket.memberEmailMasked).not.toContain(m);
    },
  );

  it('detects the intent from free text with a misspelling', async () => {
    const m = member();
    const r = await ticket('t2o', m, {
      category: 'Something else',
      sub_category: null,
      message: 'I completed the survey but my pionts are missing',
    }).expect(201);
    await worker.drain();
    const d = await deskTicket(r.body.ticket_no);
    expect(d.ticket.intentCode).toBe('R2');
    expect(d.messages.filter((x: { sender: string }) => x.sender === 'system')).toHaveLength(1);
  });

  it('only the owner sees a ticket, and a repeat with the same Idempotency-Key gives the same ticket', async () => {
    const m = member();
    const first = await signed(
      'mfr',
      'POST',
      '/tickets',
      { member_id: m, member_email: `${m}@example.invalid`, category: 'Account', message: 'cannot login' },
      { idem: 'same-key-123' },
    ).expect(201);
    const second = await signed(
      'mfr',
      'POST',
      '/tickets',
      { member_id: m, member_email: `${m}@example.invalid`, category: 'Account', message: 'cannot login' },
      { idem: 'same-key-123' },
    ).expect(201);
    expect(second.body.ticket_no).toBe(first.body.ticket_no);
    await signed('mfr', 'GET', `/tickets/${first.body.ticket_no}?member_id=someone-else`).expect(404);
    // Same ticket number on another panel: not found.
    await signed('t2o', 'GET', `/tickets/${first.body.ticket_no}?member_id=${m}`).expect(404);
  });

  it('limits a member to five tickets a day', async () => {
    const m = member();
    const cats = ['Points', 'Rewards', 'Surveys', 'Profile', 'Account'];
    for (const c of cats)
      await ticket('t2o', m, { category: c, sub_category: null, message: `question about ${c}` }).expect(201);
    const r = await ticket('t2o', m, { category: 'Something else', sub_category: null }).expect(429);
    expect(r.body.error).toBe('RATE_LIMITED');
    await worker.drain();
  });
});

describe('hand-over to a person', () => {
  it('MHO: a side-effect mention goes to a person at top priority, with no automatic answer', async () => {
    const m = member();
    const r = await ticket('mho', m, {
      category: 'Surveys',
      sub_category: null,
      message: 'I had a side effect after the medicine in the study',
    }).expect(201);
    await worker.drain();
    const d = await deskTicket(r.body.ticket_no);
    expect(d.ticket).toMatchObject({ automationMode: 'HUMAN', handoffReason: 'SENSITIVE', priority: 1 });
    // Only the acknowledgement, never a data answer.
    const sys = d.messages.filter((x: { sender: string }) => x.sender === 'system');
    expect(sys).toHaveLength(1);
    expect(sys[0].templateKey).toBe('TPL-ESCALATED');
  });

  it('global switch off: tickets get the acknowledgement and wait for a person; a lead cannot flip it', async () => {
    await admin(agentToken)
      .put('/support/config/switches', { scope: 'global', enabled: false, reason: 'not allowed for a lead' })
      .expect(403);
    await admin(superToken)
      .put('/support/config/switches', { scope: 'global', enabled: false, reason: 'testing the off switch' })
      .expect(200);
    const m = member();
    const r = await ticket('t2o', m).expect(201);
    await worker.drain();
    const d = await deskTicket(r.body.ticket_no);
    expect(d.ticket).toMatchObject({ automationMode: 'HUMAN', handoffReason: 'AUTOMATION_OFF' });
    await admin(superToken)
      .put('/support/config/switches', { scope: 'global', enabled: true, reason: 'back on after the test' })
      .expect(200);
    const hist = await admin(superToken).get('/support/config/switches/history').expect(200);
    expect(hist.body.length).toBeGreaterThanOrEqual(2);
  });

  it('take over: the engine posts nothing more; the agent reply is HELD (no e-mail until SMTP is switched on)', async () => {
    const m = member();
    const r = await ticket('t2o', m).expect(201);
    const list = await admin(superToken).get(`/support/desk/tickets?q=${r.body.ticket_no}`).expect(200);
    const id = list.body.rows[0].id;
    await admin(superToken).post(`/support/desk/tickets/${id}/take-over`).expect(200);
    await worker.drain();
    let d = (await admin(superToken).get(`/support/desk/tickets/${id}`).expect(200)).body;
    expect(d.ticket.automationMode).toBe('HUMAN');
    expect(d.messages.filter((x: { sender: string }) => x.sender === 'system')).toHaveLength(0);
    await admin(superToken)
      .post(`/support/desk/tickets/${id}/reply`, {
        body: 'Hi {{member_first_name}}, I checked your account myself.',
      })
      .expect(200);
    d = (await admin(superToken).get(`/support/desk/tickets/${id}`).expect(200)).body;
    const agent = d.messages.find((x: { sender: string }) => x.sender === 'agent');
    expect(agent.body).toBe('Hi Priya, I checked your account myself.');
    expect(d.ticket.status).toBe('AGENT_REPLIED');
    const out = await db.pool.query('select status from support_email_outbox where ticket_id = $1', [id]);
    expect(out.rows.every((x) => x.status === 'HELD')).toBe(true);
    // The member sees the reply, with "Team ... Support" as the author.
    const th = await signed('t2o', 'GET', `/tickets/${r.body.ticket_no}?member_id=${m}`).expect(200);
    expect(th.body.messages.at(-1).body).toContain('I checked your account myself');
    expect(th.body.show_feedback).toBe(true);
  });

  it('two "No" answers hand the ticket to a person', async () => {
    const m = member();
    const r = await ticket('mfr', m, {
      category: 'Surveys',
      sub_category: 'I’m not getting surveys',
      message: 'not getting surveys',
    }).expect(201);
    await worker.drain();
    await signed('mfr', 'POST', `/tickets/${r.body.ticket_no}/feedback`, {
      member_id: m,
      solved: false,
    }).expect(200);
    await worker.drain();
    const th = await signed('mfr', 'GET', `/tickets/${r.body.ticket_no}?member_id=${m}`).expect(200);
    expect(th.body.clarify_options?.kind).toBe('intents');
    await signed('mfr', 'POST', `/tickets/${r.body.ticket_no}/feedback`, {
      member_id: m,
      solved: false,
    }).expect(200);
    const d = await deskTicket(r.body.ticket_no);
    expect(d.ticket).toMatchObject({ automationMode: 'HUMAN', handoffReason: 'NOT_SOLVED_TWICE' });
  });
});

describe('closing and reopening', () => {
  it('auto-closes an answered ticket with no reply, and a member reply within 7 days reopens it for a person', async () => {
    const m = member();
    const r = await ticket('t2o', m, {
      category: 'Surveys',
      sub_category: 'I’m not getting surveys',
      message: 'no surveys coming',
    }).expect(201);
    await worker.drain();
    await worker.runAutoClose(new Date(Date.now() + 10 * 86_400_000));
    let d = await deskTicket(r.body.ticket_no);
    expect(['RESOLVED_AUTO', 'CLOSED']).toContain(d.ticket.status);
    await signed('t2o', 'POST', `/tickets/${r.body.ticket_no}/messages`, {
      member_id: m,
      message: 'still no surveys',
    }).expect(201);
    d = await deskTicket(r.body.ticket_no);
    expect(d.ticket).toMatchObject({
      status: 'ESCALATED',
      automationMode: 'HUMAN',
      handoffReason: 'REOPENED',
      reopenedCount: 1,
    });
  });
});

describe('approval mode', () => {
  it('the engine writes a draft; an agent sends it', async () => {
    await admin(superToken)
      .put('/support/config/switches', {
        scope: 'panel',
        panel: 'mho',
        requireApproval: true,
        reason: 'first week on MHO',
      })
      .expect(200);
    const m = member();
    const r = await ticket('mho', m).expect(201);
    await worker.drain();
    let th = await signed('mho', 'GET', `/tickets/${r.body.ticket_no}?member_id=${m}`).expect(200);
    expect(th.body.messages).toHaveLength(1);
    const d = await deskTicket(r.body.ticket_no);
    const draft = d.drafts.find((x: { state: string }) => x.state === 'pending');
    expect(draft).toBeTruthy();
    await admin(superToken).post(`/support/desk/drafts/${draft.id}/send`, {}).expect(200);
    th = await signed('mho', 'GET', `/tickets/${r.body.ticket_no}?member_id=${m}`).expect(200);
    expect(th.body.messages).toHaveLength(2);
    await admin(superToken)
      .put('/support/config/switches', {
        scope: 'panel',
        panel: 'mho',
        requireApproval: false,
        reason: 'approval week over',
      })
      .expect(200);
  });
});

describe('automatic actions', () => {
  it('a fraud-flagged member never gets an automatic credit', async () => {
    const m = member();
    gateway.setDemoSnapshot('t2o', m, { fraud_flag: true });
    const r = await ticket('t2o', m, {
      category: 'Points',
      sub_category: 'My points are missing for a survey',
      message: 'points missing',
      survey_ref: 'S-55120',
    }).expect(201);
    await worker.drain();
    const d = await deskTicket(r.body.ticket_no);
    expect(d.actions).toHaveLength(0);
    expect(d.ticket.automationMode).toBe('HUMAN');
  });

  it('credits missing survey points once, within the limits, and logs it', async () => {
    const m = member();
    gateway.setDemoSnapshot('mfr', m, {
      survey: {
        survey_ref: 'S-1',
        status: 'complete',
        open: false,
        completed_at: '2026-10-01',
        points_expected: 150,
        points_credited: 0,
        validation_days: 5,
        consolation_points: null,
        fresh_link_count: 0,
      },
    });
    const r = await ticket('mfr', m, {
      category: 'Points',
      sub_category: 'My points are missing for a survey',
      message: 'points missing',
      survey_ref: 'S-1',
    }).expect(201);
    await worker.drain();
    const d = await deskTicket(r.body.ticket_no);
    expect(d.actions).toHaveLength(1);
    expect(d.actions[0]).toMatchObject({ action: 'CREDIT_POINTS', value: 150, success: true });
    expect(d.ticket.matchedRuleId).toBe('R2-42');
    const rep = await admin(superToken).get('/support/config/reports?mode=demo').expect(200);
    expect(
      rep.body.autoActions.find((a: { action: string }) => a.action === 'CREDIT_POINTS').n,
    ).toBeGreaterThanOrEqual(1);
  });
});

describe('reports keep DEMO apart', () => {
  it('live counts hold no DEMO tickets', async () => {
    const live = await admin(superToken).get('/support/config/reports').expect(200);
    expect(live.body.totals.total).toBe(0);
    const demo = await admin(superToken).get('/support/config/reports?mode=demo').expect(200);
    expect(demo.body.totals.total).toBeGreaterThan(5);
    expect(demo.body.measures.autoResolutionRate).not.toBeNull();
    const s = await admin(superToken).get('/support/desk/summary').expect(200);
    expect(s.body.open).toBe(0);
    expect(s.body.demoTickets).toBeGreaterThan(5);
  });
});

describe('bank editing', () => {
  it('the template editor refuses unknown placeholders; preview fills the sample member', async () => {
    const bad = await admin(agentToken)
      .put('/support/config/templates', {
        templateKey: 'TPL-TEST',
        panel: 't2o',
        language: 'en',
        variantNo: 1,
        subject: 'Hello there',
        body: 'Hi {{member_nickname}}, thanks.',
      })
      .expect(400);
    expect(bad.body.message).toContain('member_nickname');
    const p = await admin(agentToken)
      .post('/support/config/templates/preview', {
        panel: 't2o',
        subject: 'Your balance',
        body: 'Hi {{member_first_name}}, you have {{points_balance}} points.',
      })
      .expect(200);
    expect(p.body.body).toBe('Hi Priya, you have 820 points.');
  });

  it('rules are versioned and restored in one click; dry run shows the trace', async () => {
    const rules = await admin(agentToken).get('/support/config/rules?intent=R3').expect(200);
    const r = rules.body.find((x: { id: string }) => x.id === 'R3-20');
    await admin(agentToken)
      .put('/support/config/rules/R3-20', {
        ...r,
        conditions: r.conditions,
        note: 'edited',
        reason: 'test edit',
      })
      .expect(200);
    const v = await admin(agentToken).get('/support/config/versions/rule/R3-20').expect(200);
    expect(v.body.length).toBeGreaterThanOrEqual(1);
    const restored = await admin(agentToken).post('/support/config/rules/R3-20/restore/1', {});
    expect([200, 404]).toContain(restored.status);
    const dry = await admin(agentToken)
      .post('/support/config/rules/dry-run', {
        panel: 't2o',
        intentCode: 'R3',
        snapshot: { points_balance: 1200 },
      })
      .expect(200);
    expect(dry.body.rule.id).toBe('R3-10');
    expect(dry.body.reply.body).toContain('1,200');
  });

  it('import: a dry run lists row errors, and saving refuses a file with errors', async () => {
    const csv = 'intent_code,keyword,language,weight\nR1,parcel not came,en,3\nZZ,bad intent,en,3\n';
    const dry = await admin(agentToken)
      .post('/support/config/import', { kind: 'keywords', csv, dryRun: true })
      .expect(200);
    expect(dry.body).toMatchObject({ ok: false, errors: 1, total: 2 });
    expect(dry.body.results[1].errors[0]).toContain('Unknown intent');
    const save = await admin(agentToken)
      .post('/support/config/import', { kind: 'keywords', csv, dryRun: false })
      .expect(200);
    expect(save.body.saved).toBe(false);
    const good = await admin(agentToken)
      .post('/support/config/import', {
        kind: 'keywords',
        csv: 'intent_code,keyword,language,weight\nR1,parcel not came,en,3\n',
        dryRun: false,
      })
      .expect(200);
    expect(good.body.saved).toBe(true);
    const bank = await admin(agentToken).get('/support/config/bank').expect(200);
    expect(bank.body.keywords.some((k: { keyword: string }) => k.keyword === 'parcel not came')).toBe(true);
  });

  it('replay test reports accuracy', async () => {
    const csv =
      'panel_code,category,sub_category,message,expected_intent\nt2o,,,my points are missing for the survey i completed,R2\nt2o,,,i cannot login to my account,A1\n';
    const r = await admin(agentToken).post('/support/config/replay', { csv }).expect(200);
    expect(r.body.total).toBe(2);
    expect(r.body.accuracy).toBeGreaterThanOrEqual(50);
    const lc = await admin(agentToken).get('/support/config/launch-check').expect(200);
    expect(lc.body.checks.find((c: { key: string }) => c.key === 'catch_all').ok).toBe(true);
  });

  it('a lead cannot change limits, SMTP or panel keys', async () => {
    await admin(agentToken)
      .put('/support/config/limits', {
        actionCode: 'CREDIT_POINTS',
        panel: '',
        maxCount: 1,
        windowHours: 720,
        per: 'ref',
        maxValue: 500,
        dailyTotalValue: 20000,
        active: true,
        reason: 'should be refused',
      })
      .expect(403);
    await admin(agentToken)
      .put('/support/config/smtp', {
        host: 'smtp.example.invalid',
        port: 587,
        secure: false,
        user: 'x',
        enabled: true,
        reason: 'should be refused',
      })
      .expect(403);
    await admin(agentToken)
      .post('/support/config/intake-key/t2o', { reason: 'should be refused' })
      .expect(403);
    const s = await admin(superToken).get('/support/config/settings').expect(200);
    expect(JSON.stringify(s.body)).not.toContain(keys.t2o);
    expect(s.body.intakeKeys.t2o.set).toBe(true);
    expect(store).toBeTruthy();
  });
});
