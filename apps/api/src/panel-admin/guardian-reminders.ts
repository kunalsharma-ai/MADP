import { createHmac, timingSafeEqual } from 'node:crypto';
import { ConflictException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import {
  DEFAULT_GUARDIAN_PAGES,
  GUARDIAN_MAX_REMINDERS,
  GUARDIAN_WAIT_STAGES,
  GuardianReminderRules,
  type DataMode,
  type GuardianReminderPlan,
  type GuardianReminderPlanRow,
  type GuardianReminderStatus,
  type GuardianReminderVia,
  type GuardianSkipReason,
  type PanelCode,
} from '@madp/contracts';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import type { ApiEnv } from '@madp/config';
import { API_ENV } from '../common/tokens.js';
import { AuditService } from '../audit/audit.service.js';
import { AudienceService } from '../audience/audience.service.js';
import { FieldCrypto, maskEmail, normaliseEmail } from '../crypto/field-crypto.js';
import { Database } from '../db/database.js';
import { guardianReminderLog, guardianReminderSettings, guardianReminderStops } from '../db/schema.js';
import { EngagementService } from '../engagement/engagement.service.js';
import { MailSender } from '../engagement/mail-sender.js';
import { nextSendTime } from '../engagement/schedule.js';
import { SupportMailer } from '../support/support-mailer.js';
import { PanelAdminService } from './panel-admin.service.js';
import { renderGuardianMail, teenFirst } from './guardian-reminder-mail.js';

const DAY = 86_400_000;
/** The panel answers at most this many registrations per list. */
const PANEL_PAGE = 200;
/** The actor MADP names on panel calls of the hourly guardian reminder run (no admin involved). */
export const GUARDIAN_SCHEDULER_ACTOR = '00000000-0000-0000-0000-000000000002';
/** Never two reminders to one guardian within this many days, even by hand. */
const MIN_GAP_DAYS = 2;

/** A registration as the panel lists it (contract admin.teens, teenRegistrations). */
export interface PanelRegistration {
  id: string;
  reference?: string;
  status: string;
  teen?: string | null;
  guardian?: { relation?: string | null; email?: string | null } | null;
  daysWaiting?: number;
  updatedAt?: string | null;
  actions?: string[];
}

export interface Sent {
  step1At?: Date;
  step2At?: Date;
}

export interface Decision extends GuardianReminderPlanRow {
  email: string | null;
  relation: string | null;
}

/** What went wrong, in the panel's own words where it gave some (MFR: "E-mails from the console are off ..."). */
export function failReason(e: unknown): string {
  const r = (e as { getResponse?: () => unknown })?.getResponse?.();
  const m =
    r && typeof r === 'object' && 'message' in r
      ? String((r as { message: unknown }).message)
      : (e as Error)?.message;
  return (m || 'Failed').slice(0, 300);
}

/** A full (unmasked) guardian address, or null when the panel sent a masked or empty one. */
export function usableEmail(v: string | null | undefined): string | null {
  const s = String(v ?? '');
  if (/[*•…]/.test(s)) return null;
  return normaliseEmail(s);
}

/**
 * Who gets a reminder now, and at which step. Pure, so the rules can be tested without a panel:
 * - step 1 once a registration has waited `firstAfterDays` (by hand: at once);
 * - step 2 once `secondAfterDays - firstAfterDays` days have passed since step 1 and nothing changed for 2 days
 *   (by hand: 2 days after step 1);
 * - never more than two, never to a guardian who asked to stop, never to the same guardian twice in one run, and
 *   never past `maxWaitingDays` (automatic runs).
 */
export function planReminders(input: {
  items: PanelRegistration[];
  rules: GuardianReminderRules;
  sent: Map<string, Sent>;
  stopped: (email: string) => boolean;
  now: Date;
  manual: boolean;
}): Decision[] {
  const { rules, now, manual } = input;
  const seen = new Set<string>();
  let sends = 0;
  return input.items.map((r) => {
    const days =
      typeof r.daysWaiting === 'number'
        ? r.daysWaiting
        : r.updatedAt
          ? Math.max(0, Math.floor((now.getTime() - new Date(r.updatedAt).getTime()) / DAY))
          : 0;
    const email = usableEmail(r.guardian?.email);
    const base: Decision = {
      id: r.id,
      reference: r.reference ?? r.id,
      teen: teenFirst(r.teen),
      status: r.status,
      daysWaiting: days,
      guardianMasked: maskEmail(email) ?? (r.guardian?.email ? String(r.guardian.email) : null),
      step: null,
      via: null,
      skip: null,
      email,
      relation: r.guardian?.relation ?? null,
    };
    const skip = (why: GuardianSkipReason): Decision => ({ ...base, skip: why });
    if (!(GUARDIAN_WAIT_STAGES as readonly string[]).includes(r.status)) return skip('not_waiting');
    if (!manual && !(rules.stages as string[]).includes(r.status)) return skip('stage_off');
    if (!manual && days > rules.maxWaitingDays) return skip('too_old');
    const s = input.sent.get(r.id) ?? {};
    let step: 1 | 2;
    if (s.step2At) return skip('done');
    if (s.step1At) {
      const since = (now.getTime() - s.step1At.getTime()) / DAY;
      const need = manual
        ? MIN_GAP_DAYS
        : Math.max(MIN_GAP_DAYS, rules.secondAfterDays - rules.firstAfterDays);
      if (since < need) return skip(manual ? 'gap' : 'too_soon');
      if (!manual && days < MIN_GAP_DAYS) return skip('too_soon');
      step = 2;
    } else {
      if (!manual && days < rules.firstAfterDays) return skip('too_soon');
      step = 1;
    }
    if (!email) return skip('no_email');
    if (input.stopped(email)) return skip('stopped');
    const via: GuardianReminderVia | null = r.actions?.includes('remind')
      ? 'panel'
      : rules.guardianPageUrl
        ? 'mail'
        : null;
    if (!via) return skip('no_way');
    if (seen.has(email)) return skip('same_guardian');
    if (!manual && sends >= rules.perRunLimit) return skip('limit');
    seen.add(email);
    sends++;
    return { ...base, step, via };
  });
}

export function summarise(rows: Decision[], dryRun: boolean, listCut: boolean): GuardianReminderPlan {
  const send = { step1: 0, step2: 0, mail: 0, panel: 0 };
  const skipped: GuardianReminderPlan['skipped'] = {};
  for (const r of rows) {
    if (r.step) {
      send[r.step === 1 ? 'step1' : 'step2']++;
      send[r.via!]++;
    } else if (r.skip) skipped[r.skip] = (skipped[r.skip] ?? 0) + 1;
  }
  // the sends first, then the rest; never the full address
  const out = [...rows]
    .sort((a, b) => Number(!!a.skip) - Number(!!b.skip))
    .slice(0, 100)
    .map(({ email: _e, relation: _r, ...row }) => row);
  return { dryRun, checked: rows.length, listCut, send, skipped, rows: out };
}

type Setting = typeof guardianReminderSettings.$inferSelect;
interface Actor {
  id: string | null;
  ip: string | null;
  system?: boolean;
}

/**
 * Guardian reminders for teen registrations waiting on a parent or guardian (Kunal, 11 Dec 2026). See
 * packages/contracts/src/guardian-reminders.ts for the rules and docs/GUARDIAN_REMINDERS.md for the whole story.
 */
@Injectable()
export class GuardianReminders {
  /** Tests use a fixed clock. */
  clock: () => Date = () => new Date();

  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly database: Database,
    private readonly panel: PanelAdminService,
    private readonly audit: AuditService,
    private readonly audience: AudienceService,
    private readonly crypto: FieldCrypto,
    private readonly sender: MailSender,
    private readonly mailer: SupportMailer,
    private readonly engagement: EngagementService,
  ) {}

  private get db() {
    return this.database.db;
  }

  private mode(): DataMode {
    return this.audience.defaultMode();
  }

  defaults(panel: string): GuardianReminderRules {
    return GuardianReminderRules.parse({ guardianPageUrl: DEFAULT_GUARDIAN_PAGES[panel] ?? null });
  }

  async setting(panel: string): Promise<Setting & { rules: GuardianReminderRules }> {
    const row = await this.db.query.guardianReminderSettings.findFirst({
      where: eq(guardianReminderSettings.panel, panel),
    });
    if (!row)
      return {
        panel,
        rules: this.defaults(panel),
        status: 'draft',
        live: false,
        editedBy: null,
        editedAt: null,
        approvedBy: null,
        approvedAt: null,
        reason: null,
        note: null,
        lastRunAt: null,
        updatedAt: this.clock(),
      };
    const parsed = GuardianReminderRules.safeParse(row.rules);
    return { ...row, rules: parsed.success ? parsed.data : this.defaults(panel) };
  }

  async view(
    panel: PanelCode,
    adminId: string,
    can: { edit: boolean; approve: boolean; flip: boolean; send: boolean },
  ) {
    const s = await this.setting(panel);
    const since = new Date(this.clock().getTime() - 7 * DAY);
    const recent = await this.db
      .select({
        step: guardianReminderLog.step,
        state: guardianReminderLog.state,
        n: sql<number>`count(*)::int`,
      })
      .from(guardianReminderLog)
      .where(
        and(
          eq(guardianReminderLog.panel, panel),
          eq(guardianReminderLog.dataMode, this.mode()),
          gte(guardianReminderLog.createdAt, since),
        ),
      )
      .groupBy(guardianReminderLog.step, guardianReminderLog.state);
    const stopped = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(guardianReminderStops)
      .where(and(eq(guardianReminderStops.panel, panel), gte(guardianReminderStops.createdAt, since)));
    const latest = await this.db
      .select()
      .from(guardianReminderLog)
      .where(
        and(
          eq(guardianReminderLog.panel, panel),
          eq(guardianReminderLog.dataMode, this.mode()),
          gte(guardianReminderLog.createdAt, since),
        ),
      )
      .orderBy(desc(guardianReminderLog.createdAt))
      .limit(20);
    const lastFail = latest.find((r) => r.state === 'failed');
    const ctl = await this.sender.control();
    const ok = (st: number) =>
      recent.filter((r) => r.step === st && r.state !== 'failed').reduce((n, r) => n + r.n, 0);
    return {
      panel,
      rules: s.rules,
      status: s.status as GuardianReminderStatus,
      live: s.live,
      editedBy: s.editedBy,
      editedAt: s.editedAt?.toISOString() ?? null,
      approvedBy: s.approvedBy,
      approvedAt: s.approvedAt?.toISOString() ?? null,
      reason: s.reason,
      note: s.note,
      sendingLive: ctl.isLive(panel),
      lastRunAt: s.lastRunAt?.toISOString() ?? null,
      last7Days: {
        step1: ok(1),
        step2: ok(2),
        failed: recent.filter((r) => r.state === 'failed').reduce((n, r) => n + r.n, 0),
        stopped: stopped[0]?.n ?? 0,
      },
      lastFailure: lastFail
        ? { at: lastFail.createdAt.toISOString(), message: lastFail.error ?? 'Failed' }
        : null,
      recent: latest.map((r) => ({
        reference: r.reference ?? r.registrationId,
        step: r.step,
        via: r.via as GuardianReminderVia,
        state: r.state as 'queued' | 'done' | 'failed',
        error: r.error,
        trigger: r.trigger as 'auto' | 'manual',
        at: r.createdAt.toISOString(),
      })),
      canEdit: can.edit,
      canApprove: can.approve,
      canFlip: can.flip,
      canSendNow: can.send,
      mine: !!s.editedBy && s.editedBy === adminId,
    };
  }

  /** New rules go back to a second admin and switch the automation off. */
  async save(panel: PanelCode, rules: GuardianReminderRules, reason: string, actor: Actor) {
    const before = await this.setting(panel);
    const now = this.clock();
    const set = {
      rules,
      status: 'pending',
      live: false,
      editedBy: actor.id,
      editedAt: now,
      approvedBy: null,
      approvedAt: null,
      reason,
      note: null,
      updatedAt: now,
    };
    await this.db
      .insert(guardianReminderSettings)
      .values({ panel, ...set })
      .onConflictDoUpdate({ target: guardianReminderSettings.panel, set });
    const cancelled = before.live ? await this.cancelWaiting(panel, 'Guardian reminder rules changed') : 0;
    await this.log(actor, panel, 'teen.guardian_reminders.saved', {
      before: { rules: before.rules, status: before.status, live: before.live },
      after: { rules, status: 'pending', live: false },
      reason,
      metadata: { cancelled },
    });
    return { status: 'pending' as const };
  }

  /** Four eyes: whoever changed the rules cannot approve them. */
  async review(panel: PanelCode, decision: 'approve' | 'reject', note: string | undefined, actor: Actor) {
    const s = await this.setting(panel);
    if (s.status !== 'pending') throw new ConflictException('There is no change waiting for approval');
    if (s.editedBy && s.editedBy === actor.id)
      throw new ForbiddenException('Another admin must approve: you made this change');
    const now = this.clock();
    const status = decision === 'approve' ? 'approved' : 'rejected';
    await this.db
      .update(guardianReminderSettings)
      .set({
        status,
        approvedBy: decision === 'approve' ? actor.id : null,
        approvedAt: decision === 'approve' ? now : null,
        note: note ?? null,
        live: false,
        updatedAt: now,
      })
      .where(eq(guardianReminderSettings.panel, panel));
    await this.log(actor, panel, `teen.guardian_reminders.${status}`, {
      after: { status },
      reason: note ?? null,
    });
    return { status };
  }

  async setLive(panel: PanelCode, live: boolean, reason: string, actor: Actor) {
    const s = await this.setting(panel);
    if (live && s.status !== 'approved')
      throw new ConflictException('A second admin must approve the rules before they can go Live');
    await this.db
      .update(guardianReminderSettings)
      .set({ live, reason, updatedAt: this.clock() })
      .where(eq(guardianReminderSettings.panel, panel));
    const cancelled = live ? 0 : await this.cancelWaiting(panel, 'Guardian reminders switched off');
    await this.log(actor, panel, 'teen.guardian_reminders.live', {
      before: { live: s.live },
      after: { live },
      reason,
      metadata: { cancelled },
    });
    return { live, cancelled };
  }

  /**
   * Switched off or changed: automatic reminders still waiting in the outbox are cancelled, and their steps freed so
   * the guardian can get them later. Reminders an admin sent by hand stay.
   */
  private async cancelWaiting(panel: string, why: string): Promise<number> {
    const rows = (
      await this.db.execute<{ id: string }>(sql`
        update mail_outbox set status = 'cancelled', last_error = ${why}
        where source = 'guardian' and panel = ${panel} and status = 'queued' and created_by is null
        returning id`)
    ).rows;
    if (rows.length)
      await this.db.delete(guardianReminderLog).where(
        inArray(
          guardianReminderLog.outboxId,
          rows.map((r) => r.id),
        ),
      );
    return rows.length;
  }

  /** The open registrations of the given steps, with full guardian addresses (never returned to the screen). */
  private async waiting(panel: PanelCode, actorId: string, stages: readonly string[]) {
    const byId = new Map<string, PanelRegistration>();
    let listCut = false;
    const get = async (q: Record<string, string | number>) => {
      const r = await this.panel.call<{ items?: PanelRegistration[] }>(
        panel,
        actorId,
        'GET',
        R.teenRegistrations,
        {
          ...q,
          full: 1,
        },
      );
      const items = (r.items ?? []).filter((i) => i && typeof i.id === 'string');
      for (const i of items) byId.set(i.id, i);
      return items.length;
    };
    const year = this.clock().getUTCFullYear();
    for (const status of stages) {
      // The panel answers its 200 most recent; one birth year at a time then reaches the older ones too.
      if ((await get({ status })) < PANEL_PAGE) continue;
      for (let born = year - 19; born <= year - 11; born++)
        if ((await get({ status, birthYear: born })) >= PANEL_PAGE) listCut = true;
    }
    return { items: [...byId.values()], listCut };
  }

  private async sentMap(panel: string, ids: string[]) {
    const map = new Map<string, Sent>();
    if (ids.length === 0) return map;
    const rows = await this.db
      .select()
      .from(guardianReminderLog)
      .where(
        and(
          eq(guardianReminderLog.panel, panel),
          eq(guardianReminderLog.dataMode, this.mode()),
          inArray(guardianReminderLog.registrationId, ids),
        ),
      );
    for (const r of rows) {
      if (r.state === 'failed') continue; // did not go out: still open
      const s = map.get(r.registrationId) ?? {};
      if (r.step === 1) s.step1At = r.createdAt;
      else s.step2At = r.createdAt;
      map.set(r.registrationId, s);
    }
    return map;
  }

  private async stoppedSet(panel: string) {
    const rows = await this.db
      .select({ h: guardianReminderStops.emailHash })
      .from(guardianReminderStops)
      .where(eq(guardianReminderStops.panel, panel));
    const set = new Set(rows.map((r) => r.h));
    return (email: string) => set.has(this.crypto.emailHash(email) ?? '');
  }

  /**
   * Works out (dry run) or sends the reminders. `ids` limits it to ticked registrations ("Remind guardian now"), which
   * ignores the day thresholds but keeps every other rule.
   */
  async run(
    panel: PanelCode,
    opts: { dryRun: boolean; ids?: string[]; reason?: string },
    actor: Actor,
  ): Promise<GuardianReminderPlan> {
    const s = await this.setting(panel);
    const manual = !!opts.ids;
    const actorId = actor.system ? GUARDIAN_SCHEDULER_ACTOR : actor.id!;
    const stages = manual ? GUARDIAN_WAIT_STAGES : s.rules.stages;
    const { items: all, listCut } = await this.waiting(panel, actorId, stages);
    const wanted = opts.ids ? new Set(opts.ids) : null;
    const items = wanted ? all.filter((i) => wanted.has(i.id)) : all;
    const now = this.clock();
    const decisions = planReminders({
      items,
      rules: s.rules,
      sent: await this.sentMap(
        panel,
        items.map((i) => i.id),
      ),
      stopped: await this.stoppedSet(panel),
      now,
      manual,
    });
    if (wanted)
      for (const id of wanted)
        if (!items.some((i) => i.id === id))
          decisions.push({
            id,
            reference: id,
            teen: '',
            status: 'unknown',
            daysWaiting: 0,
            guardianMasked: null,
            step: null,
            via: null,
            skip: 'not_found',
            email: null,
            relation: null,
          });
    const plan = summarise(decisions, opts.dryRun, listCut && !manual);
    const meta = { ...plan.send, skipped: plan.skipped, checked: plan.checked, fullContact: true };
    if (opts.dryRun) {
      await this.log(actor, panel, 'teen.guardian_reminders.dry_run', { metadata: { ...meta, manual } });
      return plan;
    }

    const policy = await this.engagement.policy(panel);
    const brand = await this.mailer.brand(panel);
    const mode = this.mode();
    let queued = 0;
    let failed = 0;
    // After the panel refuses once (e.g. MFR's console e-mail switch is off) the rest of this run would be refused
    // the same way: don't ask again until the next run.
    let panelRefused: string | null = null;
    for (const d of decisions) {
      if (!d.step || !d.via || !d.email) continue;
      if (d.via === 'panel' && panelRefused) {
        failed++;
        continue;
      }
      // outboxId is kept on a retry: a panel reminder updates its earlier Queue and log row instead of adding one
      const fresh = {
        via: d.via,
        state: 'queued',
        error: null,
        trigger: manual ? 'manual' : 'auto',
        createdBy: actor.system ? null : actor.id,
        createdAt: now,
      };
      const [log] = await this.db
        .insert(guardianReminderLog)
        .values({
          dataMode: mode,
          panel,
          registrationId: d.id,
          reference: d.reference,
          step: d.step,
          ...fresh,
        })
        // a step that failed before is tried again; one that went out (or is going) never twice
        .onConflictDoUpdate({
          target: [
            guardianReminderLog.dataMode,
            guardianReminderLog.panel,
            guardianReminderLog.registrationId,
            guardianReminderLog.step,
          ],
          set: fresh,
          setWhere: eq(guardianReminderLog.state, 'failed'),
        })
        .returning({ id: guardianReminderLog.id, outboxId: guardianReminderLog.outboxId });
      if (!log) continue; // a parallel run took this step
      const why = `${manual ? 'Remind guardian now' : 'Automatic guardian reminder'} (step ${d.step} of ${GUARDIAN_MAX_REMINDERS})`;
      try {
        if (d.via === 'panel') {
          await this.panel.call(panel, actorId, 'POST', R.teenRegistrationAction(d.id, 'remind'), undefined, {
            reason: `${why}${opts.reason ? `: ${opts.reason}` : ''}`.slice(0, 500),
          });
          // the panel mailed the guardian itself: listed in the Queue and log as "sent by the panel"
          const outboxId = await this.panelMailRow(mode, panel, d, log.outboxId, why, actor, true, null);
          await this.db
            .update(guardianReminderLog)
            .set({ state: 'done', outboxId })
            .where(eq(guardianReminderLog.id, log.id));
        } else {
          const stopUrl = this.stopUrl(panel, d.email);
          const mail = renderGuardianMail(brand, {
            step: d.step,
            teenFirstName: d.teen,
            relation: d.relation,
            pageUrl: s.rules.guardianPageUrl!.replace('{id}', encodeURIComponent(d.id)),
            stopUrl,
            reference: d.reference,
          });
          const outboxId = await this.sender.enqueueGuardian({
            dataMode: mode,
            panel,
            to: d.email,
            subject: mail.subject,
            html: mail.html,
            text: mail.text,
            stopUrl,
            notBefore: nextSendTime(now, s.rules.timeZone, policy.quietStartHour, policy.quietEndHour),
            reason: `Guardian reminder ${d.step} of ${GUARDIAN_MAX_REMINDERS} (${d.reference})`,
            actor,
          });
          await this.db
            .update(guardianReminderLog)
            .set({ outboxId })
            .where(eq(guardianReminderLog.id, log.id));
        }
        queued++;
      } catch (e) {
        failed++;
        // kept as failed with the reason, so the card shows it; the step stays open for the next run
        const fail = failReason(e);
        let outboxId = log.outboxId;
        if (d.via === 'panel') {
          panelRefused = fail;
          // shown in the Queue and log as "the panel did not send it", one row per reminder step
          outboxId = await this.panelMailRow(mode, panel, d, log.outboxId, why, actor, false, fail).catch(
            () => log.outboxId,
          );
        }
        await this.db
          .update(guardianReminderLog)
          .set({ state: 'failed', error: fail, outboxId })
          .where(eq(guardianReminderLog.id, log.id));
      }
    }
    if (!manual)
      await this.db
        .update(guardianReminderSettings)
        .set({ lastRunAt: now })
        .where(eq(guardianReminderSettings.panel, panel));
    await this.log(
      actor,
      panel,
      manual ? 'teen.guardian_reminders.send_now' : 'teen.guardian_reminders.run',
      {
        reason: opts.reason ?? null,
        metadata: {
          ...meta,
          queued,
          failed,
          ...(panelRefused ? { panelRefused } : {}),
          ...(manual ? { ticked: opts.ids!.length } : {}),
        },
      },
    );
    return { ...plan, queued, failed, ...(panelRefused ? { panelRefused } : {}) };
  }

  /** Hourly: every brand whose rules are approved and Live, while Sending control's master and brand switches are on. */
  async runLive(): Promise<{ panels: number; queued: number }> {
    const rows = await this.db
      .select()
      .from(guardianReminderSettings)
      .where(and(eq(guardianReminderSettings.live, true), eq(guardianReminderSettings.status, 'approved')));
    const ctl = await this.sender.control();
    let queued = 0;
    let panels = 0;
    for (const r of rows) {
      if (!ctl.isLive(r.panel)) continue;
      panels++;
      const out = await this.run(
        r.panel as PanelCode,
        { dryRun: false },
        { id: null, ip: null, system: true },
      );
      queued += out.queued ?? 0;
    }
    return { panels, queued };
  }

  /** The Queue and log row of a reminder the panel sends itself (sent, or refused with the panel's reason). */
  private panelMailRow(
    mode: DataMode,
    panel: string,
    d: Decision,
    existing: string | null,
    why: string,
    actor: Actor,
    ok: boolean,
    error: string | null,
  ): Promise<string> {
    return this.sender.recordPanelMail({
      id: existing,
      dataMode: mode,
      panel,
      to: d.email,
      step: d.step,
      subject: `Guardian reminder ${d.step} of ${GUARDIAN_MAX_REMINDERS}: fresh consent link (${d.reference})`,
      ok,
      error,
      reason: `${why}, sent by ${panel.toUpperCase()}'s own Remind`,
      actor,
    });
  }

  /**
   * Remind or Renew pressed on a Teen registrations row (17 Dec 2026): the panel e-mails the guardian a fresh link
   * itself. Written to the Queue and log like the automatic ones, so the admin sees whether it went. Best effort: the
   * guardian's address is looked up (masked, never in full) by the registration's reference; a failure here never
   * changes the answer of the action itself.
   */
  async recordBoardAction(
    panel: PanelCode,
    id: string,
    action: 'remind' | 'renew',
    result: { ok: true; reference: string | null } | { ok: false; error: string },
    reason: string,
    actor: Actor,
    who: { reference: string | null; toMasked: string | null },
  ): Promise<void> {
    try {
      const reference = (result.ok ? result.reference : null) ?? who.reference;
      const label = action === 'remind' ? 'Guardian reminder' : 'Guardian link renewed';
      await this.sender.recordPanelMail({
        dataMode: this.mode(),
        panel,
        to: null,
        toMasked: who.toMasked,
        subject: `${label} from Teen registrations: fresh consent link (${reference ?? id})`,
        ok: result.ok,
        error: result.ok ? null : result.error,
        reason: `${action === 'remind' ? 'Remind' : 'Renew'} pressed on Teen registrations: ${reason}`,
        actor,
      });
    } catch {
      /* never fails the admin's action */
    }
  }

  /**
   * Who a Remind/Renew on Teen registrations goes to: the registration's reference and its guardian's address as the
   * panel lists it (masked here, never kept in full). Read before the action, so the panel's last call stays the
   * action itself; any failure just leaves the Queue and log row without an address.
   */
  async boardWho(panel: PanelCode, id: string, actorId: string) {
    try {
      const r = await this.panel.call<{ items?: PanelRegistration[] }>(panel, actorId, 'GET', R.teenRegistrations, {
        q: id,
        full: 1,
      });
      const row = (r.items ?? []).find((i) => i?.id === id);
      const raw = row?.guardian?.email ? String(row.guardian.email) : null;
      return {
        reference: row?.reference ?? null,
        toMasked: raw ? (/[*•…]/.test(raw) ? raw : maskEmail(raw)) : null,
      };
    } catch {
      return { reference: null, toMasked: null };
    }
  }

  // --- the guardian's own "Stop these reminders" link ----------------------------------------------------------

  stopUrl(panel: string, email: string): string {
    return `${new URL(this.env.ADMIN_ORIGIN).origin}/api/v1/mail/guardian-stop?t=${encodeURIComponent(this.stopToken(panel, email))}`;
  }

  stopToken(panel: string, email: string): string {
    const h = this.crypto.emailHash(email)!;
    return `${panel}.${h}.${this.sign(panel, h)}`;
  }

  private sign(panel: string, hash: string) {
    return createHmac('sha256', this.env.PII_HASH_KEY)
      .update(`guardian-stop:${panel}:${hash}`)
      .digest('base64url')
      .slice(0, 32);
  }

  readStopToken(token: string): { panel: string; hash: string } | null {
    const m = /^([a-z0-9-]{2,20})\.([0-9a-f]{64})\.([A-Za-z0-9_-]{32})$/.exec(String(token).trim());
    if (!m) return null;
    const want = Buffer.from(this.sign(m[1]!, m[2]!));
    const got = Buffer.from(m[3]!);
    return want.length === got.length && timingSafeEqual(want, got) ? { panel: m[1]!, hash: m[2]! } : null;
  }

  panelName(panel: string) {
    return this.mailer.brand(panel).then((b) => b.name);
  }

  /** Records the stop and cancels this guardian's waiting reminders. Nothing is told to the panel. */
  async stop(token: string, ip: string | null) {
    const t = this.readStopToken(token);
    if (!t) return null;
    await this.db
      .insert(guardianReminderStops)
      .values({ panel: t.panel, emailHash: t.hash })
      .onConflictDoNothing();
    const cancelled = await this.sender.cancelWhere(
      sql`source = 'guardian' and panel = ${t.panel} and unsubscribe_url like ${`%${encodeURIComponent(token)}`}`,
      'The guardian asked for no more reminders',
    );
    await this.audit.record({
      actorId: null,
      actorType: 'system',
      action: 'teen.guardian_reminders.stopped',
      panel: t.panel,
      targetType: 'guardian_reminder',
      metadata: { cancelled, source: 'stop_link' },
      ip,
    });
    return { panelName: await this.panelName(t.panel) };
  }

  /** The two reminder mails with sample values, for the console's preview. */
  async preview(panel: PanelCode, step: 1 | 2) {
    const s = await this.setting(panel);
    const brand = await this.mailer.brand(panel);
    return renderGuardianMail(brand, {
      step,
      teenFirstName: 'Aarav',
      relation: 'mother',
      pageUrl: (s.rules.guardianPageUrl || DEFAULT_GUARDIAN_PAGES.t2o!).replace('{id}', 'example'),
      stopUrl: `${new URL(this.env.ADMIN_ORIGIN).origin}/api/v1/mail/guardian-stop?t=example`,
      reference: `${panel.toUpperCase()}-TN-EXAMPLE`,
    });
  }

  private log(
    actor: Actor,
    panel: string,
    action: string,
    extra: { before?: unknown; after?: unknown; reason?: string | null; metadata?: Record<string, unknown> },
  ) {
    return this.audit.record({
      actorId: actor.system ? null : actor.id,
      actorType: actor.system ? 'system' : 'admin',
      action,
      panel,
      targetType: 'guardian_reminder',
      targetId: panel,
      ip: actor.ip,
      ...(extra.before !== undefined ? { before: extra.before as Record<string, unknown> } : {}),
      ...(extra.after !== undefined ? { after: extra.after as Record<string, unknown> } : {}),
      ...(extra.reason ? { reason: extra.reason } : {}),
      ...(extra.metadata ? { metadata: extra.metadata } : {}),
    });
  }
}
