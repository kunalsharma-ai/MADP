/** Shapes from `GET /profiles/freshness`. */

export type Metric = 'health' | 'profiled' | 'fresh';

export interface Advice {
  id: 'all_fresh' | 'never_profiled' | 'due' | 'old_topic' | 'thin_question' | 'goal_missed' | 'no_sync';
  tone: 'good' | 'warn' | 'bad';
  title: string;
  detail: string;
  topic?: string;
  questionId?: string;
  members?: number;
}

export interface PanelFreshness {
  panel: string;
  activeMemberships: number;
  questionBank: number;
  membersWithAnswers: number;
  neverProfiled: number;
  dueForCheck: number;
  health: number;
  completeness: { band: string; members: number }[];
  leastAnswered: {
    sourceQuestionId: string;
    label: string;
    answered: number;
    stale: number;
    coverage: number;
  }[];
  topics: { topic: string; questions: number; answered: number; stale: number; maxAgeDays: number }[];
  impact: {
    sourceQuestionId: string;
    label: string;
    topic: string;
    stale: number;
    answered: number;
    inQuestionnaires: number;
    linked: boolean;
    score: number;
  }[];
  heatmap: { day: string; n: number }[];
  attributes: {
    key: string;
    label: string;
    sensitivity: string;
    members: number;
    coverage: number;
    stale: number;
  }[];
  advice: Advice[];
  goals: { metric: Metric; target: number }[];
  hiddenSensitiveQuestions: number;
  lastSync: string | null;
}

export interface Freshness {
  dataMode: 'live' | 'demo';
  staleDays: number;
  segment: string | null;
  asOf: string;
  panels: PanelFreshness[];
  rules: { panel: string; topic: string; maxAgeDays: number }[];
  trend: { panel: string; day: string; health: number; due: number; withAnswers: number; active: number }[];
  reminders: {
    id: string;
    name: string;
    panel: string;
    trigger: string;
    contacted: number;
    updatedAfter: number;
  }[];
  offers: {
    id: string;
    panel: string;
    topic: string | null;
    points: number;
    note: string;
    status: string;
    createdBy: string;
    createdAt: string;
    decidedAt: string | null;
  }[];
}

export const profiledShare = (p: PanelFreshness) =>
  p.activeMemberships ? Math.min(1, p.membersWithAnswers / p.activeMemberships) : 0;
export const freshShare = (p: PanelFreshness) =>
  p.membersWithAnswers ? Math.max(0, 1 - p.dueForCheck / p.membersWithAnswers) : 0;
export const metricOf = (m: Metric, p: PanelFreshness) =>
  m === 'health' ? p.health : Math.round(100 * (m === 'profiled' ? profiledShare(p) : freshShare(p)));

export const METRIC_LABEL: Record<Metric, string> = {
  health: 'Health score',
  profiled: 'Members with a profile (%)',
  fresh: 'Profiles up to date (%)',
};

/** Green from 75, amber from 50, red below. */
export const healthTone = (h: number) =>
  h >= 75
    ? (['#34d399', '#059669'] as const)
    : h >= 50
      ? (['#fbbf24', '#f97316'] as const)
      : (['#fb7185', '#e11d48'] as const);
export const healthWord = (h: number) => (h >= 75 ? 'Healthy' : h >= 50 ? 'Needs care' : 'Needs work');

export const pct = (x: number) => `${Math.round(x * 100)}%`;
