import { Controller, Get, Query, Req } from '@nestjs/common';
import { SentMailKey, SentQuery } from '@madp/contracts';
import type { Request } from 'express';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { SentMails } from './sent-mails.service.js';

/** What a member was sent. The service checks the panel, teen and health rights of each member. */
@Controller('sent-mails')
export class SentMailsController {
  constructor(private readonly sent: SentMails) {}

  @RequirePermissions('communications.read')
  @Get()
  view(@Query(new ZodPipe(SentQuery)) q: SentQuery, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.sent.view(q, p, req.ip ?? null);
  }

  @RequirePermissions('communications.read')
  @Get('open')
  open(
    @Query(new ZodPipe(SentMailKey)) q: SentMailKey,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.sent.open(q.key, p, req.ip ?? null);
  }
}
