import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import {
  AudienceCategory,
  AudienceSegmentCreate,
  AudienceSegmentUpdate,
  PanelReason,
  SegmentRuleCreate,
  SegmentRulePreviewQuery,
  type AudienceSegmentInfo,
  type SegmentInsightsResponse,
  type SegmentRulePreview,
  type SegmentRuleInfo,
} from '@madp/contracts';
import type { Request } from 'express';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { Database } from '../db/database.js';
import { audienceSegments, segmentRules } from '../db/schema.js';
import { AuditService } from '../audit/audit.service.js';
import { PanelDirectory } from '../panels/panel-directory.js';
import { SegmentDirectory } from './segment-directory.js';
import { AudienceService } from '../audience/audience.service.js';

/**
 * Audience segments screen. MADP's segments (Consumers, Business Professionals, Healthcare Professionals, Patients,
 * Caregivers, Teens, and any a Super Admin adds) and the rules that put a panel's members into them. A Super Admin on
 * every brand adds and edits segments, archives one (sync stops adding members; nothing is deleted), restores it, or
 * deletes one that has no members. Built-in segments can't be deleted, and Teens always stays a minors segment.
 */
@Controller('audience-segments')
export class AudienceSegmentsController {
  constructor(
    private readonly database: Database,
    private readonly directory: SegmentDirectory,
    private readonly panels: PanelDirectory,
    private readonly audit: AuditService,
    private readonly audience: AudienceService,
  ) {}

  /** Every signed-in admin sees the segments (filters need the labels). Archived ones and rules need connectors.read. */
  @Get()
  async list(
    @CurrentPrincipal() p: Principal,
  ): Promise<{ segments: (AudienceSegmentInfo & { hasMembers: boolean })[]; rules: SegmentRuleInfo[] }> {
    await this.directory.reload();
    const full = p.permissions.includes('connectors.read');
    const used = await this.database.db.execute<{ category: string }>(
      sql`select distinct category from category_membership`,
    );
    const withMembers = new Set(used.rows.map((r) => r.category));
    return {
      segments: this.directory
        .all()
        .filter((s) => s.status === 'active' || full)
        .map((s) => ({ ...s, hasMembers: withMembers.has(s.key) })),
      rules: full ? this.directory.rules() : [],
    };
  }

  @RequirePermissions('connectors.read')
  @Post()
  async create(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodPipe(AudienceSegmentCreate)) body: AudienceSegmentCreate,
    @Req() req: Request,
  ) {
    await this.requireSuperAdmin(p, req, body.key);
    if (this.directory.get(body.key)) throw new ConflictException('A segment with that key already exists');
    if (this.directory.all().some((s) => s.label.toLowerCase() === body.label.toLowerCase()))
      throw new ConflictException('A segment with that name already exists');
    const maxSort = Math.max(0, ...this.directory.all().map((s) => s.sort));
    await this.database.db.insert(audienceSegments).values({
      key: body.key,
      label: body.label,
      description: body.description ?? '',
      minors: body.minors,
      builtIn: false,
      status: 'active',
      sort: maxSort + 1,
      createdBy: p.id,
    });
    await this.directory.reload();
    await this.record(req, body.key, 'segments.create', body.reason, {
      after: { label: body.label, minors: body.minors },
    });
    return this.directory.get(body.key);
  }

  @RequirePermissions('connectors.read')
  @Put(':key')
  async update(
    @CurrentPrincipal() p: Principal,
    @Param('key', new ZodPipe(AudienceCategory)) key: string,
    @Body(new ZodPipe(AudienceSegmentUpdate)) body: AudienceSegmentUpdate,
    @Req() req: Request,
  ) {
    await this.requireSuperAdmin(p, req, key);
    const cur = this.mustGet(key);
    const { reason, ...patch } = body;
    if (patch.minors !== undefined && patch.minors !== cur.minors) {
      if (key === 'teen') throw new BadRequestException('Teens always stays a minors segment');
      if (await this.hasMembers(key))
        throw new ConflictException(
          'This segment already has members, so whether it holds minors stays as it is',
        );
    }
    if (
      patch.label &&
      this.directory.all().some((s) => s.key !== key && s.label.toLowerCase() === patch.label!.toLowerCase())
    )
      throw new ConflictException('A segment with that name already exists');
    const set = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    if (!Object.keys(set).length) return cur;
    await this.database.db
      .update(audienceSegments)
      .set({ ...set, updatedAt: new Date() })
      .where(eq(audienceSegments.key, key));
    if (patch.minors === true)
      await this.database.db
        .update(segmentRules)
        .set({ minor: true, updatedAt: new Date() })
        .where(eq(segmentRules.segment, key));
    await this.directory.reload();
    const before = Object.fromEntries(
      Object.keys(set).map((k) => [k, (cur as unknown as Record<string, unknown>)[k]]),
    );
    await this.record(req, key, 'segments.update', reason, { before, after: set });
    return this.directory.get(key);
  }

  /** Sync stops adding members to the segment and it is hidden from filters. Existing memberships stay. */
  @RequirePermissions('connectors.read')
  @Post(':key/archive')
  @HttpCode(200)
  async archive(
    @CurrentPrincipal() p: Principal,
    @Param('key', new ZodPipe(AudienceCategory)) key: string,
    @Body(new ZodPipe(PanelReason)) body: PanelReason,
    @Req() req: Request,
  ) {
    await this.requireSuperAdmin(p, req, key);
    const cur = this.mustGet(key);
    if (cur.status === 'archived') return cur;
    await this.database.db
      .update(audienceSegments)
      .set({ status: 'archived', archivedAt: new Date(), archivedBy: p.id, updatedAt: new Date() })
      .where(eq(audienceSegments.key, key));
    await this.directory.reload();
    await this.record(req, key, 'segments.archive', body.reason, {
      before: { status: 'active' },
      after: { status: 'archived' },
    });
    return this.directory.get(key);
  }

  @RequirePermissions('connectors.read')
  @Post(':key/restore')
  @HttpCode(200)
  async restore(
    @CurrentPrincipal() p: Principal,
    @Param('key', new ZodPipe(AudienceCategory)) key: string,
    @Body(new ZodPipe(PanelReason)) body: PanelReason,
    @Req() req: Request,
  ) {
    await this.requireSuperAdmin(p, req, key);
    const cur = this.mustGet(key);
    if (cur.status === 'active') return cur;
    await this.database.db
      .update(audienceSegments)
      .set({ status: 'active', archivedAt: null, archivedBy: null, updatedAt: new Date() })
      .where(eq(audienceSegments.key, key));
    await this.directory.reload();
    await this.record(req, key, 'segments.restore', body.reason, {
      before: { status: 'archived' },
      after: { status: 'active' },
    });
    return this.directory.get(key);
  }

  /** Deletes a segment that has no members, with its rules. A segment with members is archived instead. */
  @RequirePermissions('connectors.read')
  @Delete(':key')
  async remove(
    @CurrentPrincipal() p: Principal,
    @Param('key', new ZodPipe(AudienceCategory)) key: string,
    @Body(new ZodPipe(PanelReason)) body: PanelReason,
    @Req() req: Request,
  ) {
    await this.requireSuperAdmin(p, req, key);
    const cur = this.mustGet(key);
    if (cur.builtIn) throw new BadRequestException(`${cur.label} is built in and can't be deleted`);
    if (await this.hasMembers(key))
      throw new ConflictException('This segment has members. Archive it instead, so nothing is lost.');
    try {
      await this.database.db.transaction(async (tx) => {
        await tx.delete(segmentRules).where(eq(segmentRules.segment, key));
        await tx.delete(audienceSegments).where(eq(audienceSegments.key, key));
      });
    } catch (e) {
      const code =
        (e as { code?: string; cause?: { code?: string } }).cause?.code ?? (e as { code?: string }).code;
      if (code === '23503')
        throw new ConflictException(
          'Other records still refer to this segment (for example an attribute). Archive it instead.',
        );
      throw e;
    }
    await this.directory.reload();
    await this.record(req, key, 'segments.delete', body.reason, {
      before: { label: cur.label, status: cur.status },
    });
    return { deleted: key };
  }

  // ---- rules: a panel's category value -> segment -------------------------------------------------------------

  /** New members whose panel category matches join the segment at their next sync. Existing members are not moved. */
  @RequirePermissions('connectors.read')
  @Post('rules')
  async addRule(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodPipe(SegmentRuleCreate)) body: SegmentRuleCreate,
    @Req() req: Request,
  ) {
    await this.requireSuperAdmin(p, req, body.segment);
    const seg = this.mustGet(body.segment);
    if (seg.status !== 'active')
      throw new BadRequestException('Restore the segment before adding rules to it');
    if (!this.panels.isActive(body.panel)) throw new BadRequestException('That panel is archived');
    const minor = seg.minors || body.minor;
    const [row] = await this.database.db
      .insert(segmentRules)
      .values({
        panel: body.panel,
        sourceValue: body.sourceValue,
        segment: body.segment,
        minor,
        evidence: body.evidence ?? '',
        createdBy: p.id,
      })
      .onConflictDoNothing()
      .returning();
    if (!row) throw new ConflictException('That rule already exists');
    await this.directory.reload();
    await this.record(req, body.segment, 'segments.rule.create', body.reason, {
      after: { panel: body.panel, sourceValue: body.sourceValue, segment: body.segment, minor },
    });
    return this.directory.rules().find((r) => r.id === row.id);
  }

  @RequirePermissions('connectors.read')
  @Post('rules/:id/:action')
  @HttpCode(200)
  async ruleState(
    @CurrentPrincipal() p: Principal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('action') action: string,
    @Body(new ZodPipe(PanelReason)) body: PanelReason,
    @Req() req: Request,
  ) {
    if (action !== 'archive' && action !== 'restore') throw new NotFoundException();
    const rule = this.mustGetRule(id);
    await this.requireSuperAdmin(p, req, rule.segment);
    const status = action === 'archive' ? 'archived' : 'active';
    await this.database.db
      .update(segmentRules)
      .set({ status, updatedAt: new Date() })
      .where(eq(segmentRules.id, id));
    await this.directory.reload();
    await this.record(req, rule.segment, `segments.rule.${action}`, body.reason, {
      before: { rule: id, status: rule.status },
      after: { rule: id, status },
    });
    return this.directory.rules().find((r) => r.id === id);
  }

  @RequirePermissions('connectors.read')
  @Delete('rules/:id')
  async removeRule(
    @CurrentPrincipal() p: Principal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(PanelReason)) body: PanelReason,
    @Req() req: Request,
  ) {
    const rule = this.mustGetRule(id);
    await this.requireSuperAdmin(p, req, rule.segment);
    await this.database.db.delete(segmentRules).where(and(eq(segmentRules.id, id)));
    await this.directory.reload();
    await this.record(req, rule.segment, 'segments.rule.delete', body.reason, {
      before: { panel: rule.panel, sourceValue: rule.sourceValue, segment: rule.segment, minor: rule.minor },
    });
    return { deleted: id };
  }

  // ---- insights: counts, trend, profile, overlap, gaps and history for the screen ----------------------------------

  @RequirePermissions('connectors.read', 'audience.counts.read')
  @Get('insights')
  async insights(@CurrentPrincipal() p: Principal): Promise<SegmentInsightsResponse> {
    await this.directory.reload();
    const db = this.database.db;
    const mode = this.audience.defaultMode();
    const keys = this.directory.all().map((s) => s.key);
    const segments = await Promise.all(
      keys.map(async (key) => {
        const c = await this.audience.counts({ categories: [key] }, mode);
        return { key, c };
      }),
    );
    const min = segments[0]?.c.minimumCellSize ?? 0;
    // Weekly joins per segment: the date the member joined their panel (or when MADP first saw them).
    const weeks = (
      await db.execute<{ category: string; wk: number; n: string }>(sql`
        select cm.category, floor(extract(epoch from (now() - coalesce(pm.joined_at, pm.created_at))) / 604800)::int as wk,
          count(distinct cm.master_person_id) as n
        from category_membership cm
        join panel_membership pm on pm.master_person_id = cm.master_person_id and pm.panel = cm.panel and pm.status = 'active'
        where cm.data_mode = ${mode} and coalesce(pm.joined_at, pm.created_at) > now() - interval '84 days'
        group by 1, 2`)
    ).rows;
    const recent = (
      await db.execute<{ category: string; n: string }>(sql`
        select cm.category, count(distinct cm.master_person_id) as n
        from category_membership cm
        join panel_membership pm on pm.master_person_id = cm.master_person_id and pm.panel = cm.panel and pm.status = 'active'
        where cm.data_mode = ${mode} and coalesce(pm.joined_at, pm.created_at) > now() - interval '30 days'
        group by 1`)
    ).rows;
    const overlap = await this.audience.overlap({}, mode);
    // Category values members carry that no active rule turns into a segment.
    const values = (
      await db.execute<{ panel: string; v: string; n: string }>(sql`
        select si.panel, lower(trim(si.source_category)) as v, count(*) as n
        from source_identity si
        join panel_membership pm on pm.source_identity_id = si.id and pm.status = 'active'
        where si.data_mode = ${mode} and coalesce(trim(si.source_category), '') <> ''
        group by 1, 2 order by 3 desc`)
    ).rows;
    const live = new Set(
      this.directory
        .rules()
        .filter((r) => r.status === 'active' && this.directory.get(r.segment)?.status === 'active')
        .map((r) => `${r.panel}|${r.sourceValue}`),
    );
    const unmatched = values
      .filter((v) => !live.has(`${v.panel}|${v.v}`))
      .map((v) => ({ panel: v.panel, sourceValue: v.v, members: Number(v.n) }));
    let history: SegmentInsightsResponse['history'] = [];
    if (p.permissions.includes('audit.read')) {
      const rows = (
        await db.execute<{
          target_id: string;
          at: Date;
          action: string;
          reason: string | null;
          by: string | null;
        }>(sql`
          select ae.target_id, ae.at, ae.action, ae.reason, au.display_name as by
          from audit_event ae left join admin_user au on au.id = ae.actor_id
          where ae.target_type = 'audience_segment' and ae.outcome = 'success' and ae.action like 'segments.%'
          order by ae.at desc limit 60`)
      ).rows;
      history = rows.map((r) => ({
        segment: r.target_id,
        at: new Date(r.at).toISOString(),
        action: r.action,
        reason: r.reason,
        by: r.by,
      }));
    }
    const hide = (n: number) => n > 0 && n < min;
    return {
      dataMode: mode,
      minimumCellSize: min,
      segments: segments.map(({ key, c }) => {
        const weekly = Array.from({ length: 12 }, (_, i) => {
          const wk = 11 - i;
          const n = Number(weeks.find((w) => w.category === key && Number(w.wk) === wk)?.n ?? 0);
          return hide(n) ? 0 : n;
        });
        const j = Number(recent.find((r) => r.category === key)?.n ?? 0);
        return {
          key,
          people: c.uniquePeople,
          byPanel: c.byPanel,
          byAge: c.byAge ?? [],
          byGender: c.byGender ?? [],
          topCountries: c.byCountry.slice(0, 5),
          weekly,
          joinedLast30Days: hide(j) ? 0 : j,
        };
      }),
      overlap: overlap.categoryMatrix,
      unmatched,
      history,
      computedAt: new Date().toISOString(),
    };
  }

  /** Before a rule is added, archived or deleted: how many accounts carry the value, and who it brings in today. */
  @RequirePermissions('connectors.read')
  @Get('rules/preview')
  async preview(
    @Query(new ZodPipe(SegmentRulePreviewQuery)) q: SegmentRulePreviewQuery,
  ): Promise<SegmentRulePreview> {
    const mode = this.audience.defaultMode();
    const [r] = (
      await this.database.db.execute<{ accounts: string; already: string; via: string }>(sql`
        with acc as (
          select si.master_person_id from source_identity si
          join panel_membership pm on pm.source_identity_id = si.id and pm.status = 'active'
          where si.data_mode = ${mode} and si.panel = ${q.panel} and lower(trim(si.source_category)) = ${q.sourceValue})
        select (select count(*) from acc) as accounts,
          (select count(distinct cm.master_person_id) from category_membership cm
            where cm.data_mode = ${mode} and cm.category = ${q.segment} and cm.master_person_id in (select master_person_id from acc)) as already,
          (select count(distinct cm.master_person_id) from category_membership cm
            where cm.data_mode = ${mode} and cm.category = ${q.segment} and cm.panel = ${q.panel}
              and lower(trim(split_part(cm.basis, ':', 2))) = ${q.sourceValue}) as via`)
    ).rows;
    return {
      accounts: Number(r?.accounts ?? 0),
      alreadyIn: Number(r?.already ?? 0),
      viaThisRule: Number(r?.via ?? 0),
    };
  }

  // ---- helpers ------------------------------------------------------------------------------------------------------

  private mustGet(key: string): AudienceSegmentInfo {
    const cur = this.directory.get(key);
    if (!cur) throw new NotFoundException('No such segment');
    return cur;
  }

  private mustGetRule(id: string): SegmentRuleInfo {
    const r = this.directory.rules().find((x) => x.id === id);
    if (!r) throw new NotFoundException('No such rule');
    return r;
  }

  private async hasMembers(key: string) {
    const r = await this.database.db.execute(
      sql`select 1 from category_membership where category = ${key} limit 1`,
    );
    return r.rows.length > 0;
  }

  private async requireSuperAdmin(p: Principal, req: Request, key: string) {
    if (p.grants.some((g) => g.role === 'super_admin' && g.brands === null)) return;
    await this.audit.record({
      ...AuditService.fromRequest(req),
      action: 'authz.denied',
      outcome: 'denied',
      targetType: 'audience_segment',
      targetId: key,
      metadata: { missing: ['role:super_admin on every brand'] },
    });
    throw new ForbiddenException('Only a Super Admin on every brand can add or change segments');
  }

  private async record(
    req: Request,
    key: string,
    action: string,
    reason: string,
    diff: { before?: Record<string, unknown>; after?: Record<string, unknown> },
  ) {
    await this.audit.record({
      ...AuditService.fromRequest(req),
      action,
      targetType: 'audience_segment',
      targetId: key,
      ...diff,
      reason,
    });
  }
}
