import { Injectable } from '@nestjs/common';
import { and, asc, eq, gte, inArray, sql } from 'drizzle-orm';
import { type DataMode, type PanelCode } from '@madp/contracts';
import { Database } from '../db/database.js';
import {
  automations,
  freshnessGoals,
  freshnessOffers,
  freshnessRules,
  freshnessSnapshots,
} from '../db/schema.js';
import { Mongo } from '../mongo/mongo.js';
import { PanelDirectory } from '../panels/panel-directory.js';
import { CONTACT_STATES } from '../engagement/gate.js';
import { advise, healthScore, maxAgeFor, topicOf, type GoalMetric, type Rule } from './freshness-rules.js';

/** Kunal's rule (super admin spec, 24 Nov 2026): every respondent's data is rechecked every 6 months. */
export const DEFAULT_STALE_DAYS = 180;
const BUCKETS = [0.25, 0.5, 0.75] as const;
const DAY = 86_400_000;

export interface ReportOptions {
  panel?: PanelCode;
  staleDays: number;
  healthAllowed: boolean;
  /** Only members in this audience segment (category). */
  segment?: string;
  now?: Date;
  /** Save today's numbers for the trend (the screen does this; reports and insights do not). */
  record?: boolean;
}

/**
 * Missing profile attributes and freshness (screen 13), per panel and never added across panels: how complete
 * profiles are, how old the answers are, which members are due for their 6-month check, which questions are
 * answered least, how each topic folder is ageing, and how well each canonical attribute is covered through approved
 * mappings. Plus the team's goals, topic age rules, bonus-offer drafts and reminder results. Counts only.
 */
@Injectable()
export class FreshnessService {
  constructor(
    private readonly database: Database,
    private readonly mongo: Mongo,
    private readonly panels: PanelDirectory,
  ) {}

  async report(mode: DataMode, opts: ReportOptions) {
    const now = opts.now ?? new Date();
    const panels = opts.panel ? [opts.panel] : this.panels.codes();
    const db = this.database.db;
    const [rules, goals] = await Promise.all([
      db.select().from(freshnessRules).where(eq(freshnessRules.dataMode, mode)),
      db.select().from(freshnessGoals).where(eq(freshnessGoals.dataMode, mode)),
    ]);
    // The panels are counted at the same time rather than one after the other.
    const out = await Promise.all(
      panels.map((panel) =>
        this.panel(
          mode,
          panel,
          now,
          opts,
          rules,
          goals
            .filter((g) => g.panel === panel)
            .map((g) => ({ metric: g.metric as GoalMetric, target: g.target })),
        ),
      ),
    );
    if (opts.record && !opts.segment) await this.snapshot(mode, now, out);
    return {
      dataMode: mode,
      staleDays: opts.staleDays,
      segment: opts.segment ?? null,
      asOf: now.toISOString(),
      panels: out,
      rules: rules.map((r) => ({ panel: r.panel, topic: r.topic, maxAgeDays: r.maxAgeDays })),
    };
  }

  private async panel(
    mode: DataMode,
    panel: PanelCode,
    now: Date,
    opts: ReportOptions,
    rules: Rule[],
    goals: { metric: GoalMetric; target: number }[],
  ) {
    const staleBefore = new Date(now.getTime() - opts.staleDays * DAY);
    const seg = opts.segment;
    const [m] = (
      await this.database.db.execute<{ active: string; last_sync: Date | null }>(sql`
      select (select count(*) from panel_membership pm where pm.data_mode = ${mode} and pm.panel = ${panel} and pm.status = 'active'
          ${seg ? sql`and exists (select 1 from category_membership cm where cm.master_person_id = pm.master_person_id and cm.panel = pm.panel and cm.category = ${seg} and cm.data_mode = pm.data_mode)` : sql``}) as active,
        (select max(finished_at) from import_job where data_mode = ${mode} and panel = ${panel} and status = 'succeeded' and not dry_run) as last_sync`)
    ).rows;
    const active = Number(m!.active);
    // A segment narrows every answer count to its members.
    const people = seg
      ? (
          await this.database.db.execute<{ id: string }>(
            sql`select distinct master_person_id::text as id from category_membership where data_mode = ${mode} and panel = ${panel} and category = ${seg}`,
          )
        ).rows.map((r) => r.id)
      : null;
    const base = { panel, dataMode: mode, ...(people ? { personId: { $in: people } } : {}) };

    const questions = await this.mongo.questionVersions
      .aggregate<{ _id: string; label: string; sensitivity: string; questionnaires: string[] }>([
        { $match: { panel, dataMode: mode } },
        { $sort: { version: -1 } },
        {
          $group: {
            _id: '$sourceQuestionId',
            label: { $first: '$label' },
            sensitivity: { $first: '$sensitivity' },
            questionnaires: { $first: '$questionnaires' },
          },
        },
      ])
      .toArray();
    const bank = questions.length;
    const answeredAt = { $ifNull: ['$sourceUpdatedAt', '$ingestedAt'] };

    // Per member: how many questions answered, and when they last answered anything.
    const [members] = await this.mongo.profileAnswers
      .aggregate<{ buckets: { _id: number; n: number }[]; stale: { n: number }[]; total: { n: number }[] }>([
        { $match: base },
        { $group: { _id: '$personId', n: { $sum: 1 }, last: { $max: answeredAt } } },
        {
          $facet: {
            total: [{ $count: 'n' }],
            stale: [{ $match: { last: { $lt: staleBefore } } }, { $count: 'n' }],
            buckets: [
              { $project: { share: bank ? { $divide: ['$n', bank] } : 1 } },
              {
                $bucket: {
                  groupBy: '$share',
                  boundaries: [0, ...BUCKETS, 1.000001],
                  default: 2,
                  output: { n: { $sum: 1 } },
                },
              },
            ],
          },
        },
      ])
      .toArray();
    const withAnswers = members?.total[0]?.n ?? 0;
    const bucket = (b: number) => members?.buckets.find((x) => x._id === b)?.n ?? 0;

    // Per question: members who answered it, and how many of those answers are past the age limit of its topic.
    const limits = [
      ...new Set([
        opts.staleDays,
        ...rules.filter((r) => r.panel === panel || r.panel === '*').map((r) => r.maxAgeDays),
      ]),
    ];
    const staleFields = Object.fromEntries(
      limits.map((d) => [
        `s${d}`,
        { $sum: { $cond: [{ $lt: [answeredAt, new Date(now.getTime() - d * DAY)] }, 1, 0] } },
      ]),
    );
    const perQ = await this.mongo.profileAnswers
      .aggregate<{ _id: string; n: number } & Record<string, number>>([
        { $match: base },
        { $group: { _id: '$sourceQuestionId', n: { $sum: 1 }, ...staleFields } },
      ])
      .toArray();
    const byQ = new Map(perQ.map((q) => [q._id, q]));
    const visible = questions.filter((q) => opts.healthAllowed || q.sensitivity !== 'special_category');
    const perQuestion = visible.map((q) => {
      const topic = topicOf(q._id);
      const limit = maxAgeFor(topic, panel, rules, opts.staleDays);
      const row = byQ.get(q._id);
      return {
        sourceQuestionId: q._id,
        label: q.label,
        topic,
        questionnaires: q.questionnaires?.length ?? 0,
        answered: row?.n ?? 0,
        stale: (row?.[`s${limit}`] as number | undefined) ?? 0,
        maxAgeDays: limit,
      };
    });
    const leastAnswered = perQuestion
      .map(({ sourceQuestionId, label, answered, stale }) => ({
        sourceQuestionId,
        label,
        answered,
        stale,
        coverage: active ? Math.min(1, answered / active) : 0,
      }))
      .sort((a, b) => a.coverage - b.coverage || a.sourceQuestionId.localeCompare(b.sourceQuestionId))
      .slice(0, 10);

    const topicMap = new Map<
      string,
      { topic: string; questions: number; answered: number; stale: number; maxAgeDays: number }
    >();
    for (const q of perQuestion) {
      const t = topicMap.get(q.topic) ?? {
        topic: q.topic,
        questions: 0,
        answered: 0,
        stale: 0,
        maxAgeDays: q.maxAgeDays,
      };
      t.questions++;
      t.answered += q.answered;
      t.stale += q.stale;
      topicMap.set(q.topic, t);
    }
    const topics = [...topicMap.values()].sort((a, b) => b.stale - a.stale || a.topic.localeCompare(b.topic));

    // Canonical attributes through approved mappings only.
    const maps = (
      await this.database.db.execute<{ key: string; label: string; sensitivity: string; qs: string[] }>(sql`
      select ad.key, ad.label, ad.sensitivity::text as sensitivity, array_agg(distinct m.source_question_id) as qs
      from source_question_mapping m join attribute_definition ad on ad.key = m.attribute_key
      where m.data_mode = ${mode} and m.panel = ${panel} and m.status = 'approved'
      group by ad.key, ad.label, ad.sensitivity order by ad.key`)
    ).rows.filter((a) => opts.healthAllowed || a.sensitivity !== 'special_category');
    const mapped = new Set(maps.flatMap((a) => a.qs));
    const attributes = [];
    for (const a of maps) {
      const [r] = await this.mongo.profileAnswers
        .aggregate<{ n: number; stale: number }>([
          { $match: { ...base, sourceQuestionId: { $in: a.qs } } },
          { $group: { _id: '$personId', last: { $max: answeredAt } } },
          {
            $group: {
              _id: null,
              n: { $sum: 1 },
              stale: { $sum: { $cond: [{ $lt: ['$last', staleBefore] }, 1, 0] } },
            },
          },
        ])
        .toArray();
      attributes.push({
        key: a.key,
        label: a.label,
        sensitivity: a.sensitivity,
        members: r?.n ?? 0,
        coverage: active ? Math.min(1, (r?.n ?? 0) / active) : 0,
        stale: r?.stale ?? 0,
      });
    }

    // Biggest impact: old answers to questions that surveys and audiences lean on (in questionnaires, linked to a
    // common question). Weight 1, plus 1 per questionnaire, plus 2 when linked.
    const impact = perQuestion
      .filter((q) => q.stale > 0)
      .map((q) => {
        const weight = 1 + q.questionnaires + (mapped.has(q.sourceQuestionId) ? 2 : 0);
        return {
          sourceQuestionId: q.sourceQuestionId,
          label: q.label,
          topic: q.topic,
          stale: q.stale,
          answered: q.answered,
          inQuestionnaires: q.questionnaires,
          linked: mapped.has(q.sourceQuestionId),
          score: q.stale * weight,
        };
      })
      .sort((a, b) => b.score - a.score || a.sourceQuestionId.localeCompare(b.sourceQuestionId))
      .slice(0, 10);

    // Answers updated per day over the last year (health answers only with health access).
    const since = new Date(now.getTime() - 364 * DAY);
    const heat = await this.mongo.profileAnswers
      .aggregate<{ _id: string; n: number }>([
        {
          $match: {
            ...base,
            ...(opts.healthAllowed ? {} : { sensitivity: { $ne: 'special_category' } }),
            $expr: { $gte: [answeredAt, since] },
          },
        },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: answeredAt } }, n: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ])
      .toArray();

    const counts = {
      active,
      withAnswers,
      due: members?.stale[0]?.n ?? 0,
      deep: bucket(0.5) + bucket(0.75) + bucket(2),
    };
    const hidden = questions.length - visible.length;
    return {
      panel,
      activeMemberships: active,
      questionBank: bank,
      membersWithAnswers: withAnswers,
      neverProfiled: Math.max(0, active - withAnswers),
      dueForCheck: counts.due,
      health: healthScore(counts),
      completeness: [
        { band: 'under 25%', members: bucket(0) },
        { band: '25–50%', members: bucket(0.25) },
        { band: '50–75%', members: bucket(0.5) },
        { band: '75% and over', members: bucket(0.75) + bucket(2) },
      ],
      leastAnswered,
      topics,
      impact,
      heatmap: heat.map((h) => ({ day: h._id, n: h.n })),
      attributes,
      advice: advise(counts, {
        staleDays: opts.staleDays,
        topics,
        leastAnswered,
        goals,
        lastSync: m!.last_sync,
        now,
      }),
      goals,
      hiddenSensitiveQuestions: hidden,
      lastSync: m!.last_sync,
    };
  }

  /** Today's numbers per panel, kept once a day (the latest run that day wins). */
  private async snapshot(
    mode: DataMode,
    now: Date,
    panels: {
      panel: string;
      activeMemberships: number;
      membersWithAnswers: number;
      dueForCheck: number;
      health: number;
    }[],
  ) {
    const day = now.toISOString().slice(0, 10);
    for (const p of panels)
      await this.database.db
        .insert(freshnessSnapshots)
        .values({
          dataMode: mode,
          panel: p.panel,
          day,
          active: p.activeMemberships,
          withAnswers: p.membersWithAnswers,
          due: p.dueForCheck,
          health: p.health,
        })
        .onConflictDoUpdate({
          target: [freshnessSnapshots.dataMode, freshnessSnapshots.panel, freshnessSnapshots.day],
          set: {
            active: p.activeMemberships,
            withAnswers: p.membersWithAnswers,
            due: p.dueForCheck,
            health: p.health,
            takenAt: now,
          },
        });
  }

  /** The last 90 days of saved numbers per panel, oldest first. */
  async trend(mode: DataMode, now = new Date()) {
    const from = new Date(now.getTime() - 90 * DAY).toISOString().slice(0, 10);
    return this.database.db
      .select({
        panel: freshnessSnapshots.panel,
        day: freshnessSnapshots.day,
        health: freshnessSnapshots.health,
        due: freshnessSnapshots.due,
        withAnswers: freshnessSnapshots.withAnswers,
        active: freshnessSnapshots.active,
      })
      .from(freshnessSnapshots)
      .where(and(eq(freshnessSnapshots.dataMode, mode), gte(freshnessSnapshots.day, from)))
      .orderBy(asc(freshnessSnapshots.panel), asc(freshnessSnapshots.day));
  }

  /** This week against last week, per panel, for the dashboard card. Null when there is nothing a week old yet. */
  async weekly(mode: DataMode, now = new Date()) {
    const rows = await this.trend(mode, now);
    const weekAgo = new Date(now.getTime() - 7 * DAY).toISOString().slice(0, 10);
    const goals = await this.database.db
      .select()
      .from(freshnessGoals)
      .where(and(eq(freshnessGoals.dataMode, mode), eq(freshnessGoals.metric, 'health')));
    const byPanel = new Map<string, typeof rows>();
    for (const r of rows) byPanel.set(r.panel, [...(byPanel.get(r.panel) ?? []), r]);
    return [...byPanel.entries()].map(([panel, list]) => {
      const latest = list[list.length - 1]!;
      const before = [...list].reverse().find((r) => r.day <= weekAgo) ?? null;
      const goal = goals.find((g) => g.panel === panel)?.target ?? null;
      return {
        panel,
        day: latest.day,
        health: latest.health,
        change: before ? latest.health - before.health : null,
        due: latest.due,
        dueChange: before ? latest.due - before.due : null,
        goal,
        belowGoal: goal !== null && latest.health < goal,
      };
    });
  }

  /**
   * How reminders about old or missing answers worked: for each such automation, members it really contacted and how
   * many of them updated an answer afterwards. Dry runs are left out.
   */
  async reminderResults(mode: DataMode, panel?: PanelCode) {
    const list = await this.database.db
      .select({
        id: automations.id,
        name: automations.name,
        panel: automations.panel,
        trigger: automations.trigger,
      })
      .from(automations)
      .where(
        and(
          eq(automations.dataMode, mode),
          inArray(automations.trigger, ['stale_profile', 'incomplete_profile']),
          panel ? eq(automations.panel, panel) : sql`true`,
        ),
      );
    const out = [];
    for (const a of list) {
      const sent = (
        await this.database.db.execute<{ person: string; first: Date }>(sql`
        select master_person_id::text as person, min(occurred_at) as first from communication_event
        where automation_id = ${a.id} and not dry_run and state = any(${`{${CONTACT_STATES.join(',')}}`}::text[])
        group by 1`)
      ).rows;
      let updated = 0;
      if (sent.length) {
        const first = new Map(sent.map((s) => [s.person, new Date(s.first)]));
        const last = await this.mongo.profileAnswers
          .aggregate<{ _id: string; last: Date }>([
            { $match: { panel: a.panel, dataMode: mode, personId: { $in: [...first.keys()] } } },
            {
              $group: { _id: '$personId', last: { $max: { $ifNull: ['$sourceUpdatedAt', '$ingestedAt'] } } },
            },
          ])
          .toArray();
        updated = last.filter((l) => l.last > first.get(l._id)!).length;
      }
      out.push({ ...a, contacted: sent.length, updatedAfter: updated });
    }
    return out;
  }

  async offers(mode: DataMode) {
    return this.database.db
      .select()
      .from(freshnessOffers)
      .where(eq(freshnessOffers.dataMode, mode))
      .orderBy(sql`created_at desc`)
      .limit(50);
  }
}
