import { randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import type { Transporter } from 'nodemailer';
import { SHARED_BACKEND_CAPABILITIES } from '@madp/panel-contract';
import { ConnectorRegistry } from '../src/connectors/connector-registry.js';
import { Database } from '../src/db/database.js';
import { MailSender } from '../src/engagement/mail-sender.js';
import { signServiceRequest } from '../src/supply360/signature.js';
import { SurveyCards } from '../src/supply360/survey-cards.js';
import { SurveyInvites } from '../src/supply360/survey-invites.js';
import { startTestApp } from './helpers.js';

/**
 * Supply360 surveys on the panels' Surveys page (contract 1.15.0, admin.partner_surveys), for T2O, MFR and MHO: every
 * member Supply360 sends to gets the mail and the card with no step in MADP, and points only on Supply360's decision. The stand-in panel follows the panels' own rules (app/admin/partnerSurveys.js in each panel repository).
 */
const TOKEN = 'panel-token-cards-test';
const PANELS = ['t2o', 'mfr', 'mho'] as const;
const REASON = { reason: 'Testing survey cards' };
const CALLBACK = 'https://s360.example.invalid/api/v1/integrations/madp/acme/00000000-0000-4000-8000-000000000001/delivery-events';
const link = (id: string) => `https://s360.example.invalid/api/v1/i/acme/${id}`;
const SCOPES = ['audience.match', 'reservations.write', 'invitations.authorize', 'participation.write'];
type Item = { key: string; memberId: string; name: string; link: string; minutes: number; points: number; closesAt: string | null; status: string };

let t: Awaited<ReturnType<typeof startTestApp>>;
let mail: MailSender;
let cards: SurveyCards;
let panelServer: Server;
let panelDown = false;
let calls = 0;
const shown = new Map<string, Item & { credited: number }>();
const mailed: string[] = [];
const tok: Record<string, string> = {};
const as = (who: string) => ({ authorization: `Bearer ${tok[who]}` });
const q = async <T extends Record<string, unknown>>(query: ReturnType<typeof sql>) => (await t.app.get(Database).db.execute<T>(query)).rows;
let client: { id: string; clientId: string; secret: string };

function panelApi() {
  const FINAL = ['complete', 'terminate', 'overquota', 'rejected'];
  return createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const send = (status: number, body: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      if (req.headers.authorization !== `Bearer ${TOKEN}`) return send(401, { status: 'error', code: 'admin_auth', message: 'No token' });
      if (req.url !== '/api/v1/admin/partner-surveys' || req.method !== 'POST') return send(404, { status: 'error', code: 'not_found', message: 'Not found' });
      if (panelDown) return send(503, { status: 'error', code: 'down', message: 'Down for a moment' });
      calls++;
      const { items } = JSON.parse(raw) as { project: string; items: Item[] };
      const results = items.map((i) => {
        const old = shown.get(i.key);
        if (old && FINAL.includes(old.status))
          return old.status === i.status ? { key: i.key, ok: true, status: old.status } : { key: i.key, ok: false, status: old.status, reason: `already_${old.status}` };
        if (['open', 'started'].includes(i.status) && !/^https:/.test(i.link)) return { key: i.key, ok: false, reason: 'bad_link' };
        shown.set(i.key, { ...i, credited: (old?.credited ?? 0) + (i.status === 'complete' ? i.points : 0) });
        return { key: i.key, ok: true, status: i.status };
      });
      send(200, { status: 'success', data: { results } });
    });
  });
}
const offer = (brand: string, on: boolean) =>
  (t.app.get(ConnectorRegistry) as unknown as { contracts: Map<string, unknown> }).contracts.set(brand, {
    source: 'discovered',
    version: on ? '1.15.0' : '1.14.0',
    capabilities: [...SHARED_BACKEND_CAPABILITIES, ...(on ? ['admin.partner_surveys'] : [])],
  });

function call(method: 'POST' | 'DELETE', path: string, body?: unknown) {
  const full = `/api/v1/supply360${path}`;
  const raw = body === undefined ? '' : JSON.stringify(body);
  const ts = String(Math.floor(Date.now() / 1000));
  const nonce = randomBytes(12).toString('hex');
  const r = (method === 'POST' ? request(t.server).post(full) : request(t.server).delete(full))
    .set('x-madp-client', client.clientId)
    .set('x-madp-timestamp', ts)
    .set('x-madp-nonce', nonce)
    .set('x-madp-signature', signServiceRequest(client.secret, ts, nonce, method, full, raw));
  return body === undefined ? r : r.set('content-type', 'application/json').send(raw);
}
async function hold(projectRef: string, panel: string, limit: number) {
  // Members of no other project: a member can be in several, and then the contact rules of one test reach the next.
  const m = await call('POST', '/match', { projectRef, panels: [panel], limit: 5000 }).expect(200);
  const used = new Set((await q<{ ref: string }>(sql`select distinct ref from reservation_member`)).map((x) => x.ref));
  const refs = (m.body.members.map((x: { ref: string }) => x.ref) as string[]).filter((ref) => !used.has(ref)).slice(0, limit);
  const r = await call('POST', '/reservations', { projectRef, refs, expiresAt: new Date(Date.now() + 10 * 86_400_000).toISOString() }).expect(201);
  const a = await call('POST', '/invitations/authorize', { reservationId: r.body.reservationId, refs }).expect(200);
  return { reservationId: r.body.reservationId as string, ids: a.body.authorized.map((x: { invitationId: string }) => x.invitationId) as string[] };
}
const NAME = 'Morning coffee habits';
/** `points: null` is a Supply360 from before 26 Dec 2026, which sends neither points nor a name. */
const send = (projectRef: string, ids: string[], { kind = 'invitation', points = 150 as number | null, name = NAME } = {}) =>
  call('POST', '/invitations/send', {
    projectRef,
    survey: { loiMinutes: 12, ...(points === null ? {} : { name }) },
    deliveries: ids.map((invitationId) => ({ invitationId, kind, channel: 'email', link: link(invitationId), ...(points === null ? {} : { points }) })),
  }).expect(200);
const rewards = async (ids: string[], decision = 'approve') =>
  (await call('POST', '/rewards', { decisions: ids.map((invitationId) => ({ invitationId, decision })) }).expect(200)).body.results as { status: string; points: number; reason?: string }[];
const event = (invitationId: string, name: string) =>
  call('POST', '/participation/events', { events: [{ eventId: `s360-${name}-${invitationId}`, invitationId, event: name, occurredAt: new Date().toISOString() }] }).expect(200);
const page = async (project: string, more = '') =>
  (await request(t.server).get(`/api/v1/supply360-projects/members?client=${client.id}&project=${encodeURIComponent(project)}${more}`).set(as('super_admin')).expect(200)).body;
/** A project an admin limited to chosen members before 26 Dec 2026. */
const oldChosen = (project: string) =>
  q(sql`insert into survey_project (data_mode, client_id, project_ref, name, points, live, audience) values ('live', ${client.id}, ${project}, 'Old name', 40, true, 'chosen')`);
const release = (project: string, who = 'super_admin') =>
  request(t.server).post('/api/v1/supply360-projects/release').set(as(who)).send({ client: client.id, project, ...REASON });
const memberOf = async (invitation: string) => (await q<{ m: string }>(sql`select panel_membership_id as m from survey_invitation where id = ${invitation}`))[0]!.m;
const cardOf = async (invitation: string) => {
  const [c] = await q<{ id: string }>(sql`select id from survey_card where invitation_id = ${invitation}`);
  return c ? shown.get(c.id) : undefined;
};

beforeAll(async () => {
  panelServer = panelApi();
  await new Promise<void>((r) => panelServer.listen(0, '127.0.0.1', () => r()));
  t = await startTestApp({ DEMO_POPULATION_SIZE: '150' });
  for (const role of ['super_admin', 'platform_admin', 'analyst'] as const) tok[role] = (await t.adminToken(role)).token;
  tok.second = (await t.adminToken('super_admin', 'second@example.invalid')).token;
  for (const panel of PANELS)
    await request(t.server).post(`/api/v1/connectors/${panel}/import`).set(as('super_admin')).send({ dryRun: false }).expect(200);
  // The members came from the DEMO fixtures; only the panels' admin API is the stand-in.
  const baseUrl = `http://127.0.0.1:${(panelServer.address() as AddressInfo).port}`;
  t.app.get(ConnectorRegistry).adminConfig = () => ({ baseUrl, token: TOKEN }) as ReturnType<ConnectorRegistry['adminConfig']>;
  mail = t.app.get(MailSender);
  cards = t.app.get(SurveyCards);
  mail.transportOverride = { sendMail: async (m: { to: string }) => (mailed.push(m.to), { messageId: 'x' }) } as unknown as Transporter;
  t.app.get(SurveyInvites).fetchImpl = (async () => new Response('{}')) as unknown as typeof fetch;
  await q(sql`update brand_setting set support_email = 'support@' || panel || '.example.invalid'`);
  await q(sql`update source_identity set timezone = 'UTC'`);
  let noon = new Date(new Date().toISOString().slice(0, 10) + 'T12:00:00Z').getTime();
  if (noon < Date.now()) noon += 86_400_000;
  mail.clock = () => new Date(noon);
  const c = await request(t.server).post('/api/v1/service-clients').set(as('platform_admin')).send({ name: 'Supply360 cards test', scopes: SCOPES, panels: PANELS }).expect(201);
  client = { id: c.body.id, clientId: c.body.clientId, secret: c.body.secret };
  await request(t.server).put(`/api/v1/service-clients/${client.id}/delivery`).set(as('platform_admin')).send({ send: true, callbackUrl: CALLBACK }).expect(200);
  for (const path of ['live', 'supply360', ...PANELS.map((p) => `panels/${p}`)])
    await request(t.server).put(`/api/v1/communications/sending/${path}`).set(as('super_admin')).send({ live: true, ...REASON }).expect(200);
  await q(sql`update service_client set data_mode = 'live', rate_limit_per_minute = 1000 where id = ${client.id}`);
  await q(sql`update panel_membership set data_mode = 'live'`);
  for (const p of PANELS) offer(p, true);
}, 180_000);
afterAll(async () => {
  await t?.stop();
  panelServer?.close();
});

describe('Supply360 surveys on the Surveys page', () => {
  it('a Supply360 that sends no points works as before: mails go, nothing reaches a panel', async () => {
    const h = await hold('s360:plain', 't2o', 3);
    const r = await send('s360:plain', h.ids, { points: null });
    expect(r.body.results.every((x: { status: string }) => x.status === 'queued')).toBe(true);
    const before = mailed.length;
    expect((await mail.sendDue()).sent).toBe(h.ids.length);
    expect(mailed.length - before).toBe(h.ids.length);
    expect(await cards.push()).toEqual({ sent: 0, failed: 0 });
    expect(calls).toBe(0);
    const p = await page('s360:plain');
    expect(p.onPanel).toBeNull();
    expect(p.project.name).toBeNull();
    // Links are kept encrypted.
    const [c] = await q<{ link_enc: string }>(sql`select link_enc from survey_card where invitation_id = ${h.ids[0]!}`);
    expect(c!.link_enc).not.toContain('s360.example');
    // Nobody was promised points, so none are added.
    await event(h.ids[0]!, 'complete');
    expect(await rewards([h.ids[0]!])).toEqual([{ invitationId: h.ids[0], status: 'refused', points: 0, reason: 'not_on_panel' }]);
  });

  it.each(PANELS)('%s: everyone Supply360 sends to gets the mail and the card; outcomes and points follow by themselves', async (panel) => {
    const ref = `s360:cards-${panel}`;
    const h = await hold(ref, panel, 6);
    expect(h.ids.length).toBeGreaterThanOrEqual(5);
    const before = mailed.length;
    // One batch, then the rest with other points: each member keeps what they were offered.
    await send(ref, h.ids.slice(0, 2));
    await send(ref, h.ids.slice(2), { points: 200, name: 'Coffee, part two' });
    expect((await mail.sendDue()).sent).toBe(h.ids.length);
    expect(mailed.length - before).toBe(h.ids.length);
    expect(await cards.push()).toEqual({ sent: h.ids.length, failed: 0 });
    expect(await cards.push()).toEqual({ sent: 0, failed: 0 });
    const own = (await cardOf(h.ids[0]!))!;
    expect(own).toMatchObject({ name: 'Coffee, part two', link: link(h.ids[0]!), minutes: 12, points: 150, status: 'open' });
    expect((await cardOf(h.ids[2]!))!.points).toBe(200);
    const m0 = await memberOf(h.ids[0]!);
    const [src] = await q<{ id: string }>(sql`select si.source_member_id as id from source_identity si join panel_membership pm on pm.source_identity_id = si.id where pm.id = ${m0}`);
    expect(own.memberId).toBe(src!.id);
    await t.app.get(SurveyInvites).syncStatuses();
    let list = await page(ref);
    expect(list.project).toMatchObject({ name: 'Coffee, part two', counts: { invited: h.ids.length } });
    expect(list.onPanel).toMatchObject({ live: true, points: 200, onPanel: h.ids.length, pointsWaiting: 0, heldMails: 0, unsupported: [] });

    // Supply360 reports how it went.
    await event(h.ids[0]!, 'click');
    await event(h.ids[1]!, 'complete');
    await event(h.ids[2]!, 'terminate');
    await event(h.ids[3]!, 'quota_full');
    await event(h.ids[4]!, 'complete');
    await cards.push();
    expect((await cardOf(h.ids[0]!))!.status).toBe('started');
    expect(await cardOf(h.ids[1]!)).toMatchObject({ status: 'review', credited: 0 });
    expect((await cardOf(h.ids[2]!))!.status).toBe('terminate');
    expect((await cardOf(h.ids[3]!))!.status).toBe('overquota');
    list = await page(ref, '&card=points');
    expect(list.total).toBe(2);
    expect(list.onPanel.pointsWaiting).toBe(2);

    // Only a complete is paid, with the points shown, once, however often Supply360 repeats itself.
    expect(await rewards([h.ids[0]!, h.ids[1]!, h.ids[2]!])).toMatchObject([
      { status: 'waiting', reason: 'not_complete' },
      { status: 'done', points: 150 },
      { status: 'waiting', reason: 'not_complete' },
    ]);
    expect(await rewards([h.ids[4]!], 'reject')).toMatchObject([{ status: 'done', points: 0 }]);
    await cards.push();
    expect(await rewards([h.ids[1]!])).toMatchObject([{ status: 'done', points: 150 }]);
    expect(await rewards([h.ids[1]!], 'reject')).toMatchObject([{ status: 'refused', reason: 'already_approved' }]);
    expect(await rewards([h.ids[4]!])).toMatchObject([{ status: 'refused', reason: 'already_rejected' }]);
    await cards.push();
    expect(await cardOf(h.ids[1]!)).toMatchObject({ status: 'complete', points: 150, credited: 150 });
    expect(await cardOf(h.ids[4]!)).toMatchObject({ status: 'rejected', credited: 0 });
    const [a] = await q<{ n: string }>(sql`select count(*) as n from audit_event where action = 'service.points_decided' and metadata->>'newlyApproved' = '1'`);
    expect(Number(a!.n)).toBeGreaterThanOrEqual(1);

    // The hold is released: open cards go away, finished ones stay.
    await call('DELETE', `/reservations/${h.reservationId}`).expect(200);
    await cards.push();
    expect((await cardOf(h.ids[0]!))!.status).toBe('withdrawn');
    expect((await cardOf(h.ids[1]!))!.status).toBe('complete');
  });

  it('a panel that is down is tried again; one without the new version says so', async () => {
    const h = await hold('s360:down', 'mfr', 2);
    await send('s360:down', h.ids);
    panelDown = true;
    expect(await cards.push()).toEqual({ sent: 0, failed: h.ids.length });
    expect((await page('s360:down')).items[0].card).toMatchObject({ state: null, syncing: true });
    expect((await page('s360:down')).onPanel.errors).toBe(h.ids.length);
    panelDown = false;
    expect(await cards.push()).toEqual({ sent: 0, failed: 0 }); // waits for its next try
    const clock = mail.clock;
    mail.clock = () => new Date(clock().getTime() + 2 * 60_000);
    expect(await cards.push()).toEqual({ sent: h.ids.length, failed: 0 });
    expect((await page('s360:down')).onPanel.errors).toBe(0);

    offer('mfr', false);
    await event(h.ids[0]!, 'click');
    const from = calls;
    expect((await cards.push()).failed).toBe(1);
    expect(calls).toBe(from);
    const p = await page('s360:down', '&card=errors');
    expect(p.onPanel.unsupported).toEqual(['mfr']);
    expect(p.items[0].card.error).toMatch(/new version/);
    offer('mfr', true);
    mail.clock = clock;
  });

  it("refuses points at the brand's second-admin limit before anyone is invited, and other clients' members", async () => {
    const h = await hold('s360:big', 'mho', 1);
    const r = await send('s360:big', h.ids, { points: 50_000 });
    expect(r.body.results[0]).toMatchObject({ status: 'refused', reason: 'points_over_limit' });
    expect((await page('s360:big')).onPanel).toBeNull();
    // The limit was lowered after the member was invited: nothing is added.
    await send('s360:big', h.ids, { points: 900 });
    await event(h.ids[0]!, 'complete');
    await q(sql`update brand_setting set four_eyes_points = 500 where panel = 'mho'`);
    expect(await rewards(h.ids)).toMatchObject([{ status: 'refused', reason: 'points_over_limit' }]);
    await q(sql`update brand_setting set four_eyes_points = 50000 where panel = 'mho'`);
    expect(await rewards(['00000000-0000-4000-8000-00000000abcd'])).toMatchObject([{ status: 'refused', reason: 'unknown_invitation' }]);
    // Without points: finished at once, and Supply360's decision changes nothing.
    const free = await hold('s360:free', 'mho', 1);
    await send('s360:free', free.ids, { points: 0 });
    await event(free.ids[0]!, 'complete');
    await cards.push();
    expect(await cardOf(free.ids[0]!)).toMatchObject({ status: 'complete', credited: 0 });
    expect(await rewards(free.ids, 'reject')).toMatchObject([{ status: 'done', points: 0 }]);
    expect(await cards.push()).toEqual({ sent: 0, failed: 0 });
  });

  it.each(PANELS)('%s: Supply360 renames, holds, resumes and closes a survey; cards and mails follow, points stay', async (panel) => {
    const ref = `s360:state-${panel}`;
    const h = await hold(ref, panel, 4);
    const state = async (body: object, code = 200) => (await call('POST', '/projects/state', { projectRef: ref, ...body }).expect(code)).body;
    const status = async (i: number) => (await cardOf(h.ids[i]!))?.status;
    await mail.sendDue(); // earlier tests' mails
    await send(ref, h.ids.slice(0, 3));
    expect((await mail.sendDue()).sent).toBe(3);
    await cards.push();
    await event(h.ids[0]!, 'complete');

    // A new name reaches open cards with no new send; a late repeat of an older call does nothing.
    expect(await state({ state: 'open', name: 'Evening tea', version: 2 })).toMatchObject({ applied: true, state: 'open' });
    expect(await state({ state: 'open', name: 'Too old', version: 1 })).toMatchObject({ applied: false, version: 2 });
    await cards.push();
    expect(await cardOf(h.ids[1]!)).toMatchObject({ name: 'Evening tea', status: 'open', points: 150 });

    // On hold: cards go, the waiting mail stays back, and nothing new is taken.
    await send(ref, [h.ids[3]!], { name: 'Evening tea' });
    expect(await state({ state: 'hold', version: 3 })).toMatchObject({ applied: true, mailsHeld: 1 });
    expect((await mail.sendDue()).sent).toBe(0);
    await cards.push();
    expect(await status(1)).toBe('withdrawn');
    expect(await status(0)).toBe('review');
    expect((await send(ref, [h.ids[1]!], { kind: 'reinvite' })).body).toEqual({ paused: true, results: [] });
    const p = await page(ref);
    expect(p.project).toMatchObject({ state: 'hold', name: 'Evening tea' });
    expect(p.onPanel).toMatchObject({ onPanel: 0, heldMails: 0 });
    await release(ref).expect(409);
    const queue = await request(t.server).get('/api/v1/communications/sending/queue?status=held').set(as('super_admin')).expect(200);
    expect(queue.body.items[0].why.title).toBe('The project is on hold in Supply360');

    // Resumed: both come back.
    expect(await state({ state: 'open', version: 4 })).toMatchObject({ mailsReleased: 1, mailsDropped: 0 });
    expect((await mail.sendDue()).sent).toBe(1);
    await cards.push();
    expect([await status(1), await status(3)]).toEqual(['open', 'open']);

    // Closed for good. A mail the mail server handed back meanwhile is dropped before the next run.
    expect(await state({ state: 'closed', version: 5 })).toMatchObject({ applied: true, state: 'closed' });
    await q(sql`update mail_outbox set status = 'queued' where id in (select d.mail_id from survey_delivery d where d.invitation_id = ${h.ids[3]!})`);
    await q(sql`update survey_delivery set status = 'queued' where invitation_id = ${h.ids[3]!}`);
    expect((await cards.stopMails()).dropped).toBe(1);
    expect(await state({ state: 'open', version: 6 })).toMatchObject({ applied: false, state: 'closed' });
    await cards.push();
    expect(await status(1)).toBe('withdrawn');
    expect((await send(ref, [h.ids[1]!], { kind: 'reinvite' })).body.paused).toBe(true);

    // Members who finished, before or just after the close, still get their points once.
    await event(h.ids[2]!, 'complete');
    await cards.push();
    expect(await status(2)).toBe('review');
    expect(await rewards([h.ids[0]!, h.ids[2]!])).toMatchObject([{ status: 'done', points: 150 }, { status: 'done', points: 150 }]);
    await cards.push();
    expect(await cardOf(h.ids[0]!)).toMatchObject({ status: 'complete', credited: 150 });
    expect(await cardOf(h.ids[2]!)).toMatchObject({ status: 'complete', credited: 150 });
  });

  it('project state: only for the client\'s own projects; a mail-only project is held too', async () => {
    await call('POST', '/projects/state', { projectRef: 's360:nobody', state: 'hold', version: 1 }).expect(404);
    await call('POST', '/projects/state', { projectRef: 's360:nobody', state: 'gone', version: 1 }).expect(400);
    const h = await hold('s360:plain-hold', 'mfr', 1);
    await send('s360:plain-hold', h.ids, { points: null });
    const set = (state: string, version: number) => call('POST', '/projects/state', { projectRef: 's360:plain-hold', state, version }).expect(200);
    expect((await set('hold', 1)).body.mailsHeld).toBe(1);
    // The member's hold ended meanwhile: the mail does not go after the resume.
    await q(sql`update audience_reservation set expires_at = now() - interval '1 day' where id = ${h.reservationId}`);
    expect((await set('open', 2)).body).toMatchObject({ mailsReleased: 0, mailsDropped: 1 });
  });

  it('admins only watch: no route sets members, names or points', async () => {
    const body = { client: client.id, project: 's360:big', ...REASON };
    for (const path of ['choose', 'points']) await request(t.server).post(`/api/v1/supply360-projects/${path}`).set(as('super_admin')).send(body).expect(404);
    await request(t.server).put('/api/v1/supply360-projects/panel').set(as('super_admin')).send(body).expect(404);
  });

  it('a project once limited to chosen members: old mails wait until released, new sends go at once', async () => {
    const h = await hold('s360:old', 't2o', 4);
    await oldChosen('s360:old');
    await mail.sendDue(); // earlier tests' mails
    await send('s360:old', h.ids.slice(0, 2), { points: null });
    expect((await mail.sendDue()).sent).toBe(0);
    expect((await page('s360:old')).onPanel.heldMails).toBe(2);
    const queue = await request(t.server).get('/api/v1/communications/sending/queue?status=held').set(as('super_admin')).expect(200);
    expect(queue.body.items[0].why.title).toBe('Kept back by an old project setting');
    // The new Supply360: only the members it sends to now.
    await send('s360:old', h.ids.slice(2));
    expect((await mail.sendDue()).sent).toBe(h.ids.length - 2);
    expect((await cards.push()).sent).toBe(h.ids.length - 2);
    expect(await cardOf(h.ids[0]!)).toBeUndefined();
    await release('s360:old', 'analyst').expect(403);
    expect((await release('s360:old').expect(200)).body).toEqual({ mailsReleased: 2, mailsDropped: 0 });
    expect((await mail.sendDue()).sent).toBe(2);
    expect((await cards.push()).sent).toBe(2);
    // They were handed over when the project gave 40 points.
    expect(await cardOf(h.ids[0]!)).toMatchObject({ status: 'open', points: 40, name: NAME });
    expect((await page('s360:old')).onPanel.heldMails).toBe(0);
    await release('s360:nobody').expect(404);
  });

  it('Stop all drops held mails too', async () => {
    const h = await hold('s360:stop', 't2o', 2);
    await oldChosen('s360:stop');
    await send('s360:stop', h.ids, { points: null });
    const held = async () => Number((await q<{ n: string }>(sql`select count(*) as n from mail_outbox where status = 'held'`))[0]!.n);
    expect(await held()).toBe(h.ids.length);
    await request(t.server).post('/api/v1/communications/sending/stop-all').set(as('super_admin')).send(REASON).expect(200);
    expect(await held()).toBe(0);
  });
});
