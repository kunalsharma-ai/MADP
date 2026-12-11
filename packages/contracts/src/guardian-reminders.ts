import { z } from 'zod';

/**
 * Guardian reminders (Kunal, 11 Dec 2026: "235 log waiting me hai, ishme kuch automation nahi laga sakte?"). A
 * rule-based, no-AI reminder to the parent or guardian of a teen whose registration waits on them.
 *
 * The guardian is the only recipient, never the teen. MADP never makes or sees a guardian link (only the panel can):
 * - a panel that offers the contract's `remind` action on a registration (MFR) is asked to send its own e-mail with a
 *   fresh link;
 * - otherwise MADP sends the panel's branded reminder with a button to the panel's own guardian page, where one click
 *   e-mails a fresh, signed link to the address the panel holds (T2O: /parent-consent/?user=<id>, "Email me a new
 *   link"). No panel change.
 *
 * Off by default. The rules need a second admin's approval, Super Admin switches the automation Live, and the mails
 * still wait for Sending control's master and brand switches, the brand's daily limit and quiet hours.
 */

const Reason = z.string().trim().min(5, 'Say why in a few words').max(500);

/** The steps where a registration waits on the guardian. */
export const GUARDIAN_WAIT_STAGES = [
  'pending_guardian_approval',
  'pending_onboarding',
  'pending_consent',
] as const;
export const GuardianWaitStage = z.enum(GUARDIAN_WAIT_STAGES);
export type GuardianWaitStage = z.infer<typeof GuardianWaitStage>;

/** At most two reminders per registration, then MADP stops for good. */
export const GUARDIAN_MAX_REMINDERS = 2;

export const GuardianReminderRules = z
  .object({
    /** First reminder once the registration has waited this many days. */
    firstAfterDays: z.number().int().min(1).max(14).default(3),
    /** Second (last) reminder this many days after the registration started waiting (and at least 2 days after the first). */
    secondAfterDays: z.number().int().min(3).max(30).default(7),
    /** Registrations waiting longer than this are left alone (the family has most likely moved on). */
    maxWaitingDays: z.number().int().min(7).max(365).default(60),
    stages: z.array(GuardianWaitStage).min(1).max(3).default(['pending_guardian_approval']),
    /** Most reminders one run queues, so a long list never goes out in one burst. */
    perRunLimit: z.number().int().min(1).max(500).default(50),
    /** The guardian's time zone is not known: quiet hours are counted in this zone. */
    timeZone: z.string().trim().min(1).max(60).default('Asia/Kolkata'),
    /**
     * The panel's own guardian page, with `{id}` for the registration id. Empty: MADP sends no mail of its own and only
     * uses the panel's remind action where the panel offers it.
     */
    guardianPageUrl: z
      .string()
      .trim()
      .max(300)
      .refine(
        (v) => v === '' || (/^https:\/\/[^\s]+$/.test(v) && v.includes('{id}')),
        'An https:// link with {id} in it',
      )
      .nullable()
      .default(null),
  })
  .strict()
  .refine((r) => r.secondAfterDays >= r.firstAfterDays + 2, {
    message: 'The second reminder must come at least 2 days after the first',
    path: ['secondAfterDays'],
  })
  .refine((r) => r.maxWaitingDays > r.secondAfterDays, {
    message: 'Must be more than the days of the second reminder',
    path: ['maxWaitingDays'],
  });
export type GuardianReminderRules = z.infer<typeof GuardianReminderRules>;

export const GuardianReminderSave = z.object({ rules: GuardianReminderRules, reason: Reason }).strict();
export type GuardianReminderSave = z.infer<typeof GuardianReminderSave>;

export const GuardianReminderReview = z
  .object({ decision: z.enum(['approve', 'reject']), note: z.string().trim().max(300).optional() })
  .strict();
export type GuardianReminderReview = z.infer<typeof GuardianReminderReview>;

export const GuardianReminderLive = z.object({ live: z.boolean(), reason: Reason }).strict();
export type GuardianReminderLive = z.infer<typeof GuardianReminderLive>;

/** "Remind guardian now" for ticked registrations: a dry run first, then for real with a reason. */
export const GuardianReminderSendNow = z
  .object({
    ids: z
      .array(z.string().regex(/^[A-Za-z0-9_-]{6,64}$/, 'a registration id'))
      .min(1)
      .max(200),
    dryRun: z.boolean().default(true),
    reason: Reason.optional(),
  })
  .strict()
  .refine((b) => b.dryRun || !!b.reason, { message: 'Say why in a few words', path: ['reason'] });
export type GuardianReminderSendNow = z.infer<typeof GuardianReminderSendNow>;

export const GuardianReminderPreviewQuery = z.object({
  step: z.coerce.number().int().min(1).max(2).default(1),
});

/** `draft`: never approved. `pending`: changed, waiting for a second admin. */
export type GuardianReminderStatus = 'draft' | 'pending' | 'approved' | 'rejected';
/** How a reminder reaches the guardian. */
export type GuardianReminderVia = 'panel' | 'mail';

export const GUARDIAN_SKIP_REASONS = {
  too_soon: 'Not waiting long enough yet',
  too_old: 'Waiting longer than the limit: left alone',
  not_waiting: 'Not waiting on the guardian',
  stage_off: 'This step is not in the rules',
  done: 'Both reminders already sent',
  gap: 'Last reminder was less than 2 days ago',
  stopped: 'The guardian asked for no more reminders',
  no_email: 'No guardian e-mail on file',
  same_guardian: 'Same guardian already reminded in this run',
  no_way: 'The panel offers no way to reach the guardian link (set the guardian page)',
  limit: 'Over the per-run limit: next run',
  not_found: 'Not waiting on the guardian any more',
} as const;
export type GuardianSkipReason = keyof typeof GUARDIAN_SKIP_REASONS;

export interface GuardianReminderPlanRow {
  id: string;
  reference: string;
  /** The teen's first name only. */
  teen: string;
  status: string;
  daysWaiting: number;
  guardianMasked: string | null;
  step: 1 | 2 | null;
  via: GuardianReminderVia | null;
  skip: GuardianSkipReason | null;
}

export interface GuardianReminderPlan {
  dryRun: boolean;
  /** Registrations looked at. */
  checked: number;
  /** The panel cut a list at its limit, so some registrations were not seen this time. */
  listCut: boolean;
  send: { step1: number; step2: number; mail: number; panel: number };
  skipped: Partial<Record<GuardianSkipReason, number>>;
  /** For real runs: how many were queued or done, and how many failed at the panel. */
  queued?: number;
  failed?: number;
  /** The panel refused the remind request this run (its reason); no more panel requests were made this run. */
  panelRefused?: string;
  rows: GuardianReminderPlanRow[];
}

export interface GuardianReminderView {
  panel: string;
  rules: GuardianReminderRules;
  status: GuardianReminderStatus;
  live: boolean;
  editedBy: string | null;
  editedAt: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  reason: string | null;
  note: string | null;
  /** Sending control: the master and this brand's switches both on. */
  sendingLive: boolean;
  lastRunAt: string | null;
  last7Days: { step1: number; step2: number; failed: number; stopped: number };
  /** The latest attempt that did not go out in the last 7 days, with the reason (e.g. the panel refused). */
  lastFailure: { at: string; message: string } | null;
  /**
   * The latest 20 attempts (7 days). "panel" ones are e-mailed by the panel itself, so they never appear in
   * Sending control's Queue and log; "done" there means the panel accepted the request.
   */
  recent: {
    reference: string;
    step: number;
    via: GuardianReminderVia;
    state: 'queued' | 'done' | 'failed';
    error: string | null;
    trigger: 'auto' | 'manual';
    at: string;
  }[];
  canEdit: boolean;
  canApprove: boolean;
  canFlip: boolean;
  canSendNow: boolean;
  /** The signed-in admin made the last change (and so may not approve it). */
  mine: boolean;
}

/** T2O's own guardian page: one click there e-mails a fresh link to the guardian's address on file. */
export const DEFAULT_GUARDIAN_PAGES: Record<string, string> = {
  t2o: 'https://www.turn2opinion.com/parent-consent/?user={id}',
};
