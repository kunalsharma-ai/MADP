import { Body, Controller, ForbiddenException, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import {
  QualityDecision,
  QualityFixCreate,
  QualityGoalPut,
  QualityMembersQuery,
  QualityOverviewQuery,
  QualityPanelQuery,
  QualityReminderDraft,
  QualityRuleCreate,
  type BrandSelection,
} from '@madp/contracts';
import type { Request } from 'express';
import { BrandScoped, CurrentBrand, RequirePermissions } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AuditService } from '../audit/audit.service.js';
import { AudienceService } from '../audience/audience.service.js';
import { PanelDirectory } from '../panels/panel-directory.js';
import { QualityService } from './quality.service.js';

/**
 * The quality center's score, advice, members, duplicates, goals, sentence rules and previewed fixes (screen 8).
 * Rules and fixes are drafts until a second admin approves them; reminders are automation drafts.
 */
@Controller('verification')
export class QualityController {
  constructor(
    private readonly panelDirectory: PanelDirectory,
    private readonly quality: QualityService,
    private readonly audience: AudienceService,
    private readonly audit: AuditService,
  ) {}

  /** Opening the full page (every panel, no segment) also saves today's numbers for the 30-day trend. */
  @RequirePermissions('verification.read')
  @BrandScoped({ allowAll: true })
  @Get('overview')
  overview(@Query(new ZodPipe(QualityOverviewQuery)) q: QualityOverviewQuery, @CurrentBrand() brand: BrandSelection) {
    return this.quality.overview(this.audience.defaultMode(), this.panelDirectory.forBrand(brand, q.panel), {
      segment: q.segment,
      record: !q.panel && !q.segment,
    });
  }

  @RequirePermissions('verification.read')
  @Get('team')
  team() {
    return this.quality.team().then((admins) => ({ admins }));
  }

  @RequirePermissions('verification.read', 'panellists.read')
  @BrandScoped({ allowAll: true })
  @Get('members')
  members(@Query(new ZodPipe(QualityMembersQuery)) q: QualityMembersQuery, @CurrentBrand() brand: BrandSelection) {
    this.panelDirectory.forBrand(brand, q.panel);
    return this.quality.members(this.audience.defaultMode(), q);
  }

  /** One member's trust card. Personal data, so it is audited. */
  @RequirePermissions('verification.read', 'panellists.read')
  @BrandScoped({ allowAll: true })
  @Get('member/:personId')
  async member(
    @Param('personId', new ParseUUIDPipe()) personId: string,
    @Query(new ZodPipe(QualityPanelQuery)) q: QualityPanelQuery,
    @CurrentBrand() brand: BrandSelection,
    @Req() req: Request,
  ) {
    this.panelDirectory.forBrand(brand, q.panel);
    const out = await this.quality.member(this.audience.defaultMode(), q.panel, personId);
    const a = actor(req);
    await this.audit.record({
      ...AuditService.fromRequest(req),
      actorId: a.id,
      panel: q.panel,
      action: 'verification.member.read',
      targetType: 'master_person',
      targetId: personId,
      metadata: { trust: out.trust, failing: out.failing.length },
    });
    return out;
  }

  @RequirePermissions('verification.read', 'panellists.read')
  @BrandScoped({ allowAll: true })
  @Get('duplicates')
  duplicates(@Query(new ZodPipe(QualityPanelQuery)) q: QualityPanelQuery, @CurrentBrand() brand: BrandSelection) {
    this.panelDirectory.forBrand(brand, q.panel);
    return this.quality.duplicates(this.audience.defaultMode(), q.panel);
  }

  @RequirePermissions('verification.review')
  @BrandScoped({ allowAll: true })
  @Put('goals')
  goal(@Body(new ZodPipe(QualityGoalPut)) b: QualityGoalPut, @CurrentBrand() brand: BrandSelection, @Req() req: Request) {
    this.panelDirectory.forBrand(brand, b.panel);
    return this.quality.setGoal(this.audience.defaultMode(), b, actor(req));
  }

  @RequirePermissions('verification.review')
  @BrandScoped({ allowAll: true })
  @Post('rules')
  rule(@Body(new ZodPipe(QualityRuleCreate)) b: QualityRuleCreate, @CurrentBrand() brand: BrandSelection, @Req() req: Request) {
    if (b.panel !== '*') this.panelDirectory.forBrand(brand, b.panel);
    return this.quality.createRule(this.audience.defaultMode(), b, actor(req));
  }

  /** Four eyes: whoever drafted the rule cannot decide it. */
  @RequirePermissions('verification.review')
  @BrandScoped({ allowAll: true })
  @Post('rules/:id/decision')
  @HttpCode(200)
  decideRule(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(QualityDecision)) b: QualityDecision,
    @CurrentBrand() brand: BrandSelection,
    @Req() req: Request,
  ) {
    return this.quality.decideRule(id, b.decision, actor(req), this.panelDirectory.forBrand(brand));
  }

  /** What a fix would change. Changes nothing. */
  @RequirePermissions('verification.review')
  @BrandScoped({ allowAll: true })
  @Post('fixes/preview')
  @HttpCode(200)
  preview(@Body(new ZodPipe(QualityFixCreate)) b: QualityFixCreate, @CurrentBrand() brand: BrandSelection) {
    this.panelDirectory.forBrand(brand, b.panel);
    return this.quality.previewFix(this.audience.defaultMode(), b);
  }

  @RequirePermissions('verification.review')
  @BrandScoped({ allowAll: true })
  @Post('fixes')
  fix(@Body(new ZodPipe(QualityFixCreate)) b: QualityFixCreate, @CurrentBrand() brand: BrandSelection, @Req() req: Request) {
    this.panelDirectory.forBrand(brand, b.panel);
    return this.quality.createFix(this.audience.defaultMode(), b, actor(req));
  }

  /** Four eyes: whoever drafted the fix cannot approve it. Approval changes MADP's copy only, never the panel. */
  @RequirePermissions('verification.review')
  @BrandScoped({ allowAll: true })
  @Post('fixes/:id/decision')
  @HttpCode(200)
  decideFix(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(QualityDecision)) b: QualityDecision,
    @CurrentBrand() brand: BrandSelection,
    @Req() req: Request,
  ) {
    return this.quality.decideFix(id, b.decision, actor(req), this.panelDirectory.forBrand(brand));
  }

  @RequirePermissions('communications.manage')
  @BrandScoped({ allowAll: true })
  @Post('reminder-draft')
  reminder(@Body(new ZodPipe(QualityReminderDraft)) b: QualityReminderDraft, @CurrentBrand() brand: BrandSelection, @Req() req: Request) {
    this.panelDirectory.forBrand(brand, b.panel);
    return this.quality.reminderDraft(this.audience.defaultMode(), b.panel, actor(req));
  }
}

function actor(req: Request) {
  const a = AuditService.fromRequest(req);
  if (!a.actorId) throw new ForbiddenException();
  return { id: a.actorId, ip: a.ip ?? null };
}
