import { Body, Controller, Get, HttpCode, Post, Put, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { LoginRequest, Look, PasswordChange } from '@madp/contracts';
import type { Request } from 'express';
import { AuthService } from './auth.service.js';
import { AllowMfaSetupScope, CurrentPrincipal, Public } from './decorators.js';
import type { Principal } from './auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  login(@Body(new ZodPipe(LoginRequest)) body: LoginRequest, @Req() req: Request) {
    return this.auth.login(body, req.ip ?? null, String(req.headers['user-agent'] ?? '') || null);
  }

  @AllowMfaSetupScope()
  @Post('logout')
  @HttpCode(204)
  async logout(@CurrentPrincipal() p: Principal, @Req() req: Request) {
    await this.auth.logout(p, req.ip ?? null);
  }

  @AllowMfaSetupScope()
  @Get('me')
  me(@CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.auth.me(p, String(req.headers['x-madp-screen'] ?? '').slice(0, 300) || undefined);
  }

  @AllowMfaSetupScope()
  @Post('mfa/setup')
  @HttpCode(200)
  beginMfa(@CurrentPrincipal() p: Principal) {
    return this.auth.beginMfa(p);
  }

  @AllowMfaSetupScope()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('mfa/confirm')
  @HttpCode(200)
  confirmMfa(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodPipe(z.object({ code: z.string().regex(/^\d{6}$/) }))) body: { code: string },
    @Req() req: Request,
  ) {
    return this.auth.confirmMfa(p, body.code, req.ip ?? null);
  }

  /** Issue #94: change your own password (needs the current one). */
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('password')
  @HttpCode(204)
  async changePassword(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodPipe(PasswordChange)) body: PasswordChange,
    @Req() req: Request,
  ) {
    await this.auth.changePassword(p, body.currentPassword, body.newPassword, req.ip ?? null);
  }

  /** Light or dark and the colour theme, for yourself. */
  @Put('look')
  @HttpCode(204)
  async look(@CurrentPrincipal() p: Principal, @Body(new ZodPipe(Look)) body: Look) {
    await this.auth.setLook(p, body);
  }

  /** The welcome intro was watched or skipped: don't play it by itself again. */
  @Post('intro-seen')
  @HttpCode(204)
  async introSeen(@CurrentPrincipal() p: Principal) {
    await this.auth.introSeen(p);
  }
}
