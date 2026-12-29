import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, lte, or, sql } from 'drizzle-orm';
import nodemailer, { type Transporter } from 'nodemailer';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { isBuiltInPanel, type PanelCode } from '@madp/contracts';
import type { ApiEnv } from '@madp/config';
import { API_ENV } from '../common/tokens.js';
import { brandSettings, supportEmailOutbox, supportMessages, supportTickets } from '../db/schema.js';
import { FieldCrypto } from '../crypto/field-crypto.js';
import { SupportStore } from './support-store.js';
import { memberReplyTo } from './reply-to.js';
import { supportTeamName } from './team-name.js';
import { renderSupportMail, supportMailTheme, type SupportMailBrand } from './support-mail-template.js';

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
/** Which server a brand's mail goes through: its own (Support settings, per panel) or the shared one. */
export type SmtpSource = 'own' | 'shared';

@Injectable()
export class SupportMailer {
  private readonly log = new Logger('SupportMailer');
  private readonly transports = new Map<string, { key: string; t: Transporter }>();

  constructor(
    private readonly store: SupportStore,
    private readonly crypto: FieldCrypto,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  private get db() {
    return this.store.db;
  }

  private build(
    slot: string,
    s: { value: SmtpSetting; secret: string | null; version: number },
  ): Transporter {
    const key = `${s.value.host}:${s.value.port}:${s.value.secure}:${s.value.user}:${s.version}`;
    const have = this.transports.get(slot);
    if (have?.key === key) return have.t;
    const t = nodemailer.createTransport({
      host: s.value.host,
      port: s.value.port,
      secure: s.value.secure,
      auth: s.value.user ? { user: s.value.user, pass: s.secret ?? '' } : undefined,
      connectionTimeout: SMTP_TIMEOUT_MS,
      greetingTimeout: SMTP_TIMEOUT_MS,
      socketTimeout: SMTP_TIMEOUT_MS,
    });
    this.transports.set(slot, { key, t });
    return t;
  }

  /**
   * The mail server for a brand (Kunal, 9 Dec 2026: each panel sends from its own mailbox). A brand with its own server
   * saved uses only that one, and its own "Send e-mail to members" switch decides: switched off means its mail waits,
   * it never falls back to the shared server. A brand with none uses the shared server and its switch. Null while
   * nothing usable is saved or the switch is off.
   */
  async smtpFor(panel?: string | null): Promise<{ t: Transporter; source: SmtpSource } | null> {
    if (panel) {
      const own = await this.store.setting<SmtpSetting>(`smtp.${panel}`);
      if (own.value?.host) {
        if (!own.value.enabled) return null;
        return {
          t: this.build(
            `smtp.${panel}`,
            own as { value: SmtpSetting; secret: string | null; version: number },
          ),
          source: 'own',
        };
      }
    }
    const s = await this.store.setting<SmtpSetting>('smtp');
    if (!s.value?.enabled || !s.value.host) return null;
    return {
      t: this.build('smtp', s as { value: SmtpSetting; secret: string | null; version: number }),
      source: 'shared',
    };
  }

  /** Which server a brand's mail would use now, for the screens: its own, the shared one, or none ready. */
  async smtpState(panel: string): Promise<SmtpSource | 'none'> {
    return (await this.smtpFor(panel))?.source ?? 'none';
  }

  /** The SMTP connection for a brand's mail (or the shared one), or null while it is not saved or switched off. */
  async transporter(panel?: string | null): Promise<Transporter | null> {
    return (await this.smtpFor(panel))?.t ?? null;
  }

  /** The From address of a brand's member mails (Support settings, else Brands & settings). */
  async fromFor(panel: string): Promise<string | null> {
    return (await this.store.config()).panels[panel]?.mailFrom ?? null;
  }

  /** The Reply-To of a brand's member mails (see reply-to.ts): its support address, not the SMTP mailbox. */
  async replyToFor(panel: string, ticketNo?: string | null): Promise<string | undefined> {
    return memberReplyTo((await this.store.config()).panels[panel], ticketNo);
  }

  /**
   * Logs in to a server without sending anything: the shared one, or a brand's own one. A brand's own server is
   * tested even while its sending switch is off, so the owner can check it before switching on.
   */
  async verifySmtp(panel?: string | null): Promise<{ ok: boolean; message: string }> {
    const slot = panel ? `smtp.${panel}` : 'smtp';
    const s = await this.store.setting<SmtpSetting>(slot);
    if (!s.value?.host)
      return {
        ok: false,
        message: panel ? `No mail server saved for ${panel.toUpperCase()}` : 'The SMTP server is not set',
      };
    if (!panel && !s.value.enabled)
      return { ok: false, message: 'Sending is off or the SMTP server is not set' };
    const t = this.build(slot, s as { value: SmtpSetting; secret: string | null; version: number });
    try {
      await t.verify();
      return { ok: true, message: 'The SMTP server accepted the login' };
    } catch (e) {
      return { ok: false, message: (e as Error).message.slice(0, 200) };
    }
  }

  /** The team name members see beside a support reply, never the admin's own name (see team-name.ts). */
  async teamName(panel: string): Promise<string> {
    const cfg = (await this.store.config()).panels[panel];
    const b = await this.db.query.brandSettings.findFirst({ where: eq(brandSettings.panel, panel) });
    return supportTeamName(cfg?.signature, b?.displayName ?? this.store.panels.shortName(panel as PanelCode));
  }

  /** What a brand's support e-mail shows: logo, name, signature, legal footer, privacy link and site. */
  async brand(panel: string): Promise<SupportMailBrand> {
    const cfg = (await this.store.config()).panels[panel];
    const b = await this.db.query.brandSettings.findFirst({ where: eq(brandSettings.panel, panel) });
    const origin = new URL(this.env.ADMIN_ORIGIN).origin;
    const name = b?.displayName ?? this.store.panels.shortName(panel as PanelCode);
    const theme = supportMailTheme(panel);
    return {
      code: panel,
      name,
      // The panel's own wordmark from its mailer pack, served by MADP's admin site like the mail's artwork.
      logoUrl: theme.logo
        ? `${origin}${theme.logo}`
        : isBuiltInPanel(panel)
          ? `${origin}/brands/${panel}.png`
          : null,
      assetOrigin: origin,
      supportEmail: memberReplyTo(cfg) ?? null,
      signature: cfg?.signature ?? `Team ${name} Support`,
      legalFooter: b?.legalName
        ? b.postalAddress
          ? `${b.legalName}, ${b.postalAddress}`
          : b.legalName
        : null,
      privacyUrl: cfg?.privacyLink ?? b?.privacyUrl ?? null,
      siteUrl: cfg?.profileLink ?? (b?.origins[0] ? `https://${b.origins[0]}` : null),
    };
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
    // Each brand's mail goes through its own server, or the shared one when it has none.
    const servers = new Map<string, Transporter | null>();
    for (const panel of new Set(due.map((d) => d.panel))) servers.set(panel, await this.transporter(panel));
    const off = due.filter((d) => !servers.get(d.panel));
    if (off.length)
      await this.db
        .update(supportEmailOutbox)
        .set({ status: 'HELD', lastError: 'E-mail sending is off for this panel (Support settings)' })
        .where(
          sql`${supportEmailOutbox.id} in (${sql.join(
            off.map((d) => sql`${d.id}`),
            sql`, `,
          )})`,
        );
    const cfg = await this.store.config();
    let sent = 0;
    let failed = 0;
    for (const m of due) {
      const t = servers.get(m.panel);
      if (!t) continue;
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
        const replyTo = memberReplyTo(p, ticket?.ticketNo);
        // The panel's own layout around the reply, which already holds its greeting and signature.
        const branded = renderSupportMail(await this.brand(m.panel), {
          kind: 'reply',
          ticketNo: ticket?.ticketNo ?? String(m.ticketId),
          message: m.body,
          messageIsComplete: true,
        });
        await t.sendMail({
          from,
          to: this.crypto.decrypt(m.toEnc)!,
          replyTo,
          subject: m.subject,
          text: branded.text,
          html: branded.html,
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
    return { sent, failed, held: off.length };
  }

  /**
   * A server and From address for MADP's own mail to the team (alerts, invitations): a panel's own server first, else
   * the shared one. Null while nothing can send. This is not member mail, so Sending control does not apply.
   */
  async houseSender(panel?: string): Promise<{ t: Transporter; from: string; address: string } | null> {
    const cfg = await this.store.config();
    const codes = Object.keys(cfg.panels).filter((p) => cfg.panels[p]?.mailFrom);
    const order = panel && codes.includes(panel) ? [panel, ...codes.filter((p) => p !== panel)] : codes;
    let pick: { t: Transporter; from: string } | null = null;
    for (const p of order) {
      const s = await this.smtpFor(p);
      if (s && (s.source === 'own' || !pick)) pick = { t: s.t, from: cfg.panels[p]!.mailFrom! };
      if (s?.source === 'own') break;
    }
    return pick ? { ...pick, address: /<([^>]+)>/.exec(pick.from)?.[1] ?? pick.from } : null;
  }

  /**
   * An alert to the support lead or IT. Best effort; never holds up the member's reply. It goes from a panel whose
   * server and From address belong together (the panel's own server first), so a shared login that may not send from
   * a panel's address is the last choice. `panel` names the panel the alert is about, tried first.
   */
  async alert(subject: string, text: string, panel?: string) {
    const cfg = await this.store.config();
    if (!cfg.alertEmails.length) return false;
    const pick = await this.houseSender(panel);
    if (!pick) return false;
    try {
      await pick.t.sendMail({
        from: pick.from,
        to: cfg.alertEmails,
        subject: `[MADP support] ${subject}`,
        text,
      });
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
