import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import {
  ConnectLinkDecision,
  ConnectLinkId,
  ConnectLinkPolicySave,
  ConnectLinksQuery,
  ConnectWebsiteSave,
  type ConnectLinkPage,
  type ConnectLinkRecord,
  type ConnectSecurity,
} from '@madp/contracts';
import type { Request } from 'express';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { Principal } from '../auth/auth.types.js';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { Connect } from './connect.service.js';

const Id = new ZodPipe(ConnectLinkId);
const picked = (s: ConnectSecurity) => ({ links: s.policy.links, rules: s.policy.rules });

/**
 * Links in SampConnect: the dashboard, the records and the settings, for its app and all panels alike. MADP never gets
 * a message, only the website, who sent it and why it was reported or removed.
 */
@Controller('connect/security')
export class ConnectSecurityController {
  constructor(
    private readonly connect: Connect,
    private readonly audit: AuditService,
  ) {}

  private log(req: Request, action: string, extra: Partial<Parameters<AuditService['record']>[0]>) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action: `connect.links.${action}`,
      targetType: 'connect_links',
      ...extra,
    });
  }
  private async call<T>(p: Principal, method: string, path = '', body?: unknown): Promise<T> {
    return (await this.connect.client()).admin<T>(p.id, method, `security${path}`, body);
  }

  @RequirePermissions('connect.moderate')
  @Get()
  overview(@CurrentPrincipal() p: Principal) {
    return this.call<ConnectSecurity>(p, 'GET');
  }

  @RequirePermissions('connect.manage')
  @Patch()
  async save(
    @Body(new ZodPipe(ConnectLinkPolicySave)) b: ConnectLinkPolicySave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { reason, ...patch } = b;
    const before = picked(await this.overview(p));
    await this.call(p, 'PATCH', '', patch);
    await this.log(req, 'settings', { before, after: patch, reason });
    return {};
  }

  @RequirePermissions('connect.manage')
  @Post('websites')
  @HttpCode(200)
  async website(
    @Body(new ZodPipe(ConnectWebsiteSave)) b: z.output<typeof ConnectWebsiteSave>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    await this.call(p, 'POST', '/websites', { action: b.action, website: b.website });
    await this.log(req, `website_${b.action}`, { targetId: b.website, reason: b.reason });
    return {};
  }

  @RequirePermissions('connect.moderate')
  @Get('links')
  async links(
    @Query(new ZodPipe(ConnectLinksQuery)) q: ConnectLinksQuery,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const params = new URLSearchParams({
      view: q.view,
      limit: '25',
      ...(q.q ? { q: q.q } : {}),
      ...(q.before ? { before: q.before } : {}),
    });
    const r = await this.call<ConnectLinkPage>(p, 'GET', `/links?${params}`);
    await this.log(req, 'read', { metadata: { view: q.view, search: Boolean(q.q), shown: r.items.length } });
    return r;
  }

  /** The full address can hold what is personal, so looking at it is written down. */
  @RequirePermissions('connect.moderate')
  @Get('links/:id')
  async link(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    const r = await this.call<ConnectLinkRecord>(p, 'GET', `/links/${id}`);
    await this.log(req, 'opened', { targetId: id, metadata: { ref: r.ref } });
    return r;
  }

  @RequirePermissions('connect.moderate')
  @Post('links/:id/decision')
  @HttpCode(200)
  async decide(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(ConnectLinkDecision)) b: ConnectLinkDecision,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.call<ConnectLinkRecord>(p, 'POST', `/links/${id}/decision`, {
      action: b.action,
      note: b.reason,
    });
    await this.log(req, b.action === 'confirm' ? 'confirmed' : 'released', {
      targetId: id,
      reason: b.reason,
      metadata: { ref: r.ref },
    });
    return {};
  }
}
