import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AccessMatrix } from '@madp/contracts';
import { ConnectClient } from '../src/connect/connect-client.js';
import { Connect } from '../src/connect/connect.service.js';
import { Database } from '../src/db/database.js';
import { startTestApp } from './helpers.js';

/**
 * Digital Library Management. A stand-in for SampConnect keeps the shape of its library API; what is tested is MADP's
 * part: who may take which step, what is sent on, the audit trail, the admins' names and the pictures.
 */
const KEY = 'scmadp_demo-madp-library-key-0123456789abcdef';
type Call = { method: string; path: string; actor: string; key: string; body: unknown; bytes: number };

function fakeLibrary() {
  const calls: Call[] = [];
  const ctl = { old: false };
  const desk = {
    langs: [{ id: 'hi', name: 'Hindi', own: 'हिन्दी', on: true, n: 3 }],
    genres: [{ id: 'fiction', name: 'Stories & Fiction', on: true, n: 3 }],
    ages: [{ id: 'kids', name: 'Kids', on: true, n: 1 }],
    collections: [
      { id: 'first', title: 'First' },
      { id: 'second', title: 'Second' },
    ] as { id: string; title: string }[],
  };
  const book = (id: string, by: string) => ({ id, title: 'A Demo Book', lang: 'hi', by, log: [{ by, what: 'added' }], parts: 1 }); // prettier-ignore
  const server: Server = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on('data', (d: Buffer) => parts.push(d));
    req.on('end', () => {
      const send = (status: number, body: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      const no = (status: number, message: string) => send(status, { error: { code: 'X', message } });
      const raw = Buffer.concat(parts);
      if (req.url === '/api/v1/learning/books/pictures/good') {
        res.writeHead(200, { 'content-type': 'image/png' });
        return res.end(Buffer.from('demo-picture'));
      }
      if (req.url === '/api/v1/learning/books/pictures/page') {
        res.writeHead(200, { 'content-type': 'text/html' });
        return res.end('<script>1</script>');
      }
      const path = req.url!.replace('/api/v1/panel-network/admin/library', '');
      if (ctl.old) return no(404, `Cannot ${req.method} ${req.url}`);
      const actor = String(req.headers['x-madp-actor']);
      const body =
        req.headers['content-type'] === 'application/json' && raw.length ? JSON.parse(`${raw}`) : null;
      const key = String(req.headers.authorization);
      calls.push({ method: req.method!, path, actor, key, body, bytes: raw.length });
      if (path === '') return send(200, desk);
      if (path.startsWith('/books?')) return send(200, { items: [book('b1', actor), book('b2', `madp:${actor}`), book('b3', 'library')], n: 3 }); // prettier-ignore
      if (path === '/move')
        return send(200, { moved: body.ids.slice(0, 1), stayed: body.ids.slice(1).map((id: string) => ({ id, title: id, why: ['No licence'] })) }); // prettier-ignore
      if (path === '/bulk')
        return send(200, { rows: body.books.map((b: { title: string }, i: number) => ({ row: i, title: b.title, errors: [], missing: [], twin: null, id: body.dry ? null : `n${i}` })), added: body.dry ? 0 : body.books.length }); // prettier-ignore
      if (/^\/books\/[^/]+\/pieces\//.test(path)) return send(200, { n: 0, size: raw.length });
      if (/^\/books\/[^/]+\/file/.test(path)) return send(200, { book: book('b1', actor) });
      if (path === '/collections') {
        desk.collections = body.collections;
        return send(200, desk);
      }
      if (path.startsWith('/shelves/')) {
        const [, , kind, id] = path.split('/') as [string, string, 'langs' | 'genres' | 'ages', string];
        if (req.method === 'DELETE' && ['hi', 'fiction', 'kids'].includes(id)) return no(404, 'Not there');
        desk[kind] = desk[kind].filter((x) => x.id !== id) as never;
        if (req.method === 'PUT') (desk[kind] as object[]).push({ id, n: 0, ...body });
        return send(200, desk);
      }
      if (path.startsWith('/log')) return send(200, { items: [{ by: actor, what: 'added' }], n: 1 });
      if (path.startsWith('/reports')) return send(200, req.method === 'GET' ? [] : {});
      if (path === '/template') return send(200, desk);
      return send(200, book('b1', actor));
    });
  });
  return { server, calls, ctl, desk };
}

let t: Awaited<ReturnType<typeof startTestApp>>;
let lib: ReturnType<typeof fakeLibrary>;
let owner: string;
let ownerId: string;
const call = (
  token: string,
  method: 'get' | 'post' | 'put' | 'patch' | 'delete',
  path: string,
  body?: object,
) => {
  const r = request(t.server)[method](`/api/v1${path}`).set('authorization', `Bearer ${token}`);
  return body ? r.send(body) : r;
};
const audits = async (action: string) =>
  (
    await t.app
      .get(Database)
      .db.execute(sql`select * from audit_event where action = ${action} order by id desc`)
  ).rows as { target_id: string; reason: string | null; metadata: Record<string, unknown> }[];
let n = 0;
/** A signed-in admin whose rights are exactly these, given on the Users screen's own route. */
async function member(sections: AccessMatrix['sections']) {
  const { token } = await t.adminToken('standard_member', `lib${++n}@example.invalid`);
  const { id } = (await call(token, 'get', '/auth/me')).body;
  await call(owner, 'put', `/admins/${id}`, {
    access: { sections, locked: [], special: [] },
    reason: 'Rights for the test',
  }).expect(200);
  return token;
}

describe('Digital Library Management', () => {
  beforeAll(async () => {
    lib = fakeLibrary();
    await new Promise<void>((r) => lib.server.listen(0, '127.0.0.1', () => r()));
    const base = `http://127.0.0.1:${(lib.server.address() as AddressInfo).port}`;
    t = await startTestApp({ REQUIRE_MFA: 'false', RATE_LIMIT_PER_MINUTE: '5000' });
    owner = (await t.adminToken('super_admin', 'lib.owner@example.invalid')).token;
    ownerId = (await call(owner, 'get', '/auth/me')).body.id;
    const connect = t.app.get(Connect);
    // not connected yet: said in words, not as an error of the server
    const no = await call(owner, 'get', '/library').expect(503);
    expect(no.body.message).toContain('not connected');
    connect.client = async () => new ConnectClient(base, KEY);
  }, 120_000);
  beforeEach(() => {
    lib.calls.length = 0;
    lib.ctl.old = false;
  });
  afterAll(async () => {
    await t?.stop();
    lib.server.close();
  });

  it('needs a login, and calls SampConnect with MADP’s key and the admin’s id', async () => {
    await request(t.server).get('/api/v1/library').expect(401);
    expect((await call(owner, 'get', '/library').expect(200)).body.langs[0].id).toBe('hi');
    expect(lib.calls).toEqual([
      expect.objectContaining({ method: 'GET', path: '', actor: ownerId, key: `Bearer ${KEY}` }),
    ]);
  });

  it('shows admins by name', async () => {
    const { items } = (await call(owner, 'get', '/library/books?lang=hi&state=draft').expect(200)).body;
    expect(lib.calls[0]!.path).toMatch(/lang=hi/);
    expect(items[0].by).toBe(items[1].by);
    expect(items[0].by).not.toContain(ownerId);
    expect(items[2].by).toBe('library');
    expect((await call(owner, 'get', '/library/history').expect(200)).body.items[0].by).toBe(items[0].by);
  });

  it('keeps each step behind its own right, also by a direct address', async () => {
    const reader = await member({ library: ['view'] });
    const uploader = await member({ library: ['view', 'create'] });
    const publisher = await member({ library: ['view', 'manage'] });
    const remover = await member({ library: ['view', 'delete'] });
    const curator = await member({ library_categories: ['view', 'create'] });
    const nobody = await member({ dashboard: ['view'] });
    const book = { book: { title: 'A Demo Book', lang: 'hi', genres: ['fiction'] } };
    const ids = ['b1'];
    const steps: [string, 'post' | 'put', string, object][] = [
      ['add', 'post', '/library/books', book],
      ['submit', 'post', '/library/submit', { ids, to: 'review' }],
      ['publish', 'post', '/library/publish', { ids, to: 'published' }],
      ['remove', 'post', '/library/remove', { ids, to: 'removed', note: 'Rights withdrawn' }],
      ['genre', 'post', '/library/genres/new-genre', { name: 'New genre' }],
      ['template', 'put', '/library/template', {}],
    ];
    const allowed = async (token: string) => {
      const out: string[] = [];
      for (const [name, method, path, body] of steps)
        if ((await call(token, method, path, body)).status !== 403) out.push(name);
      return out;
    };
    expect(await allowed(reader)).toEqual([]);
    expect(await allowed(uploader)).toEqual(['add', 'submit']);
    expect(await allowed(publisher)).toEqual(['publish']);
    expect(await allowed(remover)).toEqual(['remove']);
    expect(await allowed(curator)).toEqual(['genre']);
    expect(await allowed(nobody)).toEqual([]);
    await call(reader, 'get', '/library/books').expect(200);
    await call(reader, 'get', '/library/history').expect(403);
    await call(nobody, 'get', '/library/books').expect(403);
  });

  it('sends key points on, for those who may edit a book only', async () => {
    const editor = await member({ library: ['view', 'edit'] });
    const uploader = await member({ library: ['view', 'create'] });
    const aid = { points: ['The lamp never stops'], words: [{ word: 'Keeper', means: 'Looks after the light' }], question: '' }; // prettier-ignore
    const path = '/library/books/b1/parts/2/aid';
    await call(uploader, 'put', path, aid).expect(403);
    lib.calls.length = 0;
    await call(editor, 'put', path, aid).expect(200);
    expect(lib.calls[0]).toMatchObject({ method: 'PUT', path: '/books/b1/parts/2/aid', body: aid });
    expect((await audits('library.book.keypoints'))[0]).toMatchObject({ target_id: 'b1', metadata: { chapter: 3 } }); // prettier-ignore
    await call(editor, 'put', path, { points: [''] }).expect(400);
    await call(editor, 'put', path, { words: [{ word: 'Keeper' }] }).expect(400);
  });

  it('puts pictures between the paragraphs, for those who may edit a book only', async () => {
    const reader = await member({ library: ['view'] });
    const at = '/library/books/b1/parts/2/art';
    const pic = '0197a1b2-0000-7000-8000-000000000001';
    const body = { pic, kind: 'diagram', after: 3, alt: 'How the lamp works', credit: 'Library team', licence: 'owner' }; // prettier-ignore
    await call(reader, 'post', at, body).expect(403);
    await call(reader, 'patch', `${at}/${pic}`, { state: 'off' }).expect(403);
    await call(reader, 'put', '/library/books/b1/cards', { on: false }).expect(403);
    lib.calls.length = 0;
    await call(owner, 'post', at, body).expect(200);
    await call(owner, 'post', at, { ...body, instead: 'photo-london' }).expect(200);
    await call(owner, 'patch', `${at}/photo-london`, { state: 'off' }).expect(200);
    await call(owner, 'delete', `${at}/${pic}`).expect(200);
    await call(owner, 'put', '/library/books/b1/cards', { on: false }).expect(200);
    expect(lib.calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST /books/b1/parts/2/art', 'POST /books/b1/parts/2/art', 'PATCH /books/b1/parts/2/art/photo-london', `DELETE /books/b1/parts/2/art/${pic}`, 'PUT /books/b1/cards']); // prettier-ignore
    expect(lib.calls[0]!.body).toEqual({ ...body, caption: '', link: '' });
    expect((await audits('library.book.picture.replace'))[0]).toMatchObject({ target_id: 'b1', metadata: { chapter: 3 } }); // prettier-ignore
    expect(await audits('library.book.picture.remove')).toHaveLength(1);
    // Nobody may use what a licence does not allow, or leave out what it shows.
    await call(owner, 'post', at, { ...body, licence: 'cc-by-nc' }).expect(400);
    await call(owner, 'post', at, { ...body, alt: '' }).expect(400);
    await call(owner, 'patch', `${at}/${pic}`, { state: 'wait' }).expect(400);
  });

  it('does not take a step through the address of another', async () => {
    await call(owner, 'post', '/library/submit', { ids: ['b1'], to: 'published' }).expect(400);
    await call(owner, 'post', '/library/publish', { ids: ['b1'], to: 'removed', note: 'Not here' }).expect(
      400,
    );
    await call(owner, 'post', '/library/remove', { ids: ['b1'], to: 'removed' }).expect(400);
    expect(lib.calls).toEqual([]);
  });

  it('writes what happened to the audit log, with the reason and the books that stayed', async () => {
    const r = await call(owner, 'post', '/library/publish', { ids: ['b1', 'b2'], to: 'published' }).expect(
      200,
    );
    expect(r.body.stayed[0].why).toEqual(['No licence']);
    expect((await audits('library.book.published'))[0]!.metadata).toMatchObject({ moved: ['b1'], stayed: 1 });
    await call(owner, 'post', '/library/remove', {
      ids: ['b1'],
      to: 'removed',
      note: 'Rights withdrawn',
    }).expect(200);
    expect((await audits('library.book.removed'))[0]).toMatchObject({
      target_id: 'b1',
      reason: 'Rights withdrawn',
    });
  });

  it('checks a sheet without adding, and logs only what was added', async () => {
    const books = [{ title: 'One' }, { title: 'Two' }];
    expect((await call(owner, 'post', '/library/bulk', { books }).expect(200)).body.added).toBe(0);
    expect(await audits('library.book.bulk')).toEqual([]);
    expect((await call(owner, 'post', '/library/bulk', { books, dry: false }).expect(200)).body.added).toBe(
      2,
    );
    expect((await audits('library.book.bulk'))[0]!.metadata).toMatchObject({ sent: 2, added: 2 });
    await call(owner, 'post', '/library/bulk', { books: Array(201).fill({ title: 'x' }) }).expect(400);
  });

  it('passes a file on in pieces under 1 MB', async () => {
    const send = (path: string, b: Buffer) =>
      call(owner, 'post', path).set('content-type', 'application/octet-stream').send(b);
    await send('/library/books/b1/pieces/0?set=demo-set-1', Buffer.alloc(900_000, 7)).expect(200);
    expect(lib.calls[0]).toMatchObject({ path: '/books/b1/pieces/0?set=demo-set-1', bytes: 900_000 });
    await send('/library/books/b1/pieces/0?set=demo-set-1', Buffer.alloc(1_100_000)).expect(413);
    await send('/library/books/b1/pieces/0?set=../x', Buffer.alloc(10)).expect(400);
    await call(owner, 'post', '/library/books/b1/file?format=epub&set=demo-set-1&of=1').expect(200);
    await call(owner, 'post', '/library/books/b1/file?format=exe&set=demo-set-1&of=1').expect(400);
    expect((await audits('library.book.file'))[0]!.metadata).toMatchObject({ format: 'epub' });
  });

  it('shows pictures only', async () => {
    const r = await call(owner, 'get', '/library/pictures/good').expect(200);
    expect(r.headers['content-type']).toBe('image/png');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    await call(owner, 'get', '/library/pictures/page').expect(404);
    await call(owner, 'get', '/library/pictures/none').expect(404);
  });

  it('adds languages, genres and collections without losing the others', async () => {
    const lang = { name: 'Bhojpuri', own: 'भोजपुरी', region: 'india' };
    const r = await call(owner, 'post', '/library/languages/bho', lang);
    expect([r.status, r.body.message]).toEqual([200, undefined]);
    await call(owner, 'post', '/library/languages/bho', lang).expect(409);
    await call(owner, 'put', '/library/genres/not-there', { name: 'Nothing' }).expect(404);
    await call(owner, 'delete', '/library/languages/bho').expect(200);
    // one that came with the library is switched off, never deleted
    await call(owner, 'delete', '/library/languages/hi').expect(409);

    await call(owner, 'put', '/library/collection-order', { ids: ['second', 'first'] }).expect(200);
    expect(lib.desk.collections.map((c) => c.id)).toEqual(['second', 'first']);
    await call(owner, 'delete', '/library/collections/first').expect(200);
    expect(lib.desk.collections.map((c) => c.id)).toEqual(['second']);
  });

  it('says so when SampConnect is an older build', async () => {
    lib.ctl.old = true;
    const r = await call(owner, 'get', '/library').expect(409);
    expect(r.body.message).toContain('older build');
  });
});
