import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Req } from '@nestjs/common';
import { CrId, CrLineSave, CrLineSwitch } from '@madp/contracts';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service.js';
import type { Principal } from '../auth/auth.types.js';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { ConnectReady } from './connect-ready.service.js';

const Id = new ZodPipe(CrId);
const Line = new ZodPipe(CrLineSave);

/** The ready-made messages of SampConnect: greetings of a request, and the lines people pick in every chat. */
@Controller('connect/ready-messages')
export class ConnectReadyController {
  constructor(
    private readonly ready: ConnectReady,
    private readonly audit: AuditService,
  ) {}

  private log(req: Request, action: string, targetId: string, after?: object) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action: `connect.ready.${action}`,
      targetType: 'connect_ready_line',
      targetId,
      after,
    });
  }

  @RequirePermissions('connect.read')
  @Get()
  list(@CurrentPrincipal() p: Principal) {
    return this.ready.list(p.id);
  }
  @RequirePermissions('connect.manage')
  @Post()
  @HttpCode(200)
  async add(@Body(Line) b: CrLineSave, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    const r = await this.ready.save(p.id, null, b);
    await this.log(req, 'added', r.id, b);
    return r;
  }
  @RequirePermissions('connect.manage')
  @Put(':id')
  async edit(
    @Param('id', Id) id: string,
    @Body(Line) b: CrLineSave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.ready.save(p.id, id, b);
    await this.log(req, 'changed', id, b);
    return r;
  }
  @RequirePermissions('connect.manage')
  @Patch(':id')
  async switch(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(CrLineSwitch)) b: CrLineSwitch,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.ready.switch(p.id, id, b.on);
    await this.log(req, 'switched', id, b);
    return r;
  }
  @RequirePermissions('connect.manage')
  @Delete(':id')
  async remove(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    await this.ready.remove(p.id, id);
    await this.log(req, 'removed', id);
    return {};
  }
}
