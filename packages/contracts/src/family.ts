import { z } from 'zod';
import { PanelCode } from './panels.js';

/**
 * Parents and teens as survey audiences of their own (Kunal, 2 Jan 2027), next to adults:
 * - a parent or guardian is listed while their permission for a teen of 13 to 17 is active, and gets surveys only after
 *   a yes of their own, asked by MADP (the permission for the teen is not that yes);
 * - a teen gets a survey only on their own dashboard, after an admin approved that survey as fit for teens and free of
 *   health questions; the mail about it goes to the parent.
 * Students are adults whose employment status is Student: every rule for adults holds for them too.
 */
export const SURVEY_AUDIENCES = ['adults', 'parents', 'teens', 'students'] as const;
export const SurveyAudience = z.enum(SURVEY_AUDIENCES);
export type SurveyAudience = z.infer<typeof SurveyAudience>;
export const SURVEY_AUDIENCE_LABELS: Record<SurveyAudience, string> = {
  adults: 'Adults',
  parents: 'Parents',
  teens: 'Teens',
  students: 'Students',
};

/** Adult members with an account of their own: adults, and students among them. */
export const isAdultAudience = (a: SurveyAudience) => a === 'adults' || a === 'students';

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

/** What an admin can set for the automatic question, per panel. */
export const ParentAutoOptions = z
  .object({
    /** Days between the parent's permission and the first mail. */
    afterDays: z.number().int().min(1).max(30),
    /** How often in all, and how many days apart. Never more often than by hand. */
    times: z.number().int().min(1).max(PARENT_MAX_ASKS),
    gapDays: z.number().int().min(PARENT_ASK_GAP_DAYS).max(60),
    /** Only parents in these countries; empty for every country. */
    countries: z.array(z.lazy(() => ParentCountry)).max(250),
  })
  .strict();
export type ParentAutoOptions = z.infer<typeof ParentAutoOptions>;
export const PARENT_AUTO_DEFAULT: ParentAutoOptions = {
  afterDays: 3,
  times: PARENT_MAX_ASKS,
  gapDays: PARENT_ASK_GAP_DAYS,
  countries: [],
};

/** A parent's country in a filter: two letters, or `none` for parents whose panel gave no country. */
export const ParentCountry = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^([a-z]{2}|none)$/, 'a two-letter country code');

/** Asks parents whether they want surveys too. `ids`, or whoever fits the filters, or everyone who may be asked now. */
export const ParentAsk = z
  .object({
    panel: PanelCode.optional(),
    countries: z.array(ParentCountry).min(1).max(250).optional(),
    answer: z.enum(['not_asked', 'waiting']).optional(),
    ids: z.array(z.string().uuid()).min(1).max(1000).optional(),
    dryRun: z.boolean().default(true),
    reason: Reason.optional(),
  })
  .strict()
  .refine((b) => b.dryRun || !!b.reason, { message: 'Say why in a few words', path: ['reason'] });
export type ParentAsk = z.infer<typeof ParentAsk>;

/** The switch that lets MADP ask new parents by itself, per panel. Off until a Super Admin turns it on. */
export const ParentAutoUpdate = z
  .object({
    panel: PanelCode,
    live: z.boolean(),
    options: ParentAutoOptions.optional(),
    reason: Reason,
  })
  .strict();
export type ParentAutoUpdate = z.infer<typeof ParentAutoUpdate>;
export interface ParentAutoState {
  panel: string;
  live: boolean;
  /** When it was last turned on: only parents whose permission came after that are asked by themselves. */
  since: string | null;
  reason: string | null;
  options: ParentAutoOptions;
  /** Parents the next hourly run would ask. */
  due: number;
  /** Mails this automation has put in the queue so far. */
  asked: number;
  /** Sending control lets this panel's mails go out now (master and panel switch, and a mail server). */
  sending: boolean;
}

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
  /** Has a member account on this panel: their own, or one with the same e-mail. */
  member: boolean;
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
  auto: ParentAutoState[];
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
