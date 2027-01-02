import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import type { Transporter } from 'nodemailer';
import { FieldCrypto, maskEmail } from '../src/crypto/field-crypto.js';
import { ConnectParentInvites } from '../src/connect/connect-parents.service.js';
import { Database } from '../src/db/database.js';
import { SentMails } from '../src/engagement/sent-mails.service.js';
import { MailSender } from '../src/engagement/mail-sender.js';
import { FamilyService } from '../src/family/family.service.js';
import { PanelAdminService } from '../src/panel-admin/panel-admin.service.js';
import { SurveyCards } from '../src/supply360/survey-cards.js';
import { signServiceRequest } from '../src/supply360/signature.js';
import { startTestApp } from './helpers.js';

/**
 * Parents and teens as audiences of their own (2 Jan 2027), on T2O, MFR and MHO: who is listed, the parent's own yes,
 * counts, match and holds for Supply360, the admin's approval of a teen survey, invitation, reminder and reinvite for
 * both, the parent's links, device filters, and that a parent is never counted as a member.
 */
let t: Awaited<ReturnType<typeof startTestApp>>;
let mail: MailSender;
let family: FamilyService;
let crypto: FieldCrypto;
const tok: Record<string, string> = {};
const PANELS = ['t2o', 'mfr', 'mho'] as const;
const REASON = { reason: 'Testing parents and teens' };
const CALLBACK = 'https://s360.example.invalid/api/v1/delivery-events';
const q = async <R extends Record<string, unknown>>(query: ReturnType<typeof sql>) =>
  (await t.app.get(Database).db.execute<R>(query)).rows;
const api = (method: 'get' | 'post' | 'put', path: string, who = 'super_admin', brand = 'all') =>
  request(t.server)
    [method](`/api/v1${path}`)
    .set({ authorization: `Bearer ${tok[who]}`, 'x-madp-brand': brand });
const sent: { to: string; subject: string; html: string; text: string; headers?: Record<string, string> }[] =
  [];
let client: { id: string; clientId: string; secret: string };

function call(path: string, body: unknown, key?: string) {
  const full = `/api/v1/supply360${path}`;
  const raw = JSON.stringify(body);
  const ts = String(Math.floor(Date.now() / 1000));
  const nonce = randomBytes(12).toString('hex');
  let r = request(t.server)
    .post(full)
    .set('x-madp-client', client.clientId)
    .set('x-madp-timestamp', ts)
    .set('x-madp-nonce', nonce)
    .set('x-madp-signature', signServiceRequest(client.secret, ts, nonce, 'POST', full, raw))
    .set('content-type', 'application/json');
  if (key) r = r.set('idempotency-key', key);
  return r.send(raw);
}
const link = (id: string) => `https://s360.example.invalid/i/${id}`;
const sendBody = (
  projectRef: string,
  ids: string[],
  kind = 'invitation',
  points: number | undefined = 50,
) => ({
  projectRef,
  survey: { loiMinutes: 8, name: 'After-school habits' },
  deliveries: ids.map((invitationId) => ({
    invitationId,
    kind,
    channel: 'email',
    link: link(invitationId),
    ...(points === undefined ? {} : { points }),
  })),
});
const reasons = (r: { body: { results: { reason?: string }[] } }) => [
  ...new Set(r.body.results.map((x) => x.reason ?? 'queued')),
];
async function hold(projectRef: string, audience: string, more: object = {}) {
  const m = await call('/match', { projectRef, audience, limit: 500, ...more }).expect(200);
  const refs = m.body.members.map((x: { ref: string }) => x.ref) as string[];
  const r = await call('/reservations', {
    projectRef,
    audience,
    refs,
    expiresAt: new Date(Date.now() + 10 * 86_400_000).toISOString(),
  }).expect(201);
  const a = await call('/invitations/authorize', { reservationId: r.body.reservationId, refs }).expect(200);
  return {
    match: m.body,
    reserve: r.body,
    refs,
    refused: a.body.refused as { reason: string }[],
    ids: a.body.authorized.map((x: { invitationId: string }) => x.invitationId) as string[],
  };
}
const tokenOf = (html: string) => decodeURIComponent(/parent-surveys\?t=([^"&<\s]+)/.exec(html)![1]!);
let base = 0;
const at = (days: number) => void (mail.clock = () => new Date(base + days * 86_400_000));
const live = (on = true) =>
  Promise.all(
    ['panel_membership', 'guardian', 'consent_record', 'teen_survey_review'].map((table) =>
      q(sql`update ${sql.raw(table)} set data_mode = ${on ? 'live' : 'demo'}`),
    ),
  ).then(() => q(sql`update service_client set data_mode = ${on ? 'live' : 'demo'}`));

beforeAll(async () => {
  t = await startTestApp({ DEMO_POPULATION_SIZE: '400' });
  for (const role of ['super_admin', 'platform_admin', 'analyst', 'teen_safeguarding'] as const)
    tok[role] = (await t.adminToken(role)).token;
  for (const panel of PANELS)
    await api('post', `/connectors/${panel}/import`).send({ dryRun: false }).expect(200);
  // The DEMO population has teens on T2O only; the other two panels get theirs here.
  crypto = t.app.get(FieldCrypto);
  for (const panel of ['mfr', 'mho']) {
    const some = await q<{ person: string; identity: string }>(sql`
      select pm.master_person_id as person, pm.source_identity_id as identity from panel_membership pm where pm.panel = ${panel} and pm.status = 'active'
        and (select count(*) from panel_membership x where x.master_person_id = pm.master_person_id) = 1 order by pm.id limit 20`);
    for (const [i, x] of some.entries()) {
      await q(
        sql`update category_membership set is_minor = true, category = 'teen' where master_person_id = ${x.person} and id = (select id from category_membership where master_person_id = ${x.person} limit 1)`,
      );
      await q(
        sql`update source_identity set date_of_birth_enc = ${crypto.encrypt(`${new Date().getUTCFullYear() - 14 - (i % 4)}-01-01`)} where id = ${x.identity}`,
      );
      await q(
        sql`insert into consent_record (data_mode, master_person_id, panel, purpose, status, evidence) values ('demo', ${x.person}, ${panel}, 'guardian_consent', 'granted', '{}')`,
      );
    }
  }
  mail = t.app.get(MailSender);
  family = t.app.get(FamilyService);
  mail.transportOverride = {
    sendMail: async (m: (typeof sent)[number]) => (sent.push(m), { messageId: 'x' }),
  } as unknown as Transporter;
  await q(sql`update brand_setting set support_email = 'support@' || panel || '.example.invalid'`);
  await q(sql`update source_identity set timezone = 'UTC'`);
  base = new Date(`${new Date().toISOString().slice(0, 10)}T12:00:00Z`).getTime();
  if (base < Date.now()) base += 86_400_000;
  at(0);
  const c = await api('post', '/service-clients', 'platform_admin')
    .send({
      name: 'Supply360 family test',
      scopes: [
        'audience.counts',
        'audience.match',
        'reservations.write',
        'invitations.authorize',
        'consent.check',
        'participation.write',
      ],
      panels: PANELS,
    })
    .expect(201);
  client = { id: c.body.id, clientId: c.body.clientId, secret: c.body.secret };
  await api('put', `/service-clients/${client.id}/delivery`, 'platform_admin')
    .send({ send: true, callbackUrl: CALLBACK })
    .expect(200);
}, 180_000);
afterAll(async () => t?.stop());

describe('the lists', () => {
  it('lists one labelled DEMO parent per permission on every panel, and no parent as a member', async () => {
    const before = await api('get', '/panellists/summary').expect(200);
    const counts = await api('post', '/audience/counts').send({}).expect(200);
    const r = await api('post', '/family/refresh').send({}).expect(200);
    expect(r.body.panels.map((p: { panel: string; error: string | null }) => [p.panel, p.error])).toEqual(
      expect.arrayContaining(PANELS.map((p) => [p, null])),
    );
    const v = await api('get', '/family/parents').expect(200);
    expect(v.body.dataMode).toBe('demo');
    for (const p of PANELS)
      expect(v.body.items.filter((x: { panel: string }) => x.panel === p).length).toBeGreaterThan(0);
    for (const x of v.body.items) {
      expect(x).toMatchObject({ answer: 'not_asked', ownAccount: false, sent: 0, opened: 0, completed: 0 });
      expect(x.email).toMatch(/^demo-parent-.*@example\.invalid$/);
      expect(x.teens.length).toBeGreaterThan(0);
      for (const c of x.teens)
        (expect(c.age).toBeGreaterThanOrEqual(13), expect(c.age).toBeLessThanOrEqual(17));
    }
    const teens = await api('get', '/family/teens').expect(200);
    expect(teens.body.items.length).toBe(v.body.items.flatMap((x: { teens: unknown[] }) => x.teens).length);
    expect(teens.body.items[0]).toMatchObject({ stopped: false, sent: 0 });

    expect((await api('get', '/panellists/summary').expect(200)).body).toEqual(before.body);
    const after = await api('post', '/audience/counts').send({}).expect(200);
    expect(after.body).toMatchObject({
      uniquePeople: counts.body.uniquePeople,
      panelMemberships: counts.body.panelMemberships,
    });
  });

  it('counts parents for the dashboard with the same numbers as the list, per panel and together', async () => {
    const all = (await api('get', '/family/parents').expect(200)).body;
    const sum = (await api('get', '/family/summary').expect(200)).body;
    expect(sum).toMatchObject({ dataMode: 'demo', parents: all.items.length, counts: all.counts });
    expect(sum.byPanel.map((x: { panel: string }) => x.panel).sort()).toEqual([...PANELS].sort());
    expect(sum.weekly).toHaveLength(12);
    expect(JSON.stringify(sum)).not.toContain('example.invalid');
    for (const p of PANELS) {
      const one = (await api('get', '/family/summary', 'super_admin', p).expect(200)).body;
      const n = all.items.filter((x: { panel: string }) => x.panel === p).length;
      expect(one).toMatchObject({ parents: n, byPanel: [{ panel: p, parents: n }] });
    }
    await api('get', '/family/summary', 'analyst').expect(403);
  });

  it('is the same after a second refresh, and hides names without the right to see them', async () => {
    const one = await q(sql`select id, panel_membership_id from guardian order by id`);
    await family.sync('t2o');
    await family.sync('mho');
    expect(await q(sql`select id, panel_membership_id from guardian order by id`)).toEqual(one);
    await api('get', '/family/parents', 'analyst').expect(403);
    const v = await api('get', '/family/parents', 'teen_safeguarding', 'mfr').expect(200);
    expect(new Set(v.body.items.map((x: { panel: string }) => x.panel))).toEqual(new Set(['mfr']));
    if (!v.body.namesShown) expect(v.body.items[0]).toMatchObject({ name: null, email: null });
  });

  it('reads the real list page by page, keeps what it had when a page fails, and forgets a parent whose permission ended', async () => {
    const teen = await q<{
      member: string;
      m: string;
    }>(sql`select si.source_member_id as member, pm.id as m from guardian_teen gt join panel_membership pm on pm.id = gt.teen_membership_id
        join source_identity si on si.id = pm.source_identity_id where pm.panel = 'mho' and gt.active limit 2`);
    const adult = (
      await q<{
        member: string;
        m: string;
      }>(sql`select si.source_member_id as member, pm.id as m from panel_membership pm join source_identity si on si.id = pm.source_identity_id
        where pm.panel = 'mho' and pm.status = 'active' and not exists (select 1 from category_membership c where c.master_person_id = pm.master_person_id and c.is_minor) limit 1`)
    )[0]!;
    const saved = await q(
      sql`select id, active, panel_membership_id from guardian where panel = 'mho' order by id`,
    );
    const panel = t.app.get(PanelAdminService);
    const offers = vi.spyOn(panel, 'offers').mockReturnValue(true);
    const mode = vi
      .spyOn(family as unknown as { mode: (p: string) => string }, 'mode')
      .mockReturnValue('live');
    await live();
    await q(sql`update source_identity set data_mode = 'live'`);
    const row = (teenId: string, email: string, memberId: string | null) => ({
      teenId,
      email,
      memberId,
      relation: 'mother',
      firstName: 'Nina',
      lastName: 'Kaur',
      country: 'India',
      timezone: 'Asia/Kolkata',
      permissionAt: null,
    });
    const call1 = vi.spyOn(panel, 'call').mockRejectedValue(new Error('down'));
    await expect(family.sync('mho')).rejects.toThrow();
    expect(
      await q(sql`select id, active, panel_membership_id from guardian where panel = 'mho' order by id`),
    ).toEqual(saved);

    call1.mockResolvedValue({
      total: 2,
      items: [
        row(teen[0]!.member, 'nina@example.invalid', adult.member),
        row(teen[1]!.member, 'other@example.invalid', null),
      ],
    });
    const res = await family.sync('mho');
    expect(res).toMatchObject({ parents: 2, teens: 2 });
    const now = await q<{ panel_membership_id: string; own_account: boolean; country: string }>(sql`
      select g.panel_membership_id, g.own_account, si.country from guardian g join panel_membership pm on pm.id = g.panel_membership_id
      join source_identity si on si.id = pm.source_identity_id where g.panel = 'mho' and g.active order by g.own_account desc`);
    expect(now[0]).toMatchObject({ panel_membership_id: adult.m, own_account: true });
    expect(now[1]).toMatchObject({ own_account: false, country: 'in' });
    // Nobody who left the list keeps a name or an address.
    expect(
      await q(sql`select 1 from guardian g join panel_membership pm on pm.id = g.panel_membership_id join source_identity si on si.id = pm.source_identity_id
        where g.panel = 'mho' and not g.active and not g.own_account and (si.email_enc is not null or si.first_name_enc is not null)`),
    ).toHaveLength(0);
    offers.mockRestore();
    mode.mockRestore();
    call1.mockRestore();
    await live(false);
    await q(sql`update source_identity set data_mode = 'demo'`);
    await family.sync('mho');
  });
});

describe('the answer a parent gave on the consent page', () => {
  it('is kept without a mail, on every panel; the newest word counts and nothing unclear does', async () => {
    const panel = t.app.get(PanelAdminService);
    const offers = vi.spyOn(panel, 'offers').mockReturnValue(true);
    const modes = [
      vi.spyOn(family, 'dataMode').mockReturnValue('live'),
      vi.spyOn(family as unknown as { mode: (p: string) => string }, 'mode').mockReturnValue('live'),
    ];
    const call1 = vi.spyOn(panel, 'call');
    await live();
    await q(sql`update source_identity set data_mode = 'live'`);
    const answerOf = async (p: string, email: string) => {
      const hash = crypto.emailHash(email);
      return (
        await q<{ status: string; source: string }>(sql`
        select cr.status::text as status, cr.evidence->>'source' as source from guardian g join panel_membership pm on pm.id = g.panel_membership_id
        join consent_record cr on cr.master_person_id = pm.master_person_id and cr.panel = g.panel and cr.purpose = 'parent_surveys'
        where g.panel = ${p} and g.email_hash = ${hash}`)
      )[0];
    };
    for (const p of PANELS) {
      const teens = await q<{ member: string }>(sql`select si.source_member_id as member from guardian_teen gt
        join panel_membership pm on pm.id = gt.teen_membership_id join source_identity si on si.id = pm.source_identity_id
        where pm.panel = ${p} and gt.active order by pm.id limit 5`);
      const sync = (answers: unknown[]) => {
        const items = teens.map((x, i) => ({
          teenId: x.member,
          // The first two teens have the same parent.
          email: `own${Math.max(i, 1)}.${p}@example.invalid`,
          memberId: null,
          relation: 'mother',
          firstName: 'Nina',
          lastName: 'Kaur',
          country: 'IN',
          timezone: 'UTC',
          permissionAt: null,
          ...(answers[i] === undefined ? {} : { surveys: answers[i] }),
        }));
        call1.mockResolvedValue({ total: items.length, items });
        return family.sync(p);
      };
      expect(teens.length).toBeGreaterThanOrEqual(4);
      const day = (d: number) => `2026-12-${String(d).padStart(2, '0')}T10:00:00.000Z`;
      await sync([
        { answer: 'no', at: day(1) },
        { answer: 'yes', at: day(2) },
        { answer: 'no', at: day(2) },
        { answer: 'maybe', at: day(2) },
      ]);
      const [yes, no, unclear, open] = [1, 2, 3, 4].map((i) => `own${i}.${p}@example.invalid`) as [
        string,
        string,
        string,
        string,
      ];
      expect(await answerOf(p, yes)).toEqual({ status: 'granted', source: 'panel_consent_page' });
      expect(await answerOf(p, no)).toMatchObject({ status: 'denied' });
      expect(await answerOf(p, unclear)).toBeUndefined();
      expect(await answerOf(p, open)).toBeUndefined();

      // Nobody who answered is asked again: only those who did not.
      const dry = await api('post', '/family/parents/ask', 'super_admin', p).send({}).expect(200);
      expect(dry.body.skipped.answered).toBe(2);
      const list = await api('get', '/family/parents', 'super_admin', p).expect(200);
      expect(list.body.counts).toEqual({ yes: 1, no: 1, waiting: 0, not_asked: teens.length - 3 });

      // The team stops one later: the older yes from the panel never brings it back.
      const row = list.body.items.find((x: { answer: string }) => x.answer === 'yes');
      await family.stop(row.id, [p], 'Parent called', {
        id: '00000000-0000-0000-0000-000000000004',
        ip: null,
      });
      await sync([undefined, { answer: 'yes', at: day(2) }, { answer: 'no', at: day(2) }]);
      expect(await answerOf(p, yes)).toMatchObject({ status: 'withdrawn', source: 'madp_admin' });
    }
    for (const s of [offers, call1, ...modes]) s.mockRestore();
    await live(false);
    await q(sql`update source_identity set data_mode = 'demo'`);
    await q(sql`delete from consent_record where purpose = 'parent_surveys'`);
    for (const p of PANELS) await family.sync(p);
  });
});

describe('the question to parents', () => {
  it('asks nobody on DEMO or while mails are off, and needs a reason', async () => {
    const dry = await api('post', '/family/parents/ask').send({}).expect(200);
    expect(dry.body).toMatchObject({ dryRun: true, asked: 0 });
    expect(Object.keys(dry.body.skipped)).toEqual(['demo']);
    await api('post', '/family/parents/ask').send({ dryRun: false }).expect(400);
    await api('post', '/family/parents/ask', 'teen_safeguarding').send({}).expect(403);
    const p = await api('get', '/family/parents/mail-preview', 'super_admin', 'mho').expect(200);
    expect(p.body.subject).toContain('surveys too');
  });

  it('mails once, waits a week, stops after three, and the link records yes or no', async () => {
    vi.spyOn(family, 'dataMode').mockReturnValue('live');
    vi.spyOn(family as unknown as { mode: (p: string) => string }, 'mode').mockReturnValue('live');
    await live();
    const off = await api('post', '/family/parents/ask')
      .send({ dryRun: false, ...REASON })
      .expect(200);
    expect(off.body.asked).toBe(0);
    expect(Object.keys(off.body.skipped)).toEqual(['sending_off']);
    await api('put', '/communications/sending/live')
      .send({ live: true, ...REASON })
      .expect(200);
    await api('put', '/communications/sending/supply360')
      .send({ live: true, ...REASON })
      .expect(200);
    for (const p of PANELS)
      await api('put', `/communications/sending/panels/${p}`)
        .send({ live: true, ...REASON })
        .expect(200);
    const all = (await q(sql`select id from guardian where active`)).length;
    expect((await api('post', '/family/parents/ask').send({}).expect(200)).body.asked).toBe(all);
    expect(
      (
        await api('post', '/family/parents/ask')
          .send({ dryRun: false, ...REASON })
          .expect(200)
      ).body,
    ).toMatchObject({ asked: all, skipped: {} });
    expect(
      (
        await api('post', '/family/parents/ask')
          .send({ dryRun: false, ...REASON })
          .expect(200)
      ).body,
    ).toMatchObject({ asked: 0, skipped: { too_soon: all } });
    for (let i = 0; i < 20 && (await mail.sendDue()).sent; i++);
    expect(sent.length).toBe(all);
    expect(sent[0]!.subject).toMatch(/Would you like .+ surveys too\?/);
    expect(sent[0]!.headers!['List-Unsubscribe']).toContain('/mail/parent-surveys?t=');

    const path = (html: string) => `/api/v1/mail/parent-surveys?t=${encodeURIComponent(tokenOf(html))}`;
    const open = await request(t.server).get(path(sent[0]!.html)).expect(200);
    expect(open.text).toContain('Would you like surveys too?');
    // No invitation to become a member before the parent's own yes.
    expect(open.text).not.toContain('Create your free account');
    expect(sent[0]!.html).not.toMatch(/Create your free account|points/i);
    expect(await q(sql`select 1 from consent_record where purpose = 'parent_surveys'`)).toHaveLength(0);
    for (const [i, m] of sent.entries()) {
      const yes = i !== 1 && i % 7 !== 2;
      // One in seven says no; one answers with the mail app's one-click button, which always means no.
      if (i === 1)
        await request(t.server)
          .post(path(m.html))
          .type('form')
          .send({ 'List-Unsubscribe': 'One-Click' })
          .expect(200);
      else {
        const done = await request(t.server)
          .post(path(m.html))
          .type('form')
          .send({ a: yes ? 'yes' : 'no' })
          .expect(200);
        expect(done.text.includes('Create your free account')).toBe(yes);
      }
    }
    await request(t.server)
      .post('/api/v1/mail/parent-surveys?t=p.00000000-0000-4000-8000-000000000000.abcdefghijklmnopqrstuvwxyz')
      .type('form')
      .send({ a: 'yes' })
      .expect(404);
    at(8);
    expect((await api('post', '/family/parents/ask').send({}).expect(200)).body).toMatchObject({
      asked: 0,
      skipped: { answered: all },
    });
    at(0);
    const v = await api('get', '/family/parents').expect(200);
    expect(v.body.counts.yes + v.body.counts.no).toBe(all);
    expect(v.body.counts.no).toBeGreaterThan(0);
    sent.length = 0;
  });
});

describe('picking parents and asking new ones by itself', () => {
  const asked = async (body: object, brand = 'all') =>
    (await api('post', '/family/parents/ask', 'super_admin', brand).send(body).expect(200)).body;
  const auto = (panel: string, live: boolean, who = 'super_admin') =>
    api('put', '/family/parents/auto', who).send({ panel, live, ...REASON });

  it('asks only the ticked parents, or those of a panel, country or answer', async () => {
    await q(sql`create table family_keep as select * from consent_record where purpose = 'parent_surveys'`);
    await q(sql`delete from consent_record where purpose = 'parent_surveys'`);
    await q(sql`update guardian set asked_count = 0, last_asked_at = null`);
    const items = (await api('get', '/family/parents').expect(200)).body.items as {
      id: string;
      panel: string;
      country: string | null;
      member: boolean;
    }[];
    const total = (await asked({})).asked;
    expect(total).toBe(items.length);
    for (const p of PANELS)
      expect((await asked({ panel: p })).asked).toBe(items.filter((x) => x.panel === p).length);
    const codes = [...new Set(items.map((x) => x.country?.toLowerCase() ?? 'none'))];
    let sum = 0;
    for (const c of codes) sum += (await asked({ countries: [c] })).asked;
    expect(sum).toBe(total);
    expect((await asked({ countries: codes })).asked).toBe(total);
    expect((await asked({ countries: ['zz'] })).asked).toBe(0);
    await api('post', '/family/parents/ask')
      .send({ countries: ['India'] })
      .expect(400);

    const ids = PANELS.map((p) => items.find((x) => x.panel === p)!.id);
    expect(await asked({ ids, dryRun: false, ...REASON })).toMatchObject({ asked: 3, skipped: {} });
    expect((await asked({ answer: 'not_asked' })).asked).toBe(total - 3);
    expect(await asked({ answer: 'waiting' })).toMatchObject({ asked: 0, skipped: { too_soon: 3 } });
    // The second and the third mail have words of their own.
    at(8);
    expect((await asked({ answer: 'waiting', dryRun: false, ...REASON })).asked).toBe(3);
    at(16);
    expect((await asked({ ids, dryRun: false, ...REASON })).asked).toBe(3);
    const subjects = (
      await q<{ subject: string }>(
        sql`select subject from mail_outbox where source = 'guardian' and status = 'queued'`,
      )
    ).map((x) => x.subject);
    expect(subjects.filter((x) => x.startsWith('Parents have a say'))).toHaveLength(3);
    expect(subjects.filter((x) => x.startsWith('Last question'))).toHaveLength(3);
    at(24);
    expect(await asked({ ids })).toMatchObject({ asked: 0, skipped: { limit: 3 } });
    at(0);
  });

  it('asks new parents by itself only on a panel whose switch is on, and never the older ones', async () => {
    await auto('mfr', true, 'teen_safeguarding').expect(403);
    await api('put', '/family/parents/auto', 'super_admin', 'mfr')
      .send({ panel: 't2o', live: true, ...REASON })
      .expect(404);
    await q(sql`update guardian set asked_count = 0, last_asked_at = null`);
    await q(sql`update mail_outbox set status = 'cancelled' where status = 'queued'`);
    at(40);
    await q(sql`update guardian_teen set permission_at = now() - interval '5 days'`);
    expect(await family.askNewParents()).toBe(0);
    await auto('t2o', true).expect(200);
    await auto('mho', true).expect(200);
    at(45);
    // Everyone gave the permission before the switch went on.
    expect(await family.askNewParents()).toBe(0);
    const ids: string[] = [];
    for (const p of PANELS) {
      const [g] = await q<{
        id: string;
      }>(sql`select g.id from guardian g join guardian_teen gt on gt.guardian_id = g.id and gt.active
        where g.panel = ${p} and g.active group by g.id having count(*) = 1 order by g.id limit 1`);
      ids.push(g!.id);
      await q(
        sql`update guardian_teen set permission_at = now() + interval '43 days' where guardian_id = ${g!.id}`,
      );
    }
    expect(await family.askNewParents()).toBe(0);
    at(47);
    expect(await family.askNewParents()).toBe(2);
    expect(await family.askNewParents()).toBe(0);
    expect(
      (await q<{ panel: string }>(sql`select panel from guardian where asked_count = 1 order by panel`)).map(
        (x) => x.panel,
      ),
    ).toEqual(['mho', 't2o']);
    at(55);
    // The options: fewer times and longer gaps, only some countries; changing them keeps the day it was turned on.
    const options = { afterDays: 2, times: 2, gapDays: 10, countries: ['zz'] };
    const set = (o: object) =>
      api('put', '/family/parents/auto').send({
        panel: 't2o',
        live: true,
        options: { ...options, ...o },
        ...REASON,
      });
    await set({ gapDays: 3 }).expect(400);
    await set({ times: 4 }).expect(400);
    await set({}).expect(200);
    const due = async () =>
      (await api('get', '/family/parents').expect(200)).body.auto.find(
        (x: { panel: string }) => x.panel === 't2o',
      );
    expect(await due()).toMatchObject({ live: true, due: 0, asked: 1, options });
    await set({ countries: [] }).expect(200);
    expect((await due()).due).toBe(0);
    await set({ countries: [], gapDays: 7 }).expect(200);
    expect((await due()).due).toBe(1);
    expect(await family.askNewParents()).toBe(2);
    at(70);
    expect((await due()).due).toBe(0);
    at(55);
    await auto('t2o', false).expect(200);
    at(63);
    expect(await family.askNewParents()).toBe(1);
    const state = (await api('get', '/family/parents').expect(200)).body.auto;
    expect(
      Object.fromEntries(state.map((x: { panel: string; live: boolean }) => [x.panel, x.live])),
    ).toMatchObject({ t2o: false, mfr: false, mho: true });
    await auto('mho', false).expect(200);
    at(0);
    await q(sql`update mail_outbox set status = 'cancelled' where status = 'queued'`);
    await q(sql`update guardian_teen set permission_at = now() - interval '5 days'`);
    await q(sql`insert into consent_record select * from family_keep`);
    await q(sql`drop table family_keep`);
  });
});

describe('asking parents about SampConnect', () => {
  it('on every panel: picks, sends through the panel, keeps the limits, and asks new ones by itself only when switched on', async () => {
    const invites = t.app.get(ConnectParentInvites);
    const path = '/connect/access/invites';
    const post = (b: object, who = 'super_admin') => api('post', path, who).send(b);
    // DEMO parents are never mailed, not even by a panel.
    await live(false);
    const demo = await post({}).expect(200);
    expect(demo.body).toMatchObject({ dryRun: true, asked: 0 });
    expect(Object.keys(demo.body.skipped)).toEqual(['demo']);
    await post({ dryRun: false }).expect(400);
    await post({}, 'analyst').expect(403);

    await live();
    await q(sql`update source_identity set timezone = 'UTC'`);
    at(0);
    const panel = t.app.get(PanelAdminService);
    const spies = [
      vi.spyOn(invites as unknown as { dataMode: () => string }, 'dataMode').mockReturnValue('live'),
      vi.spyOn(invites as unknown as { mode: (p: string) => string }, 'mode').mockReturnValue('live'),
      vi.spyOn(panel, 'offers').mockReturnValue(true),
    ];
    const calls: { panel: string; members: string[]; dryRun: boolean }[] = [];
    let result = (_id: string): string => 'sent';
    spies.push(
      vi.spyOn(panel, 'call').mockImplementation((async (...a: unknown[]) => {
        expect(a[3]).toBe('/api/v1/admin/connect/guardian-mails');
        const b = a[5] as { members: string[]; dryRun: boolean };
        calls.push({ panel: a[0] as string, ...b });
        return {
          items: b.members.map((id) => ({ id, result: b.dryRun ? 'ready' : result(id) })),
          ...(b.dryRun ? { sample: { subject: 'Sample', html: '<p>Sample</p>' } } : {}),
        };
      }) as never) as never,
    );
    const list = async () => (await api('get', path).expect(200)).body;
    const first = await list();
    expect(new Set(first.items.map((x: { panel: string }) => x.panel))).toEqual(new Set(PANELS));
    expect(first.auto.map((x: { live: boolean }) => x.live)).toEqual([false, false, false]);

    const check = await post({}).expect(200);
    expect(check.body.asked).toBe(first.items.length);
    expect(check.body.samples.map((x: { panel: string }) => x.panel).sort()).toEqual([...PANELS].sort());
    expect(calls.every((c) => c.dryRun && c.members.length <= 50)).toBe(true);

    // Three ticked parents, one per panel.
    calls.length = 0;
    const ids = PANELS.map((p) => first.items.find((x: { panel: string }) => x.panel === p).id);
    const go = await post({ ids, dryRun: false, ...REASON }).expect(200);
    expect(go.body).toMatchObject({ asked: 3, left: 0, skipped: {} });
    expect(calls.map((c) => [c.panel, c.members.length])).toEqual(PANELS.map((p) => [p, 1]));
    expect(
      await q(sql`select 1 from mail_outbox where status = 'panel_sent' and subject like 'SampConnect%'`),
    ).toHaveLength(3);
    const again = await post({ ids }).expect(200);
    expect(again.body).toMatchObject({ asked: 0, skipped: { too_soon: 3 } });
    expect((await list()).items.filter((x: { state: string }) => x.state === 'waiting')).toHaveLength(3);

    // What the panel refuses is counted by its reason and not as an ask; three mails are the most.
    at(8);
    result = () => 'failed';
    expect((await post({ ids, dryRun: false, ...REASON }).expect(200)).body).toMatchObject({
      asked: 0,
      skipped: { failed: 3 },
    });
    result = () => 'sent';
    await post({ ids, dryRun: false, ...REASON }).expect(200);
    at(16);
    await post({ ids, dryRun: false, ...REASON }).expect(200);
    at(24);
    expect((await post({ ids }).expect(200)).body).toMatchObject({ asked: 0, skipped: { limit: 3 } });

    // Who answered leaves the list, whatever they said.
    const [m] = await q<{ member: string }>(sql`select si.source_member_id as member from panel_membership pm
      join source_identity si on si.id = pm.source_identity_id where pm.id = ${ids[0]}`);
    await q(sql`insert into connect_answer (data_mode, panel, member_id, asked_at, guardian_consent_at, parent_join_at, changed_at)
      values ('live', 't2o', ${m!.member}, now(), now(), now(), now())`);
    expect((await list()).items.map((x: { id: string }) => x.id)).not.toContain(ids[0]);

    // By itself: only on a panel whose switch is on, and only for permissions that came later.
    at(30);
    await q(sql`update guardian_teen set permission_at = now()`);
    expect(await invites.askNew()).toBe(0);
    const auto = (on: boolean) => api('put', `${path}/auto`).send({ panel: 'mfr', live: on, ...REASON });
    await api('put', `${path}/auto`, 'analyst')
      .send({ panel: 'mfr', live: true, ...REASON })
      .expect(403);
    await auto(true).expect(200);
    at(40);
    expect(await invites.askNew()).toBe(0);
    const other = first.items.find(
      (x: { id: string; panel: string }) => x.panel === 'mfr' && !ids.includes(x.id),
    ).id;
    const fresh = first.items.find(
      (x: { id: string; panel: string }) => x.panel === 'mho' && !ids.includes(x.id),
    ).id;
    await q(
      sql`update guardian_teen set permission_at = now() + interval '35 days' where teen_membership_id in (${other}, ${fresh})`,
    );
    expect(await invites.askNew()).toBe(1);
    expect(await invites.askNew()).toBe(0);
    // The parents' survey question has a switch of its own.
    expect(
      (await api('get', '/family/parents').expect(200)).body.auto.some((x: { live: boolean }) => x.live),
    ).toBe(false);
    await auto(false).expect(200);
    for (const s of spies) s.mockRestore();
    await q(
      sql`update guardian_teen set permission_at = now() - interval '5 days', connect_asks = 0, connect_asked_at = null`,
    );
    await q(sql`delete from connect_answer`);
    at(0);
  });
});

describe('surveys for parents', () => {
  it('counts, matches and holds parents who said yes, and repeats the audience', async () => {
    const c = await call('/counts', { audience: 'parents' }).expect(200);
    const listed = (await q(sql`select id from guardian where active`)).length;
    expect(c.body).toMatchObject({ audience: 'parents', uniquePeople: listed });
    const one = await call('/counts', { audience: 'parents', teenAges: [13] }).expect(200);
    expect(one.body.uniquePeople).toBeLessThan(listed);
    const adults = await call('/counts', {}).expect(200);
    expect(adults.body).not.toHaveProperty('audience');
  });

  it('sends invitation, reminder and reinvite, and counts them per parent', async () => {
    const yes = (
      await q(sql`select 1 from consent_record where purpose = 'parent_surveys' and status = 'granted'`)
    ).length;
    const h = await hold('s360:parents', 'parents');
    expect(h.match).toMatchObject({ audience: 'parents', eligible: yes });
    expect(h.match.excluded.no_consent).toBeGreaterThan(0);
    expect(h.reserve.audience).toBe('parents');
    expect(h.ids).toHaveLength(yes);
    expect(reasons(await call('/invitations/send', sendBody('s360:parents', h.ids)).expect(200))).toEqual([
      'queued',
    ]);
    // A parent without an account has no Surveys page: no card.
    expect(await q(sql`select 1 from survey_card where project_ref = 's360:parents'`)).toHaveLength(0);
    for (let i = 0; i < 20 && (await mail.sendDue()).sent; i++);
    expect(sent).toHaveLength(yes);
    expect(sent[0]!.html).toContain('for parents');
    // They said yes and have no account here: the mail also shows where to open one.
    expect(sent[0]!.html).toContain('Create your free account');
    expect(sent[0]!.html).toMatch(/turn2opinion\.com\/join\/|rewards\.com\/sign-up|opinions\.com\/sign-up/);
    expect(sent[0]!.html).toContain(link(''));
    expect(sent[0]!.html).toContain('/mail/parent-surveys?t=p.');
    at(2);
    expect(
      reasons(
        await call('/invitations/send', sendBody('s360:parents', h.ids.slice(0, 3), 'reminder')).expect(200),
      ),
    ).toEqual(['queued']);
    // What Supply360 asks before its reminders and reinvites: parents by their own yes, never as adults.
    const check = { refs: h.match.members.map((x: { ref: string }) => x.ref), purpose: 'survey_invitation' };
    const may = (await call('/consent/check', { ...check, audience: 'parents' }).expect(200)).body;
    expect(may.audience).toBe('parents');
    expect(may.results.every((x: { eligible: boolean }) => x.eligible)).toBe(true);
    await call('/participation/events', {
      events: [
        {
          eventId: 'evt-p-0001',
          invitationId: h.ids[3],
          event: 'start',
          occurredAt: new Date().toISOString(),
        },
        {
          eventId: 'evt-p-0002',
          invitationId: h.ids[4],
          event: 'complete',
          occurredAt: new Date().toISOString(),
        },
      ],
    }).expect(200);
    expect(
      reasons(await call('/invitations/send', sendBody('s360:parents', [h.ids[3]!], 'reinvite')).expect(200)),
    ).toEqual(['queued']);
    expect(
      reasons(await call('/invitations/send', sendBody('s360:parents', [h.ids[4]!], 'reinvite')).expect(200)),
    ).toEqual(['final_outcome']);
    at(0);
    const v = await api('get', '/family/parents').expect(200);
    const sum = (k: string) => v.body.items.reduce((s: number, x: Record<string, number>) => s + x[k]!, 0);
    expect([sum('sent'), sum('opened'), sum('completed')]).toEqual([yes, 2, 1]);
    const p = (await api('get', '/supply360-projects').expect(200)).body.items?.find(
      (x: { projectRef: string }) => x.projectRef === 's360:parents',
    );
    if (p) expect(p).toMatchObject({ audiences: ['parents'], teenApproval: null, members: yes });
    sent.length = 0;
  });

  it('stops at once when the parent says no later, and only the parent can say yes again', async () => {
    const [x] = (await api('get', '/family/parents').expect(200)).body.items.filter(
      (i: { answer: string }) => i.answer === 'yes',
    );
    await api('post', `/family/parents/${x.id}/stop`).send({ reason: 'Called the support line' }).expect(200);
    const again = (await api('get', '/family/parents').expect(200)).body.items.find(
      (i: { id: string }) => i.id === x.id,
    );
    expect(again.answer).toBe('no');
    const [m] = await q<{ m: string }>(sql`select panel_membership_id as m from guardian where id = ${x.id}`);
    const r = await call('/match', { projectRef: 's360:parents2', audience: 'parents', limit: 500 }).expect(
      200,
    );
    const refs = r.body.members.map((i: { ref: string }) => i.ref);
    expect(
      await q(
        sql`select 1 from service_reference where panel_membership_id = ${m!.m} and ref = any(${`{${refs.join(',')}}`}::text[])`,
      ),
    ).toHaveLength(0);
  });
});

describe('surveys for teens', () => {
  let h: Awaited<ReturnType<typeof hold>>;

  it('never reaches a teen through an adults project', async () => {
    const adults = await call('/match', { projectRef: 's360:adults', limit: 5000 }).expect(200);
    expect(adults.body.excluded.minor_excluded).toBeGreaterThan(0);
  });

  it('waits for an admin, and the same call goes through after the yes', async () => {
    h = await hold('s360:teens', 'teens');
    expect(h.ids.length).toBeGreaterThan(0);
    expect(h.refused).toEqual([]);
    const b = sendBody('s360:teens', h.ids);
    vi.spyOn(t.app.get(SurveyCards), 'takesTeens').mockReturnValue(true);
    expect(reasons(await call('/invitations/send', b, 'teen-key-0001').expect(200))).toEqual([
      'teen_survey_waiting',
    ]);
    expect(
      await q(
        sql`select 1 from survey_delivery d join survey_invitation i on i.id = d.invitation_id where i.project_ref = 's360:teens'`,
      ),
    ).toHaveLength(0);
    const list = (await api('get', '/family/teen-surveys').expect(200)).body.items;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      projectRef: 's360:teens',
      name: 'After-school habits',
      minutes: 8,
      status: 'pending',
      teens: h.ids.length,
    });
    const url = `/family/teen-surveys/${list[0].id}/decision`;
    await api('post', url)
      .send({ decision: 'approve', ...REASON })
      .expect(400);
    await api('post', url, 'analyst')
      .send({ decision: 'approve', checked: true, ...REASON })
      .expect(403);
    await api('post', url)
      .send({ decision: 'approve', checked: true, ...REASON })
      .expect(200);
    expect(
      reasons(
        await call('/invitations/send', {
          ...b,
          deliveries: b.deliveries.map(({ points: _p, ...d }) => d),
        }).expect(200),
      ),
    ).toEqual(['points_needed']);
    expect(reasons(await call('/invitations/send', b, 'teen-key-0001').expect(200))).toEqual(['queued']);
  });

  it('mails the parent, never the teen and never the survey link, and puts the card on the teen', async () => {
    for (let i = 0; i < 20 && (await mail.sendDue()).sent; i++);
    expect(sent).toHaveLength(h.ids.length);
    for (const m of sent) {
      expect(m.to).toMatch(/^demo-parent-/);
      expect(m.html).not.toContain('s360.example.invalid');
      expect(m.html).toContain('/mail/parent-surveys?t=t.');
      expect(m.html).toContain('nothing about health');
    }
    expect(await q(sql`select 1 from survey_card where project_ref = 's360:teens'`)).toHaveLength(
      h.ids.length,
    );
    const panel = t.app.get(PanelAdminService);
    const items: { teen?: boolean; key: string; status: string }[] = [];
    vi.spyOn(panel, 'offers').mockReturnValue(true);
    vi.spyOn(panel, 'call').mockImplementation((async (...a: unknown[]) => {
      const list = (a[5] as { items: (typeof items)[number][] }).items;
      items.push(...list);
      return { results: list.map((i) => ({ key: i.key, ok: true, status: i.status })) };
    }) as never);
    at(1);
    await t.app.get(SurveyCards).push();
    expect(items).toHaveLength(h.ids.length);
    expect(items.every((i) => i.teen === true && i.status === 'open')).toBe(true);
    expect(
      await q(sql`select 1 from survey_card where project_ref = 's360:teens' and reached_at is not null`),
    ).toHaveLength(h.ids.length);
  });

  it('reminds and reinvites through the parent, counts per teen, and a parent can stop it', async () => {
    sent.length = 0;
    at(3);
    const check = { refs: h.match.members.map((x: { ref: string }) => x.ref), purpose: 'survey_invitation' };
    const eligible = async (body: object) =>
      (await call('/consent/check', body).expect(200)).body.results.filter(
        (x: { eligible: boolean }) => x.eligible,
      ).length;
    expect(await eligible({ ...check, audience: 'teens' })).toBe(check.refs.length);
    expect(await eligible(check)).toBe(0);
    expect(
      reasons(await call('/invitations/send', sendBody('s360:teens', h.ids, 'reminder')).expect(200)),
    ).toEqual(['queued']);
    for (let i = 0; i < 20 && (await mail.sendDue()).sent; i++);
    // Reminders to parents from the earlier project leave in the same run.
    const toTeens = sent.filter((m) => m.html.includes('parent-surveys?t=t.'));
    expect(toTeens).toHaveLength(h.ids.length);
    expect(toTeens[0]!.subject).toMatch(/^Reminder/);
    await call('/participation/events', {
      events: [
        {
          eventId: 'evt-t-0001',
          invitationId: h.ids[0],
          event: 'start',
          occurredAt: new Date().toISOString(),
        },
      ],
    }).expect(200);
    // The weekly limit holds for teens like for adults: the third mail waits for room.
    at(5);
    expect(
      reasons(await call('/invitations/send', sendBody('s360:teens', [h.ids[0]!], 'reinvite')).expect(200)),
    ).toEqual(['frequency_cap_week']);
    at(8);
    expect(
      reasons(await call('/invitations/send', sendBody('s360:teens', [h.ids[0]!], 'reinvite')).expect(200)),
    ).toEqual(['queued']);
    const v = await api('get', '/family/teens').expect(200);
    expect(v.body.items.reduce((s: number, x: { sent: number }) => s + x.sent, 0)).toBe(h.ids.length);
    expect(v.body.items.reduce((s: number, x: { opened: number }) => s + x.opened, 0)).toBe(1);

    const t1 = tokenOf(toTeens[0]!.html);
    expect(
      (
        await request(t.server)
          .get(`/api/v1/mail/parent-surveys?t=${encodeURIComponent(t1)}`)
          .expect(200)
      ).text,
    ).toContain('Stop surveys for');
    await request(t.server)
      .post(`/api/v1/mail/parent-surveys?t=${encodeURIComponent(t1)}`)
      .type('form')
      .send({ 'List-Unsubscribe': 'One-Click' })
      .expect(200);
    const stopped = (await api('get', '/family/teens').expect(200)).body.items.filter(
      (x: { stopped: boolean }) => x.stopped,
    );
    expect(stopped).toHaveLength(1);
    const m = await call('/match', { projectRef: 's360:teens2', audience: 'teens', limit: 500 }).expect(200);
    expect(m.body.excluded.opted_out).toBe(1);
  });

  it('a rejected survey stops: nothing more is sent and the cards come off', async () => {
    const [row] = (await api('get', '/family/teen-surveys').expect(200)).body.items;
    await api('post', `/family/teen-surveys/${row.id}/decision`)
      .send({ decision: 'reject', reason: 'Asks about medicine' })
      .expect(200);
    at(9);
    expect(
      reasons(
        await call('/invitations/send', sendBody('s360:teens', h.ids.slice(1), 'reminder')).expect(200),
      ),
    ).toEqual(['teen_survey_rejected']);
    const gone: string[] = [];
    vi.spyOn(t.app.get(PanelAdminService), 'call').mockImplementation((async (...a: unknown[]) => {
      const list = (a[5] as { items: { key: string; status: string }[] }).items;
      gone.push(...list.map((i) => i.status));
      return { results: list.map((i) => ({ key: i.key, ok: true, status: i.status })) };
    }) as never);
    await t.app.get(SurveyCards).push();
    expect(new Set(gone)).toEqual(new Set(['withdrawn']));
  });

  it('refuses a teen who turned 18 or lost the permission', async () => {
    at(0);
    const x = await hold('s360:teens3', 'teens');
    const [a, b] = await q<{ id: string; m: string }>(
      sql`select id, panel_membership_id as m from survey_invitation where project_ref = 's360:teens3' order by id limit 2`,
    );
    await q(
      sql`update source_identity set date_of_birth_enc = ${crypto.encrypt('1990-01-01')} where id = (select source_identity_id from panel_membership where id = ${a!.m})`,
    );
    await q(sql`update guardian_teen set active = false where teen_membership_id = ${b!.m}`);
    const r = await call('/invitations/send', sendBody('s360:teens3', x.ids)).expect(200);
    const why = new Map(
      r.body.results.map((i: { invitationId: string; reason?: string }) => [i.invitationId, i.reason]),
    );
    expect(why.get(a!.id)).toBe('teen_age');
    expect(why.get(b!.id)).toBe('teen_permission_missing');
  });
});

describe('device filters', () => {
  it('counts and matches by device and operating system', async () => {
    await q(
      sql`update source_identity set device_kind = 'mobile', device_os = 'Android' where panel = 't2o' and source_category <> 'guardian'`,
    );
    await q(
      sql`update source_identity set device_kind = 'laptop', device_os = 'Windows' where panel = 'mfr' and source_category <> 'guardian'`,
    );
    const all = await call('/counts', {}).expect(200);
    expect(all.body.byDevice.map((c: { key: string }) => c.key)).toEqual(['mobile', 'laptop', 'unknown']);
    const m = await call('/match', {
      projectRef: 's360:device',
      devices: ['mobile'],
      operatingSystems: ['Android'],
      limit: 5000,
    }).expect(200);
    expect(new Set(m.body.members.map((x: { panel: string }) => x.panel))).toEqual(new Set(['t2o']));
    const none = await call('/counts', { devices: ['mobile'], operatingSystems: ['Windows'] }).expect(200);
    expect(none.body.uniquePeople).toBe(0);
  });
});

describe('what one member was sent', () => {
  it('lists MADP mails, panel mails and surveys on every panel, and opens them without links, codes or addresses', async () => {
    await live();
    const sentMails = t.app.get(SentMails);
    const panel = t.app.get(PanelAdminService);
    const spies = [
      vi.spyOn(sentMails as unknown as { mode: () => string }, 'mode').mockReturnValue('live'),
      vi.spyOn(panel, 'offers').mockImplementation(((p: string) => p !== 'mho') as never),
    ];
    const id = 'ab'.repeat(12);
    spies.push(
      vi.spyOn(panel, 'call').mockImplementation((async (...a: unknown[]) => {
        const path = a[3] as string;
        if (path.endsWith('/mails'))
          return {
            items: [{ id, subject: 'Confirm your e-mail', ok: true, at: new Date(0).toISOString() }],
            total: 1,
            to: 'de***@ex***.invalid',
          };
        return {
          id,
          subject: 'Confirm your e-mail',
          ok: true,
          at: new Date(0).toISOString(),
          to: null,
          html: '<p>Hi</p><a href="https://x.invalid/?otp=s3cretTokenValue">Go</a>',
        };
      }) as never) as never,
    );
    const get = (path: string, who = 'super_admin') => api('get', `/sent-mails${path}`, who);
    const html =
      '<p>Hello, your code is 482913. Write to asha.rao@example.invalid or support@turn2opinion.com</p><a href="https://x.invalid/stop?t=abcdefghijklmnop1234">Stop</a><img src="https://x.invalid/o.gif" width="1" height="1"><script>x()</script>';
    for (const p of PANELS) {
      const [m] = await q<{ id: string; person: string; parent: string; email: string; source: string }>(sql`
        select pm.id, pm.master_person_id as person, g.panel_membership_id as parent, gi.email_enc as email, si.source_member_id as source
        from guardian_teen gt join guardian g on g.id = gt.guardian_id join panel_membership pm on pm.id = gt.teen_membership_id
        join source_identity si on si.id = pm.source_identity_id join panel_membership gm on gm.id = g.panel_membership_id
        join source_identity gi on gi.id = gm.source_identity_id where pm.panel = ${p} and gt.active order by pm.id limit 1`);
      const parentMail = crypto.decrypt(m!.email)!;
      // An account mail names no person: it is found by the address. One to a look-alike address is not theirs.
      const put = (to: string, subject: string, person: string | null) =>
        q(sql`insert into mail_outbox (data_mode, panel, source, master_person_id, to_enc, to_masked, subject, body_html, body_text, status, sent_at)
          values ('live', ${p}, 'account', ${person}, ${crypto.encrypt(to)}, ${maskEmail(to)}, ${subject}, ${html}, '', 'sent', now()) returning id`);
      await put(parentMail, `Sent preview ${p}`, null);
      await put(`${parentMail.slice(0, 2)}someone-else@${parentMail.split('@')[1]}`, 'Look-alike', null);
      await put(parentMail, `About the teen ${p}`, m!.person);

      // The demo ids are not panel ids, so the panel part needs one that is.
      await q(
        sql`update source_identity set source_member_id = ${id.slice(0, 21) + `00${PANELS.indexOf(p)}`} where source_member_id = ${m!.source}`,
      );
      const parent = (await get(`?member=${m!.id}&who=parent`).expect(200)).body;
      const names = parent.mails.map((x: { subject: string }) => x.subject);
      expect(names).toEqual(expect.arrayContaining([`Sent preview ${p}`, `About the teen ${p}`]));
      expect(names).not.toContain('Look-alike');
      expect(parent.missing).toEqual(p === 'mho' ? [{ panel: 'mho', why: 'update' }] : []);
      expect(names.includes('Confirm your e-mail')).toBe(p !== 'mho');
      expect(JSON.stringify(parent)).not.toContain(parentMail);
      const teen = (await get(`?person=${m!.person}`).expect(200)).body;
      expect(teen.mails.find((x: { subject: string }) => x.subject === `About the teen ${p}`)).toMatchObject({
        toParent: true,
        via: 'madp',
      });
      expect(teen.mails.map((x: { subject: string }) => x.subject)).not.toContain(`Sent preview ${p}`);

      const key = parent.mails.find((x: { subject: string }) => x.subject === `Sent preview ${p}`).key;
      const one = (await get(`/open?key=${key}`).expect(200)).body;
      expect(one.html).toContain('support@turn2opinion.com');
      for (const gone of ['482913', 'asha.rao@example.invalid', 'abcdefghijklmnop1234', 'o.gif', '<script'])
        expect(one.html).not.toContain(gone);
      if (p !== 'mho') {
        const theirs = parent.mails.find((x: { via: string }) => x.via === 'panel');
        const opened = (await get(`/open?key=${theirs.key}`).expect(200)).body;
        expect(opened.html).toBe('<p>Hi</p><a href="#">Go</a>');
      }
      // Teens need teen access, a health panel's mails health access.
      await get(`?member=${m!.id}`, 'analyst').expect(403);
      await q(
        sql`update source_identity set source_member_id = ${m!.source} where source_member_id = ${id.slice(0, 21) + `00${PANELS.indexOf(p)}`}`,
      );
    }

    const [card] = await q<{ m: string; project: string; id: string }>(
      sql`select c.panel_membership_id as m, c.project_ref as project, c.id from survey_card c where c.invitation_id is not null limit 1`,
    );
    const survey = async () =>
      (await get(`?member=${card!.m}`).expect(200)).body.surveys.find(
        (x: { project: string }) => x.project === card!.project,
      );
    const set = (state: string | null, error: string | null, next: boolean) =>
      q(
        sql`update survey_card set panel_state = ${state}, push_error = ${error}, next_push_at = ${next ? sql`now()` : sql`null`} where id = ${card!.id}`,
      );
    await q(sql`update survey_project set live = true where project_ref = ${card!.project}`);
    await set('open', null, false);
    expect(await survey()).toMatchObject({ reached: 'yes', state: 'open' });
    await set(null, null, true);
    expect(await survey()).toMatchObject({ reached: 'sending' });
    await set(null, 'The panel refused', true);
    expect(await survey()).toMatchObject({ reached: 'problem', error: 'The panel refused' });

    await get('').expect(400);
    await get('/open?key=madp:1').expect(400);
    await get(`?person=${'0'.repeat(8)}-0000-4000-8000-${'0'.repeat(12)}`).expect(404);
    for (const s of spies) s.mockRestore();
    await live(false);
  });
});
