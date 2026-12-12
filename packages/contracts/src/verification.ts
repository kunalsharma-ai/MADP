import { z } from 'zod';
import { PanelCode } from './panels.js';

/**
 * Verification and data quality (screen 8). Panels report e-mail and phone verification and a quality score; those
 * stay labelled "source-reported". MADP adds independent verification evidence (a licence or identity check that a
 * reviewer carried out), recorded by one admin and decided by another. Evidence never holds personal data: the
 * reference points to where the proof is kept (a ticket or registry lookup id).
 */
export const VERIFICATION_CLAIMS = ['identity', 'age', 'hcp_licence', 'employment'] as const;
export const VerificationClaim = z.enum(VERIFICATION_CLAIMS);
export type VerificationClaim = z.infer<typeof VerificationClaim>;

export const VERIFICATION_METHODS = [
  'document_check',
  'registry_lookup',
  'work_email',
  'video_call',
  'third_party_service',
] as const;
export const VerificationMethod = z.enum(VERIFICATION_METHODS);

export const EVIDENCE_STATUSES = ['pending', 'verified', 'rejected', 'revoked'] as const;
export const EvidenceStatus = z.enum(EVIDENCE_STATUSES);
export type EvidenceStatus = z.infer<typeof EvidenceStatus>;

export const EvidenceCreate = z.object({
  personId: z.string().uuid(),
  /** The brand whose member made the claim. The person must be a member of it. */
  panel: PanelCode,
  claim: VerificationClaim,
  method: VerificationMethod,
  /** Where the proof is kept, e.g. "Ticket 4411" or a registry lookup id. No personal data. */
  reference: z.string().trim().min(3).max(200),
  /** When the proof runs out, e.g. a licence's renewal date (YYYY-MM-DD). */
  expiresOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});
export type EvidenceCreate = z.infer<typeof EvidenceCreate>;

export const EvidenceDecision = z.object({
  decision: z.enum(['verified', 'rejected']),
  note: z.string().trim().min(3).max(500),
});
export type EvidenceDecision = z.infer<typeof EvidenceDecision>;

export const EvidenceRevoke = z.object({ note: z.string().trim().min(3).max(500) });
export type EvidenceRevoke = z.infer<typeof EvidenceRevoke>;

export const EvidenceQuery = z.object({
  panel: PanelCode.optional(),
  status: EvidenceStatus.optional(),
  personId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});
export type EvidenceQuery = z.infer<typeof EvidenceQuery>;

/**
 * Data quality checks MADP runs on its copy of each panel's member records. Thresholds follow the panel audits:
 * T2O and MFR accept ages 13 to 120 and start every member at a quality score of 100 (maximum 200).
 */
export const QUALITY_CHECKS = [
  'missing_country',
  'missing_birth_year',
  'implausible_age',
  'missing_timezone',
  'unknown_timezone',
  'no_email',
  'email_rejected',
  'shared_email_in_panel',
  'quality_below_default',
  'no_quality_score',
] as const;
export const QualityCheck = z.enum(QUALITY_CHECKS);
export type QualityCheck = z.infer<typeof QualityCheck>;

export const QualityQuery = z.object({ panel: PanelCode.optional() });
export type QualityQuery = z.infer<typeof QualityQuery>;

export const QualityDrillQuery = z.object({
  panel: PanelCode,
  check: QualityCheck,
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type QualityDrillQuery = z.infer<typeof QualityDrillQuery>;

/** The quality center's overview can be narrowed to one audience segment ("check before a survey"). */
export const QualityOverviewQuery = z.object({
  panel: PanelCode.optional(),
  segment: z
    .string()
    .regex(/^[a-z0-9_-]{1,60}$/i)
    .optional(),
});
export type QualityOverviewQuery = z.infer<typeof QualityOverviewQuery>;

/** Goals on the quality page: the panel's quality score, the share with a verified e-mail, the share with no problem. */
export const QUALITY_GOAL_METRICS = ['score', 'email_verified', 'clean'] as const;
export const QualityGoalPut = z.object({
  panel: PanelCode,
  metric: z.enum(QUALITY_GOAL_METRICS),
  /** 1-100, or null to remove the goal. */
  target: z.number().int().min(1).max(100).nullable(),
});
export type QualityGoalPut = z.infer<typeof QualityGoalPut>;

/**
 * A rule written as a sentence: "When a member has <check>, take <points> off their trust score." It is a draft until
 * a second admin approves it; only approved rules change scores. `panel` '*' means every panel.
 */
export const QualityRuleCreate = z.object({
  panel: z.union([PanelCode, z.literal('*')]),
  check: QualityCheck,
  points: z.number().int().min(0).max(50),
  note: z.string().trim().max(300).default(''),
});
export type QualityRuleCreate = z.infer<typeof QualityRuleCreate>;

export const QualityDecision = z.object({ decision: z.enum(['approve', 'reject']) });
export type QualityDecision = z.infer<typeof QualityDecision>;

/** Rule-based fixes MADP can preview. Applied only after a second admin approves. */
export const QUALITY_FIXES = ['timezone_from_country'] as const;
export const QualityFixCreate = z.object({ panel: PanelCode, kind: z.enum(QUALITY_FIXES) });
export type QualityFixCreate = z.infer<typeof QualityFixCreate>;

export const TRUST_LIGHTS = ['green', 'amber', 'red'] as const;
export const QualityMembersQuery = z.object({
  panel: PanelCode,
  light: z.enum(TRUST_LIGHTS).optional(),
  check: QualityCheck.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type QualityMembersQuery = z.infer<typeof QualityMembersQuery>;

export const QualityPanelQuery = z.object({ panel: PanelCode });
export type QualityPanelQuery = z.infer<typeof QualityPanelQuery>;

/** A "please check your details" reminder draft for members failing a profile check. Sends nothing by itself. */
export const QualityReminderDraft = z.object({ panel: PanelCode });
export type QualityReminderDraft = z.infer<typeof QualityReminderDraft>;

/**
 * Business website and company check (T2O and MFR business professionals). MADP checks the member's "Organisation
 * website" and company name answers with fixed rules (no AI) and an admin can decide by hand. Nothing goes to the
 * panel or the member.
 */
export const BUSINESS_AUTO_STATUSES = ['verified', 'needs_review', 'failed'] as const;
export const BusinessAutoStatus = z.enum(BUSINESS_AUTO_STATUSES);
export type BusinessAutoStatus = z.infer<typeof BusinessAutoStatus>;

export const BUSINESS_DECISIONS = ['approved', 'rejected', 'needs_info'] as const;
export const BusinessDecisionKind = z.enum(BUSINESS_DECISIONS);
export type BusinessDecisionKind = z.infer<typeof BusinessDecisionKind>;

/** The filter on the Panellist directory: the auto-check result or the admin's decision. */
export const BUSINESS_FILTERS = [
  'needs_review',
  'verified',
  'failed',
  'approved',
  'rejected',
  'needs_info',
] as const;
export const BusinessFilter = z.enum(BUSINESS_FILTERS);
export type BusinessFilter = z.infer<typeof BusinessFilter>;

export const BusinessDecision = z.object({
  panel: PanelCode,
  decision: BusinessDecisionKind,
  reason: z.string().trim().min(3).max(500),
});
export type BusinessDecision = z.infer<typeof BusinessDecision>;

export const BusinessRecheck = z.object({ panel: PanelCode });
export type BusinessRecheck = z.infer<typeof BusinessRecheck>;
