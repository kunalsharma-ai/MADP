import { z } from 'zod';
import { PanelCode } from './panels.js';

/**
 * Live e-mail sending for MADP's own mailers: lifecycle automations, campaigns, one-off manual mails and test mails.
 *
 * Control stays with the owner. Nothing reaches a member unless ALL of these are on: the master Live switch, the
 * brand's Live switch, and (for an automation) that automation's own Live switch. All three start off. "Stop all"
 * turns the master switch off and cancels every message still waiting, at once. A test mail goes only to an address on
 * the test list and never to a member. The usual rules still apply to every member mail: consent (marketing mail only
 * to members who opted in), opt-outs, teens left out, frequency caps (per week and month) and quiet hours, plus a
 * per-brand daily limit. Every change needs a reason and is audited; every mail is a line in the member's timeline.
 */

const Reason = z.string().trim().min(5, 'Say why in a few words').max(500);

/** Master switch: on or off, with a reason. */
export const MailLiveUpdate = z.object({ live: z.boolean(), reason: Reason }).strict();
export type MailLiveUpdate = z.infer<typeof MailLiveUpdate>;

/** One brand: its Live switch and its daily limit. */
export const MailPanelUpdate = z
  .object({
    live: z.boolean().optional(),
    dailyLimit: z.number().int().min(1).max(200_000).optional(),
    reason: Reason,
  })
  .strict()
  .refine((b) => b.live !== undefined || b.dailyLimit !== undefined, 'Change the switch or the daily limit');
export type MailPanelUpdate = z.infer<typeof MailPanelUpdate>;

/** Addresses that may receive test mails (the owner's and the team's own inboxes). */
export const MailTestAddresses = z
  .object({
    addresses: z.array(z.string().trim().toLowerCase().email()).max(10),
    reason: Reason,
  })
  .strict();
export type MailTestAddresses = z.infer<typeof MailTestAddresses>;

/** Emergency stop: master switch off and every waiting message cancelled. */
export const MailStopAll = z.object({ reason: Reason }).strict();
export type MailStopAll = z.infer<typeof MailStopAll>;

/** An automation's own Live switch, and the steps to skip (by their day) while it sends. */
export const AutomationSendingUpdate = z
  .object({
    live: z.boolean().optional(),
    skipSteps: z.array(z.number().int().min(0).max(730)).max(8).optional(),
    reason: Reason,
  })
  .strict()
  .refine((b) => b.live !== undefined || b.skipSteps !== undefined, 'Change the switch or the skipped steps');
export type AutomationSendingUpdate = z.infer<typeof AutomationSendingUpdate>;

/** A test mail of one approved (or draft) template version to one address on the test list. */
export const MailTestSend = z
  .object({
    templateVersionId: z.string().uuid(),
    to: z.string().trim().toLowerCase().email(),
  })
  .strict();
export type MailTestSend = z.infer<typeof MailTestSend>;

/**
 * A one-off mail by hand to one member of one brand, found by the e-mail they registered with or by their MADP member
 * id. `preview: true` (the default) only says whether it would go and why not; nothing is queued.
 */
export const ManualMemberSend = z
  .object({
    panel: PanelCode,
    templateVersionId: z.string().uuid(),
    member: z.string().trim().min(3).max(320),
    preview: z.boolean().default(true),
    reason: Reason,
  })
  .strict();
export type ManualMemberSend = z.infer<typeof ManualMemberSend>;

/** Sending an approved campaign for real (to its segment and countries). A dry run first is the campaign's own Run. */
export const CampaignSend = z.object({ reason: Reason }).strict();
export type CampaignSend = z.infer<typeof CampaignSend>;

/** Running one automation now, for real (only while its Live switches are on). */
export const AutomationSendNow = z.object({ reason: Reason }).strict();
export type AutomationSendNow = z.infer<typeof AutomationSendNow>;

/** Cancel one waiting message. */
export const MailCancel = z.object({ reason: Reason }).strict();
export type MailCancel = z.infer<typeof MailCancel>;

/**
 * A mail's status in the Queue and log. `panel_sent` and `panel_failed` (17 Dec 2026) are mails a panel sends itself
 * from its own mail server when MADP asks it to (MFR's guardian Remind and Renew): MADP never sends or retries them and
 * they do not count towards the brand's daily limit. They are listed so an admin can see whether the mail went.
 */
export const MAIL_STATUSES = [
  'queued',
  /** A Supply360 survey mail that waits until an admin chooses the member (24 Dec 2026). */
  'held',
  'sending',
  'sent',
  'failed',
  'cancelled',
  'skipped',
  'panel_sent',
  'panel_failed',
] as const;
export type MailStatus = (typeof MAIL_STATUSES)[number];

export const MailQueueQuery = z.object({
  panel: PanelCode.optional(),
  status: z.enum(MAIL_STATUSES).optional(),
  /** Part of the subject, or of the masked address as the list shows it. */
  q: z.string().trim().min(1).max(80).optional(),
  /** First and last day (India time) the mail went, or is due to go. */
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  /** Without one the newest mail comes first. */
  sort: z.enum(['panel', 'to', 'subject', 'status', 'when']).optional(),
  dir: z.enum(['asc', 'desc']).default('desc'),
  /** Page size. */
  limit: z.coerce.number().int().min(1).max(200).default(50),
  /** 1-based page (Queue and log pages, 11 Dec 2026). */
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});
export type MailQueueQuery = z.infer<typeof MailQueueQuery>;

/** Where a mail came from. */
/** `support`: a ticket reply or "solved" mail from the Ticket desk (9 Dec 2026). */
/** `guardian`: a reminder to a teen's parent or guardian (11 Dec 2026), never to the teen. */
/** `account`: the member's account is on hold, deactivated, deleted or active again (Data requests, 14 Dec 2026). */
/** `supply360`: a survey invitation, reminder or reinvite handed over by Supply360 (24 Dec 2026). */
export const MAIL_SOURCES = [
  'automation',
  'campaign',
  'manual',
  'test',
  'support',
  'guardian',
  'account',
  'supply360',
] as const;
export type MailSource = (typeof MAIL_SOURCES)[number];

export interface MailPanelControl {
  panel: string;
  name: string;
  live: boolean;
  dailyLimit: number;
  /** Member mails handed to the mail server in the last 24 hours. */
  sentLast24h: number;
  queued: number;
  /** The From address this brand's mails use (Support settings, else Brands & settings). */
  from: string | null;
  /** Which mail server this brand's mails use: its own, the shared one, or none ready (saved and switched on). */
  smtp: 'own' | 'shared' | 'none';
  /** Contact rules that apply to every non-service mail of this brand. */
  policy: { maxPerWeek: number; maxPerMonth: number; quietStartHour: number; quietEndHour: number };
  updatedAt: string | null;
  reason: string | null;
}

export interface MailControlView {
  live: boolean;
  reason: string | null;
  updatedAt: string | null;
  /** SMTP from Support settings: saved and switched on, shared or for at least one brand. */
  smtpReady: boolean;
  testAddresses: string[];
  /** Supply360 survey invitations have their own switch next to the master and brand ones. Off by default. */
  supply360: { live: boolean; reason: string | null; updatedAt: string | null };
  /** The data this MADP holds: DEMO members are never e-mailed, whatever the switches say. */
  dataMode: string;
  panels: MailPanelControl[];
  totals: Record<MailStatus, number>;
  canFlip: boolean;
  canSend: boolean;
}

export interface MailQueueItem {
  id: string;
  panel: string;
  source: MailSource;
  status: string;
  /** Masked address. */
  to: string | null;
  subject: string;
  automation: string | null;
  step: number | null;
  campaign: string | null;
  notBefore: string;
  sentAt: string | null;
  attempts: number;
  lastError: string | null;
  reason: string | null;
  createdAt: string;
  /** Why it has this status, in plain words, for the hover card on the status badge. */
  why: MailStatusReason;
}

/** Why a queued mail waits, why one failed, or why it was cancelled or skipped. Never holds a secret or a full address. */
export interface MailStatusReason {
  title: string;
  detail: string | null;
  /** The mail server's own words, with addresses masked and anything secret removed. */
  error: string | null;
  /** A time that goes with the title (planned send, next try, sent at). */
  at: string | null;
}

export interface MailQueuePage {
  items: MailQueueItem[];
  total: number;
  page: number;
  size: number;
}
