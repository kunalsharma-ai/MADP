import { Body, ConflictException, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  SocialFollowDecision,
  SocialFollowList,
  type BrandSelection,
  type PanelCode,
  type SocialFollowItem,
} from '@madp/contracts';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import type { Request } from 'express';
import { BrandScoped, CurrentBrand, CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AuditService } from '../audit/audit.service.js';
import { ConnectorRegistry } from '../connectors/connector-registry.js';
import { Database } from '../db/database.js';
import { brandSettings, socialFollows } from '../db/schema.js';
import { PanelAdminService } from './panel-admin.service.js';

const Id = z.string().regex(/^[a-f0-9]{24}$/i, 'an id');
type PanelItem = Omit<SocialFollowItem, 'awaiting'>;
interface PanelPage {
  total: number;
  page: number;
  pageSize: number;
  counts: Record<string, number>;
  platforms: string[];
  items: PanelItem[];
}
interface PanelDecision {
  id: string;
  member: string;
  before: { status: string };
  after: { status: string };
  points: number;
  credited: boolean;
}
/** "Refresh from the panel" reads at most this many pages of 100. */
const REFRESH_PAGES = 100;

/**
 * Social follows (Panel API Contract 1.11.0, admin.social_follows), 2026-12-08. Members tell a panel they follow it on
 * social media, with their handle and a screenshot; before this, T2O and MFR could not decide those requests at all and
 * MADP never saw them. This screen lists each brand's requests, shows the screenshot and approves or rejects each one
 * with a reason. Approving credits the page's points once on the panel. An approval at or above the brand's four-eyes
 * amount (Brands & settings, the same one points adjustments use) waits here for a second admin before the panel is
 * called. Every look (the screenshot shows a member's social account) and every decision is audited.
 *
 * MADP keeps a small copy (who, platform, status, points; never the handle or the screenshot) so Panellists can filter
 * on "social follow verified" across brands. It is refreshed on every read and by Refresh from the panel.
 *
 * A panel build without 1.11.0 answers 501 before anything is sent, and the screen says the panel needs its update.
 */
@Controller('panel/social-follows')
@BrandScoped()
export class SocialFollowsController {
  constructor(
    private readonly panel: PanelAdminService,
    private readonly audit: AuditService,
    private readonly database: Database,
    private readonly registry: ConnectorRegistry,
  ) {}

  private log(req: Request, brand: PanelCode, action: string, targetId?: string, extra: object = {}) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action,
      panel: brand,
      targetType: 'social_follow',
      targetId,
      ...extra,
    });
  }

  private mode(brand: PanelCode) {
    return this.registry.get(brand).dataMode;
  }

  private async fourEyesAt(brand: PanelCode): Promise<number> {
    const row = await this.database.db.query.brandSettings.findFirst({
      where: eq(brandSettings.panel, brand),
    });
    return row?.fourEyesPoints ?? 50_000;
  }

  /** Keeps MADP's copy of these requests current (status and points only). */
  private async remember(brand: PanelCode, items: PanelItem[]) {
    const rows = items
      .filter((x) => x?.id && x.member?.id)
      .map((x) => ({
        dataMode: this.mode(brand),
        panel: brand,
        sourceId: String(x.id),
        sourceMemberId: String(x.member.id),
        platform: String(x.platform ?? '')
          .toLowerCase()
          .slice(0, 40),
        status: String(x.status),
        points: Math.round(Number(x.points) || 0),
        requestedAt: x.createdAt ? new Date(x.createdAt) : null,
        decidedAt: x.decidedAt ? new Date(x.decidedAt) : null,
        syncedAt: new Date(),
      }));
    if (!rows.length) return;
    await this.database.db
      .insert(socialFollows)
      .values(rows)
      .onConflictDoUpdate({
        target: [socialFollows.dataMode, socialFollows.panel, socialFollows.sourceId],
        set: {
          sourceMemberId: sql`excluded.source_member_id`,
          platform: sql`excluded.platform`,
          status: sql`excluded.status`,
          points: sql`excluded.points`,
          requestedAt: sql`excluded.requested_at`,
          decidedAt: sql`excluded.decided_at`,
          syncedAt: sql`excluded.synced_at`,
          // a request the panel decided elsewhere no longer waits for a second admin here
          awaitingBy: sql`case when excluded.status = 'pending' then ${socialFollows.awaitingBy} else null end`,
          awaitingReason: sql`case when excluded.status = 'pending' then ${socialFollows.awaitingReason} else null end`,
          awaitingAt: sql`case when excluded.status = 'pending' then ${socialFollows.awaitingAt} else null end`,
        },
      });
  }

  private async awaiting(brand: PanelCode, ids: string[]) {
    if (!ids.length) return new Map<string, SocialFollowItem['awaiting']>();
    const rows = await this.database.db
      .select()
      .from(socialFollows)
      .where(
        and(
          eq(socialFollows.dataMode, this.mode(brand)),
          eq(socialFollows.panel, brand),
          inArray(socialFollows.sourceId, ids),
        ),
      );
    return new Map(
      rows
        .filter((r) => r.awaitingBy && r.status === 'pending')
        .map((r) => [
          r.sourceId,
          {
            by: r.awaitingBy!,
            reason: r.awaitingReason ?? '',
            at: (r.awaitingAt ?? new Date()).toISOString(),
          },
        ]),
    );
  }

  /** The brand's queue, one page at a time. Shows members' names and masked e-mails, so every read is audited. */
  @RequirePermissions('members.read')
  @Get()
  async list(
    @Query(new ZodPipe(SocialFollowList)) q: SocialFollowList,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<PanelPage>(brand, p.id, 'GET', R.socialFollows, q);
    const items = Array.isArray(r.items) ? r.items : [];
    await this.remember(brand, items);
    const waits = await this.awaiting(
      brand,
      items.map((x) => x.id),
    );
    await this.log(req, brand, 'social_follows.queue.view', undefined, {
      metadata: {
        status: q.status,
        platform: q.platform ?? null,
        member: q.member ?? null,
        page: r.page,
        total: r.total,
      },
    });
    return {
      ...r,
      items: items.map((x) => ({ ...x, awaiting: waits.get(x.id) ?? null })),
      fourEyesAt: await this.fourEyesAt(brand),
    };
  }

  /** Reads every request of the brand from the panel into MADP's copy, for the Panellists filter. */
  @RequirePermissions('members.read')
  @Post('refresh')
  async refresh(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    const brand = b as PanelCode;
    let read = 0;
    let total = 0;
    for (let page = 1; page <= REFRESH_PAGES; page++) {
      const r = await this.panel.call<PanelPage>(brand, p.id, 'GET', R.socialFollows, {
        status: 'all',
        page,
        limit: 100,
      });
      const items = Array.isArray(r.items) ? r.items : [];
      await this.remember(brand, items);
      read += items.length;
      total = r.total;
      if (items.length < 100 || read >= r.total) break;
    }
    await this.log(req, brand, 'social_follows.refresh', undefined, { metadata: { read, total } });
    return { read, total, complete: read >= total };
  }

  /** One request with its screenshot. The screenshot shows the member's social account: audited. */
  @RequirePermissions('members.read')
  @Get(':id')
  async get(
    @Param('id', new ZodPipe(Id)) id: string,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<PanelItem & { screenshot: { contentType: string; data: string } | null }>(
      brand,
      p.id,
      'GET',
      R.socialFollow(id),
    );
    await this.remember(brand, [r]);
    await this.log(req, brand, 'social_follow.view', id, {
      metadata: { member: r.member?.id ?? null, screenshot: Boolean(r.screenshot) },
    });
    const ok = r.screenshot && /^image\/(png|jpeg|webp|gif)$/.test(r.screenshot.contentType);
    return {
      ...r,
      screenshot: ok ? r.screenshot : null,
      awaiting: (await this.awaiting(brand, [id])).get(id) ?? null,
      fourEyesAt: await this.fourEyesAt(brand),
    };
  }

  /**
   * Approve or reject with a reason. An approval worth the brand's four-eyes amount or more is held here until a
   * different admin approves it too; only then is the panel asked to credit the points. A rejection goes through at once
   * (and clears a held approval).
   */
  @RequirePermissions('points.adjust')
  @Post(':id/decision')
  async decide(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(SocialFollowDecision)) body: SocialFollowDecision,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const mode = this.mode(brand);
    const current = await this.panel.call<PanelItem & { screenshot?: unknown }>(
      brand,
      p.id,
      'GET',
      R.socialFollow(id),
    );
    const { screenshot: _shot, ...item } = current;
    await this.remember(brand, [item]);
    if (item.status === 'approved')
      throw new ConflictException({
        code: 'bad_transition',
        message: 'This request was already approved and its points credited',
      });
    const where = and(
      eq(socialFollows.dataMode, mode),
      eq(socialFollows.panel, brand),
      eq(socialFollows.sourceId, id),
    );
    const [copy] = await this.database.db.select().from(socialFollows).where(where);
    const limit = await this.fourEyesAt(brand);
    let firstApprover: { by: string; reason: string } | null = null;
    if (body.decision === 'approve' && item.points >= limit) {
      if (!copy?.awaitingBy) {
        await this.database.db
          .update(socialFollows)
          .set({ awaitingBy: p.id, awaitingReason: body.reason, awaitingAt: new Date() })
          .where(where);
        await this.log(req, brand, 'social_follow.approve.requested', id, {
          reason: body.reason,
          metadata: {
            member: item.member?.id,
            platform: item.platform,
            points: item.points,
            fourEyesAt: limit,
          },
        });
        return {
          awaitingSecondAdmin: true,
          fourEyesAt: limit,
          before: { status: item.status },
          after: { status: item.status },
        };
      }
      if (copy.awaitingBy === p.id)
        throw new ConflictException({ code: 'four_eyes', message: 'A second admin must approve this' });
      firstApprover = { by: copy.awaitingBy, reason: copy.awaitingReason ?? '' };
    }
    const r = await this.panel.call<PanelDecision>(
      brand,
      p.id,
      'POST',
      R.socialFollowDecision(id),
      undefined,
      {
        decision: body.decision,
        reason: body.reason,
      },
    );
    await this.database.db
      .update(socialFollows)
      .set({
        status: r.after.status,
        decidedAt: new Date(),
        syncedAt: new Date(),
        awaitingBy: null,
        awaitingReason: null,
        awaitingAt: null,
      })
      .where(where);
    await this.log(req, brand, `social_follow.${body.decision}`, id, {
      before: r.before,
      after: r.after,
      reason: body.reason,
      metadata: {
        member: r.member,
        platform: item.platform,
        points: r.points,
        credited: r.credited,
        ...(firstApprover ? { requestedBy: firstApprover.by, requestReason: firstApprover.reason } : {}),
      },
    });
    return { ...r, fourEyesAt: limit };
  }
}
