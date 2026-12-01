import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Mongo } from '../src/mongo/mongo.js';
import { startTestApp } from './helpers.js';

/**
 * Missing attributes and freshness on DEMO data for all three panels: completeness bands, members due for the
 * 6-month check, least-answered questions, attribute coverage through approved mappings only, and health
 * questions hidden without health access.
 */
let t: Awaited<ReturnType<typeof startTestApp>>;
const tok: Record<string, string> = {};
const as = (who: string) => ({ authorization: `Bearer ${tok[who]}` });
type Panel = {
  panel: string;
  activeMemberships: number;
  questionBank: number;
  membersWithAnswers: number;
  neverProfiled: number;
  dueForCheck: number;
  completeness: { band: string; members: number }[];
  leastAnswered: { sourceQuestionId: string; coverage: number }[];
  attributes: { key: string; members: number; coverage: number }[];
  hiddenSensitiveQuestions: number;
};
const report = async (who: string, qs = '') =>
  (await request(t.server).get(`/api/v1/profiles/freshness${qs}`).set(as(who)).expect(200)).body as { staleDays: number; panels: Panel[] };

beforeAll(async () => {
  t = await startTestApp({ DEMO_POPULATION_SIZE: '90' });
  for (const role of ['super_admin', 'data_steward', 'analyst', 'privacy_officer'] as const) tok[role] = (await t.adminToken(role)).token;
  for (const panel of ['t2o', 'mfr', 'mho'])
    await request(t.server).post(`/api/v1/connectors/${panel}/import`).set(as('super_admin')).send({ dryRun: false }).expect(200);
});
afterAll(async () => t?.stop());

describe('profile freshness', () => {
  it('reports each panel separately, with completeness bands that add up', async () => {
    const r = await report('analyst');
    expect(r.staleDays).toBe(180);
    expect(r.panels.map((p) => p.panel)).toEqual(['t2o', 'mfr', 'mho']);
    for (const p of r.panels) {
      expect(p.activeMemberships, p.panel).toBeGreaterThan(0);
      expect(p.questionBank, p.panel).toBeGreaterThan(0);
      expect(p.membersWithAnswers, p.panel).toBeGreaterThan(0);
      expect(p.completeness.reduce((s, b) => s + b.members, 0), p.panel).toBe(p.membersWithAnswers);
      expect(p.leastAnswered.length, p.panel).toBeGreaterThan(0);
      for (const q of p.leastAnswered) expect(q.coverage).toBeLessThanOrEqual(1);
      expect(p.attributes, p.panel).toEqual([]); // nothing approved yet: pending mappings never count
    }
    await request(t.server).get('/api/v1/profiles/freshness?staleDays=3').set(as('analyst')).expect(400);
  });

  it('counts a member as due for the 6-month check once all their answers are older than the window', async () => {
    // DEMO answer dates are spread over years: start from a panel whose answers are all recent.
    const recent = new Date(Date.now() - 86_400_000);
    await t.app.get(Mongo).profileAnswers.updateMany({ panel: 'mfr' }, { $set: { sourceUpdatedAt: recent, ingestedAt: recent } });
    const before = (await report('analyst', '?panel=mfr')).panels[0]!;
    expect(before.dueForCheck).toBe(0);
    const one = await t.app.get(Mongo).profileAnswers.findOne({ panel: 'mfr' });
    await t.app.get(Mongo).profileAnswers.updateMany(
      { panel: 'mfr', personId: one!.personId },
      { $set: { sourceUpdatedAt: new Date(Date.now() - 400 * 86_400_000), ingestedAt: new Date(Date.now() - 400 * 86_400_000) } },
    );
    const after = (await report('analyst', '?panel=mfr')).panels[0]!;
    expect(after.dueForCheck).toBe(before.dueForCheck + 1);
    const wide = (await report('analyst', '?panel=mfr&staleDays=730')).panels[0]!;
    expect(wide.dueForCheck).toBe(0);
  });

  it('shows attribute coverage once a mapping is approved', async () => {
    const q = await request(t.server).get('/api/v1/mappings/review?panel=t2o').set(as('data_steward')).expect(200);
    const items = (q.body.items ?? q.body) as { id: string; sourceQuestionId: string }[];
    const m = items.find((i) => i.sourceQuestionId === 'gender')!;
    await request(t.server)
      .post(`/api/v1/mappings/${m.id}/decision`)
      .set(as('data_steward'))
      .send({ decision: 'approve', attributeKey: 'demographics.gender', valueMap: { Female: 'female', Male: 'male' } })
      .expect(201);
    const t2o = (await report('analyst', '?panel=t2o')).panels[0]!;
    expect(t2o.attributes).toEqual([expect.objectContaining({ key: 'demographics.gender' })]);
    expect(t2o.attributes[0]!.members).toBeGreaterThan(0);
    expect(t2o.attributes[0]!.coverage).toBeLessThanOrEqual(1);
  });

  it('hides health questions from anyone without health access', async () => {
    const plain = (await report('analyst', '?panel=mho')).panels[0]!;
    expect(plain.hiddenSensitiveQuestions).toBeGreaterThan(0);
    const health = (await report('privacy_officer', '?panel=mho')).panels[0]!;
    expect(health.hiddenSensitiveQuestions).toBe(0);
    const sensitive = new Set(
      (await t.app.get(Mongo).questionVersions.find({ panel: 'mho', sensitivity: 'special_category' }).toArray()).map((x) => x.sourceQuestionId),
    );
    expect(plain.leastAnswered.some((x) => sensitive.has(x.sourceQuestionId))).toBe(false);
  });
});

describe('profile freshness tools', () => {
  const get = async (qs = '') => (await request(t.server).get(`/api/v1/profiles/freshness${qs}`).set(as('super_admin')).expect(200)).body;

  it('adds a health score, topic folders, a heat map, advice, and saves today for the trend', async () => {
    const r = await get();
    for (const p of r.panels) {
      expect(p.health, p.panel).toBeGreaterThanOrEqual(0);
      expect(p.health, p.panel).toBeLessThanOrEqual(100);
      expect(p.topics.length, p.panel).toBeGreaterThan(0);
      expect(p.advice.length, p.panel).toBeGreaterThan(0);
      expect(Array.isArray(p.heatmap)).toBe(true);
    }
    expect(r.trend.map((x: { panel: string }) => x.panel).sort()).toEqual(['mfr', 'mho', 't2o']);
    const weekly = (await request(t.server).get('/api/v1/profiles/freshness/weekly').set(as('super_admin')).expect(200)).body;
    expect(weekly.panels).toHaveLength(3);
    expect(weekly.panels[0].change).toBeNull(); // nothing a week old yet
  });

  it('narrows to one segment', async () => {
    const all = (await get('?panel=t2o')).panels[0];
    const b2c = (await get('?panel=t2o&segment=b2c')).panels[0];
    expect(b2c.activeMemberships).toBeLessThanOrEqual(all.activeMemberships);
    expect(b2c.membersWithAnswers).toBeLessThanOrEqual(all.membersWithAnswers);
  });

  it('uses a topic age rule for that folder only', async () => {
    const before = (await get('?panel=t2o')).panels[0];
    const topic = before.topics.find((x: { answered: number }) => x.answered > 0);
    await request(t.server).put('/api/v1/profiles/freshness/rules').set(as('data_steward')).send({ panel: 't2o', topic: topic.topic, maxAgeDays: 7 }).expect(200);
    const after = (await get('?panel=t2o')).panels[0];
    const t2 = after.topics.find((x: { topic: string }) => x.topic === topic.topic);
    expect(t2.maxAgeDays).toBe(7);
    expect(t2.stale).toBeGreaterThanOrEqual(topic.stale);
    await request(t.server).put('/api/v1/profiles/freshness/rules').set(as('data_steward')).send({ panel: 't2o', topic: topic.topic, maxAgeDays: null }).expect(200);
    expect((await get('?panel=t2o')).rules).toEqual([]);
  });

  it('shows a missed goal as advice', async () => {
    await request(t.server).put('/api/v1/profiles/freshness/goals').set(as('data_steward')).send({ panel: 'mfr', metric: 'health', target: 100 }).expect(200);
    const mfr = (await get('?panel=mfr')).panels[0];
    expect(mfr.goals).toEqual([{ metric: 'health', target: 100 }]);
    if (mfr.health < 100) expect(mfr.advice[0].id).toBe('goal_missed');
  });

  it('needs a second admin to decide a bonus offer draft', async () => {
    const o = (
      await request(t.server).post('/api/v1/profiles/freshness/offers').set(as('super_admin')).send({ panel: 't2o', topic: 'automobile', points: 50 }).expect(201)
    ).body;
    expect(o.status).toBe('draft');
    await request(t.server).post(`/api/v1/profiles/freshness/offers/${o.id}/decision`).set(as('super_admin')).send({ decision: 'approve' }).expect(403);
    const other = (await t.adminToken('super_admin', 'second_admin@example.invalid')).token;
    const d = await request(t.server)
      .post(`/api/v1/profiles/freshness/offers/${o.id}/decision`)
      .set({ authorization: `Bearer ${other}` })
      .send({ decision: 'approve' })
      .expect(201);
    expect(d.body.status).toBe('approved');
    expect((await get()).offers[0]).toMatchObject({ id: o.id, status: 'approved' });
  });

  it('makes a reminder only as a draft automation, or says what is missing', async () => {
    const r = await request(t.server).post('/api/v1/profiles/freshness/reminder-draft').set(as('super_admin')).send({ panel: 'mho', days: 180 });
    if (r.status === 400) expect(r.body.message).toMatch(/profile recovery/);
    else {
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({ trigger: 'stale_profile' });
    }
  });

  it('shows one member their answer ages, audited, and only to panellists.read', async () => {
    const one = await t.app.get(Mongo).profileAnswers.findOne({ panel: 't2o', sensitivity: 'standard' });
    const r = await request(t.server).get(`/api/v1/profiles/freshness/member/${one!.personId}?panel=t2o`).set(as('super_admin')).expect(200);
    expect(r.body.items.length).toBeGreaterThan(0);
    expect(r.body.items[0]).toEqual(expect.objectContaining({ ageDays: expect.any(Number), stale: expect.any(Boolean) }));
    await request(t.server).get(`/api/v1/profiles/freshness/member/${one!.personId}?panel=t2o`).set(as('analyst')).expect(403);
  });
});
