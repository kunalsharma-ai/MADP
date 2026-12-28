import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  NotImplementedException,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  UnprocessableEntityException,
  HttpCode,
} from '@nestjs/common';
import { z } from 'zod';
import { eq, sql } from 'drizzle-orm';
import {
  HelpCreate,
  HelpStatus,
  HelpUpdate,
  MessageCreate,
  MessagePreview,
  MessageSend,
  MessageUpdate,
  MessageWithdraw,
  TicketList,
  TicketReply,
  TicketStatusChange,
  TicketUpdate,
  type BrandSelection,
  type PanelCode,
  unfilledMessage,
  unfilledPlaceholders,
  ContactReveal,
  type RevealedValue,
} from '@madp/contracts';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import type { Request } from 'express';
import { BrandScoped, CurrentBrand, CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { hasOn } from '../auth/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AuditService } from '../audit/audit.service.js';
import { Database } from '../db/database.js';
import { adminUsers } from '../db/schema.js';
import { PanelAdminService } from './panel-admin.service.js';
import { MailSender } from '../engagement/mail-sender.js';
import { ConnectorRegistry } from '../connectors/connector-registry.js';
import { SupportMailer } from '../support/support-mailer.js';

const Id = z.string().regex(/^[a-f0-9]{24}$/i, 'an id');
type Change = { before: Record<string, unknown> | null; after: Record<string, unknown> };
type Extra = Partial<Parameters<AuditService['record']>[0]>;
type Ticket = { id: string; no: string; member: { id: string; segment: string } | null };
type FullTicket = Ticket & { from?: { name?: string | null; email?: string | null } | null };
const SOLVED = ['resolved', 'closed'];

/**
 * Ticket desk, portal messages and help centre (super admin spec, step 3b) for the brand picked in the switcher.
 * Replies and messages show in the member's portal. A reply to the member, and a ticket marked solved, also queue the
 * panel's branded support e-mail (9 Dec 2026) in Sending control's outbox: it leaves only while the master and brand
 * switches are on, through the brand's own mail server, and never to a teen or a DEMO member.
 */
@Controller('panel')
@BrandScoped()
export class SupportAdminController {
  constructor(
    private readonly panel: PanelAdminService,
    private readonly database: Database,
    private readonly audit: AuditService,
    private readonly sender: MailSender,
    private readonly registry: ConnectorRegistry,
    private readonly mailer: SupportMailer,
  ) {}

  /**
   * Queues the branded support e-mail for a panel ticket. Skipped (and said so in the answer) when the panel already
   * e-mailed the member, for a teen, or when the ticket has no address. Never throws: the portal reply already went.
   */
  private async supportMail(
    p: Principal,
    brand: PanelCode,
    id: string,
    kind: 'reply' | 'resolved',
    message: string | null,
  ): Promise<'queued' | 'teen' | 'no_address' | 'error'> {
    try {
      // The member's address, read only to e-mail them; it is not shown or returned.
      const t = await this.panel.call<FullTicket>(brand, p.id, 'GET', R.ticket(id), { full: 1 });
      if (t.member?.segment === 'teen') return 'teen';
      const to = t.from?.email?.trim().toLowerCase();
      if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || to.includes('*')) return 'no_address';
      await this.sender.enqueueSupport({
        dataMode: this.registry.get(brand).dataMode,
        panel: brand,
        to,
        kind,
        ticketNo: t.no,
        firstName: t.from?.name ?? null,
        message,
        actor: { id: p.id, ip: null },
      });
      return 'queued';
    } catch {
      return 'error';
    }
  }

  private log(
    req: Request,
    brand: PanelCode,
    action: string,
    targetType: string,
    targetId?: string,
    extra: Extra = {},
  ) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action,
      panel: brand,
      targetType,
      targetId,
      ...extra,
    });
  }

  /** A ticket from a teen needs teen.read, like the teen's member page. */
  private async ticket(p: Principal, brand: PanelCode, id: string, req: Request, full = false) {
    const t = await this.panel.call<Ticket & Record<string, unknown>>(
      brand,
      p.id,
      'GET',
      R.ticket(id),
      full ? { full: 1 } : undefined,
    );
    if (t.member?.segment === 'teen' && !hasOn(p, brand, ['teen.read'])) {
      await this.log(req, brand, 'authz.denied', 'ticket', id, {
        outcome: 'denied',
        metadata: { missing: ['teen.read'] },
      });
      throw new ForbiddenException('Tickets from teens need the teen.read permission');
    }
    return t;
  }

  // ---- tickets ---------------------------------------------------------------------------------------------------
  @RequirePermissions('support.read')
  @Get('tickets')
  async tickets(
    @Query(new ZodPipe(TicketList)) q: TicketList,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const teens = hasOn(p, brand, ['teen.read']);
    // E-mail and phone stay masked for everyone until opened with a reason (Kunal, 28 Dec 2026).
    const r = await this.panel.call<{ total: number; page: number }>(brand, p.id, 'GET', R.tickets, {
      ...q,
      ...(teens ? {} : { noTeens: 1 }),
    });
    await this.log(req, brand, 'support.tickets.search', 'ticket', undefined, {
      metadata: {
        status: q.status ?? null,
        tag: q.tag ?? null,
        total: r.total,
        page: r.page,
      },
    });
    // the panels keep assignees in lower case, so "me" must be too or "Take" never turns into "you"
    return {
      ...r,
      teensHidden: !teens,
      me: p.email.toLowerCase(),
      canReply: hasOn(p, brand, ['support.reply']),
      canUnmask: hasOn(p, brand, ['pii.view']),
    };
  }

  /**
   * Who a ticket of this brand can be assigned to: active admins whose role lets them reply to tickets on this brand
   * (a grant for every brand, or one that names it). Panels keep the assignee as an e-mail address.
   */
  private async assignees(brand: PanelCode) {
    const rows = await this.database.db.execute<{ email: string; name: string }>(sql`
      select lower(a.email) as email, min(a.display_name) as name from admin_user a
      join admin_role_grant g on g.admin_id = a.id
      join admin_role r on r.key = g.role_key
      where a.is_active and 'support.reply' = any(r.permissions) and (g.brands is null or ${brand} = any(g.brands))
      group by lower(a.email) order by 2, 1`);
    return rows.rows;
  }

  /** The assign picker on the Ticket desk and the ticket page. Must stay above tickets/:id. */
  @RequirePermissions('support.read')
  @Get('tickets/assignees')
  async ticketAssignees(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal) {
    const items = await this.assignees(b as PanelCode);
    return { items, me: p.email.toLowerCase() };
  }

  @RequirePermissions('support.read')
  @Get('tickets/:id')
  async getTicket(
    @Param('id', new ZodPipe(Id)) id: string,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const t = await this.ticket(p, brand, id, req);
    await this.log(req, brand, 'support.ticket.view', 'ticket', id, { metadata: { no: t.no } });
    return { ...t, canUnmask: hasOn(p, brand, ['pii.view']) };
  }

  /** The full e-mail or phone of a ticket's sender: pii.view and a reason, audited without the value. */
  @RequirePermissions('support.read', 'pii.view')
  @Post('tickets/:id/reveal')
  @HttpCode(200)
  async revealTicket(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(ContactReveal)) body: ContactReveal,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ): Promise<RevealedValue> {
    const brand = b as PanelCode;
    const t = (await this.ticket(p, brand, id, req, true)) as { no?: string; from?: Record<string, unknown> };
    await this.log(req, brand, 'support.ticket.unmask', 'ticket', id, {
      reason: body.reason,
      metadata: { no: t.no, fields: [body.field], via: body.via },
    });
    const v = body.field === 'dob' ? null : t.from?.[body.field];
    return { value: v ? String(v) : null };
  }

  @RequirePermissions('support.reply')
  @Post('tickets/:id/reply')
  async reply(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(TicketReply)) body: TicketReply,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    // a member-facing reply must not go out half-filled ("Hi {oswald},"); internal notes may say anything
    const left = body.internal ? [] : unfilledPlaceholders(body.message);
    if (left.length) throw new UnprocessableEntityException(unfilledMessage(left));
    const t = await this.ticket(p, brand, id, req);
    // Members see the panel's support team (its signature, e.g. "Team Turn2Opinion Support"), never the admin's own
    // name (Kunal, 17 Dec 2026). An internal note, which only the team sees, keeps the admin's first name. Who
    // answered is always in the audit log below (actor).
    const me = body.internal
      ? await this.database.db.query.adminUsers.findFirst({ where: eq(adminUsers.id, p.id) })
      : null;
    const agentName = body.internal
      ? (me?.displayName ?? 'Support').split(' ')[0]
      : await this.mailer.teamName(brand);
    const r = await this.panel.call<{ id: string; internal: boolean; status: string; emailSent: boolean }>(
      brand,
      p.id,
      'POST',
      R.ticketReply(id),
      undefined,
      { ...body, agentName },
    );
    const memberMail =
      body.internal || r.emailSent
        ? null
        : await this.supportMail(
            p,
            brand,
            id,
            SOLVED.includes(r.status) ? 'resolved' : 'reply',
            body.message,
          );
    await this.log(req, brand, body.internal ? 'support.ticket.note' : 'support.ticket.reply', 'ticket', id, {
      metadata: {
        no: t.no,
        comment: r.id,
        status: r.status,
        length: body.message.length,
        emailSent: r.emailSent,
        ...(memberMail ? { memberMail } : {}),
      },
    });
    return { ...r, ...(memberMail ? { memberMail } : {}) };
  }

  @RequirePermissions('support.reply')
  @Post('tickets/:id/status')
  async ticketStatus(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(TicketStatusChange)) body: TicketStatusChange,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    await this.ticket(p, brand, id, req);
    const r = await this.panel.call<Change>(brand, p.id, 'POST', R.ticketStatus(id), undefined, {
      status: body.status,
    });
    const was = String(r.before?.status ?? '');
    const memberMail =
      SOLVED.includes(body.status) && !SOLVED.includes(was)
        ? await this.supportMail(p, brand, id, 'resolved', null)
        : null;
    await this.log(req, brand, 'support.ticket.status', 'ticket', id, {
      before: r.before,
      after: r.after,
      reason: body.reason ?? null,
      ...(memberMail ? { metadata: { memberMail } } : {}),
    });
    return { ...r, ...(memberMail ? { memberMail } : {}) };
  }

  @RequirePermissions('support.reply')
  @Put('tickets/:id')
  async updateTicket(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(TicketUpdate)) body: TicketUpdate,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const patch = { ...body };
    if (patch.assignedTo !== undefined) {
      patch.assignedTo = patch.assignedTo.toLowerCase();
      // only an admin who can work tickets on this brand; '' takes the assignment off
      if (patch.assignedTo && !(await this.assignees(brand)).some((a) => a.email === patch.assignedTo))
        throw new BadRequestException({
          code: 'not_an_agent',
          message: `${patch.assignedTo} is not an active MADP admin who can reply to tickets on this brand`,
        });
    }
    const t = await this.ticket(p, brand, id, req);
    const r = await this.panel.call<Change>(brand, p.id, 'PUT', R.ticket(id), undefined, patch);
    const assigning = patch.assignedTo !== undefined;
    await this.log(req, brand, assigning ? 'support.ticket.assign' : 'support.ticket.update', 'ticket', id, {
      before: r.before,
      after: r.after,
      metadata: { no: t.no, ...(assigning ? { assignedTo: patch.assignedTo || null } : {}) },
    });
    return r;
  }

  // ---- portal messages ------------------------------------------------------------------------------------------
  @RequirePermissions('support.read')
  @Get('messages')
  messages(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal) {
    return this.panel.call(b as PanelCode, p.id, 'GET', R.messages);
  }

  /** What the New message form may offer on this panel. */
  @RequirePermissions('support.read')
  @Get('messages/options')
  messageOptions(@CurrentBrand() b: BrandSelection) {
    return { styles: this.panel.offers(b as PanelCode, 'admin.messages.styles') };
  }

  /** A panel without the celebration looks would show the message plain without telling anyone, so MADP refuses it. */
  private styleOffered(brand: PanelCode, style: string | undefined) {
    if (!style || style === 'normal' || this.panel.offers(brand, 'admin.messages.styles')) return;
    throw new NotImplementedException({
      code: 'capability_not_supported',
      capability: 'admin.messages.styles',
      message: `${brand.toUpperCase()} can't show celebration messages yet. Its panel needs an update first; nothing was saved. Choose the Normal style, or press Check contract on Panel connections once the panel is updated.`,
    });
  }

  @RequirePermissions('support.read')
  @Get('messages/:id')
  message(
    @Param('id', new ZodPipe(Id)) id: string,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.panel.call(b as PanelCode, p.id, 'GET', R.message(id));
  }

  @RequirePermissions('messages.send')
  @Post('messages')
  async createMessage(
    @Body(new ZodPipe(MessageCreate)) body: MessageCreate,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    this.styleOffered(brand, body.style);
    const r = await this.panel.call<Change & { id: string }>(
      brand,
      p.id,
      'POST',
      R.messages,
      undefined,
      body,
    );
    await this.log(req, brand, 'messages.create', 'portal_message', r.id, {
      after: { title: body.title, style: body.style ?? 'normal' },
    });
    return r;
  }

  @RequirePermissions('messages.send')
  @Put('messages/:id')
  async updateMessage(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(MessageUpdate)) body: MessageUpdate,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    this.styleOffered(brand, body.style);
    const r = await this.panel.call<Change>(brand, p.id, 'PUT', R.message(id), undefined, body);
    await this.log(req, brand, 'messages.update', 'portal_message', id, { before: r.before, after: r.after });
    return r;
  }

  @RequirePermissions('messages.send')
  @Post('messages/:id/preview')
  preview(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(MessagePreview)) body: MessagePreview,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.panel.call(b as PanelCode, p.id, 'POST', R.messagePreview(id), undefined, body);
  }

  /** A message to teens also needs teen.read on the brand. */
  @RequirePermissions('messages.send')
  @Post('messages/:id/send')
  async send(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(MessageSend)) body: MessageSend,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const pv = await this.panel.call<{ recipients: number; teens: number }>(
      brand,
      p.id,
      'POST',
      R.messagePreview(id),
      undefined,
      body.audienceId ? { audienceId: body.audienceId } : {},
    );
    if (pv.teens > 0 && !hasOn(p, brand, ['teen.read'])) {
      await this.log(req, brand, 'authz.denied', 'portal_message', id, {
        outcome: 'denied',
        metadata: { missing: ['teen.read'], teens: pv.teens },
      });
      throw new ForbiddenException('This message reaches teens, which needs the teen.read permission');
    }
    const r = await this.panel.call<Change & { recipients: number; emailSent: boolean }>(
      brand,
      p.id,
      'POST',
      R.messageSend(id),
      undefined,
      body.audienceId ? { audienceId: body.audienceId } : {},
    );
    await this.log(req, brand, 'messages.send', 'portal_message', id, {
      before: r.before,
      after: r.after,
      reason: body.reason,
      metadata: {
        recipients: r.recipients,
        teens: pv.teens,
        audienceId: body.audienceId ?? null,
        emailSent: r.emailSent,
      },
    });
    return r;
  }

  @RequirePermissions('messages.send')
  @Post('messages/:id/withdraw')
  async withdraw(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(MessageWithdraw)) body: MessageWithdraw,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<Change>(brand, p.id, 'POST', R.messageWithdraw(id));
    await this.log(req, brand, 'messages.withdraw', 'portal_message', id, {
      before: r.before,
      after: r.after,
      reason: body.reason,
    });
    return r;
  }

  // ---- help centre ----------------------------------------------------------------------------------------------
  @RequirePermissions('content.manage')
  @Get('help')
  help(
    @Query(new ZodPipe(z.object({ status: z.enum(['draft', 'published', 'archived']).optional() })))
    q: { status?: string },
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.panel.call(b as PanelCode, p.id, 'GET', R.help, q);
  }

  @RequirePermissions('content.manage')
  @Post('help')
  async createHelp(
    @Body(new ZodPipe(HelpCreate)) body: HelpCreate,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<Change & { id: string }>(brand, p.id, 'POST', R.help, undefined, body);
    await this.log(req, brand, 'content.help.create', 'help_entry', r.id, {
      after: { slug: body.slug, title: body.title },
    });
    return r;
  }

  @RequirePermissions('content.manage')
  @Put('help/:id')
  async updateHelp(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(HelpUpdate)) body: HelpUpdate,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<Change>(brand, p.id, 'PUT', R.helpEntry(id), undefined, body);
    await this.log(req, brand, 'content.help.update', 'help_entry', id, { before: r.before, after: r.after });
    return r;
  }

  @RequirePermissions('content.manage')
  @Post('help/:id/status')
  async helpStatus(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(HelpStatus)) body: HelpStatus,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<Change>(brand, p.id, 'POST', R.helpStatus(id), undefined, body);
    await this.log(req, brand, `content.help.${body.status}`, 'help_entry', id, {
      before: r.before,
      after: r.after,
    });
    return r;
  }
}
