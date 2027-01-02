import { createHash } from 'node:crypto';
import { ConflictException, HttpException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { sql, type SQL } from 'drizzle-orm';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import type {
  InvitationSend,
  PanelCode,
  ProjectState,
  ProjectStateAnswer,
  ProjectStateSet,
  RewardDecisions,
  RewardDecisionsAnswer,
  Supply360Card,
  Supply360MembersQuery,
  Supply360PanelView,
  Supply360Release,
} from '@madp/contracts';
import type { Principal } from '../auth/auth.types.js';
import { AuditService } from '../audit/audit.service.js';
import { FieldCrypto } from '../crypto/field-crypto.js';
import { Database, type Db } from '../db/database.js';
import { brandSettings } from '../db/schema.js';
import { EngagementService } from '../engagement/engagement.service.js';
import { MailSender } from '../engagement/mail-sender.js';
import { PROJECT_HOLD } from '../engagement/mail-reasons.js';
import { nextSendTime } from '../engagement/schedule.js';
import { PanelAdminService } from '../panel-admin/panel-admin.service.js';
import type { ServicePrincipal } from './service-auth.guard.js';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export interface SentLink {
  membership: string;
  panel: PanelCode;
  invitationId: string;
  link: string;
  /** What Supply360 offers for a complete; undefined from a Supply360 that does not send points. */
  points?: number;
}
/** What members see when Supply360 sends no survey name. */
export const DEFAULT_SURVEY_NAME = 'New survey';

/** The actor MADP names on the panel calls that send cards (no admin involved). */
const CARD_ACTOR = '00000000-0000-0000-0000-000000000003';
const CAPABILITY = 'admin.partner_surveys' as const;
const TEEN_CAPABILITY = 'admin.partner_surveys.teens' as const;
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
  teen_not_allowed: "The teen's permission from a parent is not active any more",
  not_a_teen: 'The member is not a teen of 13 to 17 any more',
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
  /** Supply360 has the project on hold or closed: nobody can take the survey now. */
  stopped: boolean;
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
  if (reached && !c.stopped && c.hasLink && c.until && c.until > now) return c.event === 'authorized' ? 'open' : 'started';
  return known && c.panelState !== 'withdrawn' ? 'withdrawn' : null;
}

/** What a member gets for a complete: as shown, else as offered to them, else the project's. */
const POINTS = sql`coalesce(c.points, c.offered_points, sp.points)`;
/** The member's survey is, or should be, on their Surveys page. */
const REACHED = sql`(c.panel_state is not null or (sp.live and (sp.audience = 'all' or c.chosen_at is not null)))`;
/** SQL twin of "finished, and the points wait for Supply360". Sees `c`, `sp` and the invitation `ci`. */
const POINTS_WAITING = sql`(ci.status = 'complete' and c.decision is null and ${POINTS} > 0 and ${REACHED})`;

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
  offered_points: number | null;
  points: number | null;
  decision: string | null;
  panel_state: string | null;
  pushed_hash: string | null;
  name: string;
  minutes: number | null;
  project_points: number;
  live: boolean;
  audience: string;
  teen: boolean;
  stopped: boolean;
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
 * Supply360 surveys on the panels' own Surveys page, next to the survey mail. Supply360 decides who gets a survey, its
 * name and its points, and approves the points after a complete (26 Dec 2026); admins here only watch. MADP sends each
 * member's own link to their panel and keeps the card in step with what Supply360 reports. The mail switches in Sending
 * control still decide whether anything is taken from Supply360 at all.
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

  /**
   * Takes over the name and points Supply360 sends, and shows the project on the Surveys page. Members invited earlier
   * keep the points they were offered.
   */
  async fromSupply360(tx: Tx, svc: ServicePrincipal, body: InvitationSend, tooMuch: (panel: PanelCode, points: number) => boolean) {
    const points = body.deliveries.find((d) => d.points !== undefined && !svc.panels.some((p) => tooMuch(p, d.points!)))?.points;
    if (points === undefined) return;
    const client = svc.id;
    const project = body.projectRef;
    await tx.execute(sql`
      insert into survey_project (data_mode, client_id, project_ref, name, points, live, audience)
      values (${svc.dataMode}, ${client}, ${project}, ${body.survey.name ?? DEFAULT_SURVEY_NAME}, ${points}, true, 'all')
      on conflict (client_id, project_ref) do nothing`);
    const [old] = (
      await tx.execute<{ name: string; minutes: number | null; points: number; live: boolean }>(sql`
        select name, minutes, points, live from survey_project where client_id = ${client} and project_ref = ${project} for update`)
    ).rows;
    const name = body.survey.name ?? old!.name;
    if (old!.name === name && old!.points === points && old!.live && old!.minutes === null) return;
    if (old!.points !== points)
      await tx.execute(sql`
        update survey_card set offered_points = ${old!.points}
        where client_id = ${client} and project_ref = ${project} and invitation_id is not null and offered_points is null`);
    await tx.execute(sql`
      update survey_project set name = ${name}, points = ${points}, minutes = null, live = true, updated_by = null, updated_at = now()
      where client_id = ${client} and project_ref = ${project}`);
    await this.touch(sql`c.client_id = ${client} and c.project_ref = ${project}`, tx);
  }

  /** The points from which a brand wants a second person: Supply360 may not offer that much. */
  async limits(db: Db | Tx = this.db): Promise<(panel: PanelCode, points: number) => boolean> {
    const rows = await db.select({ panel: brandSettings.panel, at: brandSettings.fourEyesPoints }).from(brandSettings);
    const at = new Map<string, number>(rows.map((r) => [r.panel, r.at]));
    return (panel, points) => points > 0 && points >= (at.get(panel) ?? FOUR_EYES_DEFAULT);
  }

  /** Projects limited to chosen members before 26 Dec 2026: says whether a mail without points must keep waiting. */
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
      points: l.points ?? null,
    }));
    await tx.execute(sql`
      insert into survey_card (data_mode, client_id, project_ref, panel, panel_membership_id, invitation_id, link_enc, offered_points, chosen_at, loi_minutes, closes_at, next_push_at, rev)
      select ${svc.dataMode}, ${svc.id}, ${body.projectRef}, x.panel, x.m, x.inv, x.link, x.points,
        case when x.points is not null then now() end, ${body.survey.loiMinutes ? Math.ceil(body.survey.loiMinutes) : null}::int,
        ${body.survey.closesAt ? new Date(body.survey.closesAt) : null}::timestamptz, ${this.mail.clock()}::timestamptz, 1
      from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) as x(panel text, m uuid, inv uuid, link text, points int)
      on conflict (client_id, project_ref, panel_membership_id) do update set
        invitation_id = excluded.invitation_id, link_enc = excluded.link_enc,
        offered_points = coalesce(excluded.offered_points, survey_card.offered_points), chosen_at = coalesce(survey_card.chosen_at, excluded.chosen_at), loi_minutes = excluded.loi_minutes, closes_at = excluded.closes_at,
        next_push_at = excluded.next_push_at, rev = survey_card.rev + 1, attempts = 0, updated_at = now()`);
  }

  /** Marks cards for the next run. `where` sees `c` (survey_card). */
  async touch(where: SQL, db: Db | Tx = this.db) {
    await db.execute(sql`
      update survey_card c set next_push_at = ${this.mail.clock()}, rev = c.rev + 1, attempts = 0, updated_at = now()
      where c.invitation_id is not null and (${where})`);
  }

  // --- open, on hold or closed, and the name ----------------------------------------------------------------------

  async stateOf(db: Db | Tx, client: string, project: string): Promise<ProjectState> {
    const [r] = (
      await db.execute<{ state: ProjectState }>(sql`
        select state from survey_project_state where client_id = ${client} and project_ref = ${project} for share`)
    ).rows;
    return r?.state ?? 'open';
  }

  /** Follows Supply360: a new name on open cards, cards and waiting mails off for a hold, back on again, or gone. */
  async setState(svc: ServicePrincipal, b: ProjectStateSet): Promise<ProjectStateAnswer> {
    const { projectRef: project, version } = b;
    const none = { mailsHeld: 0, mailsReleased: 0, mailsDropped: 0 };
    const { was, ...answer } = await this.db.transaction(async (tx) => {
      const [known] = (
        await tx.execute(sql`select 1 from audience_reservation where client_id = ${svc.id} and project_ref = ${project} limit 1`)
      ).rows;
      if (!known) throw new NotFoundException('No members were held for this project');
      await tx.execute(sql`
        insert into survey_project_state (data_mode, client_id, project_ref, state, version)
        values (${svc.dataMode}, ${svc.id}, ${project}, 'open', 0) on conflict (client_id, project_ref) do nothing`);
      const [old] = (
        await tx.execute<{ state: ProjectState; version: number }>(sql`
          select state, version from survey_project_state where client_id = ${svc.id} and project_ref = ${project} for update`)
      ).rows;
      const was = old!.state;
      if (version <= old!.version || was === 'closed')
        return { was, projectRef: project, state: was, version: old!.version, applied: false, ...none };
      await tx.execute(sql`
        update survey_project_state set state = ${b.state}, version = ${version}, updated_at = now()
        where client_id = ${svc.id} and project_ref = ${project}`);
      const renamed = b.name
        ? (
            await tx.execute(sql`
              update survey_project set name = ${b.name}, updated_at = now()
              where client_id = ${svc.id} and project_ref = ${project} and name <> ${b.name} returning id`)
          ).rows.length > 0
        : false;
      const out = { ...none };
      if (b.state === 'open') {
        if (was === 'hold') Object.assign(out, await this.releaseMails(tx, svc.id, project, sql`mo.last_error = ${PROJECT_HOLD}`));
      } else {
        const r = await this.stopMails(tx, sql`si.client_id = ${svc.id} and si.project_ref = ${project}`);
        out.mailsHeld = r.held;
        out.mailsDropped = r.dropped;
      }
      if (renamed || was !== b.state) await this.touch(sql`c.client_id = ${svc.id} and c.project_ref = ${project}`, tx);
      return { was, projectRef: project, state: b.state, version, applied: true, ...out };
    });
    if (answer.applied)
      await this.audit.record({
        actorId: svc.id,
        actorType: 'service',
        action: 'service.project_state',
        targetType: 'service_client',
        targetId: svc.id,
        metadata: { ...answer, from: was, name: b.name ?? null },
      });
    return answer;
  }

  /**
   * Keeps back (project on hold) or drops (closed) waiting survey mails. Also run before every send, for a mail that was
   * at the mail server when the project was stopped and came back to be tried again. `where` sees `si`.
   */
  async stopMails(db: Db | Tx = this.db, where: SQL = sql`true`): Promise<{ held: number; dropped: number }> {
    const mails = (state: ProjectState) => sql`
      select d.mail_id from survey_delivery d join survey_invitation si on si.id = d.invitation_id
      join survey_project_state st on st.client_id = si.client_id and st.project_ref = si.project_ref
      where st.state = ${state} and d.status = 'queued' and d.mail_id is not null and (${where})`;
    const held = await db.execute(sql`
      update mail_outbox set status = 'held', last_error = ${PROJECT_HOLD}
      where source = 'supply360' and status = 'queued' and id in (${mails('hold')})`);
    const dropped = await db.execute(sql`
      with gone as (update mail_outbox set status = 'cancelled', last_error = 'Dropped: Supply360 closed the project'
        where source = 'supply360' and status in ('queued', 'held') and id in (${mails('closed')}) returning id, event_id),
      line as (update communication_event set state = 'cancelled', reason = 'stopped' where id in (select event_id from gone))
      select id from gone`);
    return { held: held.rowCount ?? 0, dropped: dropped.rows.length };
  }

  // --- Supply360's decision on the points -------------------------------------------------------------------------

  /** Approves or rejects the points of members who finished. The panel adds them on the next run, once. */
  async rewards(svc: ServicePrincipal, body: RewardDecisions): Promise<RewardDecisionsAnswer> {
    const paid: string[] = [];
    const results = await this.db.transaction(async (tx) => {
      const tooMuch = await this.limits(tx);
      const rows = new Map(
        (
          await tx.execute<{ inv: string; event: string; panel: PanelCode; card: string; m: string; points: number; decision: string | null; state: string | null; reached: boolean; data_mode: string }>(sql`
            select ci.id as inv, ci.status as event, c.panel, c.id as card, c.panel_membership_id as m, ${POINTS} as points, c.decision,
              c.panel_state as state, coalesce(${REACHED}, false) as reached, c.data_mode
            from survey_card c join survey_invitation ci on ci.id = c.invitation_id
            left join survey_project sp on sp.client_id = c.client_id and sp.project_ref = c.project_ref
            where ci.client_id = ${svc.id} and ci.id = any(${arr(body.decisions.map((d) => d.invitationId))}::uuid[])
            order by c.id for update of c`)
        ).rows.map((r) => [r.inv, r]),
      );
      const known = new Set(
        (
          await tx.execute<{ id: string }>(sql`
            select id from survey_invitation where client_id = ${svc.id} and id = any(${arr(body.decisions.map((d) => d.invitationId))}::uuid[])`)
        ).rows.map((r) => r.id),
      );
      const out: RewardDecisionsAnswer['results'] = [];
      const set: { id: string; decision: string; points: number }[] = [];
      for (const d of body.decisions) {
        const say = (status: 'done' | 'waiting' | 'refused', points = 0, reason?: string) =>
          out.push({ invitationId: d.invitationId, status, points, ...(reason ? { reason } : {}) });
        const id = d.invitationId.toLowerCase();
        const r = rows.get(id);
        if (!known.has(id)) say('refused', 0, 'unknown_invitation');
        else if (!r?.reached) say('refused', 0, 'not_on_panel');
        else if (r.data_mode !== 'live') say('refused', 0, 'demo_member');
        else if (r.decision) {
          const same = r.decision === (d.decision === 'approve' ? 'approved' : 'rejected');
          say(same ? 'done' : 'refused', r.decision === 'approved' ? r.points : 0, same ? undefined : `already_${r.decision}`);
        } else if (r.event !== 'complete') say('waiting', 0, 'not_complete');
        else if (d.decision === 'approve' && tooMuch(r.panel, r.points)) say('refused', 0, 'points_over_limit');
        else {
          set.push({ id: r.card, decision: d.decision === 'approve' ? 'approved' : 'rejected', points: r.points });
          if (d.decision === 'approve') paid.push(r.m);
          say('done', d.decision === 'approve' ? r.points : 0);
        }
      }
      if (set.length) {
        await tx.execute(sql`
          update survey_card c set decision = x.decision, decided_by = null, decided_at = now(), decision_reason = 'Decided in Supply360', points = x.points
          from jsonb_to_recordset(${JSON.stringify(set)}::jsonb) as x(id uuid, decision text, points int) where c.id = x.id`);
        // A card without points is finished on the panel already; there is nothing to take back.
        await this.touch(sql`c.id = any(${arr(set.map((x) => x.id))}::uuid[]) and c.panel_state is distinct from 'complete'`, tx);
      }
      return out;
    });
    const n = (s: string) => results.filter((r) => r.status === s).length;
    await this.audit.record({
      actorId: svc.id,
      actorType: 'service',
      action: 'service.points_decided',
      targetType: 'service_client',
      targetId: svc.id,
      metadata: {
        asked: results.length,
        done: n('done'),
        waiting: n('waiting'),
        refused: n('refused'),
        newlyApproved: paid.length,
        memberships: paid.slice(0, 50),
      },
    });
    return { results };
  }

  // --- the console ----------------------------------------------------------------------------------------------

  /** Opens an old "only members I choose" project to everyone Supply360 sent it to, and lets its waiting mails go. */
  async release(b: Supply360Release, admin: Principal) {
    const mails = await this.db.transaction(async (tx) => {
      const { rows } = await tx.execute(sql`
        update survey_project set audience = 'all', updated_by = ${admin.id}, updated_at = now()
        where client_id = ${b.client} and project_ref = ${b.project} returning id`);
      if (!rows.length) throw new NotFoundException('No survey of this project is on the panels');
      const state = await this.stateOf(tx, b.client, b.project);
      if (state !== 'open') throw new ConflictException(`Supply360 has this project ${state === 'hold' ? 'on hold' : 'closed'}; change it there first`);
      const out = await this.releaseMails(tx, b.client, b.project, sql`mo.last_error is distinct from ${PROJECT_HOLD}`);
      await this.touch(sql`c.client_id = ${b.client} and c.project_ref = ${b.project}`, tx);
      return out;
    });
    await this.audit.record({
      actorId: admin.id,
      actorType: 'admin',
      action: 'supply360.mails_released',
      targetType: 'service_client',
      targetId: b.client,
      reason: b.reason,
      metadata: { projectRef: b.project, ...mails },
    });
    return mails;
  }

  async view(client: string, project: string): Promise<Supply360PanelView | null> {
    const [s] = (
      await this.db.execute<{
        name: string;
        minutes: number | null;
        points: number;
        live: boolean;
        held: string;
        on_panel: string;
        waiting: string;
        errors: string;
        panels: PanelCode[];
      }>(sql`
        select sp.name, sp.minutes, sp.points, sp.live,
          count(*) filter (where c.panel_state in ('open', 'started')) as on_panel,
          count(*) filter (where ${POINTS_WAITING}) as waiting, count(c.push_error) as errors,
          (select count(*) from survey_delivery d join mail_outbox mo on mo.id = d.mail_id join survey_invitation si on si.id = d.invitation_id
            where si.client_id = sp.client_id and si.project_ref = sp.project_ref and mo.status = 'held' and mo.last_error is distinct from ${PROJECT_HOLD}) as held,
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
      onPanel: Number(s.on_panel),
      pointsWaiting: Number(s.waiting),
      errors: Number(s.errors),
      heldMails: Number(s.held),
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
        ${POINTS} as card_points, coalesce(${POINTS_WAITING}, false) as points_waiting`,
      filter:
        only === 'points' ? POINTS_WAITING : only === 'errors' ? sql`c.push_error is not null` : sql`true`,
    };
  }

  /**
   * Lets held mails of a project go at each member's next allowed hour. `which` sees `mo` (mail_outbox). A mail whose
   * survey closes first, or whose member is no longer held for the project, is dropped.
   */
  private async releaseMails(tx: Tx, client: string, project: string, which: SQL): Promise<{ mailsReleased: number; mailsDropped: number }> {
    const { rows } = await tx.execute<{ mail: string; panel: PanelCode; timezone: string | null; closes_at: string | null; holding: boolean }>(sql`
      select mo.id as mail, mo.panel, id.timezone, c.closes_at, (ar.status = 'active' and ar.expires_at > ${this.mail.clock()}) as holding
      from survey_delivery d join mail_outbox mo on mo.id = d.mail_id
      join survey_invitation si on si.id = d.invitation_id join audience_reservation ar on ar.id = si.reservation_id
      join panel_membership pm on pm.id = si.panel_membership_id join source_identity id on id.id = pm.source_identity_id
      left join survey_card c on c.client_id = si.client_id and c.project_ref = si.project_ref and c.panel_membership_id = si.panel_membership_id
      where si.client_id = ${client} and si.project_ref = ${project} and mo.status = 'held' and (${which}) for update of mo`);
    const now = this.mail.clock();
    const policies = new Map<PanelCode, { quietStartHour: number; quietEndHour: number }>();
    const release: { id: string; at: string }[] = [];
    const late: string[] = [];
    const unheld: string[] = [];
    for (const r of rows) {
      if (!policies.has(r.panel)) policies.set(r.panel, await this.engagement.policy(r.panel));
      const policy = policies.get(r.panel)!;
      const at = nextSendTime(now, r.timezone, policy.quietStartHour, policy.quietEndHour);
      if (!r.holding) unheld.push(r.mail);
      else if (r.closes_at && at >= new Date(r.closes_at)) late.push(r.mail);
      else release.push({ id: r.mail, at: at.toISOString() });
    }
    if (late.length + unheld.length)
      await tx.execute(sql`
        with gone as (update mail_outbox set status = 'cancelled', last_error = case when id = any(${arr(unheld)}::uuid[]) then 'reservation_not_active' else 'survey_closed' end
          where id = any(${arr([...late, ...unheld])}::uuid[]) returning event_id)
        update communication_event set state = 'cancelled', reason = 'stopped' where id in (select event_id from gone)`);
    if (release.length) {
      const x = sql`jsonb_to_recordset(${JSON.stringify(release)}::jsonb) as x(id uuid, at timestamptz)`;
      await tx.execute(sql`update mail_outbox mo set status = 'queued', last_error = null, not_before = x.at from ${x} where mo.id = x.id`);
      await tx.execute(sql`update survey_delivery d set not_before = x.at from ${x} where d.mail_id = x.id`);
    }
    return { mailsReleased: release.length, mailsDropped: late.length + unheld.length };
  }

  /** Whether the panel can show a survey to a teen. */
  takesTeens(panel: PanelCode): boolean {
    return this.panel.offers(panel, CAPABILITY) && this.panel.offers(panel, TEEN_CAPABILITY);
  }

  // --- to the panels ----------------------------------------------------------------------------------------------

  /** Sends every changed card to its panel. DEMO members never reach a panel. */
  async push(): Promise<{ sent: number; failed: number }> {
    const now = this.mail.clock();
    const { rows } = await this.db.execute<PushRow>(sql`
      select c.id, c.rev, c.attempts, c.project_ref, c.panel, id.source_member_id as member, c.link_enc, c.loi_minutes, c.closes_at,
        c.chosen_at is not null as chosen, c.offered_points, c.points, c.decision, c.panel_state, c.pushed_hash, sp.name, sp.minutes, sp.points as project_points,
        sp.live, sp.audience,
        (coalesce(st.state, 'open') <> 'open' or (ar.audience = 'teens' and (
          not exists (select 1 from teen_survey_review t where t.client_id = c.client_id and t.project_ref = c.project_ref and t.status = 'approved')
          or not exists (select 1 from guardian_teen gt where gt.teen_membership_id = c.panel_membership_id and gt.active)))) as stopped, ci.status as event, ar.status = 'active' as holding, ar.expires_at as hold_ends, ar.audience = 'teens' as teen
      from survey_card c
      join survey_project sp on sp.client_id = c.client_id and sp.project_ref = c.project_ref
      left join survey_project_state st on st.client_id = c.client_id and st.project_ref = c.project_ref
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
          points: row.points ?? row.offered_points ?? row.project_points,
          decision: row.decision,
          panelState: row.panel_state,
          hasLink: row.link_enc !== null,
          stopped: row.stopped,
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
      const offer = row.offered_points ?? row.project_points;
      const points = going ? offer : (row.points ?? offer);
      const link = going ? this.crypto.decrypt(row.link_enc)! : '';
      const item = {
        memberId: row.member,
        name: row.name,
        link,
        minutes: row.minutes ?? row.loi_minutes ?? 0,
        points,
        closesAt: until?.toISOString() ?? null,
        status,
        // The panel gives a teen a card only when MADP says it is meant for one.
        ...(row.teen ? { teen: true } : {}),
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
        else if (part.some((p) => p.row.teen) && !this.takesTeens(panel)) failure = `${panel.toUpperCase()} needs its new version first for teens, then Check contract on Panel connections`;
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
      update survey_card c set panel_state = coalesce(x.state, c.panel_state),
        reached_at = case when x.state is not null and c.panel_state is null then ${this.mail.clock()} else c.reached_at end,
        pushed_hash = coalesce(x.hash, c.pushed_hash),
        points = case when c.decision is null then coalesce(x.points, c.points) else c.points end, push_error = x.error,
        attempts = case when c.rev = x.rev then x.attempts else c.attempts end,
        next_push_at = case when c.rev = x.rev then x.next else c.next_push_at end
      from jsonb_to_recordset(${JSON.stringify(done)}::jsonb) as x(id uuid, rev int, state text, hash text, points int, error text, attempts int, next timestamptz)
      where c.id = x.id`);
  }
}
