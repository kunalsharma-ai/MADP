import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, ilike, inArray, lte, or, sql } from 'drizzle-orm';
import type { Transporter } from 'nodemailer';
import type { ApiEnv } from '@madp/config';
import {
  BASIS_CONSENT,
  KIND_BASIS,
  type CampaignKind,
  type DataMode,
  type MailControlView,
  type MailQueuePage,
  type MailQueueQuery,
  type MailSource,
  type ManualMemberSend,
  type PanelCode,
  type ParentAutoOptions,
  type TemplatePlaceholder,
} from '@madp/contracts';
import { API_ENV } from '../common/tokens.js';
import { Database } from '../db/database.js';
import {
  automations,
  campaigns,
  campaignRuns,
  communicationEvents,
  contactPreferences,
  mailControls,
  mailOutbox,
  messageTemplates,
  messageTemplateVersions,
  panelMemberships,
} from '../db/schema.js';
import { AuditService } from '../audit/audit.service.js';
import { FieldCrypto, maskEmail } from '../crypto/field-crypto.js';
import { PanelDirectory } from '../panels/panel-directory.js';
import { SupportMailer } from '../support/support-mailer.js';
import { SupportStore } from '../support/support-store.js';
import { renderSupportMail, type SupportMailKind } from '../support/support-mail-template.js';
import { EngagementService } from './engagement.service.js';
import { contactColumns, gate } from './gate.js';
import { GLOBAL_SCOPE, connectAutoScope,
  parentAutoScope, parentAutoSince, SUPPLY360_SCOPE, readMailControl, readUnsubscribeToken, unsubscribeToken } from './mail-control.js';
import { mailStatusReason, safeMailError, type MailReasonContext } from './mail-reasons.js';
import { nextSendTime } from './schedule.js';

export interface MailActor {
  id: string | null;
  ip: string | null;
  /** The hourly automation run is the system, not an admin. */
  system?: boolean;
}

/** Retries of a failed mail: growing gaps, then failed. */
const RETRY_MINUTES = [1, 5, 15, 60, 240];
/** A member mail still waiting this long after its time is dropped, so nobody gets a stale mail. */
const STALE_MS = 48 * 3_600_000;
const DAY = 86_400_000;
const BATCH = 100;
/** Who recorded an opt-out made by the member through the unsubscribe link. */
export const MEMBER_ACTOR = '00000000-0000-0000-0000-000000000000';

export interface MemberContact {
  person: string;
  membership: string;
  email_enc: string | null;
  first_name_enc: string | null;
}

/**
 * Real e-mail to members, for MADP's own mailers (automations, campaigns, one-off mails) and test mails. Every mail
 * is rendered into `mail_outbox` when it is queued; the worker hands due ones to the SMTP server from Support
 * settings. Nothing reaches a member unless the master switch and the brand's switch are on (and the automation's own
 * switch, for an automation). DEMO members are never e-mailed.
 */
@Injectable()
export class MailSender {
  /** Tests put a fake mail server here; production uses the SMTP from Support settings. */
  transportOverride: Transporter | null = null;
  /** Tests use a fixed clock for quiet hours. */
  clock: () => Date = () => new Date();

  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly database: Database,
    private readonly crypto: FieldCrypto,
    private readonly audit: AuditService,
    private readonly engagement: EngagementService,
    private readonly mailer: SupportMailer,
    private readonly store: SupportStore,
    private readonly panels: PanelDirectory,
  ) {}

  private get db() {
    return this.database.db;
  }

  origin(): string {
    return new URL(this.env.ADMIN_ORIGIN).origin;
  }

  control() {
    return readMailControl(this.database);
  }

  /** The brand's own mail server, else the shared one (Support settings). */
  private async transport(panel: string): Promise<Transporter | null> {
    return this.transportOverride ?? (await this.mailer.transporter(panel));
  }

  // --- switches -------------------------------------------------------------------------------------------------

  async view(mode: DataMode, can: { flip: boolean; send: boolean }): Promise<MailControlView> {
    const ctl = await this.control();
    const since = new Date(this.clock().getTime() - DAY);
    const counts = (
      await this.db.execute<{ panel: string; status: string; n: string; recent: string }>(sql`
        select panel, status, count(*) as n, count(*) filter (where sent_at > ${since}) as recent
        from mail_outbox group by panel, status`)
    ).rows;
    const totals = { queued: 0, held: 0, sending: 0, sent: 0, failed: 0, cancelled: 0, skipped: 0, panel_sent: 0, panel_failed: 0 };
    for (const c of counts) if (c.status in totals) totals[c.status as keyof typeof totals] += Number(c.n);
    const panels = [];
    for (const p of this.panels.all()) {
      const row = ctl.panel(p.code);
      const policy = await this.engagement.policy(p.code);
      panels.push({
        panel: p.code,
        name: p.name,
        live: row.live,
        dailyLimit: row.dailyLimit,
        sentLast24h: counts
          .filter((c) => c.panel === p.code && c.status === 'sent')
          .reduce((n, c) => n + Number(c.recent), 0),
        queued: counts.filter((c) => c.panel === p.code && c.status === 'queued').reduce((n, c) => n + Number(c.n), 0),
        from: await this.mailer.fromFor(p.code),
        smtp: this.transportOverride ? ('shared' as const) : await this.mailer.smtpState(p.code),
        policy: {
          maxPerWeek: policy.maxPerWeek,
          maxPerMonth: policy.maxPerMonth,
          quietStartHour: policy.quietStartHour,
          quietEndHour: policy.quietEndHour,
        },
        updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
        reason: row.reason,
      });
    }
    return {
      live: ctl.global.live,
      reason: ctl.global.reason,
      updatedAt: ctl.global.updatedAt ? ctl.global.updatedAt.toISOString() : null,
      smtpReady: panels.some((p) => p.smtp !== 'none'),
      testAddresses: ctl.global.testAddresses,
      supply360: {
        live: ctl.supply360.live,
        reason: ctl.supply360.reason,
        updatedAt: ctl.supply360.updatedAt ? ctl.supply360.updatedAt.toISOString() : null,
      },
      dataMode: mode,
      panels,
      totals,
      canFlip: can.flip,
      canSend: can.send,
    };
  }

  private async upsert(scope: string, set: Partial<typeof mailControls.$inferInsert>, actor: MailActor) {
    const values = { ...set, updatedBy: actor.id, updatedAt: this.clock() };
    await this.db
      .insert(mailControls)
      .values({ scope, ...values })
      .onConflictDoUpdate({ target: mailControls.scope, set: values });
  }

  async setLive(live: boolean, reason: string, actor: MailActor) {
    await this.upsert(GLOBAL_SCOPE, { live, reason }, actor);
    await this.log(actor, live ? 'mail.live_on' : 'mail.live_off', 'mail_control', GLOBAL_SCOPE, { reason });
    return { live };
  }

  async setPanel(panel: PanelCode, b: { live?: boolean; dailyLimit?: number }, reason: string, actor: MailActor) {
    if (!this.panels.get(panel)) throw new NotFoundException('Unknown panel');
    await this.upsert(
      panel,
      { ...(b.live !== undefined ? { live: b.live } : {}), ...(b.dailyLimit ? { dailyLimit: b.dailyLimit } : {}), reason },
      actor,
    );
    await this.log(actor, 'mail.panel_updated', 'mail_control', panel, { ...b, reason }, panel);
    const row = (await this.control()).panel(panel);
    return { panel, live: row.live, dailyLimit: row.dailyLimit };
  }

  /** The switch for Supply360 survey invitations. Off: MADP takes none and its waiting ones wait. */
  async setSupply360(live: boolean, reason: string, actor: MailActor) {
    await this.upsert(SUPPLY360_SCOPE, { live, reason }, actor);
    await this.log(actor, live ? 'mail.supply360_on' : 'mail.supply360_off', 'mail_control', SUPPLY360_SCOPE, { reason });
    return { live };
  }

  /**
   * The automatic question to new parents, about surveys or about SampConnect: its switch and options. Options alone keep
   * the day it was turned on.
   */
  async setParentAuto(
    panel: PanelCode,
    b: { live: boolean; options: ParentAutoOptions },
    reason: string,
    actor: MailActor,
    about: 'surveys' | 'connect' = 'surveys',
  ) {
    if (!this.panels.get(panel)) throw new NotFoundException('Unknown panel');
    const ctl = await this.control();
    const [scope, old] =
      about === 'connect'
        ? [connectAutoScope(panel), ctl.connectAuto(panel)]
        : [parentAutoScope(panel), ctl.parentAuto(panel)];
    const since = b.live ? (old.live ? parentAutoSince(old) : this.clock()) : null;
    await this.upsert(
      scope,
      { live: b.live, settings: { ...b.options, since: since?.toISOString() ?? null }, reason },
      actor,
    );
    const what = old.live === b.live ? 'options' : b.live ? 'on' : 'off';
    await this.log(actor, `mail.${about === 'connect' ? 'connect_parent' : 'parent'}_auto_${what}`, 'mail_control', scope, { ...b.options, reason }, panel);
    return { panel, live: b.live };
  }

  /** Whether a brand's mails could go right now (switches and mail server), and how many more fit in its daily limit. */
  async brandRoom(panel: string): Promise<{ open: boolean; room: number }> {
    const ctl = await this.control();
    if (!ctl.isLive(panel) || !(await this.transport(panel))) return { open: false, room: 0 };
    const [r] = (
      await this.db.execute<{ n: string }>(sql`
        select count(*) as n from mail_outbox where panel = ${panel} and source <> 'test'
          and (status in ('queued', 'sending') or (status = 'sent' and sent_at > ${new Date(this.clock().getTime() - DAY)}))`)
    ).rows;
    return { open: true, room: Math.max(0, ctl.panel(panel).dailyLimit - Number(r!.n)) };
  }

  unsubscribeUrl(membership: string) {
    return `${this.origin()}/api/v1/mail/unsubscribe?t=${encodeURIComponent(unsubscribeToken(this.env.PII_HASH_KEY, membership))}`;
  }

  async setTestAddresses(addresses: string[], reason: string, actor: MailActor) {
    const list = [...new Set(addresses)];
    await this.upsert(GLOBAL_SCOPE, { testAddresses: list, reason }, actor);
    await this.log(actor, 'mail.test_addresses', 'mail_control', GLOBAL_SCOPE, { count: list.length, reason });
    return { testAddresses: list };
  }

  /** Emergency stop: the master switch off and every waiting mail cancelled, at once. */
  async stopAll(reason: string, actor: MailActor) {
    await this.upsert(GLOBAL_SCOPE, { live: false, reason: `Stop all: ${reason}` }, actor);
    const cancelled = await this.cancelWhere(sql`true`, `Stopped: ${reason}`);
    await this.log(actor, 'mail.stop_all', 'mail_control', GLOBAL_SCOPE, { reason, cancelled });
    return { live: false, cancelled };
  }

  async cancel(id: string, reason: string, actor: MailActor) {
    const row = await this.db.query.mailOutbox.findFirst({ where: eq(mailOutbox.id, id) });
    if (!row) throw new NotFoundException();
    if (!['queued', 'held'].includes(row.status)) throw new ConflictException(`This mail is ${row.status}, not waiting`);
    await this.cancelWhere(sql`id = ${id}`, `Cancelled: ${reason}`);
    await this.log(actor, 'mail.cancelled', 'mail_outbox', id, { reason }, row.panel);
    return { status: 'cancelled' };
  }

  /** Cancels waiting mails (held ones too) and moves their timeline lines to cancelled. Returns how many. */
  async cancelWhere(where: ReturnType<typeof sql>, why: string): Promise<number> {
    const rows = await this.db.execute<{ id: string; event_id: string | null }>(sql`
      update mail_outbox set status = 'cancelled', last_error = ${why.slice(0, 250)}
      where status in ('queued', 'held') and (${where}) returning id, event_id`);
    const events = rows.rows.map((r) => r.event_id).filter((x): x is string => !!x);
    for (let i = 0; i < events.length; i += 1000)
      await this.db
        .update(communicationEvents)
        .set({ state: 'cancelled', reason: 'stopped' })
        .where(inArray(communicationEvents.id, events.slice(i, i + 1000)));
    return rows.rows.length;
  }

  async queue(q: MailQueueQuery): Promise<MailQueuePage> {
    const like = `%${(q.q ?? '').replace(/[%_\\]/g, '\\$&')}%`;
    const when = sql`coalesce(${mailOutbox.sentAt}, ${mailOutbox.notBefore})`;
    const where = and(
      q.panel ? eq(mailOutbox.panel, q.panel) : sql`true`,
      q.status ? eq(mailOutbox.status, q.status) : sql`true`,
      q.q ? or(ilike(mailOutbox.subject, like), ilike(mailOutbox.toMasked, like)) : sql`true`,
      q.from ? sql`${when} >= ${`${q.from}T00:00:00+05:30`}::timestamptz` : sql`true`,
      q.to ? sql`${when} < ${`${q.to}T00:00:00+05:30`}::timestamptz + interval '1 day'` : sql`true`,
    );
    const by = q.sort && { panel: mailOutbox.panel, to: mailOutbox.toMasked, subject: mailOutbox.subject, status: mailOutbox.status, when }[q.sort];
    const [{ n } = { n: 0 }] = await this.db.select({ n: sql<number>`count(*)::int` }).from(mailOutbox).where(where);
    const total = Number(n);
    const last = Math.max(1, Math.ceil(total / q.limit));
    const page = Math.min(q.page, last);
    const rows = await this.db
      .select({
        o: mailOutbox,
        automation: automations.name,
        campaign: campaigns.name,
      })
      .from(mailOutbox)
      .leftJoin(automations, eq(automations.id, mailOutbox.automationId))
      .leftJoin(campaigns, eq(campaigns.id, mailOutbox.campaignId))
      .where(where)
      .orderBy(
        ...(by ? [q.dir === 'asc' ? sql`${by} asc nulls last` : sql`${by} desc nulls last`] : []),
        desc(mailOutbox.createdAt),
        desc(mailOutbox.id),
      )
      .limit(q.limit)
      .offset((page - 1) * q.limit);
    const ctx = await this.reasonContext([...new Set(rows.map((r) => r.o.panel))]);
    return {
      total,
      page,
      size: q.limit,
      items: rows.map(({ o, automation, campaign }) => ({
        id: o.id,
        panel: o.panel,
        source: o.source as MailSource,
        status: o.status,
        to: o.toMasked,
        subject: o.subject,
        automation: automation ?? null,
        step: o.step,
        campaign: campaign ?? null,
        notBefore: o.notBefore.toISOString(),
        sentAt: o.sentAt ? o.sentAt.toISOString() : null,
        attempts: o.attempts,
        lastError: safeMailError(o.lastError),
        reason: o.reason,
        createdAt: o.createdAt.toISOString(),
        why: mailStatusReason(o, ctx),
      })),
    };
  }

  /** Switches, daily limits and quiet hours right now, for the reasons in the Queue and log. */
  private async reasonContext(panels: string[]): Promise<MailReasonContext> {
    const now = this.clock();
    const ctl = await this.control();
    const sent = new Map(
      (
        await this.db.execute<{ panel: string; n: string }>(sql`
          select panel, count(*) as n from mail_outbox where source <> 'test' and status = 'sent'
            and sent_at > ${new Date(now.getTime() - DAY)} group by panel`)
      ).rows.map((r) => [r.panel, Number(r.n)]),
    );
    const quiet = new Map<string, { start: number; end: number }>();
    for (const p of panels) {
      try {
        const pol = await this.engagement.policy(p);
        quiet.set(p, { start: pol.quietStartHour, end: pol.quietEndHour });
      } catch {
        // a brand without a policy row still gets a reason, just without the hours
      }
    }
    return {
      now,
      masterLive: ctl.global.live,
      brandLive: (p) => ctl.isLive(p),
      supply360Live: ctl.supply360.live,
      dailyLimit: (p) => ctl.panel(p).dailyLimit,
      sentLast24h: (p) => sent.get(p) ?? 0,
      quiet: (p) => quiet.get(p) ?? null,
    };
  }

  // --- queueing ---------------------------------------------------------------------------------------------------

  /** Values a member's mail is filled with. Links go to the brand's site; unsubscribe goes to MADP. */
  private async memberValues(panel: string, m: MemberContact): Promise<Partial<Record<TemplatePlaceholder, string>> & { unsubscribeUrl: string }> {
    const cfg = (await this.store.config()).panels[panel];
    const unsubscribeUrl = this.unsubscribeUrl(m.membership);
    return {
      firstName: this.crypto.decrypt(m.first_name_enc) ?? '',
      email: this.crypto.decrypt(m.email_enc) ?? '',
      unsubscribeUrl,
      preferencesUrl: unsubscribeUrl,
      profileUrl: cfg?.profileLink ?? '',
      accountUrl: cfg?.profileLink ?? '',
    };
  }

  /**
   * Queues one member's mail, rendered now, for `notBefore`. `composer` is the template version, loaded once per run.
   * Returns null when the member has no usable address.
   */
  async enqueueMember(input: {
    dataMode: DataMode;
    panel: string;
    source: Exclude<MailSource, 'test'>;
    member: MemberContact;
    templateVersionId: string;
    composer: Awaited<ReturnType<EngagementService['composer']>>;
    eventId: string;
    notBefore: Date;
    automationId?: string | null;
    step?: number | null;
    campaignId?: string | null;
    reason?: string | null;
    actor: MailActor;
  }) {
    const values = await this.memberValues(input.panel, input.member);
    if (!values.email) return null;
    const body = input.composer.make(values);
    const [row] = await this.db
      .insert(mailOutbox)
      .values({
        dataMode: input.dataMode,
        panel: input.panel,
        source: input.source,
        masterPersonId: input.member.person,
        eventId: input.eventId,
        automationId: input.automationId ?? null,
        step: input.step ?? null,
        campaignId: input.campaignId ?? null,
        templateVersionId: input.templateVersionId,
        toEnc: this.crypto.encrypt(values.email)!,
        toMasked: maskEmail(values.email),
        subject: body.subject,
        bodyHtml: body.html,
        bodyText: body.text,
        unsubscribeUrl: values.unsubscribeUrl,
        notBefore: input.notBefore,
        reason: input.reason ?? null,
        createdBy: input.actor.system ? null : input.actor.id,
      })
      .returning({ id: mailOutbox.id });
    return row!.id;
  }

  /** A test mail to an address on the test list, sent straight away. Needs SMTP only, not the Live switches. */
  async testSend(versionId: string, to: string, actor: MailActor) {
    const ctl = await this.control();
    if (!ctl.global.testAddresses.includes(to))
      throw new ForbiddenException('Add this address to the test list in Sending control first');
    const c = await this.engagement.composer(versionId, this.origin());
    const body = c.make({
      firstName: 'Test',
      email: to,
      unsubscribeUrl: `${this.origin()}/communications/sending`,
      preferencesUrl: `${this.origin()}/communications/sending`,
      profileUrl: (await this.store.config()).panels[c.meta.panel]?.profileLink ?? '',
      accountUrl: (await this.store.config()).panels[c.meta.panel]?.profileLink ?? '',
    });
    const [row] = await this.db
      .insert(mailOutbox)
      .values({
        dataMode: 'live',
        panel: c.meta.panel,
        source: 'test',
        templateVersionId: versionId,
        toEnc: this.crypto.encrypt(to)!,
        toMasked: maskEmail(to),
        subject: `[TEST] ${body.subject}`,
        bodyHtml: body.html,
        bodyText: body.text,
        notBefore: this.clock(),
        reason: 'Test mail',
        createdBy: actor.id,
      })
      .returning();
    await this.log(actor, 'mail.test_sent', 'mail_outbox', row!.id, { versionId, to: maskEmail(to) }, c.meta.panel);
    const out = await this.deliver(row!);
    return { id: row!.id, ...out };
  }

  /**
   * Queues a support e-mail to a member (Ticket desk reply or "solved" on a panel ticket, 9 Dec 2026). It waits in
   * this outbox like every other member mail: it goes only while the master switch and the brand's switch are on,
   * through the brand's own mail server, within the brand's daily limit, and never to a DEMO member. A support mail
   * answers the member's own question, so it needs no marketing opt-in and carries no unsubscribe link.
   */
  async enqueueSupport(input: {
    dataMode: DataMode;
    panel: string;
    to: string;
    kind: SupportMailKind;
    ticketNo: string;
    firstName?: string | null;
    message?: string | null;
    actor: MailActor;
  }): Promise<string> {
    const body = renderSupportMail(await this.mailer.brand(input.panel), input);
    const [row] = await this.db
      .insert(mailOutbox)
      .values({
        dataMode: input.dataMode,
        panel: input.panel,
        source: 'support',
        templateVersionId: null,
        toEnc: this.crypto.encrypt(input.to)!,
        toMasked: maskEmail(input.to),
        subject: body.subject,
        bodyHtml: body.html,
        bodyText: body.text,
        notBefore: this.clock(),
        reason: `Ticket ${input.ticketNo}: ${input.kind === 'resolved' ? 'solved' : 'team reply'}`,
        createdBy: input.actor.system ? null : input.actor.id,
      })
      .returning({ id: mailOutbox.id });
    return row!.id;
  }

  /**
   * A reminder to a teen's parent or guardian (guardian reminders, 11 Dec 2026), rendered by the caller. It waits here
   * like every other mail: master and brand switches, the brand's mail server, daily limit, quiet hours (`notBefore`),
   * the 48-hour stale drop and Stop all. Its unsubscribe link is the guardian's "Stop these reminders" link.
   */
  async enqueueGuardian(input: {
    dataMode: DataMode;
    panel: string;
    to: string;
    subject: string;
    html: string;
    text: string;
    stopUrl: string;
    notBefore: Date;
    reason: string;
    actor: MailActor;
  }, db: Pick<Database['db'], 'insert'> = this.db): Promise<string> {
    const [row] = await db
      .insert(mailOutbox)
      .values({
        dataMode: input.dataMode,
        panel: input.panel,
        source: 'guardian',
        templateVersionId: null,
        toEnc: this.crypto.encrypt(input.to)!,
        toMasked: maskEmail(input.to),
        subject: input.subject,
        bodyHtml: input.html,
        bodyText: input.text,
        unsubscribeUrl: input.stopUrl,
        notBefore: input.notBefore,
        reason: input.reason,
        createdBy: input.actor.system ? null : input.actor.id,
      })
      .returning({ id: mailOutbox.id });
    return row!.id;
  }

  /**
   * A mail the panel sent itself (17 Dec 2026): MFR's guardian Remind and Renew e-mail a fresh link from MFR's own mail
   * server, so MADP never holds the mail. It is written to the Queue and log anyway, as `panel_sent` (the panel said it
   * sent it) or `panel_failed` (the panel refused, with its reason), so an admin can see whether the guardian was
   * mailed. MADP never sends, retries or cancels such a row (only `queued` rows are), and it does not count towards the
   * brand's daily limit. With `id`, an earlier row of the same reminder is updated instead of adding a new one.
   */
  async recordPanelMail(input: {
    id?: string | null;
    dataMode: DataMode;
    panel: string;
    to: string | null;
    toMasked?: string | null;
    step?: number | null;
    subject: string;
    ok: boolean;
    error?: string | null;
    reason: string;
    actor: MailActor;
  }): Promise<string> {
    const now = this.clock();
    const note = input.ok
      ? `${input.panel.toUpperCase()} sent this mail itself from its own mail server. MADP did not hold or send it.`
      : `${input.panel.toUpperCase()} did not send this mail.`;
    const set = {
      status: input.ok ? 'panel_sent' : 'panel_failed',
      lastError: input.ok ? null : (input.error ?? 'The panel refused').slice(0, 300),
      sentAt: input.ok ? now : null,
      notBefore: now,
      reason: input.reason.slice(0, 500),
      createdAt: now,
      createdBy: input.actor.system ? null : input.actor.id,
    };
    if (input.id) {
      const [row] = await this.db
        .update(mailOutbox)
        .set(set)
        .where(and(eq(mailOutbox.id, input.id), inArray(mailOutbox.status, ['panel_sent', 'panel_failed'])))
        .returning({ id: mailOutbox.id });
      if (row) return row.id;
    }
    const [row] = await this.db
      .insert(mailOutbox)
      .values({
        dataMode: input.dataMode,
        panel: input.panel,
        source: 'guardian',
        step: input.step ?? null,
        templateVersionId: null,
        // the address is kept encrypted like every other row; empty when the panel did not give it
        toEnc: this.crypto.encrypt(input.to) ?? '',
        toMasked: input.to ? maskEmail(input.to) : (input.toMasked ?? null),
        subject: input.subject,
        bodyHtml: `<p>${note}</p>`,
        bodyText: note,
        ...set,
      })
      .returning({ id: mailOutbox.id });
    return row!.id;
  }

  /**
   * A mail about the member's own account (14 Dec 2026): on hold, deactivated, deleted, deleted for good or active
   * again, rendered by the caller (account-mail.ts). It waits here like every other member mail: master and brand
   * switches, the brand's own mail server, daily limit, the 48-hour stale drop and Stop all, and never to a DEMO
   * member. A service message, so no marketing opt-in and no unsubscribe link, and it goes at once, not after quiet
   * hours: it tells the member why they can no longer sign in.
   */
  async enqueueAccount(input: {
    dataMode: DataMode;
    panel: string;
    to: string;
    subject: string;
    html: string;
    text: string;
    reason: string;
    actor: MailActor;
  }): Promise<string> {
    const [row] = await this.db
      .insert(mailOutbox)
      .values({
        dataMode: input.dataMode,
        panel: input.panel,
        source: 'account',
        templateVersionId: null,
        toEnc: this.crypto.encrypt(input.to)!,
        toMasked: maskEmail(input.to),
        subject: input.subject,
        bodyHtml: input.html,
        bodyText: input.text,
        notBefore: this.clock(),
        reason: input.reason,
        createdBy: input.actor.system ? null : input.actor.id,
      })
      .returning({ id: mailOutbox.id });
    return row!.id;
  }

  /**
   * A brand's support e-mail with sample text, sent straight away to one address on the test list, through the
   * brand's own server (else the shared one). Needs the server only, not the Live switches. Never to a member.
   */
  async supportTest(panel: string, to: string, kind: SupportMailKind, actor: MailActor) {
    const ctl = await this.control();
    if (!ctl.global.testAddresses.includes(to))
      throw new ForbiddenException('Add this address to the test list in Sending control first');
    const smtp = this.transportOverride ? 'shared' : await this.mailer.smtpState(panel);
    const body = renderSupportMail(await this.mailer.brand(panel), {
      kind,
      ticketNo: `${panel.toUpperCase()}-TEST-00001`,
      firstName: 'Test',
      message:
        kind === 'resolved'
          ? 'We checked your account and the missing points are now added.'
          : 'Thank you for writing to us. We checked your account and the points for your last survey are now added. They show on your dashboard within a few minutes.',
    });
    const [row] = await this.db
      .insert(mailOutbox)
      .values({
        dataMode: 'live',
        panel,
        source: 'test',
        templateVersionId: null,
        toEnc: this.crypto.encrypt(to)!,
        toMasked: maskEmail(to),
        subject: `[TEST] ${body.subject}`,
        bodyHtml: body.html,
        bodyText: body.text,
        notBefore: this.clock(),
        reason: 'Test support mail',
        createdBy: actor.id,
      })
      .returning();
    await this.log(actor, 'mail.test_sent', 'mail_outbox', row!.id, { support: kind, to: maskEmail(to) }, panel);
    const out = await this.deliver(row!);
    if (out.status !== 'sent')
      await this.db
        .update(mailOutbox)
        .set({ status: 'failed', lastError: out.error ?? out.status })
        .where(and(eq(mailOutbox.id, row!.id), eq(mailOutbox.status, 'queued')));
    return { id: row!.id, ok: out.status === 'sent', smtp, ...out };
  }

  /** One member of one brand, by registered e-mail, MADP member id or the panel's own member id. */
  private async findMember(mode: DataMode, panel: string, member: string) {
    const m = member.trim();
    const hash = m.includes('@') ? this.crypto.emailHash(m) : null;
    if (m.includes('@') && !hash) throw new BadRequestException('Not a valid e-mail address');
    const uuid = /^[0-9a-f-]{36}$/i.test(m);
    const rows = (
      await this.db.execute<{ person: string; membership: string; email_enc: string | null; first_name_enc: string | null; timezone: string | null }>(sql`
        select pm.master_person_id as person, pm.id as membership, si.email_enc, si.first_name_enc, si.timezone
        from panel_membership pm join source_identity si on si.id = pm.source_identity_id
        where pm.data_mode = ${mode} and pm.panel = ${panel} and pm.status <> 'guardian' and (
          ${hash ? sql`si.email_hash = ${hash}` : uuid ? sql`pm.master_person_id = ${m}::uuid` : sql`si.source_member_id = ${m}`})
        limit 2`)
    ).rows;
    if (!rows.length) throw new NotFoundException('No member of this brand matches');
    if (rows.length > 1) throw new ConflictException('More than one member matches; use the MADP member id');
    return rows[0]!;
  }

  /** A one-off mail by hand to one member. With preview it only says whether it would go. */
  async manualMember(mode: DataMode, b: ManualMemberSend, actor: MailActor) {
    const v = await this.db
      .select({ status: messageTemplateVersions.status, panel: messageTemplates.panel, kind: messageTemplates.kind })
      .from(messageTemplateVersions)
      .innerJoin(messageTemplates, eq(messageTemplates.id, messageTemplateVersions.templateId))
      .where(eq(messageTemplateVersions.id, b.templateVersionId));
    const t = v[0];
    if (!t) throw new NotFoundException('Template version not found');
    if (t.panel !== b.panel) throw new BadRequestException('The template belongs to another brand');
    if (t.status !== 'approved') throw new ConflictException('Only an approved template version can be sent');
    const m = await this.findMember(mode, b.panel, b.member);
    const now = this.clock();
    const basis = KIND_BASIS[t.kind as CampaignKind];
    const consent = BASIS_CONSENT[basis];
    const policy = await this.engagement.policy(b.panel);
    const [g] = (
      await this.db.execute<Parameters<typeof gate>[0] & Record<string, unknown>>(sql`
        select ${contactColumns(consent, now)} from panel_membership pm
        join source_identity si on si.id = pm.source_identity_id where pm.id = ${m.membership}`)
    ).rows;
    const stop = gate(g!, basis, consent, policy);
    const notBefore = stop ? null : nextSendTime(now, m.timezone, policy.quietStartHour, policy.quietEndHour);
    const live = (await this.control()).isLive(b.panel);
    const email = this.crypto.decrypt(m.email_enc);
    await this.log(actor, b.preview ? 'mail.manual_preview' : 'mail.manual_requested', 'master_person', m.person, {
      versionId: b.templateVersionId,
      reason: b.reason,
      stoppedBy: stop,
    }, b.panel);
    const answer = {
      member: m.person,
      to: maskEmail(email),
      wouldSend: !stop,
      stoppedBy: stop,
      consentRequired: consent,
      notBefore: notBefore?.toISOString() ?? null,
      live,
      demo: mode !== 'live',
    };
    if (b.preview) return { ...answer, queued: false };
    if (!live) throw new ForbiddenException('Sending is off for this brand. Turn on the master and brand switches in Sending control.');
    if (stop) throw new ConflictException(`Not sent: ${stop.replace(/_/g, ' ')}`);
    const eventId = randomUUID();
    await this.db.insert(communicationEvents).values({
      id: eventId,
      dataMode: mode,
      masterPersonId: m.person,
      panel: b.panel,
      channel: 'email',
      state: 'queued',
      dryRun: false,
      plannedFor: notBefore,
      occurredAt: now,
    });
    const composer = await this.engagement.composer(b.templateVersionId, this.origin());
    const id = await this.enqueueMember({
      dataMode: mode,
      panel: b.panel,
      source: 'manual',
      member: m,
      templateVersionId: b.templateVersionId,
      composer,
      eventId,
      notBefore: notBefore!,
      reason: b.reason,
      actor,
    });
    await this.log(actor, 'mail.manual_queued', 'mail_outbox', id ?? eventId, { reason: b.reason }, b.panel);
    return { ...answer, queued: true, id };
  }

  /** Sends an approved campaign for real: same rules as its dry run, and a queued mail per member who passes. */
  async sendCampaign(id: string, reason: string, actor: MailActor) {
    const c = await this.db.query.campaigns.findFirst({ where: eq(campaigns.id, id) });
    if (!c) throw new NotFoundException();
    if (c.status !== 'approved') throw new ConflictException(`Only an approved campaign can be sent (this one is ${c.status})`);
    if (!(await this.control()).isLive(c.panel))
      throw new ForbiddenException('Sending is off for this brand. Turn on the master and brand switches in Sending control.');
    const now = this.clock();
    const policy = await this.engagement.policy(c.panel);
    const basis = KIND_BASIS[c.kind as CampaignKind];
    const consent = BASIS_CONSENT[basis];
    const rows = (await this.engagement.campaignAudience(c, consent, now)).rows;
    const [run] = await this.db
      .insert(campaignRuns)
      .values({ campaignId: c.id, dryRun: false, requestedBy: actor.id })
      .returning({ id: campaignRuns.id });
    const composer = await this.engagement.composer(c.templateVersionId, this.origin());
    const reasons: Record<string, number> = {};
    let queued = 0;
    for (const r of rows) {
      const stop = gate(r, basis, consent, policy, r.already);
      const eventId = randomUUID();
      const notBefore = stop ? null : nextSendTime(now, r.timezone, policy.quietStartHour, policy.quietEndHour);
      await this.db.insert(communicationEvents).values({
        id: eventId,
        dataMode: c.dataMode,
        masterPersonId: r.person,
        panel: c.panel,
        campaignId: c.id,
        runId: run!.id,
        channel: 'email',
        state: stop ? 'suppressed' : 'queued',
        reason: stop,
        dryRun: false,
        plannedFor: notBefore,
        occurredAt: now,
      });
      if (stop) {
        reasons[stop] = (reasons[stop] ?? 0) + 1;
        continue;
      }
      await this.enqueueMember({
        dataMode: c.dataMode,
        panel: c.panel,
        source: 'campaign',
        member: r,
        templateVersionId: c.templateVersionId,
        composer,
        eventId,
        notBefore: notBefore!,
        campaignId: c.id,
        reason,
        actor,
      });
      queued++;
    }
    const counts = { audience: rows.length, queued, suppressed: rows.length - queued, reasons, consentRequired: consent, basis };
    await this.db.update(campaignRuns).set({ counts, finishedAt: new Date() }).where(eq(campaignRuns.id, run!.id));
    await this.log(actor, 'campaign.sent', 'campaign', c.id, { runId: run!.id, reason, ...counts }, c.panel);
    return { runId: run!.id, dryRun: false, ...counts };
  }

  // --- delivery -------------------------------------------------------------------------------------------------

  /**
   * Hands due mails to the mail server. Test mails always go (to the test list only). Member mails wait while the
   * master or brand switch is off, respect the brand's daily limit, and are dropped when stale (48 hours late) or
   * when their automation was switched off. DEMO members are never e-mailed.
   */
  async sendDue(): Promise<{ sent: number; failed: number; skipped: number; waiting: number }> {
    const now = this.clock();
    const ctl = await this.control();
    await this.cancelWhere(sql`status = 'queued' and source <> 'test' and not_before < ${new Date(now.getTime() - STALE_MS)}`, 'Dropped: more than 48 hours late');
    await this.cancelWhere(
      sql`automation_id in (select id from automation where not send_live or status <> 'active')`,
      'Dropped: its automation was switched off',
    );
    const sentToday = new Map(
      (
        await this.db.execute<{ panel: string; n: string }>(sql`
          select panel, count(*) as n from mail_outbox where source <> 'test' and status = 'sent'
            and sent_at > ${new Date(now.getTime() - DAY)} group by panel`)
      ).rows.map((r) => [r.panel, Number(r.n)]),
    );
    // Supply360 invitations come in large batches: ones that can't go now stay out of the run, so they never crowd
    // out other mails.
    const full = this.panels
      .all()
      .map((p) => p.code)
      .filter((p) => !ctl.isLive(p) || (sentToday.get(p) ?? 0) >= ctl.panel(p).dailyLimit);
    const held = ctl.supply360.live
      ? full.length
        ? and(eq(mailOutbox.source, 'supply360'), inArray(mailOutbox.panel, full))
        : sql`false`
      : eq(mailOutbox.source, 'supply360');
    const due = await this.db
      .select()
      .from(mailOutbox)
      .where(and(eq(mailOutbox.status, 'queued'), lte(mailOutbox.notBefore, now), sql`not (${held})`))
      .orderBy(mailOutbox.notBefore)
      .limit(BATCH);
    const out = { sent: 0, failed: 0, skipped: 0, waiting: 0 };
    // A brand whose mail server is not ready waits; the other brands still send.
    const noServer = new Set<string>();
    for (const row of due) {
      if (noServer.has(row.panel)) {
        out.waiting++;
        continue;
      }
      if (row.source !== 'test') {
        if (row.dataMode !== 'live') {
          await this.finish(row, 'skipped', 'DEMO member: never e-mailed', 'cancelled');
          out.skipped++;
          continue;
        }
        const n = sentToday.get(row.panel) ?? 0;
        if (!ctl.isLive(row.panel) || n >= ctl.panel(row.panel).dailyLimit) {
          out.waiting++;
          continue;
        }
        sentToday.set(row.panel, n + 1);
      }
      const r = await this.deliver(row);
      if (r.status === 'sent') out.sent++;
      else if (r.status === 'failed') out.failed++;
      else if (r.status === 'no_smtp') {
        noServer.add(row.panel);
        if (row.source !== 'test') sentToday.set(row.panel, (sentToday.get(row.panel) ?? 1) - 1);
        out.waiting++;
      }
    }
    return out;
  }

  private async finish(row: typeof mailOutbox.$inferSelect, status: string, error: string | null, eventState: string) {
    await this.db
      .update(mailOutbox)
      .set({ status, lastError: error, ...(status === 'sent' ? { sentAt: this.clock() } : {}) })
      .where(eq(mailOutbox.id, row.id));
    if (row.eventId)
      await this.db
        .update(communicationEvents)
        .set({ state: eventState, ...(eventState === 'cancelled' ? { reason: 'demo' } : {}) })
        .where(eq(communicationEvents.id, row.eventId));
  }

  /** One mail to the server. Claimed first, so a second worker skips it. */
  private async deliver(row: typeof mailOutbox.$inferSelect): Promise<{ status: string; error?: string }> {
    const t = await this.transport(row.panel);
    if (!t) {
      const error = `No mail server ready for ${row.panel.toUpperCase()}: save it and switch "Send e-mail to members" on (Support settings)`;
      await this.db.update(mailOutbox).set({ lastError: error }).where(eq(mailOutbox.id, row.id));
      return { status: 'no_smtp', error };
    }
    const [claimed] = await this.db
      .update(mailOutbox)
      .set({ status: 'sending' })
      .where(and(eq(mailOutbox.id, row.id), eq(mailOutbox.status, 'queued')))
      .returning({ id: mailOutbox.id });
    if (!claimed) return { status: 'taken' };
    try {
      const from = await this.mailer.fromFor(row.panel);
      if (!from) throw new Error(`No sender address for ${row.panel.toUpperCase()} (Support settings or Brands & settings)`);
      await t.sendMail({
        from,
        replyTo: await this.mailer.replyToFor(row.panel),
        to: this.crypto.decrypt(row.toEnc)!,
        subject: row.subject,
        html: row.bodyHtml,
        text: row.bodyText,
        headers: {
          'X-MADP-Mail': row.id,
          ...(row.unsubscribeUrl
            ? { 'List-Unsubscribe': `<${row.unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
            : {}),
        },
      });
      await this.finish(row, 'sent', null, 'sent');
      return { status: 'sent' };
    } catch (e) {
      const attempts = row.attempts + 1;
      const final = attempts >= RETRY_MINUTES.length;
      const error = (safeMailError((e as Error).message) ?? 'Unknown error').slice(0, 250);
      await this.db
        .update(mailOutbox)
        .set({
          status: final ? 'failed' : 'queued',
          attempts,
          lastError: error,
          notBefore: new Date(this.clock().getTime() + (RETRY_MINUTES[attempts - 1] ?? 60) * 60_000),
        })
        .where(eq(mailOutbox.id, row.id));
      if (final && row.eventId)
        await this.db.update(communicationEvents).set({ state: 'failed' }).where(eq(communicationEvents.id, row.eventId));
      if (row.source === 'test') {
        await this.db.update(mailOutbox).set({ status: 'failed' }).where(eq(mailOutbox.id, row.id));
        return { status: 'failed', error };
      }
      return { status: final ? 'failed' : 'retry', error };
    }
  }

  // --- unsubscribe ----------------------------------------------------------------------------------------------

  /** The membership an unsubscribe link belongs to, or null when the link is not genuine. */
  async unsubscribeTarget(token: string) {
    const id = readUnsubscribeToken(this.env.PII_HASH_KEY, token);
    if (!id) return null;
    const pm = await this.db.query.panelMemberships.findFirst({ where: eq(panelMemberships.id, id) });
    return pm ? { membership: pm, panelName: this.panels.get(pm.panel as PanelCode)?.name ?? pm.panel.toUpperCase() } : null;
  }

  /** The member's own opt-out from the link in a mail: no more MADP mails from this brand, and waiting ones cancelled. */
  async unsubscribe(token: string, ip: string | null) {
    const target = await this.unsubscribeTarget(token);
    if (!target) return null;
    const pm = target.membership;
    await this.db.insert(contactPreferences).values({
      dataMode: pm.dataMode,
      panelMembershipId: pm.id,
      panel: pm.panel,
      channel: 'email',
      status: 'opted_out',
      source: 'unsubscribe_link',
      reason: 'The member used the unsubscribe link in an e-mail',
      recordedBy: MEMBER_ACTOR,
    });
    await this.db.insert(communicationEvents).values({
      dataMode: pm.dataMode,
      masterPersonId: pm.masterPersonId,
      panel: pm.panel,
      channel: 'email',
      state: 'opted_out',
      reason: 'unsubscribe_link',
      dryRun: false,
      occurredAt: this.clock(),
    });
    const cancelled = await this.cancelWhere(
      sql`master_person_id = ${pm.masterPersonId} and panel = ${pm.panel} and source <> 'test'`,
      'The member unsubscribed',
    );
    await this.audit.record({
      actorId: null,
      actorType: 'system',
      action: 'mail.unsubscribed',
      panel: pm.panel,
      targetType: 'panel_membership',
      targetId: pm.id,
      metadata: { cancelled, source: 'unsubscribe_link' },
      ip,
    });
    return { panelName: target.panelName };
  }

  private async log(
    actor: MailActor,
    action: string,
    targetType: string,
    targetId: string,
    metadata: Record<string, unknown>,
    panel: string | null = null,
  ) {
    await this.audit.record({
      actorId: actor.id,
      actorType: actor.system ? 'system' : 'admin',
      action,
      panel,
      targetType,
      targetId,
      metadata,
      ip: actor.ip,
    });
  }
}
