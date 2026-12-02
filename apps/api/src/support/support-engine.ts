import { Injectable, Logger } from '@nestjs/common';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import {
  SOLVED_STATUSES,
  VALUE_ACTIONS,
  type HandoffReason,
  type SupportActionCode,
  type SupportSnapshot,
} from '@madp/contracts';
import {
  supportActionLimits,
  supportActionsLog,
  supportDrafts,
  supportEmailOutbox,
  supportJobs,
  supportMessages,
  supportTickets,
  supportUnmatchedLog,
} from '../db/schema.js';
import { AuditService } from '../audit/audit.service.js';
import { SupportStore, type SupportConfig } from './support-store.js';
import { PanelUnavailable, SupportPanelGateway } from './panel-gateway.js';
import { detectIntent, findSensitive, scoreText, MATCH_LEAD, MATCH_SCORE } from './engine/detect-intent.js';
import { basicClean, normalise } from './engine/normalise.js';
import { evaluateRules, get, type TraceStep } from './engine/evaluate-rules.js';
import { renderTemplate, renderText } from './engine/template.js';
import { ackWhenOff, activeIncident, approvalRequired, automationBlocker } from './engine/automation.js';
import { buildContext, ruleContext } from './engine/context.js';
import { maskText } from './engine/mask.js';
import { addWorkingHours } from './engine/hours.js';
import type { StoredRule } from './support-store.js';

export type Ticket = typeof supportTickets.$inferSelect;
type Tx = Parameters<Parameters<SupportStore['db']['transaction']>[0]>[0];

/** Clarification chips: intent options, or the two "Something else" questions (spec 9). */
export type ClarifyOptions =
  | { kind: 'intents'; options: { code: string; label: string }[] }
  | { kind: 'followup'; about: { code: string; label: string }[]; recent: { code: string; label: string }[] };

export const ABOUT_OPTIONS = [
  { code: 'points', label: 'Points' },
  { code: 'rewards', label: 'Rewards' },
  { code: 'survey', label: 'A survey' },
  { code: 'account', label: 'My account' },
  { code: 'other', label: 'Something else' },
];

/**
 * The automatic pipeline (spec 6, 16.4): intent, member snapshot, rules, optional action, reply. Every write the member
 * can see happens in a transaction that re-reads the ticket and the switches first, so after a person takes over
 * (even a second earlier) the engine posts nothing. Whatever fails, the member gets a polite acknowledgement and the
 * ticket goes to a person.
 */
@Injectable()
export class SupportEngine {
  private readonly log = new Logger('SupportEngine');

  constructor(
    private readonly store: SupportStore,
    private readonly gateway: SupportPanelGateway,
    private readonly audit: AuditService,
  ) {}

  private get db() {
    return this.store.db;
  }

  async ticket(id: number): Promise<Ticket | undefined> {
    return this.db.query.supportTickets.findFirst({ where: eq(supportTickets.id, id) });
  }

  private async latestMemberText(ticketId: number): Promise<string> {
    const [m] = await this.db
      .select({ body: supportMessages.body })
      .from(supportMessages)
      .where(and(eq(supportMessages.ticketId, ticketId), eq(supportMessages.sender, 'member')))
      .orderBy(desc(supportMessages.id))
      .limit(1);
    return m?.body ?? '';
  }

  private slog(ticket: Ticket, step: string, extra: Record<string, unknown> = {}) {
    // One structured line per step; no e-mail, OTP or secret ever (spec 17.2).
    this.log.log(
      JSON.stringify({
        ticket: ticket.ticketNo,
        panel: ticket.panel,
        intent: ticket.intentCode,
        step,
        ...extra,
      }),
    );
  }

  /** Runs the engine for a ticket once (one job per member message). */
  async processTicket(ticketId: number, opts: { followUp?: boolean } = {}): Promise<'deferred' | void> {
    const started = Date.now();
    const ticket = await this.ticket(ticketId);
    if (!ticket || ticket.automationMode !== 'AUTO') return;
    if ((SOLVED_STATUSES as string[]).includes(ticket.status)) return;
    const sw = await this.store.switches();
    const blocker = automationBlocker(ticket, sw);
    // An agent has the ticket open (soft lock): try again when the lock ends, never hand over just for looking.
    if (blocker === 'locked') return 'deferred';
    if (blocker)
      return void (await this.handOver(ticket, blocker === 'intent' ? 'INTENT_OFF' : 'AUTOMATION_OFF'));

    const bank = await this.store.bank(ticket.panel);
    const text = await this.latestMemberText(ticket.id);
    const sensitive =
      findSensitive(basicClean(text), bank.sensitiveWords) ??
      findSensitive(normalise(text, bank.synonyms), bank.sensitiveWords);
    if (sensitive) return void (await this.handOver(ticket, 'SENSITIVE', { priority: 1, tag: 'sensitive' }));

    if (opts.followUp) {
      // A follow-up on an answered ticket: a clear new intent runs again, anything else (new information) goes to a person.
      const scores = scoreText(normalise(text, bank.synonyms), bank);
      const [first, second] = scores;
      const clear = first && first.score >= MATCH_SCORE && first.score - (second?.score ?? 0) >= MATCH_LEAD;
      if (!clear || first.intent === ticket.intentCode)
        return void (await this.handOver(ticket, 'FOLLOW_UP'));
      await this.setIntent(ticket, first.intent);
    }

    if (!ticket.intentCode) {
      const d = detectIntent(
        { message: text, category: ticket.category, subCategory: ticket.subCategory },
        bank,
      );
      this.slog(ticket, 'detect', { result: d.result });
      if (d.result === 'SENSITIVE')
        return void (await this.handOver(ticket, 'SENSITIVE', { priority: 1, tag: 'sensitive' }));
      if (d.result === 'NONE')
        await this.db
          .insert(supportUnmatchedLog)
          .values({
            ticketId: ticket.id,
            panel: ticket.panel,
            dataMode: ticket.dataMode,
            normalisedText: d.text.slice(0, 2000),
          })
          .onConflictDoNothing();
      if (d.result !== 'MATCH')
        return void (await this.sendClarify(ticket, d.result === 'CLARIFY' ? d.options : bank.topIntents));
      await this.setIntent(ticket, d.intent);
      const b2 = automationBlocker(ticket, sw);
      if (b2 === 'locked') return 'deferred';
      if (b2) return void (await this.handOver(ticket, 'INTENT_OFF'));
    }
    const intent = ticket.intentCode!;

    // The same member raised this issue 3 or more times in 7 days: a person looks at it (spec 15.2).
    const [{ n: repeats }] = (await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(supportTickets)
      .where(
        and(
          eq(supportTickets.panel, ticket.panel),
          eq(supportTickets.memberId, ticket.memberId),
          eq(supportTickets.intentCode, intent),
          gte(supportTickets.createdAt, new Date(Date.now() - 7 * 86_400_000)),
        ),
      )) as [{ n: number }];
    if (repeats >= 3) return void (await this.handOver(ticket, 'REPEATED_ISSUE', { priority: 2 }));

    const incident = activeIncident(ticket.panel, intent, sw);
    if (incident)
      return void (await this.sendTemplate(ticket, 'TPL-INCIDENT', null, {
        status: 'AUTO_REPLIED',
        incidentMessage: incident,
      }));

    let snapshot: SupportSnapshot;
    try {
      snapshot = await this.gateway.snapshot(
        ticket.panel,
        ticket.memberId,
        ticket.surveyRef,
        ticket.redemptionRef,
      );
    } catch (e) {
      this.slog(ticket, 'snapshot_failed', { code: e instanceof PanelUnavailable ? e.code : 'error' });
      return void (await this.handOver(ticket, 'PANEL_API_DOWN'));
    }
    const priority = Math.min(
      ticket.priority,
      snapshot.is_hcp ? 2 : 3,
      (snapshot.points_balance ?? 0) >= (snapshot.redeem_threshold ?? Infinity) ? 2 : 3,
    );
    await this.db
      .update(supportTickets)
      .set({ lastSnapshot: snapshot, priority, updatedAt: new Date() })
      .where(eq(supportTickets.id, ticket.id));
    ticket.priority = priority;
    ticket.lastSnapshot = snapshot;

    const rules = await this.store.rulesFor(intent, ticket.panel);
    const ctx = ruleContext(snapshot, { ...ticket, text: basicClean(text) });
    const { rule, trace } = evaluateRules(rules, ctx);
    await this.saveTrace(ticket, intent, trace);
    this.slog(ticket, 'rules', { rule: rule?.id ?? null, ms: Date.now() - started });
    if (!rule || rule.actionCode === 'CLARIFY')
      return void (await this.sendClarify(
        ticket,
        bank.topIntents.filter((c) => c !== intent),
      ));
    if (rule.actionCode === 'ESCALATE')
      return void (await this.handOver(ticket, 'RULE_ESCALATE', {
        templateKey: rule.templateKey,
        ruleId: rule.id,
        snapshot,
      }));

    let credited: number | null = null;
    if (rule.actionCode === 'FLAG') {
      await this.addTag(ticket, 'flagged');
    } else if (rule.actionCode) {
      const result = await this.runAction(ticket, rule, snapshot);
      this.slog(ticket, 'action', { action: rule.actionCode, ok: result.ok, reason: result.reason });
      if (!result.ok)
        return void (await this.handOver(ticket, 'ACTION_FAILED', {
          templateKey: rule.failTemplateKey,
          ruleId: rule.id,
          snapshot,
        }));
      credited = result.value ?? null;
      try {
        snapshot = await this.gateway.snapshot(
          ticket.panel,
          ticket.memberId,
          ticket.surveyRef,
          ticket.redemptionRef,
        );
      } catch {
        // The action is done; a person confirms it to the member.
        return void (await this.handOver(ticket, 'PANEL_API_DOWN'));
      }
    }
    await this.sendTemplate(ticket, rule.templateKey, snapshot, {
      status: rule.nextStatus,
      ruleId: rule.id,
      creditedPoints: credited,
    });
  }

  private async setIntent(ticket: Ticket, intent: string) {
    await this.db
      .update(supportTickets)
      .set({ intentCode: intent, updatedAt: new Date() })
      .where(eq(supportTickets.id, ticket.id));
    ticket.intentCode = intent;
  }

  private async addTag(ticket: Ticket, tag: string) {
    await this.db
      .update(supportTickets)
      .set({ tags: sql`array(select distinct unnest(${supportTickets.tags} || array[${tag}]::text[]))` })
      .where(eq(supportTickets.id, ticket.id));
  }

  private async saveTrace(ticket: Ticket, intent: string, trace: TraceStep[]) {
    await this.db
      .update(supportTickets)
      .set({ lastTrace: { intent, at: new Date().toISOString(), steps: trace } })
      .where(eq(supportTickets.id, ticket.id));
  }

  // ---- replies -------------------------------------------------------------------------------------------------

  async contextFor(
    ticket: Ticket,
    snapshot: SupportSnapshot | null,
    extra: { creditedPoints?: number | null; incidentMessage?: string | null } = {},
  ) {
    const cfg = await this.store.config();
    const p = cfg.panels[ticket.panel];
    return buildContext(snapshot, {
      ticketNo: ticket.ticketNo,
      firstName: ticket.memberFirstName,
      panelName: this.store.panels.name(ticket.panel),
      signature: p?.signature ?? `Team ${this.store.panels.name(ticket.panel)} Support`,
      supportHours: cfg.businessHours.label,
      slaHours: this.slaHours(ticket, cfg),
      redeemLink: p?.redeemLink ?? null,
      profileLink: p?.profileLink ?? null,
      privacyLink: p?.privacyLink ?? null,
      sensitivePanel: this.store.panels.sensitive(ticket.panel),
      ...extra,
    });
  }

  slaHours(ticket: Pick<Ticket, 'priority' | 'panel' | 'lastSnapshot'>, cfg: SupportConfig): number {
    const base = cfg.slaHours[String(ticket.priority)] ?? 24;
    const hcp = (ticket.lastSnapshot as SupportSnapshot | null)?.is_hcp;
    return hcp ? Math.min(base, cfg.hcpSlaHours) : base;
  }

  slaDue(
    ticket: Pick<Ticket, 'priority' | 'panel' | 'lastSnapshot'>,
    cfg: SupportConfig,
    from = new Date(),
  ): Date {
    return addWorkingHours(from, this.slaHours(ticket, cfg), cfg.businessHours, cfg.holidays);
  }

  /** Renders a template for this ticket; null when it can't be filled completely. */
  async render(
    ticket: Ticket,
    key: string,
    snapshot: SupportSnapshot | null,
    extra: Parameters<SupportEngine['contextFor']>[2] = {},
  ) {
    const tpl = await this.store.pickTemplate(key, ticket.panel, ticket.language, ticket.memberId);
    if (!tpl) return null;
    try {
      const out = renderTemplate(tpl, await this.contextFor(ticket, snapshot, extra));
      return {
        subject: maskText(out.subject),
        body: maskText(out.body),
        templateKey: key,
        variant: tpl.variantNo,
      };
    } catch (e) {
      this.slog(ticket, 'template_failed', { templateKey: key, err: (e as Error).message });
      return null;
    }
  }

  /** Posts a reply in a transaction that re-checks the switches; under approval mode it saves a draft instead. */
  async sendTemplate(
    ticket: Ticket,
    key: string,
    snapshot: SupportSnapshot | null,
    o: {
      status: string;
      ruleId?: string;
      creditedPoints?: number | null;
      incidentMessage?: string | null;
      clarify?: ClarifyOptions;
    },
  ): Promise<'sent' | 'draft' | 'blocked' | 'handed_over'> {
    const msg = await this.render(ticket, key, snapshot, {
      creditedPoints: o.creditedPoints,
      incidentMessage: o.incidentMessage,
    });
    if (!msg) {
      await this.handOver(ticket, 'TEMPLATE_ERROR');
      return 'handed_over';
    }
    const sw = await this.store.switches(true);
    const approval = !o.clarify && approvalRequired(ticket, sw);
    let out: 'sent' | 'draft' | 'blocked' = 'blocked';
    await this.db.transaction(async (tx) => {
      const [fresh] = await tx
        .select()
        .from(supportTickets)
        .where(eq(supportTickets.id, ticket.id))
        .for('update');
      if (!fresh || automationBlocker(fresh, sw)) return; // a person took over a moment ago: post nothing
      if (approval) {
        await tx.insert(supportDrafts).values({
          ticketId: fresh.id,
          subject: msg.subject,
          body: msg.body,
          templateKey: key,
          templateVariant: msg.variant,
          ruleId: o.ruleId ?? null,
          nextStatus: o.status,
        });
        await tx
          .update(supportTickets)
          .set({ matchedRuleId: o.ruleId ?? fresh.matchedRuleId, updatedAt: new Date() })
          .where(eq(supportTickets.id, fresh.id));
        out = 'draft';
        return;
      }
      await this.postMessage(tx, fresh, {
        sender: 'system',
        body: msg.body,
        subject: msg.subject,
        templateKey: key,
        variant: msg.variant,
        clarify: o.clarify,
      });
      const resolved = o.status === 'RESOLVED_AUTO';
      await tx
        .update(supportTickets)
        .set({
          status: o.status,
          matchedRuleId: o.ruleId ?? fresh.matchedRuleId,
          ...(o.clarify ? { clarifyCount: fresh.clarifyCount + 1 } : {}),
          ...(resolved ? { resolvedAt: new Date(), resolvedBy: 'auto' } : {}),
          updatedAt: new Date(),
        })
        .where(eq(supportTickets.id, fresh.id));
      out = 'sent';
    });
    if (out === 'blocked') this.slog(ticket, 'post_blocked');
    return out;
  }

  /** Inserts a member-visible message and its e-mail (outbox) in the caller's transaction. */
  async postMessage(
    tx: Tx,
    t: Ticket,
    m: {
      sender: 'system' | 'agent';
      body: string;
      subject: string;
      templateKey?: string | null;
      variant?: number | null;
      agentId?: string | null;
      clarify?: ClarifyOptions;
    },
  ) {
    const [row] = await tx
      .insert(supportMessages)
      .values({
        ticketId: t.id,
        sender: m.sender,
        agentId: m.agentId ?? null,
        body: m.body,
        templateKey: m.templateKey ?? null,
        templateVariant: m.variant ?? null,
        clarifyOptions: m.clarify ?? null,
      })
      .returning({ id: supportMessages.id });
    await tx.insert(supportEmailOutbox).values({
      messageId: row!.id,
      ticketId: t.id,
      panel: t.panel,
      toEnc: t.memberEmailEnc,
      subject: `${m.subject} [${t.ticketNo}]`.slice(0, 190),
      body: m.body,
      // DEMO tickets are never e-mailed.
      status: t.dataMode === 'demo' ? 'HELD' : 'PENDING',
      lastError: t.dataMode === 'demo' ? 'DEMO ticket: not e-mailed' : null,
    });
    await tx
      .update(supportTickets)
      .set({
        firstReplyAt: t.firstReplyAt ?? new Date(),
        lastReplyAt: new Date(),
        memberUnread: sql`${supportTickets.memberUnread} + 1`,
      })
      .where(eq(supportTickets.id, t.id));
    return row!.id;
  }

  /** The clarification menu (spec 9). Shown once: the second time the ticket goes to a person. */
  async sendClarify(ticket: Ticket, codes: string[]) {
    if (ticket.clarifyCount >= 1) return this.handOver(ticket, 'NO_INTENT');
    const intents = await this.store.intentsFor(ticket.panel);
    const label = (code: string) => {
      const i = intents.find((x) => x.code === code);
      return i ? (ticket.language === 'hi' && i.memberLabelHi ? i.memberLabelHi : i.memberLabelEn) : null;
    };
    const options = [...new Set(codes)]
      .map((code) => ({ code, label: label(code) }))
      .filter((o): o is { code: string; label: string } => !!o.label)
      .slice(0, 5);
    options.push({ code: 'OTHER', label: ticket.language === 'hi' ? 'कुछ और' : 'Something else' });
    return this.sendTemplate(ticket, 'TPL-CLARIFY', null, {
      status: 'AWAITING_MEMBER',
      clarify: { kind: 'intents', options },
    });
  }

  /** "Something else": the two follow-up questions (spec 9, layer 3). Once only. */
  async sendFollowUpQuestions(ticket: Ticket) {
    if (ticket.tags.includes('followup_asked')) return this.handOver(ticket, 'NO_INTENT');
    await this.addTag(ticket, 'followup_asked');
    return this.sendTemplate(ticket, 'TPL-SOMETHING-ELSE', null, {
      status: 'AWAITING_MEMBER',
      clarify: {
        kind: 'followup',
        about: ABOUT_OPTIONS,
        recent: [
          { code: 'yes', label: 'Yes, in the last 7 days' },
          { code: 'no', label: 'No, earlier' },
        ],
      },
    });
  }

  // ---- hand-over -----------------------------------------------------------------------------------------------

  /**
   * Gives the ticket to a person (spec 15.2): HUMAN mode, "Needs human", SLA timer started, and the member gets the
   * human-sounding acknowledgement (the rule's own reply for an "Escalate" rule). Returns false when a person
   * already had it.
   */
  async handOver(
    ticket: Ticket,
    reason: HandoffReason,
    o: {
      priority?: number;
      templateKey?: string;
      ruleId?: string;
      snapshot?: SupportSnapshot | null;
      tag?: string;
    } = {},
  ): Promise<boolean> {
    const cfg = await this.store.config();
    const sw = await this.store.switches(true);
    const snap = o.snapshot ?? (ticket.lastSnapshot as SupportSnapshot | null) ?? null;
    let ack = o.templateKey ? await this.render(ticket, o.templateKey, snap) : null;
    if (!ack) ack = await this.render(ticket, 'TPL-ESCALATED', null);
    const switchOff = reason === 'AUTOMATION_OFF' || reason === 'INTENT_OFF';
    const sendAck = ack && (!switchOff || ackWhenOff(ticket, sw));
    let changed = false;
    await this.db.transaction(async (tx) => {
      const [fresh] = await tx
        .select()
        .from(supportTickets)
        .where(eq(supportTickets.id, ticket.id))
        .for('update');
      if (!fresh || fresh.automationMode === 'HUMAN') return;
      const priority = Math.min(fresh.priority, o.priority ?? fresh.priority);
      await tx
        .update(supportTickets)
        .set({
          automationMode: 'HUMAN',
          status: 'ESCALATED',
          handoffReason: reason,
          priority,
          slaDueAt: this.slaDue({ ...fresh, priority }, cfg),
          matchedRuleId: o.ruleId ?? fresh.matchedRuleId,
          tags: o.tag
            ? sql`array(select distinct unnest(${supportTickets.tags} || array[${o.tag}]::text[]))`
            : fresh.tags,
          updatedAt: new Date(),
        })
        .where(eq(supportTickets.id, fresh.id));
      await tx
        .update(supportJobs)
        .set({ state: 'cancelled' })
        .where(and(eq(supportJobs.ticketId, fresh.id), eq(supportJobs.state, 'queued')));
      if (sendAck && ack)
        await this.postMessage(tx, fresh, {
          sender: 'system',
          body: ack.body,
          subject: ack.subject,
          templateKey: ack.templateKey,
          variant: ack.variant,
        });
      changed = true;
    });
    if (changed) {
      this.slog(ticket, 'handover', { reason });
      await this.audit.record({
        actorId: null,
        actorType: 'system',
        panel: ticket.panel,
        action: 'support.handover',
        targetType: 'support_ticket',
        targetId: ticket.ticketNo,
        metadata: { reason, rule: o.ruleId ?? null, intent: ticket.intentCode },
      });
    }
    return changed;
  }

  // ---- actions -------------------------------------------------------------------------------------------------

  private refFor(code: string, ticket: Ticket, s: SupportSnapshot): string {
    if (code === 'RESEND_VOUCHER' || code === 'REOPEN_REDEMPTION')
      return s.redemption?.redemption_ref ?? ticket.redemptionRef ?? '';
    if (code === 'CREDIT_POINTS' || code === 'SEND_FRESH_SURVEY_LINK')
      return s.survey?.survey_ref ?? ticket.surveyRef ?? '';
    if (code === 'CREDIT_BONUS') return `bonus:${ticket.intentCode ?? ''}`;
    return '';
  }

  private valueFor(rule: StoredRule, s: SupportSnapshot): number | null {
    if (!VALUE_ACTIONS.includes(rule.actionCode as SupportActionCode)) return null;
    const raw = rule.actionValue;
    let v = raw == null ? null : /^\d+$/.test(raw) ? Number(raw) : Number(get(s, raw));
    if (v == null || !Number.isFinite(v)) return null;
    // A survey credit is never more than what is still owed for that survey (its own value).
    if (rule.actionCode === 'CREDIT_POINTS' && s.survey) {
      const owed = (s.survey.points_expected ?? 0) - (s.survey.points_credited ?? 0);
      v = Math.min(v, owed);
    }
    return v > 0 ? Math.floor(v) : null;
  }

  /** Limits, money safety and idempotency (spec 12, 16.4). A retry with the same key never acts twice. */
  async runAction(
    ticket: Ticket,
    rule: StoredRule,
    s: SupportSnapshot,
  ): Promise<{ ok: boolean; value?: number | null; reason?: string }> {
    const code = rule.actionCode as SupportActionCode;
    const ref = this.refFor(code, ticket, s);
    const key = `${ticket.ticketNo}:${code}:${ref}`.slice(0, 200);
    const done = await this.db.query.supportActionsLog.findFirst({
      where: eq(supportActionsLog.idempotencyKey, key),
    });
    if (done?.response) return { ok: done.success, value: done.value, reason: 'already_ran' };
    const value = this.valueFor(rule, s);
    const refuse = async (why: string) => {
      await this.logAction(ticket, code, ref, key, value, { refused: why }, false, done?.id);
      return { ok: false, reason: why };
    };
    if (s.fraud_flag || s.account_status !== 'active') return refuse('account_not_eligible');
    if (VALUE_ACTIONS.includes(code) && value == null) return refuse('no_value');
    const limit = await this.limitFor(code, ticket.panel);
    if (!limit || !limit.active) return refuse('action_switched_off');
    const since = new Date(Date.now() - limit.windowHours * 3_600_000);
    const [{ n }] = (await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(supportActionsLog)
      .where(
        and(
          eq(supportActionsLog.panel, ticket.panel),
          eq(supportActionsLog.memberId, ticket.memberId),
          eq(supportActionsLog.actionCode, code),
          eq(supportActionsLog.success, true),
          gte(supportActionsLog.createdAt, since),
          ...(limit.per === 'ref' ? [eq(supportActionsLog.ref, ref)] : []),
        ),
      )) as [{ n: number }];
    if (n >= limit.maxCount) return refuse('limit_reached');
    if (value != null && limit.maxValue != null && value > limit.maxValue) return refuse('above_max_value');
    if (value != null && limit.dailyTotalValue != null) {
      const today = await this.creditedToday(ticket.panel, code);
      if (today + value > limit.dailyTotalValue) return refuse('daily_total_reached');
    }
    // Claim the key before calling the panel, so two workers can't both act.
    let claimId = done?.id;
    if (!claimId) {
      const [claimed] = await this.db
        .insert(supportActionsLog)
        .values({
          ticketId: ticket.id,
          dataMode: ticket.dataMode,
          panel: ticket.panel,
          memberId: ticket.memberId,
          actionCode: code,
          ref,
          value,
          idempotencyKey: key,
          request: {},
          success: false,
        })
        .onConflictDoNothing()
        .returning({ id: supportActionsLog.id });
      if (!claimed) return { ok: false, reason: 'in_progress' };
      claimId = claimed.id;
    }
    const request = {
      action_code: code,
      member_id: ticket.memberId,
      ref,
      value,
      reason: `Ticket ${ticket.ticketNo} rule ${rule.id}`,
      ticket_no: ticket.ticketNo,
      idempotency_key: key,
    };
    const response = await this.gateway.action(ticket.panel, request);
    await this.logAction(ticket, code, ref, key, value, response, response.ok, claimId, request);
    return { ok: response.ok, value, reason: response.ok ? undefined : 'panel_refused' };
  }

  private async logAction(
    ticket: Ticket,
    code: string,
    ref: string,
    key: string,
    value: number | null,
    response: unknown,
    success: boolean,
    existingId?: number,
    request: unknown = {},
  ) {
    if (existingId) {
      await this.db
        .update(supportActionsLog)
        .set({ response, success, request, value })
        .where(eq(supportActionsLog.id, existingId));
      return;
    }
    await this.db
      .insert(supportActionsLog)
      .values({
        ticketId: ticket.id,
        dataMode: ticket.dataMode,
        panel: ticket.panel,
        memberId: ticket.memberId,
        actionCode: code,
        ref,
        value,
        idempotencyKey: key,
        request,
        response,
        success,
      })
      .onConflictDoUpdate({ target: supportActionsLog.idempotencyKey, set: { response, success } });
  }

  async limitFor(code: string, panel: string) {
    const rows = await this.db
      .select()
      .from(supportActionLimits)
      .where(and(eq(supportActionLimits.actionCode, code), inArray(supportActionLimits.panel, [panel, ''])));
    return rows.find((r) => r.panel === panel) ?? rows.find((r) => r.panel === '') ?? null;
  }

  /** Points credited automatically today (IST day) for this panel and action. */
  async creditedToday(panel: string, code: string): Promise<number> {
    const [{ v }] = (await this.db
      .select({ v: sql<number>`coalesce(sum(${supportActionsLog.value}), 0)::int` })
      .from(supportActionsLog)
      .where(
        and(
          eq(supportActionsLog.panel, panel),
          eq(supportActionsLog.actionCode, code),
          eq(supportActionsLog.success, true),
          sql`${supportActionsLog.createdAt} >= (date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')`,
        ),
      )) as [{ v: number }];
    return v;
  }

  /** Renders an agent's ready-made reply or own text with the ticket's placeholders. */
  async renderAgentText(ticket: Ticket, body: string): Promise<string> {
    if (!/\{\{/.test(body)) return maskText(body);
    return maskText(
      renderText(
        body,
        await this.contextFor(ticket, (ticket.lastSnapshot as SupportSnapshot | null) ?? null),
      ),
    );
  }
}
