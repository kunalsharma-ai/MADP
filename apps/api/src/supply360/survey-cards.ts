import { createHash } from 'node:crypto';
import { ConflictException, ForbiddenException, HttpException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { and, eq, sql, type SQL } from 'drizzle-orm';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import type {
  InvitationSend,
  PanelCode,
  Supply360Card,
  Supply360Choose,
  Supply360MembersQuery,
  Supply360PanelSettings,
  Supply360PanelView,
  Supply360PointsDecision,
} from '@madp/contracts';
import type { Principal } from '../auth/auth.types.js';
import { AuditService } from '../audit/audit.service.js';
import { FieldCrypto } from '../crypto/field-crypto.js';
import { Database, type Db } from '../db/database.js';
import { brandSettings, surveyProjects } from '../db/schema.js';
import { EngagementService } from '../engagement/engagement.service.js';
import { MailSender } from '../engagement/mail-sender.js';
import { nextSendTime } from '../engagement/schedule.js';
import { PanelAdminService } from '../panel-admin/panel-admin.service.js';
import type { ServicePrincipal } from './service-auth.guard.js';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export interface SentLink {
  membership: string;
  panel: PanelCode;
  invitationId: string;
  link: string;
}

/** The actor MADP names on the panel calls that send cards (no admin involved). */
const CARD_ACTOR = '00000000-0000-0000-0000-000000000003';
const CAPABILITY = 'admin.partner_surveys' as const;
/** The panel takes at most this many cards in one call. */
const PER_CALL = 200;
const PER_RUN = 1000;
/** Gaps between tries while a panel can't be reached; the last one repeats. */
const RETRY_MINUTES = [1, 5, 15, 60];
const FOUR_EYES_DEFAULT = 50_000;
const arr = (xs: readonly string[]) => `{${xs.join(',')}}`;

/** Refusals of the panel that a repeat would not change. */
const REFUSALS: Record<string, string> = {
  unknown_member: 'The panel does not know this member',
  member_not_active: "The member's account is not active on the panel",
  bad_link: 'The survey link is not an https address',
};

/** What Supply360's last event means on the panel; null while the member may still take the survey. */
export function outcomeOf(event: string): 'complete' | 'terminate' | 'overquota' | null {
  if (event === 'complete') return 'complete';
  if (event === 'quota_full') return 'overquota';
  return ['terminate', 'quality_fail', 'duplicate', 'security_reject'].includes(event) ? 'terminate' : null;
}

export interface CardFacts {
  live: boolean;
  audience: string;
  chosen: boolean;
  /** Supply360's last event for the invitation, or `authorized`. */
  event: string;
  points: number;
  decision: string | null;
  panelState: string | null;
  hasLink: boolean;
  /** When the survey or the member's hold ends, whichever is first; null = the hold was released. */
  until: Date | null;
}

/** The status the panel should show for this card; null when the panel has nothing to show or change. */
export function wantedState(c: CardFacts, now: Date): string | null {
  const reached = c.live && (c.audience === 'all' || c.chosen);
  const known = c.panelState !== null;
  const outcome = outcomeOf(c.event);
  if (outcome === 'complete') {
    if (c.decision === 'approved') return 'complete';
    if (!reached && !known) return null;
    if (c.decision === 'rejected') return known ? 'rejected' : null;
    return c.points > 0 ? 'review' : 'complete';
  }
  if (outcome) return reached || known ? outcome : null;
  if (reached && c.hasLink && c.until && c.until > now) return c.event === 'authorized' ? 'open' : 'started';
  return known && c.panelState !== 'withdrawn' ? 'withdrawn' : null;
}

/** SQL twin of "finished, and the points wait for an admin". Sees `c`, `sp` and the invitation `ci`. */
const POINTS_WAITING = sql`(ci.status = 'complete' and c.decision is null and coalesce(c.points, sp.points) > 0
  and (c.panel_state is not null or (sp.live and (sp.audience = 'all' or c.chosen_at is not null))))`;

export type CardColumns = {
  card: string | null;
  audience: string | null;
  chosen: boolean;
  panel_state: string | null;
  next_push_at: string | null;
  push_error: string | null;
  card_points: number | null;
  points_waiting: boolean;
  decision: 'approved' | 'rejected' | null;
};
export const cardView = (r: CardColumns): Supply360Card | null =>
  r.card
    ? {
        chosen: r.chosen,
        state: r.panel_state,
        syncing: r.next_push_at !== null,
        error: r.push_error,
        points: r.card_points,
        pointsWaiting: r.points_waiting,
        decision: r.decision,
      }
    : null;

type PushRow = {
  id: string;
  rev: number;
  attempts: number;
  project_ref: string;
  panel: PanelCode;
  member: string;
  link_enc: string | null;
  loi_minutes: number | null;
  closes_at: string | null;
  chosen: boolean;
  points: number | null;
  decision: string | null;
  panel_state: string | null;
  pushed_hash: string | null;
  name: string;
  minutes: number | null;
  project_points: number;
  live: boolean;
  audience: string;
  event: string;
  holding: boolean;
  hold_ends: string;
};
interface Outcome {
  id: string;
  rev: number;
  /** Null keeps the panel state, hash and points as they are. */
  state: string | null;
  hash: string | null;
  points: number | null;
  error: string | null;
  attempts: number;
  /** Null: nothing more to send. */
  next: Date | null;
}

/**
 * Supply360 surveys on the panels' own Surveys page (24 Dec 2026), next to the survey mail. An admin fills in the
 * survey's name and points, turns it on and says who gets it: everyone Supply360 sends to, or chosen members only
 * (then the others' mail is held too). MADP sends each member's own link to their panel, keeps the card in step with
 * what Supply360 reports, and has points added only after an admin approved them. Everything is off by default.
 */
@Injectable()
export class SurveyCards {
  private readonly logger = new Logger('SurveyCards');

  constructor(
    private readonly database: Database,
    private readonly crypto: FieldCrypto,
    private readonly audit: AuditService,
    private readonly engagement: EngagementService,
    private readonly mail: MailSender,
    private readonly panel: PanelAdminService,
  ) {}

  private get db() {
    return this.database.db;
  }

  // --- while Supply360 hands over invitations (SurveyInvites.send) ------------------------------------------------

  /** Says whether a member's mail must wait to be chosen. Locks the settings, so a choice made now is not missed. */
  async notChosen(tx: Tx, client: string, project: string): Promise<(membership: string) => boolean> {
    const [s] = (
      await tx.execute<{ audience: string }>(sql`
        select audience from survey_project where client_id = ${client} and project_ref = ${project} for share`)
    ).rows;
    if (s?.audience !== 'chosen') return () => false;
    const { rows } = await tx.execute<{ m: string }>(sql`
      select panel_membership_id as m from survey_card where client_id = ${client} and project_ref = ${project} and chosen_at is not null`);
    const chosen = new Set(rows.map((r) => r.m));
    return (m) => !chosen.has(m);
  }

  /** Keeps each member's own link, encrypted, so the card can open it. */
  async keepLinks(tx: Tx, svc: ServicePrincipal, body: InvitationSend, links: SentLink[]) {
    if (!links.length) return;
    // One row per member: with two invitations in one call, the later one counts.
    const rows = [...new Map(links.map((l) => [l.membership, l])).values()].map((l) => ({
      panel: l.panel,
      m: l.membership,
      inv: l.invitationId,
      link: this.crypto.encrypt(l.link),
    }));
    await tx.execute(sql`
      insert into survey_card (data_mode, client_id, project_ref, panel, panel_membership_id, invitation_id, link_enc, loi_minutes, closes_at, next_push_at, rev)
      select ${svc.dataMode}, ${svc.id}, ${body.projectRef}, x.panel, x.m, x.inv, x.link, ${body.survey.loiMinutes ? Math.ceil(body.survey.loiMinutes) : null}::int,
        ${body.survey.closesAt ? new Date(body.survey.closesAt) : null}::timestamptz, ${this.mail.clock()}::timestamptz, 1
      from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) as x(panel text, m uuid, inv uuid, link text)
      on conflict (client_id, project_ref, panel_membership_id) do update set
        invitation_id = excluded.invitation_id, link_enc = excluded.link_enc, loi_minutes = excluded.loi_minutes, closes_at = excluded.closes_at,
        next_push_at = excluded.next_push_at, rev = survey_card.rev + 1, attempts = 0, updated_at = now()`);
  }

  /** Marks cards for the next run. `where` sees `c` (survey_card). */
  async touch(where: SQL, db: Db | Tx = this.db) {
    await db.execute(sql`
      update survey_card c set next_push_at = ${this.mail.clock()}, rev = c.rev + 1, attempts = 0, updated_at = now()
      where c.invitation_id is not null and (${where})`);
  }

  // --- the console ----------------------------------------------------------------------------------------------

  async save(b: Supply360PanelSettings, admin: Principal): Promise<Supply360PanelView> {
    const mode = await this.projectMode(b.client, b.project);
    const key = and(eq(surveyProjects.clientId, b.client), eq(surveyProjects.projectRef, b.project));
    const next = { name: b.name, minutes: b.minutes, points: b.points, live: b.live, audience: b.audience };
    const moved = await this.db.transaction(async (tx) => {
      const [before] = await tx.select().from(surveyProjects).where(key).for('update');
      await tx
        .insert(surveyProjects)
        .values({ dataMode: mode, clientId: b.client, projectRef: b.project, ...next, updatedBy: admin.id })
        .onConflictDoUpdate({
          target: [surveyProjects.clientId, surveyProjects.projectRef],
          set: { ...next, updatedBy: admin.id, updatedAt: new Date() },
        });
      const mails = await this.applyHolds(tx, b.client, b.project);
      await this.touch(sql`c.client_id = ${b.client} and c.project_ref = ${b.project}`, tx);
      const pick = before && { name: before.name, minutes: before.minutes, points: before.points, live: before.live, audience: before.audience };
      return { before: pick ?? null, mails };
    });
    await this.audit.record({
      actorId: admin.id,
      actorType: 'admin',
      action: 'supply360.panel_settings',
      targetType: 'service_client',
      targetId: b.client,
      before: moved.before,
      after: next,
      reason: b.reason,
      metadata: { projectRef: b.project, ...moved.mails },
    });
    return (await this.view(b.client, b.project))!;
  }

  async choose(b: Supply360Choose, admin: Principal) {
    const changed = await this.db.transaction(async (tx) => {
      const [s] = await tx
        .select({ id: surveyProjects.id })
        .from(surveyProjects)
        .where(and(eq(surveyProjects.clientId, b.client), eq(surveyProjects.projectRef, b.project)))
        .for('update');
      if (!s) throw new ConflictException('Save the survey name and points of this project first, then choose members');
      let n: number;
      if (b.chosen) {
        // Only members Supply360 holds for this project now, and nobody who finished.
        const { rows } = await tx.execute(sql`
          insert into survey_card (data_mode, client_id, project_ref, panel, panel_membership_id, chosen_at, chosen_by)
          select h.data_mode, ${b.client}, ${b.project}, h.panel, h.m, now(), ${admin.id} from (
            select distinct on (rm.panel_membership_id) rm.panel_membership_id as m, pm.panel, ar.data_mode, ar.created_at
            from reservation_member rm join audience_reservation ar on ar.id = rm.reservation_id
            join panel_membership pm on pm.id = rm.panel_membership_id
            left join survey_card c on c.client_id = ar.client_id and c.project_ref = ar.project_ref and c.panel_membership_id = pm.id
            left join survey_invitation ci on ci.id = c.invitation_id
            where ar.client_id = ${b.client} and ar.project_ref = ${b.project} and ar.status = 'active' and ar.expires_at > now()
              and rm.refused_reason is null and c.chosen_at is null
              and (ci.status is null or ci.status in ('authorized', 'click', 'start', 'partial', 'technical_error'))
              and ${b.panel ? sql`pm.panel = ${b.panel}` : sql`true`}
              and ${b.count ? sql`true` : sql`pm.id = any(${arr(b.members)}::uuid[])`}
            order by rm.panel_membership_id, ar.created_at
          ) h order by h.created_at, h.m limit ${b.count ?? b.members.length}
          on conflict (client_id, project_ref, panel_membership_id) do update set chosen_at = now(), chosen_by = ${admin.id}, updated_at = now()
          returning id`);
        n = rows.length;
      } else {
        const { rows } = await tx.execute(sql`
          update survey_card set chosen_at = null, chosen_by = null, updated_at = now()
          where client_id = ${b.client} and project_ref = ${b.project} and chosen_at is not null
            and panel_membership_id = any(${arr(b.members)}::uuid[]) returning id`);
        n = rows.length;
      }
      const mails = await this.applyHolds(tx, b.client, b.project);
      await this.touch(sql`c.client_id = ${b.client} and c.project_ref = ${b.project}`, tx);
      return { changed: n, ...mails };
    });
    await this.audit.record({
      actorId: admin.id,
      actorType: 'admin',
      action: b.chosen ? 'supply360.members_chosen' : 'supply360.members_unchosen',
      targetType: 'service_client',
      targetId: b.client,
      metadata: { projectRef: b.project, count: b.count ?? null, panel: b.panel ?? null, members: b.members.slice(0, 50), ...changed },
    });
    return changed;
  }

  /** Approves or rejects the points of members who finished. The panel adds them on the next run, once. */
  async decide(b: Supply360PointsDecision, admin: Principal) {
    const done = await this.db.transaction(async (tx) => {
      const { rows } = await tx.execute<{ id: string; m: string; panel: PanelCode; points: number; updated_by: string | null }>(sql`
        select c.id, c.panel_membership_id as m, c.panel, coalesce(c.points, sp.points) as points, sp.updated_by
        from survey_card c join survey_project sp on sp.client_id = c.client_id and sp.project_ref = c.project_ref
        join survey_invitation ci on ci.id = c.invitation_id
        where c.client_id = ${b.client} and c.project_ref = ${b.project} and c.panel_membership_id = any(${arr(b.members)}::uuid[])
          and ${POINTS_WAITING} for update of c`);
      if (!rows.length) throw new ConflictException('None of these members has points waiting');
      if (b.decision === 'approve') {
        const limits = new Map((await tx.select({ panel: brandSettings.panel, at: brandSettings.fourEyesPoints }).from(brandSettings)).map((r) => [r.panel, r.at]));
        const big = rows.some((r) => r.points >= (limits.get(r.panel) ?? FOUR_EYES_DEFAULT));
        if (big && (!admin.permissions.includes('payouts.approve') || rows[0]!.updated_by === admin.id))
          throw new ForbiddenException('This many points need a second admin: someone else than the admin who set them, with payout approval rights');
      }
      await tx.execute(sql`
        update survey_card c set decision = ${b.decision === 'approve' ? 'approved' : 'rejected'}, decided_by = ${admin.id}, decided_at = now(),
          decision_reason = ${b.reason}, points = x.points
        from jsonb_to_recordset(${JSON.stringify(rows.map((r) => ({ id: r.id, points: r.points })))}::jsonb) as x(id uuid, points int) where c.id = x.id`);
      await this.touch(sql`c.id = any(${arr(rows.map((r) => r.id))}::uuid[])`, tx);
      return rows;
    });
    const points = b.decision === 'approve' ? done.reduce((n, r) => n + r.points, 0) : 0;
    await this.audit.record({
      actorId: admin.id,
      actorType: 'admin',
      action: `supply360.points_${b.decision}`,
      targetType: 'service_client',
      targetId: b.client,
      reason: b.reason,
      metadata: { projectRef: b.project, members: done.length, points, memberships: done.map((r) => r.m).slice(0, 50) },
    });
    return { decided: done.length, skipped: new Set(b.members).size - done.length, points };
  }

  async view(client: string, project: string): Promise<Supply360PanelView | null> {
    const [s] = (
      await this.db.execute<{
        name: string;
        minutes: number | null;
        points: number;
        live: boolean;
        audience: 'all' | 'chosen';
        chosen: string;
        on_panel: string;
        waiting: string;
        errors: string;
        panels: PanelCode[];
      }>(sql`
        select sp.name, sp.minutes, sp.points, sp.live, sp.audience, count(c.chosen_at) as chosen,
          count(*) filter (where c.panel_state in ('open', 'started')) as on_panel,
          count(*) filter (where ${POINTS_WAITING}) as waiting, count(c.push_error) as errors,
          array(select distinct pm.panel from reservation_member rm join audience_reservation ar on ar.id = rm.reservation_id
            join panel_membership pm on pm.id = rm.panel_membership_id where ar.client_id = sp.client_id and ar.project_ref = sp.project_ref) as panels
        from survey_project sp left join survey_card c on c.client_id = sp.client_id and c.project_ref = sp.project_ref
        left join survey_invitation ci on ci.id = c.invitation_id
        where sp.client_id = ${client} and sp.project_ref = ${project} group by sp.id`)
    ).rows;
    if (!s) return null;
    return {
      name: s.name,
      minutes: s.minutes,
      points: s.points,
      live: s.live,
      audience: s.audience,
      chosen: Number(s.chosen),
      onPanel: Number(s.on_panel),
      pointsWaiting: Number(s.waiting),
      errors: Number(s.errors),
      unsupported: s.panels.filter((p) => !this.panel.offers(p, CAPABILITY)),
    };
  }

  /** The card's columns for the member list, whose rows are `r` (client_id, project_ref, m). */
  joinTo(only: Supply360MembersQuery['card']) {
    return {
      join: sql`left join survey_card c on c.client_id = r.client_id and c.project_ref = r.project_ref and c.panel_membership_id = r.m
        left join survey_project sp on sp.client_id = r.client_id and sp.project_ref = r.project_ref
        left join survey_invitation ci on ci.id = c.invitation_id`,
      columns: sql`c.id as card, sp.audience, c.chosen_at is not null as chosen, c.panel_state, c.next_push_at, c.push_error, c.decision,
        coalesce(c.points, sp.points) as card_points, coalesce(${POINTS_WAITING}, false) as points_waiting`,
      filter:
        only === 'chosen' ? sql`c.chosen_at is not null` : only === 'points' ? POINTS_WAITING : only === 'errors' ? sql`c.push_error is not null` : sql`true`,
    };
  }

  private async projectMode(client: string, project: string): Promise<'demo' | 'live'> {
    const [r] = (
      await this.db.execute<{ data_mode: 'demo' | 'live' }>(sql`
        select data_mode from audience_reservation where client_id = ${client} and project_ref = ${project} order by created_at desc limit 1`)
    ).rows;
    if (!r) throw new NotFoundException('No members were held for this project');
    return r.data_mode;
  }

  /**
   * Holds the waiting survey mails of members who are not chosen, and lets the others go at the member's next allowed
   * hour. A project for everyone holds nothing.
   */
  private async applyHolds(tx: Tx, client: string, project: string): Promise<{ mailsHeld: number; mailsReleased: number }> {
    const { rows } = await tx.execute<{ mail: string; status: string; hold: boolean; panel: PanelCode; timezone: string | null; closes_at: string | null }>(sql`
      select mo.id as mail, mo.status, (sp.audience = 'chosen' and c.chosen_at is null) as hold, mo.panel, id.timezone, c.closes_at
      from survey_delivery d join mail_outbox mo on mo.id = d.mail_id
      join survey_invitation si on si.id = d.invitation_id
      join panel_membership pm on pm.id = si.panel_membership_id join source_identity id on id.id = pm.source_identity_id
      join survey_project sp on sp.client_id = si.client_id and sp.project_ref = si.project_ref
      left join survey_card c on c.client_id = si.client_id and c.project_ref = si.project_ref and c.panel_membership_id = si.panel_membership_id
      where si.client_id = ${client} and si.project_ref = ${project} and mo.status in ('queued', 'held') for update of mo`);
    const hold = rows.filter((r) => r.hold && r.status === 'queued').map((r) => r.mail);
    if (hold.length) await tx.execute(sql`update mail_outbox set status = 'held' where id = any(${arr(hold)}::uuid[])`);
    const now = this.mail.clock();
    const policies = new Map<PanelCode, { quietStartHour: number; quietEndHour: number }>();
    const release: { id: string; at: string }[] = [];
    const late: string[] = [];
    for (const r of rows.filter((x) => !x.hold && x.status === 'held')) {
      if (!policies.has(r.panel)) policies.set(r.panel, await this.engagement.policy(r.panel));
      const policy = policies.get(r.panel)!;
      const at = nextSendTime(now, r.timezone, policy.quietStartHour, policy.quietEndHour);
      if (r.closes_at && at >= new Date(r.closes_at)) late.push(r.mail);
      else release.push({ id: r.mail, at: at.toISOString() });
    }
    if (late.length)
      await tx.execute(sql`
        with gone as (update mail_outbox set status = 'cancelled', last_error = 'survey_closed' where id = any(${arr(late)}::uuid[]) returning event_id)
        update communication_event set state = 'cancelled', reason = 'stopped' where id in (select event_id from gone)`);
    if (release.length) {
      const x = sql`jsonb_to_recordset(${JSON.stringify(release)}::jsonb) as x(id uuid, at timestamptz)`;
      await tx.execute(sql`update mail_outbox mo set status = 'queued', not_before = x.at from ${x} where mo.id = x.id`);
      await tx.execute(sql`update survey_delivery d set not_before = x.at from ${x} where d.mail_id = x.id`);
    }
    return { mailsHeld: hold.length, mailsReleased: release.length };
  }

  // --- to the panels ----------------------------------------------------------------------------------------------

  /** Sends every changed card to its panel. DEMO members never reach a panel. */
  async push(): Promise<{ sent: number; failed: number }> {
    const now = this.mail.clock();
    const { rows } = await this.db.execute<PushRow>(sql`
      select c.id, c.rev, c.attempts, c.project_ref, c.panel, id.source_member_id as member, c.link_enc, c.loi_minutes, c.closes_at,
        c.chosen_at is not null as chosen, c.points, c.decision, c.panel_state, c.pushed_hash, sp.name, sp.minutes, sp.points as project_points,
        sp.live, sp.audience, ci.status as event, ar.status = 'active' as holding, ar.expires_at as hold_ends
      from survey_card c
      join survey_project sp on sp.client_id = c.client_id and sp.project_ref = c.project_ref
      join survey_invitation ci on ci.id = c.invitation_id join audience_reservation ar on ar.id = ci.reservation_id
      join panel_membership pm on pm.id = c.panel_membership_id join source_identity id on id.id = pm.source_identity_id
      where c.next_push_at <= ${now} and c.data_mode = 'live' and pm.data_mode = 'live'
      order by c.next_push_at limit ${PER_RUN}`);
    const out = { sent: 0, failed: 0 };
    const done: Outcome[] = [];
    const calls = new Map<string, { row: PushRow; item: Record<string, unknown>; hash: string; points: number }[]>();
    for (const row of rows) {
      const ends = [row.hold_ends, row.closes_at].filter((x): x is string => !!x).map((x) => new Date(x).getTime());
      const until = row.holding ? new Date(Math.min(...ends)) : null;
      const status = wantedState(
        {
          live: row.live,
          audience: row.audience,
          chosen: row.chosen,
          event: row.event,
          points: row.points ?? row.project_points,
          decision: row.decision,
          panelState: row.panel_state,
          hasLink: row.link_enc !== null,
          until,
        },
        now,
      );
      const nothing = { id: row.id, rev: row.rev, state: null, hash: null, points: null, error: null, attempts: 0, next: null };
      if (!status) {
        done.push(nothing);
        continue;
      }
      const going = status === 'open' || status === 'started';
      const points = going ? row.project_points : (row.points ?? row.project_points);
      const link = going ? this.crypto.decrypt(row.link_enc)! : '';
      const item = {
        memberId: row.member,
        name: row.name,
        link,
        minutes: row.minutes ?? row.loi_minutes ?? 0,
        points,
        closesAt: until?.toISOString() ?? null,
        status,
      };
      const hash = createHash('sha256').update(JSON.stringify(item)).digest('hex');
      if (hash === row.pushed_hash) {
        done.push(nothing);
        continue;
      }
      const key = `${row.panel}|${row.project_ref}`;
      calls.set(key, [...(calls.get(key) ?? []), { row, item: { key: row.id, ...item }, hash, points }]);
    }
    for (const list of calls.values())
      for (let i = 0; i < list.length; i += PER_CALL) {
        const part = list.slice(i, i + PER_CALL);
        const { panel, project_ref } = part[0]!.row;
        let answers = new Map<string, { ok: boolean; status?: string; reason?: string }>();
        let failure: string | null = null;
        if (!this.panel.offers(panel, CAPABILITY)) failure = `${panel.toUpperCase()} needs its new version first, then Check contract on Panel connections`;
        else
          try {
            const r = await this.panel.call<{ results: { key: string; ok: boolean; status?: string; reason?: string }[] }>(
              panel,
              CARD_ACTOR,
              'POST',
              R.partnerSurveys,
              undefined,
              { project: project_ref, items: part.map((p) => p.item) },
            );
            answers = new Map(r.results.map((x) => [x.key, x]));
          } catch (e) {
            failure = e instanceof HttpException ? e.message.slice(0, 250) : 'The panel could not be reached';
            this.logger.warn(`Survey cards for ${panel} wait: ${failure}`);
          }
        for (const { row, hash, points } of part) {
          const a = answers.get(row.id);
          const base = { id: row.id, rev: row.rev };
          if (a?.ok) {
            done.push({ ...base, state: a.status ?? null, hash, points, error: null, attempts: 0, next: null });
            out.sent++;
            continue;
          }
          out.failed++;
          if (a && a.reason !== 'busy') {
            // The panel said no for good; a later change tries again.
            const why = a.reason?.startsWith('already_') ? `Already finished on the panel (${a.reason.slice(8)})` : (REFUSALS[a.reason ?? ''] ?? `The panel refused the card (${a.reason ?? 'no reason'})`);
            done.push({ ...base, state: a.status ?? null, hash: null, points: null, error: why, attempts: 0, next: null });
            continue;
          }
          const wait = RETRY_MINUTES[Math.min(row.attempts, RETRY_MINUTES.length - 1)]!;
          done.push({ ...base, state: null, hash: null, points: null, error: failure ?? 'The panel was busy with this card', attempts: row.attempts + 1, next: new Date(now.getTime() + wait * 60_000) });
        }
        await this.settle(done.splice(0));
      }
    await this.settle(done);
    return out;
  }

  /** Writes what the panel answered. A card changed meanwhile (a newer `rev`) stays marked for the next run. */
  private async settle(done: Outcome[]) {
    if (!done.length) return;
    await this.db.execute(sql`
      update survey_card c set panel_state = coalesce(x.state, c.panel_state), pushed_hash = coalesce(x.hash, c.pushed_hash),
        points = case when c.decision is null then coalesce(x.points, c.points) else c.points end, push_error = x.error,
        attempts = case when c.rev = x.rev then x.attempts else c.attempts end,
        next_push_at = case when c.rev = x.rev then x.next else c.next_push_at end
      from jsonb_to_recordset(${JSON.stringify(done)}::jsonb) as x(id uuid, rev int, state text, hash text, points int, error text, attempts int, next timestamptz)
      where c.id = x.id`);
  }
}
