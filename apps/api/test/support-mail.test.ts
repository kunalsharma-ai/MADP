import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { sql } from 'drizzle-orm';
import type { Transporter } from 'nodemailer';
import { signPanelAdmin } from '@madp/connectors';
import { Database } from '../src/db/database.js';
import { FieldCrypto } from '../src/crypto/field-crypto.js';
import { MailSender } from '../src/engagement/mail-sender.js';
import { SupportMailer } from '../src/support/support-mailer.js';
import { assertFilled, renderSupportMail, supportMailTheme } from '../src/support/support-mail-template.js';
import { startTestApp } from './helpers.js';

/**
 * Each panel's own mail server and its branded support e-mail (Kunal, 9 Dec 2026). A panel with its own server sends
 * only through it; a panel without one uses the shared server. A Ticket desk reply or "solved" queues the panel's
 * branded mail in Sending control's outbox, which leaves only while the switches are on, never to a teen or a DEMO
 * member. No real mail server is touched: a fake records what would be handed to SMTP.
 */
const SECRET = 'demo-panel-admin-secret-0123456789abcdef0123';
const ADULT = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const TEEN = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const REASON = 'Testing per-panel e-mail';

function fakePanel() {
  const read = (req: IncomingMessage) =>
    new Promise<string>((r) => {
      let s = '';
      req.on('data', (c) => (s += c));
      req.on('end', () => r(s));
    });
  const status: Record<string, string> = { [ADULT]: 'open', [TEEN]: 'open' };
  const server: Server = createServer(async (req, res) => {
    const raw = await read(req);
    const h = (k: string) => String(req.headers[k] ?? '');
    const want = await signPanelAdmin(SECRET, {
      timestamp: h('x-madp-timestamp'),
      nonce: h('x-madp-nonce'),
      method: req.method!,
      path: req.url!,
      origin: h('x-madp-origin'),
      actor: h('x-madp-actor'),
      body: raw,
    });
    const send = (code: number, body: unknown) => {
      res.writeHead(code, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (h('x-madp-signature') !== want)
      return send(401, { status: 'error', code: 'admin_auth', message: 'Bad' });
    const url = new URL(req.url!, 'http://x');
    const body = raw ? JSON.parse(raw) : undefined;
    const ok = (data: unknown) => send(200, { status: 'success', data });
    const V = '/api/v1/admin/tickets';
    const full = url.searchParams.get('full') === '1';
    for (const id of [ADULT, TEEN]) {
      const teen = id === TEEN;
      if (url.pathname === `${V}/${id}`)
        return ok({
          id,
          no: teen ? 'MFR-T-2' : 'MFR-T-1',
          member: { id: 'm1', segment: teen ? 'teen' : 'b2c' },
          from: { name: 'Asha Verma', email: full ? 'asha@example.invalid' : 'as***@example.invalid' },
        });
      if (url.pathname === `${V}/${id}/reply`) {
        if (body.status) status[id] = body.status;
        return ok({ id: 'c1', internal: body.internal, status: status[id], emailSent: false });
      }
      if (url.pathname === `${V}/${id}/status`) {
        const before = status[id];
        status[id] = body.status;
        return ok({ before: { status: before }, after: { status: body.status } });
      }
    }
    return send(404, { status: 'error', code: 'not_found', message: 'Not found' });
  });
  return { server };
}

let t: Awaited<ReturnType<typeof startTestApp>>;
let panel: ReturnType<typeof fakePanel>;
let superToken: string;
const sent: { to: string; from: string; replyTo?: string; subject: string; html: string; text: string }[] =
  [];
const q = async <R extends Record<string, unknown>>(query: ReturnType<typeof sql>) =>
  (await t.app.get(Database).db.execute<R>(query)).rows;
const api = (method: 'get' | 'put' | 'post' | 'delete', path: string, brand = 'all') =>
  request(t.server)
    [method](`/api/v1${path}`)
    .set('authorization', `Bearer ${superToken}`)
    .set('x-madp-brand', brand);

beforeAll(async () => {
  panel = fakePanel();
  await new Promise<void>((r) => panel.server.listen(0, '127.0.0.1', () => r()));
  const base = `http://127.0.0.1:${(panel.server.address() as AddressInfo).port}`;
  t = await startTestApp({ PANEL_ADMIN_API_SECRET: SECRET, MFR_ADMIN_API_BASE_URL: base });
  superToken = (await t.adminToken('super_admin')).token;
}, 120_000);
afterAll(async () => {
  await t?.stop();
  panel?.server.close();
});

describe('a mail server per panel', () => {
  it('saves T2O its own server (password encrypted, never returned) and leaves MFR on the shared one', async () => {
    await api('put', '/support/config/smtp')
      .send({
        host: 'shared.example.invalid',
        port: 465,
        secure: true,
        user: 'shared@example.invalid',
        password: 'shared-pass',
        enabled: true,
        reason: REASON,
      })
      .expect(200);
    await api('put', '/support/config/smtp')
      .send({
        panel: 't2o',
        host: 'mail.t2o.example.invalid',
        port: 465,
        secure: true,
        user: 'support@t2o.example.invalid',
        password: 't2o-secret-pass',
        enabled: true,
        reason: REASON,
      })
      .expect(200);
    const s = await api('get', '/support/config/settings').expect(200);
    expect(s.body.smtpPanels.t2o).toMatchObject({
      host: 'mail.t2o.example.invalid',
      user: 'support@t2o.example.invalid',
      passwordSet: true,
    });
    expect(s.body.smtpPanels.mfr).toBeNull();
    expect(s.body.smtpUses).toEqual({ t2o: 'own', mfr: 'shared', mho: 'shared' });
    expect(JSON.stringify(s.body)).not.toContain('t2o-secret-pass');
    const [row] = await q<{ secret_enc: string }>(
      sql`select secret_enc from support_setting where key = 'smtp.t2o'`,
    );
    expect(row!.secret_enc).not.toContain('t2o-secret-pass');

    const mailer = t.app.get(SupportMailer);
    const host = async (p: string) =>
      ((await mailer.transporter(p)) as unknown as { options: { host: string } }).options.host;
    expect(await host('t2o')).toBe('mail.t2o.example.invalid');
    expect(await host('mfr')).toBe('shared.example.invalid');
    const [a] = await q<{ target_id: string; panel: string }>(
      sql`select target_id, panel from audit_event where action = 'support.smtp.update' order by id desc limit 1`,
    );
    expect(a).toMatchObject({ target_id: 'smtp.t2o', panel: 't2o' });
  });

  it("a panel's own switch off holds its mail: it never falls back to the shared server", async () => {
    await api('put', '/support/config/smtp')
      .send({
        panel: 't2o',
        host: 'mail.t2o.example.invalid',
        port: 465,
        secure: true,
        user: 'support@t2o.example.invalid',
        enabled: false,
        reason: REASON,
      })
      .expect(200);
    const mailer = t.app.get(SupportMailer);
    expect(await mailer.transporter('t2o')).toBeNull();
    expect(await mailer.smtpState('t2o')).toBe('none');
    // the saved password stays when it is left out
    const s = await api('get', '/support/config/settings').expect(200);
    expect(s.body.smtpPanels.t2o.passwordSet).toBe(true);
    // removing the own server puts T2O back on the shared one
    await api('delete', '/support/config/smtp/t2o').expect(400);
    await api('delete', `/support/config/smtp/t2o?reason=${encodeURIComponent(REASON)}`).expect(200);
    expect(await mailer.smtpState('t2o')).toBe('shared');
    await api('put', '/support/config/smtp')
      .send({ panel: 'xyz', host: 'h', port: 1, secure: false, user: '', enabled: true, reason: REASON })
      .expect(400);
  });

  it('Test login on a panel with no server of its own says so and sends nothing', async () => {
    const r = await api('post', '/support/config/smtp/test?panel=mho').expect(200);
    expect(r.body).toEqual({ ok: false, message: 'No mail server saved for MHO' });
  });
});

describe('the branded support e-mail', () => {
  it("carries each panel's logo, signature, legal footer and privacy link, with nothing left to fill", async () => {
    const mailer = t.app.get(SupportMailer);
    for (const p of ['t2o', 'mfr', 'mho']) {
      const b = await mailer.brand(p);
      const m = renderSupportMail(b, {
        kind: 'resolved',
        ticketNo: `${p.toUpperCase()}-1`,
        firstName: 'Asha Verma',
        message: 'Points added.',
      });
      // The panel's own look from its mailer pack: wordmark, hero artwork, colours, a VML button for Outlook.
      const th = supportMailTheme(p);
      expect(m.html).toContain(th.logo!);
      expect(m.html).toContain(th.art.resolved!);
      expect(m.html).toContain(th.stage);
      expect(m.html).toContain('v:roundrect');
      expect(m.html).toContain('Your ticket is');
      expect(b.supportEmail).toMatch(/^support@/);
      expect(m.html).toContain(`mailto:${b.supportEmail}`);
      expect(m.text).toContain(`Questions? ${b.supportEmail}`);
      expect(m.html).toContain('Frequent Research Fieldwork Solutions');
      expect(b.privacyUrl).toMatch(/^https:\/\//);
      expect(m.html).toContain(b.privacyUrl!);
      expect(m.text).toContain('Hi Asha,');
      expect(m.text).toContain(b.signature);
      expect(m.subject).toContain('solved');
      expect(m.html).not.toMatch(/\{\{|\{[a-z_]+\}/i);
    }
    expect(() => assertFilled('Hi {oswald},')).toThrow(/\{oswald\}/);
    expect(() => assertFilled('Hi {{ member_first_name }}')).toThrow();
  });

  it("a test mail goes only to the test list, through the panel's server", async () => {
    const sender = t.app.get(MailSender);
    sender.transportOverride = {
      sendMail: async (m: (typeof sent)[number]) => {
        sent.push(m);
        return { messageId: 'x' };
      },
    } as unknown as Transporter;
    await api('post', '/support/config/mail-test')
      .send({ panel: 'mho', to: 'qa@example.invalid', kind: 'reply' })
      .expect(403);
    await api('put', '/communications/sending/test-addresses')
      .send({ addresses: ['qa@example.invalid'], reason: REASON })
      .expect(200);
    const r = await api('post', '/support/config/mail-test')
      .send({ panel: 'mho', to: 'qa@example.invalid', kind: 'resolved' })
      .expect(200);
    expect(r.body.ok).toBe(true);
    const m = sent.at(-1)!;
    expect(m.to).toBe('qa@example.invalid');
    expect(m.subject).toMatch(/^\[TEST\] Your .* support ticket is solved/);
    expect(m.html).toContain('/mailers/mho-patient/brand/mho-logo.png');
    expect(m.from).toContain('myhealthopinions');
    // A member's Reply goes to the brand's support address, not the SMTP mailbox (Kunal, 9 Dec 2026).
    expect(m.replyTo).toBe('support@myhealthopinions.com');
  });

  it("the Mailer library shows each panel's support mails, read-only, with sample words", async () => {
    const r = await api('get', '/communications/mailers/support').expect(200);
    const mails = r.body.mails as {
      panel: string;
      kind: string;
      subject: string;
      html: string;
      text: string;
    }[];
    for (const p of ['t2o', 'mfr', 'mho'])
      for (const kind of ['resolved', 'reply']) {
        const m = mails.find((x) => x.panel === p && x.kind === kind)!;
        expect(m.subject).toContain('SAMPLE-10088');
        expect(m.html).toContain(supportMailTheme(p).art[kind as 'resolved' | 'reply']!);
        expect(m.text).toContain('Hi Asha,');
        expect(() => assertFilled(m.subject, m.html, m.text)).not.toThrow();
      }
    const one = await api('get', '/communications/mailers/support?panel=mfr').expect(200);
    expect(new Set(one.body.mails.map((m: { panel: string }) => m.panel))).toEqual(new Set(['mfr']));
  });

  it("Reply-to follows the panel's own setting, and empty falls back to the brand's support address", async () => {
    const put = (replyTo: string) =>
      api('put', '/support/config/settings').send({ panels: { t2o: { replyTo } }, reason: REASON });
    await put('not-an-address').expect(400);
    await put('help@turn2opinion.com').expect(200);
    const mailer = t.app.get(SupportMailer);
    expect(await mailer.replyToFor('t2o')).toBe('help@turn2opinion.com');
    await put('').expect(200);
    expect(await mailer.replyToFor('t2o')).toBe('support@turn2opinion.com');
    expect(await mailer.replyToFor('mfr')).toBe('support@myfrequentrewards.com');
  });
});

describe('Ticket desk reply and "solved" mails', () => {
  it('queue the branded mail for an adult, never for a teen, and nothing leaves while Sending control is off', async () => {
    const reply = await api('post', `/panel/tickets/${ADULT}/reply`, 'mfr')
      .send({ message: 'We added your points.' })
      .expect(201);
    expect(reply.body.memberMail).toBe('queued');
    const teen = await api('post', `/panel/tickets/${TEEN}/reply`, 'mfr')
      .send({ message: 'We checked it.' })
      .expect(201);
    expect(teen.body.memberMail).toBe('teen');
    const note = await api('post', `/panel/tickets/${ADULT}/reply`, 'mfr')
      .send({ message: 'internal only', internal: true })
      .expect(201);
    expect(note.body.memberMail).toBeUndefined();
    const solved = await api('post', `/panel/tickets/${ADULT}/status`, 'mfr')
      .send({ status: 'resolved' })
      .expect(201);
    expect(solved.body.memberMail).toBe('queued');
    // closing a solved ticket sends nothing more
    const closed = await api('post', `/panel/tickets/${ADULT}/status`, 'mfr')
      .send({ status: 'closed' })
      .expect(201);
    expect(closed.body.memberMail).toBeUndefined();

    const rows = await q<{
      id: string;
      source: string;
      panel: string;
      subject: string;
      body_html: string;
      to_enc: string;
      status: string;
    }>(sql`select * from mail_outbox where source = 'support' order by created_at`);
    expect(rows).toHaveLength(2);
    expect(rows[0]!.subject).toMatch(/^A reply from .+ support \[MFR-T-1\]$/);
    expect(rows[1]!.subject).toMatch(/^Your .+ support ticket is solved \[MFR-T-1\]$/);
    expect(rows.every((r) => r.panel === 'mfr' && r.status === 'queued')).toBe(true);
    expect(t.app.get(FieldCrypto).decrypt(rows[0]!.to_enc)).toBe('asha@example.invalid');
    expect(rows[0]!.body_html).toContain('We added your points.');

    // Sending control is off (the default): the mails wait
    const sender = t.app.get(MailSender);
    const before = sent.length;
    await q(sql`update mail_outbox set data_mode = 'live' where source = 'support'`);
    const r1 = await sender.sendDue();
    expect(r1.sent).toBe(0);
    expect(sent.length).toBe(before);

    // master and brand switches on: they go, from the brand's own address
    await api('put', '/communications/sending/live').send({ live: true, reason: REASON }).expect(200);
    await api('put', '/communications/sending/panels/mfr').send({ live: true, reason: REASON }).expect(200);
    const r2 = await sender.sendDue();
    expect(r2.sent).toBe(2);
    const out = sent.slice(before);
    expect(out.every((m) => m.to === 'asha@example.invalid' && m.from.includes('myfrequentrewards'))).toBe(
      true,
    );
    expect(out[1]!.html).toContain('/mailers/mfr-system/brand/mfr-logo.png');
    await api('put', '/communications/sending/live').send({ live: false, reason: REASON }).expect(200);
  });

  it('a DEMO panel ticket is never e-mailed, whatever the switches say', async () => {
    await api('post', `/panel/tickets/${ADULT}/reply`, 'mfr')
      .send({ message: 'Another note for you.' })
      .expect(201);
    const [row] = await q<{ data_mode: string }>(
      sql`select data_mode from mail_outbox where source = 'support' order by created_at desc limit 1`,
    );
    expect(row!.data_mode).toBe('demo');
    await api('put', '/communications/sending/live').send({ live: true, reason: REASON }).expect(200);
    const r = await t.app.get(MailSender).sendDue();
    expect(r.sent).toBe(0);
    expect(r.skipped).toBe(1);
    await api('put', '/communications/sending/live').send({ live: false, reason: REASON }).expect(200);
  });
});
