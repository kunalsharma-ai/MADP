/** Shapes from `GET /verification/overview` and friends. */
import type { PanelCode } from '@madp/contracts';

export type Light = 'green' | 'amber' | 'red';
type Counts = { verified: number; unverified: number; rejected: number };

export interface QualityAdvice {
  id: string;
  tone: 'good' | 'warn' | 'bad';
  title: string;
  detail: string;
  action: 'fix_timezone' | 'duplicates' | 'reminder' | 'members' | 'review' | 'expiring' | 'goal' | 'none';
  check?: string;
  members?: number;
}

export interface PanelQuality {
  panel: PanelCode;
  members: number;
  sourceReported: {
    email: Counts;
    phone: Counts;
    qualityScore: { none: number; below50: number; from50to99: number; from100to149: number; from150: number };
  };
  checks: Record<string, number>;
  evidence: Record<string, { pending: number; verified: number; expired: number; rejected: number; revoked: number }>;
  identityReviewOpen: number;
  score: number;
  light: Light;
  clean: number;
  emailVerifiedPct: number;
  flagged: number;
  lights: Record<Light, number>;
  histogram: number[];
  fixableTimezones: number;
  duplicateGroups: number;
  expiringSoon: number;
  pendingEvidence: number;
  points: Record<string, number>;
  goals: { metric: GoalMetric; target: number; value: number }[];
  advice: QualityAdvice[];
}

export type GoalMetric = 'score' | 'email_verified' | 'clean';
export const GOAL_LABEL: Record<GoalMetric, string> = {
  score: 'Quality score',
  email_verified: 'E-mail verified (%)',
  clean: 'Members with no problem (%)',
};

export interface Overview {
  dataMode: 'live' | 'demo';
  asOf: string;
  segment: string | null;
  checks: { key: string; label: string; why: string }[];
  panels: PanelQuality[];
  trend: { panel: string; day: string; score: number; flagged: number; members: number }[];
  rules: {
    id: string;
    panel: string;
    check: string;
    label: string;
    points: number;
    note: string;
    status: string;
    createdBy: string;
    createdAt: string;
    decidedAt: string | null;
  }[];
  fixes: {
    id: string;
    panel: string;
    kind: string;
    affected: number;
    applied: number | null;
    status: string;
    createdBy: string;
    createdAt: string;
  }[];
}

export interface Evidence {
  id: string;
  personId: string;
  panel: PanelCode;
  claim: string;
  method: string;
  reference: string;
  status: string;
  expiresOn: string | null;
  expired: boolean;
  recordedBy: string;
  decisionNote: string | null;
  createdAt: string;
}

export interface MemberRow {
  personId: string;
  sourceMember: string;
  trust: number;
  light: Light;
  failing: string[];
  qualityScore: number | null;
  emailVerification: string;
  country: string | null;
}

export interface TrustCard {
  personId: string;
  panel: string;
  sourceMember: string;
  trust: number;
  light: Light;
  failing: { check: string; points: number; label: string; why: string }[];
  panelReported: { email: string; phone: string; qualityScore: number | null };
  profile: { country: string | null; age: number | null; timezone: string | null };
  evidence: Omit<Evidence, 'recordedBy'>[];
}

export interface TeamRow {
  adminId: string;
  name: string;
  decided: number;
  recorded: number;
  activeDays: number;
  streak: number;
}

export const LIGHT: Record<Light, { word: string; from: string; to: string; soft: string }> = {
  green: { word: 'Good', from: '#34d399', to: '#059669', soft: 'bg-[#ecfdf5] text-[#047857] border-[#a7f3d0]' },
  amber: { word: 'Check', from: '#fbbf24', to: '#f97316', soft: 'bg-[#fffbeb] text-[#b45309] border-[#fde68a]' },
  red: { word: 'Fix', from: '#fb7185', to: '#e11d48', soft: 'bg-[#fff1f2] text-[#be123c] border-[#fecdd3]' },
};
export const lightOf = (n: number): Light => (n >= 80 ? 'green' : n >= 60 ? 'amber' : 'red');

/** Plain words for every check, and the "i" text: why it matters, how to fix it. */
export const CHECK_HELP: Record<string, { short: string; how: string; icon: string }> = {
  missing_country: { short: 'No country', how: 'Only the member can add it. Send a "please check your details" reminder.', icon: '🌍' },
  missing_birth_year: { short: 'No birth year', how: 'Only the member can add it. Send a reminder.', icon: '🎂' },
  implausible_age: { short: 'Age looks wrong', how: 'The birth year gives an age under 13 or over 120. Ask the member to correct it.', icon: '🧮' },
  missing_timezone: { short: 'No time zone', how: 'If the country has one time zone, MADP can fill it in (with approval).', icon: '🕒' },
  unknown_timezone: { short: 'Strange time zone', how: 'The panel sent a time zone name computers do not know. Check the member in the panel.', icon: '❓' },
  no_email: { short: 'No e-mail', how: 'The member cannot get e-mails. Ask the panel team to collect one.', icon: '📭' },
  email_rejected: { short: 'E-mail bounced', how: 'The panel marked the address as failed. Ask the member for a new one.', icon: '📮' },
  shared_email_in_panel: { short: 'Shared e-mail', how: 'Two or more accounts use one e-mail: maybe the same person twice. Check in Identity review.', icon: '👯' },
  quality_below_default: { short: 'Low panel score', how: 'The panel took quality points off (e.g. speeding or straight-lining in surveys).', icon: '📉' },
  no_quality_score: { short: 'No panel score', how: 'The panel did not send a quality score. Check the sync.', icon: '➖' },
};

export const CLAIMS: { key: string; label: string; icon: string; hint: string; from: string; to: string }[] = [
  { key: 'identity', label: 'Identity', icon: '🪪', hint: 'The person is who they say', from: 'var(--v1-soft)', to: 'var(--v1)' },
  { key: 'age', label: 'Age', icon: '🎂', hint: 'Their age is right', from: 'var(--v3-soft)', to: 'var(--v3-ink)' },
  { key: 'hcp_licence', label: 'Doctor / HCP licence', icon: '🩺', hint: 'A valid medical licence', from: '#34d399', to: '#059669' },
  { key: 'employment', label: 'Employment', icon: '💼', hint: 'Where they work', from: '#fbbf24', to: '#f97316' },
];
export const claimOf = (k: string) => CLAIMS.find((c) => c.key === k) ?? CLAIMS[0]!;

export const METHODS: { key: string; label: string }[] = [
  { key: 'document_check', label: 'Checked a document' },
  { key: 'registry_lookup', label: 'Looked up a registry' },
  { key: 'work_email', label: 'Work e-mail' },
  { key: 'video_call', label: 'Video call' },
  { key: 'third_party_service', label: 'Outside checking service' },
];

export const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : '—');
export const daysUntil = (d: string | null) =>
  d ? Math.ceil((new Date(`${d}T00:00:00Z`).getTime() - Date.now()) / 86_400_000) : null;
