import { Body, Controller, Get, HttpCode, Post, Put, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import {
  ConnectAccessApply,
  ConnectAccessSave,
  ConnectExceptionEnd,
  ConnectExceptionQuery,
  ConnectExceptionSave,
  ConnectInvite,
  ConnectParentQuery,
  ParentAutoUpdate,
} from '@madp/contracts';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service.js';
import type { Principal } from '../auth/auth.types.js';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { hasOn } from '../auth/access.js';
import { ConnectParentInvites } from './connect-parents.service.js';
import { ConnectAccessControl, pack } from './connect-access.service.js';

const Discard = z.object({ version: z.number().int().min(0) });
const Before = z.object({ before: z.coerce.number().int().positive().optional() });
const Page = z.object({ page: z.coerce.number().int().min(1).max(100_000).default(1) });
export const problemOf = (panels: Record<string, string | null>) => {
  const bad = Object.entries(panels).filter(([, x]) => x);
  return bad.length ? bad.map(([k, x]) => `${k.toUpperCase()}: ${x}`).join(' · ') : null;
};

/** SampConnect Access & Eligibility Management. It covers all panels together, so it needs its rights on every brand. */
@Controller('connect/access')
export class ConnectAccessController {
  constructor(
    private readonly control: ConnectAccessControl,
    private readonly invites: ConnectParentInvites,
    private readonly audit: AuditService,
  ) {}
  private log(req: Request, action: string, extra: Partial<Parameters<AuditService['record']>[0]> = {}) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action: `connect.access.${action}`,
      targetType: 'connect_access',
      ...extra,
    });
  }

  @RequirePermissions('connect.read')
  @Get()
  view() {
    return this.control.view();
  }

  @RequirePermissions('connect.manage')
  @Put('draft')
  async save(
    @Body(new ZodPipe(ConnectAccessSave)) b: ConnectAccessSave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { before, after } = await this.control.save(b.access, b.version, p.id);
    await this.log(req, 'save', { before: pack(before), after: pack(after) });
    return {};
  }

  @RequirePermissions('connect.manage')
  @Post('discard')
  @HttpCode(200)
  async discard(@Body(new ZodPipe(Discard)) b: z.infer<typeof Discard>, @Req() req: Request) {
    const { before, after } = await this.control.discard(b.version);
    await this.log(req, 'discard', { before: pack(before), after: pack(after) });
    return {};
  }

  @RequirePermissions('connect.manage')
  @Post('apply')
  @HttpCode(200)
  async apply(
    @Body(new ZodPipe(ConnectAccessApply)) b: ConnectAccessApply,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { before, after, panels } = await this.control.apply(b.version, p.id, b.teens);
    await this.log(req, 'apply', {
      before: pack(before),
      after: pack(after),
      reason: b.reason,
      metadata: { panels, ...(b.teens ? { teensConfirmed: true } : {}) },
    });
    return { problem: problemOf(panels) };
  }

  @RequirePermissions('connect.read')
  @Get('members')
  async members(@Query(new ZodPipe(ConnectExceptionQuery)) q: ConnectExceptionQuery, @Req() req: Request) {
    const r = await this.control.members(q);
    await this.log(req, 'members', { metadata: { search: Boolean(q.q), page: q.page } });
    return r;
  }

  @RequirePermissions('connect.manage')
  @Post('members')
  @HttpCode(200)
  async setMembers(
    @Body(new ZodPipe(ConnectExceptionSave)) b: ConnectExceptionSave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { persons, unknown, panels } = await this.control.setMembers(b, p.id);
    await this.log(req, b.allow ? 'member_open' : 'member_close', {
      reason: b.reason,
      metadata: {
        people: persons.length,
        ids: persons.slice(0, 100),
        group: b.group,
        unknown: unknown.length,
      },
    });
    return { people: persons.length, unknown, problem: problemOf(panels) };
  }

  @RequirePermissions('connect.manage')
  @Post('members/reset')
  @HttpCode(200)
  async endMembers(
    @Body(new ZodPipe(ConnectExceptionEnd)) b: ConnectExceptionEnd,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { persons, panels } = await this.control.endMembers(b, p.id);
    await this.log(req, 'member_reset', {
      reason: b.reason,
      metadata: { people: persons.length, ids: persons.slice(0, 100), group: b.group },
    });
    return { people: persons.length, problem: problemOf(panels) };
  }

  @RequirePermissions('connect.read')
  @Get('history')
  history(@Query(new ZodPipe(Before)) q: z.infer<typeof Before>) {
    return this.control.history(q.before);
  }

  @RequirePermissions('connect.read')
  @Get('parents')
  async parents(@Query(new ZodPipe(ConnectParentQuery)) q: ConnectParentQuery, @Req() req: Request) {
    const r = await this.control.parents(q);
    await this.log(req, 'parents', { metadata: { state: q.state ?? null, page: q.page } });
    return r;
  }

  /** Teens whose parent has not answered about SampConnect yet, and the automation per panel. */
  @RequirePermissions('connect.read')
  @Get('invites')
  async inviteList(@CurrentPrincipal() p: Principal, @Req() req: Request) {
    const r = await this.invites.view(hasOn(p, 'all', ['panellists.pii.read']));
    await this.log(req, 'invites', { metadata: { rows: r.items.length, pii: r.namesShown } });
    return r;
  }

  @RequirePermissions('connect.manage')
  @Post('invites')
  @HttpCode(200)
  invite(
    @Body(new ZodPipe(ConnectInvite)) b: ConnectInvite,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.invites.ask(b, { id: p.id, ip: req.ip ?? null });
  }

  /** Whether MADP has the panel ask the parents of new teens by itself. */
  @RequirePermissions('connect.manage')
  @Put('invites/auto')
  auto(
    @Body(new ZodPipe(ParentAutoUpdate)) b: ParentAutoUpdate,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.invites.setAuto(b, { id: p.id, ip: req.ip ?? null });
  }

  @RequirePermissions('connect.read')
  @Get('country-checks')
  async checks(
    @Query(new ZodPipe(Page)) q: z.infer<typeof Page>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.control.countryChecks(p.id, q.page);
    await this.log(req, 'country_checks', { metadata: { page: q.page } });
    return r;
  }
}
