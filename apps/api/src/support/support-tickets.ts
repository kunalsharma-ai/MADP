import {
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import {
  MEMBER_STATUS_LABEL,
  OPEN_STATUSES,
  SOLVED_STATUSES,
  type IntakeTicketCreate,
  type SupportTicketStatus,
  unfilledMessage,
  unfilledPlaceholders,
} from '@madp/contracts';
import {
  supportAttachments,
  supportDeflections,
  supportDrafts,
  supportFaqArticles,
  supportFeedback,
  supportIdempotency,
  supportJobs,
  supportMessages,
  supportTickets,
} from '../db/schema.js';
import { FieldCrypto } from '../crypto/field-crypto.js';
import { ConnectorRegistry } from '../connectors/connector-registry.js';
import { AuditService } from '../audit/audit.service.js';
import { SurveyQuestions } from '../supply360/survey-questions.js';
import { SupportStore } from './support-store.js';
import { SupportEngine, type ClarifyOptions, type Ticket } from './support-engine.js';
import { maskEmail, maskText } from './engine/mask.js';
import { basicClean, levenshtein, normalise } from './engine/normalise.js';
import { ticketNumber } from './engine/hours.js';

/** Errors in the intake format of spec 16.3: `{ error, message, fields? }`. */
export class IntakeError extends HttpException {
  constructor(status: number, error: string, message: string, fields?: string[]) {
    super({ error, message, ...(fields ? { fields } : {}) }, status);
  }
}

const IMAGE_MAX = 2 * 1024 * 1024;
const MAGIC: Record<string, (b: Buffer) => boolean> = {
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/webp': (b) =>
    b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
};

/**
 * Tickets from the member's side (through the panel's signed calls) and the queue jobs that make the engine run.
 * Every member call checks that the member owns the ticket on that panel, and answers 404 otherwise.
 */
/** What the member reads when the team marks their ticket solved without writing a reply. */
const RESOLVED_TEXT =
  'Hi {{member_first_name}},\n\nWe have marked your ticket {{ticket_no}} as solved. If something is still not right, just reply to this e-mail or open the ticket again from the Help page, and we will pick it up.\n\n{{signature}}';

@Injectable()
export class SupportTickets {
  /** Called after a job is queued, so the worker in this process starts at once (set by the worker). */
  kick: () => void = () => undefined;

  constructor(
    private readonly store: SupportStore,
    private readonly engine: SupportEngine,
    private readonly crypto: FieldCrypto,
    private readonly registry: ConnectorRegistry,
    private readonly audit: AuditService,
    @Optional() private readonly questions?: SurveyQuestions,
  ) {}

  private get db() {
    return this.store.db;
  }

  async enqueue(ticketId: number, kind: 'process' | 'followup', dedupe: string, delaySeconds = 0) {
    await this.db
      .insert(supportJobs)
      .values({ kind, ticketId, dedupeKey: dedupe, runAt: new Date(Date.now() + delaySeconds * 1000) })
      .onConflictDoNothing();
    this.kick();
  }

  private validateImage(a: { name: string; type: string; data: string }) {
    const buf = Buffer.from(a.data, 'base64');
    if (!buf.length || buf.length > IMAGE_MAX)
      throw new IntakeError(422, 'VALIDATION', 'The screenshot must be an image of 2 MB or less', [
        'attachment',
      ]);
    if (!MAGIC[a.type]?.(buf))
      throw new IntakeError(422, 'VALIDATION', 'The screenshot must be a JPG, PNG or WebP image', [
        'attachment',
      ]);
    return buf;
  }

  private async saveAttachment(
    ticketId: number,
    a: { name: string; type: string; data: string } | null | undefined,
  ) {
    if (!a) return null;
    const buf = this.validateImage(a);
    const [row] = await this.db
      .insert(supportAttachments)
      .values({
        ticketId,
        name: a.name.replace(/[^\w.\- ]/g, '_').slice(0, 120),
        mime: a.type,
        size: buf.length,
        dataB64: buf.toString('base64'),
      })
      .returning({ id: supportAttachments.id });
    return row!.id;
  }

  async owned(panel: string, ticketNo: string, memberId: string): Promise<Ticket> {
    const t = await this.db.query.supportTickets.findFirst({
      where: and(
        eq(supportTickets.panel, panel),
        eq(supportTickets.ticketNo, ticketNo),
        eq(supportTickets.memberId, memberId),
      ),
    });
    if (!t) throw new IntakeError(404, 'NOT_FOUND', 'No such ticket');
    return t;
  }

  /** Idempotency-Key: a repeat of a create or action call returns the first answer (spec 16.3, 17.1). */
  async remembered(panel: string, key: string | undefined) {
    if (!key) return null;
    const row = await this.db.query.supportIdempotency.findFirst({
      where: and(eq(supportIdempotency.panel, panel), eq(supportIdempotency.key, key)),
    });
    return row?.response ?? null;
  }

  async remember(panel: string, key: string | undefined, response: unknown) {
    if (!key) return;
    await this.db.insert(supportIdempotency).values({ panel, key, response }).onConflictDoNothing();
  }

  // ---- create --------------------------------------------------------------------------------------------------

  async create(panel: string, b: IntakeTicketCreate, idempotencyKey: string | undefined) {
    const first = await this.remembered(panel, idempotencyKey);
    if (first) return first as { ticket_no: string; status: string };
    if (b.website)
      throw new IntakeError(422, 'VALIDATION', 'The form was not filled in by a person', ['website']);
    const cfg = await this.store.config();
    const [{ n }] = (await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(supportTickets)
      .where(
        and(
          eq(supportTickets.panel, panel),
          eq(supportTickets.memberId, b.member_id),
          gte(supportTickets.createdAt, new Date(Date.now() - 86_400_000)),
        ),
      )) as [{ n: number }];
    if (n >= cfg.ticketsPerMemberPerDay)
      throw new IntakeError(
        429,
        'RATE_LIMITED',
        `A member can raise ${cfg.ticketsPerMemberPerDay} tickets a day. Please reply on an open ticket instead.`,
      );
    if (b.attachment) this.validateImage(b.attachment);

    // Same member, same category, still open, from the last 24 hours: the message joins that ticket (spec 6.3).
    const open = await this.db.query.supportTickets.findFirst({
      where: and(
        eq(supportTickets.panel, panel),
        eq(supportTickets.memberId, b.member_id),
        eq(supportTickets.category, b.category),
        inArray(supportTickets.status, [...OPEN_STATUSES]),
        gte(supportTickets.createdAt, new Date(Date.now() - 86_400_000)),
      ),
      orderBy: desc(supportTickets.id),
    });
    if (open) {
      await this.memberMessage(
        panel,
        open.ticketNo,
        b.member_id,
        b.message?.trim() || this.summary(b),
        b.attachment ?? null,
      );
      const out = {
        ticket_no: open.ticketNo,
        status: MEMBER_STATUS_LABEL[open.status as SupportTicketStatus] ?? 'Sent',
        merged: true,
      };
      await this.remember(panel, idempotencyKey, out);
      return out;
    }

    const key = idempotencyKey ?? `auto-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const email = b.member_email.trim().toLowerCase();
    const dataMode = this.registry.get(panel).dataMode;
    const ticket = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(supportTickets)
        .values({
          ticketNo: `pending-${key}`.slice(0, 60),
          dataMode,
          panel,
          idempotencyKey: key,
          memberId: b.member_id,
          memberEmailEnc: this.crypto.encrypt(email)!,
          memberEmailMasked: maskEmail(email),
          memberFirstName: b.member_first_name?.trim() || null,
          language: b.language,
          category: b.category,
          subCategory: b.sub_category ?? null,
          surveyRef: b.survey_ref ?? null,
          redemptionRef: b.redemption_ref ?? null,
        })
        .onConflictDoNothing()
        .returning();
      if (!row) return null;
      const ticketNo = ticketNumber(panel, row.id);
      const [t] = await tx
        .update(supportTickets)
        .set({ ticketNo })
        .where(eq(supportTickets.id, row.id))
        .returning();
      return t!;
    });
    if (!ticket) {
      // Same idempotency key raced in: answer with the first ticket.
      const t = await this.db.query.supportTickets.findFirst({
        where: and(eq(supportTickets.panel, panel), eq(supportTickets.idempotencyKey, key)),
      });
      return { ticket_no: t!.ticketNo, status: 'Sent' };
    }
    const attachmentId = await this.saveAttachment(ticket.id, b.attachment);
    const [m] = await this.db
      .insert(supportMessages)
      .values({
        ticketId: ticket.id,
        sender: 'member',
        body: b.message?.trim() || this.summary(b),
        attachmentId,
      })
      .returning({ id: supportMessages.id });
    // A question about a Supply360 survey also goes to Supply360, for the client. Never holds up the ticket.
    await this.questions?.fromTicket(ticket.id).catch(() => null);
    await this.enqueue(ticket.id, 'process', `t-${ticket.id}-m-${m!.id}`, cfg.replyDelaySeconds);
    const out = { ticket_no: ticket.ticketNo, status: 'Sent' };
    await this.remember(panel, idempotencyKey, out);
    return out;
  }

  private summary(b: { category: string; sub_category?: string | null }) {
    return [b.category, b.sub_category].filter(Boolean).join(' › ');
  }

  // ---- member follow-up, feedback, clarify, reopen -------------------------------------------------------------

  async memberMessage(
    panel: string,
    ticketNo: string,
    memberId: string,
    text: string,
    attachment: { name: string; type: string; data: string } | null,
  ) {
    const t = await this.owned(panel, ticketNo, memberId);
    const cfg = await this.store.config();
    const solved = (SOLVED_STATUSES as string[]).includes(t.status);
    if (solved && (!t.resolvedAt || Date.now() - t.resolvedAt.getTime() > cfg.reopenDays * 86_400_000))
      throw new IntakeError(409, 'CLOSED', 'This ticket is closed. Please start a new ticket.');
    const attachmentId = await this.saveAttachment(t.id, attachment);
    const [m] = await this.db
      .insert(supportMessages)
      .values({ ticketId: t.id, sender: 'member', body: text, attachmentId })
      .returning({ id: supportMessages.id });
    await this.db
      .update(supportTickets)
      .set({ lastMemberAt: new Date(), updatedAt: new Date() })
      .where(eq(supportTickets.id, t.id));
    if (solved) {
      // A reply within 7 days reopens the ticket and counts against the auto-resolution rate (spec 6.10, 15.2).
      await this.db
        .update(supportTickets)
        .set({
          status: 'REOPENED',
          reopenedCount: t.reopenedCount + 1,
          resolvedAt: null,
          priority: t.reopenedCount >= 1 ? Math.min(t.priority, 2) : t.priority,
        })
        .where(eq(supportTickets.id, t.id));
      if (t.automationMode === 'AUTO') await this.engine.handOver({ ...t, status: 'REOPENED' }, 'REOPENED');
      else await this.restartSla(t);
    } else if (t.automationMode === 'HUMAN') {
      if (t.status === 'AGENT_REPLIED' || t.status === 'AWAITING_MEMBER')
        await this.db.update(supportTickets).set({ status: 'ESCALATED' }).where(eq(supportTickets.id, t.id));
    } else {
      // Still automatic: answered tickets take the follow-up path; a ticket waiting for the clarify choice runs again.
      const kind = t.intentCode && t.lastReplyAt ? 'followup' : 'process';
      await this.enqueue(t.id, kind, `t-${t.id}-m-${m!.id}`, cfg.replyDelaySeconds);
    }
    return { ok: true };
  }

  private async restartSla(t: Ticket) {
    const cfg = await this.store.config();
    await this.db
      .update(supportTickets)
      .set({ status: 'ESCALATED', slaDueAt: this.engine.slaDue(t, cfg), slaBreachedAt: null })
      .where(eq(supportTickets.id, t.id));
  }

  async feedback(panel: string, ticketNo: string, memberId: string, solved: boolean) {
    const t = await this.owned(panel, ticketNo, memberId);
    await this.db
      .insert(supportFeedback)
      .values({ ticketId: t.id, intentCode: t.intentCode, ruleId: t.matchedRuleId, solved });
    if ((SOLVED_STATUSES as string[]).includes(t.status)) return { ok: true };
    if (solved) {
      const lastAgent = await this.db.query.supportMessages.findFirst({
        where: and(eq(supportMessages.ticketId, t.id), eq(supportMessages.sender, 'agent')),
      });
      const byAgent = t.automationMode === 'HUMAN' || !!lastAgent;
      await this.db
        .update(supportTickets)
        .set({
          status: byAgent ? 'RESOLVED_AGENT' : 'RESOLVED_AUTO',
          resolvedBy: byAgent ? 'agent' : 'auto',
          resolvedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(supportTickets.id, t.id));
      await this.cancelJobs(t.id);
      return { ok: true };
    }
    const count = t.notSolvedCount + 1;
    await this.db
      .update(supportTickets)
      .set({ notSolvedCount: count, updatedAt: new Date() })
      .where(eq(supportTickets.id, t.id));
    const fresh = { ...t, notSolvedCount: count };
    if (t.automationMode === 'HUMAN') await this.restartSla(fresh);
    else if (count >= 2 || t.clarifyCount >= 1) await this.engine.handOver(fresh, 'NOT_SOLVED_TWICE');
    else {
      const bank = await this.store.bank(t.panel);
      await this.engine.sendClarify(
        fresh,
        bank.topIntents.filter((c) => c !== t.intentCode),
      );
    }
    return { ok: true };
  }

  async clarify(
    panel: string,
    ticketNo: string,
    memberId: string,
    code: string,
    about?: string,
    recent?: boolean,
  ) {
    const t = await this.owned(panel, ticketNo, memberId);
    if (t.automationMode !== 'AUTO' || (SOLVED_STATUSES as string[]).includes(t.status)) return { ok: true };
    if (code === 'OTHER') {
      if (!about) {
        await this.engine.sendFollowUpQuestions(t);
        return { ok: true };
      }
      await this.db
        .update(supportTickets)
        .set({
          tags: sql`array(select distinct unnest(${supportTickets.tags} || array[${`about:${about}`}, ${`recent:${recent ? 'yes' : 'no'}`}]::text[]))`,
        })
        .where(eq(supportTickets.id, t.id));
      await this.engine.handOver(t, 'NO_INTENT');
      return { ok: true };
    }
    const intents = await this.store.intentsFor(panel);
    if (!intents.some((i) => i.code === code))
      throw new IntakeError(422, 'VALIDATION', 'Not an option of this panel', ['intent_code']);
    await this.db
      .update(supportTickets)
      .set({ intentCode: code, matchedRuleId: null, updatedAt: new Date() })
      .where(eq(supportTickets.id, t.id));
    await this.enqueue(t.id, 'process', `t-${t.id}-clarify-${code}-${Date.now()}`);
    return { ok: true };
  }

  async cancelJobs(ticketId: number) {
    await this.db
      .update(supportJobs)
      .set({ state: 'cancelled' })
      .where(and(eq(supportJobs.ticketId, ticketId), eq(supportJobs.state, 'queued')));
  }

  // ---- member views --------------------------------------------------------------------------------------------

  async memberTickets(panel: string, memberId: string) {
    const rows = await this.db
      .select()
      .from(supportTickets)
      .where(and(eq(supportTickets.panel, panel), eq(supportTickets.memberId, memberId)))
      .orderBy(desc(supportTickets.updatedAt))
      .limit(100);
    const intents = await this.store.intentsFor(panel);
    const last = rows.length
      ? await this.db
          .select({ ticketId: supportMessages.ticketId, body: supportMessages.body, id: supportMessages.id })
          .from(supportMessages)
          .where(
            and(
              inArray(
                supportMessages.ticketId,
                rows.map((r) => r.id),
              ),
              sql`${supportMessages.sender} <> 'note'`,
            ),
          )
          .orderBy(desc(supportMessages.id))
      : [];
    return rows.map((t) => {
      const preview = last.find((m) => m.ticketId === t.id)?.body ?? '';
      const label = intents.find((i) => i.code === t.intentCode);
      return {
        ticket_no: t.ticketNo,
        subject: label
          ? t.language === 'hi' && label.memberLabelHi
            ? label.memberLabelHi
            : label.memberLabelEn
          : [t.category, t.subCategory].filter(Boolean).join(' › '),
        topic: t.category,
        status_label: MEMBER_STATUS_LABEL[t.status as SupportTicketStatus] ?? 'Sent',
        solved: (SOLVED_STATUSES as string[]).includes(t.status),
        preview: preview.replace(/\s+/g, ' ').slice(0, 140),
        updated_at: t.updatedAt.toISOString(),
        unread: t.memberUnread,
      };
    });
  }

  async unread(panel: string, memberId: string) {
    const [{ n }] = (await this.db
      .select({ n: sql<number>`coalesce(sum(${supportTickets.memberUnread}), 0)::int` })
      .from(supportTickets)
      .where(and(eq(supportTickets.panel, panel), eq(supportTickets.memberId, memberId)))) as [{ n: number }];
    return { unread: n };
  }

  async thread(panel: string, ticketNo: string, memberId: string) {
    const t = await this.owned(panel, ticketNo, memberId);
    const cfg = await this.store.config();
    const msgs = await this.db
      .select()
      .from(supportMessages)
      .where(and(eq(supportMessages.ticketId, t.id), sql`${supportMessages.sender} <> 'note'`))
      .orderBy(asc(supportMessages.id));
    if (t.memberUnread)
      await this.db.update(supportTickets).set({ memberUnread: 0 }).where(eq(supportTickets.id, t.id));
    const solved = (SOLVED_STATUSES as string[]).includes(t.status);
    const lastMsg = msgs[msgs.length - 1];
    const lastIsReply = !!lastMsg && lastMsg.sender !== 'member';
    const feedbackAfter = lastMsg
      ? await this.db.query.supportFeedback.findFirst({
          where: and(eq(supportFeedback.ticketId, t.id), gte(supportFeedback.createdAt, lastMsg.createdAt)),
        })
      : undefined;
    const clarify =
      lastIsReply && t.automationMode === 'AUTO' && !solved
        ? ((lastMsg!.clarifyOptions as ClarifyOptions | null) ?? null)
        : null;
    const name = this.store.panels.name(panel);
    return {
      ticket_no: t.ticketNo,
      status_label: MEMBER_STATUS_LABEL[t.status as SupportTicketStatus] ?? 'Sent',
      solved,
      can_reopen:
        solved && !!t.resolvedAt && Date.now() - t.resolvedAt.getTime() <= cfg.reopenDays * 86_400_000,
      messages: msgs.map((m) => ({
        id: String(m.id),
        from: m.sender === 'member' ? 'member' : 'support',
        author: m.sender === 'member' ? null : `Team ${name} Support`,
        body: m.body,
        attachment: m.attachmentId ? { id: m.attachmentId } : null,
        created_at: m.createdAt.toISOString(),
      })),
      show_feedback:
        lastIsReply &&
        !clarify &&
        !solved &&
        !feedbackAfter &&
        ['AUTO_REPLIED', 'AGENT_REPLIED', 'AWAITING_MEMBER'].includes(t.status),
      clarify_options: clarify,
    };
  }

  async attachment(ticketId: number, id: string) {
    const a = await this.db.query.supportAttachments.findFirst({
      where: and(eq(supportAttachments.id, id), eq(supportAttachments.ticketId, ticketId)),
    });
    if (!a) throw new NotFoundException();
    return a;
  }

  // ---- Help Centre ---------------------------------------------------------------------------------------------

  /** The ticket form's topics: the active intents of the panel by topic tile (spec 4.1, 18.1). */
  async topics(panel: string, language: string) {
    const intents = await this.store.intentsFor(panel);
    const byCat = new Map<string, { code: string; sub_category: string; label: string }[]>();
    for (const i of intents) {
      byCat.set(i.category, [
        ...(byCat.get(i.category) ?? []),
        {
          code: i.code,
          sub_category: i.subCategory,
          label: language === 'hi' && i.memberLabelHi ? i.memberLabelHi : i.memberLabelEn,
        },
      ]);
    }
    const order = ['Points', 'Rewards', 'Surveys', 'Profile', 'Account', 'Something else'];
    const cats = [...byCat.keys()].sort(
      (a, b) => ((order.indexOf(a) + 99) % 100) - ((order.indexOf(b) + 99) % 100) || a.localeCompare(b),
    );
    if (!cats.includes('Something else')) cats.push('Something else');
    return {
      topics: cats.map((c) => ({
        category: c,
        sub_categories: [
          ...(byCat.get(c) ?? []),
          ...(c === 'Something else'
            ? [{ code: null, sub_category: 'Other', label: language === 'hi' ? 'कुछ और' : 'Something else' }]
            : []),
        ],
      })),
      pickers: {
        survey: ['Points', 'Surveys'],
        redemption: ['Rewards'],
      },
      limits: {
        message_chars: 1000,
        image_bytes: IMAGE_MAX,
        image_types: ['image/jpeg', 'image/png', 'image/webp'],
      },
    };
  }

  /** Keyword search of the Help Centre, no AI (spec 4.1). */
  async faqSearch(panel: string, q: string, language: string, topic?: string) {
    const rows = await this.db
      .select()
      .from(supportFaqArticles)
      .where(
        and(
          eq(supportFaqArticles.panel, panel),
          eq(supportFaqArticles.active, true),
          inArray(supportFaqArticles.language, [language, 'en']),
        ),
      );
    const bank = await this.store.bank(panel);
    const words = normalise(q, bank.synonyms)
      .split(' ')
      .filter((w) => w.length > 2);
    const scored = rows
      .filter((r) => !topic || r.topic === topic)
      .map((r) => {
        const hay = basicClean(`${r.title} ${r.keywords.join(' ')}`).split(' ');
        const body = basicClean(r.body);
        let score = words.length ? 0 : 1;
        for (const w of words) {
          if (hay.some((h) => h === w || (w.length >= 5 && levenshtein(h, w, 2) <= 2))) score += 3;
          else if (body.includes(w)) score += 1;
        }
        return { r, score: score + (r.language === language ? 0.5 : 0) };
      })
      .filter((x) => x.score >= 1)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);
    return scored.map(({ r }) => ({ id: r.id, topic: r.topic, title: r.title, body: r.body }));
  }

  async faqView(panel: string, id: string) {
    await this.db
      .update(supportFaqArticles)
      .set({ views: sql`${supportFaqArticles.views} + 1` })
      .where(and(eq(supportFaqArticles.id, id), eq(supportFaqArticles.panel, panel)));
    return { ok: true };
  }

  /** "Did this answer your question?" A Yes counts as a deflected ticket (reported apart from the auto rate). */
  async faqFeedback(panel: string, id: string, helpful: boolean) {
    const [row] = await this.db
      .update(supportFaqArticles)
      .set(
        helpful
          ? { helpfulYes: sql`${supportFaqArticles.helpfulYes} + 1` }
          : { helpfulNo: sql`${supportFaqArticles.helpfulNo} + 1` },
      )
      .where(and(eq(supportFaqArticles.id, id), eq(supportFaqArticles.panel, panel)))
      .returning({ id: supportFaqArticles.id });
    if (!row) throw new IntakeError(404, 'NOT_FOUND', 'No such article');
    await this.db.insert(supportDeflections).values({ panel, articleId: id, helpful });
    return { ok: true };
  }

  // ---- agent side ----------------------------------------------------------------------------------------------

  async agentTicket(id: number): Promise<Ticket> {
    const t = await this.engine.ticket(id);
    if (!t) throw new NotFoundException('No such ticket');
    return t;
  }

  /** "Take over" (spec 15.3): human mode, assigned, every scheduled automatic step cancelled, internal note. */
  async takeOver(t: Ticket, agent: { id: string; email: string }, reason = 'TAKEN_OVER') {
    const cfg = await this.store.config();
    await this.db.transaction(async (tx) => {
      const [fresh] = await tx.select().from(supportTickets).where(eq(supportTickets.id, t.id)).for('update');
      await tx
        .update(supportTickets)
        .set({
          automationMode: 'HUMAN',
          assignedAgentId: agent.id,
          handoffReason: fresh!.automationMode === 'AUTO' ? reason : fresh!.handoffReason,
          status: (SOLVED_STATUSES as string[]).includes(fresh!.status)
            ? fresh!.status
            : fresh!.status === 'AGENT_REPLIED'
              ? 'AGENT_REPLIED'
              : 'ESCALATED',
          slaDueAt: fresh!.slaDueAt ?? this.engine.slaDue(fresh!, cfg),
          updatedAt: new Date(),
        })
        .where(eq(supportTickets.id, t.id));
      await tx
        .update(supportJobs)
        .set({ state: 'cancelled' })
        .where(and(eq(supportJobs.ticketId, t.id), eq(supportJobs.state, 'queued')));
      await tx
        .update(supportDrafts)
        .set({ state: 'discarded', decidedAt: new Date() })
        .where(and(eq(supportDrafts.ticketId, t.id), eq(supportDrafts.state, 'pending')));
      await tx.insert(supportMessages).values({
        ticketId: t.id,
        sender: 'note',
        agentId: agent.id,
        body: `Taken over by ${agent.email} at ${new Date().toISOString()}`,
      });
    });
  }

  async handBack(t: Ticket, agent: { id: string; email: string }, reason: string) {
    await this.db
      .update(supportTickets)
      .set({
        automationMode: 'AUTO',
        assignedAgentId: null,
        lockedUntil: null,
        lockedBy: null,
        slaDueAt: null,
        slaBreachedAt: null,
        clarifyCount: 0,
        notSolvedCount: 0,
        updatedAt: new Date(),
      })
      .where(eq(supportTickets.id, t.id));
    await this.db.insert(supportMessages).values({
      ticketId: t.id,
      sender: 'note',
      agentId: agent.id,
      body: `Handed back to automation by ${agent.email}: ${reason}`,
    });
  }

  async agentReply(t: Ticket, agent: { id: string; email: string }, body: string, resolve: boolean) {
    let text: string;
    try {
      text = await this.engine.renderAgentText(t, body);
    } catch (e) {
      throw new UnprocessableEntityException(`The reply can't be filled in: ${(e as Error).message}`);
    }
    const left = unfilledPlaceholders(text);
    if (left.length) throw new UnprocessableEntityException(unfilledMessage(left));
    if (t.automationMode === 'AUTO') await this.takeOver(t, agent);
    const subject = 'A reply from our team';
    await this.db.transaction(async (tx) => {
      const [fresh] = await tx.select().from(supportTickets).where(eq(supportTickets.id, t.id)).for('update');
      await this.engine.postMessage(tx, fresh!, { sender: 'agent', agentId: agent.id, body: text, subject });
      await tx
        .update(supportTickets)
        .set({
          status: resolve ? 'RESOLVED_AGENT' : 'AGENT_REPLIED',
          assignedAgentId: fresh!.assignedAgentId ?? agent.id,
          ...(resolve ? { resolvedAt: new Date(), resolvedBy: 'agent' } : {}),
          updatedAt: new Date(),
        })
        .where(eq(supportTickets.id, t.id));
    });
    return { ok: true };
  }

  async note(t: Ticket, agent: { id: string }, body: string) {
    await this.db.insert(supportMessages).values({ ticketId: t.id, sender: 'note', agentId: agent.id, body });
  }

  async sendDraft(draftId: string, agent: { id: string; email: string }, edited?: string) {
    const d = await this.db.query.supportDrafts.findFirst({
      where: and(eq(supportDrafts.id, draftId), eq(supportDrafts.state, 'pending')),
    });
    if (!d) throw new NotFoundException('No pending draft');
    const t = await this.agentTicket(d.ticketId);
    const body = edited ? await this.engine.renderAgentText(t, edited) : d.body;
    const left = unfilledPlaceholders(body);
    if (left.length) throw new UnprocessableEntityException(unfilledMessage(left));
    await this.db.transaction(async (tx) => {
      const [fresh] = await tx.select().from(supportTickets).where(eq(supportTickets.id, t.id)).for('update');
      // Sent as written by the engine (or edited by the agent): it stays an automatic reply unless edited.
      await this.engine.postMessage(tx, fresh!, {
        sender: edited ? 'agent' : 'system',
        agentId: agent.id,
        body,
        subject: d.subject,
        templateKey: d.templateKey,
        variant: d.templateVariant,
      });
      const resolved = d.nextStatus === 'RESOLVED_AUTO';
      await tx
        .update(supportTickets)
        .set({
          status: edited ? (resolved ? 'RESOLVED_AGENT' : 'AGENT_REPLIED') : d.nextStatus,
          ...(resolved ? { resolvedAt: new Date(), resolvedBy: edited ? 'agent' : 'auto' } : {}),
          updatedAt: new Date(),
        })
        .where(eq(supportTickets.id, t.id));
      await tx
        .update(supportDrafts)
        .set({ state: 'sent', decidedBy: agent.id, decidedAt: new Date(), body })
        .where(eq(supportDrafts.id, d.id));
    });
    return { ok: true, ticketId: t.id };
  }

  async discardDraft(draftId: string, agent: { id: string; email: string }) {
    const d = await this.db.query.supportDrafts.findFirst({
      where: and(eq(supportDrafts.id, draftId), eq(supportDrafts.state, 'pending')),
    });
    if (!d) throw new NotFoundException('No pending draft');
    await this.db
      .update(supportDrafts)
      .set({ state: 'discarded', decidedBy: agent.id, decidedAt: new Date() })
      .where(eq(supportDrafts.id, d.id));
    const t = await this.agentTicket(d.ticketId);
    // The draft was not good enough to send: a person answers instead.
    await this.engine.handOver(t, 'RULE_ESCALATE');
    return { ok: true, ticketId: t.id };
  }

  /**
   * Marks a ticket solved. The member gets a short "solved" message in their ticket box, and the panel's branded
   * e-mail with it (9 Dec 2026), through the panel's own mail server while its "Send e-mail to members" is on.
   */
  async resolve(t: Ticket, agent: { id: string }) {
    if ((SOLVED_STATUSES as string[]).includes(t.status)) return;
    const text = await this.engine.renderAgentText(t, RESOLVED_TEXT);
    await this.db.transaction(async (tx) => {
      const [fresh] = await tx.select().from(supportTickets).where(eq(supportTickets.id, t.id)).for('update');
      if (!fresh || (SOLVED_STATUSES as string[]).includes(fresh.status)) return;
      if (!unfilledPlaceholders(text).length)
        await this.engine.postMessage(tx, fresh, {
          sender: 'agent',
          agentId: agent.id,
          body: text,
          subject: 'Your ticket is solved',
        });
      await tx
        .update(supportTickets)
        .set({
          status: 'RESOLVED_AGENT',
          resolvedBy: 'agent',
          resolvedAt: new Date(),
          assignedAgentId: fresh.assignedAgentId ?? agent.id,
          updatedAt: new Date(),
        })
        .where(eq(supportTickets.id, t.id));
    });
    await this.cancelJobs(t.id);
  }

  async lock(t: Ticket, agentId: string) {
    const cfg = await this.store.config();
    await this.db
      .update(supportTickets)
      .set({ lockedUntil: new Date(Date.now() + cfg.lockMinutes * 60_000), lockedBy: agentId })
      .where(
        and(
          eq(supportTickets.id, t.id),
          sql`(${supportTickets.lockedUntil} is null or ${supportTickets.lockedUntil} < now() or ${supportTickets.lockedBy} = ${agentId})`,
        ),
      );
  }

  decryptEmail(t: Ticket) {
    return this.crypto.decrypt(t.memberEmailEnc);
  }

  maskedPreview(body: string) {
    return maskText(body).replace(/\s+/g, ' ').slice(0, 160);
  }

  async pendingDrafts(ticketIds: number[]) {
    if (!ticketIds.length) return new Set<number>();
    const rows = await this.db
      .select({ id: supportDrafts.ticketId })
      .from(supportDrafts)
      .where(and(inArray(supportDrafts.ticketId, ticketIds), eq(supportDrafts.state, 'pending')));
    return new Set(rows.map((r) => r.id));
  }

  async conflictIfClosed(t: Ticket) {
    if (t.anonymisedAt) throw new ConflictException('This ticket was anonymised after 24 months');
  }

  static isOpen(status: string) {
    return (OPEN_STATUSES as string[]).includes(status);
  }
}
