import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signedHeaders } from '@madp/panel-contract';
import { Database } from '../src/db/database.js';
import { SurveyInvites } from '../src/supply360/survey-invites.js';
import { SurveyQuestions } from '../src/supply360/survey-questions.js';
import { signServiceRequest } from '../src/supply360/signature.js';
import { startTestApp } from './helpers.js';

/**
 * Members' questions about a Supply360 survey on T2O, MFR and MHO (Kunal, 29 Dec 2026): a ticket about the member's own
 * Supply360 survey goes to Supply360 without contacts; anyone else's card, or no survey, does not; Supply360's answer
 * is only a draft for a MADP agent, never sent to the member by itself.
 */
let t: Awaited<ReturnType<typeof startTestApp>>;
let questions: SurveyQuestions;
const tok: Record<string, string> = {};
const keys: Record<string, string> = {};
const as = (who: string) => ({ authorization: `Bearer ${tok[who]}` });
const q = async <R extends Record<string, unknown>>(query: ReturnType<typeof sql>) =>
  (await t.app.get(Database).db.execute<R>(query)).rows;
const PANELS = ['t2o', 'mfr', 'mho'];
const SCOPES = ['audience.match', 'reservations.write', 'invitations.authorize', 'participation.write'];
const CALLBACK =
  'https://s360.example.invalid/api/v1/integrations/madp/acme/00000000-0000-4000-8000-000000000001/delivery-events';
const posted: { raw: string; headers: Record<string, string> }[] = [];
let client: { id: string; clientId: string; secret: string };

function call(method: 'POST', path: string, body: unknown) {
  const full = `/api/v1/supply360${path}`;
  const raw = JSON.stringify(body);
  const ts = String(Math.floor(Date.now() / 1000));
  const nonce = randomBytes(12).toString('hex');
  return request(t.server)
    .post(full)
    .set('x-madp-client', client.clientId)
    .set('x-madp-timestamp', ts)
    .set('x-madp-nonce', nonce)
    .set('x-madp-signature', signServiceRequest(client.secret, ts, nonce, method, full, raw))
    .set('content-type', 'application/json')
    .send(raw);
}
function ticket(panel: string, b: Record<string, unknown>) {
  const raw = JSON.stringify(b);
  const full = '/api/v1/support/intake/tickets';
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

/** One member of each panel held and authorised for a project; their panel member id and invitation id. */
async function invited(projectRef: string) {
  const out: Record<string, { member: string; invitationId: string }> = {};
  for (const panel of PANELS) {
    const m = await call('POST', '/match', { projectRef, panels: [panel], limit: 1 }).expect(200);
    const refs = m.body.members.map((x: { ref: string }) => x.ref) as string[];
    const r = await call('POST', '/reservations', {
      projectRef,
      refs,
      expiresAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    }).expect(201);
    const a = await call('POST', '/invitations/authorize', {
      reservationId: r.body.reservationId,
      refs,
    }).expect(200);
    const invitationId = a.body.authorized[0].invitationId as string;
    const [row] = await q<{ member: string }>(sql`
      select sid.source_member_id as member from survey_invitation si
        join panel_membership pm on pm.id = si.panel_membership_id
        join source_identity sid on sid.id = pm.source_identity_id where si.id = ${invitationId}::uuid`);
    out[panel] = { member: row!.member, invitationId };
  }
  return out;
}

beforeAll(async () => {
  t = await startTestApp({ DEMO_POPULATION_SIZE: '150' });
  for (const role of ['super_admin', 'platform_admin'] as const) tok[role] = (await t.adminToken(role)).token;
  for (const panel of PANELS) {
    await request(t.server)
      .post(`/api/v1/connectors/${panel}/import`)
      .set(as('super_admin'))
      .send({ dryRun: false })
      .expect(200);
    const k = await request(t.server)
      .post(`/api/v1/support/config/intake-key/${panel}`)
      .set(as('super_admin'))
      .set('x-madp-brand', 'all')
      .send({ reason: 'connect the panel for tests' })
      .expect(200);
    keys[panel] = k.body.key;
  }
  t.app.get(SurveyInvites).fetchImpl = (async (_url: URL, init: RequestInit) => {
    posted.push({ raw: String(init.body), headers: init.headers as Record<string, string> });
    return new Response('{}', { status: 200 });
  }) as unknown as typeof fetch;
  questions = t.app.get(SurveyQuestions);
  const r = await request(t.server)
    .post('/api/v1/service-clients')
    .set(as('platform_admin'))
    .send({ name: 'Supply360 questions test', scopes: SCOPES, panels: PANELS })
    .expect(201);
  client = { id: r.body.id, clientId: r.body.clientId, secret: r.body.secret };
  await request(t.server)
    .put(`/api/v1/service-clients/${client.id}/delivery`)
    .set(as('platform_admin'))
    .send({ send: true, callbackUrl: CALLBACK })
    .expect(200);
}, 120_000);
afterAll(async () => t?.stop());

describe('survey questions to Supply360', () => {
  let who: Awaited<ReturnType<typeof invited>>;
  const ids: Record<string, string> = {};

  it.each(PANELS)(
    '%s: a question about the member’s own Supply360 survey goes to Supply360, contacts taken out',
    async (panel) => {
      who ??= await invited('s360:questions');
      const m = who[panel]!;
      const r = await ticket(panel, {
        member_id: m.member,
        member_email: `${m.member}@example.invalid`,
        category: 'Surveys',
        survey_ref: m.invitationId,
        message:
          'The survey asks for my car model but I have none. Call me on +91 98765 43210 or asha@example.invalid',
      }).expect(201);
      const [row] = await q<{ id: string; question: string; project_ref: string }>(sql`
      select sq.id, sq.question, sq.project_ref from survey_question sq join support_ticket st on st.id = sq.ticket_id
       where st.ticket_no = ${r.body.ticket_no}`);
      expect(row).toBeDefined();
      expect(row!.project_ref).toBe('s360:questions');
      expect(row!.question).toContain('car model');
      expect(row!.question).not.toMatch(/98765|asha@/);
      ids[panel] = row!.id;
    },
  );

  it('nothing goes for a ticket without a survey, or about a survey that is not the member’s own', async () => {
    const before = (await q(sql`select 1 from survey_question`)).length;
    const a = who.t2o!;
    const b = who.mfr!;
    await ticket('t2o', {
      member_id: a.member,
      member_email: 'x@example.invalid',
      category: 'Points',
      message: 'Where are my points?',
    }).expect(201);
    // Someone else's invitation, and the right invitation on the wrong panel.
    await ticket('t2o', {
      member_id: a.member,
      member_email: 'x@example.invalid',
      category: 'Surveys',
      survey_ref: b.invitationId,
      message: 'Hi',
    }).expect(201);
    await ticket('mho', {
      member_id: a.member,
      member_email: 'x@example.invalid',
      category: 'Surveys',
      survey_ref: a.invitationId,
      message: 'Hi',
    }).expect(201);
    expect(await q(sql`select 1 from survey_question`)).toHaveLength(before);
  });

  it('reports the questions to Supply360, signed, by its invitation id only, once', async () => {
    const r = await questions.report();
    expect(r).toEqual({ reported: 3, failed: 0 });
    const body = JSON.parse(posted.at(-1)!.raw) as { questions: Record<string, string>[] };
    expect(body.questions.map((x) => x.invitationId).sort()).toEqual(
      PANELS.map((p) => who[p]!.invitationId).sort(),
    );
    expect(posted.at(-1)!.headers['x-madp-signature']).toBeTruthy();
    expect(posted.at(-1)!.raw).not.toMatch(/example\.invalid|98765|member/);
    expect(await questions.report()).toEqual({ reported: 0, failed: 0 });
  });

  it('Supply360’s answer is only a draft on the ticket: no message reaches the member until an agent sends it', async () => {
    for (const panel of PANELS) {
      const a = await call('POST', `/questions/${ids[panel]}/answer`, {
        answer: 'Thanks. Please choose "None" for the car model; the client has been told.',
      }).expect(200);
      expect(a.body).toEqual({ questionId: ids[panel], state: 'draft_for_agent' });
      const drafts = await q<{ state: string; body: string }>(sql`
        select d.state, d.body from support_draft d join survey_question sq on sq.draft_id = d.id where sq.id = ${ids[panel]}::uuid`);
      expect(drafts).toEqual([
        { state: 'pending', body: expect.stringContaining('the client has been told') },
      ]);
      const sent = await q(sql`
        select 1 from support_message m join survey_question sq on sq.ticket_id = m.ticket_id
         where sq.id = ${ids[panel]}::uuid and m.sender in ('agent', 'system') and m.body like '%client has been told%'`);
      expect(sent).toHaveLength(0);
    }
    await call('POST', '/questions/00000000-0000-4000-8000-000000000009/answer', {
      answer: 'Hello there',
    }).expect(404);
  });
});
