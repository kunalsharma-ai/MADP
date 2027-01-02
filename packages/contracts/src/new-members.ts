import { z } from 'zod';
import { DEVICE_KINDS, DeviceOs } from './devices.js';
import { PanelCode } from './panels.js';

/** Marks a panel's new sign-ups as seen for the signed-in admin. Without `panel`, every panel they may see. */
export const NewMembersSeen = z.object({ panel: PanelCode.optional() }).strict();
export type NewMembersSeen = z.infer<typeof NewMembersSeen>;

/** New sign-ups per panel and segment since the admin last marked them seen. Counts only, no personal data. */
export interface NewMembersPanel {
  panel: string;
  /** Members MADP learned about after this moment count as new (the admin's last "seen", else 24 hours ago). */
  since: string;
  total: number;
  /** New members per audience segment key. A member in two segments counts in both. */
  segments: { key: string; count: number }[];
  /** True when the admin has no teen access on this panel: teens are left out of every number. */
  teensHidden: boolean;
}

export interface NewMembersRecent {
  panel: string;
  segments: string[];
  country: string | null;
  /** When the member signed up on the panel. */
  signedUpAt: string | null;
  /** When MADP's sync brought the member in. */
  arrivedAt: string;
}

export interface NewMembersSummary {
  dataMode: 'demo' | 'live';
  checkedAt: string;
  total: number;
  panels: NewMembersPanel[];
  recent: NewMembersRecent[];
}

/**
 * A saved Members-table view: filters and sort under a name, per brand. Only list filters are kept, never a search for
 * one person (e-mail, phone, name or id), so a view holds no personal data.
 */
export const MemberViewParams = z
  .object({
    status: z.enum(['active', 'suspended', 'banned', 'archived']).optional(),
    category: z.string().trim().max(40).optional(),
    marketing: z.enum(['granted', 'withdrawn', 'unset']).optional(),
    country: z
      .string()
      .trim()
      .regex(/^[a-zA-Z]{2}$/)
      .optional(),
    from: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    to: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    /** Rolling sign-up window: the last N days, worked out when the view is opened ("new this week"). */
    lastDays: z.coerce.number().int().min(1).max(3650).optional(),
    qualityMin: z.coerce.number().int().min(0).max(200).optional(),
    qualityMax: z.coerce.number().int().min(0).max(200).optional(),
    inactiveSince: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    dueBefore: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    bornFrom: z.coerce.number().int().min(1900).max(2100).optional(),
    bornTo: z.coerce.number().int().min(1900).max(2100).optional(),
    gender: z.enum(['Male', 'Female', 'Other']).optional(),
    device: z.enum([...DEVICE_KINDS, 'unknown']).optional(),
    os: DeviceOs.optional(),
    ageMin: z.coerce.number().int().min(0).max(120).optional(),
    ageMax: z.coerce.number().int().min(0).max(120).optional(),
    tag: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9][a-z0-9 _-]{0,29}$/)
      .optional(),
    sort: z.string().trim().max(20).optional(),
    dir: z.enum(['asc', 'desc']).optional(),
  })
  .strict();
export type MemberViewParams = z.infer<typeof MemberViewParams>;

export const MemberViewCreate = z
  .object({
    name: z.string().trim().min(2).max(60),
    params: MemberViewParams,
    /** Shared views show for every admin of the brand; only the author can delete them. */
    shared: z.boolean().default(false),
  })
  .strict();
export type MemberViewCreate = z.infer<typeof MemberViewCreate>;

export interface MemberView {
  id: string;
  panel: string;
  name: string;
  params: MemberViewParams;
  shared: boolean;
  mine: boolean;
  createdBy: string;
  createdAt: string;
}

/** One line of the live activity feed. Never a name, e-mail or ticket text. */
export type ActivityItem = {
  id: string;
  panel: string;
  at: string;
} & (
  | { kind: 'signup'; segments: string[]; country: string | null }
  | { kind: 'survey_complete'; survey: string | null; points: number; country: string | null }
  | { kind: 'redemption'; points: number }
  | { kind: 'ticket'; ticketNo: string; category: string | null; priority: string; status: string }
);

export interface ActivityFeed {
  dataMode: 'demo' | 'live';
  checkedAt: string;
  items: ActivityItem[];
  /** Panels whose admin API did not answer: their tickets are missing this round. */
  unreachable: string[];
}

/** Possible duplicate accounts (same phone, e-mail, name and birth date, sign-up IP or device) per panel, for the red alert. */
export interface FraudAlertPanel {
  panel: string;
  /** Groups of two or more accounts that share a value, per rule. */
  groups: Partial<Record<'phone' | 'email' | 'name_dob' | 'ip' | 'device', number>>;
  /** Groups with an account that signed up since the admin last looked. */
  fresh: number;
  /** The newest sign-up in a group, if any. */
  latestAt: string | null;
  /** True when the panel found more groups than it listed. */
  more: boolean;
}
export interface FraudAlerts {
  checkedAt: string;
  total: number;
  panels: FraudAlertPanel[];
  unreachable: string[];
}

/** One day on one panel, for the daily summary. Counts only: never a name, e-mail or member id. */
export interface DailySummaryPanel {
  panel: string;
  signups: number;
  /** Sign-ups the day before, to show up or down. */
  signupsBefore: number;
  /** Average sign-ups per day over the 7 days before the chosen day. */
  signupsAvg7: number;
  bySegment: { segment: string; n: number }[];
  byCountry: { country: string; n: number }[];
  completes: number;
  completesBefore: number;
  /** Members with at least one survey complete that day. */
  activeMembers: number;
  pointsEarned: number;
  /** null when the admin has no points.read on this panel. */
  redemptions: { n: number; points: number } | null;
  /** The 14 days ending on the chosen day, oldest first. */
  trend: { day: string; signups: number; completes: number }[];
}

export interface DailySummary {
  dataMode: 'demo' | 'live';
  /** The chosen day (YYYY-MM-DD, India time). */
  day: string;
  timeZone: string;
  checkedAt: string;
  totals: {
    signups: number;
    signupsBefore: number;
    completes: number;
    completesBefore: number;
    activeMembers: number;
    pointsEarned: number;
  };
  panels: DailySummaryPanel[];
}

/** What an admin alert rule counts, on one panel, over the last hour or day. Counts only. */
export const AlertMetric = z.enum([
  'signups',
  'completes',
  'redemptions',
  'points_redeemed',
  'tickets_new',
  'tickets_waiting',
]);
export type AlertMetric = z.infer<typeof AlertMetric>;
export const ALERT_METRIC_LABELS: Record<AlertMetric, string> = {
  signups: 'New sign-ups',
  completes: 'Survey completes',
  redemptions: 'Redemptions',
  points_redeemed: 'Points redeemed',
  tickets_new: 'New support tickets',
  tickets_waiting: 'Tickets waiting for a person',
};
/** Metrics that count what is true right now; the rule's hour or day window does not apply to them. */
export const ALERT_METRIC_NOW: ReadonlySet<AlertMetric> = new Set(['tickets_waiting']);
export const AlertRuleInput = z
  .object({
    name: z.string().trim().min(3).max(80),
    /** Leave out to check every panel you can see, one by one. */
    panel: PanelCode.nullable().optional(),
    metric: AlertMetric,
    /** Sign-ups only: count just this segment (for example patient). */
    segment: z
      .string()
      .regex(/^[a-z][a-z0-9_ ]{0,39}$/)
      .nullable()
      .optional(),
    comparator: z.enum(['above', 'below']),
    threshold: z.number().int().min(0).max(1_000_000),
    window: z.enum(['hour', 'day']),
    enabled: z.boolean().optional(),
  })
  .strict();
export type AlertRuleInput = z.infer<typeof AlertRuleInput>;
export const AlertRuleMute = z
  .object({
    hours: z
      .number()
      .int()
      .min(0)
      .max(24 * 30),
  })
  .strict();
export type AlertRuleMute = z.infer<typeof AlertRuleMute>;

export interface AlertRuleView extends Required<Omit<AlertRuleInput, 'panel' | 'segment'>> {
  id: string;
  panel: string | null;
  segment: string | null;
  mutedUntil: string | null;
  updatedAt: string;
  /** The count right now on each panel the rule checks; null where you cannot see that metric. */
  current: { panel: string; value: number | null; firing: boolean }[];
}
export interface AlertRules {
  checkedAt: string;
  dataMode: 'demo' | 'live';
  rules: AlertRuleView[];
  /** Rules firing now (on, not muted), one line per panel. */
  firing: {
    ruleId: string;
    name: string;
    panel: string;
    metric: AlertMetric;
    value: number;
    threshold: number;
    comparator: 'above' | 'below';
    window: 'hour' | 'day';
  }[];
}
