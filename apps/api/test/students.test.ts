import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { ConflictException } from '@nestjs/common';
import { STUDENT_QUESTIONS, type PanelCode, type StudentPanelSetup } from '@madp/contracts';
import { AudienceService } from '../src/audience/audience.service.js';
import { Database } from '../src/db/database.js';
import { sensitivityFor } from '../src/ingestion/canonical.js';
import { Mongo } from '../src/mongo/mongo.js';
import { PanelAdminService } from '../src/panel-admin/panel-admin.service.js';
import { signServiceRequest } from '../src/supply360/signature.js';
import { startTestApp } from './helpers.js';

/**
 * Students (2 Jan 2027) on T2O, MFR and MHO, with DEMO members: who counts as a student, the list and its filters, counts,
 * match and holds for Supply360 by study answers, and the questions run on the panels (a stand-in keeps their rules).
 */
let t: Awaited<ReturnType<typeof startTestApp>>;
const tok: Record<string, string> = {};
const PANELS = ['t2o', 'mfr', 'mho'] as const;
const WHY = 'Testing the student questions';
const SCHOOL = 'School (class 11 or 12, or equal)';
const q = async <R extends Record<string, unknown>>(query: ReturnType<typeof sql>) =>
  (await t.app.get(Database).db.execute<R>(query)).rows;
const api = (method: 'get' | 'post' | 'put', path: string, who = 'super_admin', brand = 'all') =>
  request(t.server)
    [method](`/api/v1${path}`)
    .set({ authorization: `Bearer ${tok[who]}`, 'x-madp-brand': brand });
let client: { clientId: string; secret: string };
function call(method: 'GET' | 'POST', path: string, body?: unknown) {
  const full = `/api/v1/supply360${path}`;
  const raw = body === undefined ? '' : JSON.stringify(body);
  const ts = String(Math.floor(Date.now() / 1000));
  const nonce = randomBytes(12).toString('hex');
  const r = request(t.server)
    [method === 'GET' ? 'get' : 'post'](full)
    .set('x-madp-client', client.clientId)
    .set('x-madp-timestamp', ts)
    .set('x-madp-nonce', nonce)
    .set('x-madp-signature', signServiceRequest(client.secret, ts, nonce, method, full, raw));
  return body === undefined ? r : r.set('content-type', 'application/json').send(raw);
}

interface Who {
  m: string;
  person: string;
  panel: PanelCode;
  member: string;
}
const students: Record<string, Who[]> = {};
let other: Who;
let pro: Who;
const say = (w: Who, answers: Record<string, string | string[]>, at = new Date()) =>
  t.app.get(Mongo).profileAnswers.bulkWrite(
    Object.entries(answers).map(([sourceQuestionId, v]) => ({
      updateOne: {
        filter: { panel: w.panel, dataMode: 'demo' as const, sourceMemberId: w.member, sourceQuestionId },
        update: {
          $set: {
            personId: w.person,
            questionVersion: 0,
            values: [v].flat(),
            sensitivity: 'standard' as const,
            sourceUpdatedAt: at,
            ingestedAt: at,
            importJobId: 'demo',
          },
        },
        upsert: true,
      },
    })),
  );

/** The panels' side of `admin.students`, kept in memory. */
const offered = new Set<PanelCode>(PANELS);
const panels: Record<
  string,
  { enabled: boolean; off: string[]; labels: Record<string, string>; added: string[]; puts: object[] }
> = {};
const view = (p: PanelCode): StudentPanelSetup => ({
  enabled: panels[p]!.enabled,
  students: 0,
  changedAt: null,
  changedBy: null,
  hiddenWork: 39,
  added: panels[p]!.added.map((label) => ({
    question: 'student-university',
    scope: 'IN',
    label,
    at: null,
    by: null,
  })),
  questions: STUDENT_QUESTIONS.map((x) => ({
    name: x.name,
    page: x.page,
    emoji: x.emoji,
    label: panels[p]!.labels[x.name] ?? x.label,
    defaultLabel: x.label,
    type: 'select',
    required: true,
    on: !panels[p]!.off.includes(x.name),
    other: x.other,
    max: 0,
    needs: null,
    perCountry: false,
    options: [...x.list],
  })),
});

beforeAll(async () => {
  t = await startTestApp({ DEMO_POPULATION_SIZE: '400' });
  for (const role of ['super_admin', 'platform_admin', 'analyst', 'support_agent'] as const)
    tok[role] = (await t.adminToken(role)).token;
  for (const panel of PANELS)
    await api('post', `/connectors/${panel}/import`).send({ dryRun: false }).expect(200);
  const pick = (panel: string, category: string, n: number) =>
    q<Who & Record<string, unknown>>(sql`
      select pm.id as m, pm.master_person_id as person, pm.panel, si.source_member_id as member
      from panel_membership pm join source_identity si on si.id = pm.source_identity_id
      where pm.panel = ${panel} and pm.status = 'active' and si.email_verification <> 'rejected' and si.email_enc is not null
        and exists (select 1 from category_membership c where c.master_person_id = pm.master_person_id and c.panel = pm.panel and c.category::text = ${category})
        and not exists (select 1 from category_membership c where c.master_person_id = pm.master_person_id and (c.is_minor or c.category::text <> ${category}))
        and (select count(*) from panel_membership x where x.master_person_id = pm.master_person_id) = 1
      order by pm.id limit ${n}`);
  const mongo = t.app.get(Mongo);
  await mongo.profileAnswers.deleteMany({
    sourceQuestionId: { $in: ['employment-status', 'empstat', 'empstat-homeuser'] },
  });
  const kinds = {
    t2o: ['consumer', 'empstat'],
    mfr: ['consumer', 'empstat'],
    mho: ['patient', 'employment-status'],
  } as const;
  for (const p of PANELS) {
    const all = await pick(p, kinds[p][0], 13);
    expect(all.length).toBe(13);
    students[p] = all.slice(0, 12);
    for (const [i, w] of students[p]!.entries()) {
      await say(w, { [kinds[p][1]]: i % 2 ? 'Student' : 'student' });
      if (i === 11) continue; // has not started
      const bachelor = i < 8;
      await say(w, {
        'student-level': bachelor ? 'Bachelor’s degree' : SCHOOL,
        ...(bachelor
          ? {
              'student-field': 'Computer science & IT',
              'student-university': i ? 'Delhi University' : 'others',
              'student-degree': 'B.Tech',
            }
          : { 'student-school': 'Delhi Public School', 'student-stream': 'Commerce' }),
        ...(i === 0 ? { 'student-university_specify': 'Kailash College' } : {}),
      });
      if (i < 3)
        await say(w, {
          'student-study-mode': 'Full-time',
          'student-finish-year': '2028',
          'student-living': 'With my family',
          'student-devices': ['Laptop', 'Smartphone'],
          'student-fees-paid-by': 'Scholarship',
          'student-after-studies': 'Get a job',
          'student-career-field': 'Computer science & IT',
          'student-career-industry': 'Information technology',
          'student-career-department': 'Software & IT',
          'student-career-job': 'Software developer',
          'student-higher-studies': 'No',
          'student-internship': 'No',
        });
    }
    // employed members are not students, whatever they once answered about studies
    if (p === 't2o') {
      other = all[12]!;
      await say(other, { empstat: 'employed', 'student-level': 'Bachelor’s degree' });
    }
  }
  // first answered status decides on MHO
  const [mixed] = await pick('mho', 'caregiver', 1);
  if (mixed) await say(mixed, { 'employment-status': 'employed', 'empstat-homeuser': 'student' });
  [pro] = (await pick('t2o', 'business_professional', 1)) as unknown as [Who];
  await say(pro, { empstat: 'student' });

  const c = await api('post', '/service-clients', 'platform_admin')
    .send({
      name: 'Supply360 students test',
      scopes: [
        'attributes.read',
        'audience.counts',
        'audience.match',
        'reservations.write',
        'invitations.authorize',
        'consent.check',
      ],
      panels: PANELS,
    })
    .expect(201);
  client = c.body;

  const panel = t.app.get(PanelAdminService);
  for (const p of PANELS) panels[p] = { enabled: false, off: [], labels: {}, added: [], puts: [] };
  panel.configured = () => true;
  panel.offers = (p) => offered.has(p);
  panel.call = (async (
    p: PanelCode,
    _a: string,
    method: string,
    path: string,
    query?: { q?: string },
    body?: Record<string, never>,
  ) => {
    const s = panels[p]!;
    panel.requireCapability = () => undefined as never;
    if (path.endsWith('/students') && method === 'PUT') {
      s.puts.push(body!);
      if (body!.enabled !== undefined) s.enabled = body!.enabled;
      if (body!.off) s.off = body!.off;
      if (body!.labels) s.labels = body!.labels;
      return view(p);
    }
    if (path.endsWith('/students')) return view(p);
    if (path.endsWith('/list')) return { total: 1, items: [`Listed ${query?.q}`] };
    if (method === 'GET')
      return {
        total: 1,
        items: [
          {
            question: 'student-university',
            label: 'University',
            scope: 'IN',
            text: `Kailash College ${p}`,
            members: p === 'mfr' ? 9 : 2,
            countries: { IN: 2 },
          },
        ],
      };
    if (body!.action === 'add') {
      const label = (body!.label ?? body!.text)!;
      if (s.added.includes(label)) throw new ConflictException('This answer is already in the list');
      s.added.push(label);
    }
    return { members: body!.action === 'remove' ? 0 : 2, answer: body!.label ?? body!.to ?? body!.text };
  }) as never;
}, 120_000);
afterAll(async () => t?.stop());

describe('who is a student', () => {
  it('counts active adult consumers, patients and caregivers of all three panels, and nobody else', async () => {
    const r = await api('get', '/students').expect(200);
    expect(r.body.students).toBe(36);
    expect(r.body.facets.panels).toEqual(expect.arrayContaining(PANELS.map((value) => ({ value, n: 12 }))));
    const ids = r.body.items.map((x: { membershipId: string }) => x.membershipId);
    expect(ids).not.toContain(other.m);
    expect(ids).not.toContain(pro.m);
    expect(r.body.states).toEqual({ done: 9, started: 24, none: 3 });
  });

  it('stops counting a member whose status changed or who left', async () => {
    const w = students.mfr![5]!;
    await say(w, { empstat: 'employed' });
    await q(sql`update panel_membership set status = 'inactive' where id = ${students.mfr![6]!.m}`);
    expect((await api('get', '/students', 'super_admin', 'mfr').expect(200)).body.students).toBe(10);
    await say(w, { empstat: 'student' });
    await q(sql`update panel_membership set status = 'active' where id = ${students.mfr![6]!.m}`);
  });

  it('shows what was typed under Other, and filters by panel, country, level, field, career and progress', async () => {
    const all = (await api('get', '/students', 'super_admin', 't2o').expect(200)).body;
    const first = all.items.find((x: { membershipId: string }) => x.membershipId === students.t2o![0]!.m);
    expect(first).toMatchObject({
      place: 'Kailash College',
      level: 'Bachelor’s degree',
      careerJob: 'Software developer',
      state: 'done',
    });
    expect(first.name).toBeTruthy();
    const n = async (query: string) => (await api('get', `/students?${query}`).expect(200)).body.total;
    expect(await n('panel=mho')).toBe(12);
    expect(await n(`level=${encodeURIComponent(SCHOOL)}`)).toBe(9);
    expect(await n(`field=${encodeURIComponent('Computer science & IT')}&panel=mfr`)).toBe(8);
    expect(await n(`career=${encodeURIComponent('Computer science & IT')}`)).toBe(9);
    expect(await n('state=none')).toBe(3);
    const land = first.country.toLowerCase();
    expect(await n(`country=${land}`)).toBe(all.items.length ? await n(`country=${land}&size=5`) : 0);
    const cut = (await api('get', '/students?size=5&page=99').expect(200)).body;
    expect([cut.page, cut.items.length, cut.total]).toEqual([8, 1, 36]);
    await api('get', '/students?level=').expect(400);
  });

  it('hides names without the right to personal data, and audits each look', async () => {
    const r = await api('get', '/students', 'analyst');
    if (r.status === 200) {
      expect(r.body.namesShown).toBe(false);
      expect(
        r.body.items.every((x: { name: unknown; email: unknown }) => x.name === null && x.email === null),
      ).toBe(true);
    } else expect(r.status).toBe(403);
    expect((await q(sql`select 1 from audit_event where action = 'students.viewed'`)).length).toBeGreaterThan(
      0,
    );
  });

  it('gives numbers only on the dashboard and segments', async () => {
    const s = (await api('get', '/students/summary').expect(200)).body;
    expect(s).toMatchObject({ students: 36, done: 9, last30Days: 36 });
    expect(s.byPanel).toEqual(PANELS.map((panel) => ({ panel, students: 12 })));
    expect(s.weekly[11]).toBe(36);
    expect(JSON.stringify(s)).not.toContain('@');
  });

  it('treats study answers as standard data on MHO, and everything else there as health', () => {
    expect(sensitivityFor('mho', 'student-level', [])).toBe('standard');
    expect(sensitivityFor('mho', 'student-university_specify', [])).toBe('standard');
    expect(sensitivityFor('mho', 'student-made-up', [])).toBe('special_category');
  });
});

describe('Supply360', () => {
  it('lists the study filters with their values, without any mapping', async () => {
    const r = (await call('GET', '/attributes').expect(200)).body;
    expect(r.audiences).toContain('students');
    const by = (k: string) => r.attributes.find((a: { key: string }) => a.key === k);
    expect(by('student.level')).toMatchObject({ sensitivity: 'standard', approvedMappings: 3 });
    expect(by('student.level').values).toContain(SCHOOL);
    expect(by('student.university').values).toEqual(['Delhi University', 'others']);
    expect(by('student.career_industry').values.length).toBeGreaterThan(10);
  });

  it('counts students, alone and by what they study, and repeats the audience', async () => {
    const n = async (b: object) => (await call('POST', '/counts', b).expect(200)).body;
    const all = await n({ audience: 'students' });
    expect(all).toMatchObject({ audience: 'students', uniquePeople: 36 });
    const level = (v: string) => ({ attributes: [{ key: 'student.level', values: [v] }] });
    expect((await n({ audience: 'students', ...level(SCHOOL) })).uniquePeople).toBe(9);
    expect(
      (await n({ audience: 'students', panels: ['mho'], ...level('Bachelor’s degree') })).uniquePeople,
    ).toBe(8);
    // as a filter on adults too: only people who are students now
    expect((await n(level('Bachelor’s degree'))).uniquePeople).toBe(24);
    const two = {
      attributes: [
        { key: 'student.level', values: ['Bachelor’s degree'] },
        { key: 'student.career_field', values: ['Computer science & IT'] },
      ],
    };
    expect((await n({ audience: 'students', ...two })).uniquePeople).toBe(9);
    // students stay adults
    const adults = await n({});
    expect(adults.uniquePeople).toBeGreaterThan(36);
  });

  it('matches, holds and checks them by the rules for adults', async () => {
    const m = (
      await call('POST', '/match', { projectRef: 'STU-1', audience: 'students', limit: 500 }).expect(200)
    ).body;
    expect(m.audience).toBe('students');
    const adults = (await call('POST', '/match', { projectRef: 'STU-1', limit: 500 }).expect(200)).body;
    const refs = m.members.map((x: { ref: string }) => x.ref);
    const everyone = new Set(adults.members.map((x: { ref: string }) => x.ref));
    expect(m.eligible).toBeGreaterThan(5);
    expect(refs.every((r: string) => everyone.has(r))).toBe(true);
    const r = (
      await call('POST', '/reservations', {
        projectRef: 'STU-1',
        audience: 'students',
        refs,
        expiresAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
      }).expect(201)
    ).body;
    expect(r).toMatchObject({ audience: 'students' });
    expect(await q(sql`select 1 from teen_survey_review`)).toHaveLength(0);
    const a = (
      await call('POST', '/invitations/authorize', { reservationId: r.reservationId, refs }).expect(200)
    ).body;
    expect(a.authorized).toHaveLength(refs.length);
    const c = (
      await call('POST', '/consent/check', {
        refs,
        purpose: 'survey_invitation',
        audience: 'students',
      }).expect(200)
    ).body;
    expect(c.audience).toBe('students');
    expect(c.results.every((x: { eligible: boolean }) => x.eligible)).toBe(true);
  });

  it('narrows the audience screens with one switch', async () => {
    expect(
      (await api('post', '/audience/counts').send({ students: true }).expect(200)).body.uniquePeople,
    ).toBe(36);
    expect((await api('post', '/audience/geo').send({ students: true }).expect(200)).body.uniquePeople).toBe(
      36,
    );
    expect(
      (await api('post', '/audience/overlap').send({ students: true }).expect(200)).body.uniquePeople,
    ).toBe(36);
    expect(
      (await t.app.get(AudienceService).counts({ students: false }, 'demo')).uniquePeople,
    ).toBeGreaterThan(36);
  });
});

describe('the questions, run from MADP', () => {
  it('shows each panel, and says which one still needs its update', async () => {
    offered.delete('mfr');
    const s = (await api('get', '/students/setup').expect(200)).body;
    expect(s.panels.map((x: { state: string }) => x.state)).toEqual(['ready', 'update_needed', 'ready']);
    const r = (
      await api('put', '/students/switch')
        .send({ panels: [...PANELS], enabled: true, reason: WHY })
        .expect(200)
    ).body;
    expect(r.panels.map((x: { ok: boolean }) => x.ok)).toEqual([true, false, true]);
    offered.add('mfr');
    await api('put', '/students/switch')
      .send({ panels: ['mfr'], enabled: true, reason: WHY })
      .expect(200);
    expect(PANELS.every((p) => panels[p]!.enabled)).toBe(true);
    expect(await q(sql`select 1 from audit_event where action = 'students.switched_on'`)).toHaveLength(3);
    await api('put', '/students/switch')
      .send({ panels: ['t2o'], enabled: false })
      .expect(400);
    await api('put', '/students/switch', 'support_agent')
      .send({ panels: ['t2o'], enabled: false, reason: WHY })
      .expect(403);
  });

  it('switches one question and its wording without touching the others', async () => {
    const put = (body: object) =>
      api('put', '/students/questions').send({ panels: [...PANELS], reason: WHY, ...body });
    await put({ question: 'student-medium', on: false }).expect(200);
    await put({ question: 'student-living', label: 'Where do you stay?' }).expect(200);
    await put({ question: 'student-coaching', on: false, label: 'Any coaching?' }).expect(200);
    expect(panels.mho).toMatchObject({
      off: ['student-medium', 'student-coaching'],
      labels: { 'student-living': 'Where do you stay?', 'student-coaching': 'Any coaching?' },
    });
    await put({ question: 'student-medium', on: true }).expect(200);
    await put({ question: 'student-living', label: '' }).expect(200);
    expect(panels.t2o).toMatchObject({
      off: ['student-coaching'],
      labels: { 'student-coaching': 'Any coaching?' },
    });
    await put({ question: 'student-made-up', on: false }).expect(400);
    await put({ question: 'student-living' }).expect(400);
    await put({ question: 'student-living', label: '<b>x</b>' }).expect(400);
  });

  it('lists typed answers of every panel, most members first, and decides on them', async () => {
    const l = (await api('get', '/students/typed').expect(200)).body;
    expect(l.items.map((x: { panel: string }) => x.panel)[0]).toBe('mfr');
    expect(l.items).toHaveLength(3);
    const base = { panel: 't2o', question: 'student-university', scope: 'IN', text: 'Kailash Collage' };
    const add = { ...base, action: 'add', label: 'Kailash College', everywhere: true };
    panels.mho!.added.push('Kailash College');
    const r = (await api('post', '/students/typed').send(add).expect(200)).body;
    expect(r).toMatchObject({ members: 2, answer: 'Kailash College' });
    expect(r.also).toEqual([
      { panel: 'mfr', ok: true, message: null },
      { panel: 'mho', ok: true, message: null },
    ]);
    expect(PANELS.every((p) => panels[p]!.added.filter((x) => x === 'Kailash College').length === 1)).toBe(
      true,
    );
    await api('post', '/students/typed').send(add).expect(409);
    await api('post', '/students/typed')
      .send({ ...base, action: 'merge' })
      .expect(400);
    await api('post', '/students/typed')
      .send({ ...base, action: 'merge', to: 'Delhi University' })
      .expect(200);
    await api('post', '/students/typed')
      .send({ ...base, action: 'remove' })
      .expect(200);
    await api('post', '/students/typed', 'support_agent')
      .send({ ...base, action: 'remove' })
      .expect(403);
    // the brand picked at the top limits which panel can be decided on
    await api('post', '/students/typed', 'super_admin', 'mfr')
      .send({ ...base, action: 'remove' })
      .expect(403);
    const o = (
      await api('get', '/students/list?panel=t2o&question=student-university&scope=IN&q=del').expect(200)
    ).body;
    expect(o.items).toEqual(['Listed del']);
    expect((await q(sql`select 1 from audit_event where action like 'students.typed_%'`)).length).toBe(4);
  });
});
