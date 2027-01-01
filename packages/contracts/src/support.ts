import { z } from 'zod';

/**
 * Automated support tickets (build spec "MADP Automated Support Ticket System", 2 Dec 2026).
 *
 * Each panel collects the ticket, MADP's rule engine answers it, and the panel shows the reply. No AI: the member's
 * category, the member's own data from the panel and fixed rules written by the support team decide every reply.
 * Panels call MADP's intake routes server to server with a signed request; browsers never call MADP.
 */

export const SUPPORT_LANGUAGES = ['en', 'hi'] as const;
export const SupportLanguage = z.enum(SUPPORT_LANGUAGES);
export type SupportLanguage = z.infer<typeof SupportLanguage>;

export const TICKET_STATUSES = [
  'NEW',
  'AUTO_REPLIED',
  'AWAITING_MEMBER',
  'ESCALATED',
  'AGENT_REPLIED',
  'RESOLVED_AUTO',
  'RESOLVED_AGENT',
  'REOPENED',
  'CLOSED',
] as const;
export const SupportTicketStatus = z.enum(TICKET_STATUSES);
export type SupportTicketStatus = z.infer<typeof SupportTicketStatus>;

/** Statuses a rule may set when it replies. */
export const RULE_NEXT_STATUSES = ['AUTO_REPLIED', 'AWAITING_MEMBER', 'RESOLVED_AUTO'] as const;

export const OPEN_STATUSES: readonly SupportTicketStatus[] = [
  'NEW',
  'AUTO_REPLIED',
  'AWAITING_MEMBER',
  'ESCALATED',
  'AGENT_REPLIED',
  'REOPENED',
];
export const SOLVED_STATUSES: readonly SupportTicketStatus[] = ['RESOLVED_AUTO', 'RESOLVED_AGENT', 'CLOSED'];

/** What the member sees (spec 18.2). Members never see internal words such as ESCALATED, AUTO or HUMAN. */
export const MEMBER_STATUS_LABEL: Record<SupportTicketStatus, string> = {
  NEW: 'Sent',
  AUTO_REPLIED: 'Replied',
  AGENT_REPLIED: 'Replied',
  AWAITING_MEMBER: 'Waiting for you',
  ESCALATED: 'Our team is on it',
  REOPENED: 'Our team is on it',
  RESOLVED_AUTO: 'Solved',
  RESOLVED_AGENT: 'Solved',
  CLOSED: 'Solved',
};

export const AutomationMode = z.enum(['AUTO', 'HUMAN']);
export type AutomationMode = z.infer<typeof AutomationMode>;

/** Why a ticket went to a person (spec 15.2). */
export const HANDOFF_REASONS = [
  'AUTOMATION_OFF',
  'INTENT_OFF',
  'SENSITIVE',
  'NO_INTENT',
  'NOT_SOLVED_TWICE',
  'RULE_ESCALATE',
  'ACTION_FAILED',
  'PANEL_API_DOWN',
  'TEMPLATE_ERROR',
  'ENGINE_ERROR',
  'FOLLOW_UP',
  'REOPENED',
  'REPEATED_ISSUE',
  'TAKEN_OVER',
  'RATE_LIMITED',
] as const;
export type HandoffReason = (typeof HANDOFF_REASONS)[number];

/** Actions a panel may carry out for MADP. A panel refuses any other code. */
export const SUPPORT_ACTION_CODES = [
  'RESEND_VOUCHER',
  'REOPEN_REDEMPTION',
  'CREDIT_POINTS',
  'CREDIT_BONUS',
  'SEND_RESET_LINK',
  'SEND_CHANGE_CONTACT_LINK',
  'RESEND_OTP',
  'SEND_FRESH_SURVEY_LINK',
  'UNSUBSCRIBE_EMAILS',
] as const;
export const SupportActionCode = z.enum(SUPPORT_ACTION_CODES);
export type SupportActionCode = z.infer<typeof SupportActionCode>;
/**
 * A rule's action: a panel action, "ESCALATE" (hand to a person with the rule's reply as the acknowledgement), "FLAG"
 * (reply, and flag the ticket for the team), "CLARIFY" (show the clarification menu) or none.
 */
export const RULE_CONTROL_ACTIONS = ['ESCALATE', 'FLAG', 'CLARIFY'] as const;
export const RuleAction = z.union([SupportActionCode, z.enum(RULE_CONTROL_ACTIONS)]);
/** Actions that move points: they need a value and count toward the daily total. */
export const VALUE_ACTIONS: readonly SupportActionCode[] = ['CREDIT_POINTS', 'CREDIT_BONUS'];

export const RULE_OPERATORS = [
  '=',
  '!=',
  '>',
  '<',
  '>=',
  '<=',
  'in',
  'not_in',
  'is_empty',
  'not_empty',
  'days_since >',
  'days_since <=',
  /** The ticket's text contains any of these words or phrases. */
  'contains_any',
] as const;
export const RuleOperator = z.enum(RULE_OPERATORS);
export const RuleCondition = z.object({
  field: z.string().trim().min(1).max(80),
  op: RuleOperator,
  value: z.unknown().optional(),
});
export type RuleCondition = z.infer<typeof RuleCondition>;

// ---- member snapshot (the panel's answer, spec 7.2) --------------------------------------------------------------

const Day = z.string().max(40).nullable().optional();
export const SupportSnapshot = z.object({
  member_id: z.string().max(80),
  first_name: z.string().max(80).nullable().optional(),
  country: z.string().max(8).nullable().optional(),
  language: z.string().max(8).nullable().optional(),
  account_status: z.string().max(40),
  fraud_flag: z.boolean(),
  email_verified: z.boolean().nullable().optional(),
  /** Masked, e.g. k****@gmail.com. Never the full address. */
  email_masked: z.string().max(190).nullable().optional(),
  is_hcp: z.boolean().nullable().optional(),
  points_balance: z.number().nullable().optional(),
  redeem_threshold: z.number().nullable().optional(),
  currency: z.string().max(8).nullable().optional(),
  last_otp_at: Day,
  invitations_30d: z.number().nullable().optional(),
  profile: z
    .object({
      completion_pct: z.number().nullable().optional(),
      pending_sections: z.array(z.string().max(80)).max(40).optional(),
      bonus_eligible: z.boolean().nullable().optional(),
      bonus_credited: z.boolean().nullable().optional(),
      bonus_points: z.number().nullable().optional(),
    })
    .nullable()
    .optional(),
  survey: z
    .object({
      survey_ref: z.string().max(40),
      status: z.string().max(40),
      open: z.boolean().nullable().optional(),
      completed_at: Day,
      points_expected: z.number().nullable().optional(),
      points_credited: z.number().nullable().optional(),
      validation_days: z.number().nullable().optional(),
      consolation_points: z.number().nullable().optional(),
      fresh_link_count: z.number().nullable().optional(),
    })
    .nullable()
    .optional(),
  redemption: z
    .object({
      redemption_ref: z.string().max(40),
      status: z.string().max(40),
      requested_at: Day,
      sent_at: Day,
      method: z.string().max(80).nullable().optional(),
      amount: z.string().max(40).nullable().optional(),
      sent_to: z.string().max(190).nullable().optional(),
      processing_days: z.number().nullable().optional(),
      resend_count: z.number().nullable().optional(),
      fail_reason: z.string().max(200).nullable().optional(),
    })
    .nullable()
    .optional(),
  ledger_90d: z
    .array(
      z.object({
        date: z.string().max(40),
        points: z.number(),
        reason_code: z.string().max(60),
        reason: z.string().max(200).nullable().optional(),
      }),
    )
    .max(100)
    .optional(),
  referral: z
    .object({
      status: z.string().max(40),
      referee_completed: z.boolean().nullable().optional(),
      bonus_credited: z.boolean().nullable().optional(),
      bonus_points: z.number().nullable().optional(),
    })
    .nullable()
    .optional(),
  hcp: z
    .object({
      verification_status: z.string().max(40).nullable().optional(),
      expected_by: Day,
      reject_reason: z.string().max(200).nullable().optional(),
      payment_days: z.number().nullable().optional(),
    })
    .nullable()
    .optional(),
  reward_options: z.array(z.string().max(80)).max(30).optional(),
  min_redemption: z.number().nullable().optional(),
});
export type SupportSnapshot = z.infer<typeof SupportSnapshot>;

/** Body of the panel's Action route. `idempotency_key` repeats return the first result. */
export const SupportActionRequest = z.object({
  action_code: SupportActionCode,
  member_id: z.string().max(80),
  ref: z.string().max(40),
  value: z.number().int().nonnegative().nullable(),
  reason: z.string().max(200),
  ticket_no: z.string().max(24),
  idempotency_key: z.string().max(120),
});
export type SupportActionRequest = z.infer<typeof SupportActionRequest>;
export const SupportActionResult = z.object({ ok: z.boolean(), detail: z.string().max(500).optional() });

// ---- panel -> MADP intake ----------------------------------------------------------------------------------------

const MemberId = z.string().trim().min(1).max(80);
export const IntakeAttachment = z.object({
  name: z.string().trim().max(120),
  type: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  /** Base64 of the image, 2 MB at most once decoded. */
  data: z.string().max(2_800_000),
});
export const IntakeTicketCreate = z.object({
  member_id: MemberId,
  member_email: z.email().max(190),
  member_first_name: z.string().trim().max(80).nullable().optional(),
  language: SupportLanguage.default('en'),
  category: z.string().trim().min(1).max(40),
  sub_category: z.string().trim().max(60).nullable().optional(),
  survey_ref: z.string().trim().max(40).nullable().optional(),
  redemption_ref: z.string().trim().max(40).nullable().optional(),
  message: z.string().trim().max(1000).nullable().optional(),
  attachment: IntakeAttachment.nullable().optional(),
  /** The hidden honeypot field of the form. Anything in it marks the ticket as spam. */
  website: z.string().max(200).optional(),
});
export type IntakeTicketCreate = z.infer<typeof IntakeTicketCreate>;
export const IntakeMessage = z.object({
  member_id: MemberId,
  message: z.string().trim().min(1).max(1000),
  attachment: IntakeAttachment.nullable().optional(),
});
export const IntakeFeedback = z.object({ member_id: MemberId, solved: z.boolean() });
export const IntakeClarify = z.object({
  member_id: MemberId,
  /** An intent code from the menu, or "OTHER" for "Something else". */
  intent_code: z.string().trim().min(1).max(10),
  /** Answers to the two follow-up questions after "Something else". */
  about: z.enum(['points', 'rewards', 'survey', 'account', 'other']).optional(),
  recent: z.boolean().optional(),
});
export const IntakeMember = z.object({ member_id: MemberId });

// ---- admin -------------------------------------------------------------------------------------------------------

export const SupportInboxQuery = z.object({
  panel: z.string().max(16).optional(),
  status: z.string().max(40).optional(),
  view: z.enum(['all', 'needs_human', 'mine', 'auto', 'breach', 'drafts', 'open', 'solved']).optional(),
  intent: z.string().max(10).optional(),
  priority: z.coerce.number().int().min(1).max(5).optional(),
  q: z.string().max(80).optional(),
  from: z.string().max(10).optional(),
  to: z.string().max(10).optional(),
  /** Without one, tickets waiting for a person come first, by priority and how soon the reply is due. */
  sort: z.enum(['ticket', 'panel', 'topic', 'status', 'due', 'updated']).optional(),
  dir: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).max(10_000).optional(),
});
export const SupportAgentReply = z.object({
  body: z.string().trim().min(1).max(5000),
  /** Close the ticket with this reply. */
  resolve: z.boolean().optional(),
  readyReplyId: z.string().uuid().optional(),
});
export const SupportNote = z.object({ body: z.string().trim().min(1).max(5000) });
export const SupportReason = z.object({ reason: z.string().trim().min(3).max(255) });
export const SupportAssign = z.object({ agentId: z.string().uuid().nullable() });
export const SupportDraftSend = z.object({ body: z.string().trim().min(1).max(5000).optional() });

export const SupportSwitchScope = z.enum(['global', 'panel', 'intent']);
export const SupportSwitchUpdate = z.object({
  scope: SupportSwitchScope,
  panel: z.string().max(16).default(''),
  intentCode: z.string().max(10).default(''),
  enabled: z.boolean().optional(),
  /** Timed pause: off until this time, then on again by itself. Null clears it. */
  pausedUntil: z.iso.datetime({ offset: true }).nullable().optional(),
  ackWhenOff: z.boolean().optional(),
  requireApproval: z.boolean().optional(),
  incidentMessage: z.string().trim().max(1000).nullable().optional(),
  incidentUntil: z.iso.datetime({ offset: true }).nullable().optional(),
  reason: z.string().trim().min(3).max(255),
});

const Code = z
  .string()
  .trim()
  .regex(/^[A-Z][A-Z0-9_]{0,9}$/, 'an intent code like R1');
const PanelScope = z.array(z.string().max(16)).min(1).max(20);
export const SupportIntentInput = z.object({
  code: Code,
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(1).max(40),
  subCategory: z.string().trim().min(1).max(60),
  panelScope: PanelScope,
  memberLabelEn: z.string().trim().min(2).max(120),
  memberLabelHi: z.string().trim().max(120).nullable().optional(),
  active: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(999).default(100),
});
export const SupportKeywordInput = z.object({
  intentCode: Code,
  keyword: z.string().trim().toLowerCase().min(2).max(80),
  language: SupportLanguage.default('en'),
  weight: z.number().int().min(1).max(5).default(2),
});
export const SupportSynonymInput = z.object({
  word: z.string().trim().toLowerCase().min(2).max(80),
  mapsTo: z.string().trim().toLowerCase().min(2).max(80),
});
export const SupportWordInput = z.object({
  word: z.string().trim().toLowerCase().min(2).max(80),
  language: SupportLanguage.default('en'),
});
export const SupportIntentTest = z.object({
  panel: z.string().max(16),
  message: z.string().max(1000),
  category: z.string().max(40).optional(),
  subCategory: z.string().max(60).optional(),
});

export const SupportRuleInput = z.object({
  id: z
    .string()
    .trim()
    .regex(/^[A-Z][A-Z0-9]{0,9}-[0-9A-Z]{1,8}$/, 'a rule id like R1-40'),
  intentCode: Code,
  panelScope: PanelScope,
  priority: z.number().int().min(0).max(9999),
  conditions: z.array(RuleCondition).max(20),
  actionCode: RuleAction.nullable(),
  /** For a value action: a number, or a snapshot field such as survey.points_expected. */
  actionValue: z
    .union([z.number().int().nonnegative(), z.string().max(80)])
    .nullable()
    .optional(),
  templateKey: z.string().trim().min(3).max(40),
  failTemplateKey: z.string().trim().min(3).max(40).default('TPL-ESCALATED'),
  nextStatus: z.enum(RULE_NEXT_STATUSES).default('AUTO_REPLIED'),
  active: z.boolean().default(true),
  note: z.string().max(500).default(''),
  reason: z.string().trim().max(255).optional(),
});
export type SupportRuleInput = z.infer<typeof SupportRuleInput>;

export const SupportTemplateInput = z.object({
  templateKey: z
    .string()
    .trim()
    .regex(/^TPL-[A-Z0-9-]{2,36}$/, 'a key like TPL-R1-SENT'),
  panel: z.string().max(16),
  language: SupportLanguage,
  variantNo: z.number().int().min(1).max(9),
  subject: z.string().trim().min(2).max(150),
  body: z.string().trim().min(10).max(5000),
  active: z.boolean().default(true),
  reason: z.string().trim().max(255).optional(),
});
export const SupportTemplatePreview = z.object({
  panel: z.string().max(16),
  subject: z.string().max(150),
  body: z.string().max(5000),
  ticketNo: z.string().max(24).optional(),
});

export const SupportFaqInput = z.object({
  panel: z.string().max(16),
  language: SupportLanguage,
  topic: z.enum(['points', 'rewards', 'surveys', 'profile', 'account', 'other']),
  title: z.string().trim().min(5).max(200),
  body: z.string().trim().min(10).max(8000),
  keywords: z.array(z.string().trim().toLowerCase().min(2).max(60)).max(30).default([]),
  active: z.boolean().default(true),
});

export const SupportLimitInput = z.object({
  actionCode: SupportActionCode,
  panel: z.string().max(16).default(''),
  maxCount: z.number().int().min(0).max(1000),
  windowHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 365),
  per: z.enum(['member', 'ref']),
  maxValue: z.number().int().min(0).nullable(),
  dailyTotalValue: z.number().int().min(0).nullable(),
  active: z.boolean(),
  reason: z.string().trim().min(3).max(255),
});

export const SupportReadyReplyInput = z.object({
  title: z.string().trim().min(2).max(120),
  body: z.string().trim().min(5).max(5000),
  panel: z.string().max(16).default(''),
  language: SupportLanguage.default('en'),
  intentCode: z.string().max(10).default(''),
  active: z.boolean().default(true),
});

export const SupportSuggestion = z.object({
  intentCode: Code,
  keywords: z.array(z.string().trim().toLowerCase().min(2).max(80)).max(20).default([]),
  subject: z.string().trim().max(150).default(''),
  body: z.string().trim().max(5000).default(''),
  note: z.string().trim().max(500).default(''),
});
export const SupportSuggestionDecision = z.object({
  approve: z.boolean(),
  note: z.string().trim().max(500).default(''),
});

/** Support settings a lead may change (spec 11, Settings). Secrets have their own routes and are never returned. */
export const SupportSettingsInput = z.object({
  slaHours: z.record(z.string(), z.number().min(1).max(720)).optional(),
  hcpSlaHours: z.number().min(1).max(720).optional(),
  businessHours: z
    .object({
      days: z.array(z.number().int().min(0).max(6)).max(7),
      start: z.string().regex(/^\d{2}:\d{2}$/),
      end: z.string().regex(/^\d{2}:\d{2}$/),
      label: z.string().max(80),
    })
    .optional(),
  holidays: z
    .array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .max(100)
    .optional(),
  replyDelaySeconds: z.number().int().min(0).max(180).optional(),
  autoCloseHours: z.number().int().min(24).max(720).optional(),
  reopenDays: z.number().int().min(1).max(30).optional(),
  ticketsPerMemberPerDay: z.number().int().min(1).max(50).optional(),
  lockMinutes: z.number().int().min(1).max(60).optional(),
  alertEmails: z.array(z.email()).max(20).optional(),
  /** Per panel: signature, links shown in replies. */
  panels: z
    .record(
      z.string(),
      z.object({
        signature: z.string().max(120).optional(),
        redeemLink: z.url().max(300).or(z.literal('')).optional(),
        profileLink: z.url().max(300).or(z.literal('')).optional(),
        privacyLink: z.url().max(300).or(z.literal('')).optional(),
        mailFrom: z.string().max(190).optional(),
        /** Where a member's Reply goes; empty = the brand's support address. */
        replyTo: z.email().max(190).or(z.literal('')).optional(),
        replyDomain: z.string().max(120).optional(),
      }),
    )
    .optional(),
  reason: z.string().trim().min(3).max(255),
});

export const SupportSmtpInput = z.object({
  /**
   * A brand's own mail server (Kunal, 9 Dec 2026: each panel sends from its own mailbox). Leave out for the shared
   * server, which a brand without its own uses.
   */
  panel: z.string().max(16).optional(),
  host: z.string().trim().max(190),
  port: z.number().int().min(1).max(65535),
  secure: z.boolean(),
  user: z.string().trim().max(190),
  /** Leave out to keep the saved password. */
  password: z.string().max(400).optional(),
  enabled: z.boolean(),
  reason: z.string().trim().min(3).max(255),
});
/** A test of a brand's support e-mail: the real layout with sample text, only to an address on the test list. */
export const SupportMailTest = z.object({
  panel: z.string().max(16),
  to: z.string().trim().toLowerCase().email().max(190),
  kind: z.enum(['reply', 'resolved']).default('reply'),
});
export const SupportImapInput = z.object({
  panel: z.string().max(16),
  host: z.string().trim().max(190),
  port: z.number().int().min(1).max(65535),
  secure: z.boolean(),
  user: z.string().trim().max(190),
  password: z.string().max(400).optional(),
  enabled: z.boolean(),
  reason: z.string().trim().min(3).max(255),
});

export const SUPPORT_IMPORT_KINDS = [
  'intents',
  'keywords',
  'synonyms',
  'rules',
  'templates',
  'faq',
  'sensitive',
] as const;
export const SupportImport = z.object({
  kind: z.enum(SUPPORT_IMPORT_KINDS),
  csv: z.string().max(5_000_000),
  dryRun: z.boolean().default(true),
});
export const SupportReplay = z.object({
  csv: z.string().max(10_000_000),
});

// Types of the inputs above.
export type SupportActionResult = z.infer<typeof SupportActionResult>;
export type IntakeAttachment = z.infer<typeof IntakeAttachment>;
export type IntakeMessage = z.infer<typeof IntakeMessage>;
export type IntakeFeedback = z.infer<typeof IntakeFeedback>;
export type IntakeClarify = z.infer<typeof IntakeClarify>;
export type IntakeMember = z.infer<typeof IntakeMember>;
export type SupportInboxQuery = z.infer<typeof SupportInboxQuery>;
export type SupportAgentReply = z.infer<typeof SupportAgentReply>;
export type SupportNote = z.infer<typeof SupportNote>;
export type SupportReason = z.infer<typeof SupportReason>;
export type SupportAssign = z.infer<typeof SupportAssign>;
export type SupportDraftSend = z.infer<typeof SupportDraftSend>;
export type SupportSwitchUpdate = z.infer<typeof SupportSwitchUpdate>;
export type SupportIntentInput = z.infer<typeof SupportIntentInput>;
export type SupportKeywordInput = z.infer<typeof SupportKeywordInput>;
export type SupportSynonymInput = z.infer<typeof SupportSynonymInput>;
export type SupportWordInput = z.infer<typeof SupportWordInput>;
export type SupportIntentTest = z.infer<typeof SupportIntentTest>;
export type SupportTemplateInput = z.infer<typeof SupportTemplateInput>;
export type SupportTemplatePreview = z.infer<typeof SupportTemplatePreview>;
export type SupportFaqInput = z.infer<typeof SupportFaqInput>;
export type SupportLimitInput = z.infer<typeof SupportLimitInput>;
export type SupportReadyReplyInput = z.infer<typeof SupportReadyReplyInput>;
export type SupportSuggestion = z.infer<typeof SupportSuggestion>;
export type SupportSuggestionDecision = z.infer<typeof SupportSuggestionDecision>;
export type SupportSettingsInput = z.infer<typeof SupportSettingsInput>;
export type SupportSmtpInput = z.infer<typeof SupportSmtpInput>;
export type SupportImapInput = z.infer<typeof SupportImapInput>;
export type SupportMailTest = z.infer<typeof SupportMailTest>;
export type SupportImport = z.infer<typeof SupportImport>;
export type SupportReplay = z.infer<typeof SupportReplay>;
export type RuleAction = z.infer<typeof RuleAction>;
export type RuleOperator = z.infer<typeof RuleOperator>;
export type SupportSwitchScope = z.infer<typeof SupportSwitchScope>;
