import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UnprocessableEntityException,
} from '@nestjs/common';
import { z } from 'zod';
import {
  ConnectSupportId,
  ConnectSupportList,
  ConnectSupportReply,
  ConnectSupportState,
  unfilledMessage,
  unfilledPlaceholders,
  type BrandSelection,
  type PanelCode,
} from '@madp/contracts';
import type { Request, Response } from 'express';
import { AuditService } from '../audit/audit.service.js';
import type { Principal } from '../auth/auth.types.js';
import { BrandScoped, CurrentBrand, CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { Connect } from './connect.service.js';

const ChatId = new ZodPipe(ConnectSupportId);
const ThreadQuery = z.object({
  before: z
    .string()
    .regex(/^[A-Za-z0-9-]{8,64}$/)
    .optional(),
});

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
    const r = await this.connect.supportList(p.id, b, q);
    await this.log(req, 'list', b === 'all' ? undefined : b, undefined, {
      metadata: { state: q.state, search: Boolean(q.q), page: q.page },
    });
    return r;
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
    const r = await this.connect.supportThread(p.id, id, q.before);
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
    const left = unfilledPlaceholders(body.text);
    if (left.length) throw new UnprocessableEntityException(unfilledMessage(left));
    const panel = this.panelOf(id, b);
    await this.connect.supportReply(p.id, id, body);
    await this.log(req, 'reply', panel, id, { metadata: { length: body.text.length, closed: body.close } });
    return { ok: true };
  }

  @RequirePermissions('support.reply')
  @Patch(':id')
  async state(
    @Param('id', ChatId) id: string,
    @Body(new ZodPipe(ConnectSupportState)) body: z.infer<typeof ConnectSupportState>,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const panel = this.panelOf(id, b);
    await this.connect.supportState(p.id, id, body.state);
    await this.log(req, 'state', panel, id, { after: { state: body.state } });
    return body;
  }

  @RequirePermissions('support.read')
  @Get(':id/files/:file')
  async file(
    @Param('id', ChatId) id: string,
    @Param('file', new ZodPipe(z.string().regex(/^[A-Za-z0-9-]{8,64}$/))) file: string,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const panel = this.panelOf(id, b);
    const f = await this.connect.supportFile(p.id, id, file);
    await this.log(req, 'file', panel, id, { metadata: { fileId: file } });
    res
      .set('content-type', f.type)
      .set(
        'content-disposition',
        `${f.type.startsWith('image/') ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      )
      .set('x-content-type-options', 'nosniff')
      .set('cache-control', 'private, no-store')
      .end(f.bytes);
  }
}
