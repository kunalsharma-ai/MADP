import 'reflect-metadata';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { signedHeaders } from '@madp/panel-contract';
import { startTestApp } from './helpers.js';
import { SupportWorker } from '../src/support/support-worker.js';
import { SupportMailer } from '../src/support/support-mailer.js';
import { Database } from '../src/db/database.js';

/**
 * One support flow for T2O, MFR and MHO (Kunal, 9 Dec 2026): tickets automation hands over show for the team (support
 * bell, alert rules, an alert mail only while Sending control is on), and a reply with a leftover placeholder such as
 * "{oswald}" is refused.
 */
let t: Awaited<ReturnType<typeof startTestApp>>;
let superToken: string;
let worker: SupportWorker;
let mailer: SupportMailer;
let db: Database;
const keys: Record<string, string> = {};
const PREFIX = '/api/v1/support/intake';

function signed(panel: string, path: string, body: unknown) {
  const raw = JSON.stringify(body);
  const full = `${PREFIX}${path}`;
  const h = signedHeaders(keys[panel]!, {
    method: 'POST',
    path: full,
    origin: panel,
    actor: 'panel',
    body: raw,
  });
  let r = request(t.server).post(full);
  for (const [k, v] of Object.entries(h)) r = r.set(k, v);
  return r.set('content-type', 'application/json').send(raw);
}
const admin = {
  get: (p: string, brand = 'all') =>
    request(t.server)
      .get(`/api/v1${p}`)
      .set('authorization', `Bearer ${superToken}`)
      .set('x-madp-brand', brand),
  post: (p: string, body: unknown = {}, brand = 'all') =>
    request(t.server)
      .post(`/api/v1${p}`)
      .set('authorization', `Bearer ${superToken}`)
      .set('x-madp-brand', brand)
      .send(body as object),
  put: (p: string, body: unknown, brand = 'all') =>
    request(t.server)
      .put(`/api/v1${p}`)
      .set('authorization', `Bearer ${superToken}`)
      .set('x-madp-brand', brand)
      .send(body as object),
};
let seq = 0;
/** A ticket automation hands to a person (a side-effect mention on MHO, automation off elsewhere), made live. */
async function handedOver(panel: string, message = 'I had a side effect after the medicine in the study') {
  const m = `demo-f${Date.now().toString(36)}${++seq}`;
  const r = await signed(panel, '/tickets', {
    member_id: m,
    member_email: `${m}@example.invalid`,
    member_first_name: 'Priya',
    category: 'Surveys',
    sub_category: null,
    message,
  }).expect(201);
  await worker.drain();
  await db.pool.query(`update support_ticket set data_mode = 'live' where ticket_no = $1`, [
    r.body.ticket_no,
  ]);
  const row = await db.pool.query('select id, automation_mode from support_ticket where ticket_no = $1', [
    r.body.ticket_no,
  ]);
  return { no: r.body.ticket_no as string, id: Number(row.rows[0].id), mode: row.rows[0].automation_mode };
}

beforeAll(async () => {
  t = await startTestApp();
  superToken = (await t.adminToken('super_admin')).token;
  worker = t.app.get(SupportWorker);
  mailer = t.app.get(SupportMailer);
  db = t.app.get(Database);
  for (const p of ['t2o', 'mfr', 'mho']) {
    const r = await admin
      .post(`/support/config/intake-key/${p}`, { reason: 'connect the panel for tests' })
      .expect(200);
    keys[p] = r.body.key;
  }
}, 120_000);
afterAll(async () => {
  await t?.stop();
});

describe('needs a person', () => {
  it('the support bell lists hand-overs per panel, numbers and categories only', async () => {
    const h = await handedOver('mho');
    expect(h.mode).toBe('HUMAN');
    const r = await admin.get('/support/alerts').expect(200);
    const mho = r.body.panels.find((p: { panel: string }) => p.panel === 'mho');
    expect(mho.needsPerson).toBe(1);
    expect(mho.latest[0]).toMatchObject({ ticketNo: h.no, handoffReason: 'SENSITIVE' });
    expect(JSON.stringify(r.body)).not.toContain('side effect');
    // the panel's own Ticket desk is not connected in tests: unknown, not zero
    expect(mho.deskNew).toBeNull();
    expect(r.body.panels.map((p: { panel: string }) => p.panel).sort()).toEqual(['mfr', 'mho', 't2o']);
    expect(r.body.total).toBeGreaterThanOrEqual(1);
    // the Ticket desk's "Needs a person" list reads the same hand-overs for its brand
    const desk = await admin.get('/support/desk/tickets?view=needs_human', 'mho').expect(200);
    expect(desk.body.rows.map((x: { ticketNo: string }) => x.ticketNo)).toContain(h.no);
    // the headings of the Support inbox sort the whole list
    const nos = async (dir: string) =>
      (await admin.get(`/support/desk/tickets?sort=ticket&dir=${dir}`).expect(200)).body.rows.map(
        (x: { ticketNo: string }) => x.ticketNo,
      ) as string[];
    const up = await nos('asc');
    expect(up.length).toBeGreaterThan(0);
    expect((await nos('desc')).length).toBe(up.length);
    await admin.get('/support/desk/tickets?sort=secret').expect(400);
  });

  it('alert rules can watch waiting and new support tickets', async () => {
    const rule = await admin
      .post('/alert-rules', {
        name: 'MHO tickets waiting',
        panel: 'mho',
        metric: 'tickets_waiting',
        comparator: 'above',
        threshold: 0,
        window: 'hour',
      })
      .expect(201);
    expect(rule.body.current[0]).toMatchObject({ panel: 'mho', firing: true });
    expect(rule.body.current[0].value).toBeGreaterThanOrEqual(1);
    const fresh = await admin
      .post('/alert-rules', {
        name: 'New T2O tickets',
        panel: 't2o',
        metric: 'tickets_new',
        comparator: 'above',
        threshold: 5,
        window: 'day',
      })
      .expect(201);
    expect(fresh.body.current[0]).toMatchObject({ panel: 't2o', value: 0, firing: false });
  });
});

describe('alert mail to the team', () => {
  it("goes only while Sending control is on for the brand, once per ticket, without the member's words", async () => {
    const alert = vi.spyOn(mailer, 'alert').mockResolvedValue(true);
    // first run only sets the starting point: nothing old is mailed
    expect(await worker.runTeamAlerts()).toBe(0);
    await new Promise((r) => setTimeout(r, 20));
    const off = await handedOver('mho');
    expect(await worker.runTeamAlerts()).toBe(0);
    expect(alert).not.toHaveBeenCalled();
    const tags = await db.pool.query('select tags from support_ticket where id = $1', [off.id]);
    expect(tags.rows[0].tags).toContain('team_alerted');

    await db.pool.query(
      `insert into mail_control (scope, live) values ('global', true), ('mho', true)
       on conflict (scope) do update set live = true`,
    );
    const on = await handedOver('mho');
    expect(await worker.runTeamAlerts()).toBe(1);
    expect(alert).toHaveBeenCalledTimes(1);
    const [subject, text] = alert.mock.calls[0]!;
    expect(subject).toContain('need a person');
    expect(text).toContain(on.no);
    expect(text).not.toContain(off.no);
    expect(text).not.toContain('side effect');
    // looked at once
    expect(await worker.runTeamAlerts()).toBe(0);
    expect(alert).toHaveBeenCalledTimes(1);
    // T2O's brand switch is still off
    await admin
      .put('/support/config/switches', {
        scope: 'global',
        enabled: false,
        reason: 'testing the hand-over mail',
      })
      .expect(200);
    await handedOver('t2o', 'how many points do i have');
    expect(await worker.runTeamAlerts()).toBe(0);
    await admin
      .put('/support/config/switches', { scope: 'global', enabled: true, reason: 'back on after the test' })
      .expect(200);
    alert.mockRestore();
  });
});

describe('replies with leftover placeholders', () => {
  it('refuses "Hi {oswald}," in the Support inbox and on the panel Ticket desk; fills {{member_first_name}}', async () => {
    const h = await handedOver('mho');
    const bad = await admin
      .post(`/support/desk/tickets/${h.id}/reply`, { body: 'Hi {oswald},\n\nWe checked it.' })
      .expect(422);
    expect(bad.body.message ?? JSON.stringify(bad.body)).toContain('{oswald}');
    await admin
      .post(`/support/desk/tickets/${h.id}/reply`, { body: 'Hi {{member_first_name}}, we checked it.' })
      .expect(200);
    const d = await admin.get(`/support/desk/tickets/${h.id}`).expect(200);
    expect(d.body.messages.find((x: { sender: string }) => x.sender === 'agent').body).toBe(
      'Hi Priya, we checked it.',
    );
    // the panel's Ticket desk: refused before anything reaches the panel; internal notes may say anything
    const panelBad = await admin
      .post('/panel/tickets/0123456789abcdef01234567/reply', { message: 'Hi {name}, done.' }, 'mho')
      .expect(422);
    expect(JSON.stringify(panelBad.body)).toContain('{name}');
    const note = await admin.post(
      '/panel/tickets/0123456789abcdef01234567/reply',
      { message: 'template uses {name}', internal: true },
      'mho',
    );
    expect(note.status).not.toBe(422);
  });
});

describe('marking a Support inbox ticket solved', () => {
  it('tells the member in their ticket box and queues the e-mail, held while the panel has no mail server on', async () => {
    const h = await handedOver('mho');
    await admin.post(`/support/desk/tickets/${h.id}/resolve`).expect(200);
    const d = await admin.get(`/support/desk/tickets/${h.id}`).expect(200);
    const last = d.body.messages.filter((x: { sender: string }) => x.sender === 'agent').at(-1);
    expect(last.body).toContain('Hi Priya,');
    expect(last.body).toContain(`${h.no} as solved`);
    expect(last.body).not.toMatch(/\{/);
    const out = await db.pool.query(
      `select subject, status from support_email_outbox where ticket_id = $1 order by id desc limit 1`,
      [h.id],
    );
    expect(out.rows[0].subject).toContain('solved');
    expect(await mailer.sendOutbox()).toMatchObject({ sent: 0 });
    const held = await db.pool.query(
      `select status, last_error from support_email_outbox where ticket_id = $1 order by id desc limit 1`,
      [h.id],
    );
    expect(held.rows[0]).toMatchObject({
      status: 'HELD',
      last_error: 'E-mail sending is off for this panel (Support settings)',
    });
    // solving twice adds nothing
    await admin.post(`/support/desk/tickets/${h.id}/resolve`).expect(200);
    const n = await db.pool.query(
      `select count(*)::int n from support_message where ticket_id = $1 and body like '%as solved%'`,
      [h.id],
    );
    expect(n.rows[0].n).toBe(1);
  });
});
