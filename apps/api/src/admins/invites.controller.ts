import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { InviteAccept, InviteLookup } from '@madp/contracts';
import type { Request } from 'express';
import type { z } from 'zod';
import { Public } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { InvitesService } from './invites.service.js';

/** The set-password page of an invitation. Public: the link is the proof. */
@Controller('invite')
export class InvitesController {
  constructor(private readonly invites: InvitesService) {}

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('look')
  @HttpCode(200)
  look(@Body(new ZodPipe(InviteLookup)) body: z.infer<typeof InviteLookup>) {
    return this.invites.look(body.token);
  }

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('accept')
  @HttpCode(200)
  accept(@Body(new ZodPipe(InviteAccept)) body: InviteAccept, @Req() req: Request) {
    return this.invites.accept(body, req.ip ?? null, String(req.headers['user-agent'] ?? '') || null);
  }
}
