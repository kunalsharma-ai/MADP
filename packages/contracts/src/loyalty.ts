import { z } from 'zod';
import { PanelCode } from './panels.js';

/**
 * Loyalty (Milestone 5). Each panel's wallet stays the panel's: MADP keeps a read-only, append-only mirror per
 * panel membership and never adds balances across panels. Survey completes stay pending until the client's
 * approval is recorded here.
 */
export const LOYALTY_BUCKETS = ['pending', 'approved', 'reversed', 'redeemed'] as const;

export const LoyaltyPanelQuery = z.object({ panel: PanelCode.optional() });
export type LoyaltyPanelQuery = z.infer<typeof LoyaltyPanelQuery>;

export const SurveyApproval = z.object({
  surveySlug: z.string().trim().min(1).max(200),
  /** Where the approval came from (the client's sign-off), kept on every ledger line it writes. */
  note: z.string().trim().min(3).max(1000),
});
export type SurveyApproval = z.infer<typeof SurveyApproval>;

export const ReconcileRequest = z.object({ repair: z.boolean().default(false) });
export type ReconcileRequest = z.infer<typeof ReconcileRequest>;

/** Survey statuses as the panels report them; anything else is shown as it arrives. */
export const PARTICIPATION_STATUSES = ['complete', 'terminate', 'quota_full', 'started', 'invited'] as const;

/** One page of survey attempts across panels, newest first. Filters combine. */
export const ParticipationQuery = z.object({
  panel: PanelCode.optional(),
  status: z.string().trim().regex(/^[a-z_]{1,40}$/).optional(),
  survey: z.string().trim().min(1).max(200).optional(),
  personId: z.string().uuid().optional(),
  /** First and last day (India time) the attempt ended, or started when it has not ended. */
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  sort: z.enum(['when', 'panel', 'survey', 'result', 'points', 'loi']).default('when'),
  dir: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  size: z.coerce.number().int().min(10).max(100).default(50),
});
export type ParticipationQuery = z.infer<typeof ParticipationQuery>;
