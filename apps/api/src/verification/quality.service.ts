import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, gte, sql, type SQL } from 'drizzle-orm';
import {
  QUALITY_CHECKS,
  type DataMode,
  type PanelCode,
  type QualityCheck,
  type QualityFixCreate,
  type QualityGoalPut,
  type QualityMembersQuery,
  type QualityRuleCreate,
} from '@madp/contracts';
import { Database } from '../db/database.js';
import {
  messageTemplates,
  messageTemplateVersions,
  qualityFixes,
  qualityGoals,
  qualityRules,
  qualitySnapshots,
} from '../db/schema.js';
import { AuditService } from '../audit/audit.service.js';
import { AutomationService } from '../engagement/automation.service.js';
import { CHECK_LABELS, summaryCheckSql, VerificationService } from './verification.service.js';
import {
  adviseQuality,
  lightOf,
  panelScore,
  pointsFor,
  trustOf,
  TZ_BY_COUNTRY,
  type Light,
  type RuleRow,
} from './quality-rules.js';

const DAY = 86_400_000;
type Actor = { id: string; ip: string | null };
type Points = Record<QualityCheck, number>;

/** The last few characters only, so a panel id is recognisable to the team but not usable elsewhere. */
const mask = (id: string) => `…${id.slice(id.length > 8 ? -4 : -2)}`;
const lightSql = (light: Light, trust: SQL) =>
  light === 'green' ? sql`${trust} >= 80` : light === 'amber' ? sql`${trust} >= 60 and ${trust} < 80` : sql`${trust} < 60`;

/**
 * The quality center's working parts on top of VerificationService: a rule-based score per panel and per member,
 * "what to fix today", duplicates, trend, goals, sentence rules and previewed fixes. Rules and fixes are four-eyes:
 * whoever drafts one cannot approve it, and nothing changes until it is approved.
 */
@Injectable()
export class QualityService {
  constructor(
    private readonly database: Database,
    private readonly verification: VerificationService,
    private readonly audit: AuditService,
    private readonly automations: AutomationService,
  ) {}

  /**
   * Active members of one panel with every check as a column (`c_<check>`), the trust score and the e-mail and time
   * zone joins, ready to select from as `q`.
   */
  private async memberRows(mode: DataMode, panel: PanelCode, points: Points, segment?: string) {
    const zones = await this.verification.timeZones();
    const trust = sql.join(
      QUALITY_CHECKS.map((c) => sql`(case when ${summaryCheckSql(c)} then ${points[c]}::int else 0 end)`),
      sql` + `,
    );
    const cols = sql.join(
      QUALITY_CHECKS.map((c) => sql`coalesce(${summaryCheckSql(c)}, false) as ${sql.identifier(`c_${c}`)}`),
      sql`, `,
    );
    return sql`
      with s as materialized (
        select m.master_person_id as mp_id, m.panel as member_panel, s.* from panel_membership m
        join source_identity s on s.id = m.source_identity_id
        where m.data_mode = ${mode} and m.panel = ${panel} and m.status = 'active'
        ${segment ? sql`and exists (select 1 from category_membership cm where cm.master_person_id = m.master_person_id and cm.panel = m.panel and cm.category = ${segment} and cm.data_mode = m.data_mode)` : sql``}),
      shared as (select email_hash from s where email_hash is not null group by 1 having count(*) > 1),
      tz as materialized (select jsonb_array_elements_text(${JSON.stringify(zones)}::jsonb) as name),
      q as (
        select s.mp_id as person_id, s.source_member_id, s.quality_score, s.email_verification::text as email,
          s.country, s.timezone, greatest(0, 100 - (${trust})) as trust, ${cols}
        from s left join shared sh on sh.email_hash = s.email_hash left join tz on tz.name = s.timezone)`;
  }

  private failing(r: Record<string, unknown>): QualityCheck[] {
    return QUALITY_CHECKS.filter((c) => r[`c_${c}`] === true);
  }

  private async rules(mode: DataMode) {
    return this.database.db.select().from(qualityRules).where(eq(qualityRules.dataMode, mode)).orderBy(desc(qualityRules.createdAt));
  }

  async pointsFor(mode: DataMode, panel: PanelCode) {
    return pointsFor(panel, (await this.rules(mode)) as RuleRow[]);
  }

  async overview(mode: DataMode, panels: PanelCode[], opts: { segment?: string; record?: boolean; now?: Date } = {}) {
    const now = opts.now ?? new Date();
    const db = this.database.db;
    const [base, rules, goals] = await Promise.all([
      this.verification.summary(mode, panels, opts.segment),
      this.rules(mode),
      db.select().from(qualityGoals).where(eq(qualityGoals.dataMode, mode)),
    ]);
    const tzCountries = Object.keys(TZ_BY_COUNTRY);
    const expiring = (
      await db.execute<{ panel: string; n: string }>(sql`
        select e.panel, count(*) as n from verification_evidence e join panel_membership m on m.id = e.panel_membership_id
        where e.data_mode = ${mode} and m.status = 'active' and e.status = 'verified'
          and e.expires_on >= current_date and e.expires_on < current_date + 30 group by 1`)
    ).rows;
    const out = [];
    for (const p of base.panels) {
      const points = pointsFor(p.panel, rules as RuleRow[]);
      const cte = await this.memberRows(mode, p.panel, points, opts.segment);
      const [agg] = (
        await db.execute<Record<string, string>>(sql`${cte}
          select
            count(*) filter (where ${sql.join(QUALITY_CHECKS.map((c) => sql`${sql.identifier(`c_${c}`)}`), sql` or `)}) as flagged,
            count(*) filter (where c_missing_timezone and lower(country) in (${sql.join(tzCountries.map((c) => sql`${c}`), sql`, `)})) as fixable,
            (select count(*) from shared) as groups,
            ${sql.join(
              Array.from({ length: 10 }, (_, i) => sql`count(*) filter (where trust >= ${i * 10} and trust ${i === 9 ? sql`<=` : sql`<`} ${i === 9 ? 100 : i * 10 + 10}) as ${sql.identifier(`h${i}`)}`),
              sql`, `,
            )},
            count(*) filter (where trust >= 80) as green, count(*) filter (where trust >= 60 and trust < 80) as amber,
            count(*) filter (where trust < 60) as red
          from q`)
      ).rows;
      const n = (k: string) => Number(agg?.[k] ?? 0);
      const score = panelScore(p.members, p.checks, points);
      const clean = p.members ? Math.round((100 * (p.members - n('flagged'))) / p.members) : 0;
      const emailPct = p.members ? Math.round((100 * p.sourceReported.email.verified) / p.members) : 0;
      const value = (m: string) => (m === 'score' ? score : m === 'clean' ? clean : emailPct);
      const myGoals = goals
        .filter((g) => g.panel === p.panel)
        .map((g) => ({ metric: g.metric, target: g.target, value: value(g.metric) }));
      const pendingEvidence = Object.values(p.evidence).reduce((s, e) => s + e.pending, 0);
      const expiringSoon = Number(expiring.find((e) => e.panel === p.panel)?.n ?? 0);
      out.push({
        ...p,
        score,
        light: lightOf(score),
        clean,
        emailVerifiedPct: emailPct,
        flagged: n('flagged'),
        lights: { green: n('green'), amber: n('amber'), red: n('red') },
        histogram: Array.from({ length: 10 }, (_, i) => n(`h${i}`)),
        fixableTimezones: n('fixable'),
        duplicateGroups: n('groups'),
        expiringSoon,
        pendingEvidence,
        points,
        goals: myGoals,
        advice: adviseQuality({
          members: p.members,
          checks: p.checks,
          points,
          fixableTimezones: n('fixable'),
          expiringSoon,
          pendingEvidence,
          duplicateGroups: n('groups'),
          score,
          goals: myGoals,
        }),
      });
    }
    if (opts.record && !opts.segment) await this.snapshot(mode, now, out);
    const [trend, fixes] = await Promise.all([this.trend(mode, now), this.fixes(mode)]);
    return {
      ...base,
      segment: opts.segment ?? null,
      panels: out,
      trend,
      rules: rules.map((r) => ({ ...r, label: CHECK_LABELS[r.check as QualityCheck]?.label ?? r.check })),
      fixes,
    };
  }

  private async snapshot(
    mode: DataMode,
    now: Date,
    panels: { panel: string; members: number; score: number; flagged: number; sourceReported: { email: { verified: number } } }[],
  ) {
    const day = now.toISOString().slice(0, 10);
    for (const p of panels) {
      const v = { members: p.members, score: p.score, flagged: p.flagged, emailVerified: p.sourceReported.email.verified };
      await this.database.db
        .insert(qualitySnapshots)
        .values({ dataMode: mode, panel: p.panel, day, ...v })
        .onConflictDoUpdate({
          target: [qualitySnapshots.dataMode, qualitySnapshots.panel, qualitySnapshots.day],
          set: { ...v, takenAt: now },
        });
    }
  }

  /** The last 30 days of saved numbers per panel, oldest first. */
  async trend(mode: DataMode, now = new Date()) {
    const from = new Date(now.getTime() - 30 * DAY).toISOString().slice(0, 10);
    return this.database.db
      .select({
        panel: qualitySnapshots.panel,
        day: qualitySnapshots.day,
        score: qualitySnapshots.score,
        flagged: qualitySnapshots.flagged,
        members: qualitySnapshots.members,
      })
      .from(qualitySnapshots)
      .where(and(eq(qualitySnapshots.dataMode, mode), gte(qualitySnapshots.day, from)))
      .orderBy(asc(qualitySnapshots.panel), asc(qualitySnapshots.day));
  }

  async fixes(mode: DataMode) {
    return this.database.db
      .select()
      .from(qualityFixes)
      .where(eq(qualityFixes.dataMode, mode))
      .orderBy(desc(qualityFixes.createdAt))
      .limit(20);
  }

  /** Members of one panel with their trust score and failing checks, lowest first. Masked panel ids, no contact data. */
  async members(mode: DataMode, q: QualityMembersQuery) {
    const points = await this.pointsFor(mode, q.panel);
    const cte = await this.memberRows(mode, q.panel, points);
    const where: SQL[] = [sql`true`];
    if (q.light) where.push(lightSql(q.light, sql`trust`));
    if (q.check) where.push(sql`${sql.identifier(`c_${q.check}`)}`);
    const rows = (
      await this.database.db.execute<Record<string, unknown>>(sql`${cte}
        select * from q where ${sql.join(where, sql` and `)} order by trust, person_id limit ${q.limit}`)
    ).rows;
    return {
      panel: q.panel,
      points,
      items: rows.map((r) => {
        const failing = this.failing(r);
        const trust = Number(r.trust);
        return {
          personId: String(r.person_id),
          sourceMember: mask(String(r.source_member_id)),
          trust,
          light: lightOf(trust),
          failing,
          qualityScore: r.quality_score as number | null,
          emailVerification: String(r.email),
          country: (r.country as string | null) ?? null,
        };
      }),
    };
  }

  /** One member's trust card: the checks they fail, what the panel reported, and their evidence. Audited by the caller. */
  async member(mode: DataMode, panel: PanelCode, personId: string) {
    const points = await this.pointsFor(mode, panel);
    const cte = await this.memberRows(mode, panel, points);
    const [r] = (
      await this.database.db.execute<Record<string, unknown>>(sql`${cte}
        select q.*, s.birth_year, s.phone_verification::text as phone from q join s on s.mp_id = q.person_id
        where q.person_id = ${personId} limit 1`)
    ).rows;
    if (!r) throw new NotFoundException(`This person is not an active member of ${panel.toUpperCase()}`);
    const failing = this.failing(r);
    const trust = trustOf(failing, points);
    const evidence = (
      await this.verification.list(mode, [panel], { panel, personId, limit: 50 })
    ).items.map((e) => ({ ...e, recordedBy: undefined }));
    const by = r.birth_year as number | null;
    return {
      personId,
      panel,
      sourceMember: mask(String(r.source_member_id)),
      trust,
      light: lightOf(trust),
      failing: failing.map((c) => ({ check: c, points: points[c], ...CHECK_LABELS[c] })),
      panelReported: {
        email: String(r.email),
        phone: String(r.phone),
        qualityScore: r.quality_score as number | null,
      },
      profile: {
        country: (r.country as string | null) ?? null,
        age: by ? new Date().getFullYear() - by : null,
        timezone: (r.timezone as string | null) ?? null,
      },
      evidence,
    };
  }

  /** E-mails used by two or more active accounts in one panel: masked ids only, never the e-mail. */
  async duplicates(mode: DataMode, panel: PanelCode, limit = 30) {
    const rows = (
      await this.database.db.execute<{ grp: string; person_id: string; source_member_id: string; quality_score: number | null; open: boolean }>(sql`
        with s as (select m.master_person_id, s.source_member_id, s.quality_score, s.email_hash, s.id as sid
          from panel_membership m join source_identity s on s.id = m.source_identity_id
          where m.data_mode = ${mode} and m.panel = ${panel} and m.status = 'active' and s.email_hash is not null),
        g as (select email_hash, dense_rank() over (order by email_hash) as grp from s group by email_hash having count(*) > 1 order by email_hash limit ${limit})
        select g.grp::text as grp, s.master_person_id as person_id, s.source_member_id, s.quality_score,
          exists (select 1 from identity_match_candidate c where c.source_identity_id = s.sid and c.status = 'pending') as open
        from g join s on s.email_hash = g.email_hash order by g.grp, s.master_person_id`)
    ).rows;
    const groups = new Map<string, { personId: string; sourceMember: string; qualityScore: number | null; inReview: boolean }[]>();
    for (const r of rows)
      (groups.get(r.grp) ?? groups.set(r.grp, []).get(r.grp)!).push({
        personId: r.person_id,
        sourceMember: mask(r.source_member_id),
        qualityScore: r.quality_score,
        inReview: r.open,
      });
    return { panel, groups: [...groups.values()].map((members, i) => ({ group: i + 1, members })) };
  }

  async setGoal(mode: DataMode, b: QualityGoalPut, actor: Actor) {
    const key = and(eq(qualityGoals.dataMode, mode), eq(qualityGoals.panel, b.panel), eq(qualityGoals.metric, b.metric));
    if (b.target === null) await this.database.db.delete(qualityGoals).where(key);
    else
      await this.database.db
        .insert(qualityGoals)
        .values({ dataMode: mode, panel: b.panel, metric: b.metric, target: b.target, setBy: actor.id })
        .onConflictDoUpdate({
          target: [qualityGoals.dataMode, qualityGoals.panel, qualityGoals.metric],
          set: { target: b.target, setBy: actor.id, setAt: new Date() },
        });
    await this.log(actor, 'quality.goal', 'quality_goal', `${b.panel}:${b.metric}`, { ...b }, b.panel);
    return { ok: true };
  }

  async createRule(mode: DataMode, b: QualityRuleCreate, actor: Actor) {
    const [row] = await this.database.db
      .insert(qualityRules)
      .values({ dataMode: mode, ...b, createdBy: actor.id })
      .returning();
    await this.log(actor, 'quality.rule.create', 'quality_rule', row!.id, { ...b }, b.panel === '*' ? null : b.panel);
    return row!;
  }

  async decideRule(id: string, decision: 'approve' | 'reject', actor: Actor, allowed: PanelCode[]) {
    const row = await this.database.db.query.qualityRules.findFirst({ where: eq(qualityRules.id, id) });
    if (!row || (row.panel !== '*' && !allowed.includes(row.panel as PanelCode))) throw new NotFoundException();
    if (row.createdBy === actor.id) throw new ForbiddenException('Another admin has to decide a rule you drafted');
    if (row.status !== 'draft') throw new ConflictException(`This rule is already ${row.status}`);
    const [out] = await this.database.db
      .update(qualityRules)
      .set({ status: decision === 'approve' ? 'approved' : 'rejected', decidedBy: actor.id, decidedAt: new Date() })
      .where(and(eq(qualityRules.id, id), eq(qualityRules.status, 'draft')))
      .returning();
    if (!out) throw new ConflictException('Changed by someone else; reload');
    await this.log(actor, `quality.rule.${decision}`, 'quality_rule', id, { check: row.check, points: row.points }, row.panel === '*' ? null : row.panel);
    return out;
  }

  private fixTargets(mode: DataMode, panel: PanelCode) {
    const entries = Object.entries(TZ_BY_COUNTRY);
    const zone = sql`(case lower(s.country) ${sql.join(entries.map(([c, z]) => sql`when ${c} then ${z}`), sql` `)} end)`;
    return { zone, where: sql`m.data_mode = ${mode} and m.panel = ${panel} and m.status = 'active'
      and coalesce(s.timezone, '') = '' and lower(s.country) in (${sql.join(entries.map(([c]) => sql`${c}`), sql`, `)})` };
  }

  /** What the fix would change, without changing anything: a count and ten masked examples. */
  async previewFix(mode: DataMode, b: QualityFixCreate) {
    const { zone, where } = this.fixTargets(mode, b.panel);
    const rows = (
      await this.database.db.execute<{ source_member_id: string; country: string; zone: string; total: string }>(sql`
        select s.source_member_id, s.country, ${zone} as zone, count(*) over () as total
        from panel_membership m join source_identity s on s.id = m.source_identity_id where ${where}
        order by m.id limit 10`)
    ).rows;
    return {
      panel: b.panel,
      kind: b.kind,
      affected: Number(rows[0]?.total ?? 0),
      sample: rows.map((r) => ({ sourceMember: mask(r.source_member_id), country: r.country, timezone: r.zone })),
    };
  }

  async createFix(mode: DataMode, b: QualityFixCreate, actor: Actor) {
    const preview = await this.previewFix(mode, b);
    if (!preview.affected) throw new BadRequestException('Nothing to fix: no member matches this fix right now');
    const [row] = await this.database.db
      .insert(qualityFixes)
      .values({ dataMode: mode, panel: b.panel, kind: b.kind, affected: preview.affected, createdBy: actor.id })
      .returning();
    await this.log(actor, 'quality.fix.create', 'quality_fix', row!.id, { ...b, affected: preview.affected }, b.panel);
    return { ...row!, sample: preview.sample };
  }

  /** Four eyes. Approval applies the fix to MADP's copy of the records, in one statement, and audits the count. */
  async decideFix(id: string, decision: 'approve' | 'reject', actor: Actor, allowed: PanelCode[]) {
    const db = this.database.db;
    const row = await db.query.qualityFixes.findFirst({ where: eq(qualityFixes.id, id) });
    if (!row || !allowed.includes(row.panel as PanelCode)) throw new NotFoundException();
    if (row.createdBy === actor.id) throw new ForbiddenException('Another admin has to approve a fix you drafted');
    if (row.status !== 'draft') throw new ConflictException(`This fix is already ${row.status}`);
    let applied: number | null = null;
    await db.transaction(async (tx) => {
      const [claimed] = await tx
        .update(qualityFixes)
        .set({ status: decision === 'approve' ? 'applied' : 'rejected', decidedBy: actor.id, decidedAt: new Date() })
        .where(and(eq(qualityFixes.id, id), eq(qualityFixes.status, 'draft')))
        .returning();
      if (!claimed) throw new ConflictException('Changed by someone else; reload');
      if (decision === 'approve') {
        const { zone, where } = this.fixTargets(row.dataMode, row.panel as PanelCode);
        const r = await tx.execute(sql`update source_identity s set timezone = ${zone}, updated_at = now()
          from panel_membership m where m.source_identity_id = s.id and ${where}`);
        applied = r.rowCount ?? 0;
        await tx.update(qualityFixes).set({ applied }).where(eq(qualityFixes.id, id));
      }
    });
    await this.log(actor, `quality.fix.${decision}`, 'quality_fix', id, { kind: row.kind, affected: row.affected, applied }, row.panel);
    return { id, status: decision === 'approve' ? 'applied' : 'rejected', applied };
  }

  /**
   * A "please check your details" automation draft with the panel's newest profile-recovery message. It sends nothing
   * until it is submitted, approved by a second admin and switched on in Lifecycle automations.
   */
  async reminderDraft(mode: DataMode, panel: PanelCode, actor: Actor) {
    const versions = await this.database.db
      .select({ id: messageTemplateVersions.id, status: messageTemplateVersions.status })
      .from(messageTemplateVersions)
      .innerJoin(messageTemplates, eq(messageTemplates.id, messageTemplateVersions.templateId))
      .where(and(eq(messageTemplates.panel, panel), eq(messageTemplates.kind, 'profile_recovery')))
      .orderBy(desc(messageTemplateVersions.createdAt));
    const pick = versions.find((v) => v.status === 'approved') ?? versions[0];
    if (!pick)
      throw new BadRequestException('This panel has no "profile recovery" message yet. Make one in the Mailer library first.');
    return this.automations.create(
      mode,
      {
        panel,
        name: 'Data quality: please check your details',
        trigger: 'incomplete_profile',
        config: { audience: {}, completionThreshold: 0.8, requiredQuestionIds: [], minDaysBetween: 30 },
        steps: [{ atDays: 0, templateVersionId: pick.id, onlyIfIncomplete: true }],
      },
      actor,
    );
  }

  /** Reviews per admin over the last 30 days and their current streak of days in a row with a review. */
  async team(now = new Date()) {
    const rows = (
      await this.database.db.execute<{ actor_id: string; name: string | null; day: string; n: string; kind: string }>(sql`
        select a.actor_id, u.display_name as name, (a.at at time zone 'UTC')::date::text as day, count(*) as n,
          case when a.action = 'verification.evidence_recorded' then 'recorded' else 'decided' end as kind
        from audit_event a left join admin_user u on u.id = a.actor_id
        where a.at > ${new Date(now.getTime() - 30 * DAY).toISOString()}::timestamptz and a.actor_id is not null
          and (a.action like 'verification.evidence_%' or a.action in ('quality.rule.approve', 'quality.rule.reject', 'quality.fix.approve', 'quality.fix.reject'))
        group by 1, 2, 3, 5`)
    ).rows;
    const by = new Map<string, { adminId: string; name: string; decided: number; recorded: number; days: Set<string> }>();
    for (const r of rows) {
      const a = by.get(r.actor_id) ?? { adminId: r.actor_id, name: r.name ?? 'Admin', decided: 0, recorded: 0, days: new Set<string>() };
      by.set(r.actor_id, a);
      a[r.kind === 'recorded' ? 'recorded' : 'decided'] += Number(r.n);
      a.days.add(r.day);
    }
    const today = now.toISOString().slice(0, 10);
    return [...by.values()]
      .map((a) => {
        let streak = 0;
        for (let d = new Date(`${today}T00:00:00Z`); a.days.has(d.toISOString().slice(0, 10)); d = new Date(d.getTime() - DAY))
          streak++;
        return { adminId: a.adminId, name: a.name, decided: a.decided, recorded: a.recorded, activeDays: a.days.size, streak };
      })
      .sort((x, y) => y.decided + y.recorded - (x.decided + x.recorded));
  }

  private log(actor: Actor, action: string, targetType: string, targetId: string, metadata: Record<string, unknown>, panel: string | null) {
    return this.audit.record({ actorId: actor.id, actorType: 'admin', action, targetType, targetId, panel: panel as PanelCode | null, metadata, ip: actor.ip });
  }
}

