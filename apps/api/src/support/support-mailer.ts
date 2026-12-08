import { Injectable, Logger } from '@nestjs/common';
import { and, eq, lte, or, sql } from 'drizzle-orm';
import nodemailer, { type Transporter } from 'nodemailer';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { supportEmailOutbox, supportMessages, supportTickets } from '../db/schema.js';
import { FieldCrypto } from '../crypto/field-crypto.js';
import { SupportStore } from './support-store.js';

export interface SmtpSetting {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  enabled: boolean;
}
export type ImapSetting = SmtpSetting;

/** Retries of a failed e-mail: growing gaps, then FAILED and an alert (spec 16.5). */
const RETRY_MINUTES = [1, 5, 15, 60, 240];
const SMTP_TIMEOUT_MS = 15_000;

/**
 * Member e-mail through the company's own SMTP server (Nodemailer) and replies by e-mail through each panel's support
 * inbox (imapflow + mailparser). Plain text, from a real support@ address that accepts replies (spec 8.2).
 *
 * Nothing is sent until a Super Admin saves the SMTP details and switches sending on in the console: that is the
 * owner's go-ahead to e-mail members. Until then replies show in the member's ticket box only and e-mails wait as
 * HELD (they are not sent later, so nobody gets a stale e-mail).
 */
@Injectable()
export class SupportMailer {
  private readonly log = new Logger('SupportMailer');
  private transport: { key: string; t: Transporter } | null = null;

  constructor(
    private readonly store: SupportStore,
    private readonly crypto: FieldCrypto,
  ) {}

  private get db() {
    return this.store.db;
  }

  private async smtp(): Promise<Transporter | null> {
    const s = await this.store.setting<SmtpSetting>('smtp');
    if (!s.value?.enabled || !s.value.host) return null;
    const key = `${s.value.host}:${s.value.port}:${s.value.user}:${s.version}`;
    if (this.transport?.key !== key) {
      this.transport = {
        key,
        t: nodemailer.createTransport({
          host: s.value.host,
          port: s.value.port,
          secure: s.value.secure,
          auth: s.value.user ? { user: s.value.user, pass: s.secret ?? '' } : undefined,
          connectionTimeout: SMTP_TIMEOUT_MS,
          greetingTimeout: SMTP_TIMEOUT_MS,
          socketTimeout: SMTP_TIMEOUT_MS,
        }),
      };
    }
    return this.transport.t;
  }

  /** The SMTP connection set in Support settings, or null while it is not saved or switched off. */
  transporter(): Promise<Transporter | null> {
    return this.smtp();
  }

  /** The From address of a brand's member mails (Support settings, else Brands & settings). */
  async fromFor(panel: string): Promise<string | null> {
    return (await this.store.config()).panels[panel]?.mailFrom ?? null;
  }

  async verifySmtp(): Promise<{ ok: boolean; message: string }> {
    const t = await this.smtp();
    if (!t) return { ok: false, message: 'Sending is off or the SMTP server is not set' };
    try {
      await t.verify();
      return { ok: true, message: 'The SMTP server accepted the login' };
    } catch (e) {
      return { ok: false, message: (e as Error).message.slice(0, 200) };
    }
  }

  /** Sends due e-mails. Returns how many went out and how many failed for good. */
  async sendOutbox(limit = 50): Promise<{ sent: number; failed: number; held: number }> {
    const due = await this.db
      .select()
      .from(supportEmailOutbox)
      .where(and(eq(supportEmailOutbox.status, 'PENDING'), lte(supportEmailOutbox.nextAttemptAt, new Date())))
      .orderBy(supportEmailOutbox.id)
      .limit(limit);
    if (!due.length) return { sent: 0, failed: 0, held: 0 };
    const t = await this.smtp();
    if (!t) {
      await this.db
        .update(supportEmailOutbox)
        .set({ status: 'HELD', lastError: 'E-mail sending is off (Support settings)' })
        .where(
          sql`${supportEmailOutbox.id} in (${sql.join(
            due.map((d) => sql`${d.id}`),
            sql`, `,
          )})`,
        );
      return { sent: 0, failed: 0, held: due.length };
    }
    const cfg = await this.store.config();
    let sent = 0;
    let failed = 0;
    for (const m of due) {
      // Claim it, so a second worker skips it.
      const [claimed] = await this.db
        .update(supportEmailOutbox)
        .set({ status: 'SENDING' })
        .where(and(eq(supportEmailOutbox.id, m.id), eq(supportEmailOutbox.status, 'PENDING')))
        .returning({ id: supportEmailOutbox.id });
      if (!claimed) continue;
      const ticket = await this.db.query.supportTickets.findFirst({
        where: eq(supportTickets.id, m.ticketId),
      });
      const p = cfg.panels[m.panel];
      const from = p?.mailFrom;
      const messageId = `<${ticket?.ticketNo ?? m.ticketId}.${m.messageId}@madp.support>`;
      try {
        if (!from)
          throw new Error(
            `No support address for ${m.panel.toUpperCase()} (Brands & settings or Support settings)`,
          );
        const fromAddr = /<([^>]+)>/.exec(from)?.[1] ?? from;
        const replyTo =
          p?.replyDomain && ticket
            ? `${fromAddr.split('@')[0]}+${ticket.ticketNo}@${p.replyDomain}`
            : fromAddr;
        await t.sendMail({
          from,
          to: this.crypto.decrypt(m.toEnc)!,
          replyTo,
          subject: m.subject,
          text: m.body,
          messageId,
          headers: { 'X-MADP-Ticket': ticket?.ticketNo ?? '' },
        });
        await this.db
          .update(supportEmailOutbox)
          .set({ status: 'SENT', sentAt: new Date(), attempts: m.attempts + 1, lastError: null })
          .where(eq(supportEmailOutbox.id, m.id));
        await this.db
          .update(supportMessages)
          .set({ emailMessageId: messageId })
          .where(eq(supportMessages.id, m.messageId));
        sent++;
      } catch (e) {
        const attempts = m.attempts + 1;
        const final = attempts >= RETRY_MINUTES.length;
        await this.db
          .update(supportEmailOutbox)
          .set({
            status: final ? 'FAILED' : 'PENDING',
            attempts,
            lastError: (e as Error).message.slice(0, 250),
            nextAttemptAt: new Date(Date.now() + (RETRY_MINUTES[attempts - 1] ?? 60) * 60_000),
          })
          .where(eq(supportEmailOutbox.id, m.id));
        if (final) failed++;
      }
    }
    return { sent, failed, held: 0 };
  }

  /** An alert to the support lead or IT. Best effort; never holds up the member's reply. */
  async alert(subject: string, text: string) {
    const cfg = await this.store.config();
    const t = await this.smtp();
    const from = Object.values(cfg.panels).find((p) => p.mailFrom)?.mailFrom;
    if (!t || !from || !cfg.alertEmails.length) return false;
    try {
      await t.sendMail({ from, to: cfg.alertEmails, subject: `[MADP support] ${subject}`, text });
      return true;
    } catch (e) {
      this.log.warn(`Alert e-mail failed: ${(e as Error).message}`);
      return false;
    }
  }

  /**
   * Reads each panel's support inbox and adds member replies to their tickets. A reply is matched by the
   * support+TICKET@ address, the In-Reply-To header, or the [TICKET] in the subject, and only accepted from the
   * ticket's own member address.
   */
  async pollInboxes(onReply: (ticketId: number, text: string) => Promise<void>): Promise<number> {
    let added = 0;
    for (const panel of this.store.panels.codes()) {
      const s = await this.store.setting<ImapSetting>(`imap.${panel}`);
      if (!s.value?.enabled || !s.value.host) continue;
      const client = new ImapFlow({
        host: s.value.host,
        port: s.value.port,
        secure: s.value.secure,
        auth: { user: s.value.user, pass: s.secret ?? '' },
        logger: false,
        socketTimeout: 30_000,
      });
      try {
        await client.connect();
        const lock = await client.getMailboxLock('INBOX');
        try {
          const seen: number[] = [];
          for await (const msg of client.fetch({ seen: false }, { uid: true, source: true })) {
            seen.push(msg.uid);
            if (!msg.source) continue;
            const mail = await simpleParser(msg.source);
            const ticketId = await this.matchTicket(panel, mail);
            if (!ticketId) continue;
            const text = stripQuoted(mail.text ?? '');
            if (text) {
              await onReply(ticketId, text.slice(0, 1000));
              added++;
            }
          }
          if (seen.length) await client.messageFlagsAdd(seen, ['\\Seen'], { uid: true });
        } finally {
          lock.release();
        }
        await client.logout();
      } catch (e) {
        this.log.warn(`Inbox ${panel}: ${(e as Error).message}`);
        try {
          client.close();
        } catch {
          /* already closed */
        }
      }
    }
    return added;
  }

  private async matchTicket(
    panel: string,
    mail: Awaited<ReturnType<typeof simpleParser>>,
  ): Promise<number | null> {
    const to = [mail.to, mail.cc]
      .flatMap((a) => (Array.isArray(a) ? a : a ? [a] : []))
      .flatMap((a) => a.value.map((v) => v.address ?? ''));
    const refs = [
      mail.inReplyTo,
      ...(Array.isArray(mail.references) ? mail.references : mail.references ? [mail.references] : []),
    ].filter(Boolean) as string[];
    const noRe = /([A-Z][A-Z0-9_]{1,15}-\d{4}-\d{5,})/;
    let ticketNo =
      to.map((a) => /\+([A-Z0-9_-]+)@/i.exec(a)?.[1]?.toUpperCase()).find((x) => x && noRe.test(x)) ?? null;
    let ticket = ticketNo
      ? await this.db.query.supportTickets.findFirst({
          where: and(eq(supportTickets.panel, panel), eq(supportTickets.ticketNo, ticketNo)),
        })
      : undefined;
    if (!ticket && refs.length) {
      const [m] = await this.db
        .select({ ticketId: supportMessages.ticketId })
        .from(supportMessages)
        .where(or(...refs.map((r) => eq(supportMessages.emailMessageId, r.trim())))!)
        .limit(1);
      if (m)
        ticket = await this.db.query.supportTickets.findFirst({
          where: and(eq(supportTickets.id, m.ticketId), eq(supportTickets.panel, panel)),
        });
    }
    if (!ticket) {
      ticketNo = noRe.exec(mail.subject ?? '')?.[1] ?? null;
      if (ticketNo)
        ticket = await this.db.query.supportTickets.findFirst({
          where: and(eq(supportTickets.panel, panel), eq(supportTickets.ticketNo, ticketNo)),
        });
    }
    if (!ticket) return null;
    const sender = mail.from?.value[0]?.address?.toLowerCase();
    const owner = this.crypto.decrypt(ticket.memberEmailEnc)?.toLowerCase();
    return sender && owner && sender === owner ? ticket.id : null;
  }
}

/** The member's new text only: quoted lines and the "On ... wrote:" tail are dropped. */
export function stripQuoted(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  for (const l of lines) {
    if (
      /^On .+wrote:\s*$/i.test(l.trim()) ||
      /^-{2,}\s*Original Message/i.test(l.trim()) ||
      /^From: /.test(l.trim())
    )
      break;
    if (l.trim().startsWith('>')) continue;
    out.push(l);
  }
  return out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
