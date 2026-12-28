import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, Res } from '@nestjs/common';
import { DownloadDecision } from '@madp/contracts';
import type { Request, Response } from 'express';
import type { Principal } from '../auth/auth.types.js';
import { CurrentPrincipal } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DownloadApprovals } from './download-approvals.js';

/**
 * Download requests. No @RequirePermissions: every admin sees and downloads only their own; deciding one checks
 * export.approve on the request's brand in the service.
 */
@Controller('downloads')
export class DownloadsController {
  constructor(private readonly downloads: DownloadApprovals) {}

  @Get()
  list(@CurrentPrincipal() p: Principal) {
    return this.downloads.list(p);
  }

  @Get('alerts')
  alerts(@CurrentPrincipal() p: Principal) {
    return this.downloads.alerts(p);
  }

  @Post(':id/decision')
  @HttpCode(200)
  decide(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(DownloadDecision)) body: DownloadDecision,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.downloads.decide(p, req, id, body);
  }

  /** POST, not GET: it uses up the one download, so a link preview or prefetch can't. */
  @Post(':id/file')
  @HttpCode(200)
  async file(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const f = await this.downloads.take(p, req, id);
    res.setHeader('content-type', f.contentType);
    res.setHeader('content-disposition', `attachment; filename="${f.name.replace(/["\r\n]/g, '')}"`);
    res.setHeader('cache-control', 'no-store');
    res.setHeader('x-content-type-options', 'nosniff');
    res.send(f.body);
  }
}
