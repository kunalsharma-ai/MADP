import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import {
  ConnectJobAct,
  ConnectJobId,
  ConnectJobSettingsSave,
  ConnectJobsQuery,
  type ConnectJobSettings,
} from '@madp/contracts';
import type { Request } from 'express';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { Principal } from '../auth/auth.types.js';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { Connect } from './connect.service.js';

const Id = new ZodPipe(ConnectJobId);
const Act = new ZodPipe(ConnectJobAct);

/**
 * Jobs in SampConnect, for its app and all panels alike: the switches and limits, and taking a job down. Who applied
 * and their CVs belong to the person who posted the job; MADP never gets them.
 */
@Controller('connect/jobs')
export class ConnectJobsController {
  constructor(
    private readonly connect: Connect,
    private readonly audit: AuditService,
  ) {}

  private log(req: Request, action: string, extra: Partial<Parameters<AuditService['record']>[0]>) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action: `connect.jobs.${action}`,
      targetType: 'connect_jobs',
      ...extra,
    });
  }

  @RequirePermissions('connect.manage')
  @Get()
  async list(
    @Query(new ZodPipe(ConnectJobsQuery)) q: ConnectJobsQuery,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.connect.jobs(p.id, q);
    await this.log(req, 'read', { metadata: { status: q.status, page: q.page, shown: r.items.length } });
    return r;
  }

  @RequirePermissions('connect.read')
  @Get('settings')
  settings(@CurrentPrincipal() p: Principal) {
    return this.connect.jobSettings(p.id);
  }

  @RequirePermissions('connect.manage')
  @Patch('settings')
  async save(
    @Body(new ZodPipe(ConnectJobSettingsSave)) b: z.output<typeof ConnectJobSettingsSave>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { reason, ...patch } = b;
    const was = await this.connect.jobSettings(p.id);
    await this.connect.saveJobSettings(p.id, patch);
    await this.log(req, 'settings', {
      before: Object.fromEntries(Object.keys(patch).map((k) => [k, was[k as keyof ConnectJobSettings]])),
      after: patch,
      reason,
    });
    return {};
  }

  @RequirePermissions('connect.manage')
  @Post(':id/remove')
  @HttpCode(200)
  async remove(
    @Param('id', Id) id: string,
    @Body(Act) b: z.output<typeof ConnectJobAct>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    await this.connect.removeJob(p.id, id, b.reason);
    await this.log(req, 'removed', { targetId: id, reason: b.reason });
    return {};
  }

  @RequirePermissions('connect.manage')
  @Post(':id/restore')
  @HttpCode(200)
  async restore(
    @Param('id', Id) id: string,
    @Body(Act) b: z.output<typeof ConnectJobAct>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    await this.connect.restoreJob(p.id, id);
    await this.log(req, 'restored', { targetId: id, reason: b.reason });
    return {};
  }
}
