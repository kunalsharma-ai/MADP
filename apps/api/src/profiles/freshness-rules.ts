/**
 * Rule-based helpers for Profile freshness. No AI: the score is a fixed weighting and the advice is a list of if-then
 * rules over the counts, so anyone can check why a card appears.
 */

export const GOAL_METRICS = ['health', 'profiled', 'fresh'] as const;
export type GoalMetric = (typeof GOAL_METRICS)[number];

export interface Counts {
  active: number;
  withAnswers: number;
  due: number;
  /** Members with half or more of the question bank answered. */
  deep: number;
}

/** Share of active members with any answer, capped at 1 (answers can include people no longer active). */
export const profiledShare = (c: Counts) => (c.active ? Math.min(1, c.withAnswers / c.active) : 0);
/** Share of members with answers whose newest answer is inside the window. */
export const freshShare = (c: Counts) => (c.withAnswers ? Math.max(0, 1 - c.due / c.withAnswers) : 0);
export const deepShare = (c: Counts) => (c.withAnswers ? Math.min(1, c.deep / c.withAnswers) : 0);

/**
 * 0 to 100: 35% for how many members have a profile, 40% for how many of those are fresh, 25% for how many have
 * answered at least half of the questions.
 */
export function healthScore(c: Counts) {
  return Math.round(100 * (0.35 * profiledShare(c) + 0.4 * freshShare(c) + 0.25 * deepShare(c)));
}

export const metricValue = (m: GoalMetric, c: Counts) =>
  m === 'health' ? healthScore(c) : Math.round(100 * (m === 'profiled' ? profiledShare(c) : freshShare(c)));

/** The folder a question belongs to: its key without the trailing number (automobile12 → automobile). */
export function topicOf(sourceQuestionId: string): string {
  const base = sourceQuestionId
    .toLowerCase()
    .replace(/[-_.]?\d+$/, '')
    .replace(/[-_.]+$/, '');
  return base || 'other';
}

export interface Rule {
  panel: string;
  topic: string;
  maxAgeDays: number;
}
/** The age limit for one topic: a rule for this panel wins over a rule for every panel ('*'), then the default. */
export function maxAgeFor(topic: string, panel: string, rules: Rule[], fallback: number) {
  return (
    rules.find((r) => r.panel === panel && r.topic === topic)?.maxAgeDays ??
    rules.find((r) => r.panel === '*' && r.topic === topic)?.maxAgeDays ??
    fallback
  );
}

export interface Advice {
  /** Stable id, so the screen can pick an icon and a button. */
  id: 'all_fresh' | 'never_profiled' | 'due' | 'old_topic' | 'thin_question' | 'goal_missed' | 'no_sync';
  tone: 'good' | 'warn' | 'bad';
  title: string;
  detail: string;
  topic?: string;
  questionId?: string;
  members?: number;
}

/**
 * What to do next, most urgent first. Each rule names the numbers it used, so the reason is plain on the card.
 */
export function advise(
  c: Counts,
  opts: {
    staleDays: number;
    topics: { topic: string; questions: number; answered: number; stale: number }[];
    leastAnswered: { sourceQuestionId: string; label: string; coverage: number }[];
    goals: { metric: GoalMetric; target: number }[];
    lastSync: Date | string | null;
    now?: Date;
  },
): Advice[] {
  const out: Advice[] = [];
  const now = opts.now ?? new Date();
  for (const g of opts.goals) {
    const v = metricValue(g.metric, c);
    if (v < g.target)
      out.push({
        id: 'goal_missed',
        tone: 'bad',
        title: `Below the ${g.metric} goal: ${v} of ${g.target}`,
        detail: `The team set ${g.target} as the goal. ${g.target - v} points to go.`,
      });
  }
  const sync = opts.lastSync ? new Date(opts.lastSync) : null;
  if (!sync || now.getTime() - sync.getTime() > 7 * 86_400_000)
    out.push({
      id: 'no_sync',
      tone: 'warn',
      title: sync ? 'No new data for over a week' : 'No sync has run yet',
      detail: 'Freshness is only as new as the last sync. Check Connectors & sync.',
    });
  const never = Math.max(0, c.active - c.withAnswers);
  if (c.active && never / c.active >= 0.05)
    out.push({
      id: 'never_profiled',
      tone: never / c.active >= 0.25 ? 'bad' : 'warn',
      title: `${never} members have never answered`,
      detail: `${Math.round((never / c.active) * 100)}% of active members have no profile answers at all.`,
      members: never,
    });
  if (c.withAnswers && c.due / c.withAnswers >= 0.1)
    out.push({
      id: 'due',
      tone: c.due / c.withAnswers >= 0.4 ? 'bad' : 'warn',
      title: `${c.due} members are due for their ${opts.staleDays}-day check`,
      detail: `Their newest answer is older than ${opts.staleDays} days. A reminder asks them to update.`,
      members: c.due,
    });
  const worst = [...opts.topics]
    .filter((t) => t.answered >= 10)
    .map((t) => ({ ...t, share: t.stale / t.answered }))
    .sort((a, b) => b.share - a.share)[0];
  if (worst && worst.share >= 0.3)
    out.push({
      id: 'old_topic',
      tone: worst.share >= 0.6 ? 'bad' : 'warn',
      title: `“${worst.topic}” answers are getting old`,
      detail: `${Math.round(worst.share * 100)}% of ${worst.answered} answers in this folder are past their age limit.`,
      topic: worst.topic,
    });
  const thin = opts.leastAnswered.find((q) => q.coverage < 0.1);
  if (thin && c.active >= 20)
    out.push({
      id: 'thin_question',
      tone: 'warn',
      title: `Few members answered “${thin.label || thin.sourceQuestionId}”`,
      detail: `Only ${Math.round(thin.coverage * 100)}% of active members answered it. Check the wording or where it appears.`,
      questionId: thin.sourceQuestionId,
    });
  const rank = { bad: 0, warn: 1, good: 2 } as const;
  out.sort((a, b) => rank[a.tone] - rank[b.tone]);
  if (!out.length)
    out.push({
      id: 'all_fresh',
      tone: 'good',
      title: 'Everything is fresh',
      detail: 'No rule found anything to fix. Nice work.',
    });
  return out;
}
