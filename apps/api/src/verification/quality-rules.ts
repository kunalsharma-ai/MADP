import type { QualityCheck } from '@madp/contracts';

/**
 * Rule-based data quality scoring. No AI: every number here comes from a fixed rule that the page explains.
 *
 * A member's trust score starts at 100 and loses the points of every check they fail (never below 0). A panel's quality
 * score is the average trust score of its active members, which is 100 minus, for each check, the share failing it
 * times its points.
 */
export const DEFAULT_POINTS: Record<QualityCheck, number> = {
  missing_country: 10,
  missing_birth_year: 10,
  implausible_age: 25,
  missing_timezone: 5,
  unknown_timezone: 5,
  no_email: 15,
  email_rejected: 20,
  shared_email_in_panel: 20,
  quality_below_default: 15,
  no_quality_score: 5,
};

export type Light = 'green' | 'amber' | 'red';
/** Green from 80, amber from 60, red below. */
export const lightOf = (score: number): Light => (score >= 80 ? 'green' : score >= 60 ? 'amber' : 'red');

export interface RuleRow {
  panel: string;
  check: string;
  points: number;
  status: string;
  decidedAt: Date | null;
}

/** Points per check for one panel: the newest approved panel rule, else the newest approved '*' rule, else the default. */
export function pointsFor(panel: string, rules: RuleRow[]): Record<QualityCheck, number> {
  const approved = rules
    .filter((r) => r.status === 'approved')
    .sort((a, b) => (b.decidedAt?.getTime() ?? 0) - (a.decidedAt?.getTime() ?? 0));
  const out = { ...DEFAULT_POINTS };
  for (const check of Object.keys(out) as QualityCheck[]) {
    const r = approved.find((x) => x.check === check && x.panel === panel) ?? approved.find((x) => x.check === check && x.panel === '*');
    if (r) out[check] = r.points;
  }
  return out;
}

export function panelScore(members: number, checks: Record<string, number>, points: Record<QualityCheck, number>) {
  if (!members) return 0;
  let loss = 0;
  for (const [k, w] of Object.entries(points)) loss += ((checks[k] ?? 0) / members) * w;
  return Math.max(0, Math.min(100, Math.round(100 - loss)));
}

export const trustOf = (failing: QualityCheck[], points: Record<QualityCheck, number>) =>
  Math.max(0, 100 - failing.reduce((s, c) => s + points[c], 0));

/**
 * Countries that use one time zone, so a missing time zone can be filled from the country with no guessing. Countries
 * with several zones (US, CA, AU, BR, RU, MX, ID…) are left out on purpose.
 */
export const TZ_BY_COUNTRY: Record<string, string> = {
  in: 'Asia/Kolkata',
  gb: 'Europe/London',
  ie: 'Europe/Dublin',
  de: 'Europe/Berlin',
  fr: 'Europe/Paris',
  it: 'Europe/Rome',
  nl: 'Europe/Amsterdam',
  be: 'Europe/Brussels',
  ch: 'Europe/Zurich',
  at: 'Europe/Vienna',
  se: 'Europe/Stockholm',
  no: 'Europe/Oslo',
  dk: 'Europe/Copenhagen',
  fi: 'Europe/Helsinki',
  pl: 'Europe/Warsaw',
  gr: 'Europe/Athens',
  ae: 'Asia/Dubai',
  sa: 'Asia/Riyadh',
  qa: 'Asia/Qatar',
  il: 'Asia/Jerusalem',
  sg: 'Asia/Singapore',
  jp: 'Asia/Tokyo',
  kr: 'Asia/Seoul',
  ph: 'Asia/Manila',
  pk: 'Asia/Karachi',
  bd: 'Asia/Dhaka',
  lk: 'Asia/Colombo',
  np: 'Asia/Kathmandu',
  za: 'Africa/Johannesburg',
  ng: 'Africa/Lagos',
  ke: 'Africa/Nairobi',
  eg: 'Africa/Cairo',
};

export interface AdviceInput {
  members: number;
  checks: Record<string, number>;
  points: Record<QualityCheck, number>;
  fixableTimezones: number;
  expiringSoon: number;
  pendingEvidence: number;
  duplicateGroups: number;
  score: number;
  goals: { metric: string; target: number; value: number }[];
}

export interface QualityAdvice {
  id: string;
  tone: 'good' | 'warn' | 'bad';
  title: string;
  detail: string;
  /** What the button on the card does. */
  action: 'fix_timezone' | 'duplicates' | 'reminder' | 'members' | 'review' | 'expiring' | 'goal' | 'none';
  check?: QualityCheck;
  members?: number;
}

/** Plain names for the advice titles. */
const SHORT: Record<QualityCheck, string> = {
  missing_country: 'have no country',
  missing_birth_year: 'have no birth year',
  implausible_age: 'have an age that looks wrong',
  missing_timezone: 'have no time zone',
  unknown_timezone: 'have a time zone name computers do not know',
  no_email: 'have no e-mail',
  email_rejected: 'have an e-mail that bounced',
  shared_email_in_panel: 'share an e-mail with someone else',
  quality_below_default: 'have a low panel quality score (the panel took points off)',
  no_quality_score: 'have no quality score from the panel',
};

const PROFILE_CHECKS: QualityCheck[] = ['missing_country', 'missing_birth_year', 'implausible_age'];

/** "What to fix today": the biggest point losses first. All rules, no guessing. */
export function adviseQuality(a: AdviceInput): QualityAdvice[] {
  const out: QualityAdvice[] = [];
  for (const g of a.goals)
    if (g.value < g.target)
      out.push({
        id: `goal_${g.metric}`,
        tone: 'bad',
        title: `Below the goal: ${g.value} of ${g.target}`,
        detail: 'The team set this goal. The cards below show what moves the number most.',
        action: 'goal',
      });
  const ranked = (Object.keys(a.points) as QualityCheck[])
    .map((c) => ({ c, n: a.checks[c] ?? 0, cost: a.members ? ((a.checks[c] ?? 0) / a.members) * a.points[c] : 0 }))
    .filter((x) => x.n > 0)
    .sort((x, y) => y.cost - x.cost);
  for (const { c, n, cost } of ranked) {
    const tone = cost >= 3 ? 'bad' : 'warn';
    const gain = Math.max(1, Math.round(cost));
    if (c === 'missing_timezone' && a.fixableTimezones > 0)
      out.push({
        id: c,
        tone,
        check: c,
        members: n,
        action: 'fix_timezone',
        title: `${n} members have no time zone`,
        detail: `${a.fixableTimezones} of them live in a country with one time zone, so it can be filled in for them. Fixing all ${n} adds about ${gain} points.`,
      });
    else if (c === 'shared_email_in_panel')
      out.push({
        id: c,
        tone,
        check: c,
        members: n,
        action: 'duplicates',
        title: `${n} members share an e-mail with someone else`,
        detail: `${a.duplicateGroups} e-mail addresses are used by two or more accounts. Check them in Identity review. Fixing adds about ${gain} points.`,
      });
    else if (PROFILE_CHECKS.includes(c))
      out.push({
        id: c,
        tone,
        check: c,
        members: n,
        action: 'reminder',
        title: `${n} members ${SHORT[c]}`,
        detail: `Only the member can correct this. A "please check your details" reminder (draft, sent only after approval) adds about ${gain} points when they do.`,
      });
    else
      out.push({
        id: c,
        tone,
        check: c,
        members: n,
        action: 'members',
        title: `${n} members ${SHORT[c]}`,
        detail: `See who they are. Fixing adds about ${gain} points.`,
      });
  }
  if (a.expiringSoon)
    out.push({
      id: 'expiring',
      tone: 'warn',
      action: 'expiring',
      title: `${a.expiringSoon} proofs run out within 30 days`,
      detail: 'Ask these members for a new licence or document before the proof expires.',
    });
  if (a.pendingEvidence)
    out.push({
      id: 'review',
      tone: 'warn',
      action: 'review',
      title: `${a.pendingEvidence} proofs wait for a second reviewer`,
      detail: 'Someone other than the person who recorded them has to approve or reject them.',
    });
  if (!out.length)
    out.push({
      id: 'all_clean',
      tone: 'good',
      action: 'none',
      title: 'Nothing to fix today',
      detail: 'Every check passes and no proof is waiting.',
    });
  const rank = { bad: 0, warn: 1, good: 2 };
  return out.sort((x, y) => rank[x.tone] - rank[y.tone]);
}
