import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UnprocessableEntityException,
} from '@nestjs/common';
import { z } from 'zod';
import {
  CONNECT_SUPPORT_FILE_BYTES,
  ConnectBroadcastAudience,
  ConnectBroadcastId,
  ConnectBroadcastList,
  ConnectBroadcastSend,
  ConnectFileName,
  ConnectSupportFileId,
  ConnectSupportId,
  ConnectSupportList,
  ConnectSupportReaction,
  ConnectSupportReply,
  ConnectSupportState,
  ConnectSupportVote,
  unfilledMessage,
  unfilledPlaceholders,
  type BrandSelection,
  type PanelCode,
} from '@madp/contracts';
import type { Request, Response } from 'express';
import { AuditService } from '../audit/audit.service.js';
import type { Principal } from '../auth/auth.types.js';
import { BrandScoped, CurrentBrand, CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import { rawBody } from '../common/raw-body.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { Connect } from './connect.service.js';
import { ConnectSupport } from './connect-support.service.js';

const ChatId = new ZodPipe(ConnectSupportId);
/** Ids of messages and files. */
const PartId = new ZodPipe(ConnectSupportFileId);
const ThreadQuery = z.object({ before: ConnectSupportFileId.optional() });
const FileQuery = new ZodPipe(z.object({ name: ConnectFileName }));

const filled = (text: string) => {
  const left = unfilledPlaceholders(text);
  if (left.length) throw new UnprocessableEntityException(unfilledMessage(left));
};
const give = (res: Response, f: { type: string; name: string; bytes: Buffer }) =>
  res
    .set('content-type', f.type)
    .set(
      'content-disposition',
      `${f.type.startsWith('image/') ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    )
    .set('x-content-type-options', 'nosniff')
    .set('cache-control', 'private, no-store')
    .end(f.bytes);

/**
 * The support chat of SampConnect ("T2O Support Team", asked for by Kunal on 29 Dec 2026): members ask there, the team
 * answers here, for one panel or all of them together. It uses the roles of the other support screens, on the panels an
 * admin has. MADP keeps no copy of the words, and the audit log says who looked and answered, never what was written.
 */
@Controller('connect/support')
@BrandScoped({ allowAll: true })
export class ConnectSupportController {
  constructor(
    private readonly connect: Connect,
    private readonly chats: ConnectSupport,
    private readonly audit: AuditService,
  ) {}

  private log(req: Request, action: string, panel?: PanelCode, targetId?: string, extra: object = {}) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action: `connect.support.${action}`,
      targetType: 'connect_support_chat',
      panel,
      targetId,
      ...extra,
    });
  }

  /** The chat's panel, when it is the one the admin works in. */
  private panelOf(id: string, brand: BrandSelection): PanelCode {
    const panel = this.connect.supportPanels(brand).get(id.slice(0, id.indexOf(':')));
    if (!panel) throw new ForbiddenException('This chat belongs to another panel');
    return panel;
  }

  @RequirePermissions('support.read')
  @Get()
  async list(
    @Query(new ZodPipe(ConnectSupportList)) q: ConnectSupportList,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.chats.list(p.id, b, q);
    await this.log(req, 'list', b === 'all' ? undefined : b, undefined, {
      metadata: { state: q.state, who: q.who, search: Boolean(q.q), page: q.page },
    });
    return r;
  }

  /** For the number in the menu, which asks again and again: no names, nothing to audit. */
  @RequirePermissions('support.read')
  @Get('count')
  async count(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal) {
    const { counts } = await this.chats.list(p.id, b, { state: 'waiting', who: 'all', page: 1 });
    return { waiting: counts.waiting, late: counts.late };
  }

  @RequirePermissions('support.read')
  @Get(':id')
  async open(
    @Param('id', ChatId) id: string,
    @Query(new ZodPipe(ThreadQuery)) q: z.infer<typeof ThreadQuery>,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const panel = this.panelOf(id, b);
    const r = await this.chats.thread(p.id, panel, id, q.before);
    await this.log(req, 'view', panel, id);
    return r;
  }

  @RequirePermissions('support.reply')
  @Post(':id/reply')
  @HttpCode(200)
  async reply(
    @Param('id', ChatId) id: string,
    @Body(new ZodPipe(ConnectSupportReply)) body: ConnectSupportReply,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    filled(body.text);
    const panel = this.panelOf(id, b);
    await this.chats.reply(p.id, id, body);
    await this.log(req, 'reply', panel, id, {
      metadata: { length: body.text.length, file: Boolean(body.fileId), closed: body.close },
    });
    return { ok: true };
  }

  @RequirePermissions('support.reply')
  @Patch(':id')
  async state(
    @Param('id', ChatId) id: string,
    @Body(new ZodPipe(ConnectSupportState)) body: ConnectSupportState,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const panel = this.panelOf(id, b);
    await this.chats.change(p.id, panel, id, body);
    await this.log(req, body.state ? 'state' : 'assign', panel, id, { after: body });
    return body;
  }

  @RequirePermissions('support.read')
  @Get(':id/files/:file')
  async file(
    @Param('id', ChatId) id: string,
    @Param('file', PartId) file: string,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const panel = this.panelOf(id, b);
    const f = await this.chats.file(p.id, id, file);
    await this.log(req, 'file', panel, id, { metadata: { fileId: file } });
    give(res, f);
  }

  /** A file for the next answer in this chat. */
  @RequirePermissions('support.reply')
  @Post(':id/files')
  @HttpCode(200)
  async addFile(
    @Param('id', ChatId) id: string,
    @Query(FileQuery) q: { name: string },
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const panel = this.panelOf(id, b);
    const f = await this.chats.addFile(p.id, id, q.name, await rawBody(req, CONNECT_SUPPORT_FILE_BYTES));
    await this.log(req, 'file_add', panel, id, { metadata: { fileId: f.fileId, size: f.size } });
    return f;
  }

  @RequirePermissions('support.reply')
  @Put(':id/messages/:message/reaction')
  async react(
    @Param('id', ChatId) id: string,
    @Param('message', PartId) message: string,
    @Body(new ZodPipe(ConnectSupportReaction)) body: z.infer<typeof ConnectSupportReaction>,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const panel = this.panelOf(id, b);
    await this.chats.mark(p.id, id, message, 'reaction', body);
    await this.log(req, 'react', panel, id);
    return { ok: true };
  }

  @RequirePermissions('support.reply')
  @Put(':id/messages/:message/vote')
  async vote(
    @Param('id', ChatId) id: string,
    @Param('message', PartId) message: string,
    @Body(new ZodPipe(ConnectSupportVote)) body: z.infer<typeof ConnectSupportVote>,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const panel = this.panelOf(id, b);
    await this.chats.mark(p.id, id, message, 'vote', body);
    await this.log(req, 'vote', panel, id);
    return { ok: true };
  }
}

/**
 * One message to all members of a panel, in the chat each of them has with the support team (Kunal, 30 Dec 2026). A
 * right of its own: Super Admins, and whoever they give it to. The audit log says who sent what to which panels, never
 * the words; SampConnect keeps those.
 */
@Controller('connect/broadcasts')
@BrandScoped({ allowAll: true })
export class ConnectBroadcastController {
  constructor(
    private readonly chats: ConnectSupport,
    private readonly audit: AuditService,
  ) {}

  private log(req: Request, action: string, b: BrandSelection, targetId?: string, metadata: object = {}) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action: `connect.broadcast.${action}`,
      targetType: 'connect_broadcast',
      panel: b === 'all' ? undefined : b,
      targetId,
      metadata: { ...metadata },
    });
  }

  @RequirePermissions('connect.manage')
  @Get()
  list(
    @Query(new ZodPipe(ConnectBroadcastList)) q: z.infer<typeof ConnectBroadcastList>,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.chats.broadcastList(p.id, b, q.page);
  }

  /** How many members it would reach; nothing is sent. */
  @RequirePermissions('connect.manage')
  @Post('audience')
  @HttpCode(200)
  audience(
    @Body(new ZodPipe(ConnectBroadcastAudience)) body: z.infer<typeof ConnectBroadcastAudience>,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.chats.audience(p.id, b, body.panels);
  }

  @RequirePermissions('connect.manage')
  @Post('files')
  @HttpCode(200)
  async addFile(
    @Query(FileQuery) q: { name: string },
    @CurrentPrincipal() p: Principal,
    @CurrentBrand() b: BrandSelection,
    @Req() req: Request,
  ) {
    const f = await this.chats.addBroadcastFile(p.id, q.name, await rawBody(req, CONNECT_SUPPORT_FILE_BYTES));
    await this.log(req, 'file_add', b, undefined, { fileId: f.fileId, size: f.size });
    return f;
  }

  @RequirePermissions('connect.manage')
  @Post()
  @HttpCode(200)
  async send(
    @Body(new ZodPipe(ConnectBroadcastSend)) body: ConnectBroadcastSend,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    filled(body.text);
    const r = await this.chats.broadcast(p.id, b, body);
    await this.log(req, 'send', b, r.broadcastId, {
      panels: r.panels,
      members: r.total,
      length: body.text.length,
      file: Boolean(body.fileId),
      link: Boolean(body.link),
    });
    return r;
  }

  @RequirePermissions('connect.manage')
  @Get(':id')
  one(
    @Param('id', new ZodPipe(ConnectBroadcastId)) id: string,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.chats.broadcastOne(p.id, b, id);
  }

  @RequirePermissions('connect.manage')
  @Get(':id/file')
  async file(
    @Param('id', new ZodPipe(ConnectBroadcastId)) id: string,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Res() res: Response,
  ) {
    give(res, await this.chats.broadcastFile(p.id, b, id));
  }

  /** Takes it out of every chat again. */
  @RequirePermissions('connect.manage')
  @Post(':id/take-back')
  @HttpCode(200)
  async takeBack(
    @Param('id', new ZodPipe(ConnectBroadcastId)) id: string,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.chats.takeBack(p.id, b, id);
    await this.log(req, 'take_back', b, id, { panels: r.panels, reached: r.reached });
    return r;
  }
}
