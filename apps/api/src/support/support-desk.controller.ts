import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Request, Response } from 'express';
import {
  OPEN_STATUSES,
  SOLVED_STATUSES,
  SupportAgentReply,
  SupportAssign,
  SupportDraftSend,
  SupportInboxQuery,
  SupportNote,
  SupportReason,
  SupportSuggestion,
  type BrandSelection,
} from '@madp/contracts';
import { BrandScoped, CurrentBrand, CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AuditService } from '../audit/audit.service.js';
import {
  adminUsers,
  supportActionsLog,
  supportAttachments,
  supportDrafts,
  supportFeedback,
  supportMessages,
  supportReadyReplies,
  supportSuggestions,
  supportTickets,
} from '../db/schema.js';
import { SupportStore } from './support-store.js';
import { SupportTickets } from './support-tickets.js';
import type { Ticket } from './support-engine.js';

const Id = z.coerce.number().int().positive();
const Uuid = z.string().uuid();
const PAGE = 50;
/** The open statuses as a SQL list (fixed values from the contract, never user input). */
const OPEN_LIST = sql.raw(`(${OPEN_STATUSES.map((x) => `'${x}'`).join(',')})`);

/**
 * The agent desk for automated tickets (spec 11, 15.3): the queue with its views, one ticket with the conversation,
 * the member's data and the rule trace, take over / hand back, replies, notes, drafts under approval mode and
 * "Turn into rule". Works in the brand picked in the switcher, or across all brands the admin may see.
 */
@Controller('support/desk')
@BrandScoped({ allowAll: true })
export class SupportDeskController {
  constructor(
    private readonly store: SupportStore,
    private readonly tickets: SupportTickets,
    private readonly audit: AuditService,
  ) {}


  /** With "all", the guard has already checked the permission on every brand. */
  private panelsFor(brand: BrandSelection, _p: Principal): string[] {
    return brand === 'all' ? this.store.panels.codes() : [brand];
  }

  private async ticketFor(id: number, brand: BrandSelection, p: Principal): Promise<Ticket> {
    const t = await this.tickets.agentTicket(id);
    if (!this.panelsFor(brand, p).includes(t.panel)) throw new NotFoundException('No such ticket');
    return t;
  }

  private log(
    req: Request,
    t: Ticket | null,
    action: string,
    extra: Partial<Parameters<AuditService['record']>[0]> = {},
  ) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action,
      panel: t?.panel ?? null,
      targetType: 'support_ticket',
      targetId: t?.ticketNo ?? undefined,
      ...extra,
    });
  }

  /** Counts for the tiles at the top of the inbox. */
  @RequirePermissions('support.read')
  @Get('summary')
  async summary(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal) {
    const panels = this.panelsFor(b, p);
    if (!panels.length)
      return { open: 0, needsHuman: 0, mine: 0, breached: 0, drafts: 0, autoToday: 0, newToday: 0 };
    const [row] = (
      await this.store.db.execute<Record<string, number>>(sql`
        select
          count(*) filter (where t.status in ${OPEN_LIST})::int open,
          count(*) filter (where t.automation_mode = 'HUMAN' and t.status in ${OPEN_LIST})::int "needsHuman",
          count(*) filter (where t.assigned_agent_id = ${p.id}::uuid and t.status in ${OPEN_LIST})::int mine,
          count(*) filter (where t.sla_breached_at is not null and t.status in ${OPEN_LIST})::int breached,
          count(*) filter (where exists (select 1 from support_draft d where d.ticket_id = t.id and d.state = 'pending'))::int drafts,
          count(*) filter (where t.resolved_by = 'auto' and t.resolved_at >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')::int "autoToday",
          count(*) filter (where t.created_at >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')::int "newToday"
        from support_ticket t where t.panel in (${sql.join(
          panels.map((x) => sql`${x}`),
          sql`, `,
        )}) and t.data_mode = 'live'`)
    ).rows;
    const [demo] = (
      await this.store.db.execute<{ n: number }>(
        sql`select count(*)::int n from support_ticket where panel in (${sql.join(
          panels.map((x) => sql`${x}`),
          sql`, `,
        )}) and data_mode = 'demo'`,
      )
    ).rows;
    return { ...row, demoTickets: demo?.n ?? 0 };
  }

  @RequirePermissions('support.read')
  @Get('tickets')
  async list(
    @Query(new ZodPipe(SupportInboxQuery)) q: SupportInboxQuery,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    const panels = this.panelsFor(b, p).filter((c) => !q.panel || c === q.panel);
    if (!panels.length) return { rows: [], total: 0, page: 1, pageSize: PAGE };
    const w: SQL[] = [inArray(supportTickets.panel, panels)];
    const open = inArray(supportTickets.status, [...OPEN_STATUSES]);
    switch (q.view) {
      case 'needs_human':
        w.push(eq(supportTickets.automationMode, 'HUMAN'), open);
        break;
      case 'mine':
        w.push(eq(supportTickets.assignedAgentId, p.id), open);
        break;
      case 'auto':
        w.push(eq(supportTickets.automationMode, 'AUTO'));
        break;
      case 'breach':
        w.push(isNotNull(supportTickets.slaBreachedAt), open);
        break;
      case 'drafts':
        w.push(
          sql`exists (select 1 from support_draft d where d.ticket_id = ${supportTickets.id} and d.state = 'pending')`,
        );
        break;
      case 'open':
        w.push(open);
        break;
      case 'solved':
        w.push(inArray(supportTickets.status, [...SOLVED_STATUSES]));
        break;
      default:
    }
    if (q.status) w.push(eq(supportTickets.status, q.status));
    if (q.intent) w.push(eq(supportTickets.intentCode, q.intent));
    if (q.priority) w.push(eq(supportTickets.priority, q.priority));
    if (q.from && /^\d{4}-\d{2}-\d{2}$/.test(q.from))
      w.push(gte(supportTickets.createdAt, new Date(`${q.from}T00:00:00+05:30`)));
    if (q.to && /^\d{4}-\d{2}-\d{2}$/.test(q.to))
      w.push(
        lt(supportTickets.createdAt, new Date(new Date(`${q.to}T00:00:00+05:30`).getTime() + 86_400_000)),
      );
    if (q.q) {
      const s = q.q.trim();
      w.push(
        or(ilike(supportTickets.ticketNo, `%${s.replace(/[%_]/g, '')}%`), eq(supportTickets.memberId, s))!,
      );
    }
    const where = and(...w);
    const page = q.page ?? 1;
    const by =
      q.sort &&
      {
        ticket: supportTickets.ticketNo,
        panel: supportTickets.panel,
        topic: supportTickets.intentCode,
        status: supportTickets.status,
        due: supportTickets.slaDueAt,
        updated: supportTickets.updatedAt,
      }[q.sort];
    const [rows, [{ n }]] = await Promise.all([
      this.store.db
        .select()
        .from(supportTickets)
        .where(where)
        .orderBy(
          ...(by ? [q.dir === 'asc' ? sql`${by} asc nulls last` : sql`${by} desc nulls last`] : []),
          // Tickets waiting for a person first, by priority and how soon the reply is due.
          sql`case when ${supportTickets.automationMode} = 'HUMAN' and ${supportTickets.status} in ${OPEN_LIST} then 0 else 1 end`,
          asc(supportTickets.priority),
          sql`${supportTickets.slaDueAt} asc nulls last`,
          desc(supportTickets.updatedAt),
        )
        .limit(PAGE)
        .offset((page - 1) * PAGE),
      this.store.db
        .select({ n: sql<number>`count(*)::int` })
        .from(supportTickets)
        .where(where) as unknown as Promise<[{ n: number }]>,
    ]);
    const drafts = await this.tickets.pendingDrafts(rows.map((r) => r.id));
    const agents = await this.agentNames(rows.map((r) => r.assignedAgentId).filter(Boolean) as string[]);
    return {
      rows: rows.map((t) => ({
        id: t.id,
        ticketNo: t.ticketNo,
        panel: t.panel,
        dataMode: t.dataMode,
        member: t.memberEmailMasked,
        memberId: t.memberId,
        category: t.category,
        subCategory: t.subCategory,
        intent: t.intentCode,
        status: t.status,
        mode: t.automationMode,
        handoffReason: t.handoffReason,
        priority: t.priority,
        assigned: t.assignedAgentId ? (agents.get(t.assignedAgentId) ?? 'Agent') : null,
        assignedToMe: t.assignedAgentId === p.id,
        lockedBy:
          t.lockedUntil && t.lockedUntil > new Date() && t.lockedBy
            ? (agents.get(t.lockedBy) ?? 'Agent')
            : null,
        slaDueAt: t.slaDueAt,
        slaBreached: !!t.slaBreachedAt,
        draft: drafts.has(t.id),
        tags: t.tags,
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
      })),
      total: n,
      page,
      pageSize: PAGE,
    };
  }

  private async agentNames(ids: string[]) {
    if (!ids.length) return new Map<string, string>();
    const rows = await this.store.db
      .select({ id: adminUsers.id, name: adminUsers.displayName })
      .from(adminUsers)
      .where(inArray(adminUsers.id, [...new Set(ids)]));
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  /** One ticket for the agent. Opening it takes the soft lock, so the engine waits while the agent reads (spec 15.3). */
  @RequirePermissions('support.read')
  @Get('tickets/:id')
  async get(
    @Param('id', new ZodPipe(Id)) id: number,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    let t = await this.ticketFor(id, b, p);
    if (
      p.permissions.includes('support.reply') ||
      (p.brandPermissions[t.panel] ?? []).includes('support.reply')
    ) {
      await this.tickets.lock(t, p.id);
      t = await this.tickets.agentTicket(id);
    }
    const [messages, drafts, actions, feedback, attachments, suggestions] = await Promise.all([
      this.store.db
        .select()
        .from(supportMessages)
        .where(eq(supportMessages.ticketId, t.id))
        .orderBy(asc(supportMessages.id)),
      this.store.db
        .select()
        .from(supportDrafts)
        .where(eq(supportDrafts.ticketId, t.id))
        .orderBy(desc(supportDrafts.createdAt)),
      this.store.db
        .select()
        .from(supportActionsLog)
        .where(eq(supportActionsLog.ticketId, t.id))
        .orderBy(asc(supportActionsLog.id)),
      this.store.db
        .select()
        .from(supportFeedback)
        .where(eq(supportFeedback.ticketId, t.id))
        .orderBy(asc(supportFeedback.id)),
      this.store.db
        .select({
          id: supportAttachments.id,
          name: supportAttachments.name,
          mime: supportAttachments.mime,
          size: supportAttachments.size,
        })
        .from(supportAttachments)
        .where(eq(supportAttachments.ticketId, t.id)),
      this.store.db.select().from(supportSuggestions).where(eq(supportSuggestions.ticketId, t.id)),
    ]);
    const agents = await this.agentNames(
      [t.assignedAgentId, t.lockedBy, ...messages.map((m) => m.agentId)].filter(Boolean) as string[],
    );
    const history = await this.store.db
      .select({
        ticketNo: supportTickets.ticketNo,
        id: supportTickets.id,
        intent: supportTickets.intentCode,
        status: supportTickets.status,
        createdAt: supportTickets.createdAt,
      })
      .from(supportTickets)
      .where(
        and(
          eq(supportTickets.panel, t.panel),
          eq(supportTickets.memberId, t.memberId),
          sql`${supportTickets.id} <> ${t.id}`,
        ),
      )
      .orderBy(desc(supportTickets.id))
      .limit(10);
    await this.log(req, t, 'support.ticket.view');
    const { memberEmailEnc: _e, ...safe } = t;
    return {
      ticket: {
        ...safe,
        assignedName: t.assignedAgentId ? (agents.get(t.assignedAgentId) ?? null) : null,
        lockedName:
          t.lockedBy && t.lockedUntil && t.lockedUntil > new Date() ? (agents.get(t.lockedBy) ?? null) : null,
        panelName: this.store.panels.name(t.panel),
        sensitivePanel: this.store.panels.sensitive(t.panel),
      },
      messages: messages.map((m) => ({
        ...m,
        agentName: m.agentId ? (agents.get(m.agentId) ?? null) : null,
      })),
      drafts,
      actions: actions.map((a) => ({
        id: a.id,
        action: a.actionCode,
        ref: a.ref,
        value: a.value,
        success: a.success,
        response: a.response,
        createdAt: a.createdAt,
      })),
      feedback,
      attachments,
      suggestions,
      history,
    };
  }

  /** The member's full e-mail address, for someone allowed to see contact details. Audited. */
  @RequirePermissions('support.reply', 'pii.view')
  @Get('tickets/:id/email')
  async email(
    @Param('id', new ZodPipe(Id)) id: number,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const t = await this.ticketFor(id, b, p);
    await this.tickets.conflictIfClosed(t);
    await this.log(req, t, 'support.ticket.email_reveal');
    return { email: this.tickets.decryptEmail(t) };
  }

  @RequirePermissions('support.read')
  @Get('tickets/:id/attachments/:aid')
  async attachment(
    @Param('id', new ZodPipe(Id)) id: number,
    @Param('aid', new ZodPipe(Uuid)) aid: string,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const t = await this.ticketFor(id, b, p);
    const a = await this.tickets.attachment(t.id, aid);
    await this.log(req, t, 'support.attachment.view', { metadata: { attachment: aid } });
    res.setHeader('content-type', a.mime);
    res.setHeader('content-disposition', `inline; filename="${a.name.replace(/"/g, '')}"`);
    res.setHeader('x-content-type-options', 'nosniff');
    res.send(Buffer.from(a.dataB64, 'base64'));
  }

  @RequirePermissions('support.reply')
  @Post('tickets/:id/take-over')
  @HttpCode(200)
  async takeOver(
    @Param('id', new ZodPipe(Id)) id: number,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const t = await this.ticketFor(id, b, p);
    await this.tickets.conflictIfClosed(t);
    await this.tickets.takeOver(t, p);
    await this.log(req, t, 'support.ticket.take_over', {
      before: { mode: t.automationMode },
      after: { mode: 'HUMAN', agent: p.id },
    });
    return { ok: true };
  }

  @RequirePermissions('support.reply')
  @Post('tickets/:id/hand-back')
  @HttpCode(200)
  async handBack(
    @Param('id', new ZodPipe(Id)) id: number,
    @Body(new ZodPipe(SupportReason)) body: SupportReason,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const t = await this.ticketFor(id, b, p);
    await this.tickets.conflictIfClosed(t);
    await this.tickets.handBack(t, p, body.reason);
    await this.log(req, t, 'support.ticket.hand_back', {
      before: { mode: t.automationMode },
      after: { mode: 'AUTO' },
      reason: body.reason,
    });
    return { ok: true };
  }

  @RequirePermissions('support.reply')
  @Post('tickets/:id/reply')
  @HttpCode(200)
  async reply(
    @Param('id', new ZodPipe(Id)) id: number,
    @Body(new ZodPipe(SupportAgentReply)) body: SupportAgentReply,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const t = await this.ticketFor(id, b, p);
    await this.tickets.conflictIfClosed(t);
    await this.tickets.agentReply(t, p, body.body, !!body.resolve);
    if (body.readyReplyId)
      await this.store.db
        .update(supportReadyReplies)
        .set({ uses: sql`${supportReadyReplies.uses} + 1` })
        .where(eq(supportReadyReplies.id, body.readyReplyId));
    await this.log(req, t, 'support.ticket.reply', {
      metadata: { resolve: !!body.resolve, readyReply: body.readyReplyId ?? null, chars: body.body.length },
    });
    return { ok: true };
  }

  @RequirePermissions('support.reply')
  @Post('tickets/:id/note')
  @HttpCode(200)
  async note(
    @Param('id', new ZodPipe(Id)) id: number,
    @Body(new ZodPipe(SupportNote)) body: SupportNote,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const t = await this.ticketFor(id, b, p);
    await this.tickets.note(t, p, body.body);
    await this.log(req, t, 'support.ticket.note');
    return { ok: true };
  }

  @RequirePermissions('support.reply')
  @Post('tickets/:id/resolve')
  @HttpCode(200)
  async resolve(
    @Param('id', new ZodPipe(Id)) id: number,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const t = await this.ticketFor(id, b, p);
    await this.tickets.resolve(t, p);
    await this.log(req, t, 'support.ticket.resolve', {
      before: { status: t.status },
      after: { status: 'RESOLVED_AGENT' },
    });
    return { ok: true };
  }

  @RequirePermissions('support.manage')
  @Post('tickets/:id/assign')
  @HttpCode(200)
  async assign(
    @Param('id', new ZodPipe(Id)) id: number,
    @Body(new ZodPipe(SupportAssign)) body: SupportAssign,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const t = await this.ticketFor(id, b, p);
    if (body.agentId) {
      const a = await this.store.db.query.adminUsers.findFirst({
        where: and(eq(adminUsers.id, body.agentId), eq(adminUsers.isActive, true)),
      });
      if (!a) throw new NotFoundException('No such active admin');
    }
    await this.store.db
      .update(supportTickets)
      .set({ assignedAgentId: body.agentId, updatedAt: new Date() })
      .where(eq(supportTickets.id, t.id));
    await this.log(req, t, 'support.ticket.assign', {
      before: { agent: t.assignedAgentId },
      after: { agent: body.agentId },
    });
    return { ok: true };
  }

  /** Approval mode: send the engine's draft as it is, or edited (then it counts as an agent reply). */
  @RequirePermissions('support.reply')
  @Post('drafts/:id/send')
  @HttpCode(200)
  async sendDraft(
    @Param('id', new ZodPipe(Uuid)) id: string,
    @Body(new ZodPipe(SupportDraftSend)) body: SupportDraftSend,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const d = await this.store.db.query.supportDrafts.findFirst({ where: eq(supportDrafts.id, id) });
    if (!d) throw new NotFoundException('No pending draft');
    const t = await this.ticketFor(d.ticketId, b, p);
    await this.tickets.sendDraft(id, p, body.body);
    await this.log(req, t, 'support.draft.send', { metadata: { draft: id, edited: !!body.body } });
    return { ok: true };
  }

  @RequirePermissions('support.reply')
  @Post('drafts/:id/discard')
  @HttpCode(200)
  async discardDraft(
    @Param('id', new ZodPipe(Uuid)) id: string,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const d = await this.store.db.query.supportDrafts.findFirst({ where: eq(supportDrafts.id, id) });
    if (!d) throw new NotFoundException('No pending draft');
    const t = await this.ticketFor(d.ticketId, b, p);
    await this.tickets.discardDraft(id, p);
    await this.log(req, t, 'support.draft.discard', { metadata: { draft: id } });
    return { ok: true };
  }

  /** Ready-made replies an agent can insert (spec 11). */
  @RequirePermissions('support.read')
  @Get('ready-replies')
  async readyReplies(@Query('panel') panel?: string) {
    const rows = await this.store.db
      .select()
      .from(supportReadyReplies)
      .where(eq(supportReadyReplies.active, true))
      .orderBy(desc(supportReadyReplies.uses), asc(supportReadyReplies.title));
    return rows.filter((r) => !panel || !r.panel || r.panel === panel);
  }

  /** "Turn into rule": the agent suggests keywords and a reply; a lead approves it in Suggestions. */
  @RequirePermissions('support.reply')
  @Post('tickets/:id/suggest')
  @HttpCode(201)
  async suggest(
    @Param('id', new ZodPipe(Id)) id: number,
    @Body(new ZodPipe(SupportSuggestion)) body: SupportSuggestion,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const t = await this.ticketFor(id, b, p);
    if (!(await this.store.intents()).some((i) => i.code === body.intentCode))
      throw new NotFoundException('No such intent');
    if (!body.keywords.length && !body.body)
      throw new ForbiddenException('Add at least one keyword or a reply');
    const [row] = await this.store.db
      .insert(supportSuggestions)
      .values({
        ticketId: t.id,
        panel: t.panel,
        intentCode: body.intentCode,
        keywords: body.keywords,
        subject: body.subject,
        body: body.body,
        note: body.note,
        suggestedBy: p.id,
      })
      .returning();
    await this.log(req, t, 'support.suggestion.create', {
      after: { intent: body.intentCode, keywords: body.keywords },
    });
    return row;
  }

  /** Admins who can be assigned tickets. */
  @RequirePermissions('support.read')
  @Get('agents')
  async agents() {
    const rows = await this.store.db.execute<{ id: string; name: string }>(sql`
      select distinct a.id, a.display_name as name from admin_user a
      join admin_role_grant g on g.admin_id = a.id
      join admin_role r on r.key = g.role_key
      where a.is_active and 'support.reply' = any(r.permissions) order by 2`);
    return rows.rows;
  }
}
