import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import request from 'supertest';
import type { Transporter } from 'nodemailer';
import { MailSender } from '../src/engagement/mail-sender.js';
import { MailWorker } from '../src/engagement/mail-worker.js';
import { GuardianReminders } from '../src/panel-admin/guardian-reminders.js';
import { startTestApp } from './helpers.js';

/**
 * Guardian reminders (11 Dec 2026): off until approved by a second admin and switched Live; then the hourly run
 * reminds guardians of teen registrations waiting on them (after 3 days, again 4 days later, then never), only while
 * Sending control is on, through MADP's outbox (or the panel's own remind action where the panel offers it). The
 * guardian's stop link works; "Remind guardian now" does a dry run first. A stand-in for the T2O admin API answers.
 */
const SECRET = 'demo-panel-admin-secret-0123456789abcdef0123';
const A = 'aaaaaaaaaaaaaaaaaaaaaa01'; // waiting 5 days
const B = 'aaaaaaaaaaaaaaaaaaaaaa02'; // waiting 1 day
const C = 'aaaaaaaaaaaaaaaaaaaaaa03'; // onboarding, 10 days
const D = 'aaaaaaaaaaaaaaaaaaaaaa04'; // manual review
const E = 'aaaaaaaaaaaaaaaaaaaaaa05'; // the panel offers remind

type T = Awaited<ReturnType<typeof startTestApp>>;
interface Seen {
  method: string;
  path: string;
  body: Record<string, unknown> | undefined;
}

function fakePanel() {
  const seen: Seen[] = [];
  const state = { refuse: false };
  const read = (req: IncomingMessage) =>
    new Promise<string>((r) => {
      let s = '';
      req.on('data', (c) => (s += c));
      req.on('end', () => r(s));
    });
  const reg = (id: string, status: string, days: number, email: string, actions: string[] = []) => ({
    id,
    reference: `T2O-TN-${id.slice(-6).toUpperCase()}`,
    status,
    teen: 'Kuldip S.',
    birthYear: 2010,
    guardian: { relation: 'father', email },
    expiresAt: null,
    updatedAt: '2026-12-01T00:00:00Z',
    daysWaiting: days,
    actions,
  });
  const server: Server = createServer(async (req, res) => {
    const raw = await read(req);
    const url = new URL(req.url!, 'http://x');
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    seen.push({ method: req.method!, path: req.url!, body: raw ? JSON.parse(raw) : undefined });
    const full = url.searchParams.get('full') === '1';
    const mail = (m: string) => (full ? m : `${m.slice(0, 2)}•••@example.invalid`);
    const V = '/api/v1/admin';
    if (url.pathname === `${V}/teens/registrations`) {
      const all = [
        reg(A, 'pending_guardian_approval', 5, mail('dad.a@example.invalid')),
        reg(B, 'pending_guardian_approval', 1, mail('mum.b@example.invalid')),
        reg(C, 'pending_onboarding', 10, mail('gran.c@example.invalid')),
        reg(D, 'manual_review', 9, mail('dad.d@example.invalid')),
        reg(E, 'pending_guardian_approval', 4, mail('mum.e@example.invalid'), ['remind', 'cancel']),
      ];
      const st = url.searchParams.get('status');
      return send(200, {
        status: 'success',
        data: { counts: {}, items: st ? all.filter((i) => i.status === st) : all },
      });
    }
    if (url.pathname === `${V}/teens/registrations/${E}/remind` && state.refuse)
      return send(409, {
        status: 'error',
        code: 'email_off',
        message:
          'E-mails from the console are off for this brand (Switches: Console e-mails to one member). Nothing was sent.',
      });
    if (url.pathname === `${V}/teens/registrations/${E}/remind`)
      return send(200, {
        status: 'success',
        data: { id: E, reference: 'T2O-TN-AAAA05', status: 'pending_guardian_approval' },
      });
    return send(404, { status: 'error', code: 'not_found', message: 'Not found' });
  });
  return { server, seen, state };
}

describe('guardian reminders', () => {
  let t: T;
  let panel: ReturnType<typeof fakePanel>;
  let sql: pg.Client;
  const tok: Record<string, string> = {};
  const as = (who: string) => ({ authorization: `Bearer ${tok[who]}`, 'x-madp-brand': 't2o' });
  const REASON = { reason: 'Testing guardian reminders' };
  const sent: { to: string; subject: string; html: string; headers?: Record<string, string> }[] = [];

  beforeAll(async () => {
    panel = fakePanel();
    await new Promise<void>((r) => panel.server.listen(0, '127.0.0.1', () => r()));
    const base = `http://127.0.0.1:${(panel.server.address() as AddressInfo).port}`;
    t = await startTestApp({
      PANEL_ADMIN_API_SECRET: SECRET,
      T2O_ADMIN_API_BASE_URL: base,
      DEMO_POPULATION_SIZE: '40',
    });
    sql = new pg.Client({ connectionString: t.dbUrl });
    await sql.connect();
    tok.super = (await t.adminToken('super_admin')).token;
    tok.safe = (await t.adminToken('teen_safeguarding', 'safe@example.invalid')).token;
    tok.privacy = (await t.adminToken('privacy_officer', 'po@example.invalid')).token;
    t.app.get(MailSender).transportOverride = {
      sendMail: async (m: {
        to: string;
        subject: string;
        html: string;
        headers?: Record<string, string>;
      }) => {
        sent.push(m);
        return { messageId: 'x' };
      },
    } as unknown as Transporter;
    await sql.query(`update brand_setting set support_email = 'support@t2o.example.invalid'`);
  }, 120_000);

  afterAll(async () => {
    await sql?.end();
    await t?.stop();
    panel?.server.close();
  });

  const outbox = async () =>
    (
      await sql.query(
        `select * from mail_outbox where source = 'guardian' and status not like 'panel\\_%' order by created_at`,
      )
    ).rows;
  /** The mails a panel sends itself: record-only rows in the Queue and log (17 Dec 2026). */
  const panelRows = async () =>
    (await sql.query(`select * from mail_outbox where source = 'guardian' and status like 'panel\\_%' order by created_at`))
      .rows;
  const audit = async (action: string) =>
    (await sql.query('select * from audit_event where action = $1 order by id desc', [action])).rows;

  it('starts off, with the T2O guardian page and the 3 / 7 day rules', async () => {
    const v = await request(t.server).get('/api/v1/panel/guardian-reminders').set(as('safe')).expect(200);
    expect(v.body).toMatchObject({
      status: 'draft',
      live: false,
      sendingLive: false,
      canEdit: true,
      canFlip: false,
    });
    expect(v.body.rules).toMatchObject({
      firstAfterDays: 3,
      secondAfterDays: 7,
      stages: ['pending_guardian_approval'],
      guardianPageUrl: 'https://www.turn2opinion.com/parent-consent/?user={id}',
    });
  });

  it('a dry run says who would get one and why not, sends nothing and shows no full address', async () => {
    const r = await request(t.server)
      .post('/api/v1/panel/guardian-reminders/dry-run')
      .set(as('safe'))
      .expect(201);
    expect(r.body.send).toEqual({ step1: 2, step2: 0, mail: 1, panel: 1 });
    expect(r.body.skipped).toEqual({ too_soon: 1 });
    expect(JSON.stringify(r.body)).not.toContain('dad.a@example.invalid');
    expect(panel.seen.find((s) => s.path.includes('/teens/registrations?'))!.path).toContain('full=1');
    expect(await outbox()).toHaveLength(0);
    expect(panel.seen.some((s) => s.method === 'POST')).toBe(false);
    expect((await audit('teen.guardian_reminders.dry_run'))[0].metadata).toMatchObject({
      step1: 2,
      fullContact: true,
    });
  });

  it('rules need a second admin; only approved rules can go Live, by Super Admin', async () => {
    await request(t.server)
      .post('/api/v1/panel/guardian-reminders/live')
      .set(as('super'))
      .send({ live: true, ...REASON })
      .expect(409);
    await request(t.server)
      .put('/api/v1/panel/guardian-reminders')
      .set(as('super'))
      .send({ rules: { firstAfterDays: 3, secondAfterDays: 4 }, ...REASON })
      .expect(400);
    await request(t.server)
      .put('/api/v1/panel/guardian-reminders')
      .set(as('super'))
      .send({
        rules: {
          stages: ['pending_guardian_approval', 'pending_onboarding'],
          guardianPageUrl: 'https://www.turn2opinion.com/parent-consent/?user={id}',
        },
        ...REASON,
      })
      .expect(200);
    await request(t.server)
      .post('/api/v1/panel/guardian-reminders/review')
      .set(as('super'))
      .send({ decision: 'approve' })
      .expect(403);
    await request(t.server)
      .post('/api/v1/panel/guardian-reminders/review')
      .set(as('safe'))
      .send({ decision: 'approve' })
      .expect(403);
    await request(t.server)
      .post('/api/v1/panel/guardian-reminders/review')
      .set(as('privacy'))
      .send({ decision: 'approve' })
      .expect(201);
    await request(t.server)
      .post('/api/v1/panel/guardian-reminders/live')
      .set(as('safe'))
      .send({ live: true, ...REASON })
      .expect(403);
    await request(t.server)
      .post('/api/v1/panel/guardian-reminders/live')
      .set(as('super'))
      .send({ live: true, ...REASON })
      .expect(201);
    const v = await request(t.server).get('/api/v1/panel/guardian-reminders').set(as('safe')).expect(200);
    expect(v.body).toMatchObject({ status: 'approved', live: true });
  });

  it('the hourly run waits for Sending control, then reminds once per step, then stops', async () => {
    const worker = t.app.get(MailWorker);
    const rem = t.app.get(GuardianReminders);
    expect(await worker.runAutomations()).toMatchObject({ queued: 0 });
    expect(await outbox()).toHaveLength(0);

    await request(t.server)
      .put('/api/v1/communications/sending/live')
      .set(as('super'))
      .send({ live: true, ...REASON })
      .expect(200);
    await request(t.server)
      .put('/api/v1/communications/sending/panels/t2o')
      .set(as('super'))
      .send({ live: true, ...REASON })
      .expect(200);
    const first = await rem.runLive();
    expect(first).toEqual({ panels: 1, queued: 3 }); // A and C by mail, E through the panel
    const rows = await outbox();
    expect(rows).toHaveLength(2);
    expect(rows[0].to_masked).toMatch(/\*/);
    expect(rows[0].unsubscribe_url).toContain('/api/v1/mail/guardian-stop?t=t2o.');
    expect(rows[0].subject).toContain('Kuldip is waiting for your OK');
    expect(rows[0].body_html).toContain(`parent-consent/?user=${A}`);
    const remind = panel.seen.find((s) => s.method === 'POST')!;
    expect(remind.path).toBe(`/api/v1/admin/teens/registrations/${E}/remind`);
    expect(String(remind.body!.reason)).toContain('Automatic guardian reminder (step 1 of 2)');
    // MFR-style panel mail: listed in the Queue and log as sent by the panel, never sent or counted by MADP
    const pr = await panelRows();
    expect(pr).toHaveLength(1);
    expect(pr[0]).toMatchObject({ status: 'panel_sent', step: 1, panel: 't2o', source: 'guardian' });
    expect(pr[0].to_masked).toMatch(/\*/);

    // the same hour again: nothing twice
    expect(await rem.runLive()).toEqual({ panels: 1, queued: 0 });

    // 3 days later: too soon; 5 days later: the second and last
    const real = rem.clock;
    rem.clock = () => new Date(Date.now() + 3 * 86_400_000);
    expect((await rem.runLive()).queued).toBe(0);
    rem.clock = () => new Date(Date.now() + 5 * 86_400_000);
    expect((await rem.runLive()).queued).toBe(3);
    const last = (await outbox()).at(-1)!;
    expect(last.subject).toContain('A last, gentle reminder');
    rem.clock = () => new Date(Date.now() + 30 * 86_400_000);
    expect((await rem.runLive()).queued).toBe(0);
    rem.clock = real;
    const [run] = await audit('teen.guardian_reminders.run');
    expect(run.actor_type).toBe('system');
  });

  it('delivers like every MADP mail, with the stop link as List-Unsubscribe', async () => {
    await sql.query(`update mail_outbox set data_mode = 'live' where source = 'guardian'`);
    const mail = t.app.get(MailSender);
    mail.clock = () => new Date(Date.now() + 86_400_000);
    await mail.sendDue();
    mail.clock = () => new Date();
    const g = sent.filter((m) => m.subject.includes('Kuldip'));
    expect(g.length).toBeGreaterThanOrEqual(2);
    expect(g[0]!.headers?.['List-Unsubscribe']).toContain('/api/v1/mail/guardian-stop?t=');
    expect(g[0]!.html).toContain('Email me a new link');
    expect(g.map((m) => m.to)).not.toContain('mum.b@example.invalid');
  });

  it('the stop link asks first, then stops further reminders; a forged link does nothing', async () => {
    const rem = t.app.get(GuardianReminders);
    const url = new URL(rem.stopUrl('t2o', 'mum.b@example.invalid'));
    const ask = await request(t.server)
      .get(url.pathname + url.search)
      .expect(200);
    expect(ask.text).toContain('Stop the Teen Panel reminders?');
    expect((await sql.query('select * from guardian_reminder_stop')).rows).toHaveLength(0);
    await request(t.server)
      .post(url.pathname + url.search)
      .expect(200);
    expect((await sql.query('select * from guardian_reminder_stop')).rows).toHaveLength(1);
    await request(t.server)
      .get(`/api/v1/mail/guardian-stop?t=t2o.${'0'.repeat(64)}.${'A'.repeat(32)}`)
      .expect(404);
    await request(t.server).post('/api/v1/mail/guardian-stop?t=nope').expect(404);
    const dry = await request(t.server)
      .post('/api/v1/panel/guardian-reminders/send-now')
      .set(as('safe'))
      .send({ ids: [B] })
      .expect(201);
    expect(dry.body.skipped).toEqual({ stopped: 1 });
  });

  it('"Remind guardian now": dry run first, a reason for real, never a third reminder', async () => {
    await sql.query('delete from guardian_reminder_stop');
    const dry = await request(t.server)
      .post('/api/v1/panel/guardian-reminders/send-now')
      .set(as('safe'))
      .send({ ids: [B, A, D, 'ffffffffffffffffffffffff'] })
      .expect(201);
    expect(dry.body.send.step1).toBe(1);
    expect(dry.body.skipped).toEqual({ done: 1, not_found: 2 }); // D is in manual review, the last id is unknown
    await request(t.server)
      .post('/api/v1/panel/guardian-reminders/send-now')
      .set(as('safe'))
      .send({ ids: [B], dryRun: false })
      .expect(400);
    await request(t.server)
      .post('/api/v1/panel/guardian-reminders/send-now')
      .set(as('privacy'))
      .send({ ids: [B], dryRun: false, ...REASON })
      .expect(403);
    const go = await request(t.server)
      .post('/api/v1/panel/guardian-reminders/send-now')
      .set(as('safe'))
      .send({ ids: [B], dryRun: false, ...REASON })
      .expect(201);
    expect(go.body).toMatchObject({ queued: 1, failed: 0 });
    const [a] = await audit('teen.guardian_reminders.send_now');
    expect(a.reason).toBe(REASON.reason);
    expect(JSON.stringify(a)).not.toContain('mum.b@example.invalid');
  });

  it('a panel refusal (MFR e-mail switch off) is kept with its reason, shown on the card, and tried again', async () => {
    const rem = t.app.get(GuardianReminders);
    await sql.query(`delete from guardian_reminder_log where registration_id = $1`, [E]);
    panel.state.refuse = true;
    const before = panel.seen.length;
    const out = await rem.run('t2o', { dryRun: false }, { id: null, ip: null, system: true });
    expect(out.failed).toBe(1);
    expect(out.panelRefused).toContain('E-mails from the console are off');
    expect(panel.seen.slice(before).filter((x) => x.method === 'POST')).toHaveLength(1);
    const row = (
      await sql.query(`select state, error from guardian_reminder_log where registration_id = $1`, [E])
    ).rows[0];
    expect(row).toMatchObject({ state: 'failed' });
    expect(row.error).toContain('Console e-mails to one member');
    const v = await request(t.server).get('/api/v1/panel/guardian-reminders').set(as('safe')).expect(200);
    expect(v.body.last7Days.failed).toBe(1);
    expect(v.body.lastFailure.message).toContain('E-mails from the console are off');
    expect(v.body.recent.find((x: { state: string }) => x.state === 'failed')).toMatchObject({
      via: 'panel',
      step: 1,
    });

    // switched on at the panel: the next run tries again and the step counts as sent
    panel.state.refuse = false;
    const again = await rem.run('t2o', { dryRun: false }, { id: null, ip: null, system: true });
    expect(again.failed).toBe(0);
    const done = (
      await sql.query(`select state, error from guardian_reminder_log where registration_id = $1`, [E])
    ).rows;
    expect(done).toEqual([{ state: 'done', error: null }]);
  });

  it('changing the rules switches the automation off and asks for approval again; preview renders both mails', async () => {
    await request(t.server)
      .put('/api/v1/panel/guardian-reminders')
      .set(as('safe'))
      .send({ rules: { firstAfterDays: 2, secondAfterDays: 6 }, ...REASON })
      .expect(200);
    const v = await request(t.server).get('/api/v1/panel/guardian-reminders').set(as('safe')).expect(200);
    expect(v.body).toMatchObject({ status: 'pending', live: false, mine: true });
    for (const step of [1, 2]) {
      const p = await request(t.server)
        .get(`/api/v1/panel/guardian-reminders/preview?step=${step}`)
        .set(as('safe'))
        .expect(200);
      expect(p.body.html).toContain('Turn2Opinion');
    }
  });
});
