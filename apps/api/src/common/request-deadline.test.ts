import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { afterAll, describe, expect, it } from 'vitest';
import { requestDeadline } from './request-deadline.js';

// express is not a direct dependency of the api; take the copy Nest's platform uses
const nestRequire = createRequire(createRequire(import.meta.url).resolve('@nestjs/platform-express'));
const express = nestRequire('express') as typeof import('express');
const app = express();
app.use(requestDeadline(0.1));
let lateSendThrew: unknown = 'not yet';
app.get('/slow', (_req, res) => {
  setTimeout(() => {
    try {
      res.status(200).json({ late: true });
      lateSendThrew = null;
    } catch (e) {
      lateSendThrew = e;
    }
  }, 250);
});
app.post('/slow', (_req, res) => void setTimeout(() => res.json({ late: true }), 250));
app.get('/fast', (_req, res) => void res.json({ ok: true }));
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
afterAll(() => void server.close());

describe('requestDeadline', () => {
  it('answers 504 JSON before the proxy would, and drops the late answer without an error', async () => {
    const t0 = Date.now();
    const res = await fetch(`${base}/slow`);
    expect(res.status).toBe(504);
    expect(Date.now() - t0).toBeLessThan(240);
    const body = (await res.json()) as { code: string; message: string };
    expect(body.code).toBe('still_working');
    expect(body.message).toMatch(/try again in a minute/);
    await new Promise((r) => setTimeout(r, 300));
    expect(lateSendThrew).toBeNull();
  });

  it('tells the admin not to press a write again', async () => {
    const res = await fetch(`${base}/slow`, { method: 'POST' });
    expect(res.status).toBe(504);
    expect(((await res.json()) as { message: string }).message).toMatch(/do not press the button again/);
  });

  it('leaves a quick answer alone', async () => {
    const res = await fetch(`${base}/fast`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
