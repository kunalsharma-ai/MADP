import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';

let t: Awaited<ReturnType<typeof startTestApp>>;
let steward: string;
let stewardId: string;
const as = (tok: string) => ({ authorization: `Bearer ${tok}` });

interface Item {
  id: string;
  panel: string;
  sourceQuestionId: string;
  status: string;
  topic: string;
  answers: number;
  options: { value: string }[];
  suggestions: { key: string; score: number }[];
  decidedBy: { id: string; name: string } | null;
}
const workbench = async () =>
  (await request(t.server).get('/api/v1/mappings/workbench').set(as(steward)).expect(200)).body as {
    items: Item[];
    attributes: { key: string; linked: Record<string, number>; knownValues: string[] }[];
    assignments: { topic: string; adminId: string; name: string }[];
    admins: { id: string; name: string }[];
    history: { action: string; mappingId: string }[];
  };

beforeAll(async () => {
  t = await startTestApp();
  const sa = (await t.adminToken('super_admin')).token;
  const s = await t.adminToken('data_steward');
  steward = s.token;
  stewardId = (await request(t.server).get('/api/v1/auth/me').set(as(steward)).expect(200)).body.id;
  for (const panel of ['t2o', 'mho'])
    await request(t.server)
      .post(`/api/v1/connectors/${panel}/import`)
      .set(as(sa))
      .send({ dryRun: false })
      .expect(200);
});
afterAll(async () => t?.stop());

describe('mapping workbench', () => {
  it('lists every question with options, answer totals, a folder and rule-based suggestions', async () => {
    const wb = await workbench();
    expect(wb.items.length).toBeGreaterThan(0);
    const gender = wb.items.find((i) => i.panel === 't2o' && i.sourceQuestionId === 'gender')!;
    expect(gender.status).toBe('pending');
    expect(gender.topic).toBe('gender');
    expect(gender.options.length).toBeGreaterThan(0);
    expect(gender.answers).toBeGreaterThan(0);
    expect(gender.suggestions[0]).toMatchObject({ key: 'demographics.gender' });
    expect(wb.admins.some((a) => a.id === stewardId)).toBe(true);
  });

  it('approve, then undo, puts the question back as if nobody decided', async () => {
    const id = (await workbench()).items.find(
      (i) => i.panel === 't2o' && i.sourceQuestionId === 'gender',
    )!.id;
    await request(t.server)
      .post(`/api/v1/mappings/${id}/decision`)
      .set(as(steward))
      .send({ decision: 'approve', attributeKey: 'demographics.gender', valueMap: { Female: 'female' } })
      .expect(201);
    let wb = await workbench();
    let it = wb.items.find((i) => i.id === id)!;
    expect(it.status).toBe('approved');
    expect(it.decidedBy?.id).toBe(stewardId);
    expect(wb.attributes.find((a) => a.key === 'demographics.gender')).toMatchObject({
      linked: { t2o: 1 },
      knownValues: ['female'],
    });
    expect(wb.history[0]).toMatchObject({ action: 'approve', mappingId: id });

    const back = await request(t.server)
      .post(`/api/v1/mappings/${id}/decision`)
      .set(as(steward))
      .send({ decision: 'reopen' })
      .expect(201);
    expect(back.body).toMatchObject({
      status: 'pending',
      attributeKey: null,
      valueMap: null,
      decidedBy: null,
    });
    wb = await workbench();
    it = wb.items.find((i) => i.id === id)!;
    expect(it.status).toBe('pending');
    expect(it.suggestions.length).toBeGreaterThan(0);
    expect(wb.history[0]).toMatchObject({ action: 'reopen', mappingId: id });
  });

  it('makes a new common question, once', async () => {
    const body = { key: 'lifestyle.test_pets', label: 'Pets at home', valueType: 'multi_enum' };
    await request(t.server).post('/api/v1/mappings/attributes').set(as(steward)).send(body).expect(201);
    await request(t.server).post('/api/v1/mappings/attributes').set(as(steward)).send(body).expect(409);
    await request(t.server)
      .post('/api/v1/mappings/attributes')
      .set(as(steward))
      .send({ ...body, key: 'No Dots' })
      .expect(400);
    expect((await workbench()).attributes.some((a) => a.key === 'lifestyle.test_pets')).toBe(true);
  });

  it('gives a folder to one person and takes it back', async () => {
    await request(t.server)
      .put('/api/v1/mappings/assignments')
      .set(as(steward))
      .send({ topic: 'gender', adminId: stewardId })
      .expect(200);
    expect((await workbench()).assignments).toEqual([
      { topic: 'gender', adminId: stewardId, name: expect.any(String) },
    ]);
    await request(t.server)
      .put('/api/v1/mappings/assignments')
      .set(as(steward))
      .send({ topic: 'gender', adminId: null })
      .expect(200);
    expect((await workbench()).assignments).toEqual([]);
  });

  it('is closed to people without mapping review', async () => {
    const viewer = (await t.adminToken('privacy_officer')).token;
    await request(t.server).get('/api/v1/mappings/workbench').set(as(viewer)).expect(403);
  });
});
