import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  UnprocessableEntityException,
} from '@nestjs/common';
import { z } from 'zod';
import {
  ChatAssign,
  ChatList,
  ChatReply,
  ChatStatusChange,
  ChatThreadQuery,
  unfilledMessage,
  unfilledPlaceholders,
  type BrandSelection,
  type ChatPage,
  type ChatReplyResult,
  type ChatSummary,
  type ChatThreadDetail,
  type PanelCode,
} from '@madp/contracts';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import type { Request } from 'express';
import { BrandScoped, CurrentBrand, CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AuditService } from '../audit/audit.service.js';
import { PanelAdminService } from './panel-admin.service.js';
import { SupportMailer } from '../support/support-mailer.js';

const Id = z.string().regex(/^[a-f0-9]{24}$/i, 'a conversation id');

/**
 * Team chat (Panel API Contract 1.13.0, admin.chat), 2026-12-09. Members write to the team from the Messages page of
 * the member area (MFR today; T2O and MHO have no member chat and answer 501). This lists each brand's conversations,
 * opens one, answers it, marks it read, assigns it and closes or reopens it.
 *
 * Nothing is kept in MADP's database: the panel is the record. E-mails stay masked. Every look and every change is
 * audited, without the message text (it can hold personal details). A reply e-mails the member only when the panel's
 * own email_chat_reply switch is on; MADP shows what the panel says it sent. A panel without 1.13.0 answers 501 before
 * anything is sent.
 */
@Controller('panel/chat')
@BrandScoped()
export class ChatController {
  constructor(
    private readonly panel: PanelAdminService,
    private readonly audit: AuditService,
    private readonly mailer: SupportMailer,
  ) {}

  private log(req: Request, brand: PanelCode, action: string, targetId?: string, extra: object = {}) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action,
      panel: brand,
      targetType: 'chat_thread',
      targetId,
      ...extra,
    });
  }

  /** Counts for the menu badge and the top of the screen. No personal data. */
  @RequirePermissions('support.read')
  @Get('summary')
  async summary(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal): Promise<ChatSummary> {
    const r = await this.panel.call<Partial<ChatSummary>>(b as PanelCode, p.id, 'GET', R.chatSummary);
    return {
      unread: Number(r.unread) || 0,
      open: Number(r.open) || 0,
      late: Number(r.late) || 0,
      lateHours: Number(r.lateHours) || 24,
    };
  }

  /** The brand's conversations, newest activity first. Audited (names and masked e-mails). */
  @RequirePermissions('support.read')
  @Get('threads')
  async list(
    @Query(new ZodPipe(ChatList)) q: ChatList,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ): Promise<ChatPage> {
    const brand = b as PanelCode;
    const query: Record<string, string | number> = { page: q.page };
    if (q.status !== 'active') query.status = q.status;
    if (q.unread) query.unread = 1;
    if (q.late) query.late = 1;
    if (q.q) query.q = q.q;
    const r = await this.panel.call<Partial<ChatPage>>(brand, p.id, 'GET', R.chatThreads, query);
    const items = Array.isArray(r.items) ? r.items : [];
    await this.log(req, brand, 'chat.queue.view', undefined, {
      metadata: {
        status: q.status,
        unread: Boolean(q.unread),
        late: Boolean(q.late),
        search: Boolean(q.q),
        page: q.page,
      },
    });
    const s = (r.summary ?? {}) as Partial<ChatPage['summary']>;
    return {
      total: Number(r.total) || 0,
      page: Number(r.page) || q.page,
      pageSize: Number(r.pageSize) || 30,
      summary: {
        open: Number(s.open) || 0,
        waiting: Number(s.waiting) || 0,
        closed: Number(s.closed) || 0,
        unread: Number(s.unread) || 0,
        late: Number(s.late) || 0,
        lateHours: Number(s.lateHours) || 24,
      },
      items,
    };
  }

  /** One conversation with its latest messages. Reading does not mark it read. Audited. */
  @RequirePermissions('support.read')
  @Get('threads/:id')
  async get(
    @Param('id', new ZodPipe(Id)) id: string,
    @Query(new ZodPipe(ChatThreadQuery)) q: ChatThreadQuery,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ): Promise<ChatThreadDetail> {
    const brand = b as PanelCode;
    const r = await this.panel.call<ChatThreadDetail>(
      brand,
      p.id,
      'GET',
      R.chatThread(id),
      q.before ? { before: q.before } : undefined,
    );
    await this.log(req, brand, 'chat.view', id, { metadata: { member: r.member?.id ?? null } });
    return { ...r, conversation: Array.isArray(r.conversation) ? r.conversation : [], more: Boolean(r.more) };
  }

  /**
   * Answer the member. Refused with 422 while the text still holds a {placeholder}. The conversation becomes waiting
   * (or closed with close). Audited without the text.
   */
  @RequirePermissions('support.reply')
  @Post('threads/:id/reply')
  async reply(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(ChatReply)) body: ChatReply,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ): Promise<ChatReplyResult> {
    const left = unfilledPlaceholders(body.message);
    if (left.length) throw new UnprocessableEntityException(unfilledMessage(left));
    const brand = b as PanelCode;
    const r = await this.panel.call<ChatReplyResult>(brand, p.id, 'POST', R.chatThreadReply(id), undefined, {
      message: body.message,
      // the member sees the panel's support team, never the admin's own name
      agentName: await this.mailer.teamName(brand),
      close: body.close,
      ...(body.clientId ? { clientId: body.clientId } : {}),
    });
    await this.log(req, brand, 'chat.reply', id, {
      after: { status: r.status },
      metadata: {
        length: body.message.length,
        closed: body.close,
        duplicate: Boolean(r.duplicate),
        emailSent: Boolean(r.emailSent),
        emailReason: r.emailReason ?? '',
      },
    });
    return r;
  }

  /** Mark the member's messages read by the team. */
  @RequirePermissions('support.reply')
  @Post('threads/:id/read')
  async read(
    @Param('id', new ZodPipe(Id)) id: string,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<{ id: string; unread: number }>(
      brand,
      p.id,
      'POST',
      R.chatThreadRead(id),
    );
    await this.log(req, brand, 'chat.read', id);
    return r;
  }

  /** Close, reopen or mark waiting. */
  @RequirePermissions('support.reply')
  @Post('threads/:id/status')
  async status(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(ChatStatusChange)) body: ChatStatusChange,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<{ before: { status: string }; after: { status: string } }>(
      brand,
      p.id,
      'POST',
      R.chatThreadStatus(id),
      undefined,
      { status: body.status },
    );
    await this.log(req, brand, 'chat.status', id, { before: r.before, after: r.after });
    return r;
  }

  /** Assign the conversation to a teammate (their e-mail or name), or clear it with an empty value. */
  @RequirePermissions('support.reply')
  @Put('threads/:id')
  async assign(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(ChatAssign)) body: ChatAssign,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<{ id: string; assignedTo: string; topic: string }>(
      brand,
      p.id,
      'PUT',
      R.chatThread(id),
      undefined,
      { assignedTo: body.assignedTo },
    );
    await this.log(req, brand, 'chat.assign', id, { after: { assignedTo: r.assignedTo } });
    return r;
  }
}
