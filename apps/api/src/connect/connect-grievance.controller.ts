import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ConnectGrievanceAnswer,
  ConnectGrievanceList,
  ConnectTicket,
  unfilledMessage,
  unfilledPlaceholders,
  type BrandSelection,
  type ConnectGrievance,
} from '@madp/contracts';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service.js';
import type { Principal } from '../auth/auth.types.js';
import { BrandScoped, CurrentBrand, CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { Connect } from './connect.service.js';

const Ticket = new ZodPipe(ConnectTicket);

/**
 * Complaints members send to the Grievance Officer in SampConnect (asked for by Kunal on 29 Dec 2026), for one panel or
 * all of them together. The first answer acknowledges a complaint. MADP keeps no copy of the words, and the audit log
 * says who looked and answered, never what was written.
 */
@Controller('connect/grievances')
@BrandScoped({ allowAll: true })
export class ConnectGrievanceController {
  constructor(
    private readonly connect: Connect,
    private readonly audit: AuditService,
  ) {}

  private log(req: Request, action: string, g?: ConnectGrievance, extra: object = {}) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action: `connect.grievance.${action}`,
      targetType: 'connect_grievance',
      panel: g?.panel,
      targetId: g?.ticket,
      ...extra,
    });
  }

  /** The complaint, when its panel is the one the admin works in. */
  private async find(ticket: string, brand: BrandSelection, actor: string): Promise<ConnectGrievance> {
    const g = await this.connect.openGrievance(actor, ticket);
    if (![...this.connect.supportPanels(brand).values()].includes(g.panel))
      throw new ForbiddenException('This complaint belongs to another panel');
    return g;
  }

  @RequirePermissions('connect.moderate')
  @Get()
  async list(
    @Query(new ZodPipe(ConnectGrievanceList)) q: ConnectGrievanceList,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.connect.grievances(p.id, b, q);
    await this.log(req, 'list', undefined, {
      panel: b === 'all' ? undefined : b,
      metadata: { state: q.state, search: Boolean(q.q), page: q.page },
    });
    return r;
  }

  @RequirePermissions('connect.moderate')
  @Get(':ticket')
  async open(
    @Param('ticket', Ticket) ticket: string,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const g = await this.find(ticket, b, p.id);
    await this.log(req, 'view', g);
    return g;
  }

  @RequirePermissions('connect.moderate')
  @Post(':ticket/answers')
  @HttpCode(200)
  async answer(
    @Param('ticket', Ticket) ticket: string,
    @Body(new ZodPipe(ConnectGrievanceAnswer)) body: ConnectGrievanceAnswer,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const left = unfilledPlaceholders(body.text);
    if (left.length) throw new UnprocessableEntityException(unfilledMessage(left));
    await this.find(ticket, b, p.id);
    const g = await this.connect.answerGrievance(p.id, ticket, body);
    await this.log(req, body.resolve ? 'resolve' : 'answer', g, { metadata: { length: body.text.length } });
    return g;
  }
}
