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
 * Supply360 surveys on the panels' Surveys page (contract 1.15.0, admin.partner_surveys), for T2O, MFR and MHO: off by
 * default, everyone or chosen members only, the member's own link, outcomes, and points only after an admin approves
 * them. The stand-in panel follows the panels' own rules (app/admin/partnerSurveys.js in each panel repository).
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
  const m = await call('POST', '/match', { projectRef, panels: [panel], limit }).expect(200);
  const refs = m.body.members.map((x: { ref: string }) => x.ref) as string[];
  const r = await call('POST', '/reservations', { projectRef, refs, expiresAt: new Date(Date.now() + 10 * 86_400_000).toISOString() }).expect(201);
  const a = await call('POST', '/invitations/authorize', { reservationId: r.body.reservationId, refs }).expect(200);
  return { reservationId: r.body.reservationId as string, ids: a.body.authorized.map((x: { invitationId: string }) => x.invitationId) as string[] };
}
const send = (projectRef: string, ids: string[], kind = 'invitation') =>
  call('POST', '/invitations/send', { projectRef, survey: { loiMinutes: 12 }, deliveries: ids.map((invitationId) => ({ invitationId, kind, channel: 'email', link: link(invitationId) })) }).expect(200);
const event = (invitationId: string, name: string) =>
  call('POST', '/participation/events', { events: [{ eventId: `s360-${name}-${invitationId}`, invitationId, event: name, occurredAt: new Date().toISOString() }] }).expect(200);
const settings = (project: string, more: object = {}, who = 'super_admin') =>
  request(t.server)
    .put('/api/v1/supply360-projects/panel')
    .set(as(who))
    .send({ client: client.id, project, name: 'Morning coffee habits', minutes: null, points: 150, live: true, audience: 'all', ...REASON, ...more });
const post = (path: string, project: string, body: object, who = 'super_admin') =>
  request(t.server).post(`/api/v1/supply360-projects/${path}`).set(as(who)).send({ client: client.id, project, ...body });
const page = async (project: string, more = '') =>
  (await request(t.server).get(`/api/v1/supply360-projects/members?client=${client.id}&project=${encodeURIComponent(project)}${more}`).set(as('super_admin')).expect(200)).body;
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
  await q(sql`update service_client set data_mode = 'live' where id = ${client.id}`);
  await q(sql`update panel_membership set data_mode = 'live'`);
  for (const p of PANELS) offer(p, true);
}, 180_000);
afterAll(async () => {
  await t?.stop();
  panelServer?.close();
});

describe('Supply360 surveys on the Surveys page', () => {
  it('without panel settings nothing changes: mails go, nothing reaches a panel', async () => {
    const h = await hold('s360:plain', 't2o', 3);
    const r = await send('s360:plain', h.ids);
    expect(r.body.results.every((x: { status: string }) => x.status === 'queued')).toBe(true);
    const before = mailed.length;
    expect((await mail.sendDue()).sent).toBe(h.ids.length);
    expect(mailed.length - before).toBe(h.ids.length);
    expect(await cards.push()).toEqual({ sent: 0, failed: 0 });
    expect(calls).toBe(0);
    const p = await page('s360:plain');
    expect(p.onPanel).toBeNull();
    // Links are kept encrypted.
    const [c] = await q<{ link_enc: string }>(sql`select link_enc from survey_card where invitation_id = ${h.ids[0]!}`);
    expect(c!.link_enc).not.toContain('s360.example');
    // Saved but not switched on: still nothing.
    await settings('s360:plain', { live: false }).expect(200);
    expect(await cards.push()).toEqual({ sent: 0, failed: 0 });
    // Switched on later: the members who already have the mail get the card too.
    await settings('s360:plain').expect(200);
    expect(await cards.push()).toEqual({ sent: h.ids.length, failed: 0 });
    expect(await cards.push()).toEqual({ sent: 0, failed: 0 });
    await settings('s360:plain', { live: false }).expect(200);
    await cards.push();
    expect((await cardOf(h.ids[0]!))!.status).toBe('withdrawn');
  });

  it.each(PANELS)('%s: only chosen members get the card and the mail; outcomes and points', async (panel) => {
    const ref = `s360:cards-${panel}`;
    const h = await hold(ref, panel, 6);
    expect(h.ids.length).toBeGreaterThanOrEqual(5);
    const m = await Promise.all(h.ids.map(memberOf));
    await post('choose', ref, { chosen: true, members: [m[0]] }).expect(409); // settings first
    await settings(ref, { audience: 'chosen' }).expect(200);
    expect((await post('choose', ref, { chosen: true, members: [m[0]] }).expect(200)).body).toMatchObject({ changed: 1 });

    const before = mailed.length;
    const r = await send(ref, h.ids);
    expect(r.body.results.every((x: { status: string }) => x.status === 'queued')).toBe(true);
    expect((await mail.sendDue()).sent).toBe(1);
    expect(await cards.push()).toEqual({ sent: 1, failed: 0 });
    const own = (await cardOf(h.ids[0]!))!;
    expect(own).toMatchObject({ name: 'Morning coffee habits', link: link(h.ids[0]!), minutes: 12, points: 150, status: 'open' });
    const [src] = await q<{ id: string }>(sql`select si.source_member_id as id from source_identity si join panel_membership pm on pm.source_identity_id = si.id where pm.id = ${m[0]!}`);
    expect(own.memberId).toBe(src!.id);
    expect(await cardOf(h.ids[1]!)).toBeUndefined();
    let list = await page(ref);
    expect(list.onPanel).toMatchObject({ live: true, audience: 'chosen', chosen: 1, onPanel: 1, pointsWaiting: 0, unsupported: [] });
    expect(list.items.find((x: { memberId: string }) => x.memberId === m[1])).toMatchObject({ status: 'waiting', reason: 'not_chosen', card: { chosen: false, state: null } });
    // A held member gets no reminder either.
    expect((await send(ref, [h.ids[1]!], 'reminder')).body.results[0].reason).toBe('not_invited_yet');
    await t.app.get(SurveyInvites).syncStatuses();
    expect((await page(ref)).project.counts).toMatchObject({ invited: 1, waiting: h.ids.length - 1 });

    // "The next 3": their mails go and their cards show. Taking one back holds the mail again.
    expect((await post('choose', ref, { chosen: true, count: 3 }).expect(200)).body).toMatchObject({ changed: 3, mailsReleased: 3 });
    const picked = (await page(ref, '&card=chosen')).items.map((x: { memberId: string }) => x.memberId) as string[];
    expect(picked).toHaveLength(4);
    const back = m.find((x) => x !== m[0] && picked.includes(x))!;
    expect((await post('choose', ref, { chosen: false, members: [back] }).expect(200)).body).toMatchObject({ changed: 1, mailsHeld: 1 });
    expect((await mail.sendDue()).sent).toBe(2);
    await cards.push();
    expect((await page(ref)).onPanel.onPanel).toBe(3);
    // Everyone: the rest go too.
    await settings(ref, { audience: 'all' }).expect(200);
    expect((await mail.sendDue()).sent).toBe(h.ids.length - 3);
    expect(mailed.length - before).toBe(h.ids.length);
    await cards.push();
    expect((await page(ref)).onPanel.onPanel).toBe(h.ids.length);

    // Supply360 reports how it went.
    await event(h.ids[0]!, 'click');
    await event(h.ids[1]!, 'complete');
    await event(h.ids[2]!, 'terminate');
    await event(h.ids[3]!, 'quota_full');
    await event(h.ids[4]!, 'complete');
    await cards.push();
    expect((await cardOf(h.ids[0]!))!.status).toBe('started');
    expect((await cardOf(h.ids[1]!))).toMatchObject({ status: 'review', credited: 0 });
    expect((await cardOf(h.ids[2]!))!.status).toBe('terminate');
    expect((await cardOf(h.ids[3]!))!.status).toBe('overquota');
    list = await page(ref, '&card=points');
    expect(list.total).toBe(2);
    expect(list.onPanel.pointsWaiting).toBe(2);

    // Points changed after the member finished: they get what they were shown. Only a complete can be approved.
    await settings(ref, { points: 10 }).expect(200);
    await post('points', ref, { members: [m[1]], decision: 'approve', ...REASON }, 'platform_admin').expect(403);
    await post('points', ref, { members: [m[0], m[2]], decision: 'approve', ...REASON }).expect(409);
    expect((await post('points', ref, { members: [m[1], m[2]], decision: 'approve', ...REASON }).expect(200)).body).toEqual({ decided: 1, skipped: 1, points: 150 });
    await post('points', ref, { members: [m[1]], decision: 'approve', ...REASON }).expect(409);
    await post('points', ref, { members: [m[4]], decision: 'reject', ...REASON }).expect(200);
    await cards.push();
    await cards.push();
    expect((await cardOf(h.ids[1]!))).toMatchObject({ status: 'complete', points: 150, credited: 150 });
    expect((await cardOf(h.ids[4]!))).toMatchObject({ status: 'rejected', credited: 0 });
    const [a] = await q<{ metadata: { points: number }; reason: string }>(sql`select metadata, reason from audit_event where action = 'supply360.points_approve' order by id desc limit 1`);
    expect(a).toMatchObject({ metadata: { points: 150, members: 1 }, reason: REASON.reason });

    // The hold is released: open cards go away, finished ones stay.
    await call('DELETE', `/reservations/${h.reservationId}`).expect(200);
    await cards.push();
    expect((await cardOf(h.ids[0]!))!.status).toBe('withdrawn');
    expect((await cardOf(h.ids[1]!))!.status).toBe('complete');
  });

  it('a panel that is down is tried again; one without the new version says so', async () => {
    const h = await hold('s360:down', 'mfr', 2);
    await settings('s360:down').expect(200);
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
    await settings('s360:down', { name: 'A new name' }).expect(200);
    const from = calls;
    expect((await cards.push()).failed).toBe(h.ids.length);
    expect(calls).toBe(from);
    const p = await page('s360:down');
    expect(p.onPanel.unsupported).toEqual(['mfr']);
    expect(p.items[0].card.error).toMatch(/new version/);
    offer('mfr', true);
    mail.clock = clock;
  });

  it('large points need a second admin, and only admins of the console may change anything', async () => {
    const h = await hold('s360:big', 'mho', 1);
    await settings('s360:big', { points: 60_000 }).expect(200);
    await send('s360:big', h.ids);
    await cards.push();
    await event(h.ids[0]!, 'complete');
    const members = [await memberOf(h.ids[0]!)];
    await post('points', 's360:big', { members, decision: 'approve', ...REASON }).expect(403);
    await post('points', 's360:big', { members, decision: 'approve', ...REASON }, 'second').expect(200);
    await settings('s360:big', {}, 'analyst').expect(403);
    await post('choose', 's360:big', { chosen: true, members }, 'analyst').expect(403);
    await settings('s360:nobody').expect(404);
    await settings('s360:big', { points: -1 }).expect(400);
  });

  it('Stop all drops held mails too', async () => {
    const h = await hold('s360:stop', 't2o', 2);
    await settings('s360:stop', { audience: 'chosen' }).expect(200);
    await send('s360:stop', h.ids);
    const held = async () => Number((await q<{ n: string }>(sql`select count(*) as n from mail_outbox where status = 'held'`))[0]!.n);
    expect(await held()).toBe(h.ids.length);
    const queue = await request(t.server).get('/api/v1/communications/sending/queue?status=held').set(as('super_admin')).expect(200);
    expect(queue.body.items[0].why.title).toBe('Waits until you choose the member');
    await request(t.server).post('/api/v1/communications/sending/stop-all').set(as('super_admin')).send(REASON).expect(200);
    expect(await held()).toBe(0);
  });
});
