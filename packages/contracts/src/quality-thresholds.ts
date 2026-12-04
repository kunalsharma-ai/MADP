import { z } from 'zod';
import { PanelCode } from './panels.js';
import { QualityRule } from './panel-admin.js';

/**
 * Quality thresholds (2026-12-04): every number behind a panel's quality score, kept per panel in MADP and changed only
 * with a reason and a second admin's approval.
 *
 * Two kinds of numbers:
 * - `madp`: what MADP itself uses. They take effect in MADP as soon as a change is approved (the flag-below limit on the
 *   Quality page and in the quality report, the score each rule suggests on the member page, and the minimum quality
 *   score a new survey starts with).
 * - `panel`: what the panel uses (scale, starting score, tiers, points per finished profile or survey). After approval
 *   MADP sends them to the panel through the Panel API Contract (1.7.0, `admin.quality_settings`). A panel that does not
 *   offer that capability keeps its own numbers; MADP shows "saved in MADP, waiting for the panel".
 */

/** The rules a panel accepts for a score change (POST /api/v1/admin/members/{id}/quality). */
export const QUALITY_RULES = QualityRule.options;

const Score = z.number().int().min(0).max(1000);

export const QualityTier = z.object({
  key: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9_-]{0,23}$/, 'a short key: letters, digits, - or _'),
  label: z.string().trim().min(1).max(40),
  min: Score,
});
export type QualityTier = z.infer<typeof QualityTier>;

export const QualityMadpThresholds = z.object({
  /** Members at or below this score are listed for review and counted as flagged. */
  flagBelow: Score,
  /** The score change each rule suggests on the member page (the admin can still type another number). */
  ruleDeltas: z.record(QualityRule, z.number().int().min(-200).max(200)),
  /** The minimum quality score a new survey starts with. null = no minimum. */
  surveyMinDefault: Score.nullable(),
});
export type QualityMadpThresholds = z.infer<typeof QualityMadpThresholds>;

export const QualityPanelThresholds = z.object({
  /** Highest score a member can reach. */
  scale: z.number().int().min(10).max(1000),
  /** The score a new member starts with. */
  startScore: Score,
  /** Tiers, lowest first; the first starts at 0. */
  tiers: z.array(QualityTier).min(1).max(8),
  /** Added once for every profile a member finishes. */
  perProfile: z.number().int().min(0).max(50),
  /** Added once for every survey a member completes. */
  perSurvey: z.number().int().min(0).max(50),
});
export type QualityPanelThresholds = z.infer<typeof QualityPanelThresholds>;

export const QualityThresholds = z
  .object({ madp: QualityMadpThresholds, panel: QualityPanelThresholds })
  .superRefine((v, ctx) => {
    const { scale, startScore, tiers } = v.panel;
    if (startScore > scale)
      ctx.addIssue({
        code: 'custom',
        path: ['panel', 'startScore'],
        message: 'The starting score is above the scale',
      });
    if (v.madp.flagBelow > scale)
      ctx.addIssue({
        code: 'custom',
        path: ['madp', 'flagBelow'],
        message: 'The flag-below limit is above the scale',
      });
    if (v.madp.surveyMinDefault != null && v.madp.surveyMinDefault > scale)
      ctx.addIssue({
        code: 'custom',
        path: ['madp', 'surveyMinDefault'],
        message: 'The survey minimum is above the scale',
      });
    if (tiers[0] && tiers[0].min !== 0)
      ctx.addIssue({
        code: 'custom',
        path: ['panel', 'tiers', 0, 'min'],
        message: 'The first tier starts at 0',
      });
    tiers.forEach((t, i) => {
      if (i > 0 && t.min <= tiers[i - 1]!.min)
        ctx.addIssue({
          code: 'custom',
          path: ['panel', 'tiers', i, 'min'],
          message: 'Each tier starts higher than the one before',
        });
      if (t.min > scale)
        ctx.addIssue({
          code: 'custom',
          path: ['panel', 'tiers', i, 'min'],
          message: 'A tier starts above the scale',
        });
    });
    if (new Set(tiers.map((t) => t.key)).size !== tiers.length)
      ctx.addIssue({ code: 'custom', path: ['panel', 'tiers'], message: 'Two tiers have the same key' });
  });
export type QualityThresholds = z.infer<typeof QualityThresholds>;

export const QualityThresholdQuery = z.object({ panel: PanelCode });
export type QualityThresholdQuery = z.infer<typeof QualityThresholdQuery>;

export const QualityThresholdDraft = z.object({
  panel: PanelCode,
  settings: QualityThresholds,
  reason: z.string().trim().min(10, 'Say why, in at least 10 characters').max(500),
});
export type QualityThresholdDraft = z.infer<typeof QualityThresholdDraft>;

export const QualityThresholdDecision = z.object({
  decision: z.enum(['approve', 'reject']),
  note: z.string().trim().max(300).optional(),
});
export type QualityThresholdDecision = z.infer<typeof QualityThresholdDecision>;

/** What happened when MADP sent approved panel numbers to the panel. */
export const QUALITY_PUSH_STATES = ['applied', 'not_supported', 'failed', 'unchanged'] as const;
export type QualityPushState = (typeof QUALITY_PUSH_STATES)[number];

/**
 * Built-in values: what the three panels use today (read from their code on 2026-12-04) and what MADP used before
 * this screen existed. They apply until an approved change replaces them.
 */
export const QUALITY_DEFAULT_MADP: QualityMadpThresholds = {
  flagBelow: 60,
  ruleDeltas: {
    speeding: -10,
    straightlining: -10,
    open_end_quality: -5,
    attention_check: -10,
    client_rejection: -15,
    duplicate_account: -50,
    manual_review: -5,
    restore: 10,
  },
  surveyMinDefault: null,
};
export const QUALITY_DEFAULT_PANEL: QualityPanelThresholds = {
  scale: 200,
  startScore: 100,
  tiers: [
    { key: 'bronze', label: 'Bronze', min: 0 },
    { key: 'silver', label: 'Silver', min: 90 },
    { key: 'gold', label: 'Gold', min: 120 },
    { key: 'platinum', label: 'Platinum', min: 160 },
  ],
  perProfile: 1,
  perSurvey: 0,
};
/**
 * MFR's server also adds 1 for every completed survey that is not a profile (member/profileCredit.js). MHO's member
 * area adds 1 per finished profile (5 in the HCP section) and nothing per survey.
 */
export const QUALITY_DEFAULT_PANEL_BY_CODE: Record<string, Partial<QualityPanelThresholds>> = {
  mfr: { perSurvey: 1 },
};

export interface QualityThresholdChange {
  id: string;
  panel: string;
  settings: QualityThresholds;
  reason: string;
  status: 'draft' | 'approved' | 'rejected';
  createdBy: string;
  createdByName: string | null;
  createdAt: string;
  decidedBy: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  pushState: QualityPushState | null;
  pushMessage: string | null;
}

export interface QualityThresholdView {
  panel: string;
  /** What applies now: the newest approved change, else the built-in values. */
  effective: QualityThresholds;
  /** Whether the effective values come from an approved change or the built-in defaults. */
  source: 'approved' | 'default';
  /** Built-in values for this panel, to compare against. */
  defaults: QualityThresholds;
  /** Whether the panel offers `admin.quality_settings` (contract 1.7.0). */
  panelTakesSettings: boolean;
  /** The numbers the panel itself reports right now (GET quality/tiers or quality/settings), or why they are missing. */
  panelLive: {
    scale: number | null;
    startScore: number | null;
    tiers: QualityTier[];
    perProfile?: number | null;
    perSurvey?: number | null;
  } | null;
  panelLiveError: string | null;
  /** Drafts waiting for a second admin. */
  pending: QualityThresholdChange[];
  /** The last decided changes, newest first. */
  history: QualityThresholdChange[];
}
