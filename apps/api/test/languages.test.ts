import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LU_PACK, type AccessMatrix } from '@madp/contracts';
import { ConnectClient } from '../src/connect/connect-client.js';
import { Connect } from '../src/connect/connect.service.js';
import { Database } from '../src/db/database.js';
import { REASON, startTestApp } from './helpers.js';

/**
 * Language Universe in MADP. A stand-in for SampConnect keeps the shape of its API; what is tested is MADP's part: who
 * may take which step, what is sent on, the audit trail, the admins' names, the files and the voices.
 */
const KEY = 'scmadp_demo-madp-languages-key-0123456789abcd';
const WORD = 'fr:word:thanks';
const VOICE = 'a'.repeat(24);
const entry = {
  lang: 'fr',
  kind: 'word',
  key: 'thanks',
  level: 'a1',
  data: { text: 'merci', mean: { en: 'thank you' }, type: 'phrase', topic: 'greetings' },
  source: 'Demo course, written for this test',
  licence: 'Own work',
};
const language = {
  code: 'nl',
  name: 'Dutch',
  native: 'Nederlands',
  hello: 'Hallo',
  rtl: false,
  region: 'europe',
  voice: 'nl-NL',
  script: 'Latin',
  keys: '',
  color: '#1746b8',
  hidden: false,
  order: 250,
};
type Call = { method: string; path: string; actor: string; body: unknown; bytes: number };

function fakeSampConnect() {
  const calls: Call[] = [];
  const server: Server = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on('data', (d: Buffer) => parts.push(d));
    req.on('end', () => {
      const send = (status: number, body: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      const raw = Buffer.concat(parts);
      const path = req.url!.replace('/api/v1/panel-network/admin/languages', '');
      const actor = String(req.headers['x-madp-actor']);
      const body =
        req.headers['content-type'] === 'application/json' && raw.length ? JSON.parse(`${raw}`) : null;
      calls.push({ method: req.method!, path, actor, body, bytes: raw.length });
      const row = {
        ...entry,
        id: WORD,
        version: 2,
        by: actor,
        checkedBy: 'Prepared draft',
        publishedBy: null,
      };
      const one = { ...row, audio: [{ id: VOICE, by: actor, checkedBy: null }], issues: [] };
      if (path === '') return send(200, { languages: [{ code: 'fr' }], policy: { on: true } });
      if (path === `/audio/${VOICE}` && req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'audio/mpeg' });
        return res.end('demo-voice');
      }
      if (path === `/audio/${'b'.repeat(24)}`) {
        res.writeHead(200, { 'content-type': 'text/html' });
        return res.end('<script>1</script>');
      }
      if (path.startsWith('/entries?') && req.method === 'GET') return send(200, { items: [row], total: 1 });
      if (path.startsWith('/entries/') && req.method === 'DELETE') return send(200, { ok: true });
      if (['/move', '/publish', '/take-off'].includes(path))
        return send(200, { done: body.ids.length - 1, left: [{ id: body.ids.at(-1), why: 'It is not approved yet' }] }); // prettier-ignore
      if (path === '/import')
        return send(200, { added: body.entries.length, changed: 0, same: 0, wrong: [] });
      if (path === '/course') return send(200, { done: 3, left: [] });
      if (path === '/beta') return send(200, { ok: true });
      if (path.startsWith('/prepared/')) return send(200, { added: 5, changed: 0, same: 0, wrong: [] });
      if (path.startsWith('/export'))
        return send(200, { format: LU_PACK, languages: [{ code: 'fr' }], entries: [entry] });
      if (path.startsWith('/reports')) return send(200, req.method === 'GET' ? [] : { ok: true });
      if (path.startsWith('/history')) return send(200, [{ by: actor, did: 'published', lang: 'fr' }]);
      if (path === '/policy' || path === '/language') return send(200, body);
      return send(200, one);
    });
  });
  return { server, calls };
}

let t: Awaited<ReturnType<typeof startTestApp>>;
let sc: ReturnType<typeof fakeSampConnect>;
let owner: string;
let ownerId: string;
const call = (
  token: string,
  method: 'get' | 'post' | 'put' | 'patch' | 'delete',
  path: string,
  body?: object,
) => {
  const r = request(t.server)[method](`/api/v1/languages${path}`).set('authorization', `Bearer ${token}`);
  return body ? r.send(body) : r;
};
const audits = async (action: string) =>
  (
    await t.app
      .get(Database)
      .db.execute(sql`select * from audit_event where action = ${action} order by id desc`)
  ).rows as { target_id: string; reason: string | null; metadata: Record<string, unknown> }[];
let n = 0;
async function member(sections: AccessMatrix['sections']) {
  const { token } = await t.adminToken('standard_member', `lu${++n}@example.invalid`);
  const auth = { authorization: `Bearer ${token}` };
  const { id } = (await request(t.server).get('/api/v1/auth/me').set(auth)).body;
  await request(t.server)
    .put(`/api/v1/admins/${id}`)
    .set('authorization', `Bearer ${owner}`)
    .send({ access: { sections, locked: [], special: [] }, reason: 'Rights for the test' })
    .expect(200);
  return token;
}

describe('Language Universe', () => {
  beforeAll(async () => {
    sc = fakeSampConnect();
    await new Promise<void>((r) => sc.server.listen(0, '127.0.0.1', () => r()));
    const base = `http://127.0.0.1:${(sc.server.address() as AddressInfo).port}`;
    t = await startTestApp({ REQUIRE_MFA: 'false', RATE_LIMIT_PER_MINUTE: '5000' });
    owner = (await t.adminToken('super_admin', 'lu.owner@example.invalid')).token;
    ownerId = (await request(t.server).get('/api/v1/auth/me').set('authorization', `Bearer ${owner}`)).body
      .id;
    const connect = t.app.get(Connect);
    connect.client = async () => new ConnectClient(base, KEY);
  }, 120_000);
  beforeEach(() => {
    sc.calls.length = 0;
  });
  afterAll(async () => {
    await t?.stop();
    sc.server.close();
  });

  it('needs a login, sends the admin’s id and gives names back', async () => {
    await request(t.server).get('/api/v1/languages').expect(401);
    await call(owner, 'get', '').expect(200);
    expect(sc.calls[0]).toMatchObject({ method: 'GET', path: '', actor: ownerId });
    const { items } = (await call(owner, 'get', '/entries?lang=fr&state=review').expect(200)).body;
    expect(sc.calls[1]!.path).toBe('/entries?lang=fr&state=review&page=0');
    expect(items[0].by).not.toContain(ownerId);
    expect(items[0].checkedBy).toBe('Prepared draft');
    const one = (await call(owner, 'get', `/entries/${WORD}`).expect(200)).body;
    expect(one.audio[0].by).toBe(items[0].by);
    expect((await call(owner, 'get', '/history?lang=fr').expect(200)).body[0].by).toBe(items[0].by);
  });

  it('keeps writing, checking, publishing and files as separate rights', async () => {
    const ids = [WORD];
    const steps: [string, 'post' | 'put' | 'patch' | 'delete', string, object?][] = [
      ['add', 'post', '/entries', entry],
      ['edit', 'put', `/entries/${WORD}?version=2`, entry],
      ['delete', 'delete', `/entries/${WORD}`],
      ['submit', 'post', '/submit', { ids }],
      ['check', 'post', '/check', { ids, ok: true }],
      ['publish', 'post', '/publish', { ids }],
      ['take off', 'post', '/take-off', { ids }],
      ['prepared', 'post', '/list/fr/prepared', {}],
      ['submit all', 'post', '/list/fr/submit', {}],
      ['check all', 'post', '/list/fr/check', {}],
      ['publish all', 'post', '/list/fr/publish', {}],
      ['beta', 'put', '/list/fr/beta', { on: true }],
      ['switches', 'put', '/policy', { on: false, speechCheck: false }],
      ['language', 'post', '/list', language],
      ['import', 'post', '/import', { format: LU_PACK, dry: true, entries: [entry] }],
      ['voice', 'patch', `/audio/${VOICE}`, { ok: true }],
      ['report', 'patch', '/reports/report-1', { open: false }],
    ];
    const allowed = async (sections: AccessMatrix['sections']) => {
      const token = await member(sections);
      const out: string[] = [];
      for (const [name, method, path, body] of steps) {
        const { status } = await call(token, method, path, body);
        expect([200, 403], name).toContain(status);
        if (status === 200) out.push(name);
      }
      return out;
    };
    expect(await allowed({ dashboard: ['view'] })).toEqual([]);
    expect(await allowed({ language_universe: ['view'], language_review: ['view'] })).toEqual([]);
    expect(await allowed({ language_universe: ['view', 'create', 'edit'] })).toEqual(['add', 'edit', 'submit', 'submit all', 'language']); // prettier-ignore
    expect(await allowed({ language_review: ['view', 'manage'] })).toEqual(['check', 'check all', 'voice']);
    expect(await allowed({ language_universe: ['view', 'manage'] })).toEqual(['publish', 'take off', 'prepared', 'publish all', 'beta', 'switches']); // prettier-ignore
    expect(await allowed({ language_files: ['view', 'create'] })).toEqual(['import']);
    expect(await allowed({ language_reports: ['view', 'manage'] })).toEqual(['report']);
  });

  it('checks: right, or back with a word on what is wrong', async () => {
    await call(owner, 'post', '/check', { ids: [WORD], ok: false }).expect(400);
    await call(owner, 'post', '/check', { ids: ['../policy'], ok: true }).expect(400);
    expect(sc.calls).toEqual([]);
    const ids = [WORD, 'fr:word:hello'];
    const r = await call(owner, 'post', '/check', { ids, ok: false, note: 'Accent missing' }).expect(200);
    expect(r.body).toMatchObject({ done: 1, left: [{ id: 'fr:word:hello' }] });
    expect(sc.calls[0]).toMatchObject({ path: '/move', body: { ids, to: 'draft', note: 'Accent missing' } });
    expect((await audits('languages.send_back'))[0]).toMatchObject({ reason: 'Accent missing', metadata: { asked: 2, done: 1 } }); // prettier-ignore
    await call(owner, 'post', '/publish', { ids }).expect(200);
    expect((await audits('languages.publish'))[0]!.metadata).toMatchObject({ ids, done: 1 });
  });

  it('takes a whole language a step further, and opens it as Beta', async () => {
    await call(owner, 'post', '/list/fr/publish', {}).expect(200);
    expect(sc.calls[0]).toMatchObject({ path: '/course', actor: ownerId, body: { lang: 'fr', to: 'published' } }); // prettier-ignore
    expect((await audits('languages.publish'))[0]!.metadata).toMatchObject({ all: true, done: 3 });
    await call(owner, 'put', '/list/fr/beta', { on: 'yes' }).expect(400);
    await call(owner, 'put', '/list/fr/beta', { on: true }).expect(200);
    expect(sc.calls[1]).toMatchObject({ path: '/beta', body: { lang: 'fr', on: true } });
    expect(await audits('languages.beta_on')).not.toHaveLength(0);
  });

  it('changes an entry only as the version that was open, and never its name', async () => {
    await call(owner, 'put', `/entries/${WORD}`, entry).expect(409);
    await call(owner, 'put', '/entries/fr:word:other?version=2', entry).expect(409);
    expect(sc.calls).toEqual([]);
    await call(owner, 'put', `/entries/${WORD}?version=2`, entry).expect(200);
    expect(sc.calls[0]).toMatchObject({ method: 'PUT', path: '/entries?version=2', body: entry });
    await call(owner, 'post', '/entries', { ...entry, source: '' }).expect(400);
  });

  it('adds a language once, and changes only one that is there', async () => {
    await call(owner, 'post', '/list', { ...language, code: 'fr' }).expect(409);
    await call(owner, 'put', '/list/nl', language).expect(404);
    await call(owner, 'post', '/list', language).expect(200);
    await call(owner, 'post', '/list', { ...language, code: 'NL!' }).expect(400);
    expect((await audits('languages.language.add'))[0]!.target_id).toBe('nl');
  });

  it('imports in pieces, and logs only what was really changed', async () => {
    const before = (await audits('languages.import')).length;
    const pack = { format: LU_PACK, dry: true, entries: Array(200).fill(entry) };
    await call(owner, 'post', '/import', pack).expect(200);
    expect(await audits('languages.import')).toHaveLength(before);
    await call(owner, 'post', '/import', { ...pack, dry: false }).expect(200);
    expect((await audits('languages.import'))[0]!.metadata).toMatchObject({ sent: 200, added: 200 });
    await call(owner, 'post', '/import', { ...pack, entries: Array(201).fill(entry) }).expect(400);
    await call(owner, 'post', '/import', { ...pack, format: 'other' }).expect(400);
  });

  it('gives a course as a file only after a second admin says yes', async () => {
    await call(owner, 'post', '/export', { lang: 'fr' }).expect(400);
    const asked = await call(owner, 'post', '/export', { lang: 'fr', level: 'a1' }).set(REASON).expect(202);
    expect(asked.body).toMatchObject({ requested: true });
    expect(asked.body.entries).toBeUndefined();
    const at = (token: string, path: string, body = {}) =>
      request(t.server).post(`/api/v1/downloads/${asked.body.id}/${path}`).set('authorization', `Bearer ${token}`).send(body); // prettier-ignore
    await at(owner, 'file').expect(409);
    await at(owner, 'decision', { decision: 'approve' }).expect(409);
    const second = (await t.adminToken('super_admin', 'lu.second@example.invalid')).token;
    await at(second, 'decision', { decision: 'approve' }).expect(200);
    const file = await at(owner, 'file').expect(200);
    expect(file.headers['content-disposition']).toContain('language-universe-fr-a1.json');
    expect(file.body).toMatchObject({ format: LU_PACK, entries: [entry] });
  });

  it('takes a voice in, plays only sound, and says who approved it', async () => {
    const about = new URLSearchParams({ entry: WORD, kind: 'native', speaker: 'Demo speaker', licence: 'Own work', source: 'Recorded for this test' }); // prettier-ignore
    const send = (q: string, b: Buffer) =>
      call(owner, 'post', `/audio?${q}`).set('content-type', 'application/octet-stream').send(b);
    await send(`${about}`, Buffer.alloc(5000, 1)).expect(200);
    expect(sc.calls[0]).toMatchObject({ method: 'POST', bytes: 5000 });
    expect(sc.calls[0]!.path).toContain('kind=native');
    await send(`${about}`, Buffer.alloc(950_000)).expect(413);
    await send('entry=fr:word:thanks&kind=native', Buffer.alloc(10)).expect(400);
    const heard = await call(owner, 'get', `/audio/${VOICE}`).expect(200);
    expect(heard.headers['content-type']).toBe('audio/mpeg');
    await call(owner, 'get', `/audio/${'b'.repeat(24)}`).expect(404);
    await call(owner, 'patch', `/audio/${VOICE}`, { ok: true }).expect(200);
    expect(await audits('languages.audio.approve')).not.toHaveLength(0);
  });
});
