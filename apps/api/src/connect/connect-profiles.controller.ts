import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import {
  ConnectAttributeSave,
  ConnectBadgeSave,
  ConnectOptionId,
  ConnectProfileSwitches,
  ConnectTitleCheckId,
  ConnectTitleDecision,
  type ConnectProfileOptions,
} from '@madp/contracts';
import type { Request } from 'express';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { Principal } from '../auth/auth.types.js';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { Connect } from './connect.service.js';

const Id = new ZodPipe(ConnectOptionId);

/**
 * What members can say about themselves on SampConnect: the attributes, the status badges and the titles they ask to
 * have checked. SampConnect keeps the lists; MADP is the only place they are changed. One item per call, on the list as
 * it is now, so two admins never undo each other's work.
 */
@Controller('connect/profiles')
export class ConnectProfilesController {
  constructor(
    private readonly connect: Connect,
    private readonly audit: AuditService,
  ) {}

  private log(req: Request, action: string, extra: Partial<Parameters<AuditService['record']>[0]>) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action: `connect.profiles.${action}`,
      targetType: 'connect_profiles',
      ...extra,
    });
  }

  @RequirePermissions('connect.read')
  @Get()
  options(@CurrentPrincipal() p: Principal) {
    return this.connect.profileOptions(p.id);
  }

  @RequirePermissions('connect.manage')
  @Patch('switches')
  async switches(
    @Body(new ZodPipe(ConnectProfileSwitches)) b: z.output<typeof ConnectProfileSwitches>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { reason, ...patch } = b;
    const was = await this.connect.profileOptions(p.id);
    await this.connect.saveProfileOptions(p.id, patch);
    await this.log(req, 'switches', {
      before: Object.fromEntries(Object.keys(patch).map((k) => [k, was[k as keyof typeof patch]])),
      after: patch,
      reason,
    });
    return {};
  }

  @RequirePermissions('connect.manage')
  @Put('attributes/:id')
  attribute(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(ConnectAttributeSave)) b: z.output<typeof ConnectAttributeSave>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.put('attributes', id, b, p, req);
  }

  @RequirePermissions('connect.manage')
  @Put('badges/:id')
  badge(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(ConnectBadgeSave)) b: z.output<typeof ConnectBadgeSave>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.put('badges', id, b, p, req);
  }

  private async put<K extends 'attributes' | 'badges'>(
    list: K,
    id: string,
    b: { add: boolean; reason: string; label: string },
    p: Principal,
    req: Request,
  ) {
    const { add, reason, ...values } = b;
    const now: { id: string; label: string }[] = (await this.connect.profileOptions(p.id))[list];
    const had = now.find((x) => x.id === id);
    if (add && had) throw new ConflictException(`“${had.label}” is on the list already`);
    if (!add && !had) throw new NotFoundException('Not on the list any more. Load the page again.');
    if (now.some((x) => x.id !== id && x.label.toLowerCase() === values.label.toLowerCase()))
      throw new ConflictException(`“${values.label}” is on the list already`);
    const item = { ...values, id };
    const next = had ? now.map((x) => (x.id === id ? item : x)) : [...now, item];
    await this.connect.saveProfileOptions(p.id, { [list]: next } as Partial<ConnectProfileOptions>);
    await this.log(req, list === 'badges' ? 'badge' : 'attribute', {
      targetId: id,
      before: had ?? null,
      after: item,
      reason,
    });
    return {};
  }

  @RequirePermissions('connect.manage')
  @Get('checks')
  async checks(@CurrentPrincipal() p: Principal, @Req() req: Request) {
    const r = await this.connect.titleChecks(p.id);
    await this.log(req, 'checks', { metadata: { shown: r.items.length } });
    return r;
  }

  @RequirePermissions('connect.manage')
  @Post('checks/:id')
  @HttpCode(200)
  async decide(
    @Param('id', new ZodPipe(ConnectTitleCheckId)) id: string,
    @Body(new ZodPipe(ConnectTitleDecision)) b: ConnectTitleDecision,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    await this.connect.decideTitle(p.id, id, { verified: b.verified, note: b.note || undefined });
    await this.log(req, b.verified ? 'title_verified' : 'title_refused', { targetId: id, reason: b.reason });
    return {};
  }
}
