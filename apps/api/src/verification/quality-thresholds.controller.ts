import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  QualityThresholdDecision,
  QualityThresholdDraft,
  QualityThresholdQuery,
  type BrandSelection,
} from '@madp/contracts';
import type { Request } from 'express';
import { BrandScoped, CurrentBrand, CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AuditService } from '../audit/audit.service.js';
import { AudienceService } from '../audience/audience.service.js';
import { PanelDirectory } from '../panels/panel-directory.js';
import { QualityThresholdsService } from './quality-thresholds.service.js';

/**
 * Quality thresholds per panel (console: Quality thresholds). Drafts need a reason; a second admin approves or rejects.
 * Nothing here reads personal data.
 */
@Controller('quality-thresholds')
export class QualityThresholdsController {
  constructor(
    private readonly panelDirectory: PanelDirectory,
    private readonly thresholds: QualityThresholdsService,
    private readonly audience: AudienceService,
  ) {}

  @RequirePermissions('members.read')
  @BrandScoped({ allowAll: true })
  @Get()
  view(
    @Query(new ZodPipe(QualityThresholdQuery)) q: QualityThresholdQuery,
    @CurrentBrand() brand: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    this.panelDirectory.forBrand(brand, q.panel);
    return this.thresholds.view(this.audience.defaultMode(), q.panel, p.id);
  }

  /** Just the numbers that apply now, for the Quality page, the member page and the new-survey form. */
  @RequirePermissions('members.read')
  @BrandScoped({ allowAll: true })
  @Get('effective')
  async effective(
    @Query(new ZodPipe(QualityThresholdQuery)) q: QualityThresholdQuery,
    @CurrentBrand() brand: BrandSelection,
  ) {
    this.panelDirectory.forBrand(brand, q.panel);
    const e = await this.thresholds.effective(this.audience.defaultMode(), q.panel);
    return { panel: q.panel, ...e };
  }

  @RequirePermissions('quality.manage')
  @BrandScoped({ allowAll: true })
  @Post()
  draft(
    @Body(new ZodPipe(QualityThresholdDraft)) b: QualityThresholdDraft,
    @CurrentBrand() brand: BrandSelection,
    @Req() req: Request,
  ) {
    this.panelDirectory.forBrand(brand, b.panel);
    return this.thresholds.draft(this.audience.defaultMode(), b, actor(req));
  }

  /** Four eyes: whoever drafted the change cannot decide it. */
  @RequirePermissions('quality.manage')
  @BrandScoped({ allowAll: true })
  @Post(':id/decision')
  @HttpCode(200)
  decide(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(QualityThresholdDecision)) b: QualityThresholdDecision,
    @CurrentBrand() brand: BrandSelection,
    @Req() req: Request,
  ) {
    return this.thresholds.decide(id, b.decision, b.note, actor(req), this.panelDirectory.forBrand(brand));
  }

  /** Send the approved panel numbers again (after the panel added the capability, or was down). */
  @RequirePermissions('quality.manage')
  @BrandScoped({ allowAll: true })
  @Post('resend')
  @HttpCode(200)
  resend(
    @Query(new ZodPipe(QualityThresholdQuery)) q: QualityThresholdQuery,
    @CurrentBrand() brand: BrandSelection,
    @Req() req: Request,
  ) {
    this.panelDirectory.forBrand(brand, q.panel);
    return this.thresholds.resend(this.audience.defaultMode(), q.panel, actor(req));
  }
}

function actor(req: Request) {
  const a = AuditService.fromRequest(req);
  if (!a.actorId) throw new ForbiddenException();
  return { id: a.actorId, ip: a.ip ?? null };
}
