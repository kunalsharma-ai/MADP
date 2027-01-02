import { z } from 'zod';
import { AttributeFilter, HealthAccessPurpose } from './audience.js';
import { DeviceKind, DeviceOs } from './devices.js';
import { SurveyAudience, TeenAge, type TeenSurveyStatus } from './family.js';
import { AudienceCategory, PanelCode } from './panels.js';

/**
 * MADP ↔ Supply360 (spec §12, Milestone 6). Supply360 is a separate product: it calls MADP as a service client
 * with signed requests and scoped permissions, and gets aggregate counts, eligibility results and pseudonymous
 * references only. It never receives names, e-mail addresses, phone numbers, answers or health data.
 *
 * Signing: `x-madp-client: <clientId>`, `x-madp-timestamp: <unix seconds>`, `x-madp-nonce: <8-64 chars>`,
 * `x-madp-signature: v1=<hex HMAC-SHA256(secret, "<ts>.<nonce>.<METHOD>.<path>.<sha256 hex of body>")>`.
 * A nonce is accepted once; timestamps more than 300 s away are refused. POST requests that write take an
 * `idempotency-key` header: the same key with the same body returns the first answer again.
 */
export const ServiceScope = z.enum([
  'attributes.read',
  'audience.counts',
  'audience.match',
  'reservations.write',
  'invitations.authorize',
  /** Asks MADP to e-mail authorised members their survey link (24 Dec 2026). MADP's sending switches decide. */
  'invitations.send',
  'participation.write',
  'consent.check',
  'integrations.health',
  /** Counts that filter on special-category (health) attributes, for study feasibility only. */
  'health.aggregate',
]);
export type ServiceScope = z.infer<typeof ServiceScope>;

export const ServiceClientCreate = z.object({
  name: z.string().trim().min(2).max(120),
  scopes: z.array(ServiceScope).min(1),
  panels: z.array(PanelCode).min(1),
  rateLimitPerMinute: z.number().int().min(1).max(6000).default(120),
});
export type ServiceClientCreate = z.infer<typeof ServiceClientCreate>;

const criteria = {
  panels: z.array(PanelCode).optional(),
  categories: z.array(AudienceCategory).optional(),
  countries: z.array(z.string().length(2)).optional(),
  verifiedEmailOnly: z.boolean().optional(),
  attributes: z.array(AttributeFilter).max(10).optional(),
  /** The device members last used, and its operating system. A member whose device is not known yet matches neither. */
  devices: z.array(DeviceKind).max(4).optional(),
  operatingSystems: z.array(DeviceOs).max(7).optional(),
  /**
   * Who the survey is for (2 Jan 2027); adults when left out. MADP repeats it in the answer: without it the MADP is too
   * old and answered for adults.
   */
  audience: SurveyAudience.optional(),
  /** Parents: of a teen of one of these ages. Teens: of one of these ages. */
  teenAges: z.array(TeenAge).max(5).optional(),
};

export const ServiceCountsRequest = z.object({ ...criteria, purpose: HealthAccessPurpose.optional() });
export type ServiceCountsRequest = z.infer<typeof ServiceCountsRequest>;

/** Supply360's own project reference, kept with reservations, invitations and events. */
const projectRef = z.string().trim().regex(/^[A-Za-z0-9._:-]{2,80}$/);
const ref = z.string().regex(/^ref_[A-Za-z0-9_-]{16,40}$/);

export const MatchRequest = z.object({
  ...criteria,
  projectRef,
  limit: z.number().int().min(1).max(5000).default(500),
  /**
   * One membership per person, for a project that uses several panels. A person already held or invited for this
   * project keeps that membership; their others are left out as `same_person`. The answer repeats the flag.
   */
  onePerPerson: z.boolean().optional(),
});
export type MatchRequest = z.infer<typeof MatchRequest>;

export const ReservationCreate = z.object({
  projectRef,
  refs: z.array(ref).min(1).max(5000),
  /** At most 14 days ahead. */
  expiresAt: z.string().datetime(),
  /** Refuses a ref (`same_person`) when its person is already held or invited for this project through another ref. */
  onePerPerson: z.boolean().optional(),
  /** The audience these refs were matched for. Teens: an admin of MADP approves the project before anything is sent. */
  audience: SurveyAudience.optional(),
});
export type ReservationCreate = z.infer<typeof ReservationCreate>;

export const InvitationAuthorize = z.object({
  reservationId: z.string().uuid(),
  refs: z.array(ref).min(1).max(5000),
});
export type InvitationAuthorize = z.infer<typeof InvitationAuthorize>;

export const SURVEY_DELIVERY_KINDS = ['invitation', 'reminder', 'reinvite'] as const;
export type SurveyDeliveryKind = (typeof SURVEY_DELIVERY_KINDS)[number];

/**
 * Hand-off of up to 500 authorised invitations of one project. `link` is Supply360's own participation link (an opaque
 * token). MADP checks every member again, writes the mail in the panel's look and sends it. The answer is
 * `{paused, results}`: `paused` (or a result `sending_off`) means nothing was taken because a sending switch is off.
 */
export const InvitationSend = z.object({
  projectRef,
  survey: z
    .object({
      /** The name members see on their Surveys page, written by Supply360's team. Never the client or a health topic. */
      name: z.string().trim().min(2).max(160).optional(),
      loiMinutes: z.number().positive().max(600).optional(),
      closesAt: z.string().datetime({ offset: true }).optional(),
    })
    .default({}),
  deliveries: z
    .array(
      z.object({
        invitationId: z.string().uuid(),
        kind: z.enum(SURVEY_DELIVERY_KINDS),
        channel: z.enum(['email', 'sms']).default('email'),
        link: z.string().min(8).max(2000),
        /**
         * What the member gets for a complete (26 Dec 2026). With it, the survey also shows on the member's own Surveys
         * page. Without it only the mail goes, as before.
         */
        points: z.number().int().min(0).max(100_000).optional(),
      }),
    )
    .min(1)
    .max(500)
    .refine((d) => new Set(d.map((x) => x.invitationId.toLowerCase())).size === d.length, 'One delivery per invitation in a call'),
});
export type InvitationSend = z.infer<typeof InvitationSend>;

export interface InvitationSendAnswer {
  paused: boolean;
  results: {
    invitationId: string;
    status: 'queued' | 'refused';
    messageId: string | null;
    notBefore: string | null;
    reason?: string;
  }[];
}

/** Lets a client send invitations, and where MADP posts its delivery reports (Supply360 shows this address). */
export const ServiceClientDelivery = z
  .object({
    send: z.boolean(),
    callbackUrl: z.string().trim().url().max(500).nullable(),
  })
  .strict()
  .refine((b) => !b.send || !!b.callbackUrl, 'Paste the Delivery reports URL from Supply360 first');
export type ServiceClientDelivery = z.infer<typeof ServiceClientDelivery>;

/** Where one member of a Supply360 project stands, for the console. Members only picked and never mailed are left out. */
export const SURVEY_MEMBER_STATUSES = [
  'waiting',
  'invited',
  'opened',
  'started',
  'completed',
  'ended',
  'bounced',
  'not_sent',
] as const;
export type SurveyMemberStatus = (typeof SURVEY_MEMBER_STATUSES)[number];

/**
 * Supply360's decision on members who finished (26 Dec 2026): `approve` adds the points the member was shown, `reject`
 * adds none. The amount is never repeated here, so a decision can't pay more than was offered. Safe to repeat.
 */
export const RewardDecisions = z.object({
  decisions: z
    .array(z.object({ invitationId: z.string().uuid(), decision: z.enum(['approve', 'reject']) }))
    .min(1)
    .max(500)
    .refine((d) => new Set(d.map((x) => x.invitationId.toLowerCase())).size === d.length, 'One decision per invitation in a call'),
});
export type RewardDecisions = z.infer<typeof RewardDecisions>;

/**
 * How a project stands in Supply360 (26 Dec 2026): `hold` takes its cards off the Surveys pages and keeps its mails
 * back until `open`; `closed` takes the cards off and drops the mails for good. Members who finished keep their points.
 */
export const PROJECT_STATES = ['open', 'hold', 'closed'] as const;
export type ProjectState = (typeof PROJECT_STATES)[number];
export const ProjectStateSet = z
  .object({
    projectRef,
    state: z.enum(PROJECT_STATES),
    /** The survey name members see; replaces the one on open cards. */
    name: z.string().trim().min(2).max(160).optional(),
    /** Goes up with every change, so a late repeat of an older call changes nothing. */
    version: z.number().int().min(1).max(2_000_000_000),
  })
  .strict();
export type ProjectStateSet = z.infer<typeof ProjectStateSet>;

export interface ProjectStateAnswer {
  projectRef: string;
  /** What holds now. A closed project stays closed. */
  state: ProjectState;
  version: number;
  /** False when MADP already had this version or a newer one, or the project is closed. */
  applied: boolean;
  mailsHeld: number;
  mailsReleased: number;
  mailsDropped: number;
}

export interface RewardDecisionsAnswer {
  results: {
    invitationId: string;
    /** `waiting`: MADP has no complete for this member yet; send the decision again later. */
    status: 'done' | 'waiting' | 'refused';
    points: number;
    reason?: string;
  }[];
}

/** Lets go of mails that wait because a project was set to "only members I choose" before 26 Dec 2026. */
export const Supply360Release = z
  .object({ client: z.string().uuid(), project: projectRef, reason: z.string().trim().min(5).max(500) })
  .strict();
export type Supply360Release = z.infer<typeof Supply360Release>;

/** The card on the panel's Surveys page, as the panel last confirmed it. */
export interface Supply360Card {
  /** open, started, review, complete, terminate, overquota, rejected, withdrawn; null = not on the panel. */
  state: string | null;
  /** The next change still has to reach the panel. */
  syncing: boolean;
  error: string | null;
  points: number | null;
  /** The member finished and the points wait for Supply360's decision. */
  pointsWaiting: boolean;
  decision: 'approved' | 'rejected' | null;
}

export interface Supply360PanelView {
  name: string;
  minutes: number | null;
  points: number;
  live: boolean;
  onPanel: number;
  pointsWaiting: number;
  errors: number;
  /** Mails still held by the old "only members I choose" setting; 0 for every newer project. */
  heldMails: number;
  /** Panels of this project whose build can't show the card yet. */
  unsupported: string[];
}

export interface Supply360Project {
  clientId: string;
  clientName: string;
  projectRef: string;
  /** The survey name members see, once Supply360 sent one. */
  name: string | null;
  /** As Supply360 last reported it; `open` until it reports anything. */
  state: ProjectState;
  dataMode: 'demo' | 'live';
  panels: string[];
  /** Who it went to: adults, parents, teens. */
  audiences: SurveyAudience[];
  /** Teens in this project: whether an admin approved it for them. */
  teenApproval: TeenSurveyStatus | null;
  members: number;
  counts: Record<SurveyMemberStatus, number>;
  lastActivityAt: string;
}

/** With a panel, only that panel's members and counts (the Surveys screen works on one brand). */
export const Supply360ProjectsQuery = z.object({ panel: PanelCode.optional() }).strict();
export type Supply360ProjectsQuery = z.infer<typeof Supply360ProjectsQuery>;

export const Supply360MembersQuery = z.object({
  client: z.string().uuid(),
  project: projectRef,
  status: z.enum(SURVEY_MEMBER_STATUSES).optional(),
  panel: PanelCode.optional(),
  /** `points`: finished, points waiting for Supply360. */
  card: z.enum(['points', 'errors']).optional(),
  /** The member code Supply360 shows (T2O-3FA9-C21B), or this client's reference. */
  q: z.string().trim().min(1).max(80).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(25),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});
export type Supply360MembersQuery = z.infer<typeof Supply360MembersQuery>;

export interface Supply360Member {
  /** The panel membership. */
  memberId: string;
  personId: string;
  panel: string;
  audience: SurveyAudience;
  /** The code Supply360 shows for this member (T2O-3FA9-C21B), from the client's reference; null without one. */
  code: string | null;
  /** Null without panellists.pii.read. */
  name: string | null;
  /** Always masked. */
  email: string | null;
  status: SurveyMemberStatus;
  /** Reason code behind `not_sent`, `bounced` and `ended`, or null. */
  reason: string | null;
  sentAt: string | null;
  clickedAt: string | null;
  reminders: number;
  updatedAt: string;
  card: Supply360Card | null;
}

export interface Supply360MembersPage {
  project: Supply360Project;
  /** Null until Supply360 sends the points of this project. */
  onPanel: Supply360PanelView | null;
  items: Supply360Member[];
  total: number;
  page: number;
  size: number;
  /** Names are shown only to admins who may read personal data. */
  namesShown: boolean;
}

export const PARTICIPATION_EVENTS = [
  'click',
  'start',
  'partial',
  'complete',
  'terminate',
  'quota_full',
  'quality_fail',
  'duplicate',
  'security_reject',
  'technical_error',
] as const;

export const ParticipationEvents = z.object({
  events: z
    .array(
      z.object({
        eventId: z.string().regex(/^[A-Za-z0-9._:-]{6,100}$/),
        invitationId: z.string().uuid(),
        event: z.enum(PARTICIPATION_EVENTS),
        occurredAt: z.string().datetime(),
      }),
    )
    .min(1)
    .max(1000),
});
export type ParticipationEvents = z.infer<typeof ParticipationEvents>;

export const ConsentCheck = z.object({
  refs: z.array(ref).min(1).max(5000),
  purpose: z.enum(['survey_invitation', 'email_marketing']),
  /** Who the refs were invited as; adults when left out. The answer repeats it, so an older MADP is noticed. */
  audience: SurveyAudience.optional(),
});
export type ConsentCheck = z.infer<typeof ConsentCheck>;

/**
 * Supply360's answer to a member's question about a survey. It becomes a draft reply on the member's support ticket;
 * a MADP agent reads it and sends it (or not). Plain text, no links to collect personal data.
 */
export const SurveyQuestionAnswer = z.object({ answer: z.string().trim().min(2).max(2000) });
export type SurveyQuestionAnswer = z.infer<typeof SurveyQuestionAnswer>;

/** A member's question as Supply360 receives it, on the delivery reports address: no name, e-mail or phone. */
export interface SurveyQuestionEvent {
  eventId: string;
  questionId: string;
  /** Supply360's own handle for the member: the invitation id MADP gave it. */
  invitationId: string;
  projectRef: string;
  panel: string;
  question: string;
  askedAt: string;
}
