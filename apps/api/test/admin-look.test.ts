import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';

/** Kunal, 29 Dec 2026: each admin's own colours, and the welcome intro once per account. */
let t: Awaited<ReturnType<typeof startTestApp>>;
let one: string;
let two: string;
const auth = (tok: string) => ({ authorization: `Bearer ${tok}` });
const me = async (tok: string) =>
  (await request(t.server).get('/api/v1/auth/me').set(auth(tok)).expect(200)).body;
const look = (tok: string, body: object) =>
  request(t.server).put('/api/v1/auth/look').set(auth(tok)).send(body);

beforeAll(async () => {
  t = await startTestApp({ DEMO_POPULATION_SIZE: '10' });
  one = (await t.adminToken('super_admin', 'one@example.invalid')).token;
  two = (await t.adminToken('analyst', 'two@example.invalid')).token;
});
afterAll(async () => t?.stop());

describe('look and intro', () => {
  it('keeps each admin their own look', async () => {
    expect((await me(one)).look).toBeNull();
    const mine = { mode: 'dark', theme: 'custom', custom: '#0f766e' };
    expect((await look(one, mine)).status).toBeLessThan(300);
    expect((await me(one)).look).toEqual(mine);
    expect((await me(two)).look).toBeNull();
    // Any role may dress its own console.
    expect((await look(two, { mode: 'light', theme: 'ocean', custom: null })).status).toBeLessThan(300);
    expect((await me(two)).look.theme).toBe('ocean');
  });

  it('refuses what is not a look, and an admin who is not signed in', async () => {
    await look(one, { mode: 'dark', theme: 'neon', custom: null }).expect(400);
    await look(one, { mode: 'dark', theme: 'custom', custom: 'red;}body{display:none' }).expect(400);
    await request(t.server)
      .put('/api/v1/auth/look')
      .send({ mode: 'dark', theme: 'ocean', custom: null })
      .expect(401);
    await request(t.server).post('/api/v1/auth/intro-seen').expect(401);
  });

  it('plays the intro once per account', async () => {
    expect((await me(one)).introSeen).toBe(false);
    expect((await request(t.server).post('/api/v1/auth/intro-seen').set(auth(one))).status).toBeLessThan(300);
    expect((await me(one)).introSeen).toBe(true);
    expect((await me(two)).introSeen).toBe(false);
  });
});
