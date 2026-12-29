import { z } from 'zod';
import { AdminPassword, Permission, RoleGrant, RoleKey } from './auth.js';
import { PanelCode } from './panels.js';
import { AccessMatrix } from './sections.js';

export const RoleDefinition = z.object({
  key: RoleKey,
  name: z.string().min(2).max(80),
  description: z.string().max(500).default(''),
  permissions: z.array(Permission),
  /** Built-in roles cannot be deleted; super_admin cannot be edited. */
  system: z.boolean().default(false),
  /** Rights section by section. Null: the role is a plain list of permissions, as the first roles are. */
  access: AccessMatrix.nullable().default(null),
  /** Panels ticked when this role is picked for a new user. Null: every panel. */
  defaultBrands: z.array(PanelCode).min(1).nullable().default(null),
});
export type RoleDefinition = z.infer<typeof RoleDefinition>;

export const RoleUpsert = RoleDefinition.omit({ system: true, key: true }).extend({
  /** Ignored when `access` is given: the sections carry their own permissions. */
  permissions: z.array(Permission).max(200).default([]),
});
export type RoleUpsert = z.infer<typeof RoleUpsert>;

export const AdminCreate = z.object({
  email: z.string().email(),
  displayName: z.string().min(2).max(120),
  grants: z.array(RoleGrant).min(1).max(20),
  /** Rights chosen for this user alone. Null or missing: exactly what the role gives. */
  access: AccessMatrix.nullable().optional(),
  /** E-mail them a link to set their own password, instead of handing back a one-time password. */
  invite: z.boolean().default(false),
});
export type AdminCreate = z.infer<typeof AdminCreate>;

export const AdminUpdate = z.object({
  displayName: z.string().min(2).max(120).optional(),
  isActive: z.boolean().optional(),
  grants: z.array(RoleGrant).min(1).max(20).optional(),
  access: AccessMatrix.nullable().optional(),
  /** Required for every change to another admin. */
  reason: z.string().trim().min(5).max(500),
});
export type AdminUpdate = z.infer<typeof AdminUpdate>;

/** The link in an invitation e-mail. It works once and for 48 hours. */
export const INVITE_HOURS = 48;
export const InviteToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const InviteLookup = z.object({ token: InviteToken });
export const InviteAccept = z.object({ token: InviteToken, password: AdminPassword });
export type InviteAccept = z.infer<typeof InviteAccept>;

/** Whether the invitation e-mail left, and why not when it did not. */
export const InviteResult = z.object({
  sent: z.boolean(),
  /** `no_mail_server`: nothing can send yet (Support settings). `failed`: the mail server refused it. */
  problem: z.enum(['no_mail_server', 'failed']).nullable(),
  expiresAt: z.string(),
});
export type InviteResult = z.infer<typeof InviteResult>;

/** invited: has not set a password yet. suspended: cannot sign in until restored. */
export type UserStatus = 'active' | 'invited' | 'suspended';
