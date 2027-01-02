import { z } from 'zod';
import { PanelCode } from './panels.js';

/**
 * Parents and teens as survey audiences of their own (Kunal, 2 Jan 2027), next to adults:
 * - a parent or guardian is listed while their permission for a teen of 13 to 17 is active, and gets surveys only after
 *   a yes of their own, asked by MADP (the permission for the teen is not that yes);
 * - a teen gets a survey only on their own dashboard, after an admin approved that survey as fit for teens and free of
 *   health questions; the mail about it goes to the parent.
 */
export const SURVEY_AUDIENCES = ['adults', 'parents', 'teens'] as const;
export const SurveyAudience = z.enum(SURVEY_AUDIENCES);
export type SurveyAudience = z.infer<typeof SurveyAudience>;
export const SURVEY_AUDIENCE_LABELS: Record<SurveyAudience, string> = {
  adults: 'Adults',
  parents: 'Parents',
  teens: 'Teens',
};

export const TEEN_AGE_MIN = 13;
export const TEEN_AGE_MAX = 17;
export const TeenAge = z.number().int().min(TEEN_AGE_MIN).max(TEEN_AGE_MAX);

/** MADP asks a parent at most this often, and not again within this many days. */
export const PARENT_MAX_ASKS = 3;
export const PARENT_ASK_GAP_DAYS = 7;

/** Where a parent stands on surveys of their own. */
export const PARENT_ANSWERS = ['not_asked', 'waiting', 'yes', 'no'] as const;
export type ParentAnswer = (typeof PARENT_ANSWERS)[number];
export const PARENT_ANSWER_LABELS: Record<ParentAnswer, string> = {
  not_asked: 'Not asked yet',
  waiting: 'Asked, no answer yet',
  yes: 'Yes, wants surveys',
  no: 'No surveys',
};

const Reason = z.string().trim().min(5, 'Say why in a few words').max(500);

export const FamilyQuery = z.object({ panel: PanelCode.optional() }).strict();
export type FamilyQuery = z.infer<typeof FamilyQuery>;

/** Asks parents whether they want surveys too. Without `ids`: everyone who may be asked now. */
export const ParentAsk = z
  .object({
    panel: PanelCode.optional(),
    ids: z.array(z.string().uuid()).min(1).max(1000).optional(),
    dryRun: z.boolean().default(true),
    reason: Reason.optional(),
  })
  .strict()
  .refine((b) => b.dryRun || !!b.reason, { message: 'Say why in a few words', path: ['reason'] });
export type ParentAsk = z.infer<typeof ParentAsk>;

/** A parent told the team they want no surveys (any more). Only the parent can say yes. */
export const ParentStop = z.object({ reason: Reason }).strict();
export type ParentStop = z.infer<typeof ParentStop>;

export const FamilyRefresh = z.object({ panel: PanelCode.optional() }).strict();
export type FamilyRefresh = z.infer<typeof FamilyRefresh>;

export const TeenSurveyDecision = z
  .object({
    decision: z.enum(['approve', 'reject']),
    /** The admin read the survey: no health questions, and fit for 13 to 17. Needed to approve. */
    checked: z.boolean().default(false),
    reason: Reason,
  })
  .strict()
  .refine((b) => b.decision === 'reject' || b.checked, {
    message: 'Confirm that the survey has no health questions and suits teens of 13 to 17',
    path: ['checked'],
  });
export type TeenSurveyDecision = z.infer<typeof TeenSurveyDecision>;

/** How many Supply360 surveys one person got in this audience, and how far they came. */
export interface FamilySurveyCounts {
  sent: number;
  opened: number;
  completed: number;
  lastSentAt: string | null;
}

export interface ParentRow extends FamilySurveyCounts {
  id: string;
  personId: string;
  panel: string;
  /** Null without panellists.pii.read. */
  name: string | null;
  email: string | null;
  country: string | null;
  relation: string | null;
  /** The teens this parent gave permission for. */
  teens: { membershipId: string; personId: string; name: string | null; age: number | null }[];
  answer: ParentAnswer;
  answeredAt: string | null;
  askedCount: number;
  lastAskedAt: string | null;
  /** The parent has a member account of their own, so surveys also show on their dashboard and can carry points. */
  ownAccount: boolean;
  since: string | null;
}

export interface TeenRow extends FamilySurveyCounts {
  membershipId: string;
  personId: string;
  panel: string;
  name: string | null;
  email: string | null;
  age: number | null;
  country: string | null;
  device: string | null;
  os: string | null;
  parentId: string;
  parentName: string | null;
  parentEmail: string | null;
  relation: string | null;
  permissionAt: string | null;
  /** The parent stopped the survey mails for this teen: no surveys until they start them again. */
  stopped: boolean;
}

export interface FamilyPanelState {
  panel: string;
  /** False: the panel needs its new version, then Check contract on Panel connections. */
  supported: boolean;
  lastRefreshAt: string | null;
  error: string | null;
}

export interface ParentsView {
  dataMode: 'demo' | 'live';
  namesShown: boolean;
  panels: FamilyPanelState[];
  counts: Record<ParentAnswer, number>;
  items: ParentRow[];
}
/** How many parents there are and what they answered, per panel: numbers only, for the dashboard and Audience. */
export interface ParentsSummary {
  dataMode: 'demo' | 'live';
  parents: number;
  counts: Record<ParentAnswer, number>;
  byPanel: { panel: string; parents: number; yes: number }[];
  /** Parents whose first permission came in each of the last 12 weeks, oldest first. */
  weekly: number[];
  joinedLast30Days: number;
}
export interface TeensView {
  dataMode: 'demo' | 'live';
  namesShown: boolean;
  panels: FamilyPanelState[];
  items: TeenRow[];
}

export const PARENT_ASK_SKIPS = [
  'answered',
  'limit',
  'too_soon',
  'opted_out',
  'no_email',
  'demo',
  'sending_off',
] as const;
export type ParentAskSkip = (typeof PARENT_ASK_SKIPS)[number];
export interface ParentAskResult {
  dryRun: boolean;
  /** Asked now, or how many would be. */
  asked: number;
  skipped: Partial<Record<ParentAskSkip, number>>;
}

export const TEEN_SURVEY_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type TeenSurveyStatus = (typeof TEEN_SURVEY_STATUSES)[number];
export interface TeenSurveyRow {
  id: string;
  clientName: string;
  projectRef: string;
  /** The survey name teens will see, once Supply360 sent it. */
  name: string | null;
  panels: string[];
  teens: number;
  minutes: number | null;
  status: TeenSurveyStatus;
  askedAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  reason: string | null;
}
