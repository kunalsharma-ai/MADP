import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import {
  ConnectAccountPair,
  ConnectDoorQuery,
  ConnectDoorSave,
  ConnectMergeAccounts,
  ConnectMergeId,
  ConnectPageQuery,
  ConnectUndoMerge,
} from '@madp/contracts';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service.js';
import type { Principal } from '../auth/auth.types.js';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { problemOf } from './connect-access.controller.js';
import { ConnectDuplicates } from './connect-duplicates.service.js';

/** One person, one SampConnect account, opened from one panel. It covers all panels together. */
@Controller('connect/duplicates')
export class ConnectDuplicatesController {
  constructor(
    private readonly duplicates: ConnectDuplicates,
    private readonly audit: AuditService,
  ) {}
  private log(req: Request, action: string, extra: Partial<Parameters<AuditService['record']>[0]> = {}) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action: `connect.duplicates.${action}`,
      targetType: 'connect_account',
      ...extra,
    });
  }

  @RequirePermissions('connect.read')
  @Get()
  async twins(
    @Query(new ZodPipe(ConnectPageQuery)) q: { page: number },
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.duplicates.twins(q.page, p.id);
    await this.log(req, 'read', { metadata: { page: q.page, shown: r.items.length } });
    return r;
  }

  @RequirePermissions('connect.read')
  @Get('preview')
  async preview(
    @Query(new ZodPipe(ConnectAccountPair)) q: ConnectAccountPair,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.duplicates.look(q, p.id);
    await this.log(req, 'preview', { targetId: r.keep.userId, metadata: { from: r.from.userId } });
    return r;
  }

  @RequirePermissions('connect.read')
  @Get('merges')
  async merges(
    @Query(new ZodPipe(ConnectPageQuery)) q: { page: number },
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.duplicates.merges(q.page, p.id);
    await this.log(req, 'history', { metadata: { page: q.page, shown: r.items.length } });
    return r;
  }

  @RequirePermissions('connect.manage', 'identity.review')
  @Post('merges')
  @HttpCode(200)
  async merge(
    @Body(new ZodPipe(ConnectMergeAccounts)) b: ConnectMergeAccounts,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.duplicates.merge(b, { id: p.id, ip: req.ip ?? null });
    await this.log(req, 'merge', {
      targetId: r.mergeId,
      reason: b.reason,
      metadata: { accounts: [b.a, b.b], persons: r.persons, separate: r.separate },
    });
    return { separate: r.separate };
  }

  @RequirePermissions('connect.manage')
  @Post('merges/:id/undo')
  @HttpCode(200)
  async undo(
    @Param('id', new ZodPipe(ConnectMergeId)) id: string,
    @Body(new ZodPipe(ConnectUndoMerge)) b: ConnectUndoMerge,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.duplicates.undo(id, b.reason, p.id);
    await this.log(req, 'undo', { targetId: id, reason: b.reason, metadata: { leftAsIs: r.leftAsIs } });
    return { leftAsIs: r.leftAsIs };
  }

  @RequirePermissions('connect.read')
  @Get('panels')
  async doors(@Query(new ZodPipe(ConnectDoorQuery)) q: ConnectDoorQuery, @Req() req: Request) {
    const r = await this.duplicates.doors(q);
    await this.log(req, 'panels', {
      metadata: { search: Boolean(q.q), page: q.page, shown: r.items.length },
    });
    return r;
  }

  @RequirePermissions('connect.manage')
  @Post('panels')
  @HttpCode(200)
  async pick(
    @Body(new ZodPipe(ConnectDoorSave)) b: ConnectDoorSave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.duplicates.pick(b, p.id);
    await this.log(req, 'panel', {
      targetType: 'master_person',
      targetId: b.personId,
      reason: b.reason,
      before: { opensFrom: r.before },
      after: { opensFrom: r.after },
      metadata: { panels: r.panels },
    });
    return { problem: problemOf(r.panels) };
  }
}
