import { z } from 'zod';
import { AttributeFilter, HealthAccessPurpose } from './audience.js';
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

/** Where one member of a Supply360 project stands, for the console. */
export const SURVEY_MEMBER_STATUSES = [
  'held',
  'waiting',
  'invited',
  'opened',
  'started',
  'completed',
  'ended',
  'bounced',
  'not_sent',
  'released',
] as const;
export type SurveyMemberStatus = (typeof SURVEY_MEMBER_STATUSES)[number];

/**
 * How a project's survey shows on the panels' Surveys page (24 Dec 2026). `live` is off until an admin turns it on.
 * `audience`: everyone Supply360 sends to, or only the members an admin chooses in MADP. While it is `chosen`, the
 * survey mail of the others is held too.
 */
export const Supply360PanelSettings = z
  .object({
    client: z.string().uuid(),
    project: projectRef,
    name: z.string().trim().min(2).max(160),
    minutes: z.number().int().min(1).max(600).nullable(),
    points: z.number().int().min(0).max(100_000),
    live: z.boolean(),
    audience: z.enum(['all', 'chosen']),
    reason: z.string().trim().min(5).max(500),
  })
  .strict();
export type Supply360PanelSettings = z.infer<typeof Supply360PanelSettings>;

/** Choose (or take back) members one by one, or the first `count` who are not chosen yet. */
export const Supply360Choose = z
  .object({
    client: z.string().uuid(),
    project: projectRef,
    chosen: z.boolean(),
    members: z.array(z.string().uuid()).max(500).default([]),
    count: z.number().int().min(1).max(5000).optional(),
    panel: PanelCode.optional(),
  })
  .strict()
  .refine((b) => (b.count ? b.chosen && !b.members.length : b.members.length > 0), 'Pick members, or a number of members to choose');
export type Supply360Choose = z.infer<typeof Supply360Choose>;

/** Points for members who finished the survey: added only once an admin approves them here. */
export const Supply360PointsDecision = z
  .object({
    client: z.string().uuid(),
    project: projectRef,
    members: z.array(z.string().uuid()).min(1).max(500),
    decision: z.enum(['approve', 'reject']),
    reason: z.string().trim().min(5).max(500),
  })
  .strict();
export type Supply360PointsDecision = z.infer<typeof Supply360PointsDecision>;

/** The card on the panel's Surveys page, as the panel last confirmed it. */
export interface Supply360Card {
  chosen: boolean;
  /** open, started, review, complete, terminate, overquota, rejected, withdrawn; null = not on the panel. */
  state: string | null;
  /** The next change still has to reach the panel. */
  syncing: boolean;
  error: string | null;
  points: number | null;
  /** The member finished and the points wait for an admin. */
  pointsWaiting: boolean;
  decision: 'approved' | 'rejected' | null;
}

export interface Supply360PanelView {
  name: string;
  minutes: number | null;
  points: number;
  live: boolean;
  audience: 'all' | 'chosen';
  chosen: number;
  onPanel: number;
  pointsWaiting: number;
  errors: number;
  /** Panels of this project whose build can't show the card yet. */
  unsupported: string[];
}

export interface Supply360Project {
  clientId: string;
  clientName: string;
  projectRef: string;
  dataMode: 'demo' | 'live';
  panels: string[];
  members: number;
  counts: Record<SurveyMemberStatus, number>;
  lastActivityAt: string;
}

export const Supply360MembersQuery = z.object({
  client: z.string().uuid(),
  project: projectRef,
  status: z.enum(SURVEY_MEMBER_STATUSES).optional(),
  panel: PanelCode.optional(),
  /** `points`: finished, points waiting for an admin. */
  card: z.enum(['chosen', 'points', 'errors']).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(25),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});
export type Supply360MembersQuery = z.infer<typeof Supply360MembersQuery>;

export interface Supply360Member {
  /** The panel membership: the id to choose or decide on. */
  memberId: string;
  personId: string;
  panel: string;
  /** Null without panellists.pii.read. */
  name: string | null;
  /** Always masked. */
  email: string | null;
  status: SurveyMemberStatus;
  /** Reason code behind `not_sent`, `bounced` and `ended`, or null. */
  reason: string | null;
  heldAt: string;
  sentAt: string | null;
  clickedAt: string | null;
  reminders: number;
  updatedAt: string;
  card: Supply360Card | null;
}

export interface Supply360MembersPage {
  project: Supply360Project;
  /** Null until an admin fills in the panel card of this project. */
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
});
export type ConsentCheck = z.infer<typeof ConsentCheck>;
