import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Req } from '@nestjs/common';
import { ClDraftSave, ClPublish, ClVersionNo } from '@madp/contracts';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service.js';
import type { Principal } from '../auth/auth.types.js';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { ConnectLegal } from './connect-legal.service.js';

/** SampConnect's terms, Network offers, privacy policy and consent words: a draft first, then published as a version. */
@Controller('connect/legal')
export class ConnectLegalController {
  constructor(
    private readonly legal: ConnectLegal,
    private readonly audit: AuditService,
  ) {}

  /** What changed is in the versions SampConnect keeps, so the log needs no copy of the texts. */
  private log(req: Request, action: string, targetId: string, after?: object) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action: `connect.legal.${action}`,
      targetType: 'connect_legal_text',
      targetId,
      after,
    });
  }

  @RequirePermissions('connect.read')
  @Get()
  view(@CurrentPrincipal() p: Principal) {
    return this.legal.view(p.id);
  }
  @RequirePermissions('connect.read')
  @Get('versions/:no')
  version(@Param('no', new ZodPipe(ClVersionNo)) no: number, @CurrentPrincipal() p: Principal) {
    return this.legal.version(p.id, no);
  }
  @RequirePermissions('connect.manage')
  @Put('draft')
  async save(
    @Body(new ZodPipe(ClDraftSave)) b: ClDraftSave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.legal.save(p.id, b);
    await this.log(req, 'draft_saved', 'draft', { rev: r.draft?.rev });
    return r;
  }
  @RequirePermissions('connect.manage')
  @Delete('draft')
  async drop(@CurrentPrincipal() p: Principal, @Req() req: Request) {
    const r = await this.legal.drop(p.id);
    await this.log(req, 'draft_discarded', 'draft');
    return r;
  }
  @RequirePermissions('connect.manage')
  @Post('publish')
  @HttpCode(200)
  async publish(
    @Body(new ZodPipe(ClPublish)) b: ClPublish,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.legal.publish(p.id, b);
    await this.log(req, 'published', `v${r.live.version}`, { version: r.live.version, note: b.note });
    return r;
  }
}
