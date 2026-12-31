import { z } from 'zod';

import { PanelCode } from './panels.js';
import { SectionAccessShape } from './section-shape.js';

/**
 * Built-in roles, seeded by migration 0009. Roles are rows in the `admin_role` table, so new roles are made in the
 * console without code; these keys are only the ones that always exist. Permissions are granted per brand (panel).
 */
export const SYSTEM_ROLES = [
  // Super admin spec (24 Nov 2026)
  'super_admin',
  'brand_admin',
  'panel_manager',
  'question_bank_editor',
  'rewards_finance',
  'support_agent',
  'support_lead',
  'teen_safeguarding',
  'read_only_analyst',
  // MADP master prompt governance roles
  'platform_admin',
  'data_steward',
  'privacy_officer',
  'analyst',
  'support',
] as const;
export const AdminRole = z.enum(SYSTEM_ROLES);
export type AdminRole = z.infer<typeof AdminRole>;

/** A role key: built-in or made in the console. Lower case, digits and underscores. */
export const RoleKey = z.string().regex(/^[a-z][a-z0-9_]{1,47}$/);
export type RoleKey = z.infer<typeof RoleKey>;

export const Permission = z.enum([
  'dashboard.read',
  'audience.counts.read',
  'panellists.read',
  'panellists.pii.read',
  'health.sensitive.read',
  'questions.read',
  'questions.write',
  'mappings.review',
  'identity.review',
  'communications.read',
  'communications.manage',
  'communications.approve',
  'loyalty.read',
  'loyalty.reconcile',
  'loyalty.approve',
  /** Create and revoke Supply360 service clients and their secrets. */
  'service_clients.manage',
  /** Consent and preference center: read consent state and history. */
  'consent.read',
  /** Record a member's channel opt-out or its lifting. Never grants panel consent. */
  'consent.manage',
  /** Privacy requests: see the queue and each request's trail. */
  'privacy.read',
  /** Log a privacy request received from a member. */
  'privacy.request',
  /** Verify, carry out or reject a privacy request (never one you logged yourself). */
  'privacy.execute',
  /** Verification and data quality center (screen 8): counts, checks and evidence. */
  'verification.read',
  /** Record independent verification evidence, and decide evidence someone else recorded. */
  'verification.review',
  /** AI insights (screen 34): rule-based recommendations. */
  'insights.read',
  /** Accept or dismiss an insight, and refresh them. */
  'insights.review',
  'connectors.read',
  'connectors.run',
  'imports.run',
  'audit.read',
  'users.manage',
  // --- Super admin console (spec of 24 Nov 2026). Checked per brand on brand-scoped routes. ---
  'members.read',
  'members.edit',
  /** Suspend, ban, reactivate, merge. */
  'members.status',
  'segments.manage',
  'quality.manage',
  'surveys.read',
  'surveys.manage',
  'invitations.send',
  'qb.read',
  'qb.edit',
  'qb.publish',
  /** Create, order, switch on or off and assign profiles; points per profile. */
  'profiles.manage',
  'points.read',
  'points.adjust',
  'payouts.approve',
  /** Full payment details (account numbers, UPI ids). */
  'payments.view',
  'rewards.manage',
  'redemptions.manage',
  'support.read',
  'support.reply',
  /** Automated support: intents, keywords, rules, templates, FAQ, intent switches, unmatched review and import. */
  'support.manage',
  /** Automated support: global and panel switches, auto-action limits, SMTP, inboxes and panel keys. Super Admin only by default. */
  'support.automation',
  /** Resend welcome, verification or password-reset e-mails (only once the e-mail switches are on). */
  'members.resend_email',
  'messages.send',
  'teen.read',
  'teen.review',
  'content.manage',
  'data_requests.manage',
  'switches.read',
  /** Money, legal and email switches. Super Admin only by default. */
  'switches.flip',
  'brands.manage',
  'admins.manage',
  'roles.manage',
  /** Unmask email, phone, address, payment details or date of birth; needs a reason and is audited. */
  'pii.view',
  /** "Log in as member". Super Admin only, needs a reason, read-only by default, audited. */
  'members.impersonate',
  'reports.read',
  /** Exports without personal data. */
  'export.read',
  /** Exports with personal data; audited. */
  'export.pii',
  /** Approve or reject another admin's download. Every download needs this from a second admin. */
  'export.approve',
  // --- Connect (SampConnect) in the panels' dashboards. Its people cross the panels, so these are not per brand. ---
  /** Numbers, accounts and content of Connect. */
  'connect.read',
  /** The connection, accounts, switches, rules and panels. Super Admin only by default. */
  'connect.manage',
  /** Publish, Vibe questions and Communities. */
  /** Reports about members, suspending and restoring in Connect. */
  'connect.moderate',
  // --- Digital library: the free books members read in SampConnect. Shared by the panels, so not per brand. ---
  /** Books, categories, reports and history of the library. */
  'library.read',
  /** Any change to the library; what an admin may change is chosen section by section. Super Admin only by default. */
  'library.manage',
  // --- Language Universe: the language courses of SampConnect. Shared by the panels, so not per brand. ---
  /** Lessons, words, voices, reports and history of the courses. */
  'languages.read',
  /** Any change to them; what an admin may change is chosen section by section. Super Admin only by default. */
  'languages.manage',
  // --- Rewards & Benefits: what SampConnect points can be used for. Shared by the panels, so not per brand. ---
  /** Rewards, codes (their last four characters), orders and numbers of Rewards & Benefits. */
  'benefits.read',
  /** Any change to it; what an admin may change is chosen section by section. Super Admin only by default. */
  'benefits.manage',
]);
export type Permission = z.infer<typeof Permission>;

export const LoginRequest = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  totp: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

/** The brand an admin works in. `all` is the side-by-side view, allowed only with the permission on every brand. */
export const BrandSelection = z.union([PanelCode, z.literal('all')]);
export type BrandSelection = z.infer<typeof BrandSelection>;

/** One role held by an admin, on some brands (`null` = every brand, today and any added later). */
export const RoleGrant = z.object({
  role: RoleKey,
  brands: z.array(PanelCode).min(1).nullable(),
});
export type RoleGrant = z.infer<typeof RoleGrant>;

/** Passwords are 12 to 200 characters (issue #94). */
export const AdminPassword = z.string().min(12, 'Use at least 12 characters').max(200);

/** A signed-in admin changes their own password. */
export const PasswordChange = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: AdminPassword,
});
export type PasswordChange = z.infer<typeof PasswordChange>;

/**
 * A Super Admin resets another admin's password (issue #94): a new one-time password is shown once, the account is
 * unlocked and every session ends. `resetMfa` also clears the authenticator, for a lost phone.
 */
export const AdminPasswordReset = z.object({
  resetMfa: z.boolean().default(false),
  reason: z.string().trim().min(5).max(500),
});
export type AdminPasswordReset = z.infer<typeof AdminPasswordReset>;

/** The console's colour themes. `custom` is built from the admin's own colour. The colours live in the admin app. */
export const LookKey = z.enum([
  'classic',
  'ocean',
  'sunset',
  'emerald',
  'royal',
  'rose',
  'saffron',
  'cherry',
  'lavender',
  'tropical',
  'mocha',
  'midnight',
  'graphite',
  'custom',
]);
export type LookKey = z.infer<typeof LookKey>;
/** How one admin likes the console to look; saved on their account. */
export const Look = z.object({
  mode: z.enum(['light', 'dark', 'system']),
  theme: LookKey,
  custom: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .nullable(),
});
export type Look = z.infer<typeof Look>;

export const SessionUser = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  displayName: z.string(),
  /** Display label: the first role held (e.g. "super_admin"). Access is decided by `brandPermissions`. */
  role: z.string(),
  grants: z.array(RoleGrant),
  /**
   * Permissions held on every brand. Cross-brand screens check these, so an admin limited to one brand never sees
   * another brand's rows there.
   */
  permissions: z.array(Permission),
  /** Permissions per brand; brand-scoped routes check the selected brand's list. */
  brandPermissions: z.partialRecord(PanelCode, z.array(Permission)),
  /** Brands the admin may pick in the brand switcher. */
  brands: z.array(PanelCode),
  /** Rights per section on each panel (sections.ts): what the menu shows, locks and hides. */
  sections: z.partialRecord(PanelCode, SectionAccessShape),
  mfaEnabled: z.boolean(),
  /** The Primary Super Admin: the one account no other admin can change. */
  isPrimary: z.boolean(),
  /** Their colour theme, or null until they pick one. */
  look: Look.nullable(),
  /** Whether the welcome intro was already shown (or skipped). */
  introSeen: z.boolean(),
});
export type SessionUser = z.infer<typeof SessionUser>;

/**
 * How long a console sign-in lasts, set by a global Super Admin. `null` means "never ends" for that limit. The API
 * checks both on every request, so a change applies to sessions already open.
 */
export const SessionPolicyUpdate = z.object({
  /** Sign out after this many minutes without a request (5 minutes to 30 days), or null for never. */
  idleMinutes: z.number().int().min(5).max(43_200).nullable(),
  /** Sign out this many minutes after signing in (15 minutes to 365 days), or null for never. */
  lifetimeMinutes: z.number().int().min(15).max(525_600).nullable(),
  reason: z.string().trim().min(3).max(500),
});
export type SessionPolicyUpdate = z.infer<typeof SessionPolicyUpdate>;

export interface SessionPolicy {
  idleMinutes: number | null;
  lifetimeMinutes: number | null;
  /** The defaults from the server's settings, used until a Super Admin saves a policy. */
  defaults: { idleMinutes: number; lifetimeMinutes: number };
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface AdminSessionRow {
  id: string;
  adminId: string;
  email: string;
  displayName: string;
  createdAt: string;
  lastSeenAt: string;
  ip: string | null;
  userAgent: string | null;
  current: boolean;
}

export const SessionRevoke = z.union([
  z.object({ sessionId: z.string().uuid(), reason: z.string().trim().min(3).max(500) }),
  z.object({ everyone: z.literal(true), reason: z.string().trim().min(3).max(500) }),
]);
export type SessionRevoke = z.infer<typeof SessionRevoke>;
