import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import type { Transporter } from 'nodemailer';
import { Database } from '../src/db/database.js';
import { MailSender } from '../src/engagement/mail-sender.js';
import { memberCode } from '../src/supply360/member-code.js';
import { SurveyInvites } from '../src/supply360/survey-invites.js';
import { signServiceRequest, verifyServiceSignature } from '../src/supply360/signature.js';
import { startTestApp } from './helpers.js';

/**
 * Supply360 survey invitations end to end on T2O, MFR and MHO: nothing goes while a switch is off, DEMO members never
 * get one, each member once, reminders within their limits, delivery reports signed back to Supply360, clicks and
 * completes, and the console's member list. A fake mail server and a fake Supply360 stand in for the real ones.
 */
let t: Awaited<ReturnType<typeof startTestApp>>;
let mail: MailSender;
let invites: SurveyInvites;
const tok: Record<string, string> = {};
const as = (who: string) => ({ authorization: `Bearer ${tok[who]}` });
const q = async <R extends Record<string, unknown>>(query: ReturnType<typeof sql>) =>
  (await t.app.get(Database).db.execute<R>(query)).rows;
const REASON = { reason: 'Testing Supply360 invites' };
const PANELS = ['t2o', 'mfr', 'mho'];
const SCOPES = ['audience.match', 'reservations.write', 'invitations.authorize', 'participation.write'];
const CALLBACK = 'https://s360.example.invalid/api/v1/integrations/madp/acme/00000000-0000-4000-8000-000000000001/delivery-events';
const link = (id: string) => `https://s360.example.invalid/api/v1/i/acme/${id}`;

const sent: { to: string; subject: string; html: string; headers?: Record<string, string>; from: string }[] = [];
let smtpError: string | null = null;
const reports: { url: string; headers: Record<string, string>; raw: string }[] = [];
let s360Status = 200;

interface Client {
  id: string;
  clientId: string;
  secret: string;
}
let client: Client;

function call(c: Client, method: 'POST' | 'DELETE', path: string, body?: unknown, key?: string) {
  const full = `/api/v1/supply360${path}`;
  const raw = body === undefined ? '' : JSON.stringify(body);
  const ts = String(Math.floor(Date.now() / 1000));
  const nonce = randomBytes(12).toString('hex');
  let r = (method === 'POST' ? request(t.server).post(full) : request(t.server).delete(full))
    .set('x-madp-client', c.clientId)
    .set('x-madp-timestamp', ts)
    .set('x-madp-nonce', nonce)
    .set('x-madp-signature', signServiceRequest(c.secret, ts, nonce, method, full, raw));
  if (key) r = r.set('idempotency-key', key);
  return body === undefined ? r : r.set('content-type', 'application/json').send(raw);
}
const put = (path: string, body: object, who = 'super_admin') => request(t.server).put(`/api/v1${path}`).set(as(who)).send(body);
const switches = async (o: { master?: boolean; s360?: boolean; brands?: Record<string, boolean> }) => {
  if (o.master !== undefined) await put('/communications/sending/live', { live: o.master, ...REASON }).expect(200);
  if (o.s360 !== undefined) await put('/communications/sending/supply360', { live: o.s360, ...REASON }).expect(200);
  for (const [p, live] of Object.entries(o.brands ?? {})) await put(`/communications/sending/panels/${p}`, { live, ...REASON }).expect(200);
};

/** Holds and authorises members of a project. */
async function hold(projectRef: string, panels: string[], limit: number) {
  // Members of no other project: a member can be in several, and then the contact rules of one test reach the next.
  const m = await call(client, 'POST', '/match', { projectRef, panels, limit: 5000 }).expect(200);
  const used = new Set((await q<{ ref: string }>(sql`select distinct ref from reservation_member`)).map((x) => x.ref));
  const refs = (m.body.members.map((x: { ref: string }) => x.ref) as string[]).filter((ref) => !used.has(ref)).slice(0, limit);
  const r = await call(client, 'POST', '/reservations', { projectRef, refs, expiresAt: new Date(Date.now() + 10 * 86_400_000).toISOString() }).expect(201);
  const a = await call(client, 'POST', '/invitations/authorize', { reservationId: r.body.reservationId, refs }).expect(200);
  return { reservationId: r.body.reservationId as string, refs, ids: a.body.authorized.map((x: { invitationId: string }) => x.invitationId) as string[] };
}
const body = (projectRef: string, ids: string[], kind = 'invitation', extra: object = {}) => ({
  projectRef,
  survey: { loiMinutes: 12 },
  deliveries: ids.map((invitationId) => ({ invitationId, kind, channel: 'email', link: link(invitationId), ...extra })),
});
const reasons = (r: { body: { results: { reason?: string }[] } }) => r.body.results.map((x) => x.reason ?? 'queued');
const page = (project: string, more = '', who = 'super_admin') =>
  request(t.server).get(`/api/v1/supply360-projects/members?client=${client.id}&project=${encodeURIComponent(project)}${more}`).set(as(who));

let base = 0;
/** Noon UTC tomorrow plus some days: outside every test member's quiet hours once their zone is UTC. */
const at = (days: number, hours = 0) => {
  mail.clock = () => new Date(base + days * 86_400_000 + hours * 3_600_000);
};

beforeAll(async () => {
  t = await startTestApp({ DEMO_POPULATION_SIZE: '150' });
  for (const role of ['super_admin', 'platform_admin', 'analyst'] as const) tok[role] = (await t.adminToken(role)).token;
  for (const panel of PANELS)
    await request(t.server).post(`/api/v1/connectors/${panel}/import`).set(as('super_admin')).send({ dryRun: false }).expect(200);
  mail = t.app.get(MailSender);
  invites = t.app.get(SurveyInvites);
  mail.transportOverride = {
    sendMail: async (m: (typeof sent)[number]) => {
      if (smtpError) throw new Error(smtpError);
      sent.push(m);
      return { messageId: 'x' };
    },
  } as unknown as Transporter;
  invites.fetchImpl = (async (url: URL, init: RequestInit) => {
    reports.push({ url: String(url), headers: init.headers as Record<string, string>, raw: String(init.body) });
    return new Response('{}', { status: s360Status });
  }) as unknown as typeof fetch;
  await q(sql`update brand_setting set support_email = 'support@' || panel || '.example.invalid'`);
  await q(sql`update source_identity set timezone = 'UTC'`);
  base = new Date(new Date(Date.now()).toISOString().slice(0, 10) + 'T12:00:00Z').getTime();
  if (base < Date.now()) base += 86_400_000;
  at(0);
  const r = await request(t.server).post('/api/v1/service-clients').set(as('platform_admin')).send({ name: 'Supply360 live test', scopes: SCOPES, panels: PANELS }).expect(201);
  client = { id: r.body.id, clientId: r.body.clientId, secret: r.body.secret };
});
afterAll(async () => t?.stop());

/** The fixtures are DEMO; the sending rules under test need rows marked live. */
const markLive = () =>
  q(sql`update service_client set data_mode = 'live' where id = ${client.id}`).then(() => q(sql`update panel_membership set data_mode = 'live'`));

describe('Supply360 survey invitations', () => {
  let demo: Awaited<ReturnType<typeof hold>>;

  it('needs the invitations.send scope and a delivery reports address', async () => {
    demo = await hold('s360:demo', ['t2o'], 5);
    await call(client, 'POST', '/invitations/send', body('s360:demo', demo.ids)).expect(403);
    await put(`/service-clients/${client.id}/delivery`, { send: true, callbackUrl: null }, 'platform_admin').expect(400);
    await put(`/service-clients/${client.id}/delivery`, { send: true, callbackUrl: `${CALLBACK}?x=1` }, 'platform_admin').expect(400);
    await put(`/service-clients/${client.id}/delivery`, { send: true, callbackUrl: CALLBACK }, 'analyst').expect(403);
    const r = await put(`/service-clients/${client.id}/delivery`, { send: true, callbackUrl: CALLBACK }, 'platform_admin').expect(200);
    expect(r.body.scopes).toContain('invitations.send');
    expect(r.body).not.toHaveProperty('secretEnc');
  });

  it('never mails a DEMO member, whatever the switches say', async () => {
    await switches({ master: true, s360: true, brands: { t2o: true, mfr: true, mho: true } });
    const r = await call(client, 'POST', '/invitations/send', body('s360:demo', demo.ids)).expect(200);
    expect(new Set(reasons(r))).toEqual(new Set(['demo_member']));
    expect(await q(sql`select 1 from mail_outbox where source = 'supply360'`)).toHaveLength(0);
    const list = await page('s360:demo').expect(200);
    expect(list.body.items[0]).toMatchObject({ status: 'not_sent', reason: 'demo_member' });
    await call(client, 'DELETE', `/reservations/${demo.reservationId}`).expect(200);
    await switches({ master: false, s360: false, brands: { t2o: false, mfr: false, mho: false } });
  });

  it('shows the member code Supply360 shows, and finds the member by it or by the reference', async () => {
    const all = (await page('s360:demo').expect(200)).body.items as { code: string; panel: string; memberId: string }[];
    expect(all.length).toBe(demo.refs.length);
    for (const x of all) expect(x.code).toMatch(/^[A-Z0-9]+-[0-9A-F]{4}-[0-9A-F]{4}$/);
    const ref = demo.refs[0]!;
    const one = all.find((x) => x.code === memberCode(x.panel, ref))!;
    expect(one).toBeDefined();
    expect(memberCode('t2o', 'ref_testvector')).toBe('T2O-097B-62AD'); // the vector Supply360 tests too
    for (const typed of [one.code, one.code.toLowerCase().replace(/-/g, ''), one.code.slice(-9), ref]) {
      const found = (await page('s360:demo', `&q=${encodeURIComponent(typed)}`).expect(200)).body;
      expect(found.items.map((x: { memberId: string }) => x.memberId)).toEqual([one.memberId]);
      expect(found.total).toBe(1);
    }
    await page('s360:demo', '&q=Jane%20Doe').expect(400);
  });

  it('starts off; only Super Admin flips the switch; "off" is not remembered as the answer', async () => {
    await markLive();
    const v = await request(t.server).get('/api/v1/communications/sending').set(as('super_admin')).expect(200);
    expect(v.body.supply360.live).toBe(false);
    await put('/communications/sending/supply360', { live: true, ...REASON }, 'platform_admin').expect(403);

    const h = await hold('s360:switch', ['t2o'], 5);
    const b = body('s360:switch', h.ids);
    const off = await call(client, 'POST', '/invitations/send', b, 'same-key-0001').expect(200);
    expect(off.body).toEqual({ paused: true, results: [] });
    // Master and brand on, for example for birthday mails: Supply360 invites still stay off.
    await switches({ master: true, brands: { t2o: true } });
    expect((await call(client, 'POST', '/invitations/send', b, 'same-key-0001').expect(200)).body.paused).toBe(true);
    // Its own switch on but the brand off: each member waits.
    await switches({ s360: true, brands: { t2o: false } });
    expect(new Set(reasons(await call(client, 'POST', '/invitations/send', b, 'same-key-0001').expect(200)))).toEqual(new Set(['sending_off']));
    expect(await q(sql`select 1 from mail_outbox where source = 'supply360'`)).toHaveLength(0);

    await switches({ brands: { t2o: true } });
    const on = await call(client, 'POST', '/invitations/send', b, 'same-key-0001').expect(200);
    expect(new Set(reasons(on))).toEqual(new Set(['queued']));
    const again = await call(client, 'POST', '/invitations/send', b, 'same-key-0001').expect(200);
    expect(again.body).toEqual(on.body);
    const otherKey = await call(client, 'POST', '/invitations/send', b, 'same-key-0002').expect(200);
    expect(new Set(reasons(otherKey))).toEqual(new Set(['already_sent']));
    expect(otherKey.body.results[0].messageId).toBe(on.body.results[0].messageId);
    expect(await q(sql`select 1 from mail_outbox where source = 'supply360'`)).toHaveLength(h.ids.length);

    // Switched off after queueing: they wait, and don't hold up anything else.
    await switches({ s360: false });
    expect(await mail.sendDue()).toMatchObject({ sent: 0, waiting: 0 });
    const queue = await request(t.server).get('/api/v1/communications/sending/queue?status=queued').set(as('super_admin')).expect(200);
    expect(queue.body.items[0]).toMatchObject({ source: 'supply360', why: { title: 'Waiting: Supply360 invites are off' } });
    // Releasing the hold drops them.
    await call(client, 'DELETE', `/reservations/${h.reservationId}`).expect(200);
    await switches({ s360: true });
    expect((await mail.sendDue()).sent).toBe(0);
    await invites.syncStatuses();
    const list = await page('s360:switch').expect(200);
    expect(list.body.project.counts.not_sent).toBe(h.ids.length);
  });

  it.each(PANELS)('%s: invites in the panel’s look, reports back signed, then click, complete and the list', async (panel) => {
    const ref = `s360:run-${panel}`;
    await switches({ master: true, s360: true, brands: { [panel]: true } });
    const h = await hold(ref, [panel], 6);
    expect(h.ids.length).toBeGreaterThanOrEqual(5);
    const from = sent.length;
    const r = await call(client, 'POST', '/invitations/send', body(ref, h.ids)).expect(200);
    expect(new Set(reasons(r))).toEqual(new Set(['queued']));
    expect(JSON.stringify(r.body)).not.toMatch(/@/);
    expect((await page(ref).expect(200)).body.project.counts.waiting).toBe(h.ids.length);

    // One mailbox is dead: the mail server refuses it until the tries run out.
    smtpError = '550 5.1.1 User unknown';
    await q(sql`update mail_outbox set not_before = not_before + interval '1 day' where id <> (select mail_id from survey_delivery where invitation_id = ${h.ids[0]!})
      and id in (select mail_id from survey_delivery where invitation_id = any(${`{${h.ids.join(',')}}`}::uuid[]))`);
    for (let i = 0; i < 5; i++) {
      await mail.sendDue();
      await q(sql`update mail_outbox set not_before = ${mail.clock()} where attempts > 0 and status = 'queued'`);
    }
    smtpError = null;
    await q(sql`update mail_outbox set not_before = not_before - interval '1 day' where status = 'queued' and source = 'supply360'`);
    expect((await mail.sendDue()).sent).toBe(h.ids.length - 1);
    const mine = sent.slice(from);
    expect(mine).toHaveLength(h.ids.length - 1);
    expect(mine[0]!.from).toContain(`support@${panel}.example.invalid`);
    expect(mine[0]!.headers?.['List-Unsubscribe']).toMatch(/unsubscribe/);
    expect(mine.every((m) => m.html.includes('https://s360.example.invalid/api/v1/i/acme/'))).toBe(true);

    // Delivery reports: a failed post is tried again, and each status goes once.
    await invites.syncStatuses();
    reports.length = 0;
    s360Status = 503;
    expect((await invites.report()).reported).toBe(0);
    expect((await invites.report()).failed).toBe(0); // waits for its next try
    s360Status = 200;
    await q(sql`update survey_delivery set next_report_at = now()`);
    await invites.report();
    const rep = reports.at(-1)!;
    expect(rep.url).toBe(CALLBACK);
    expect(rep.headers['x-madp-client']).toBe(client.clientId);
    expect(
      verifyServiceSignature({
        secret: client.secret,
        header: rep.headers['x-madp-signature'],
        ts: rep.headers['x-madp-timestamp'],
        nonce: rep.headers['x-madp-nonce'],
        method: 'POST',
        path: new URL(CALLBACK).pathname,
        rawBody: Buffer.from(rep.raw),
        nowSeconds: Math.floor(Date.now() / 1000),
      }),
    ).toEqual({ ok: true });
    const events = (JSON.parse(rep.raw) as { events: { invitationId: string; status: string }[] }).events.filter((e) => h.ids.includes(e.invitationId));
    expect(events.find((e) => e.invitationId === h.ids[0])!.status).toBe('bounced');
    expect(events.filter((e) => e.status === 'sent')).toHaveLength(h.ids.length - 1);
    expect(rep.raw).not.toMatch(/@/);
    expect((await invites.report()).reported).toBe(0);

    // Clicks and outcomes come through the participation route Supply360 already uses.
    const when = new Date().toISOString();
    await call(client, 'POST', '/participation/events', {
      events: [
        { eventId: `s360-click-${h.ids[1]}`, invitationId: h.ids[1], event: 'click', occurredAt: when },
        { eventId: `s360-complete-${h.ids[2]}`, invitationId: h.ids[2], event: 'complete', occurredAt: when },
        { eventId: `s360-quota-${h.ids[3]}`, invitationId: h.ids[3], event: 'quota_full', occurredAt: when },
      ],
    }).expect(200);
    const list = await page(ref).expect(200);
    expect(list.body.project.counts).toMatchObject({ bounced: 1, opened: 1, completed: 1, ended: 1, invited: h.ids.length - 4 });
    expect(list.body.total).toBe(h.ids.length);
    expect(list.body.items[0].name).toBeTruthy();
    expect(list.body.items[0].email).toMatch(/\*/);
    const ended = await page(ref, '&status=ended').expect(200);
    expect(ended.body.items).toHaveLength(1);
    expect(ended.body.items[0]).toMatchObject({ panel, reason: 'quota_full' });
    const p2 = await page(ref, '&limit=2&page=2').expect(200);
    expect(p2.body.items).toHaveLength(2);

    // Without the personal data permission: no names. Without the console permission: nothing.
    const noNames = await page(ref, '', 'platform_admin').expect(200);
    expect(noNames.body.namesShown).toBe(false);
    expect(noNames.body.items.every((x: { name: string | null }) => x.name === null)).toBe(true);
    await page(ref, '', 'analyst').expect(403);
  });

  it('reminders: a day apart, within the weekly limit, never after a click or an outcome', async () => {
    const ref = 's360:reminders';
    const h = await hold(ref, ['mfr'], 5);
    const [a, b, c] = h.ids as [string, string, string];
    expect(reasons(await call(client, 'POST', '/invitations/send', body(ref, [a], 'reminder')).expect(200))).toEqual(['not_invited_yet']);
    await call(client, 'POST', '/invitations/send', body(ref, [a, b, c])).expect(200);
    await mail.sendDue();
    expect(reasons(await call(client, 'POST', '/invitations/send', body(ref, [a], 'reminder')).expect(200))).toEqual(['too_soon']);

    at(1);
    expect(reasons(await call(client, 'POST', '/invitations/send', body(ref, [a, b, c], 'reminder')).expect(200))).toEqual(['queued', 'queued', 'queued']);
    // b opens the survey before the reminder goes: it is dropped.
    await call(client, 'POST', '/participation/events', { events: [{ eventId: `click-${b}`, invitationId: b, event: 'click', occurredAt: new Date().toISOString() }] }).expect(200);
    expect((await mail.sendDue()).sent).toBe(2);

    at(2);
    expect(reasons(await call(client, 'POST', '/invitations/send', body(ref, [a, b], 'reminder')).expect(200))).toEqual(['frequency_cap_week', 'already_opened']);
    expect(reasons(await call(client, 'POST', '/invitations/send', body(ref, [b], 'reinvite')).expect(200))).toEqual(['queued']);
    await call(client, 'POST', '/participation/events', { events: [{ eventId: `done-${b}`, invitationId: b, event: 'complete', occurredAt: new Date().toISOString() }] }).expect(200);
    expect((await mail.sendDue()).sent).toBe(0);
    expect(reasons(await call(client, 'POST', '/invitations/send', body(ref, [b], 'reinvite')).expect(200))).toEqual(['final_outcome']);
    // A refused reminder does not hide that a was invited.
    await invites.syncStatuses();
    const list = await page(ref).expect(200);
    // The others were picked but never mailed, so they are not listed.
    expect(list.body.project).toMatchObject({ members: 3, counts: { invited: 2, completed: 1 } });
    expect(list.body.total).toBe(3);
    at(0);
  });

  it('quiet hours, opt-outs, foreign links, SMS, closed surveys and the daily limit', async () => {
    const ref = 's360:rules';
    const h = await hold(ref, ['t2o'], 6);
    const one = async (i: number, extra: object = {}, survey: object = {}) =>
      call(client, 'POST', '/invitations/send', { ...body(ref, [h.ids[i]!], 'invitation', extra), survey }).expect(200);
    expect(reasons(await one(0, { link: 'https://evil.example/i/1' }))).toEqual(['bad_link']);
    expect(reasons(await one(0, { channel: 'sms' }))).toEqual(['channel_not_supported']);
    expect(reasons(await call(client, 'POST', '/invitations/send', body('s360:another', [h.ids[0]!])).expect(200))).toEqual(['unknown_invitation']);
    await call(client, 'POST', '/invitations/send', body(ref, [h.ids[0]!, h.ids[0]!])).expect(400);

    const [m] = await q<{ m: string }>(sql`select panel_membership_id as m from survey_invitation where id = ${h.ids[1]!}`);
    await q(sql`insert into contact_preference (data_mode, panel_membership_id, panel, channel, status, source, reason, recorded_by)
      values ('live', ${m!.m}, 't2o', 'email', 'opted_out', 'test', 'Asked by phone', '00000000-0000-0000-0000-000000000000')`);
    expect(reasons(await one(1))).toEqual(['opted_out']);

    at(0, 10); // 22:00
    expect(reasons(await one(2, {}, { closesAt: new Date(base + 12 * 3_600_000).toISOString() }))).toEqual(['survey_closed']);
    const night = await one(2);
    expect(night.body.results[0].notBefore.slice(11, 16)).toBe('08:00');
    expect((await mail.sendDue()).sent).toBe(0);

    await put('/communications/sending/panels/t2o', { dailyLimit: 1, ...REASON }).expect(200);
    expect(reasons(await one(3))).toEqual(['sending_off']);
    await put('/communications/sending/panels/t2o', { dailyLimit: 500, ...REASON }).expect(200);

    const list = await page(ref, '&status=not_sent').expect(200);
    expect(list.body.items.map((x: { reason: string }) => x.reason)).toContain('opted_out');
    // Six were picked; the three whose mail was queued or refused are counted, not those never handed to the mail queue.
    const all = await request(t.server).get('/api/v1/supply360-projects').set(as('platform_admin')).expect(200);
    expect(all.body.find((p: { projectRef: string }) => p.projectRef === ref)).toMatchObject({ clientId: client.id, panels: ['t2o'], members: 3 });
    // The Surveys screen asks for one brand: a project shows only on the panels its members came from.
    const of = async (panel: string) =>
      (await request(t.server).get(`/api/v1/supply360-projects?panel=${panel}`).set(as('platform_admin')).expect(200)).body as { projectRef: string; panels: string[]; members: number }[];
    expect((await of('t2o')).find((p) => p.projectRef === ref)).toMatchObject({ panels: ['t2o'], members: 3 });
    expect((await of('mho')).some((p) => p.projectRef === ref)).toBe(false);
    await request(t.server).get('/api/v1/supply360-projects?panel=../x').set(as('platform_admin')).expect(400);
    const [n] = await q<{ n: string }>(sql`select count(*) as n from audit_event where action = 'supply360.members_viewed'`);
    expect(Number(n!.n)).toBeGreaterThan(0);

    // A revoked client's waiting mails are dropped.
    await request(t.server).post(`/api/v1/service-clients/${client.id}/revoke`).set(as('platform_admin')).expect(200);
    expect(await q(sql`select 1 from mail_outbox where source = 'supply360' and status = 'queued'`)).toHaveLength(0);
  });
});
