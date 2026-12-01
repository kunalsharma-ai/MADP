import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { PanelCode } from '@madp/contracts';
import { Database } from '../db/database.js';
import { ConnectorRegistry } from '../connectors/connector-registry.js';

const DAY = 86_400_000;
const dayOf = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Panel screens (Engagement streaks, Rewards redemptions, Data requests) from what MADP itself holds, for a panel
 * whose admin API doesn't serve them (T2O and MHO today). Only data MADP really has is shown:
 * - streaks: days a member had survey activity, from the synced survey_participation;
 * - redemptions: points the panel recorded as redeemed, from the synced reward ledger (history, not a queue: the sync
 *   carries no request status or payout details, so nothing here can be approved or paid);
 * - data requests: MADP's own privacy requests that name the panel.
 * Every answer carries `source: 'madp_copy'` so the console can say where the rows come from and hide actions.
 */
@Injectable()
export class PanelCopy {
  constructor(
    private readonly database: Database,
    private readonly registry: ConnectorRegistry,
  ) {}

  private mode(panel: PanelCode) {
    return this.registry.get(panel).dataMode;
  }

  /** Same shape as the panel's GET /admin/engagement/streaks, built from survey activity days. */
  async streaks(panel: PanelCode, daysParam?: string) {
    const days = Math.max(7, Math.min(90, Number(daysParam) || 30));
    const mode = this.mode(panel);
    const db = this.database.db;
    const activity = sql`
      select distinct sp.panel_membership_id as m,
        (coalesce(sp.source_updated_at, sp.ended_at, sp.started_at, sp.updated_at) at time zone 'UTC')::date as day
      from survey_participation sp
      where sp.data_mode = ${mode} and sp.panel = ${panel}
        and coalesce(sp.source_updated_at, sp.ended_at, sp.started_at, sp.updated_at) >= now() - interval '400 days'`;
    const perDayRows = (
      await db.execute<{ day: string; members: number }>(sql`
        with d as (${activity})
        select to_char(day, 'YYYY-MM-DD') as day, count(*)::int as members from d
        where day > (now() at time zone 'UTC')::date - ${days}::int group by day`)
    ).rows;
    const lengths = (
      await db.execute<{ bucket: string; n: number }>(sql`
        with d as (${activity}),
        g as (select m, day, day - (row_number() over (partition by m order by day))::int as grp from d),
        runs as (select m, max(day) as last, count(*)::int as len from g group by m, grp)
        select case when len >= 30 then '30+' when len >= 7 then '7-29' else '1-6' end as bucket, count(*)::int as n
        from runs where last >= (now() at time zone 'UTC')::date - 1 group by 1`)
    ).rows;
    const byDay = new Map(perDayRows.map((r) => [r.day, Number(r.members)]));
    const perDay = Array.from({ length: days }, (_, i) => {
      const day = dayOf(new Date(Date.now() - (days - 1 - i) * DAY));
      return { day, members: byDay.get(day) ?? 0 };
    });
    const n = (k: string) => Number(lengths.find((r) => r.bucket === k)?.n ?? 0);
    return {
      source: 'madp_copy' as const,
      days,
      perDay,
      currentStreaks: { '1-6': n('1-6'), '7-29': n('7-29'), '30+': n('30+') },
    };
  }

  /**
   * Points the panel recorded as redeemed, newest first, from the synced reward ledger. They are finished
   * redemptions, so the queue counts stay empty and the switches read off: MADP can't see or change them.
   */
  async redemptions(panel: PanelCode, q: { limit?: number }) {
    const limit = Math.max(1, Math.min(200, Number(q.limit) || 100));
    const mode = this.mode(panel);
    const db = this.database.db;
    const rows = (
      await db.execute<{
        id: string;
        ref: string;
        reference: string | null;
        category: string;
        points: number;
        at: Date;
      }>(sql`
        select rl.id::text as id, rl.source_ref as ref, rl.reference, rl.category, rl.points,
          coalesce(rl.source_updated_at, rl.recorded_at) as at
        from reward_ledger rl
        where rl.data_mode = ${mode} and rl.panel = ${panel} and rl.bucket = 'redeemed'
        order by coalesce(rl.source_updated_at, rl.recorded_at) desc, rl.id desc
        limit ${limit}`)
    ).rows;
    const [sum] = (
      await db.execute<{ n: number; points: number; members: number }>(sql`
        select count(*)::int as n, coalesce(sum(abs(points)), 0)::int as points,
          count(distinct account_id)::int as members
        from reward_ledger where data_mode = ${mode} and panel = ${panel} and bucket = 'redeemed'`)
    ).rows;
    return {
      source: 'madp_copy' as const,
      items: rows.map((r) => ({
        id: r.id,
        reference: r.ref,
        item: { title: r.reference ?? r.category, kind: r.category },
        points: Math.abs(Number(r.points) || 0),
        status: 'fulfilled',
        payout: { method: null, masked: '' },
        member: null,
        createdAt: new Date(r.at).toISOString(),
      })),
      counts: {},
      switches: { redemptions: false, teenRedemptions: false },
      teensHidden: false,
      redeemed: {
        entries: Number(sum?.n ?? 0),
        points: Number(sum?.points ?? 0),
        members: Number(sum?.members ?? 0),
      },
    };
  }

  /**
   * MADP's own privacy requests that name this panel (Privacy, then Requests, is where they are worked). No member
   * names or e-mails are returned: the reference (for example a ticket number) is enough to find one there.
   */
  async dataRequests(panel: PanelCode, q: { status?: string }) {
    const mode = this.mode(panel);
    const status = q.status ?? 'open';
    const filter =
      status === 'all'
        ? sql``
        : status === 'open'
          ? sql`and status not in ('completed', 'rejected')`
          : sql`and status = ${status}`;
    const rows = (
      await this.database.db.execute<{
        id: string;
        kind: string;
        status: string;
        reference: string;
        received: Date;
        due: Date;
      }>(sql`
        select id::text as id, kind, status, reference, received_at as received, due_at as due
        from privacy_request
        where data_mode = ${mode} and ${panel}::text = any(panels) ${filter}
        order by received_at asc limit 500`)
    ).rows;
    return {
      source: 'madp_copy' as const,
      total: rows.length,
      items: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        status: r.status,
        reason: r.reference,
        member: null,
        createdAt: new Date(r.received).toISOString(),
        dueAt: new Date(r.due).toISOString(),
        ageDays: Math.max(0, Math.floor((Date.now() - new Date(r.received).getTime()) / DAY)),
      })),
    };
  }
}
