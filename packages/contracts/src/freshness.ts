import { z } from 'zod';
import { PanelCode } from './panels.js';

/** Missing attributes and freshness (screen 13). Default window: the 6-month recheck in the super admin spec. */
export const FreshnessQuery = z.object({
  panel: PanelCode.optional(),
  staleDays: z.coerce.number().int().min(7).max(730).default(180),
  /** Only members of this audience segment (category key). */
  segment: z.string().min(1).max(60).optional(),
});
export type FreshnessQuery = z.infer<typeof FreshnessQuery>;

/** A goal for one panel; a null target removes it. Targets are 0-100. */
export const FreshnessGoalPut = z.object({
  panel: PanelCode,
  metric: z.enum(['health', 'profiled', 'fresh']),
  target: z.number().int().min(1).max(100).nullable(),
});
export type FreshnessGoalPut = z.infer<typeof FreshnessGoalPut>;

/** "Ask again after N days" for one topic folder. Panel '*' means every panel; null days removes the rule. */
export const FreshnessRulePut = z.object({
  panel: z.union([PanelCode, z.literal('*')]).default('*'),
  topic: z.string().trim().min(1).max(120),
  maxAgeDays: z.number().int().min(7).max(1095).nullable(),
});
export type FreshnessRulePut = z.infer<typeof FreshnessRulePut>;

/** A bonus-points offer draft. A second admin approves or rejects it; no points move from MADP. */
export const FreshnessOfferCreate = z.object({
  panel: PanelCode,
  topic: z.string().trim().min(1).max(120).nullable().default(null),
  points: z.number().int().min(1).max(10_000),
  note: z.string().trim().max(500).default(''),
});
export type FreshnessOfferCreate = z.infer<typeof FreshnessOfferCreate>;

export const FreshnessOfferDecision = z.object({ decision: z.enum(['approve', 'reject']) });
export type FreshnessOfferDecision = z.infer<typeof FreshnessOfferDecision>;

/** Make a stale-profile reminder automation as a draft; it still goes through Lifecycle automations review. */
export const FreshnessReminderDraft = z.object({
  panel: PanelCode,
  days: z.number().int().min(7).max(730),
});
export type FreshnessReminderDraft = z.infer<typeof FreshnessReminderDraft>;
