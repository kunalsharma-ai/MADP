import type { SupportSnapshot } from '@madp/contracts';
import { maskText } from './mask.js';

/** What a reply may use besides the snapshot. */
export interface ContextExtras {
  ticketNo: string;
  firstName: string | null;
  panelName: string;
  signature: string;
  supportHours: string;
  slaHours: number;
  redeemLink: string | null;
  profileLink: string | null;
  privacyLink: string | null;
  creditedPoints?: number | null;
  incidentMessage?: string | null;
  /** MHO: replies never name a condition, medication or survey topic (spec 8.1, 12). */
  sensitivePanel?: boolean;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtDay(d: unknown): string | null {
  if (d == null || d === '') return null;
  const t = new Date(String(d));
  if (!Number.isFinite(t.getTime())) return null;
  return `${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]} ${t.getUTCFullYear()}`;
}
const addDays = (d: unknown, n: unknown) => {
  if (d == null || d === '' || typeof n !== 'number') return null;
  const t = new Date(String(d));
  if (!Number.isFinite(t.getTime())) return null;
  return fmtDay(new Date(t.getTime() + n * 86_400_000).toISOString());
};
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const s = (v: unknown) => (v == null || v === '' ? null : maskText(String(v)));
const fmtNum = (v: unknown) => (n(v) === null ? null : Number(v).toLocaleString('en-IN'));

/** The fields rules may test: the snapshot as the panel sent it, the ticket, and a few computed values. */
export function ruleContext(
  snapshot: SupportSnapshot,
  ticket: {
    category: string;
    subCategory: string | null;
    surveyRef: string | null;
    redemptionRef: string | null;
    reopenedCount: number;
    notSolvedCount: number;
    tags: string[];
    text: string;
  },
) {
  const balance = n(snapshot.points_balance);
  const threshold = n(snapshot.redeem_threshold);
  return {
    ...snapshot,
    ticket: {
      category: ticket.category,
      sub_category: ticket.subCategory,
      survey_ref: ticket.surveyRef,
      redemption_ref: ticket.redemptionRef,
      reopened_count: ticket.reopenedCount,
      not_solved_count: ticket.notSolvedCount,
      tags: ticket.tags,
      text: ticket.text,
    },
    points_needed: balance !== null && threshold !== null ? Math.max(0, threshold - balance) : null,
    has_survey: !!snapshot.survey,
    has_redemption: !!snapshot.redemption,
    ledger_deductions: (snapshot.ledger_90d ?? []).filter((l) => l.points < 0).length,
  };
}

/**
 * Every field a reply can use, with null where there is no value (spec 16.4 buildContext). Dates are written out,
 * contact details are masked, and for a sensitive panel (MHO) nothing that could name a health topic is included.
 */
export function buildContext(snapshot: SupportSnapshot | null, x: ContextExtras): Record<string, unknown> {
  const sn = (snapshot ?? {}) as Partial<SupportSnapshot>;
  const sv = sn.survey ?? null;
  const rd = sn.redemption ?? null;
  const pf = sn.profile ?? null;
  const rf = sn.referral ?? null;
  const hc = sn.hcp ?? null;
  const balance = n(sn.points_balance);
  const threshold = n(sn.redeem_threshold);
  const consolation = n(sv?.consolation_points);
  const pending = (pf?.pending_sections ?? []).filter(Boolean);
  const ledger = (sn.ledger_90d ?? [])
    .filter((l) => l.points < 0)
    .slice(0, 10)
    .map((l) => `${fmtDay(l.date) ?? l.date}: ${l.points} points (${l.reason ?? l.reason_code})`);
  return {
    member_first_name: x.firstName?.trim() || sn.first_name?.trim() || 'there',
    panel_name: x.panelName,
    ticket_no: x.ticketNo,
    signature: x.signature,
    support_hours: x.supportHours,
    sla_hours: x.slaHours,
    redeem_link: x.redeemLink,
    profile_link: x.profileLink,
    privacy_link: x.privacyLink,
    account_status: sn.account_status ?? null,
    country: sn.country ?? null,
    currency: sn.currency ?? null,
    email_masked: s(sn.email_masked),
    points_balance: fmtNum(balance),
    redeem_threshold: fmtNum(threshold),
    points_needed: balance !== null && threshold !== null ? fmtNum(Math.max(0, threshold - balance)) : null,
    min_redemption: fmtNum(sn.min_redemption),
    reward_options: (sn.reward_options ?? []).length ? sn.reward_options : null,
    pending_sections: pending.length ? pending.join(', ') : null,
    profile_completion: n(pf?.completion_pct),
    invitations_30d: n(sn.invitations_30d),
    ledger_lines: ledger.length ? ledger.join('\n') : null,
    credited_points: fmtNum(x.creditedPoints ?? null),
    incident_message: x.incidentMessage ?? null,
    consolation: (consolation ?? 0) > 0,
    consolation_points: consolation && consolation > 0 ? fmtNum(consolation) : null,
    eta_date: addDays(rd?.requested_at, rd?.processing_days),
    credit_date: addDays(sv?.completed_at, sv?.validation_days),
    fail_reason: s(rd?.fail_reason),
    hcp_payment_date: addDays(sv?.completed_at, hc?.payment_days),
    survey: {
      survey_ref: sv?.survey_ref ?? null,
      status: sv?.status ?? null,
      completed_at: fmtDay(sv?.completed_at),
      points_expected: fmtNum(sv?.points_expected),
      points_credited: fmtNum(sv?.points_credited),
      validation_days: n(sv?.validation_days),
    },
    redemption: {
      redemption_ref: rd?.redemption_ref ?? null,
      status: rd?.status ?? null,
      requested_at: fmtDay(rd?.requested_at),
      sent_at: fmtDay(rd?.sent_at),
      method: s(rd?.method),
      amount: s(rd?.amount),
      sent_to: s(rd?.sent_to),
      processing_days: n(rd?.processing_days),
      fail_reason: s(rd?.fail_reason),
    },
    profile: {
      completion_pct: n(pf?.completion_pct),
      pending_sections: pending.length ? pending.join(', ') : null,
      bonus_points: fmtNum(pf?.bonus_points),
    },
    referral: { status: rf?.status ?? null, bonus_points: fmtNum(rf?.bonus_points) },
    hcp: {
      verification_status: hc?.verification_status ?? null,
      expected_by: fmtDay(hc?.expected_by),
      reject_reason: s(hc?.reject_reason),
      payment_days: n(hc?.payment_days),
    },
  };
}

/** Every placeholder a template may use. The editor refuses anything else (spec 17.2). */
export function knownFields(): string[] {
  const ctx = buildContext(null, {
    ticketNo: '',
    firstName: null,
    panelName: '',
    signature: '',
    supportHours: '',
    slaHours: 0,
    redeemLink: null,
    profileLink: null,
    privacyLink: null,
  });
  const out: string[] = [];
  for (const [k, v] of Object.entries(ctx)) {
    if (v && typeof v === 'object' && !Array.isArray(v))
      for (const k2 of Object.keys(v)) out.push(`${k}.${k2}`);
    else out.push(k);
  }
  return out.sort();
}

/** Fields a rule condition may test (the rule builder refuses others). */
export const RULE_FIELDS = [
  'account_status',
  'fraud_flag',
  'email_verified',
  'country',
  'language',
  'is_hcp',
  'points_balance',
  'redeem_threshold',
  'points_needed',
  'currency',
  'last_otp_at',
  'invitations_30d',
  'min_redemption',
  'reward_options',
  'has_survey',
  'has_redemption',
  'ledger_deductions',
  'profile',
  'profile.completion_pct',
  'profile.pending_sections',
  'profile.bonus_eligible',
  'profile.bonus_credited',
  'profile.bonus_points',
  'survey',
  'survey.survey_ref',
  'survey.status',
  'survey.open',
  'survey.completed_at',
  'survey.points_expected',
  'survey.points_credited',
  'survey.validation_days',
  'survey.consolation_points',
  'survey.fresh_link_count',
  'redemption',
  'redemption.redemption_ref',
  'redemption.status',
  'redemption.requested_at',
  'redemption.sent_at',
  'redemption.method',
  'redemption.processing_days',
  'redemption.resend_count',
  'redemption.fail_reason',
  'referral',
  'referral.status',
  'referral.referee_completed',
  'referral.bonus_credited',
  'referral.bonus_points',
  'hcp',
  'hcp.verification_status',
  'hcp.expected_by',
  'hcp.payment_days',
  'ticket.category',
  'ticket.sub_category',
  'ticket.survey_ref',
  'ticket.redemption_ref',
  'ticket.reopened_count',
  'ticket.not_solved_count',
  'ticket.tags',
  'ticket.text',
] as const;

/** A made-up member for previews and the template check at save. Clearly DEMO. */
export const SAMPLE_SNAPSHOT: SupportSnapshot = {
  member_id: 'demo-884213',
  first_name: 'Priya',
  country: 'IN',
  language: 'en',
  account_status: 'active',
  fraud_flag: false,
  email_verified: true,
  email_masked: 'p****@example.invalid',
  is_hcp: false,
  points_balance: 820,
  redeem_threshold: 1000,
  currency: 'INR',
  last_otp_at: null,
  invitations_30d: 4,
  profile: {
    completion_pct: 70,
    pending_sections: ['Automotive', 'Household'],
    bonus_eligible: false,
    bonus_credited: false,
    bonus_points: 50,
  },
  survey: {
    survey_ref: 'S-55120',
    status: 'complete',
    open: true,
    completed_at: '2026-11-28',
    points_expected: 150,
    points_credited: 0,
    validation_days: 5,
    consolation_points: 10,
    fresh_link_count: 0,
  },
  redemption: {
    redemption_ref: 'RD-9031',
    status: 'sent',
    requested_at: '2026-11-20',
    sent_at: '2026-11-24',
    method: 'Amazon voucher',
    amount: 'INR 500',
    sent_to: 'p****@example.invalid',
    processing_days: 7,
    resend_count: 0,
    fail_reason: 'the e-mail address bounced',
  },
  ledger_90d: [{ date: '2026-11-01', points: -40, reason_code: 'QUALITY', reason: 'quality check' }],
  referral: { status: 'pending', referee_completed: false, bonus_credited: false, bonus_points: 100 },
  hcp: {
    verification_status: 'pending',
    expected_by: '2026-12-09',
    reject_reason: 'the licence photo was unclear',
    payment_days: 30,
  },
  reward_options: ['Amazon voucher', 'UPI transfer', 'Flipkart voucher'],
  min_redemption: 1000,
};
