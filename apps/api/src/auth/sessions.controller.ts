import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  NotFoundException,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { and, desc, eq, isNull, ne, notInArray, or } from 'drizzle-orm';
import {
  SessionPolicyUpdate,
  SessionRevoke,
  type AdminSessionRow,
  type SessionPolicy,
} from '@madp/contracts';
import type { Request } from 'express';
import { CurrentPrincipal, RequirePermissions } from './decorators.js';
import type { Principal } from './auth.types.js';
import { AuthService } from './auth.service.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { Database } from '../db/database.js';
import { adminSessions, adminUsers, sessionPolicy } from '../db/schema.js';
import { AuditService } from '../audit/audit.service.js';

/**
 * Console sign-in policy and open sessions. Only a Super Admin of every brand may read or change them; every change
 * and every sign-out is audited with its reason.
 */
@Controller('security')
export class SessionsController {
  constructor(
    private readonly auth: AuthService,
    private readonly database: Database,
    private readonly audit: AuditService,
  ) {}

  private only(p: Principal) {
    if (!p.grants.some((g) => g.role === 'super_admin' && g.brands === null))
      throw new ForbiddenException('Only a Super Admin of every brand can change sign-in settings');
  }

  @RequirePermissions('admins.manage')
  @Get('session-policy')
  async policy(@CurrentPrincipal() p: Principal): Promise<SessionPolicy> {
    this.only(p);
    const row = await this.database.db.query.sessionPolicy.findFirst({
      where: eq(sessionPolicy.id, 'console'),
    });
    const limits = await this.auth.sessionLimits();
    const by = row?.updatedBy
      ? await this.database.db.query.adminUsers.findFirst({ where: eq(adminUsers.id, row.updatedBy) })
      : null;
    const defaults = await this.auth.defaultLimits();
    return {
      idleMinutes: limits.idle,
      lifetimeMinutes: limits.lifetime,
      defaults,
      updatedAt: row?.updatedAt.toISOString() ?? null,
      updatedBy: by?.displayName ?? null,
    };
  }

  @RequirePermissions('admins.manage')
  @Put('session-policy')
  async setPolicy(
    @Body(new ZodPipe(SessionPolicyUpdate)) b: SessionPolicyUpdate,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ): Promise<SessionPolicy> {
    this.only(p);
    if (b.idleMinutes !== null && b.lifetimeMinutes !== null && b.idleMinutes > b.lifetimeMinutes)
      throw new BadRequestException('The idle time cannot be longer than the whole sign-in');
    const before = await this.auth.sessionLimits();
    const values = {
      idleMinutes: b.idleMinutes,
      lifetimeMinutes: b.lifetimeMinutes,
      updatedBy: p.id,
      updatedAt: new Date(),
    };
    await this.database.db
      .insert(sessionPolicy)
      .values({ id: 'console', ...values })
      .onConflictDoUpdate({ target: sessionPolicy.id, set: values });
    this.auth.forgetSessionLimits();
    await this.audit.record({
      actorId: p.id,
      actorType: 'admin',
      action: 'security.session_policy.updated',
      targetType: 'session_policy',
      targetId: 'console',
      metadata: {
        before: { idleMinutes: before.idle, lifetimeMinutes: before.lifetime },
        after: { idleMinutes: b.idleMinutes, lifetimeMinutes: b.lifetimeMinutes },
        reason: b.reason,
      },
      ip: req.ip ?? null,
    });
    return this.policy(p);
  }

  @RequirePermissions('admins.manage')
  @Get('sessions')
  async sessions(@CurrentPrincipal() p: Principal): Promise<AdminSessionRow[]> {
    this.only(p);
    const limits = await this.auth.sessionLimits();
    const rows = await this.database.db
      .select({
        id: adminSessions.id,
        adminId: adminSessions.adminId,
        email: adminUsers.email,
        displayName: adminUsers.displayName,
        createdAt: adminSessions.createdAt,
        lastSeenAt: adminSessions.lastSeenAt,
        ip: adminSessions.ip,
        userAgent: adminSessions.userAgent,
      })
      .from(adminSessions)
      .innerJoin(adminUsers, eq(adminUsers.id, adminSessions.adminId))
      .where(isNull(adminSessions.revokedAt))
      .orderBy(desc(adminSessions.lastSeenAt))
      .limit(200);
    const now = Date.now();
    return rows
      .filter(
        (r) =>
          (limits.idle === null || now - r.lastSeenAt.getTime() <= limits.idle * 60_000) &&
          (limits.lifetime === null || now - r.createdAt.getTime() <= limits.lifetime * 60_000),
      )
      .map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        lastSeenAt: r.lastSeenAt.toISOString(),
        current: r.id === p.sessionId,
      }));
  }

  /** Signs out one session, or everyone except the admin pressing the button and the Primary Super Admin. */
  @RequirePermissions('admins.manage')
  @Post('sessions/revoke')
  @HttpCode(200)
  async revoke(
    @Body(new ZodPipe(SessionRevoke)) b: SessionRevoke,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    this.only(p);
    const db = this.database.db;
    let ended: number;
    if ('sessionId' in b) {
      if (b.sessionId === p.sessionId) throw new ForbiddenException('Use Sign out to end your own session');
      const [owner] = await db
        .select({ id: adminUsers.id, isPrimary: adminUsers.isPrimary })
        .from(adminSessions)
        .innerJoin(adminUsers, eq(adminUsers.id, adminSessions.adminId))
        .where(eq(adminSessions.id, b.sessionId));
      if (owner?.isPrimary && owner.id !== p.id)
        throw new ForbiddenException('Nobody else can sign out the Primary Super Admin');
      const r = await db
        .update(adminSessions)
        .set({ revokedAt: new Date() })
        .where(and(eq(adminSessions.id, b.sessionId), isNull(adminSessions.revokedAt)))
        .returning({ id: adminSessions.id });
      if (!r.length) throw new NotFoundException('That session has already ended');
      ended = r.length;
    } else {
      const r = await db
        .update(adminSessions)
        .set({ revokedAt: new Date() })
        .where(
          and(
            isNull(adminSessions.revokedAt),
            ne(adminSessions.id, p.sessionId),
            // The Primary Super Admin stays signed in unless they press the button themselves.
            or(
              eq(adminSessions.adminId, p.id),
              notInArray(
                adminSessions.adminId,
                db.select({ id: adminUsers.id }).from(adminUsers).where(eq(adminUsers.isPrimary, true)),
              ),
            ),
          ),
        )
        .returning({ id: adminSessions.id });
      ended = r.length;
    }
    await this.audit.record({
      actorId: p.id,
      actorType: 'admin',
      action: 'security.sessions.revoked',
      targetType: 'admin_session',
      targetId: 'sessionId' in b ? b.sessionId : 'everyone',
      metadata: { ended, reason: b.reason },
      ip: req.ip ?? null,
    });
    return { ended };
  }
}
