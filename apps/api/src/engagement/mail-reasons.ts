import type { MailStatusReason } from '@madp/contracts';
import { maskEmail } from '../crypto/field-crypto.js';

/**
 * Why a mail in the Queue and log has the status it has, in plain words, for the hover card on its status badge.
 * Built when the list is read, from what the queue row already stores (status, not-before time, tries, last error)
 * and the switches and daily limits right now. Nothing here sends or changes a mail.
 */

/** How many tries a member mail gets before it is marked failed (mail-sender's RETRY_MINUTES). */
export const MAX_TRIES = 5;

/**
 * An error text from the mail server made safe to show: e-mail addresses masked, anything that looks like a
 * password, token or key dropped, and credentials in a URL hidden. Kept short.
 */
export function safeMailError(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = String(raw);
  // user:password@host in a connection URL
  s = s.replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, '$1***@');
  // key=value / key: value pairs that carry a secret
  s = s.replace(
    /\b(pass(word)?|pwd|secret|token|api[-_]?key|authorization)\s*[:=]\s*("[^"]*"|'[^']*'|\S+)/gi,
    '$1=***',
  );
  s = s.replace(/\b(bearer|basic)\s+\S+/gi, '$1 ***');
  // AUTH PLAIN / LOGIN payloads and other long base64-looking blobs
  s = s.replace(/\b[A-Za-z0-9+/]{24,}={0,2}/g, '***');
  // e-mail addresses
  s = s.replace(/[^\s<>()"',;:]+@[^\s<>()"',;:]+\.[a-z]{2,}/gi, (m) => maskEmail(m) ?? '***');
  s = s.replace(/\s+/g, ' ').trim();
  return s.length > 240 ? `${s.slice(0, 237)}...` : s;
}

/** A mail server error in plain words, with what to do about it. */
export function explainMailError(raw: string | null | undefined): { title: string; hint: string | null } {
  const e = String(raw ?? '');
  if (!e) return { title: 'The mail server did not accept it', hint: null };
  if (/no mail server ready/i.test(e))
    return {
      title: 'No mail server is ready for this brand',
      hint: 'Save the mail server and switch "Send e-mail to members" on in Support settings.',
    };
  if (/no sender address/i.test(e))
    return {
      title: 'No From address is set for this brand',
      hint: 'Set it in Support settings or Brands & settings.',
    };
  if (/EAUTH|invalid login|authentication|\b53[05]\b|username and password/i.test(e))
    return {
      title: "The mail server refused MADP's login",
      hint: "Check the user name and password of this brand's mail server in Support settings.",
    };
  if (/self[- ]signed|certificate|\bTLS\b|\bSSL\b|wrong version number/i.test(e))
    return {
      title: 'The secure connection to the mail server failed',
      hint: 'Check the port and the "secure" setting in Support settings (465 = secure on, 587 = off).',
    };
  if (
    /ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ECONNRESET|ESOCKET|EDNS|greeting never received|connection (timeout|closed)|timed out/i.test(
      e,
    )
  )
    return {
      title: 'MADP could not reach the mail server',
      hint: 'Check the host and port in Support settings and that the mail server lets this server connect.',
    };
  if (/\b45[0-2]\b|\b421\b|rate limit|too many|throttl|try again later/i.test(e))
    return {
      title: 'The mail server asked MADP to slow down',
      hint: 'It is tried again later by itself. A lower daily limit for the brand helps.',
    };
  if (
    /\b55[0-4]\b|\b5\.1\.\d\b|recipient|mailbox (unavailable|not found|full)|user unknown|no such user|does not exist|address rejected/i.test(
      e,
    )
  )
    return {
      title: "The member's mailbox refused it",
      hint: 'The address may be wrong, closed or full. Nothing more is tried for this mail.',
    };
  if (/\b5\.7\.\d\b|spam|blocked|blacklist|policy|rejected/i.test(e))
    return {
      title: 'The mail was blocked as unwanted',
      hint: "The receiving server's policy refused it. Check SPF/DKIM for the sender domain.",
    };
  return { title: 'The mail server returned an error', hint: null };
}

/** Kept in `last_error` of a mail that is held because Supply360 put its project on hold. */
export const PROJECT_HOLD = 'project_on_hold';

export interface MailReasonRow {
  panel: string;
  source: string;
  status: string;
  dataMode: string;
  notBefore: Date;
  sentAt: Date | null;
  attempts: number;
  lastError: string | null;
  reason: string | null;
}

export interface MailReasonContext {
  now: Date;
  masterLive: boolean;
  brandLive: (panel: string) => boolean;
  /** The Supply360 invites switch; it holds back only mails from Supply360. */
  supply360Live?: boolean;
  dailyLimit: (panel: string) => number;
  sentLast24h: (panel: string) => number;
  quiet: (panel: string) => { start: number; end: number } | null;
}

const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
const brand = (p: string) => p.toUpperCase();

/** The reason for one row. `at` is a time the admin screen shows in its own time zone. */
export function mailStatusReason(o: MailReasonRow, c: MailReasonContext): MailStatusReason {
  const err = safeMailError(o.lastError);
  const tries = o.attempts > 0 ? `Tried ${o.attempts} of ${MAX_TRIES} times.` : null;
  const join = (...xs: (string | null | undefined)[]) => xs.filter(Boolean).join(' ') || null;
  switch (o.status) {
    case 'sent':
      return {
        title: o.source === 'test' ? 'Test mail handed to the mail server' : 'Handed to the mail server',
        detail: join(
          o.attempts > 0 ? `It went through after ${o.attempts + 1} tries.` : null,
          "What happens next is up to the member's mailbox (inbox or spam).",
        ),
        error: null,
        at: o.sentAt?.toISOString() ?? null,
      };
    case 'sending':
      return { title: 'Being handed to the mail server right now', detail: null, error: null, at: null };
    case 'failed': {
      const x = explainMailError(o.lastError);
      return {
        title: x.title,
        detail: join(o.source === 'test' ? 'Test mails are tried once.' : tries, x.hint),
        error: err,
        at: null,
      };
    }
    case 'cancelled': {
      const text = o.lastError ?? '';
      const m = /^(Cancelled|Stopped|Dropped):\s*(.*)$/s.exec(text);
      const title =
        m?.[1] === 'Stopped'
          ? 'Stopped with "Stop all"'
          : m?.[1] === 'Dropped'
            ? `Dropped by the sender: ${m[2]}`
            : m?.[1] === 'Cancelled'
              ? 'Cancelled by an admin'
              : 'Cancelled';
      return {
        title,
        detail:
          m && m[1] !== 'Dropped' && m[2]
            ? `Reason given: ${m[2]}`
            : m
              ? null
              : (safeMailError(text) ?? null),
        error: null,
        at: null,
      };
    }
    case 'skipped':
      return {
        title: /demo/i.test(o.lastError ?? '') ? 'DEMO member: never e-mailed' : 'Skipped by the sender',
        detail: /demo/i.test(o.lastError ?? '')
          ? 'DEMO data is for trying things out; MADP never mails it, whatever the switches say.'
          : err,
        error: null,
        at: null,
      };
    case 'panel_sent':
      return {
        title: `Sent by ${brand(o.panel)} itself`,
        detail: `${brand(o.panel)} accepted the request and sent the mail from its own mail server, not through MADP. MADP's switches, daily limit and quiet hours do not apply to it. Whether it reached the inbox is recorded only in ${brand(o.panel)}.`,
        error: null,
        at: o.sentAt?.toISOString() ?? null,
      };
    case 'panel_failed':
      return {
        title: `${brand(o.panel)} did not send it`,
        detail: /e-?mails? from the console are off|email_off/i.test(o.lastError ?? '')
          ? `${brand(o.panel)}'s own console e-mail switch is off, so it refused. Turn it on in ${brand(o.panel)}'s Feature switches (after its mail server works). MADP tries again in the next run.`
          : `${brand(o.panel)} refused or could not be reached. MADP tries again in the next run if the reminder is still due.`,
        error: err,
        at: null,
      };
    case 'held':
      if (o.lastError === PROJECT_HOLD)
        return {
          title: 'The project is on hold in Supply360',
          detail: 'It goes by itself once the project is resumed there, and is dropped if the project is closed.',
          error: null,
          at: null,
        };
      return {
        title: 'Kept back by an old project setting',
        detail:
          'This Supply360 project was once set to chosen members only. Open the project on the Supply360 screen and press Let these mails go.',
        error: null,
        at: null,
      };
    case 'queued':
      return queuedReason(o, c, err, tries);
    default:
      return { title: o.status, detail: err, error: null, at: null };
  }
}

function queuedReason(
  o: MailReasonRow,
  c: MailReasonContext,
  err: string | null,
  tries: string | null,
): MailStatusReason {
  const test = o.source === 'test';
  if (!test && o.dataMode !== 'live')
    return {
      title: 'Will be skipped: DEMO member',
      detail: 'MADP never e-mails DEMO data.',
      error: null,
      at: null,
    };
  if (o.notBefore > c.now) {
    if (o.attempts > 0) {
      const x = explainMailError(o.lastError);
      return {
        title: 'Waiting to try again',
        detail: `The last try failed: ${x.title.charAt(0).toLowerCase()}${x.title.slice(1)}. ${tries} After ${MAX_TRIES} tries it is marked failed.`,
        error: err,
        at: o.notBefore.toISOString(),
      };
    }
    const q = c.quiet(o.panel);
    return {
      title: 'Waiting for its planned time',
      detail:
        o.source === 'automation'
          ? `Its automation step is due then, or it waits for the member's quiet hours${q ? ` (${hh(q.start)}–${hh(q.end)} in their time zone)` : ''} to end.`
          : o.source === 'guardian'
            ? 'Guardian reminders wait for their planned day and for quiet hours to end.'
            : `Nothing is sent in the member's quiet hours${q ? ` (${hh(q.start)}–${hh(q.end)} in their time zone)` : ''}, so it waits for them to end.`,
      error: null,
      at: o.notBefore.toISOString(),
    };
  }
  // due now: what holds it back
  if (!test && !c.masterLive)
    return {
      title: 'Waiting: the master switch is off',
      detail: 'It goes out once the master switch and this brand are on (Sending control).',
      error: null,
      at: null,
    };
  if (!test && !c.brandLive(o.panel))
    return {
      title: `Waiting: ${brand(o.panel)} sending is off`,
      detail: `Turn on ${brand(o.panel)} under Brands on this screen to let it go.`,
      error: null,
      at: null,
    };
  if (o.source === 'supply360' && c.supply360Live === false)
    return {
      title: 'Waiting: Supply360 invites are off',
      detail: 'Turn on Supply360 survey invites on this screen to let it go.',
      error: null,
      at: null,
    };
  if (!test && c.sentLast24h(o.panel) >= c.dailyLimit(o.panel))
    return {
      title: `Waiting: ${brand(o.panel)} daily limit reached`,
      detail: `${c.sentLast24h(o.panel)} of ${c.dailyLimit(o.panel)} sent in the last 24 hours. It goes when the count drops below the limit.`,
      error: null,
      at: null,
    };
  if (/no mail server ready/i.test(o.lastError ?? '')) {
    const x = explainMailError(o.lastError);
    return {
      title: `Waiting: ${x.title.charAt(0).toLowerCase()}${x.title.slice(1)}`,
      detail: x.hint,
      error: null,
      at: null,
    };
  }
  return {
    title: 'Goes out in the next run',
    detail: 'The sender runs every 15 seconds and sends the oldest due mails first (100 a run).',
    error: null,
    at: null,
  };
}
