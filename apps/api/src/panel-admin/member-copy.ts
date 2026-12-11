import { HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { PanelCode } from '@madp/contracts';
import { Database } from '../db/database.js';
import { ConnectorRegistry } from '../connectors/connector-registry.js';
import { activityDaysSql } from './activity-days.js';
import { ledgerMarketing, type MarketingView } from './member-marketing.js';

const DAY = 86_400_000;
const RESPONSE_PAGE = 25;
const dayOf = (d: Date) => d.toISOString().slice(0, 10);
/** The calendar day `n` days before `day` (both `YYYY-MM-DD`). */
const daysBefore = (day: string, n: number) => dayOf(new Date(Date.parse(`${day}T00:00:00Z`) - n * DAY));

/**
 * The panel does not serve this member screen: it does not declare the capability (501) or has no such route (404,
 * an older backend). Then MADP answers from its own synced copy of that panel. A 404 for a member the panel does serve
 * would also land here, and the copy then answers 404 itself when it doesn't know the member either.
 */
export const panelLacksRoute = (e: unknown) =>
  e instanceof HttpException && (e.getStatus() === 501 || e.getStatus() === 404);

/**
 * A member's surveys, points and activity from MADP's synced copy (source_identity, survey_participation,
 * reward_ledger), for a panel whose admin API doesn't serve the member engagement screen (T2O and MHO today). Only
 * what the sync carries is filled: streak days are the member's activity days (sign-up, surveys, points; see
 * activity-days.ts), and the member's alert settings, referrals
 * and payout methods are not synced, so they are left empty and marked read-only.
 */
@Injectable()
export class MemberCopy {
  constructor(
    private readonly database: Database,
    private readonly registry: ConnectorRegistry,
  ) {}

  private async membership(panel: PanelCode, id: string) {
    const { dataMode } = this.registry.get(panel);
    const rows = (
      await this.database.db.execute<{
        membership: string;
        category: string;
        status: string;
        joined: Date | null;
        account: string | null;
        zone: string | null;
      }>(sql`
        select pm.id as membership, si.source_category as category, pm.status,
          coalesce(si.source_created_at, pm.joined_at, pm.created_at) as joined, la.id as account,
          si.timezone as zone
        from source_identity si join panel_membership pm on pm.source_identity_id = si.id
        left join loyalty_account la on la.panel_membership_id = pm.id
        where si.data_mode = ${dataMode} and si.panel = ${panel} and si.source_member_id = ${id} limit 1`)
    ).rows;
    if (!rows[0])
      throw new NotFoundException({
        code: 'not_found',
        message: 'MADP has no synced copy of this member yet',
      });
    return rows[0];
  }

  async engagement(panel: PanelCode, id: string) {
    const m = await this.membership(panel, id);
    const cat = String(m.category || '').toLowerCase();
    const teen = cat.includes('minor');
    const type = teen
      ? 'teen'
      : cat.startsWith('b2b') || cat.includes('professional')
        ? 'professional'
        : 'consumer';
    const db = this.database.db;
    const byStatus = (
      await db.execute<{ status: string; n: number; points: number }>(sql`
        select coalesce(nullif(status, ''), 'invited') as status, count(*)::int as n, coalesce(sum(points), 0)::int as points
        from survey_participation where panel_membership_id = ${m.membership} group by 1`)
    ).rows;
    const surveys = Object.fromEntries(byStatus.map((s) => [s.status, Number(s.n)]));
    const ended = ['complete', 'terminate', 'quota_full', 'quotafull', 'overquota'].reduce(
      (a, k) => a + (surveys[k] ?? 0),
      0,
    );
    const sums = m.account
      ? (
          await db.execute<{ bucket: string; points: number }>(sql`
            select bucket, coalesce(sum(points), 0)::int as points from reward_ledger where account_id = ${m.account} group by bucket`)
        ).rows
      : [];
    const b = (k: string) => Number(sums.find((r) => r.bucket === k)?.points ?? 0);
    const cleared = b('approved');
    const pending = b('pending');
    const spent = Math.abs(b('redeemed'));
    const days = (
      await db.execute<{ day: string; last: Date }>(sql`
        select to_char(day, 'YYYY-MM-DD') as day, max(at) as last
        from (${activityDaysSql(sql`pm.id = ${m.membership}`)}) d group by day`)
    ).rows;
    // "today" in the member's own time zone, the same zone the days above are counted in
    const [now] = (
      await db.execute<{ today: string }>(sql`
        select to_char((now() at time zone coalesce(
          (select name from pg_timezone_names where name = ${m.zone ?? ''}), 'UTC'))::date, 'YYYY-MM-DD') as today`)
    ).rows;
    const today = now?.today ?? dayOf(new Date());
    const set = new Set(days.map((d) => d.day));
    // A streak runs up to today, or up to yesterday while today can still keep it going.
    let cursor: string | null = set.has(today)
      ? today
      : set.has(daysBefore(today, 1))
        ? daysBefore(today, 1)
        : null;
    let current = 0;
    while (cursor && set.has(cursor)) {
      current += 1;
      cursor = daysBefore(cursor, 1);
    }
    let best = 0;
    let run = 0;
    let prev = 0;
    for (const d of [...set].sort()) {
      const t = Date.parse(`${d}T00:00:00Z`);
      run = prev && t - prev === DAY ? run + 1 : 1;
      best = Math.max(best, run);
      prev = t;
    }
    const strip = Array.from({ length: 7 }, (_, i) => {
      const d = daysBefore(today, 6 - i);
      return { day: d, active: set.has(d) };
    });
    const last = days.reduce<Date | null>(
      (a, d) => (!a || new Date(d.last) > a ? new Date(d.last) : a),
      null,
    );
    return {
      source: 'madp_copy' as const,
      member: {
        id,
        type,
        teen,
        status: m.status || 'active',
        joinedAt: m.joined ? new Date(m.joined).toISOString() : null,
        lastActivityAt: last ? last.toISOString() : null,
      },
      surveys: {
        byStatus: surveys,
        completeRate: ended ? (surveys.complete ?? 0) / ended : null,
        points: byStatus.find((s) => s.status === 'complete')?.points ?? 0,
      },
      points: {
        earned: cleared + pending + spent,
        cleared: cleared + spent,
        pending,
        onHold: 0,
        spent,
        available: cleared,
      },
      streak: { current, best, todayDone: set.has(today), next: null, strip },
      profiles: null,
      referrals: null,
      tasks: {},
      alerts: {
        notifications: {},
        survey: { invitesPerWeek: null },
        pushDevices: 0,
        whatsappAvailable: false,
      },
      payout: null,
    };
  }

  async responses(panel: PanelCode, id: string, q: { status?: string; page?: number }) {
    const m = await this.membership(panel, id);
    const status = String(q.status ?? '')
      .trim()
      .toLowerCase();
    const byStatus = /^[a-z_]{1,40}$/.test(status) ? sql`and status = ${status}` : sql``;
    const page = Math.max(1, Math.min(10_000, Number(q.page) || 1));
    const db = this.database.db;
    const [total] = (
      await db.execute<{ n: number }>(sql`
        select count(*)::int as n from survey_participation where panel_membership_id = ${m.membership} ${byStatus}`)
    ).rows;
    const rows = (
      await db.execute<{
        id: string;
        slug: string | null;
        status: string;
        points: number;
        loi: number | null;
        started: Date | null;
        ended: Date | null;
      }>(sql`
        select source_response_id as id, survey_slug as slug, status, points, loi, started_at as started, ended_at as ended
        from survey_participation where panel_membership_id = ${m.membership} ${byStatus}
        order by started_at desc nulls last, source_response_id desc
        limit ${RESPONSE_PAGE} offset ${(page - 1) * RESPONSE_PAGE}`)
    ).rows;
    return {
      source: 'madp_copy' as const,
      total: Number(total?.n ?? 0),
      page,
      size: RESPONSE_PAGE,
      items: rows.map((r) => ({
        id: r.id,
        survey: r.slug,
        slug: r.slug,
        status: r.status || 'invited',
        points: Number(r.points) || 0,
        loi: r.loi ?? null,
        source: null,
        startedAt: r.started ? new Date(r.started).toISOString() : null,
        endedAt: r.ended ? new Date(r.ended).toISOString() : null,
        rating: null,
      })),
    };
  }

  /**
   * The e-mail marketing opt-in MADP's consent ledger holds for these panel members (purpose email_marketing), for the
   * Members screen when the panel's own admin API says nothing (see member-marketing.ts).
   */
  async marketing(panel: PanelCode, ids: string[]): Promise<Map<string, MarketingView>> {
    const safe = ids.filter((id) => /^[\w-]{1,64}$/.test(id));
    const out = new Map<string, MarketingView>();
    if (!safe.length) return out;
    const { dataMode } = this.registry.get(panel);
    const rows = (
      await this.database.db.execute<{ id: string; status: string; at: Date | null }>(sql`
        select si.source_member_id as id, cr.status::text as status, cr.captured_at as at
        from source_identity si
        join consent_record cr on cr.master_person_id = si.master_person_id and cr.panel = si.panel
          and cr.data_mode = si.data_mode and cr.purpose = 'email_marketing'
        where si.data_mode = ${dataMode} and si.panel = ${panel}
          and si.source_member_id = any(${`{${safe.join(',')}}`}::text[])`)
    ).rows;
    for (const r of rows) {
      const v = ledgerMarketing(r.status, r.at);
      if (v) out.set(r.id, v);
    }
    return out;
  }
}
