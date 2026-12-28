import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { PrivacyQuery, PrivacyRequestCreate, PrivacyStep } from '@madp/contracts';
import type { Request } from 'express';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AudienceService } from '../audience/audience.service.js';
import { DownloadApprovals, downloadReason } from '../exports/download-approvals.js';
import { PrivacyService } from './privacy.service.js';

const actor = (p: Principal, req: Request) => ({ id: p.id, ip: req.ip ?? null });

@Controller('privacy')
export class PrivacyController {
  constructor(
    private readonly privacy: PrivacyService,
    private readonly audience: AudienceService,
    private readonly downloads: DownloadApprovals,
  ) {}

  @RequirePermissions('privacy.read')
  @Get('requests')
  list(@Query(new ZodPipe(PrivacyQuery)) q: PrivacyQuery) {
    return this.privacy.list(this.audience.defaultMode(), q);
  }

  @RequirePermissions('privacy.request')
  @Post('requests')
  create(@Body(new ZodPipe(PrivacyRequestCreate)) b: PrivacyRequestCreate, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.privacy.create(this.audience.defaultMode(), b, actor(p, req));
  }

  @RequirePermissions('privacy.read')
  @Get('requests/:id')
  get(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.privacy.get(id);
  }

  @RequirePermissions('privacy.execute')
  @Post('requests/:id/verify')
  @HttpCode(200)
  verify(@Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(PrivacyStep)) b: PrivacyStep, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.privacy.verify(id, b.note, actor(p, req));
  }

  @RequirePermissions('privacy.execute')
  @Post('requests/:id/execute')
  @HttpCode(200)
  execute(@Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(PrivacyStep)) b: PrivacyStep, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.privacy.execute(id, b.note, actor(p, req));
  }

  @RequirePermissions('privacy.execute')
  @Post('requests/:id/reject')
  @HttpCode(200)
  reject(@Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(PrivacyStep)) b: PrivacyStep, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.privacy.reject(id, b.note, actor(p, req));
  }

  @RequirePermissions('privacy.execute')
  @Post('requests/:id/complete')
  @HttpCode(200)
  complete(@Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(PrivacyStep)) b: PrivacyStep, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.privacy.complete(id, b.note, actor(p, req));
  }

  /**
   * The member's own data, decrypted, for a verified access request. Needs PII and health permissions too, and a second
   * admin's approval before the file can be downloaded.
   */
  @RequirePermissions('privacy.execute', 'panellists.pii.read', 'health.sensitive.read')
  @Get('requests/:id/export')
  @HttpCode(202)
  async export(@Param('id', new ParseUUIDPipe()) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    const reason = downloadReason(req);
    const data = await this.privacy.exportFor(id, actor(p, req));
    return this.downloads.submit(p, req, reason, {
      brand: 'all',
      dataMode: data.dataMode,
      title: `Access request ${id.slice(0, 8)}: one member's own data`,
      name: `madp-access-${id}.json`,
      contentType: 'application/json; charset=utf-8',
      format: 'json',
      body: JSON.stringify(data, null, 2),
      columns: Object.keys(data),
      pii: true,
      needs: ['privacy.execute', 'panellists.pii.read', 'health.sensitive.read'],
      audit: { action: 'privacy.exported', targetType: 'privacy_request', targetId: id, metadata: {} },
    });
  }

  @RequirePermissions('privacy.read')
  @Get('retention')
  retention() {
    return this.privacy.retention(this.audience.defaultMode());
  }

  @RequirePermissions('privacy.execute')
  @Post('retention/:key/purge')
  @HttpCode(200)
  purge(@Param('key') key: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.privacy.purge(this.audience.defaultMode(), key, actor(p, req));
  }
}
