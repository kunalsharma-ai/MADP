import { describe, expect, it } from 'vitest';
import {
  explainMailError,
  mailStatusReason,
  safeMailError,
  type MailReasonContext,
  type MailReasonRow,
} from './mail-reasons.js';

const now = new Date('2026-12-11T08:00:00Z');
const ctx = (o: Partial<MailReasonContext> = {}): MailReasonContext => ({
  now,
  masterLive: true,
  brandLive: () => true,
  dailyLimit: () => 500,
  sentLast24h: () => 0,
  quiet: () => ({ start: 21, end: 8 }),
  ...o,
});
const row = (o: Partial<MailReasonRow> = {}): MailReasonRow => ({
  panel: 't2o',
  source: 'campaign',
  status: 'queued',
  dataMode: 'live',
  notBefore: new Date(now.getTime() - 60_000),
  sentAt: null,
  attempts: 0,
  lastError: null,
  reason: null,
  ...o,
});

describe('safeMailError', () => {
  it('masks addresses and drops secrets', () => {
    const s = safeMailError(
      'Invalid login: 535 user someone.real@gmail.com password=hunter2 smtp://bob:pw@mail.x.com AUTH PLAIN AGJvYkBleGFtcGxlLmNvbQBodW50ZXIyMTIz',
    )!;
    expect(s).not.toContain('someone.real@gmail.com');
    expect(s).toContain('so***@gm***.com');
    expect(s).not.toContain('hunter2');
    expect(s).not.toContain('bob:pw');
    expect(s).not.toContain('AGJvYkBleGFtcGxlLmNvbQBodW50ZXIyMTIz');
  });
  it('keeps ordinary words', () => {
    expect(safeMailError('Invalid login: 535-5.7.8 Username and Password not accepted')).toBe(
      'Invalid login: 535-5.7.8 Username and Password not accepted',
    );
  });
});

describe('explainMailError', () => {
  it.each([
    ['Invalid login: 535 Authentication failed', "The mail server refused MADP's login"],
    ['connect ETIMEDOUT 1.2.3.4:587', 'MADP could not reach the mail server'],
    ['550 5.1.1 <x@y.com>: Recipient address rejected: User unknown', "The member's mailbox refused it"],
    ['421 Too many connections, try again later', 'The mail server asked MADP to slow down'],
    ['self signed certificate in certificate chain', 'The secure connection to the mail server failed'],
    ['something odd', 'The mail server returned an error'],
  ])('%s', (e, title) => expect(explainMailError(e).title).toBe(title));
});

describe('mailStatusReason', () => {
  it('queued and due: names the switch or limit that holds it', () => {
    expect(mailStatusReason(row(), ctx({ masterLive: false })).title).toBe(
      'Waiting: the master switch is off',
    );
    expect(mailStatusReason(row(), ctx({ brandLive: () => false })).title).toBe(
      'Waiting: T2O sending is off',
    );
    expect(mailStatusReason(row(), ctx({ sentLast24h: () => 500 })).title).toBe(
      'Waiting: T2O daily limit reached',
    );
    expect(mailStatusReason(row(), ctx()).title).toBe('Goes out in the next run');
    expect(mailStatusReason(row({ lastError: 'No mail server ready for T2O: save it' }), ctx()).title).toBe(
      'Waiting: no mail server is ready for this brand',
    );
  });
  it('a test mail ignores the switches', () => {
    expect(mailStatusReason(row({ source: 'test' }), ctx({ masterLive: false })).title).toBe(
      'Goes out in the next run',
    );
  });
  it('queued for later: quiet hours or a retry, with the time', () => {
    const later = new Date(now.getTime() + 3_600_000);
    const q = mailStatusReason(row({ notBefore: later }), ctx());
    expect(q.title).toBe('Waiting for its planned time');
    expect(q.detail).toContain('21:00–08:00');
    expect(q.at).toBe(later.toISOString());
    const r = mailStatusReason(
      row({ notBefore: later, attempts: 2, lastError: 'connect ECONNREFUSED' }),
      ctx(),
    );
    expect(r.title).toBe('Waiting to try again');
    expect(r.detail).toContain('2 of 5');
  });
  it('DEMO rows are never mailed', () => {
    expect(mailStatusReason(row({ dataMode: 'demo' }), ctx()).title).toBe('Will be skipped: DEMO member');
    expect(
      mailStatusReason(row({ status: 'skipped', lastError: 'DEMO member: never e-mailed' }), ctx()).title,
    ).toBe('DEMO member: never e-mailed');
  });
  it('failed, cancelled, stopped, dropped', () => {
    const f = mailStatusReason(
      row({ status: 'failed', attempts: 5, lastError: 'Invalid login: 535 pass=abc' }),
      ctx(),
    );
    expect(f.title).toBe("The mail server refused MADP's login");
    expect(f.error).not.toContain('abc');
    expect(
      mailStatusReason(row({ status: 'cancelled', lastError: 'Cancelled: wrong template' }), ctx()),
    ).toMatchObject({
      title: 'Cancelled by an admin',
      detail: 'Reason given: wrong template',
    });
    expect(mailStatusReason(row({ status: 'cancelled', lastError: 'Stopped: emergency' }), ctx()).title).toBe(
      'Stopped with "Stop all"',
    );
    expect(
      mailStatusReason(row({ status: 'cancelled', lastError: 'Dropped: more than 48 hours late' }), ctx())
        .title,
    ).toBe('Dropped by the sender: more than 48 hours late');
  });
});

describe('mails a panel sends itself (17 Dec 2026)', () => {
  it('panel_sent says the panel mailed it, not MADP', () => {
    const r = mailStatusReason(
      row({ source: 'guardian', panel: 'mfr', status: 'panel_sent', sentAt: now }),
      ctx({ masterLive: false }),
    );
    expect(r.title).toBe('Sent by MFR itself');
    expect(r.detail).toMatch(/not through MADP/);
    expect(r.at).toBe(now.toISOString());
  });
  it('panel_failed explains the console e-mail switch', () => {
    const r = mailStatusReason(
      row({
        source: 'guardian',
        panel: 'mfr',
        status: 'panel_failed',
        lastError: 'E-mails from the console are off for this brand',
      }),
      ctx(),
    );
    expect(r.title).toBe('MFR did not send it');
    expect(r.detail).toMatch(/Feature switches/);
    expect(r.error).toMatch(/console are off/);
  });
});
