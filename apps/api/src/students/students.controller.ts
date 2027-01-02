import { Body, Controller, ForbiddenException, Get, HttpCode, Post, Put, Query, Req } from '@nestjs/common';
import {
  StudentListQuery,
  StudentQuestionUpdate,
  StudentSwitch,
  StudentsQuery,
  StudentTypedDecision,
  type BrandSelection,
  type PanelCode,
  type StudentSetupView,
  type StudentTypedView,
} from '@madp/contracts';
import type { Request } from 'express';
import { hasOn } from '../auth/access.js';
import type { Principal } from '../auth/auth.types.js';
import { BrandScoped, CurrentBrand, CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { PanelDirectory } from '../panels/panel-directory.js';
import { StudentsService } from './students.service.js';

const actor = (p: Principal, req: Request) => ({ id: p.id, ip: req.ip ?? null });

/** Students: the list, the switch and wording of the student questions, and what members typed under Other. */
@Controller('students')
@BrandScoped({ allowAll: true })
export class StudentsController {
  constructor(
    private readonly students: StudentsService,
    private readonly directory: PanelDirectory,
  ) {}

  private panels(b: BrandSelection): PanelCode[] {
    return b === 'all' ? this.directory.all().map((p) => p.code) : [b];
  }

  /** A change names its panels itself; each must be open to this admin and inside the picked brand. */
  private within(b: BrandSelection, asked: PanelCode[], p: Principal, permission: 'qb.publish' | 'qb.edit') {
    const may = this.panels(b);
    if (asked.some((x) => !may.includes(x) || !hasOn(p, x, [permission])))
      throw new ForbiddenException('Not permitted on this brand');
  }

  @RequirePermissions('members.read')
  @Get()
  list(
    @Query(new ZodPipe(StudentsQuery)) q: StudentsQuery,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.students.list(this.panels(b), q, {
      ...actor(p, req),
      pii: hasOn(p, b, ['panellists.pii.read']),
    });
  }

  /** Numbers only: no names, so it is not audited as a read of personal data. */
  @RequirePermissions('members.read')
  @Get('summary')
  summary(@CurrentBrand() b: BrandSelection) {
    return this.students.summary(this.panels(b));
  }

  @RequirePermissions('members.read')
  @Get('setup')
  async setup(
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ): Promise<StudentSetupView> {
    return {
      panels: await this.students.setup(this.panels(b), p.id),
      canFlip: hasOn(p, b, ['qb.publish']),
      canEdit: hasOn(p, b, ['qb.edit']),
    };
  }

  @RequirePermissions('qb.publish')
  @Put('switch')
  async flip(
    @Body(new ZodPipe(StudentSwitch)) body: StudentSwitch,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    this.within(b, body.panels, p, 'qb.publish');
    return { panels: await this.students.flip(body, actor(p, req)) };
  }

  @RequirePermissions('qb.edit')
  @Put('questions')
  async change(
    @Body(new ZodPipe(StudentQuestionUpdate)) body: StudentQuestionUpdate,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    this.within(b, body.panels, p, 'qb.edit');
    return { panels: await this.students.change(body, actor(p, req)) };
  }

  /** Texts and how many members wrote each, never who: no personal data. */
  @RequirePermissions('members.read')
  @Get('typed')
  async typed(
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ): Promise<StudentTypedView> {
    return { ...(await this.students.typed(this.panels(b), p.id)), canDecide: hasOn(p, b, ['qb.edit']) };
  }

  @RequirePermissions('members.read')
  @Get('list')
  options(
    @Query(new ZodPipe(StudentListQuery)) q: StudentListQuery,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    if (!this.panels(b).includes(q.panel)) throw new ForbiddenException('Not permitted on this brand');
    return this.students.options(q, p.id);
  }

  @RequirePermissions('qb.edit')
  @Post('typed')
  @HttpCode(200)
  decide(
    @Body(new ZodPipe(StudentTypedDecision)) body: StudentTypedDecision,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    this.within(b, [body.panel], p, 'qb.edit');
    // Also on the other panels: those this admin may edit, whichever brand is picked at the top.
    const others = this.directory
      .all()
      .map((x) => x.code)
      .filter((x) => x !== body.panel && hasOn(p, x, ['qb.edit']));
    return this.students.decide(body, others, actor(p, req));
  }
}
