import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import {
  Permission,
  type AccessAction,
  type AccessMatrix,
  type AdminCreate,
  type AdminPasswordReset,
  type AdminUpdate,
  type RoleDefinition,
  type RoleGrant,
  type RoleUpsert,
  type UserStatus,
} from '@madp/contracts';
import type { Request } from 'express';
import { Database } from '../db/database.js';
import { adminInvites, adminRoleGrants, adminRoles, adminUsers } from '../db/schema.js';
import { AuditService } from '../audit/audit.service.js';
import { rolePermissions } from '../auth/section-roles.js';
import { AuthService } from '../auth/auth.service.js';
import { computeAccess, covers, mayOn } from '../auth/access.js';
import { PanelDirectory } from '../panels/panel-directory.js';
import type { Principal } from '../auth/auth.types.js';
import { InvitesService } from './invites.service.js';

const KNOWN = new Set<string>(Permission.options);

/** Admin accounts and roles. Admins live only here, never in panel member data, so no member update can make one. */
@Injectable()
export class AdminsService {
  constructor(
    private readonly database: Database,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
    private readonly panels: PanelDirectory,
    private readonly invites: InvitesService,
  ) {}

  async listRoles(): Promise<(RoleDefinition & { holders: number })[]> {
    const roles = await this.database.db
      .select()
      .from(adminRoles)
      .orderBy(asc(adminRoles.system), asc(adminRoles.name));
    const grants = await this.database.db.select({ role: adminRoleGrants.roleKey }).from(adminRoleGrants);
    const count = new Map<string, number>();
    for (const g of grants) count.set(g.role, (count.get(g.role) ?? 0) + 1);
    return roles.map((r) => ({
      key: r.key,
      name: r.name,
      description: r.description,
      permissions: r.permissions.filter((p): p is Permission => KNOWN.has(p)),
      system: r.system,
      access: r.access,
      defaultBrands: r.defaultBrands,
      holders: count.get(r.key) ?? 0,
    }));
  }

  private async rolesByKey(keys: string[]) {
    const rows = await this.database.db
      .select()
      .from(adminRoles)
      .where(inArray(adminRoles.key, keys.length ? keys : ['-']));
    return {
      permissions: new Map(
        rows.map((r) => [r.key, r.permissions.filter((p): p is Permission => KNOWN.has(p))]),
      ),
      matrices: new Map(rows.map((r) => [r.key, r.access])),
    };
  }

  /** May the admin do this to users? Users are shared by every panel, so the right is needed on all of them. */
  private may(actor: Principal, action: AccessAction): boolean {
    return actor.panels.every((b) => mayOn(actor, b, { section: 'users', action }));
  }
  private need(actor: Principal, action: AccessAction, message: string) {
    if (!this.may(actor, action)) throw new ForbiddenException(message);
  }

  /** You may only hand out what you hold yourself, on the same brands. Super Admins are made by the Primary only. */
  private async assertCanGrant(actor: Principal, grants: RoleGrant[], own: AccessMatrix | null) {
    const { permissions, matrices } = await this.rolesByKey(grants.map((g) => g.role));
    const unknown = grants.filter((g) => !permissions.has(g.role)).map((g) => g.role);
    if (unknown.length) throw new BadRequestException(`Unknown role: ${unknown.join(', ')}`);
    if (new Set(grants.map((g) => g.role)).size !== grants.length)
      throw new BadRequestException('Each role once');
    const known = new Set(this.panels.codes());
    const stray = grants.flatMap((g) => g.brands ?? []).filter((b) => !known.has(b));
    if (stray.length)
      throw new BadRequestException(`Unknown or archived panel: ${[...new Set(stray)].join(', ')}`);
    if (!actor.isPrimary && grants.some((g) => g.role === 'super_admin'))
      throw new ForbiddenException('Only the Primary Super Admin can make a Super Admin');
    if (own) this.need(actor, 'manage', 'Choosing rights for a user is switched off for you');
    const wanted = computeAccess(grants, permissions, this.panels.codes(), this.panels.explicitGrantCodes(), {
      roles: matrices,
      own,
    });
    if (!covers(actor, wanted))
      throw new ForbiddenException('You cannot grant permissions or brands you do not hold');
  }

  /** What a role would give on every brand. */
  private roleAccess(key: string, permissions: Permission[], matrix: AccessMatrix | null) {
    return computeAccess(
      [{ role: key, brands: null }],
      new Map([[key, permissions]]),
      this.panels.codes(),
      this.panels.explicitGrantCodes(),
      { own: matrix },
    );
  }

  /** The permissions a role is saved with: its sections' own ones when it is made section by section. */
  private static permissionsFor(body: RoleUpsert): Permission[] {
    return body.access ? rolePermissions(body.access) : [...new Set(body.permissions)].sort();
  }

  async createRole(actor: Principal, key: string, body: RoleUpsert, req: Request) {
    const permissions = AdminsService.permissionsFor(body);
    if (!covers(actor, this.roleAccess(key, permissions, body.access)))
      throw new ForbiddenException('You cannot create a role with permissions you do not hold');
    const exists = await this.database.db.query.adminRoles.findFirst({ where: eq(adminRoles.key, key) });
    if (exists) throw new ConflictException('A role with this key exists');
    await this.database.db.insert(adminRoles).values({
      key,
      name: body.name,
      description: body.description,
      permissions,
      access: body.access,
      defaultBrands: body.defaultBrands,
    });
    await this.audit.record({
      ...AuditService.fromRequest(req),
      action: 'roles.create',
      targetType: 'admin_role',
      targetId: key,
      after: { name: body.name, permissions, access: body.access },
    });
    return { key };
  }

  async updateRole(actor: Principal, key: string, body: RoleUpsert & { reason: string }, req: Request) {
    const role = await this.database.db.query.adminRoles.findFirst({ where: eq(adminRoles.key, key) });
    if (!role) throw new NotFoundException();
    if (key === 'super_admin')
      throw new ForbiddenException('The Super Admin role always holds every permission');
    const permissions = AdminsService.permissionsFor(body);
    if (!covers(actor, this.roleAccess(key, permissions, body.access)))
      throw new ForbiddenException('You cannot give a role permissions you do not hold');
    // Taking rights away is also only for someone who has them.
    if (
      !covers(
        actor,
        this.roleAccess(
          key,
          role.permissions.filter((p): p is Permission => KNOWN.has(p)),
          role.access,
        ),
      )
    )
      throw new ForbiddenException('This role holds rights you do not');
    await this.database.db
      .update(adminRoles)
      .set({
        name: body.name,
        description: body.description,
        permissions,
        access: body.access,
        defaultBrands: body.defaultBrands,
        updatedAt: new Date(),
      })
      .where(eq(adminRoles.key, key));
    const added = permissions.filter((p) => !role.permissions.includes(p));
    const removed = role.permissions.filter((p) => !permissions.includes(p as Permission));
    await this.audit.record({
      ...AuditService.fromRequest(req),
      action: 'roles.update',
      targetType: 'admin_role',
      targetId: key,
      before: { name: role.name, permissions: role.permissions, access: role.access },
      after: { name: body.name, permissions, access: body.access },
      metadata: { added, removed },
      reason: body.reason,
    });
    return { key };
  }

  /** Removes a role made in the console, once nobody holds it. */
  async deleteRole(actor: Principal, key: string, reason: string, req: Request) {
    const role = await this.database.db.query.adminRoles.findFirst({ where: eq(adminRoles.key, key) });
    if (!role) throw new NotFoundException();
    if (role.system) throw new ForbiddenException('Built-in roles cannot be deleted');
    if (
      !covers(
        actor,
        this.roleAccess(
          key,
          role.permissions.filter((p): p is Permission => KNOWN.has(p)),
          role.access,
        ),
      )
    )
      throw new ForbiddenException('This role holds rights you do not');
    const held = await this.database.db.$count(adminRoleGrants, eq(adminRoleGrants.roleKey, key));
    if (held)
      throw new ConflictException(
        `${held} user${held === 1 ? ' has' : 's have'} this role. Give them another role first.`,
      );
    await this.database.db.delete(adminRoles).where(eq(adminRoles.key, key));
    await this.audit.record({
      ...AuditService.fromRequest(req),
      action: 'roles.delete',
      targetType: 'admin_role',
      targetId: key,
      before: { name: role.name, permissions: role.permissions, access: role.access },
      reason,
    });
    return { key };
  }

  async listAdmins(actor: Principal) {
    const users = await this.database.db
      .select()
      .from(adminUsers)
      .where(isNull(adminUsers.deletedAt))
      .orderBy(asc(adminUsers.displayName), asc(adminUsers.email));
    const invites = await this.invites.latest();
    const grants = await this.database.db.select().from(adminRoleGrants);
    const roles = await this.rolesByKey([...new Set(grants.map((g) => g.roleKey))]);
    return users.map((u) => {
      const mine = grants
        .filter((g) => g.adminId === u.id)
        .map((g) => ({ role: g.roleKey, brands: g.brands?.length ? g.brands : null }));
      const access = computeAccess(
        mine,
        roles.permissions,
        this.panels.codes(),
        this.panels.explicitGrantCodes(),
        {
          roles: roles.matrices,
          own: u.isPrimary ? null : u.access,
        },
      );
      const superAdmin = mine.some((g) => g.role === 'super_admin');
      return {
        id: u.id,
        email: u.email,
        displayName: u.displayName,
        isActive: u.isActive,
        status: AdminsService.status(u),
        isPrimary: u.isPrimary,
        isSuperAdmin: superAdmin,
        mfaEnabled: u.mfaEnabled,
        lastLoginAt: u.lastLoginAt,
        lockedUntil: u.lockedUntil,
        createdAt: u.createdAt,
        grants: mine,
        access: u.isPrimary ? null : u.access,
        sections: access.sections,
        brands: access.brands,
        invite: u.invitedAt ? (invites.get(u.id) ?? null) : null,
        /** Whether the signed-in admin may change this account at all; the API checks each change again. */
        canChange:
          u.id !== actor.id && !u.isPrimary && (actor.isPrimary || (!superAdmin && covers(actor, access))),
      };
    });
  }

  private static status(u: typeof adminUsers.$inferSelect): UserStatus {
    return !u.isActive ? 'suspended' : u.invitedAt ? 'invited' : 'active';
  }

  /** An account that exists and was not deleted. */
  private async find(id: string) {
    const user = await this.database.db.query.adminUsers.findFirst({
      where: and(eq(adminUsers.id, id), isNull(adminUsers.deletedAt)),
    });
    if (!user) throw new NotFoundException();
    return user;
  }

  /** Someone who holds more than you, or any Super Admin unless you are the Primary, is not yours to change. */
  private async assertBelow(actor: Principal, id: string) {
    const current = await this.auth.accessOf(id);
    if (id === actor.id) return current;
    if (!actor.isPrimary && current.roles.includes('super_admin'))
      throw new ForbiddenException('Only the Primary Super Admin can change a Super Admin');
    if (!covers(actor, current)) throw new ForbiddenException('This admin holds permissions you do not');
    return current;
  }

  /** The Primary Super Admin's account is changed only by its owner, whatever the other admin holds. */
  private async assertNotPrimary(
    actor: Principal,
    user: typeof adminUsers.$inferSelect,
    action: string,
    req: Request,
  ) {
    if (!user.isPrimary || user.id === actor.id) return;
    await this.audit.record({
      ...AuditService.fromRequest(req),
      action,
      outcome: 'denied',
      targetType: 'admin_user',
      targetId: user.id,
      metadata: { reason: 'primary_super_admin' },
    });
    throw new ForbiddenException('Nobody else can change the Primary Super Admin');
  }

  /**
   * A new user. With `invite` they get an e-mail with a link to set their own password; without it a one-time
   * password is returned once. Two-factor enrolment is forced at first sign-in either way.
   */
  async createAdmin(actor: Principal, body: AdminCreate, req: Request) {
    const own = body.access ?? null;
    await this.assertCanGrant(actor, body.grants, own);
    const exists = await this.database.db.query.adminUsers.findFirst({
      where: eq(adminUsers.email, body.email.toLowerCase()),
    });
    if (exists) throw new ConflictException('A user with this e-mail exists');
    const oneTimePassword = randomBytes(15).toString('base64url');
    const id = await this.auth.createAdminWithGrants(
      body.email,
      body.displayName,
      oneTimePassword,
      body.grants,
      { access: own, invited: body.invite },
    );
    await this.audit.record({
      ...AuditService.fromRequest(req),
      action: 'admins.create',
      targetType: 'admin_user',
      targetId: id,
      after: { email: body.email, displayName: body.displayName, grants: body.grants, access: own },
      metadata: { invited: body.invite },
    });
    if (body.invite) return { id, invite: await this.invites.send(actor, id, req) };
    return { id, oneTimePassword };
  }

  async updateAdmin(actor: Principal, id: string, body: AdminUpdate, req: Request) {
    const user = await this.find(id);
    await this.assertNotPrimary(actor, user, 'admins.update', req);
    const rights = body.grants !== undefined || body.access !== undefined;
    if (id === actor.id && (rights || body.isActive === false))
      throw new ForbiddenException('Ask another Super Admin to change your own roles or status');
    const current = await this.assertBelow(actor, id);
    if (rights) this.need(actor, 'manage', 'Changing what a user may do is switched off for you');
    if (body.isActive !== undefined && body.isActive !== user.isActive)
      this.need(actor, 'manage', 'Suspending and restoring users is switched off for you');
    if (body.displayName !== undefined && body.displayName !== user.displayName && id !== actor.id)
      this.need(actor, 'edit', 'Editing users is switched off for you');
    const own = body.access === undefined ? user.access : body.access;
    if (rights) await this.assertCanGrant(actor, body.grants ?? current.grants, own);
    const before = {
      displayName: user.displayName,
      isActive: user.isActive,
      grants: current.grants,
      access: user.access,
    };
    const after = {
      displayName: body.displayName ?? user.displayName,
      isActive: body.isActive ?? user.isActive,
      grants: body.grants ?? current.grants,
      access: own,
    };
    await this.database.db.transaction(async (tx) => {
      await tx
        .update(adminUsers)
        .set({
          displayName: after.displayName,
          isActive: after.isActive,
          access: own,
          updatedAt: new Date(),
        })
        .where(eq(adminUsers.id, id));
      if (body.grants) {
        await tx.delete(adminRoleGrants).where(eq(adminRoleGrants.adminId, id));
        await tx
          .insert(adminRoleGrants)
          .values(body.grants.map((g) => ({ adminId: id, roleKey: g.role, brands: g.brands })));
      }
      // At least one active Super Admin on every brand must remain.
      const supers = await tx
        .select({ id: adminUsers.id, brands: adminRoleGrants.brands })
        .from(adminRoleGrants)
        .innerJoin(adminUsers, eq(adminUsers.id, adminRoleGrants.adminId))
        .where(eq(adminRoleGrants.roleKey, 'super_admin'));
      if (!supers.some((s) => !s.brands?.length && (s.id !== id || after.isActive)))
        throw new ConflictException('At least one active Super Admin on every brand must remain');
    });
    if (!after.isActive) await this.auth.revokeSessions(id);
    await this.audit.record({
      ...AuditService.fromRequest(req),
      action:
        body.isActive === undefined || body.isActive === user.isActive
          ? 'admins.update'
          : body.isActive
            ? 'admins.restore'
            : 'admins.suspend',
      targetType: 'admin_user',
      targetId: id,
      before,
      after,
      reason: body.reason,
    });
    return { id };
  }

  /**
   * Issue #94: a Super Admin resets another admin's password. A new one-time password is returned once (hand it over
   * in person or by phone, like a new admin's), the account is unlocked and every session ends. Your own password is
   * changed under My account instead, with the current one.
   */
  async resetPassword(actor: Principal, id: string, body: AdminPasswordReset, req: Request) {
    if (id === actor.id) throw new ForbiddenException('Change your own password under My account');
    const user = await this.find(id);
    await this.assertNotPrimary(actor, user, 'admins.password_reset', req);
    await this.assertBelow(actor, id);
    const oneTimePassword = randomBytes(15).toString('base64url');
    await this.auth.setPassword(id, oneTimePassword, { resetMfa: body.resetMfa });
    await this.audit.record({
      ...AuditService.fromRequest(req),
      action: 'admins.password_reset',
      targetType: 'admin_user',
      targetId: id,
      metadata: {
        resetMfa: body.resetMfa,
        wasLocked: Boolean(user.lockedUntil && user.lockedUntil > new Date()),
      },
      reason: body.reason,
    });
    return { id, oneTimePassword };
  }

  /** Sends the invitation again, with a new link; the old one stops working. */
  async resendInvite(actor: Principal, id: string, req: Request) {
    const user = await this.find(id);
    await this.assertNotPrimary(actor, user, 'admins.invite', req);
    await this.assertBelow(actor, id);
    if (!user.invitedAt) throw new ConflictException('This user already set a password');
    if (!user.isActive) throw new ConflictException('Restore this user first');
    return this.invites.send(actor, id, req);
  }

  /**
   * Deletes a user: they are signed out, lose every right and disappear from the list, and the e-mail can be used
   * again. The row stays behind so that the audit log still says who did what.
   */
  async deleteAdmin(actor: Principal, id: string, reason: string, req: Request) {
    if (id === actor.id) throw new ForbiddenException('You cannot delete your own account');
    const user = await this.find(id);
    await this.assertNotPrimary(actor, user, 'admins.delete', req);
    const current = await this.assertBelow(actor, id);
    // Nobody knows this password, and the account cannot sign in anyway.
    const passwordHash = await AuthService.hashPassword(randomBytes(32).toString('base64url'));
    await this.database.db.transaction(async (tx) => {
      await tx.delete(adminRoleGrants).where(eq(adminRoleGrants.adminId, id));
      await tx.delete(adminInvites).where(eq(adminInvites.adminId, id));
      await tx
        .update(adminUsers)
        .set({
          email: `deleted-${id}@users.invalid`,
          passwordHash,
          totpSecretEnc: null,
          mfaEnabled: false,
          isActive: false,
          access: null,
          invitedAt: null,
          deletedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(adminUsers.id, id));
    });
    await this.auth.revokeSessions(id);
    await this.audit.record({
      ...AuditService.fromRequest(req),
      action: 'admins.delete',
      targetType: 'admin_user',
      targetId: id,
      before: {
        email: user.email,
        displayName: user.displayName,
        grants: current.grants,
        access: user.access,
      },
      reason,
    });
    return { id };
  }
}
