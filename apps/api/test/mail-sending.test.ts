import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import type { Transporter } from 'nodemailer';
import { Database } from '../src/db/database.js';
import { FieldCrypto } from '../src/crypto/field-crypto.js';
import { MailSender } from '../src/engagement/mail-sender.js';
import { MailWorker } from '../src/engagement/mail-worker.js';
import { startTestApp } from './helpers.js';

/**
 * Sending control: nothing reaches a member until the master switch, the brand switch and (for an automation) its
 * own switch are on; test mails go only to the test list; Stop all cancels the queue; DEMO members are never e-mailed;
 * the unsubscribe link works. A fake mail server records what would be handed to SMTP.
 */
let t: Awaited<ReturnType<typeof startTestApp>>;
const tok: Record<string, string> = {};
const as = (who: string) => ({ authorization: `Bearer ${tok[who]}` });
const q = async <R extends Record<string, unknown>>(query: ReturnType<typeof sql>) =>
  (await t.app.get(Database).db.execute<R>(query)).rows;
const sent: { to: string; subject: string; headers?: Record<string, string>; from: string; replyTo?: string }[] = [];
const REASON = { reason: 'Testing sending control' };

const SERVICE = {
  subject: 'Your account at {{panelName}}',
  bodyHtml: '<p>Hello {{firstName}}, a note about your account.</p>',
  bodyText: 'Hello {{firstName}}, a note about your account.',
};
const ONBOARDING = {
  subject: 'Finish your profile at {{panelName}}',
  bodyHtml:
    '<p>Hello {{firstName}}, <a href="{{profileUrl}}">finish your profile</a>.</p><p><a href="{{preferencesUrl}}">Preferences</a> · <a href="{{unsubscribeUrl}}">Unsubscribe</a></p>',
  bodyText: 'Hello {{firstName}}. {{profileUrl}} Preferences: {{preferencesUrl}} Unsubscribe: {{unsubscribeUrl}}',
};

beforeAll(async () => {
  t = await startTestApp({ DEMO_POPULATION_SIZE: '60' });
  for (const role of ['super_admin', 'data_steward', 'privacy_officer'] as const) tok[role] = (await t.adminToken(role)).token;
  for (const panel of ['t2o', 'mfr', 'mho'])
    await request(t.server).post(`/api/v1/connectors/${panel}/import`).set(as('super_admin')).send({ dryRun: false }).expect(200);
  t.app.get(MailSender).transportOverride = {
    sendMail: async (m: { to: string; subject: string; headers?: Record<string, string>; from: string; replyTo?: string }) => {
      sent.push(m);
      return { messageId: 'x' };
    },
  } as unknown as Transporter;
  // A sender address for every brand, as Support settings / Brands & settings would give.
  await q(sql`update brand_setting set support_email = 'support@' || panel || '.example.invalid'`);
});
afterAll(async () => t?.stop());

let n = 0;
async function template(panel: string, kind: string, body = SERVICE) {
  const tpl = await request(t.server)
    .post('/api/v1/communications/templates')
    .set(as('data_steward'))
    .send({ panel, key: `mail-${kind.replace('_', '-')}-${++n}`, name: `${panel} ${kind} ${n}`, kind })
    .expect(201);
  const v = await request(t.server)
    .post(`/api/v1/communications/templates/${tpl.body.id}/versions`)
    .set(as('data_steward'))
    .send(body)
    .expect(201);
  await request(t.server).post(`/api/v1/communications/template-versions/${v.body.id}/submit`).set(as('data_steward')).expect(200);
  await request(t.server)
    .post(`/api/v1/communications/template-versions/${v.body.id}/review`)
    .set(as('privacy_officer'))
    .send({ decision: 'approve' })
    .expect(200);
  return v.body.id as string;
}

async function adultEmail(panel: string) {
  const [r] = await q<{ email_enc: string; person: string }>(sql`
    select si.email_enc, pm.master_person_id as person from panel_membership pm join source_identity si on si.id = pm.source_identity_id
    where pm.panel = ${panel} and pm.status = 'active' and si.email_enc is not null
      and not exists (select 1 from category_membership cm where cm.master_person_id = pm.master_person_id and cm.panel = pm.panel and cm.is_minor)
    limit 1`);
  return { email: t.app.get(FieldCrypto).decrypt(r!.email_enc)!, person: r!.person };
}

describe('Sending control', () => {
  it('starts with everything off; only Super Admin flips switches', async () => {
    const v = await request(t.server).get('/api/v1/communications/sending').set(as('data_steward')).expect(200);
    expect(v.body.live).toBe(false);
    expect(v.body.panels.map((p: { panel: string }) => p.panel).sort()).toEqual(['mfr', 'mho', 't2o']);
    expect(v.body.panels.every((p: { live: boolean; dailyLimit: number }) => !p.live && p.dailyLimit === 500)).toBe(true);
    expect(v.body.canFlip).toBe(false);
    await request(t.server).put('/api/v1/communications/sending/live').set(as('data_steward')).send({ live: true, ...REASON }).expect(403);
    await request(t.server).put('/api/v1/communications/sending/live').set(as('super_admin')).send({ live: true }).expect(400);
    const lists = await request(t.server).get('/api/v1/communications/automations').set(as('data_steward')).expect(200);
    expect(lists.body.sendingEnabled).toBe(false);
  });

  it('test mails go only to the test list, even while sending is off', async () => {
    const vid = await template('t2o', 'service');
    await request(t.server).post('/api/v1/communications/sending/test').set(as('data_steward')).send({ templateVersionId: vid, to: 'owner@example.invalid' }).expect(403);
    await request(t.server)
      .put('/api/v1/communications/sending/test-addresses')
      .set(as('super_admin'))
      .send({ addresses: ['Owner@Example.invalid'], ...REASON })
      .expect(200);
    const r = await request(t.server)
      .post('/api/v1/communications/sending/test')
      .set(as('data_steward'))
      .send({ templateVersionId: vid, to: 'owner@example.invalid' })
      .expect(200);
    expect(r.body.status).toBe('sent');
    const last = sent.at(-1)!;
    expect(last.to).toBe('owner@example.invalid');
    expect(last.subject).toMatch(/^\[TEST\] Your account at /);
    expect(last.from).toContain('support@t2o.example.invalid');
    expect(last.replyTo).toBe('support@t2o.example.invalid');
  });

  it('a mail by hand: check first, locked while sending is off, then queued with the rules kept', async () => {
    const vid = await template('mfr', 'service');
    const m = await adultEmail('mfr');
    const body = { panel: 'mfr', templateVersionId: vid, member: m.email, ...REASON };
    const check = await request(t.server).post('/api/v1/communications/sending/manual').set(as('privacy_officer')).send(body);
    expect(check.status, JSON.stringify(check.body)).toBe(200);
    expect(check.body).toMatchObject({ member: m.person, wouldSend: true, live: false, queued: false, demo: true });
    await request(t.server).post('/api/v1/communications/sending/manual').set(as('privacy_officer')).send({ ...body, preview: false }).expect(403);
    // Another brand's template is refused.
    const other = await template('t2o', 'service');
    await request(t.server)
      .post('/api/v1/communications/sending/manual')
      .set(as('privacy_officer'))
      .send({ ...body, templateVersionId: other })
      .expect(400);

    await request(t.server).put('/api/v1/communications/sending/live').set(as('super_admin')).send({ live: true, ...REASON }).expect(200);
    // Master on, brand still off: still locked.
    await request(t.server).post('/api/v1/communications/sending/manual').set(as('privacy_officer')).send({ ...body, preview: false }).expect(403);
    await request(t.server).put('/api/v1/communications/sending/panels/mfr').set(as('super_admin')).send({ live: true, ...REASON }).expect(200);
    const go = await request(t.server).post('/api/v1/communications/sending/manual').set(as('privacy_officer')).send({ ...body, preview: false });
    expect(go.status, JSON.stringify(go.body)).toBe(200);
    expect(go.body.queued).toBe(true);
    const [row] = await q<{ status: string; source: string; event_state: string }>(sql`
      select o.status, o.source, e.state as event_state from mail_outbox o join communication_event e on e.id = o.event_id where o.id = ${go.body.id}`);
    expect(row).toMatchObject({ status: 'queued', source: 'manual', event_state: 'queued' });

    // DEMO members are never e-mailed: the worker skips the row.
    const mail = t.app.get(MailSender);
    mail.clock = () => new Date(Date.now() + 86_400_000);
    const before = sent.length;
    await mail.sendDue();
    mail.clock = () => new Date();
    expect(sent.length).toBe(before);
    const [after] = await q<{ status: string; event_state: string }>(sql`
      select o.status, e.state as event_state from mail_outbox o join communication_event e on e.id = o.event_id where o.id = ${go.body.id}`);
    expect(after).toMatchObject({ status: 'skipped', event_state: 'cancelled' });
  });

  it('a campaign: Send now queues members who pass; the daily limit holds the rest; Stop all cancels them', async () => {
    const vid = await template('t2o', 'service');
    const c = await request(t.server)
      .post('/api/v1/communications/campaigns')
      .set(as('data_steward'))
      .send({ name: 'Account note', templateVersionId: vid, audience: {} })
      .expect(201);
    await request(t.server).post(`/api/v1/communications/campaigns/${c.body.id}/decision`).set(as('privacy_officer')).send({ decision: 'approve' }).expect(200);
    // t2o is still off.
    await request(t.server).post(`/api/v1/communications/sending/campaigns/${c.body.id}/send`).set(as('privacy_officer')).send(REASON).expect(403);
    await request(t.server).put('/api/v1/communications/sending/panels/t2o').set(as('super_admin')).send({ live: true, dailyLimit: 2, ...REASON }).expect(200);
    const r = await request(t.server).post(`/api/v1/communications/sending/campaigns/${c.body.id}/send`).set(as('privacy_officer')).send(REASON);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.queued).toBeGreaterThan(2);
    // Sending it again queues nobody twice.
    const again = await request(t.server).post(`/api/v1/communications/sending/campaigns/${c.body.id}/send`).set(as('privacy_officer')).send(REASON).expect(200);
    expect(again.body.queued).toBe(0);
    expect(again.body.reasons.already_sent).toBe(r.body.queued);

    // Treat these rows as live members to exercise real delivery (the fake server records them).
    await q(sql`update mail_outbox set data_mode = 'live' where campaign_id = ${c.body.id}`);
    const mail = t.app.get(MailSender);
    mail.clock = () => new Date(Date.now() + 86_400_000);
    const before = sent.length;
    const out = await mail.sendDue();
    expect(out.sent).toBe(2);
    expect(sent.length).toBe(before + 2);
    const delivered = sent.at(-1)!;
    expect(delivered.headers?.['List-Unsubscribe']).toMatch(/\/api\/v1\/mail\/unsubscribe\?t=/);
    const [states] = await q<{ sent: string; queued: string }>(sql`
      select count(*) filter (where e.state = 'sent') as sent, count(*) filter (where e.state = 'queued') as queued
      from mail_outbox o join communication_event e on e.id = o.event_id where o.campaign_id = ${c.body.id}`);
    expect(Number(states!.sent)).toBe(2);
    expect(Number(states!.queued)).toBe(r.body.queued - 2);

    // Brand off: the rest wait.
    await request(t.server).put('/api/v1/communications/sending/panels/t2o').set(as('super_admin')).send({ live: false, dailyLimit: 500, ...REASON }).expect(200);
    expect((await mail.sendDue()).sent).toBe(0);

    // Stop all: master off and the queue cancelled.
    const stop = await request(t.server).post('/api/v1/communications/sending/stop-all').set(as('privacy_officer')).send(REASON).expect(200);
    mail.clock = () => new Date();
    expect(stop.body.cancelled).toBeGreaterThanOrEqual(r.body.queued - 2);
    const v = await request(t.server).get('/api/v1/communications/sending').set(as('super_admin')).expect(200);
    expect(v.body.live).toBe(false);
    expect(v.body.totals.queued).toBe(0);
    const queue = await request(t.server).get('/api/v1/communications/sending/queue?status=sent').set(as('data_steward')).expect(200);
    expect(queue.body.items.length).toBeGreaterThanOrEqual(3);
    expect(queue.body.items[0].to).toMatch(/\*\*\*/);
    expect(queue.body.items[0].why.title).toBe('Handed to the mail server');
    // pages: one row a page, the total stays the same, a page past the end shows the last one
    const p1 = await request(t.server).get('/api/v1/communications/sending/queue?status=sent&limit=1').set(as('data_steward')).expect(200);
    expect(p1.body).toMatchObject({ page: 1, size: 1, total: queue.body.items.length });
    const p2 = await request(t.server).get('/api/v1/communications/sending/queue?status=sent&limit=1&page=2').set(as('data_steward')).expect(200);
    expect(p2.body.items[0].id).not.toBe(p1.body.items[0].id);
    const past = await request(t.server).get('/api/v1/communications/sending/queue?status=sent&limit=1&page=9999').set(as('data_steward')).expect(200);
    expect(past.body.page).toBe(queue.body.items.length);
    // the headings sort the whole list, the calendar takes whole days
    const list = (more: string) =>
      request(t.server).get(`/api/v1/communications/sending/queue?status=sent${more}`).set(as('data_steward'));
    const ids = (b: { items: { id: unknown }[] }) => b.items.map((i) => i.id);
    for (const sort of ['to', 'when']) {
      const up = await list(`&sort=${sort}&dir=asc`).expect(200);
      expect(ids(up.body).sort()).toEqual(ids(queue.body).sort());
    }
    expect((await list('&from=2000-01-01&to=2000-01-02').expect(200)).body.total).toBe(0);
    expect((await list('&q=no-such-mail-anywhere').expect(200)).body.total).toBe(0);
    await list('&sort=password').expect(400);
    const cancelled = await request(t.server).get('/api/v1/communications/sending/queue?status=cancelled').set(as('data_steward')).expect(200);
    expect(cancelled.body.items[0].why.title).toBe('Stopped with "Stop all"');
  });

  it('the unsubscribe link asks first, then records the opt-out; a forged link does nothing', async () => {
    const [row] = await q<{ unsubscribe_url: string; master_person_id: string }>(sql`
      select unsubscribe_url, master_person_id from mail_outbox where unsubscribe_url is not null limit 1`);
    const path = new URL(row!.unsubscribe_url).pathname + new URL(row!.unsubscribe_url).search;
    const ask = await request(t.server).get(path).expect(200);
    expect(ask.text).toContain('Unsubscribe');
    expect(await q(sql`select 1 from contact_preference where source = 'unsubscribe_link'`)).toHaveLength(0);
    await request(t.server).post(path).expect(200);
    const [pref] = await q<{ status: string; channel: string }>(sql`select status, channel from contact_preference where source = 'unsubscribe_link'`);
    expect(pref).toMatchObject({ status: 'opted_out', channel: 'email' });
    await request(t.server).get('/api/v1/mail/unsubscribe?t=00000000-0000-0000-0000-000000000000.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA').expect(404);
    await request(t.server).post('/api/v1/mail/unsubscribe?t=nope').expect(404);
  });

  it("an automation sends only with its own switch on; skipped steps and switching off cancel its mails", async () => {
    const vid = await template('mho', 'profile_recovery', ONBOARDING);
    const a = await request(t.server)
      .post('/api/v1/communications/automations')
      .set(as('data_steward'))
      .send({
        panel: 'mho',
        name: 'Finish your profile (live)',
        trigger: 'incomplete_profile',
        config: { completionThreshold: 0.5, requiredQuestionIds: ['demo-question-that-nobody-answered'] },
        steps: [{ atDays: 0, templateVersionId: vid }],
      })
      .expect(201);
    const v1 = a.body.versions[0].id;
    await request(t.server).post(`/api/v1/communications/automation-versions/${v1}/submit`).set(as('data_steward')).expect(200);
    await request(t.server).post(`/api/v1/communications/automation-versions/${v1}/review`).set(as('privacy_officer')).send({ decision: 'approve' }).expect(200);
    const id = a.body.id as string;

    await request(t.server).post(`/api/v1/communications/sending/automations/${id}/send-now`).set(as('privacy_officer')).send(REASON).expect(403);
    await request(t.server).put(`/api/v1/communications/sending/automations/${id}`).set(as('privacy_officer')).send({ live: true, ...REASON }).expect(403);
    await request(t.server).put(`/api/v1/communications/sending/automations/${id}`).set(as('super_admin')).send({ live: true, ...REASON }).expect(200);
    // Own switch on, but master and brand are off.
    await request(t.server).post(`/api/v1/communications/sending/automations/${id}/send-now`).set(as('privacy_officer')).send(REASON).expect(403);
    const worker = t.app.get(MailWorker);
    expect((await worker.runAutomations()).automations).toBe(0);

    await request(t.server).put('/api/v1/communications/sending/live').set(as('super_admin')).send({ live: true, ...REASON }).expect(200);
    await request(t.server).put('/api/v1/communications/sending/panels/mho').set(as('super_admin')).send({ live: true, ...REASON }).expect(200);
    const hourly = await worker.runAutomations();
    expect(hourly.automations).toBe(1);
    expect(hourly.queued).toBeGreaterThan(0);
    const [run] = await q<{ dry_run: boolean }>(sql`select dry_run from automation_run where automation_id = ${id} order by started_at desc limit 1`);
    expect(run!.dry_run).toBe(false);
    // Each step once: running again queues nobody new.
    const now = await request(t.server).post(`/api/v1/communications/sending/automations/${id}/send-now`).set(as('privacy_officer')).send(REASON).expect(200);
    expect(now.body.queued).toBe(0);
    expect(now.body.reasons.already_sent).toBe(hourly.queued);

    // Skipping the step cancels its waiting mails; a dry run then finds nothing due.
    const skip = await request(t.server).put(`/api/v1/communications/sending/automations/${id}`).set(as('super_admin')).send({ skipSteps: [0], ...REASON }).expect(200);
    expect(skip.body.cancelled).toBe(hourly.queued);
    const dry = await request(t.server).post(`/api/v1/communications/automations/${id}/run`).set(as('data_steward')).send({}).expect(200);
    expect(dry.body.due).toBe(0);
    expect(dry.body.stepsSkippedByOwner).toEqual([0]);

    // Off again: nothing runs.
    await request(t.server).put(`/api/v1/communications/sending/automations/${id}`).set(as('super_admin')).send({ live: false, skipSteps: [], ...REASON }).expect(200);
    expect((await worker.runAutomations()).automations).toBe(0);
    const audit = await q<{ action: string }>(sql`select action from audit_event where action like 'mail.%' or action like 'automation.sen%'`);
    expect(audit.map((x) => x.action)).toEqual(expect.arrayContaining(['mail.live_on', 'mail.stop_all', 'mail.test_sent', 'mail.manual_queued', 'automation.sent', 'automation.sending_updated', 'mail.unsubscribed']));
  });
});
