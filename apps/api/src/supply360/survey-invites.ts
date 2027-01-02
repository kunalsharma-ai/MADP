import { randomBytes, randomUUID } from 'node:crypto';
import { BadRequestException, ForbiddenException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { and, eq, isNotNull, sql, type SQL } from 'drizzle-orm';
import type { ApiEnv } from '@madp/config';
import {
  SURVEY_MEMBER_STATUSES,
  type InvitationSend,
  type InvitationSendAnswer,
  type PanelCode,
  type ProjectState,
  type Supply360Member,
  type Supply360MembersPage,
  type Supply360MembersQuery,
  type Supply360Project,
  isAdultAudience,
  SURVEY_AUDIENCES,
  type SurveyAudience,
  type SurveyDeliveryKind,
  type TeenSurveyStatus,
  type SurveyMemberStatus,
} from '@madp/contracts';
import { API_ENV } from '../common/tokens.js';
import { Database } from '../db/database.js';
import { communicationEvents, mailOutbox, serviceClients, surveyDeliveries } from '../db/schema.js';
import { FieldCrypto, maskEmail } from '../crypto/field-crypto.js';
import { AuditService } from '../audit/audit.service.js';
import { EngagementService } from '../engagement/engagement.service.js';
import { ageFrom, contactColumns, parentOf, surveyConsent, surveyGate, type GateRow } from '../engagement/gate.js';
import { familyUrl } from '../family/family-link.js';
import { isMember, signUpUrl } from '../family/parent-join.js';
import { PanelDirectory } from '../panels/panel-directory.js';
import { MailSender } from '../engagement/mail-sender.js';
import { safeMailError } from '../engagement/mail-reasons.js';
import { nextSendTime } from '../engagement/schedule.js';
import { SupportMailer } from '../support/support-mailer.js';
import { signServiceRequest } from './signature.js';
import type { ServicePrincipal } from './service-auth.guard.js';
import { memberCode, memberSearchSql } from './member-code.js';
import { cardView, SurveyCards, type CardColumns, type SentLink } from './survey-cards.js';
import { renderSurveyMail } from './survey-mail.js';

const HOUR = 3_600_000;
/** A reminder or reinvite needs about a day since the last mail; an hour of slack covers the queue's own delay. */
const MIN_GAP_MS = 23 * HOUR;
const LIMIT: Record<SurveyDeliveryKind, number> = { invitation: 1, reminder: 5, reinvite: 3 };
/** Outcomes after which a member hears nothing more about this survey. */
const FINAL = ['complete', 'terminate', 'quota_full', 'quality_fail', 'duplicate', 'security_reject'];
const REPORT_BATCH = 500;
const REPORT_TIMEOUT_MS = 10_000;
/** Gaps between tries while Supply360 can't be reached; the last one repeats. Reports older than a week are given up. */
const REPORT_RETRY_MINUTES = [1, 5, 15, 60, 360];
const arr = (xs: readonly string[]) => `{${xs.map((x) => `"${x.replace(/["\\]/g, '')}"`).join(',')}}`;

/** Whether the mail server's answer means the member's own mailbox does not take mail. */
export const isBounce = (error: string | null) =>
  /\b5\.1\.\d+\b|\b5\.2\.1\b|user unknown|unknown user|no such (user|mailbox)|mailbox (unavailable|not found)|does not exist|recipient (address )?rejected/i.test(
    error ?? '',
  );

/** Only Supply360's own participation links go into a mail: same origin as its delivery reports address. */
export function linkAllowed(link: string, callbackUrl: string, production: boolean): boolean {
  try {
    const u = new URL(link);
    if (u.username || u.password || (production ? u.protocol !== 'https:' : !/^https?:$/.test(u.protocol))) return false;
    return u.origin === new URL(callbackUrl).origin;
  } catch {
    return false;
  }
}

type InvitationRow = {
  id: string;
  status: string;
  clicked: boolean;
  project_ref: string;
  m: string;
  holding: boolean;
  audience: SurveyAudience;
};
type PersonRow = GateRow & Record<string, unknown> & {
  m: string;
  person: string;
  panel: PanelCode;
  data_mode: string;
  email_enc: string | null;
  first_name_enc: string | null;
  timezone: string | null;
  teen_first_enc: string | null;
  /** A parent without an account on this panel. */
  may_join: boolean;
  listed?: boolean;
  dob_enc?: string | null;
};
type MemberRow = {
  client_id: string;
  client_name: string;
  project_ref: string;
  data_mode: 'demo' | 'live';
  m: string;
  family: SurveyAudience;
  panel: PanelCode;
  person: string;
  status: SurveyMemberStatus;
  reason: string | null;
  sent_at: string | null;
  clicked_at: string | null;
  reminders: string;
  updated_at: string;
};

/**
 * Survey invitations Supply360 hands over (24 Dec 2026): MADP checks each member again, writes the mail in their
 * panel's look, queues it in Sending control, reports what became of it to Supply360, and shows admins who got it.
 * Nothing is taken while the master switch, the brand's switch or the Supply360 switch is off, and never for a DEMO
 * member. Parents need their own yes. A teen's survey needs an admin's approval first, shows only on the teen's own
 * Surveys page, and its mail goes to the parent (2 Jan 2027). The mail promises no reward; points are SurveyCards' part.
 */
@Injectable()
export class SurveyInvites {
  private readonly logger = new Logger('SurveyInvites');
  /** Tests put a fake Supply360 here. */
  fetchImpl: typeof fetch = (...a) => fetch(...a);

  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly database: Database,
    private readonly crypto: FieldCrypto,
    private readonly audit: AuditService,
    private readonly engagement: EngagementService,
    private readonly mail: MailSender,
    private readonly mailer: SupportMailer,
    private readonly cards: SurveyCards,
    private readonly names: PanelDirectory,
  ) {}

  private get db() {
    return this.database.db;
  }

  // --- sending --------------------------------------------------------------------------------------------------

  async send(svc: ServicePrincipal, body: InvitationSend): Promise<InvitationSendAnswer> {
    const client = await this.db.query.serviceClients.findFirst({ where: eq(serviceClients.id, svc.id) });
    if (!client?.callbackUrl)
      throw new ForbiddenException('Save the Delivery reports URL for this client in the MADP Supply360 console first');
    const callbackUrl = client.callbackUrl;
    const now = this.mail.clock();
    if (svc.dataMode === 'live') {
      const ctl = await this.mail.control();
      if (!ctl.global.live || !ctl.supply360.live) return { paused: true, results: [] };
    }

    // What each brand can take now; a brand that is off or full makes Supply360 wait and ask again.
    const brands = new Map(await Promise.all(svc.panels.map(async (p) => [p, await this.brandState(p)] as const)));

    const results = await this.db.transaction(async (tx) => {
      // On hold or closed by Supply360's own word: it asks again once it has told MADP that the project is open.
      if ((await this.cards.stateOf(tx, svc.id, body.projectRef)) !== 'open') return null;
      // Supply360 decides who gets the survey, its name and its points.
      const tooMuch = await this.cards.limits(tx);
      await this.cards.fromSupply360(tx, svc, body, tooMuch);
      // Only for a Supply360 that sends no points yet: a project once limited to chosen members keeps those mails waiting.
      const onHold = await this.cards.notChosen(tx, svc.id, body.projectRef);
      const links: SentLink[] = [];
      const ids = body.deliveries.map((d) => d.invitationId);
      // The lock makes a repeated or parallel call see what the first one queued.
      const invitations = new Map(
        (
          await tx.execute<InvitationRow>(sql`
            select si.id, si.status, si.clicked_at is not null as clicked, si.project_ref, si.panel_membership_id as m,
              (ar.status = 'active' and ar.expires_at > ${now}) as holding, ar.audience
            from survey_invitation si join audience_reservation ar on ar.id = si.reservation_id
            where si.client_id = ${svc.id} and si.id = any(${arr(ids)}::uuid[]) order by si.id for update of si`)
        ).rows.map((r) => [r.id, r]),
      );
      const known = [...invitations.keys()];
      const prior = known.length
        ? (
            await tx.execute<{ id: string; invitation_id: string; kind: string; status: string; reason: string | null; at: string; held: boolean }>(sql`
              select d.id, d.invitation_id, d.kind, d.status, d.reason, coalesce(d.not_before, d.created_at) as at,
                coalesce(mo.status = 'held', false) as held
              from survey_delivery d left join mail_outbox mo on mo.id = d.mail_id
              where d.invitation_id = any(${arr(known)}::uuid[]) order by d.created_at`)
          ).rows
        : [];
      const people = new Map<string, PersonRow>();
      for (const audience of SURVEY_AUDIENCES) {
        const of = [...invitations.values()].filter((i) => i.audience === audience).map((i) => i.m);
        if (!of.length) continue;
        const teens = audience === 'teens';
        // For a teen the address, greeting and quiet hours are the parent's.
        const { rows } = await tx.execute<PersonRow>(sql`
          select pm.id as m, pm.master_person_id as person, pm.panel, pm.data_mode,
            ${teens ? parentOf('email_enc') : sql`si.email_enc`} as email_enc,
            ${teens ? parentOf('first_name_enc') : sql`si.first_name_enc`} as first_name_enc,
            ${teens ? sql`coalesce(${parentOf('timezone')}, si.timezone)` : sql`si.timezone`} as timezone,
            ${teens ? sql`si.first_name_enc` : sql`null::text`} as teen_first_enc,
            ${audience === 'parents' ? sql`coalesce((select not ${isMember} from guardian g where g.panel_membership_id = pm.id and g.active limit 1), false)` : sql`false`} as may_join,
            ${contactColumns(surveyConsent(audience), now, audience)}
          from panel_membership pm join source_identity si on si.id = pm.source_identity_id
          where pm.id = any(${arr(of)}::uuid[])`);
        for (const x of rows) people.set(`${audience}|${x.m}`, x);
      }
      const hasTeens = [...invitations.values()].some((i) => i.audience === 'teens');
      const review = hasTeens ? await this.teenReview(tx, svc, body) : null;

      const out: InvitationSendAnswer['results'] = [];
      const rows: (typeof surveyDeliveries.$inferInsert)[] = [];
      const mails: (typeof mailOutbox.$inferInsert)[] = [];
      const events: (typeof communicationEvents.$inferInsert)[] = [];
      for (const d of body.deliveries) {
        const answer = (status: 'queued' | 'refused', x: { messageId?: string; notBefore?: Date; reason?: string } = {}) =>
          out.push({
            invitationId: d.invitationId,
            status,
            messageId: x.messageId ?? null,
            notBefore: x.notBefore?.toISOString() ?? null,
            ...(x.reason ? { reason: x.reason } : {}),
          });
        const inv = invitations.get(d.invitationId.toLowerCase());
        const person = inv ? people.get(`${inv.audience}|${inv.m}`) : undefined;
        if (!inv || !person || inv.project_ref !== body.projectRef) {
          answer('refused', { reason: 'unknown_invitation' });
          continue;
        }
        const mine = prior.filter((p) => p.invitation_id === inv.id);
        const refuse = (reason: string) => {
          answer('refused', { reason });
          const last = mine.at(-1);
          // A repeated refusal is one line in the member list, not many.
          if (last?.status === 'refused' && last.kind === d.kind && last.reason === reason) return;
          rows.push({ dataMode: svc.dataMode, clientId: svc.id, invitationId: inv.id, kind: d.kind, channel: d.channel, status: 'refused', reason, statusAt: now });
        };
        const went = mine.filter((p) => !['refused', 'failed', 'dropped'].includes(p.status));
        const first = went.find((p) => p.kind === 'invitation');
        if (d.kind === 'invitation' && first) {
          answer('refused', { reason: 'already_sent', messageId: first.id });
          continue;
        }
        if (svc.dataMode !== 'live' || person.data_mode !== 'live') {
          refuse('demo_member');
          continue;
        }
        const stop = this.rule(d, inv, went.filter((p) => !p.held), now) ?? (linkAllowed(d.link, callbackUrl, this.env.NODE_ENV === 'production') ? null : 'bad_link');
        if (stop) {
          refuse(stop);
          continue;
        }
        const brand = brands.get(person.panel);
        if (!brand) {
          refuse('unknown_invitation');
          continue;
        }
        const teen = inv.audience === 'teens';
        if (teen && review === 'rejected') {
          refuse('teen_survey_rejected');
          continue;
        }
        const no = surveyGate(person, inv.audience, brand.policy, (dob) => ageFrom(this.crypto.decrypt(dob), now));
        const to = this.crypto.decrypt(person.email_enc);
        if (no || !to) {
          refuse(no ?? 'no_email');
          continue;
        }
        const notBefore = nextSendTime(now, person.timezone, brand.policy.quietStartHour, brand.policy.quietEndHour);
        if (body.survey.closesAt && notBefore >= new Date(body.survey.closesAt)) {
          refuse('survey_closed');
          continue;
        }
        if (d.points !== undefined && tooMuch(person.panel, d.points)) {
          refuse('points_over_limit');
          continue;
        }
        // A teen sees the survey only on their own Surveys page, and a card needs points.
        if (teen && !d.points) {
          refuse('points_needed');
          continue;
        }
        // Not kept as a refusal: Supply360 asks again with its next follow-up.
        if (teen && review !== 'approved') {
          answer('refused', { reason: 'teen_survey_waiting' });
          continue;
        }
        if (teen && !this.cards.takesTeens(person.panel)) {
          answer('refused', { reason: 'panel_update_needed' });
          continue;
        }
        const held = d.points === undefined && onHold(inv.m);
        if (!brand.open || (!held && brand.room <= 0)) {
          answer('refused', { reason: 'sending_off' });
          continue;
        }
        if (!held) brand.room--;
        // A parent's or teen's mails have their own stop link; it leaves the member account's other mails alone.
        const unsubscribeUrl =
          isAdultAudience(inv.audience) ? this.mail.unsubscribeUrl(person.m) : familyUrl(this.mail.origin(), this.env.PII_HASH_KEY, teen ? 'teen' : 'parent', person.m);
        const mail = renderSurveyMail(brand.look, {
          kind: d.kind,
          audience: inv.audience,
          firstName: this.crypto.decrypt(person.first_name_enc),
          teenName: this.crypto.decrypt(person.teen_first_enc),
          link: teen ? (brand.look.siteUrl ?? this.mail.origin()) : d.link,
          minutes: body.survey.loiMinutes ?? null,
          closesAt: body.survey.closesAt ? new Date(body.survey.closesAt) : null,
          unsubscribeUrl,
          signUpUrl: person.may_join ? signUpUrl(person.panel, this.names.get(person.panel)?.siteUrl) : null,
        });
        const [id, mailId, eventId] = [randomUUID(), randomUUID(), randomUUID()];
        events.push({ id: eventId, dataMode: 'live', masterPersonId: person.person, panel: person.panel, channel: 'email', state: 'queued', dryRun: false, plannedFor: notBefore, occurredAt: now });
        mails.push({
          id: mailId,
          dataMode: 'live',
          panel: person.panel,
          source: 'supply360',
          status: held ? 'held' : 'queued',
          masterPersonId: person.person,
          eventId,
          toEnc: this.crypto.encrypt(to)!,
          toMasked: maskEmail(to),
          subject: mail.subject,
          bodyHtml: mail.html,
          bodyText: mail.text,
          unsubscribeUrl,
          notBefore,
          reason: `Supply360 survey ${d.kind}`,
        });
        rows.push({ id, dataMode: 'live', clientId: svc.id, invitationId: inv.id, kind: d.kind, channel: d.channel, status: 'queued', mailId, eventId, notBefore, statusAt: now });
        answer('queued', { messageId: id, notBefore });
        // A parent without an account has no Surveys page; the mail is their only way in.
        if (person.status !== 'guardian') links.push({ membership: inv.m, panel: person.panel, invitationId: inv.id, link: d.link, points: d.points });
      }
      for (let i = 0; i < mails.length; i += 100) {
        await tx.insert(communicationEvents).values(events.slice(i, i + 100));
        await tx.insert(mailOutbox).values(mails.slice(i, i + 100));
      }
      if (rows.length) await tx.insert(surveyDeliveries).values(rows);
      await this.cards.keepLinks(tx, svc, body, links);
      return out;
    });

    if (!results) return { paused: true, results: [] };

    const reasons: Record<string, number> = {};
    for (const r of results) if (r.reason) reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
    await this.audit.record({
      actorId: svc.id,
      actorType: 'service',
      action: 'service.invitations_sent',
      targetType: 'service_client',
      targetId: svc.id,
      metadata: { projectRef: body.projectRef, asked: results.length, queued: results.filter((r) => r.status === 'queued').length, reasons },
    });
    return { paused: false, results };
  }

  /** The admin's answer on this project for teens. Keeps the name and length Supply360 sends, for the approval screen. */
  private async teenReview(tx: Parameters<Parameters<Database['db']['transaction']>[0]>[0], svc: ServicePrincipal, body: InvitationSend) {
    const minutes = body.survey.loiMinutes ? Math.ceil(body.survey.loiMinutes) : null;
    const [r] = (
      await tx.execute<{ status: TeenSurveyStatus }>(sql`
        insert into teen_survey_review (data_mode, client_id, project_ref, name, minutes)
        values (${svc.dataMode}, ${svc.id}, ${body.projectRef}, ${body.survey.name ?? null}, ${minutes})
        on conflict (client_id, project_ref) do update set name = coalesce(excluded.name, teen_survey_review.name),
          minutes = coalesce(excluded.minutes, teen_survey_review.minutes), updated_at = now()
        returning status`)
    ).rows;
    return r!.status;
  }

  private async brandState(panel: PanelCode) {
    const [{ open, room }, policy, look] = await Promise.all([
      this.mail.brandRoom(panel),
      this.engagement.policy(panel),
      this.mailer.brand(panel),
    ]);
    return { open, room, policy, look };
  }

  /** The survey's own rules, before the member's contact rules. */
  private rule(
    d: InvitationSend['deliveries'][number],
    inv: InvitationRow,
    went: { kind: string; at: string }[],
    now: Date,
  ): string | null {
    if (d.channel !== 'email') return 'channel_not_supported';
    if (!inv.holding) return 'reservation_not_active';
    if (FINAL.includes(inv.status)) return 'final_outcome';
    if (d.kind === 'invitation') return null;
    if (!went.length) return 'not_invited_yet';
    if (d.kind === 'reminder' && inv.clicked) return 'already_opened';
    if (went.filter((p) => p.kind === d.kind).length >= LIMIT[d.kind]) return 'reminder_limit';
    if (went.some((p) => now.getTime() - new Date(p.at).getTime() < MIN_GAP_MS)) return 'too_soon';
    return null;
  }

  /** Cancels mails still waiting. `where` sees `d` (survey_delivery) and `si` (survey_invitation). */
  async cancelWaiting(where: SQL, why: string): Promise<number> {
    return this.mail.cancelWhere(
      sql`id in (select d.mail_id from survey_delivery d join survey_invitation si on si.id = d.invitation_id
        where d.status = 'queued' and d.mail_id is not null and (${where}))`,
      why,
    );
  }

  /** A member who opened the survey gets no waiting reminder; one with a final outcome gets nothing more. */
  async stopAfterEvents(invitationIds: string[]) {
    if (!invitationIds.length) return;
    await this.cancelWaiting(
      sql`d.invitation_id = any(${arr(invitationIds)}::uuid[]) and ((d.kind <> 'reinvite' and si.clicked_at is not null)
        or si.status = any(${arr(FINAL)}::text[]))`,
      'Dropped: the member already opened the survey',
    );
  }

  // --- delivery status and reports --------------------------------------------------------------------------------

  /** Copies what became of each mail to its hand-off: sent, bounced, failed or dropped. */
  async syncStatuses(): Promise<number> {
    let total = 0;
    for (;;) {
      const { rows } = await this.db.execute<{ id: string; mail: string; error: string | null; state: string | null }>(sql`
        select d.id, mo.status as mail, mo.last_error as error, ce.state
        from survey_delivery d join mail_outbox mo on mo.id = d.mail_id
        left join communication_event ce on ce.id = d.event_id
        where (d.status = 'queued' and mo.status not in ('queued', 'held', 'sending'))
          or (d.status in ('sent', 'delivered', 'opened') and ce.state in ('delivered', 'opened', 'bounced', 'complained') and ce.state <> d.status)
        limit 1000`);
      if (!rows.length) return total;
      const next = rows.map((r) => {
        if (['delivered', 'opened', 'bounced', 'complained'].includes(r.state ?? '')) return { id: r.id, status: r.state!, reason: null };
        if (r.mail === 'sent') return { id: r.id, status: 'sent', reason: null };
        const reason = safeMailError(r.error);
        if (r.mail === 'failed') return { id: r.id, status: isBounce(r.error) ? 'bounced' : 'failed', reason };
        return { id: r.id, status: 'dropped', reason };
      });
      await this.db.execute(sql`
        update survey_delivery d set status = x.status, reason = x.reason, status_at = ${this.mail.clock()},
          report_attempts = 0, next_report_at = ${this.mail.clock()}
        from jsonb_to_recordset(${JSON.stringify(next)}::jsonb) as x(id uuid, status text, reason text) where d.id = x.id`);
      total += rows.length;
      if (rows.length < 1000) return total;
    }
  }

  /** Posts new statuses to each client's delivery reports address, signed like the client's own requests. */
  async report(): Promise<{ reported: number; failed: number }> {
    const out = { reported: 0, failed: 0 };
    const clients = await this.db
      .select()
      .from(serviceClients)
      .where(and(eq(serviceClients.status, 'active'), isNotNull(serviceClients.callbackUrl)));
    for (const c of clients) {
      for (let round = 0; round < 10; round++) {
        const now = this.mail.clock();
        const { rows } = await this.db.execute<{ id: string; invitation_id: string; kind: string; channel: string; status: string; status_at: string; report_attempts: number }>(sql`
          select id, invitation_id, kind, channel, status, status_at, report_attempts from survey_delivery
          where client_id = ${c.id} and status not in ('queued', 'refused') and status is distinct from reported_status
            and next_report_at <= ${now} and status_at > ${new Date(now.getTime() - 7 * 24 * HOUR)}
          order by status_at limit ${REPORT_BATCH}`);
        if (!rows.length) break;
        const error = await this.post(c, {
          events: rows.map((r) => ({
            eventId: `madp-${r.id}-${r.status}`,
            invitationId: r.invitation_id,
            messageId: r.id,
            kind: r.kind,
            channel: r.channel,
            status: r.status,
            occurredAt: new Date(r.status_at).toISOString(),
          })),
        });
        const ids = arr(rows.map((r) => r.id));
        if (error) {
          this.logger.warn(`Delivery reports for ${c.name} wait: ${error}`);
          const tries = Math.max(...rows.map((r) => r.report_attempts));
          const wait = REPORT_RETRY_MINUTES[Math.min(tries, REPORT_RETRY_MINUTES.length - 1)]!;
          await this.db.execute(sql`
            update survey_delivery set report_attempts = report_attempts + 1, report_error = ${error},
              next_report_at = ${new Date(now.getTime() + wait * 60_000)} where id = any(${ids}::uuid[])`);
          out.failed += rows.length;
          break;
        }
        // Only the status that was reported counts as acknowledged, in case it changed meanwhile.
        await this.db.execute(sql`
          update survey_delivery d set reported_status = x.status, report_error = null
          from jsonb_to_recordset(${JSON.stringify(rows.map((r) => ({ id: r.id, status: r.status })))}::jsonb) as x(id uuid, status text)
          where d.id = x.id`);
        out.reported += rows.length;
        if (rows.length < REPORT_BATCH) break;
      }
    }
    return out;
  }

  /** Null when Supply360 took the report, else why not. */
  async post(c: typeof serviceClients.$inferSelect, payload: unknown): Promise<string | null> {
    const url = new URL(c.callbackUrl!);
    const raw = JSON.stringify(payload);
    const ts = String(Math.floor(Date.now() / 1000));
    const nonce = randomBytes(18).toString('base64url');
    try {
      const res = await this.fetchImpl(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-madp-client': c.clientId,
          'x-madp-timestamp': ts,
          'x-madp-nonce': nonce,
          'x-madp-signature': signServiceRequest(this.crypto.decrypt(c.secretEnc)!, ts, nonce, 'POST', url.pathname, raw),
        },
        body: raw,
        redirect: 'manual',
        signal: AbortSignal.timeout(REPORT_TIMEOUT_MS),
      });
      await res.body?.cancel();
      return res.ok ? null : `Supply360 answered HTTP ${res.status}`;
    } catch (e) {
      return `Supply360 could not be reached (${(e as Error).name})`;
    }
  }

  // --- the console ----------------------------------------------------------------------------------------------

  /**
   * One row per member and project, with where they stand. A member held twice for a project counts once. Status is null
   * for members Supply360 only picked: no mail was asked for, so the console leaves them out.
   */
  private memberRows(where: SQL) {
    return sql`
      select b.client_id, sc.name as client_name, b.project_ref, b.data_mode, b.m, b.family, pm.panel, pm.master_person_id as person,
        b.clicked_at, s.sent_at, s.reminders,
        greatest(b.held_at, b.inv_at, b.refused_at, b.clicked_at, d.status_at) as updated_at,
        case
          when b.inv_status = 'complete' then 'completed'
          when b.inv_status = any(${arr(FINAL)}::text[]) then 'ended'
          when b.inv_status in ('start', 'partial') then 'started'
          when b.clicked_at is not null then 'opened'
          when d.status in ('bounced', 'complained') then 'bounced'
          when d.status in ('sent', 'delivered', 'opened') then 'invited'
          when d.status = 'queued' then 'waiting'
          when d.status is not null or b.refused_reason is not null then 'not_sent'
          end as status,
        case
          when b.inv_status <> 'complete' and b.inv_status = any(${arr(FINAL)}::text[]) then b.inv_status
          when b.clicked_at is not null or b.inv_status in ('complete', 'start', 'partial') then null
          when d.status in ('bounced', 'complained') then coalesce(d.reason, d.status)
          when d.status in ('failed', 'dropped', 'refused') then coalesce(d.reason, d.status)
          when d.status is null then b.refused_reason end as reason
      from (
        select distinct on (ar.client_id, ar.project_ref, rm.panel_membership_id)
          ar.client_id, ar.project_ref, ar.data_mode, ar.audience as family, rm.panel_membership_id as m, ar.created_at as held_at,
          rm.refused_reason, rm.refused_at,
          si.id as inv, si.status as inv_status, si.clicked_at, si.updated_at as inv_at
        from reservation_member rm
        join audience_reservation ar on ar.id = rm.reservation_id
        left join survey_invitation si on si.reservation_id = ar.id and si.panel_membership_id = rm.panel_membership_id
        where ${where}
        order by ar.client_id, ar.project_ref, rm.panel_membership_id,
          coalesce(si.status <> 'authorized', false) desc,
          exists (select 1 from survey_delivery x where x.invitation_id = si.id and x.status <> 'refused') desc,
          ar.created_at desc
      ) b
      join service_client sc on sc.id = b.client_id
      join panel_membership pm on pm.id = b.m
      left join lateral (
        select x.status, x.reason, x.status_at from survey_delivery x where x.invitation_id = b.inv
        order by case when x.status in ('bounced', 'complained') then 1 when x.status in ('sent', 'delivered', 'opened') then 2
          when x.status = 'queued' then 3 when x.status = 'refused' then 5 else 4 end, x.created_at desc limit 1
      ) d on true
      left join lateral (
        select min(mo.sent_at) as sent_at, count(*) filter (where x.kind <> 'invitation' and mo.status = 'sent') as reminders
        from survey_delivery x join mail_outbox mo on mo.id = x.mail_id where x.invitation_id = b.inv
      ) s on true`;
  }

  async projects(only?: { client: string; project: string }, panel?: string): Promise<Supply360Project[]> {
    const where = only ? sql`ar.client_id = ${only.client} and ar.project_ref = ${only.project}` : sql`true`;
    const { rows } = await this.db.execute<{
      client_id: string;
      client_name: string;
      project_ref: string;
      data_mode: 'demo' | 'live';
      panels: string[];
      counts: Record<string, number>;
      members: string;
      last: string;
      name: string | null;
      state: ProjectState;
      audiences: SurveyAudience[];
      teen_approval: TeenSurveyStatus | null;
    }>(sql`
      with g as (
        select client_id, client_name, project_ref, data_mode, panel, status, family, count(*) as n, max(updated_at) as last
        from (${this.memberRows(where)}) r where r.status is not null and ${panel ? sql`r.panel = ${panel}` : sql`true`} group by 1, 2, 3, 4, 5, 6, 7),
      st as (select client_id, project_ref, status, sum(n) as n from g group by 1, 2, 3)
      select g.client_id, g.client_name, g.project_ref, g.data_mode, array_agg(distinct g.panel) as panels, array_agg(distinct g.family) as audiences,
        sum(g.n) as members, max(g.last) as last,
        (select jsonb_object_agg(st.status, st.n) from st where st.client_id = g.client_id and st.project_ref = g.project_ref) as counts,
        (select sp.name from survey_project sp where sp.client_id = g.client_id and sp.project_ref = g.project_ref) as name,
        coalesce((select t.state from survey_project_state t where t.client_id = g.client_id and t.project_ref = g.project_ref), 'open') as state,
        (select t.status from teen_survey_review t where t.client_id = g.client_id and t.project_ref = g.project_ref) as teen_approval
      from g group by 1, 2, 3, 4 order by max(g.last) desc limit 500`);
    return rows.map((r) => ({
      clientId: r.client_id,
      clientName: r.client_name,
      projectRef: r.project_ref,
      name: r.name,
      state: r.state,
      dataMode: r.data_mode,
      panels: r.panels,
      audiences: SURVEY_AUDIENCES.filter((a) => r.audiences.includes(a)),
      teenApproval: r.teen_approval,
      members: Number(r.members),
      counts: Object.fromEntries(SURVEY_MEMBER_STATUSES.map((s) => [s, Number(r.counts[s] ?? 0)])) as Supply360Project['counts'],
      lastActivityAt: new Date(r.last).toISOString(),
    }));
  }

  async members(q: Supply360MembersQuery, admin: { id: string; pii: boolean }): Promise<Supply360MembersPage> {
    const [project] = await this.projects(q);
    if (!project) throw new NotFoundException('No survey mail was asked for in this project');
    const rows = this.memberRows(sql`ar.client_id = ${q.client} and ar.project_ref = ${q.project}`);
    const found = q.q ? memberSearchSql(sql`sr.ref`, sql`r.panel`, q.q) : sql`true`;
    if (!found) throw new BadRequestException('Type a member code such as T2O-3FA9-C21B, or a reference');
    const filter = sql`r.status is not null and ${q.status ? sql`r.status = ${q.status}` : sql`true`} and ${q.panel ? sql`r.panel = ${q.panel}` : sql`true`} and ${found}`;
    const cards = this.cards.joinTo(q.card);
    const refs = sql`left join service_reference sr on sr.client_id = r.client_id and sr.panel_membership_id = r.m`;
    const [{ n } = { n: '0' }] = (
      await this.db.execute<{ n: string }>(sql`select count(*) as n from (${rows}) r ${refs} ${cards.join} where ${filter} and ${cards.filter}`)
    ).rows;
    const total = Number(n);
    const page = Math.min(q.page, Math.max(1, Math.ceil(total / q.limit)));
    const list = (
      await this.db.execute<
        MemberRow & CardColumns & { first_name_enc: string | null; last_name_enc: string | null; email_masked: string | null; ref: string | null }
      >(sql`
        select r.*, sr.ref, si.first_name_enc, si.last_name_enc, si.email_masked, ${cards.columns} from (${rows}) r ${refs} ${cards.join}
        join panel_membership pm on pm.id = r.m join source_identity si on si.id = pm.source_identity_id
        where ${filter} and ${cards.filter} order by r.updated_at desc, r.m limit ${q.limit} offset ${(page - 1) * q.limit}`)
    ).rows;
    await this.audit.record({
      actorId: admin.id,
      actorType: 'admin',
      action: 'supply360.members_viewed',
      targetType: 'service_client',
      targetId: q.client,
      metadata: { projectRef: q.project, pii: admin.pii, rows: list.length, status: q.status ?? null, panel: q.panel ?? null, search: q.q ?? null },
    });
    const iso = (d: string | null) => (d ? new Date(d).toISOString() : null);
    const items: Supply360Member[] = list.map((r) => ({
      memberId: r.m,
      personId: r.person,
      panel: r.panel,
      audience: r.family,
      code: r.ref ? memberCode(r.panel, r.ref) : null,
      name: admin.pii
        ? [this.crypto.decrypt(r.first_name_enc), this.crypto.decrypt(r.last_name_enc)].filter(Boolean).join(' ') || null
        : null,
      email: r.email_masked,
      status: r.status,
      reason: r.reason ?? (r.status === 'waiting' && r.audience === 'chosen' && !r.chosen ? 'not_chosen' : null),
      sentAt: iso(r.sent_at),
      clickedAt: iso(r.clicked_at),
      reminders: Number(r.reminders),
      updatedAt: iso(r.updated_at)!,
      card: cardView(r),
    }));
    return { project, onPanel: await this.cards.view(q.client, q.project), items, total, page, size: q.limit, namesShown: admin.pii };
  }
}
