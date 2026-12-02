import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { SupportStore } from './support-store.js';

export interface Period {
  from: Date;
  to: Date;
  panel?: string | null;
  mode?: 'live' | 'demo';
}

const STOP = new Set(
  'the a an and or to of in on for is it my me i you we our your this that was were be been am are not no yes have has had do did does with from at by as but so if please plz pls sir madam hi hello dear thanks thank kindly ka ki ke hai ho mera meri mere mujhe aur ko se ne'.split(
    ' ',
  ),
);

/**
 * The section 10 measures, counted honestly: a ticket is resolved automatically only if no human touched it
 * (resolved_by = auto) and it was never reopened. DEMO tickets are never mixed into live counts; FAQ deflections are
 * reported apart from the auto-resolution rate.
 */
@Injectable()
export class SupportReports {
  constructor(private readonly store: SupportStore) {}

  private get db() {
    return this.store.db;
  }

  private where(p: Period, alias = 't') {
    const parts = [
      sql.raw(`${alias}.created_at >= `),
      sql`${p.from.toISOString()}::timestamptz`,
      sql.raw(` and ${alias}.created_at < `),
      sql`${p.to.toISOString()}::timestamptz`,
      sql.raw(` and ${alias}.data_mode = `),
      sql`${p.mode ?? 'live'}::data_mode`,
    ];
    if (p.panel) parts.push(sql.raw(` and ${alias}.panel = `), sql`${p.panel}`);
    return sql.join(parts, sql``);
  }

  async metrics(p: Period) {
    const w = this.where(p);
    const totals = (
      await this.db.execute<{
        total: number;
        auto: number;
        agent: number;
        open: number;
        reopened: number;
        escalated: number;
        replied: number;
        within10: number;
        p50: number | null;
        p95: number | null;
        breaches: number;
      }>(sql`
        select count(*)::int total,
          count(*) filter (where t.resolved_by = 'auto' and t.reopened_count = 0)::int auto,
          count(*) filter (where t.resolved_by = 'agent')::int agent,
          count(*) filter (where t.status not in ('RESOLVED_AUTO','RESOLVED_AGENT','CLOSED'))::int open,
          count(*) filter (where t.reopened_count > 0)::int reopened,
          count(*) filter (where t.automation_mode = 'HUMAN')::int escalated,
          count(*) filter (where t.first_reply_at is not null)::int replied,
          count(*) filter (where t.first_reply_at is not null and t.first_reply_at - t.created_at <= interval '10 seconds')::int within10,
          percentile_cont(0.5) within group (order by extract(epoch from t.first_reply_at - t.created_at)) p50,
          percentile_cont(0.95) within group (order by extract(epoch from t.first_reply_at - t.created_at)) p95,
          count(*) filter (where t.sla_breached_at is not null)::int breaches
        from support_ticket t where ${w}`)
    ).rows[0]!;
    const unmatched = (
      await this.db.execute<{ n: number }>(
        sql`select count(*)::int n from support_unmatched_log u join support_ticket t on t.id = u.ticket_id where ${w}`,
      )
    ).rows[0]!.n;
    const human = (
      await this.db.execute<{ avg_h: number | null; hcp_avg_h: number | null }>(sql`
        select avg(extract(epoch from fa.at - t.created_at) / 3600) avg_h,
          avg(extract(epoch from fa.at - t.created_at) / 3600) filter (where (t.last_snapshot->>'is_hcp')::boolean) hcp_avg_h
        from support_ticket t
        join lateral (select min(m.created_at) at from support_message m where m.ticket_id = t.id and m.sender = 'agent') fa on fa.at is not null
        where ${w}`)
    ).rows[0]!;
    const byIntent = (
      await this.db.execute<{
        intent: string | null;
        tickets: number;
        auto: number;
        no: number;
        yes: number;
      }>(sql`
        select t.intent_code intent, count(*)::int tickets,
          count(*) filter (where t.resolved_by = 'auto' and t.reopened_count = 0)::int auto,
          coalesce(sum((select count(*) from support_feedback f where f.ticket_id = t.id and not f.solved)), 0)::int no,
          coalesce(sum((select count(*) from support_feedback f where f.ticket_id = t.id and f.solved)), 0)::int yes
        from support_ticket t where ${w} group by t.intent_code order by tickets desc`)
    ).rows;
    const reasons = (
      await this.db.execute<{ reason: string; n: number }>(sql`
        select coalesce(t.handoff_reason, 'none') reason, count(*)::int n from support_ticket t
        where ${w} and t.automation_mode = 'HUMAN' group by 1 order by n desc`)
    ).rows;
    const agents = (
      await this.db.execute<{
        agent: string | null;
        email: string | null;
        assigned: number;
        replies: number;
        resolved: number;
      }>(sql`
        select t.assigned_agent_id agent, max(a.email) email, count(distinct t.id)::int assigned,
          coalesce(sum((select count(*) from support_message m where m.ticket_id = t.id and m.sender = 'agent')), 0)::int replies,
          count(*) filter (where t.resolved_by = 'agent')::int resolved
        from support_ticket t left join admin_user a on a.id = t.assigned_agent_id
        where ${w} and t.assigned_agent_id is not null group by t.assigned_agent_id order by assigned desc`)
    ).rows;
    const weeks = (
      await this.db.execute<{ week: string; total: number; auto: number; unmatched: number }>(sql`
        select to_char(date_trunc('week', t.created_at at time zone 'Asia/Kolkata'), 'YYYY-MM-DD') week, count(*)::int total,
          count(*) filter (where t.resolved_by = 'auto' and t.reopened_count = 0)::int auto,
          count(u.ticket_id)::int unmatched
        from support_ticket t left join support_unmatched_log u on u.ticket_id = t.id
        where ${w} group by 1 order by 1`)
    ).rows;
    const credits = (
      await this.db.execute<{ action: string; n: number; value: number; failed: number }>(sql`
        select l.action_code action, count(*) filter (where l.success)::int n, coalesce(sum(l.value) filter (where l.success), 0)::int value,
          count(*) filter (where not l.success)::int failed
        from support_action_log l where l.created_at >= ${p.from.toISOString()}::timestamptz and l.created_at < ${p.to.toISOString()}::timestamptz
          and l.data_mode = ${p.mode ?? 'live'}::data_mode ${p.panel ? sql`and l.panel = ${p.panel}` : sql``}
        group by 1 order by 1`)
    ).rows;
    const deflected = (
      await this.db.execute<{ yes: number; no: number }>(sql`
        select count(*) filter (where d.helpful)::int yes, count(*) filter (where d.helpful = false)::int no from support_deflection d
        where d.created_at >= ${p.from.toISOString()}::timestamptz and d.created_at < ${p.to.toISOString()}::timestamptz ${p.panel ? sql`and d.panel = ${p.panel}` : sql``}`)
    ).rows[0]!;
    const rate = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);
    return {
      period: {
        from: p.from.toISOString(),
        to: p.to.toISOString(),
        panel: p.panel ?? null,
        mode: p.mode ?? 'live',
      },
      totals: { ...totals, unmatched },
      measures: {
        autoResolutionRate: rate(totals.auto, totals.total),
        firstReplyWithin10sRate: rate(totals.within10, totals.replied),
        firstReplyP50Seconds: totals.p50 == null ? null : Math.round(totals.p50 * 10) / 10,
        firstReplyP95Seconds: totals.p95 == null ? null : Math.round(totals.p95 * 10) / 10,
        reopenRate: rate(totals.reopened, totals.total),
        unmatchedRate: rate(unmatched, totals.total),
        humanReplyHours: human.avg_h == null ? null : Math.round(human.avg_h * 10) / 10,
        hcpHumanReplyHours: human.hcp_avg_h == null ? null : Math.round(human.hcp_avg_h * 10) / 10,
        slaBreaches: totals.breaches,
      },
      targets: {
        autoResolutionRate: 90,
        firstReplyWithin10sRate: 100,
        noRatePerIntent: 8,
        reopenRate: 5,
        unmatchedRate: 5,
        humanReplyHours: 24,
        hcpHumanReplyHours: 8,
      },
      byIntent: byIntent.map((r) => ({
        ...r,
        noRate: rate(r.no, r.no + r.yes),
        autoRate: rate(r.auto, r.tickets),
      })),
      handoffReasons: reasons,
      agents,
      weeks: weeks.map((r) => ({
        ...r,
        autoRate: rate(r.auto, r.total),
        unmatchedRate: rate(r.unmatched, r.total),
      })),
      autoActions: credits,
      deflected,
    };
  }

  /** The weekly unmatched report (spec 9.1): common words and 2-word phrases, simple counts, no AI. */
  async unmatched(p: Period, limit = 40) {
    const w = this.where(p);
    const rows = (
      await this.db.execute<{
        ticket_id: number;
        panel: string;
        text: string;
        reviewed: boolean;
        converted: string | null;
        created_at: string;
        ticket_no: string;
      }>(sql`
        select u.ticket_id, u.panel, u.normalised_text text, u.reviewed, u.converted_to_intent converted, u.created_at, t.ticket_no
        from support_unmatched_log u join support_ticket t on t.id = u.ticket_id where ${w} order by u.created_at desc limit 500`)
    ).rows;
    const words = new Map<string, number>();
    const pairs = new Map<string, number>();
    for (const r of rows) {
      const ws = r.text.split(' ').filter((x) => x.length > 1 && !/^\d+$/.test(x));
      const seen = new Set<string>();
      const seenPairs = new Set<string>();
      ws.forEach((x, i) => {
        if (!STOP.has(x) && !seen.has(x)) {
          seen.add(x);
          words.set(x, (words.get(x) ?? 0) + 1);
        }
        const y = ws[i + 1];
        if (y && !(STOP.has(x) && STOP.has(y))) {
          const pr = `${x} ${y}`;
          if (!seenPairs.has(pr)) {
            seenPairs.add(pr);
            pairs.set(pr, (pairs.get(pr) ?? 0) + 1);
          }
        }
      });
    }
    const top = (m: Map<string, number>) =>
      [...m.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, limit)
        .map(([term, count]) => ({ term, count }));
    const m = await this.metrics(p);
    return {
      words: top(words),
      phrases: top(pairs).filter((x) => x.count > 1 || pairs.size < limit),
      texts: rows
        .slice(0, 200)
        .map((r) => ({
          ticketId: Number(r.ticket_id),
          ticketNo: r.ticket_no,
          panel: r.panel,
          text: r.text,
          reviewed: r.reviewed,
          converted: r.converted,
          createdAt: r.created_at,
        })),
      handoffReasons: m.handoffReasons,
      mostNo: m.byIntent
        .filter((r) => r.no > 0)
        .sort((a, b) => b.no - a.no)
        .slice(0, 5),
    };
  }
}
