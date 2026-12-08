import { Body, ConflictException, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import {
  RatingDecision,
  RatingList,
  type BrandSelection,
  type PanelCode,
  type RatingItem,
  type RatingPage,
} from '@madp/contracts';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import type { Request } from 'express';
import { BrandScoped, CurrentBrand, CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AuditService } from '../audit/audit.service.js';
import { PanelAdminService } from './panel-admin.service.js';

const Id = z.string().regex(/^[a-f0-9]{24}$/i, 'an id');
interface PanelDecision {
  id: string;
  member: string;
  before: { status: string };
  after: { status: string };
}

/**
 * Member ratings (Panel API Contract 1.12.0, admin.ratings), 2026-12-08. Members rate the panel (1-5 stars and a few
 * words) from the About section of its site. A rating waits until an admin approves it; only approved ratings show on
 * the site. This screen lists each brand's ratings newest first and approves or rejects each one with a reason. An
 * approved rating can be taken down later (reject) and a rejected one approved, so nothing is final. No points move.
 *
 * Nothing is kept in MADP's database: the panel is the record. Every look (names and masked e-mails) and every
 * decision is audited. A panel build without 1.12.0 answers 501 before anything is sent.
 */
@Controller('panel/ratings')
@BrandScoped()
export class RatingsController {
  constructor(
    private readonly panel: PanelAdminService,
    private readonly audit: AuditService,
  ) {}

  private log(req: Request, brand: PanelCode, action: string, targetId?: string, extra: object = {}) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action,
      panel: brand,
      targetType: 'rating',
      targetId,
      ...extra,
    });
  }

  /** The brand's ratings, newest first, one page at a time. Audited (names and masked e-mails). */
  @RequirePermissions('members.read')
  @Get()
  async list(
    @Query(new ZodPipe(RatingList)) q: RatingList,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ): Promise<RatingPage> {
    const brand = b as PanelCode;
    const r = await this.panel.call<RatingPage>(brand, p.id, 'GET', R.ratings, { ...q });
    const items = Array.isArray(r.items) ? r.items : [];
    await this.log(req, brand, 'ratings.queue.view', undefined, {
      metadata: {
        status: q.status,
        rating: q.rating ?? null,
        member: q.member ?? null,
        page: r.page,
        total: r.total,
      },
    });
    return {
      total: Number(r.total) || 0,
      page: Number(r.page) || q.page,
      pageSize: Number(r.pageSize) || q.limit,
      counts: r.counts ?? {},
      average: typeof r.average === 'number' ? Math.round(r.average * 10) / 10 : null,
      items,
    };
  }

  /** One rating. Audited. */
  @RequirePermissions('members.read')
  @Get(':id')
  async get(
    @Param('id', new ZodPipe(Id)) id: string,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ): Promise<RatingItem> {
    const brand = b as PanelCode;
    const r = await this.panel.call<RatingItem>(brand, p.id, 'GET', R.rating(id));
    await this.log(req, brand, 'rating.view', id, { metadata: { member: r.member?.id ?? null } });
    return r;
  }

  /**
   * Approve (show on the site) or reject (hide), with a reason. The same decision twice is refused before the panel is
   * asked. Approving publishes the member's words on the public site, so it needs content.manage.
   */
  @RequirePermissions('content.manage')
  @Post(':id/decision')
  async decide(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(RatingDecision)) body: RatingDecision,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const item = await this.panel.call<RatingItem>(brand, p.id, 'GET', R.rating(id));
    const target = body.decision === 'approve' ? 'approved' : 'rejected';
    if (item.status === target)
      throw new ConflictException({
        code: 'bad_transition',
        message: `This rating is already ${target}`,
      });
    const r = await this.panel.call<PanelDecision>(brand, p.id, 'POST', R.ratingDecision(id), undefined, {
      decision: body.decision,
      reason: body.reason,
    });
    await this.log(req, brand, `rating.${body.decision}`, id, {
      before: r.before,
      after: r.after,
      reason: body.reason,
      metadata: { member: r.member ?? item.member?.id ?? null, rating: item.rating },
    });
    return r;
  }
}
