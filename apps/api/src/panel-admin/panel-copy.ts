import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { PanelCode } from '@madp/contracts';
import { Database } from '../db/database.js';
import { ConnectorRegistry } from '../connectors/connector-registry.js';
import { FieldCrypto } from '../crypto/field-crypto.js';
import { activityDaysSql } from './activity-days.js';

const DAY = 86_400_000;
const dayOf = (d: Date) => d.toISOString().slice(0, 10);

/** A synced date of birth (YYYY-MM-DD or an ISO time), or null. */
function teenDob(v: string | null): Date | null {
  if (!v) return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T00:00:00Z` : v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Age in whole years on a day, from a date of birth (UTC). */
function ageOn(dob: Date, now: Date): number {
  let a = now.getUTCFullYear() - dob.getUTCFullYear();
  if (
    now.getUTCMonth() < dob.getUTCMonth() ||
    (now.getUTCMonth() === dob.getUTCMonth() && now.getUTCDate() < dob.getUTCDate())
  )
    a -= 1;
  return a;
}

/**
 * Panel screens (Engagement streaks, Rewards redemptions, Data requests) from what MADP itself holds, for a panel
 * whose admin API doesn't serve them (T2O and MHO today). Only data MADP really has is shown:
 * - streaks: a member's activity days (sign-up, surveys, points) in their own time zone, see activity-days.ts;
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
    private readonly crypto: FieldCrypto,
  ) {}

  private mode(panel: PanelCode) {
    return this.registry.get(panel).dataMode;
  }

  /** Same shape as the panel's GET /admin/engagement/streaks, built from members' activity days. */
  async streaks(panel: PanelCode, daysParam?: string) {
    const days = Math.max(7, Math.min(90, Number(daysParam) || 30));
    const mode = this.mode(panel);
    const db = this.database.db;
    const activity = sql`
      select distinct m, day, today from (${activityDaysSql(
        sql`si.data_mode = ${mode} and si.panel = ${panel}`,
        sql`now() - interval '400 days'`,
      )}) a`;
    const perDayRows = (
      await db.execute<{ day: string; members: number }>(sql`
        with d as (${activity}),
        -- the chart's days are UTC days; a member whose own day is already tomorrow (east of UTC) counts on today
        c as (select m, least(day, (now() at time zone 'UTC')::date) as day from d)
        select to_char(day, 'YYYY-MM-DD') as day, count(distinct m)::int as members from c
        where day > (now() at time zone 'UTC')::date - ${days}::int group by day`)
    ).rows;
    const lengths = (
      await db.execute<{ bucket: string; n: number }>(sql`
        with d as (${activity}),
        g as (select m, day, today, day - (row_number() over (partition by m order by day))::int as grp from d),
        runs as (select m, max(day) as last, max(today) as today, count(*)::int as len from g group by m, grp)
        select case when len >= 30 then '30+' when len >= 7 then '7-29' else '1-6' end as bucket, count(*)::int as n
        from runs where last >= today - 1 group by 1`)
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

  /**
   * Teen members of the panel from MADP's synced copy: every member whose panel category names a minor ("b2c-minor",
   * T2O's "minor", MFR's older "minor", MHO's "minor patient"). Used when the panel's own Teen list doesn't answer, or
   * answers with nobody while MADP holds synced teens (for example teens still on the older "minor" category, which
   * the panel's Teen list leaves out). Read-only: no registration, guardian or adult-terms data is synced, so those
   * stay empty and the console hides the actions. The name is first name and last initial, as on the panel's list.
   */
  async teens(panel: PanelCode, q: { turning18?: number; stage?: string }) {
    const mode = this.mode(panel);
    if (q.stage) return { source: 'madp_copy' as const, total: 0, due: 0, items: [] };
    const rows = (
      await this.database.db.execute<{
        id: string;
        first: string | null;
        last: string | null;
        dob: string | null;
        birthYear: number | null;
        status: string;
      }>(sql`
        select si.source_member_id as id, si.first_name_enc as first, si.last_name_enc as last,
          si.date_of_birth_enc as dob, si.birth_year as "birthYear", pm.status
        from source_identity si join panel_membership pm on pm.source_identity_id = si.id
        where si.data_mode = ${mode} and si.panel = ${panel} and lower(si.source_category) like '%minor%'
          and pm.status <> 'deleted'
        order by si.birth_year asc nulls last, si.source_member_id
        limit 500`)
    ).rows;
    const now = new Date();
    const items = rows
      .map((r) => {
        const first = this.crypto.decrypt(r.first) ?? '';
        const last = this.crypto.decrypt(r.last) ?? '';
        const dob = teenDob(this.crypto.decrypt(r.dob));
        const birthYear = dob ? dob.getUTCFullYear() : (r.birthYear ?? null);
        const turns18 = dob
          ? new Date(Date.UTC(dob.getUTCFullYear() + 18, dob.getUTCMonth(), dob.getUTCDate()))
          : null;
        return {
          id: r.id,
          name: [first, last ? `${last[0]}.` : ''].filter(Boolean).join(' ') || 'Teen member',
          birthYear,
          age: dob ? ageOn(dob, now) : birthYear ? now.getUTCFullYear() - birthYear : null,
          turns18: turns18 ? turns18.toISOString() : null,
          daysTo18: turns18 ? Math.ceil((turns18.getTime() - now.getTime()) / DAY) : null,
          memberStatus: r.status,
          adultMove: null,
          registration: null,
          guardian: null,
        };
      })
      .filter((t) => q.turning18 === undefined || (t.daysTo18 !== null && t.daysTo18 <= q.turning18));
    return {
      source: 'madp_copy' as const,
      total: items.length,
      due: items.filter((x) => x.age !== null && x.age >= 18).length,
      items,
    };
  }

  /** How many teen members MADP's synced copy holds for the panel. */
  async teenCount(panel: PanelCode): Promise<number> {
    const [r] = (
      await this.database.db.execute<{ n: number }>(sql`
        select count(*)::int as n from source_identity si join panel_membership pm on pm.source_identity_id = si.id
        where si.data_mode = ${this.mode(panel)} and si.panel = ${panel} and lower(si.source_category) like '%minor%'
          and pm.status <> 'deleted'`)
    ).rows;
    return Number(r?.n ?? 0);
  }
}
