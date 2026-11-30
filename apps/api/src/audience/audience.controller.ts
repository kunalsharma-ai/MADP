import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';
import { SegmentDirectory } from '../segments/segment-directory.js';
import {
  CountsRequest,
  DataMode,
  GeoRequest,
  SavedAudienceCreate,
  type SavedAudienceInfo,
} from '@madp/contracts';
import { adminUsers, savedAudiences } from '../db/schema.js';
import { AudienceService } from './audience.service.js';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { AuditService } from '../audit/audit.service.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { Database } from '../db/database.js';

@Controller('audience')
export class AudienceController {
  constructor(
    private readonly audience: AudienceService,
    private readonly database: Database,
    private readonly audit: AuditService,
    private readonly segments: SegmentDirectory,
  ) {}

  @RequirePermissions('audience.counts.read')
  @Post('counts')
  @HttpCode(200)
  async counts(
    @Body(new ZodPipe(CountsRequest)) body: CountsRequest,
    @CurrentPrincipal() p: Principal,
    @Query('mode', new ZodPipe(DataMode.optional())) mode?: DataMode,
  ) {
    const result = await this.audience.counts(body, mode, undefined, p);
    // Purpose-limited access: every count that used a special-category attribute is audited.
    const sensitive = result.attributeFilters?.filter((a) => a.sensitivity === 'special_category') ?? [];
    if (sensitive.length) {
      await this.audit.record({
        actorId: p.id,
        actorType: 'admin',
        action: 'audience.sensitive_filter_used',
        targetType: 'attribute',
        targetId: sensitive.map((a) => a.key).join(','),
        metadata: {
          dataMode: result.dataMode,
          uniquePeople: result.uniquePeople,
          purpose: body.purpose ?? null,
        },
      });
    }
    return result;
  }

  /** Geography explorer (screens 2 and 3): country, state or province, city. */
  @RequirePermissions('audience.counts.read')
  @Post('geo')
  @HttpCode(200)
  async geo(@Body(new ZodPipe(GeoRequest)) body: GeoRequest, @CurrentPrincipal() p: Principal) {
    const r = await this.audience.geo(body, undefined, p);
    await this.auditSensitive(
      p,
      r.attributeFilters as { key: string; sensitivity: string }[],
      r.dataMode,
      r.uniquePeople,
      body.purpose,
      'geo',
    );
    return r;
  }

  /** Panel and category overlap (screen 4). */
  @RequirePermissions('audience.counts.read')
  @Post('overlap')
  @HttpCode(200)
  async overlap(@Body(new ZodPipe(CountsRequest)) body: CountsRequest, @CurrentPrincipal() p: Principal) {
    const r = await this.audience.overlap(body, undefined, p);
    await this.auditSensitive(
      p,
      r.attributeFilters as { key: string; sensitivity: string }[],
      r.dataMode,
      r.uniquePeople,
      body.purpose,
      'overlap',
    );
    return r;
  }

  private async auditSensitive(
    p: Principal,
    filters: { key: string; sensitivity: string }[],
    dataMode: string,
    uniquePeople: number,
    purpose: string | undefined,
    view: string,
  ) {
    const sensitive = filters.filter((a) => a.sensitivity === 'special_category');
    if (!sensitive.length) return;
    await this.audit.record({
      actorId: p.id,
      actorType: 'admin',
      action: 'audience.sensitive_filter_used',
      targetType: 'attribute',
      targetId: sensitive.map((a) => a.key).join(','),
      metadata: { dataMode, uniquePeople, purpose: purpose ?? null, view },
    });
  }

  /** Canonical attribute catalogue (Supply360 sees only an authorised subset later; M6). */
  @RequirePermissions('questions.read')
  @Get('attributes')
  async attributes() {
    const rows = await this.database.db.query.attributeDefinitions.findMany({
      orderBy: (a, { asc }) => [asc(a.key)],
    });
    return {
      categories: this.segments.keys().map((c) => ({ key: c, label: this.segments.label(c) })),
      attributes: rows,
    };
  }

  /** Searches saved on the explorer, newest first: filters and the count when saved, never people. */
  @RequirePermissions('audience.counts.read')
  @Get('saved')
  async saved(@CurrentPrincipal() p: Principal): Promise<{ items: SavedAudienceInfo[] }> {
    const rows = await this.database.db
      .select({ s: savedAudiences, by: adminUsers.displayName })
      .from(savedAudiences)
      .leftJoin(adminUsers, eq(adminUsers.id, savedAudiences.createdBy))
      .orderBy(desc(savedAudiences.createdAt))
      .limit(100);
    return {
      items: rows.map(({ s, by }) => ({
        id: s.id,
        name: s.name,
        filters: CountsRequest.parse(s.filters),
        people: s.people,
        createdBy: s.createdBy,
        createdByName: by,
        createdAt: s.createdAt.toISOString(),
        mine: s.createdBy === p.id,
      })),
    };
  }

  @RequirePermissions('audience.counts.read')
  @Post('saved')
  @HttpCode(201)
  async save(
    @Body(new ZodPipe(SavedAudienceCreate)) body: SavedAudienceCreate,
    @CurrentPrincipal() p: Principal,
  ) {
    const [row] = await this.database.db
      .insert(savedAudiences)
      .values({ name: body.name, filters: body.filters, people: body.people ?? null, createdBy: p.id })
      .returning();
    await this.audit.record({
      actorId: p.id,
      actorType: 'admin',
      action: 'audience.saved',
      targetType: 'saved_audience',
      targetId: row!.id,
      metadata: { name: body.name, filters: body.filters },
    });
    return { id: row!.id };
  }

  /** The author, or a Super Admin on every brand, removes a saved search. */
  @RequirePermissions('audience.counts.read')
  @Delete('saved/:id')
  @HttpCode(200)
  async unsave(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() p: Principal) {
    const row = await this.database.db.query.savedAudiences.findFirst({ where: eq(savedAudiences.id, id) });
    if (!row) throw new NotFoundException('Saved search not found');
    const superAdmin = p.grants.some((g) => g.role === 'super_admin' && g.brands === null);
    if (row.createdBy !== p.id && !superAdmin)
      throw new ForbiddenException('Only the admin who saved it, or a Super Admin, can remove it');
    await this.database.db.delete(savedAudiences).where(eq(savedAudiences.id, id));
    await this.audit.record({
      actorId: p.id,
      actorType: 'admin',
      action: 'audience.unsaved',
      targetType: 'saved_audience',
      targetId: id,
      metadata: { name: row.name },
    });
    return { ok: true };
  }
}
