import { createHash, randomBytes } from 'node:crypto';
import { GoneException, Inject, Injectable, Logger } from '@nestjs/common';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import type { ApiEnv } from '@madp/config';
import {
  INVITE_HOURS,
  isBuiltInPanel,
  SECTIONS,
  type InviteAccept,
  type InviteResult,
} from '@madp/contracts';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service.js';
import { AuthService } from '../auth/auth.service.js';
import type { Principal } from '../auth/auth.types.js';
import { API_ENV } from '../common/tokens.js';
import { Database } from '../db/database.js';
import { adminInvites, adminRoles, adminUsers, brandSettings } from '../db/schema.js';
import { SupportMailer } from '../support/support-mailer.js';
import { renderInvite } from './invite-mail.js';

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
/** One answer for a wrong, used, replaced or old link, so trying links tells nothing. */
const gone = () =>
  new GoneException('This invitation link has expired or was already used. Ask for a new one.');

/** Invitations to new users: a link to set their own password, by e-mail only. */
@Injectable()
export class InvitesService {
  private readonly log = new Logger('Invites');

  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly database: Database,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
    private readonly mailer: SupportMailer,
  ) {}

  /** The newest invitation of every user who has not set a password yet. */
  async latest() {
    const rows = await this.database.db
      .selectDistinctOn([adminInvites.adminId])
      .from(adminInvites)
      .orderBy(adminInvites.adminId, desc(adminInvites.createdAt));
    return new Map(
      rows.map((r) => [
        r.adminId,
        { sentAt: r.sentAt, problem: r.problem, expiresAt: r.expiresAt, expired: r.expiresAt < new Date() },
      ]),
    );
  }

  /** Makes a new link (older ones stop working) and e-mails it. The link itself is never returned or logged. */
  async send(actor: Principal, adminId: string, req: Request): Promise<InviteResult> {
    const db = this.database.db;
    const user = (await db.query.adminUsers.findFirst({ where: eq(adminUsers.id, adminId) }))!;
    const inviter = await db.query.adminUsers.findFirst({ where: eq(adminUsers.id, actor.id) });
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + INVITE_HOURS * 3_600_000);
    const id = await db.transaction(async (tx) => {
      await tx
        .delete(adminInvites)
        .where(and(eq(adminInvites.adminId, adminId), isNull(adminInvites.usedAt)));
      const [row] = await tx
        .insert(adminInvites)
        .values({ adminId, tokenHash: hash(token), expiresAt, invitedBy: actor.id })
        .returning({ id: adminInvites.id });
      return row!.id;
    });
    const access = await this.auth.accessOf(adminId);
    const roles = await db.select({ key: adminRoles.key, name: adminRoles.name }).from(adminRoles);
    const brands = await db
      .select({ panel: brandSettings.panel, name: brandSettings.displayName })
      .from(brandSettings);
    const origin = new URL(this.env.ADMIN_ORIGIN).origin;
    const open = new Set(
      Object.values(access.sections).flatMap((s) =>
        Object.keys(s!.sections).map((k) => SECTIONS.find((x) => x.key === k)?.group),
      ),
    );
    const mail = renderInvite({
      name: user.displayName,
      email: user.email,
      invitedBy: inviter?.displayName ?? 'Your MADP admin',
      role: access.roles.map((r) => roles.find((x) => x.key === r)?.name ?? r).join(', '),
      panels: access.brands.map((b) => ({
        name: brands.find((x) => x.panel === b)?.name ?? b.toUpperCase(),
        logo: isBuiltInPanel(b) ? `${origin}/brands/${b}.png` : null,
      })),
      areas: [...new Set(SECTIONS.map((s) => s.group))].filter((g) => open.has(g)),
      // After the "#", so the token never reaches a server log.
      url: `${origin}/invite#${token}`,
      origin,
      hours: INVITE_HOURS,
    });
    let problem: InviteResult['problem'] = null;
    let detail: string | null = null;
    const via = await this.mailer.houseSender();
    if (!via) {
      problem = 'no_mail_server';
      detail = 'No mail server is saved and switched on in Support settings';
    } else {
      try {
        await via.t.sendMail({
          from: { name: 'MADP', address: via.address },
          to: { name: user.displayName, address: user.email },
          subject: mail.subject,
          text: mail.text,
          html: mail.html,
        });
      } catch (e) {
        problem = 'failed';
        detail = (e as Error).message.slice(0, 200);
        this.log.warn(`Invitation e-mail failed: ${detail}`);
      }
    }
    await db
      .update(adminInvites)
      .set({ sentAt: problem ? null : new Date(), problem: detail })
      .where(eq(adminInvites.id, id));
    await this.audit.record({
      ...AuditService.fromRequest(req),
      action: 'admins.invite',
      outcome: problem ? 'failure' : 'success',
      targetType: 'admin_user',
      targetId: adminId,
      metadata: { sent: !problem, problem, expiresAt: expiresAt.toISOString() },
    });
    return { sent: !problem, problem, expiresAt: expiresAt.toISOString() };
  }

  private async open(token: string) {
    const [row] = await this.database.db
      .select({ invite: adminInvites, user: adminUsers })
      .from(adminInvites)
      .innerJoin(adminUsers, eq(adminUsers.id, adminInvites.adminId))
      .where(
        and(
          eq(adminInvites.tokenHash, hash(token)),
          isNull(adminInvites.usedAt),
          gt(adminInvites.expiresAt, new Date()),
        ),
      );
    if (!row || !row.user.isActive || row.user.deletedAt || !row.user.invitedAt) throw gone();
    return row;
  }

  /** What the set-password page shows. */
  async look(token: string) {
    const { user, invite } = await this.open(token);
    return { displayName: user.displayName, email: user.email, expiresAt: invite.expiresAt };
  }

  /** Sets the password and signs the new user in, as a normal sign-in does (two-factor comes next). */
  async accept(body: InviteAccept, ip: string | null, userAgent: string | null) {
    const { user, invite } = await this.open(body.token);
    // Claimed first, so two clicks at once can't both use it.
    const claimed = await this.database.db
      .update(adminInvites)
      .set({ usedAt: new Date() })
      .where(and(eq(adminInvites.id, invite.id), isNull(adminInvites.usedAt)))
      .returning({ id: adminInvites.id });
    if (!claimed.length) throw gone();
    await this.auth.setPassword(user.id, body.password);
    await this.audit.record({
      actorId: user.id,
      actorType: 'admin',
      action: 'admins.invite_accepted',
      targetType: 'admin_user',
      targetId: user.id,
      ip,
      userAgent,
    });
    return this.auth.login({ email: user.email, password: body.password }, ip, userAgent);
  }
}
