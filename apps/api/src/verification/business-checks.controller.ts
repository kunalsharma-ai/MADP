import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import { BusinessDecision, BusinessRecheck, type BrandSelection } from '@madp/contracts';
import type { Request } from 'express';
import { BrandScoped, CurrentBrand, RequirePermissions } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AuditService } from '../audit/audit.service.js';
import { PanelDirectory } from '../panels/panel-directory.js';
import { BusinessChecks } from './business-checks.service.js';

/**
 * Business website and company check on the Panellist directory member page (T2O and MFR). Reading needs the same
 * permission as the member's profile answers; checking again and deciding need verification.review in that brand.
 */
@Controller('business-checks')
export class BusinessChecksController {
  constructor(
    private readonly checks: BusinessChecks,
    private readonly panelDirectory: PanelDirectory,
  ) {}

  @RequirePermissions('panellists.read')
  @Get('person/:id')
  forPerson(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.checks.forPerson(id);
  }

  @RequirePermissions('verification.review')
  @BrandScoped({ allowAll: true })
  @Post('person/:id/recheck')
  @HttpCode(200)
  recheck(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(BusinessRecheck)) b: BusinessRecheck,
    @CurrentBrand() brand: BrandSelection,
    @Req() req: Request,
  ) {
    this.panelDirectory.forBrand(brand, b.panel);
    return this.checks.recheck(id, b.panel, actor(req));
  }

  @RequirePermissions('verification.review')
  @BrandScoped({ allowAll: true })
  @Post('person/:id/decision')
  @HttpCode(200)
  decide(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(BusinessDecision)) b: BusinessDecision,
    @CurrentBrand() brand: BrandSelection,
    @Req() req: Request,
  ) {
    this.panelDirectory.forBrand(brand, b.panel);
    return this.checks.decide(id, b.panel, b.decision, b.reason, actor(req));
  }
}

function actor(req: Request) {
  const a = AuditService.fromRequest(req);
  if (!a.actorId) throw new ForbiddenException();
  return { ...a, actorId: a.actorId };
}
