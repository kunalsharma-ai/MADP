import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { sql, type SQL } from 'drizzle-orm';
import type { ApiEnv } from '@madp/config';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import {
  PARENT_ANSWERS,
  PARENT_ASK_GAP_DAYS,
  PARENT_MAX_ASKS,
  type DataMode,
  type FamilyPanelState,
  type PanelCode,
  type ParentAnswer,
  type ParentAsk,
  type ParentAskResult,
  type ParentAskSkip,
  type ParentAutoOptions,
  type ParentAutoState,
  type ParentAutoUpdate,
  type ParentRow,
  type ParentsSummary,
  type ParentsView,
  type SurveyAudience,
  type TeenRow,
  type TeensView,
  type TeenSurveyDecision,
  type TeenSurveyRow,
  type TeenSurveyStatus,
  normaliseCountry,
  TEEN_AGE_MAX,
  TEEN_AGE_MIN,
} from '@madp/contracts';
import { AuditService } from '../audit/audit.service.js';
import { API_ENV } from '../common/tokens.js';
import { ConnectorRegistry } from '../connectors/connector-registry.js';
import { FieldCrypto, maskEmail, normaliseEmail } from '../crypto/field-crypto.js';
import { Database } from '../db/database.js';
import { ageFrom, optedOut, PARENT_SURVEYS_PURPOSE, TEEN_MAILS_PURPOSE } from '../engagement/gate.js';
import { EngagementService } from '../engagement/engagement.service.js';
import { parentAutoOptions, parentAutoSince } from '../engagement/mail-control.js';
import { MailSender } from '../engagement/mail-sender.js';
import { nextSendTime } from '../engagement/schedule.js';
import { PanelDirectory } from '../panels/panel-directory.js';
import { PanelAdminService } from '../panel-admin/panel-admin.service.js';
import { renderParentAskMail } from '../supply360/survey-mail.js';
import { supportMailTheme } from '../support/support-mail-template.js';
import { SupportMailer } from '../support/support-mailer.js';
import { isMember, signUpUrl } from './parent-join.js';
import { familyUrl, readFamilyToken, type FamilyLinkKind } from './family-link.js';

/** Who reads the parents in the panels' own audit logs: MADP itself. */
const FAMILY_ACTOR = '00000000-0000-0000-0000-000000000004';
const AUTO_REASON = 'Question to a new parent, sent by itself';
const CAPABILITY = 'admin.teens.parents' as const;
const STREAM = 'parents';
const PAGE = 200;
/** 200,000 teens: far above any panel, and a stop for a panel that never ends its list. */
const MAX_PAGES = 1000;
const DAY = 86_400_000;
const arr = (xs: readonly string[]) => `{${xs.map((x) => `"${x.replace(/["\\]/g, '')}"`).join(',')}}`;
type Tx = Parameters<Parameters<Database['db']['transaction']>[0]>[0];
type Actor = { id: string; ip: string | null };

/** One teen's permission, as the panel tells it. */
export interface PanelParent {
  teenId: string;
  relation: string | null;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  /** The parent's own member account on this panel (MHO). */
  memberId: string | null;
  country: string | null;
  timezone: string | null;
  permissionAt: string | null;
  /** The parent's own answer on the consent page about surveys for themselves (contract 1.25.0), null when left open. */
  surveys?: { answer: string; at: string } | null;
}

/** That answer, when it is a clear yes or no with a moment that can be true. */
function ownAnswer(s: PanelParent['surveys'], now: Date): { yes: boolean; at: Date } | null {
  const at = new Date(s?.at ?? NaN);
  if ((s?.answer !== 'yes' && s?.answer !== 'no') || Number.isNaN(at.getTime())) return null;
  return { yes: s.answer === 'yes', at: at > now ? now : at };
}

/** Surveys sent to them as one of these audiences: mails that left (or wait), opened, completed. Sees `pm` (the person's membership). */
export const surveysOf = (...audiences: SurveyAudience[]) => sql`left join lateral (
    select count(*) filter (where s.sent_at is not null)::int as sent, count(*) filter (where s.clicked)::int as opened,
      count(*) filter (where s.done)::int as completed, max(s.sent_at) as last_sent
    from (
      select i.project_ref, i.client_id, bool_or(i.clicked_at is not null) as clicked, bool_or(i.status = 'complete') as done,
        min((select min(mo.sent_at) from survey_delivery d join mail_outbox mo on mo.id = d.mail_id where d.invitation_id = i.id)) as sent_at
      from survey_invitation i join audience_reservation ar on ar.id = i.reservation_id and ar.audience = any(${arr(audiences)}::text[])
      where i.panel_membership_id = pm.id group by 1, 2) s) sv on true`;

/**
 * Parents and teens as audiences of their own (Kunal, 2 Jan 2027). The panels tell MADP which parent stands behind a
 * teen's active permission; MADP keeps one row per parent and panel, asks them once whether they want surveys too, and
 * lets an admin approve each Supply360 survey for teens. A parent without an account gets a person and a membership with
 * the status `guardian`, which no member list, count, campaign or SampConnect ever takes in.
 */
@Injectable()
export class FamilyService {
  private readonly logger = new Logger('Family');

  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly database: Database,
    private readonly crypto: FieldCrypto,
    private readonly audit: AuditService,
    private readonly registry: ConnectorRegistry,
    private readonly panel: PanelAdminService,
    private readonly mail: MailSender,
    private readonly mailer: SupportMailer,
    private readonly engagement: EngagementService,
    private readonly names: PanelDirectory,
  ) {}

  private get db() {
    return this.database.db;
  }

  private mode(panel: PanelCode): DataMode {
    return this.registry.get(panel).dataMode;
  }

  // --- from the panels ------------------------------------------------------------------------------------------

  /** Panels to refresh: live ones that offer their parents list, and DEMO ones with made-up parents. */
  supported(panel: PanelCode): boolean {
    return this.mode(panel) === 'demo' || this.panel.offers(panel, CAPABILITY);
  }

  /** Reads the whole parents list of a panel and brings MADP's copy in line. Any failure leaves the copy as it was. */
  async sync(panel: PanelCode): Promise<{ parents: number; teens: number; ended: number } | null> {
    if (!this.supported(panel)) return null;
    const mode = this.mode(panel);
    const items = mode === 'demo' ? await this.demoParents(panel) : await this.readPanel(panel);
    return this.apply(panel, mode, items);
  }

  /** The button on the two screens: every panel asked for, with what went wrong per panel. */
  async refresh(panels: PanelCode[], actor: Actor): Promise<FamilyPanelState[]> {
    const errors = new Map<string, string>();
    for (const p of panels)
      try {
        await this.sync(p);
      } catch (e) {
        errors.set(
          p,
          e instanceof HttpException
            ? e.message.slice(0, 250)
            : 'The panel could not be read. Nothing was changed.',
        );
        this.logger.warn(`Parents of ${p} not refreshed: ${(e as Error).message}`);
      }
    await this.audit.record({
      actorId: actor.id,
      actorType: 'admin',
      action: 'family.refreshed',
      targetType: 'panel',
      targetId: panels.join(','),
      metadata: { failed: [...errors.keys()] },
      ip: actor.ip,
    });
    return this.states(panels, errors);
  }

  private async states(panels: PanelCode[], errors = new Map<string, string>()): Promise<FamilyPanelState[]> {
    const { rows } = await this.db.execute<{ panel: string; data_mode: string; at: string | null }>(sql`
      select panel, data_mode, last_success_at as at from sync_checkpoint where stream = ${STREAM}`);
    return panels.map((panel) => {
      const at = rows.find((r) => r.panel === panel && r.data_mode === this.mode(panel))?.at;
      return {
        panel,
        supported: this.supported(panel),
        lastRefreshAt: at ? new Date(at).toISOString() : null,
        error: errors.get(panel) ?? null,
      };
    });
  }

  private async readPanel(panel: PanelCode): Promise<PanelParent[]> {
    const out = new Map<string, PanelParent>();
    for (let page = 1; page <= MAX_PAGES; page++) {
      const r = await this.panel.call<{ total: number; items: PanelParent[] }>(
        panel,
        FAMILY_ACTOR,
        'GET',
        R.teenParents,
        { page, limit: PAGE },
      );
      if (!Array.isArray(r.items)) throw new Error('The panel answered without a list');
      for (const i of r.items) out.set(String(i.teenId), i);
      if (r.items.length === 0 || page * PAGE >= r.total) {
        // Half a list would end the permission of everyone on the other half.
        if (out.size < r.total && r.items.length === 0)
          throw new Error('The panel ended its parents list early');
        return [...out.values()];
      }
    }
    throw new Error('The panel never ended its parents list');
  }

  /** DEMO panels have no parents list: a made-up, labelled parent for each DEMO teen with a granted permission. */
  private async demoParents(panel: PanelCode): Promise<PanelParent[]> {
    const { rows } = await this.db.execute<{
      id: string;
      country: string | null;
      timezone: string | null;
      at: string | null;
    }>(sql`
      select si.source_member_id as id, si.country, si.timezone, cr.captured_at as at
      from source_identity si join panel_membership pm on pm.source_identity_id = si.id and pm.status = 'active'
      join consent_record cr on cr.master_person_id = pm.master_person_id and cr.panel = pm.panel and cr.purpose = 'guardian_consent' and cr.status = 'granted'
      where si.data_mode = 'demo' and si.panel = ${panel}
        and exists (select 1 from category_membership cm where cm.master_person_id = pm.master_person_id and cm.panel = pm.panel and cm.is_minor)
      order by si.source_member_id`);
    const names = ['Asha', 'Daniel', 'Meera', 'James', 'Priya', 'Laura'];
    return rows.map((r, i) => ({
      teenId: r.id,
      relation: i % 2 ? 'father' : 'mother',
      firstName: names[i % names.length]!,
      lastName: 'Demo',
      email: `demo-parent-${panel}-${r.id.replace(/[^a-z0-9]/gi, '').toLowerCase()}@example.invalid`,
      memberId: null,
      country: r.country,
      timezone: r.timezone,
      permissionAt: r.at ? new Date(r.at).toISOString() : null,
    }));
  }

  /** Brings MADP in line with the panel's full list. */
  private async apply(panel: PanelCode, mode: DataMode, items: PanelParent[]) {
    const now = this.mail.clock();
    const { stopped, answered, ...out } = await this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`madp.family.${mode}.${panel}`}))`);
      const memberships = new Map<
        string,
        { m: string; status: string; dob: string | null; minor: boolean }
      >();
      const ids = [...new Set(items.flatMap((i) => [i.teenId, ...(i.memberId ? [i.memberId] : [])]))];
      for (let k = 0; k < ids.length; k += 2000) {
        const { rows } = await tx.execute<{
          id: string;
          m: string;
          status: string;
          dob: string | null;
          minor: boolean;
        }>(sql`
          select si.source_member_id as id, pm.id as m, pm.status, si.date_of_birth_enc as dob,
            exists (select 1 from category_membership cm where cm.master_person_id = pm.master_person_id and cm.panel = pm.panel and cm.is_minor) as minor
          from source_identity si join panel_membership pm on pm.source_identity_id = si.id
          where si.data_mode = ${mode} and si.panel = ${panel} and pm.status <> 'guardian'
            and si.source_member_id = any(${arr(ids.slice(k, k + 2000).map(String))}::text[])`);
        for (const r of rows) memberships.set(r.id, r);
      }

      const parents = new Map<
        string,
        {
          first: PanelParent;
          own: string | null;
          answer: { yes: boolean; at: Date } | null;
          teens: { m: string; relation: string | null; at: string | null }[];
        }
      >();
      for (const i of items) {
        const hash = this.crypto.emailHash(i.email);
        const teen = memberships.get(String(i.teenId));
        // A teen MADP has not synced yet joins at the next refresh.
        if (!hash || !teen || teen.status !== 'active' || !teen.minor) continue;
        const age = ageFrom(this.crypto.decrypt(teen.dob), now);
        if (age === null || age < TEEN_AGE_MIN || age > TEEN_AGE_MAX) continue;
        const own = i.memberId ? memberships.get(String(i.memberId)) : undefined;
        const p = parents.get(hash) ?? { first: i, own: null, answer: null, teens: [] };
        // Only an adult account counts as the parent's own.
        if (own && own.status === 'active' && !own.minor) p.own = own.m;
        p.teens.push({ m: teen.m, relation: i.relation, at: i.permissionAt });
        // A parent of two teens may have answered twice: the last word counts.
        const answer = ownAnswer(i.surveys, now);
        if (answer && (!p.answer || answer.at > p.answer.at)) p.answer = answer;
        parents.set(hash, p);
      }

      // Every link off first, then the panel's list on again: a teen has one parent at a time.
      const before = (
        await tx.execute<{ m: string }>(sql`update guardian_teen gt set active = false from guardian g
          where g.id = gt.guardian_id and g.data_mode = ${mode} and g.panel = ${panel} and gt.active returning gt.teen_membership_id as m`)
      ).rows.map((x) => x.m);
      const answered: { m: string; yes: boolean }[] = [];
      for (const [hash, p] of parents) {
        const { id, m } = await this.saveParent(tx, panel, mode, hash, p.first, p.own);
        if (
          p.answer &&
          (await this.write(tx, 'parent', m, p.answer.yes, 'panel_consent_page', p.answer.at, true))
        )
          answered.push({ m, yes: p.answer.yes });
        for (const t of p.teens)
          await tx.execute(sql`
            insert into guardian_teen (data_mode, guardian_id, teen_membership_id, relation, permission_at, active)
            values (${mode}, ${id}, ${t.m}, ${t.relation}, ${t.at ? new Date(t.at) : null}, true)
            on conflict (guardian_id, teen_membership_id) do update set relation = excluded.relation, permission_at = excluded.permission_at,
              active = true, updated_at = now()`);
      }
      const ended = await this.endParents(tx, panel, mode);
      await tx.execute(sql`
        insert into sync_checkpoint (data_mode, panel, stream, last_success_at) values (${mode}, ${panel}, ${STREAM}, ${now})
        on conflict (data_mode, panel, stream) do update set last_success_at = excluded.last_success_at, updated_at = now()`);
      const still = new Set([...parents.values()].flatMap((p) => p.teens.map((t) => t.m)));
      const url = (kind: FamilyLinkKind) => (m: string) => this.link(kind, m);
      return {
        parents: parents.size,
        teens: still.size,
        ended: ended.length,
        answered,
        stopped: [...ended.map(url('parent')), ...before.filter((m) => !still.has(m)).map(url('teen'))],
      };
    });
    for (let k = 0; k < stopped.length; k += 1000)
      await this.mail.cancelWhere(
        sql`unsubscribe_url = any(${arr(stopped.slice(k, k + 1000))}::text[])`,
        'Dropped: the permission for the teen ended',
      );
    for (const a of answered) await this.dropMails('parent', a.m, a.yes);
    return out;
  }

  private link(kind: FamilyLinkKind, membership: string) {
    return familyUrl(this.mail.origin(), this.env.PII_HASH_KEY, kind, membership);
  }

  private async saveParent(
    tx: Tx,
    panel: PanelCode,
    mode: DataMode,
    hash: string,
    i: PanelParent,
    own: string | null,
  ): Promise<{ id: string; m: string }> {
    const [old] = (
      await tx.execute<{ id: string; m: string; own_account: boolean; person: string; identity: string }>(sql`
        select g.id, g.panel_membership_id as m, g.own_account, pm.master_person_id as person, pm.source_identity_id as identity
        from guardian g join panel_membership pm on pm.id = g.panel_membership_id
        where g.data_mode = ${mode} and g.panel = ${panel} and g.email_hash = ${hash}`)
    ).rows;
    const country = normaliseCountry(i.country) ?? null;
    const details = {
      first: this.crypto.encrypt(i.firstName),
      last: this.crypto.encrypt(i.lastName),
      email: this.crypto.encrypt(normaliseEmail(i.email)),
      masked: maskEmail(i.email),
      zone: i.timezone,
    };
    let membership = own;
    if (!own && old && !old.own_account) {
      membership = old.m;
      await tx.execute(sql`
        update source_identity set first_name_enc = ${details.first}, last_name_enc = ${details.last}, email_enc = ${details.email},
          email_masked = ${details.masked}, country = ${country}, timezone = ${details.zone}, updated_at = now() where id = ${old.identity}`);
      await tx.execute(
        sql`update master_person set country = ${country}, updated_at = now() where id = ${old.person}`,
      );
      await tx.execute(
        sql`update panel_membership set status = 'guardian', updated_at = now() where id = ${old.m} and status <> 'guardian'`,
      );
    } else if (!own) {
      const [person, identity] = [randomUUID(), randomUUID()];
      membership = randomUUID();
      await tx.execute(
        sql`insert into master_person (id, data_mode, status, country) values (${person}, ${mode}, 'guardian', ${country})`,
      );
      // No e-mail hash: identity matching must never join a parent to a member.
      await tx.execute(sql`
        insert into source_identity (id, data_mode, panel, source_member_id, master_person_id, source_category, email_enc, email_masked,
          first_name_enc, last_name_enc, country, timezone, source_active)
        values (${identity}, ${mode}, ${panel}, ${`${mode === 'demo' ? 'demo-' : ''}guardian:${randomUUID()}`}, ${person}, 'guardian', ${details.email}, ${details.masked},
          ${details.first}, ${details.last}, ${country}, ${details.zone}, false)`);
      await tx.execute(sql`
        insert into panel_membership (id, data_mode, master_person_id, panel, source_identity_id, status)
        values (${membership}, ${mode}, ${person}, ${panel}, ${identity}, 'guardian')`);
    }
    // The parent opened (or closed) an account of their own: their answer goes with them.
    if (old && old.m !== membership) {
      await tx.execute(sql`
        insert into consent_record (data_mode, master_person_id, panel, purpose, channel, status, evidence, captured_at)
        select c.data_mode, pm.master_person_id, c.panel, c.purpose, c.channel, c.status, c.evidence, c.captured_at
        from consent_record c, panel_membership pm
        where c.master_person_id = ${old.person} and c.panel = ${panel} and c.data_mode = ${mode} and c.purpose = ${PARENT_SURVEYS_PURPOSE} and pm.id = ${membership}
        on conflict (data_mode, master_person_id, panel, purpose) do nothing`);
      if (!old.own_account) await this.forget(tx, mode, panel, old.person, old.identity);
    }
    const [row] = (
      await tx.execute<{ id: string }>(sql`
        insert into guardian (data_mode, panel, email_hash, panel_membership_id, own_account, active)
        values (${mode}, ${panel}, ${hash}, ${membership}, ${own !== null}, true)
        on conflict (data_mode, panel, email_hash) do update set panel_membership_id = excluded.panel_membership_id,
          own_account = excluded.own_account, active = true, updated_at = now()
        returning id`)
    ).rows;
    return { id: row!.id, m: membership! };
  }

  /** Parents whose last teen left the list: MADP forgets who they were and sends them nothing more. */
  private async endParents(tx: Tx, panel: PanelCode, mode: DataMode): Promise<string[]> {
    const { rows } = await tx.execute<{
      id: string;
      own_account: boolean;
      person: string;
      identity: string;
      m: string;
    }>(sql`
      update guardian g set active = false, asked_count = 0, last_asked_at = null, updated_at = now() from panel_membership pm
      where pm.id = g.panel_membership_id and g.data_mode = ${mode} and g.panel = ${panel} and g.active
        and not exists (select 1 from guardian_teen gt where gt.guardian_id = g.id and gt.active)
      returning g.id, g.own_account, pm.master_person_id as person, pm.source_identity_id as identity, pm.id as m`);
    for (const r of rows) {
      if (r.own_account)
        await tx.execute(
          sql`delete from consent_record where data_mode = ${mode} and master_person_id = ${r.person} and panel = ${panel} and purpose = ${PARENT_SURVEYS_PURPOSE}`,
        );
      else await this.forget(tx, mode, panel, r.person, r.identity);
    }
    return rows.map((r) => r.m);
  }

  /** Clears a parent's name, address and answer. The empty row stays, so survey counts still add up. */
  private async forget(tx: Tx, mode: DataMode, panel: PanelCode, person: string, identity: string) {
    await tx.execute(sql`
      update source_identity set first_name_enc = null, last_name_enc = null, email_enc = null, email_masked = null, country = null, timezone = null,
        updated_at = now() where id = ${identity}`);
    await tx.execute(sql`update master_person set country = null, updated_at = now() where id = ${person}`);
    await tx.execute(
      sql`delete from consent_record where data_mode = ${mode} and master_person_id = ${person} and panel = ${panel} and purpose = ${PARENT_SURVEYS_PURPOSE}`,
    );
  }

  // --- the lists ------------------------------------------------------------------------------------------------

  private scope(panels: PanelCode[], alias: string): SQL {
    // Each panel in its own mode, never DEMO and live together in one answer: live as soon as one panel is live.
    const mode = this.dataMode();
    const list = panels.filter((p) => this.mode(p) === mode);
    return sql`${sql.raw(alias)}.data_mode = ${mode} and ${sql.raw(alias)}.panel = any(${arr(list)}::text[])`;
  }

  dataMode(): DataMode {
    return this.registry.all().some((s) => s.dataMode === 'live') ? 'live' : 'demo';
  }

  private name = (first: string | null, last: string | null) =>
    [this.crypto.decrypt(first), this.crypto.decrypt(last)].filter(Boolean).join(' ') || null;

  private answer(status: string | null, asked: number): ParentAnswer {
    if (status === 'granted') return 'yes';
    if (status === 'denied' || status === 'withdrawn') return 'no';
    return asked > 0 ? 'waiting' : 'not_asked';
  }

  async parents(panels: PanelCode[], admin: Actor & { pii: boolean }): Promise<ParentsView> {
    const now = this.mail.clock();
    const { rows } = await this.db.execute<Record<string, never> & ParentSql>(sql`
      select g.id, g.panel, g.own_account, g.asked_count, g.last_asked_at, g.created_at, pm.master_person_id as person,
        si.first_name_enc, si.last_name_enc, si.email_enc, si.country, cr.status::text as answer, cr.captured_at as answered_at,
        sv.sent, sv.opened, sv.completed, sv.last_sent, ${isMember} as member,
        (select json_agg(json_build_object('m', tm.id, 'person', tm.master_person_id, 'first', ti.first_name_enc, 'last', ti.last_name_enc,
            'dob', ti.date_of_birth_enc, 'relation', gt.relation) order by gt.created_at, tm.id)
          from guardian_teen gt join panel_membership tm on tm.id = gt.teen_membership_id join source_identity ti on ti.id = tm.source_identity_id
          where gt.guardian_id = g.id and gt.active) as teens
      from guardian g join panel_membership pm on pm.id = g.panel_membership_id join source_identity si on si.id = pm.source_identity_id
      left join consent_record cr on cr.data_mode = g.data_mode and cr.master_person_id = pm.master_person_id and cr.panel = g.panel and cr.purpose = ${PARENT_SURVEYS_PURPOSE}
      ${surveysOf('parents')}
      where ${this.scope(panels, 'g')} and g.active
      order by g.created_at desc, g.id limit 20000`);
    const items = rows.map((r): ParentRow => {
      const teens = r.teens ?? [];
      return {
        id: r.id,
        personId: r.person,
        panel: r.panel,
        name: admin.pii ? this.name(r.first_name_enc, r.last_name_enc) : null,
        email: admin.pii ? this.crypto.decrypt(r.email_enc) : null,
        country: r.country,
        relation: teens.find((t) => t.relation)?.relation ?? null,
        teens: teens.map((t) => ({
          membershipId: t.m,
          personId: t.person,
          name: admin.pii ? this.name(t.first, t.last) : null,
          age: ageFrom(this.crypto.decrypt(t.dob), now),
        })),
        answer: this.answer(r.answer, r.asked_count),
        answeredAt: iso(r.answered_at),
        askedCount: r.asked_count,
        lastAskedAt: iso(r.last_asked_at),
        ownAccount: r.own_account,
        member: r.member,
        since: iso(r.created_at),
        sent: r.sent,
        opened: r.opened,
        completed: r.completed,
        lastSentAt: iso(r.last_sent),
      };
    });
    await this.viewed('family.parents_viewed', admin, panels, items.length);
    const counts = Object.fromEntries(
      PARENT_ANSWERS.map((a) => [a, items.filter((i) => i.answer === a).length]),
    ) as Record<ParentAnswer, number>;
    return {
      dataMode: this.dataMode(),
      namesShown: admin.pii,
      panels: await this.states(panels),
      auto: await this.autoStates(panels),
      counts,
      items,
    };
  }

  /** The same parents and answers as parents(), counted only. */
  async summary(panels: PanelCode[]): Promise<ParentsSummary> {
    const now = this.mail.clock();
    const { rows } = await this.db.execute<{
      panel: string;
      answer: string | null;
      asked: boolean;
      days: number;
      n: number;
    }>(sql`
      select g.panel, cr.status::text as answer, g.asked_count > 0 as asked,
        floor(extract(epoch from (${now.toISOString()}::timestamptz - coalesce(
          (select min(gt.permission_at) from guardian_teen gt where gt.guardian_id = g.id and gt.active), g.created_at))) / 86400)::int as days,
        count(*)::int as n
      from guardian g join panel_membership pm on pm.id = g.panel_membership_id
      left join consent_record cr on cr.data_mode = g.data_mode and cr.master_person_id = pm.master_person_id and cr.panel = g.panel and cr.purpose = ${PARENT_SURVEYS_PURPOSE}
      where ${this.scope(panels, 'g')} and g.active
      group by 1, 2, 3, 4`);
    const total = (f: (r: (typeof rows)[number]) => boolean) =>
      rows.reduce((a, r) => a + (f(r) ? r.n : 0), 0);
    const answer = (r: (typeof rows)[number]) => this.answer(r.answer, r.asked ? 1 : 0);
    return {
      dataMode: this.dataMode(),
      parents: total(() => true),
      counts: Object.fromEntries(
        PARENT_ANSWERS.map((a) => [a, total((r) => answer(r) === a)]),
      ) as Record<ParentAnswer, number>,
      byPanel: panels
        .map((panel) => ({
          panel,
          parents: total((r) => r.panel === panel),
          yes: total((r) => r.panel === panel && answer(r) === 'yes'),
        }))
        .filter((x) => x.parents > 0),
      weekly: Array.from({ length: 12 }, (_, i) => total((r) => Math.floor(r.days / 7) === 11 - i)),
      joinedLast30Days: total((r) => r.days < 30),
    };
  }

  async teens(panels: PanelCode[], admin: Actor & { pii: boolean }): Promise<TeensView> {
    const now = this.mail.clock();
    const { rows } = await this.db.execute<Record<string, never> & TeenSql>(sql`
      select pm.id as m, pm.master_person_id as person, pm.panel, si.first_name_enc, si.last_name_enc, si.email_enc, si.date_of_birth_enc as dob,
        si.country, si.device_kind, si.device_os, g.id as parent_id, pi.first_name_enc as p_first, pi.last_name_enc as p_last, pi.email_enc as p_email,
        gt.relation, gt.permission_at, sv.sent, sv.opened, sv.completed, sv.last_sent,
        coalesce((select cr.status in ('denied', 'withdrawn') from consent_record cr where cr.data_mode = pm.data_mode and cr.master_person_id = pm.master_person_id
          and cr.panel = pm.panel and cr.purpose = ${TEEN_MAILS_PURPOSE}), false) as stopped
      from guardian_teen gt join guardian g on g.id = gt.guardian_id and g.active
      join panel_membership pm on pm.id = gt.teen_membership_id and pm.status = 'active' join source_identity si on si.id = pm.source_identity_id
      join panel_membership pp on pp.id = g.panel_membership_id join source_identity pi on pi.id = pp.source_identity_id
      ${surveysOf('teens')}
      where ${this.scope(panels, 'g')} and gt.active
      order by gt.permission_at desc nulls last, pm.id limit 20000`);
    const pii = <T>(v: T) => (admin.pii ? v : null);
    const items = rows
      .map((r): TeenRow => ({
        membershipId: r.m,
        personId: r.person,
        panel: r.panel,
        name: pii(this.name(r.first_name_enc, r.last_name_enc)),
        email: pii(this.crypto.decrypt(r.email_enc)),
        age: ageFrom(this.crypto.decrypt(r.dob), now),
        country: r.country,
        device: r.device_kind,
        os: r.device_os,
        parentId: r.parent_id,
        parentName: pii(this.name(r.p_first, r.p_last)),
        parentEmail: pii(this.crypto.decrypt(r.p_email)),
        relation: r.relation,
        permissionAt: iso(r.permission_at),
        stopped: r.stopped,
        sent: r.sent,
        opened: r.opened,
        completed: r.completed,
        lastSentAt: iso(r.last_sent),
      }))
      // Turned 18 since the last refresh.
      .filter((t) => t.age !== null && t.age >= TEEN_AGE_MIN && t.age <= TEEN_AGE_MAX);
    await this.viewed('family.teens_viewed', admin, panels, items.length);
    return { dataMode: this.dataMode(), namesShown: admin.pii, panels: await this.states(panels), items };
  }

  private viewed(action: string, admin: Actor & { pii: boolean }, panels: PanelCode[], rows: number) {
    return this.audit.record({
      actorId: admin.id,
      actorType: 'admin',
      action,
      targetType: 'panel',
      targetId: panels.join(','),
      metadata: { rows, pii: admin.pii },
      ip: admin.ip,
    });
  }

  // --- the question to parents ------------------------------------------------------------------------------------

  /**
   * Mails the question "Would you like surveys too?" to parents who did not answer yet: at most three times, a week
   * apart, through Sending control like every other mail. A dry run only counts.
   */
  async ask(
    panels: PanelCode[],
    b: ParentAsk,
    actor: Actor | null,
    /** The automation of one panel: only parents whose permission came after it was turned on, by its options. */
    auto?: ParentAutoOptions & { since: Date },
  ): Promise<ParentAskResult> {
    const now = this.mail.clock();
    if (b.panel) panels = panels.filter((p) => p === b.panel);
    const most = auto?.times ?? PARENT_MAX_ASKS;
    const gap = auto?.gapDays ?? PARENT_ASK_GAP_DAYS;
    const countries = b.countries ?? (auto?.countries.length ? auto.countries : null);
    const permission = sql`(select min(gt.permission_at) from guardian_teen gt where gt.guardian_id = g.id and gt.active)`;
    const only = [
      b.ids ? sql`and g.id = any(${arr(b.ids)}::uuid[])` : sql``,
      countries
        ? sql`and coalesce(lower(si.country), 'none') = any(${arr(countries)}::text[])`
        : sql``,
      b.answer ? sql`and g.asked_count ${b.answer === 'not_asked' ? sql`= 0` : sql`> 0`}` : sql``,
      auto
        ? sql`and ${permission} >= ${auto.since} and ${permission} <= ${new Date(now.getTime() - auto.afterDays * DAY)}`
        : sql``,
    ];
    const skipped: Partial<Record<ParentAskSkip, number>> = {};
    const skip = (why: ParentAskSkip) => void (skipped[why] = (skipped[why] ?? 0) + 1);
    const ctl = await this.mail.control();
    const rooms = new Map(
      await Promise.all(panels.map(async (p) => [p, await this.mail.brandRoom(p)] as const)),
    );
    const policies = new Map(
      await Promise.all(panels.map(async (p) => [p, await this.engagement.policy(p)] as const)),
    );
    const looks = new Map(
      await Promise.all(panels.map(async (p) => [p, await this.mailer.brand(p)] as const)),
    );
    let asked = 0;
    await this.db.transaction(async (tx) => {
      const { rows } = await tx.execute<{
        id: string;
        panel: PanelCode;
        data_mode: DataMode;
        m: string;
        asked_count: number;
        last_asked_at: string | null;
        answer: string | null;
        email_enc: string | null;
        first_name_enc: string | null;
        timezone: string | null;
        opted_out: boolean;
      }>(sql`
        select g.id, g.panel, g.data_mode, ${optedOut(now)} as opted_out, g.panel_membership_id as m, g.asked_count, g.last_asked_at, si.email_enc, si.first_name_enc, si.timezone,
          (select cr.status::text from consent_record cr where cr.data_mode = g.data_mode and cr.master_person_id = pm.master_person_id and cr.panel = g.panel
            and cr.purpose = ${PARENT_SURVEYS_PURPOSE}) as answer
        from guardian g join panel_membership pm on pm.id = g.panel_membership_id join source_identity si on si.id = pm.source_identity_id
        where ${this.scope(panels, 'g')} and g.active ${sql.join(only, sql` `)}
        order by g.asked_count, g.created_at, g.id ${b.dryRun ? sql`` : sql`for update of g`}`);
      for (const r of rows) {
        if (r.answer) skip('answered');
        else if (r.asked_count >= most) skip('limit');
        else if (
          r.last_asked_at &&
          now.getTime() - new Date(r.last_asked_at).getTime() < gap * DAY
        )
          skip('too_soon');
        else if (r.opted_out) skip('opted_out');
        else if (!r.email_enc) skip('no_email');
        else if (r.data_mode === 'demo') skip('demo');
        else {
          const room = rooms.get(r.panel)!;
          if (!ctl.global.live || !room.open || room.room <= 0) {
            skip('sending_off');
            continue;
          }
          room.room--;
          asked++;
          if (b.dryRun) continue;
          const policy = policies.get(r.panel)!;
          const url = this.link('parent', r.m);
          const mail = renderParentAskMail(looks.get(r.panel)!, {
            firstName: this.crypto.decrypt(r.first_name_enc),
            answerUrl: url,
            time: Math.min(r.asked_count + 1, 3) as 1 | 2 | 3,
            last: r.asked_count + 1 >= most,
          });
          await this.mail.enqueueGuardian(
            {
              dataMode: r.data_mode,
              panel: r.panel,
              to: this.crypto.decrypt(r.email_enc)!,
              subject: mail.subject,
              html: mail.html,
              text: mail.text,
              stopUrl: url,
              notBefore: nextSendTime(now, r.timezone, policy.quietStartHour, policy.quietEndHour),
              reason: actor
                ? 'Question to a parent: surveys of their own'
                : AUTO_REASON,
              actor: actor ?? { id: null, ip: null, system: true },
            },
            tx,
          );
          await tx.execute(
            sql`update guardian set asked_count = asked_count + 1, last_asked_at = ${now}, updated_at = now() where id = ${r.id}`,
          );
        }
      }
    });
    // The automation leaves a line only when it asked somebody.
    if (actor || (asked > 0 && !b.dryRun)) await this.audit.record({
      actorId: actor?.id ?? null,
      actorType: actor ? 'admin' : 'system',
      action: b.dryRun ? 'family.ask_previewed' : 'family.parents_asked',
      targetType: 'panel',
      targetId: panels.join(','),
      reason: b.reason ?? null,
      metadata: {
        asked,
        skipped,
        ...(b.ids ? { picked: b.ids.length } : {}),
        ...(b.countries ? { countries: b.countries } : {}),
        ...(b.answer ? { answer: b.answer } : {}),
      },
      ip: actor?.ip ?? null,
    });
    return { dryRun: b.dryRun, asked, skipped };
  }

  /** The hourly run: asks new parents who left the question open, on panels whose switch is on. */
  async askNewParents(): Promise<number> {
    const ctl = await this.mail.control();
    let asked = 0;
    for (const { code } of this.names.all()) {
      const row = ctl.parentAuto(code);
      const since = parentAutoSince(row);
      if (!since || !ctl.isLive(code)) continue;
      const r = await this.ask(
        [code],
        { dryRun: false, reason: 'New parents, asked by itself' },
        null,
        { ...parentAutoOptions(row), since },
      );
      asked += r.asked;
    }
    return asked;
  }

  async setAuto(panels: PanelCode[], b: ParentAutoUpdate, actor: Actor) {
    if (!panels.includes(b.panel)) throw new NotFoundException('Unknown panel');
    const options = b.options ?? parentAutoOptions((await this.mail.control()).parentAuto(b.panel));
    return this.mail.setParentAuto(b.panel, { live: b.live, options }, b.reason, actor);
  }

  private async autoStates(panels: PanelCode[]): Promise<ParentAutoState[]> {
    const ctl = await this.mail.control();
    const { rows } = await this.db.execute<{ panel: string; n: number }>(sql`
      select panel, count(*)::int as n from mail_outbox where source = 'guardian' and reason = ${AUTO_REASON} and status <> 'cancelled' group by 1`);
    return Promise.all(
      panels.map(async (panel) => {
        const a = ctl.parentAuto(panel);
        const since = parentAutoSince(a);
        const options = parentAutoOptions(a);
        const due = since ? (await this.ask([panel], { dryRun: true }, null, { ...options, since })).asked : 0;
        return {
          panel,
          live: a.live,
          since: iso(since),
          reason: a.reason,
          options,
          due,
          asked: rows.find((r) => r.panel === panel)?.n ?? 0,
          sending: (await this.mail.brandRoom(panel)).open,
        };
      }),
    );
  }

  /** The mail as a parent of this panel would get it. */
  async preview(panel: PanelCode, time: 1 | 2 | 3 = 1) {
    const url = this.link('parent', randomUUID());
    const m = renderParentAskMail(await this.mailer.brand(panel), {
      firstName: 'Asha',
      answerUrl: url,
      time,
      last: time >= PARENT_MAX_ASKS,
    });
    return { subject: m.subject, html: m.html };
  }

  /** A parent told the team no. Only the parent can say yes, with the link in the mail. */
  async stop(id: string, panels: PanelCode[], reason: string, actor: Actor) {
    const [r] = (
      await this.db.execute<{ m: string; panel: PanelCode }>(sql`
      select panel_membership_id as m, panel from guardian g where id = ${id} and active and ${this.scope(panels, 'g')}`)
    ).rows;
    if (!r) throw new NotFoundException('This parent is not on the list any more');
    await this.record('parent', r.m, false, 'madp_admin');
    await this.audit.record({
      actorId: actor.id,
      actorType: 'admin',
      action: 'family.parent_stopped',
      panel: r.panel,
      targetType: 'guardian',
      targetId: id,
      reason,
      metadata: {},
      ip: actor.ip,
    });
    return { ok: true };
  }

  // --- the parent's own page ----------------------------------------------------------------------------------------

  /** Whom a link in a mail is for, while the permission lasts. */
  async target(token: string) {
    const t = readFamilyToken(this.env.PII_HASH_KEY, token);
    if (!t) return null;
    const [r] = (
      await this.db.execute<{
        panel: PanelCode;
        person: string;
        data_mode: DataMode;
        status: string | null;
        teen_first: string | null;
        member: boolean;
      }>(
        t.kind === 'parent'
          ? sql`select g.panel, pm.master_person_id as person, g.data_mode, null::text as teen_first, ${isMember} as member,
              (select cr.status::text from consent_record cr where cr.data_mode = g.data_mode and cr.master_person_id = pm.master_person_id and cr.panel = g.panel and cr.purpose = ${PARENT_SURVEYS_PURPOSE}) as status
            from guardian g join panel_membership pm on pm.id = g.panel_membership_id where g.panel_membership_id = ${t.membership} and g.active limit 1`
          : sql`select pm.panel, pm.master_person_id as person, pm.data_mode, si.first_name_enc as teen_first, false as member,
              (select cr.status::text from consent_record cr where cr.data_mode = pm.data_mode and cr.master_person_id = pm.master_person_id and cr.panel = pm.panel and cr.purpose = ${TEEN_MAILS_PURPOSE}) as status
            from panel_membership pm join source_identity si on si.id = pm.source_identity_id
            where pm.id = ${t.membership} and exists (select 1 from guardian_teen gt where gt.teen_membership_id = pm.id and gt.active)`,
      )
    ).rows;
    if (!r) return null;
    const look = await this.mailer.brand(r.panel);
    const theme = supportMailTheme(r.panel);
    return {
      ...t,
      look: { logo: look.logoUrl, button: theme.button, stage: theme.stage, soft: theme.soft },
      /** Only for a parent without an account on this panel. */
      signUp: t.kind === 'parent' && !r.member ? signUpUrl(r.panel, this.names.get(r.panel)?.siteUrl) : null,
      panel: r.panel,
      person: r.person,
      dataMode: r.data_mode,
      status: r.status,
      teen: this.crypto.decrypt(r.teen_first),
      panelName: this.names.get(r.panel)?.name ?? r.panel.toUpperCase(),
    };
  }

  /** The parent's own click. */
  async answerLink(token: string, yes: boolean, ip: string | null) {
    const t = await this.target(token);
    if (!t) return null;
    await this.record(t.kind, t.membership, yes, 'madp_parent_question');
    await this.audit.record({
      actorId: null,
      actorType: 'system',
      action: yes ? 'family.link_yes' : 'family.link_no',
      panel: t.panel,
      targetType: 'panel_membership',
      targetId: t.membership,
      metadata: { kind: t.kind },
      ip,
    });
    return t;
  }

  private async record(kind: FamilyLinkKind, membership: string, yes: boolean, source: string) {
    await this.write(this.db, kind, membership, yes, source, this.mail.clock());
    await this.dropMails(kind, membership, yes);
  }

  /** Keeps an answer; with `newerOnly` a later one already on file stays. Says whether anything was written. */
  private async write(
    db: Pick<Tx, 'execute'>,
    kind: FamilyLinkKind,
    membership: string,
    yes: boolean,
    source: string,
    at: Date,
    newerOnly = false,
  ): Promise<boolean> {
    const purpose = kind === 'parent' ? PARENT_SURVEYS_PURPOSE : TEEN_MAILS_PURPOSE;
    const { rows } = await db.execute(sql`
      insert into consent_record (data_mode, master_person_id, panel, purpose, channel, status, evidence, captured_at)
      select pm.data_mode, pm.master_person_id, pm.panel, ${purpose}, 'email', ${yes ? 'granted' : 'denied'}::consent_status,
        ${JSON.stringify({ source, field: kind === 'parent' ? 'parent.surveys' : 'parent.teen_survey_mails', value: yes ? 'yes' : 'no', version: 'parent-surveys-v1' })}::jsonb, ${at}
      from panel_membership pm where pm.id = ${membership}
      on conflict (data_mode, master_person_id, panel, purpose) do update set evidence = excluded.evidence, captured_at = excluded.captured_at,
        status = case when excluded.status = 'denied' and consent_record.status in ('granted', 'withdrawn') then 'withdrawn'::consent_status else excluded.status end
        ${newerOnly ? sql`where consent_record.captured_at < excluded.captured_at` : sql``}
      returning 1`);
    return rows.length > 0;
  }

  /** A no drops every waiting mail with this link; a yes only the question that is now answered. */
  private async dropMails(kind: FamilyLinkKind, membership: string, yes: boolean) {
    await this.mail.cancelWhere(
      sql`unsubscribe_url = ${this.link(kind, membership)} ${yes ? sql`and source = 'guardian'` : sql``}`,
      yes ? 'Dropped: the parent already answered' : 'Dropped: the parent said no to these surveys',
    );
  }

  // --- surveys for teens --------------------------------------------------------------------------------------------

  async surveys(panels: PanelCode[]): Promise<{ items: TeenSurveyRow[] }> {
    const mode = this.dataMode();
    const { rows } = await this.db.execute<{
      id: string;
      client: string;
      project_ref: string;
      name: string | null;
      minutes: number | null;
      status: TeenSurveyStatus;
      reason: string | null;
      decided_at: string | null;
      decided_by: string | null;
      created_at: string;
      panels: string[] | null;
      teens: number;
    }>(sql`
      select t.id, sc.name as client, t.project_ref, t.name, t.minutes, t.status, t.reason, t.decided_at, t.created_at,
        (select a.display_name from admin_user a where a.id = t.decided_by) as decided_by, h.panels, coalesce(h.teens, 0)::int as teens
      from teen_survey_review t join service_client sc on sc.id = t.client_id
      left join lateral (
        select array_agg(distinct pm.panel::text) as panels, count(distinct rm.panel_membership_id) as teens
        from audience_reservation ar join reservation_member rm on rm.reservation_id = ar.id join panel_membership pm on pm.id = rm.panel_membership_id
        where ar.client_id = t.client_id and ar.project_ref = t.project_ref and ar.audience = 'teens') h on true
      where t.data_mode = ${mode} and (h.panels is null or h.panels && ${arr(panels)}::text[])
      order by t.status = 'pending' desc, t.created_at desc limit 1000`);
    return {
      items: rows.map((r) => ({
        id: r.id,
        clientName: r.client,
        projectRef: r.project_ref,
        name: r.name,
        panels: r.panels ?? [],
        teens: r.teens,
        minutes: r.minutes,
        status: r.status,
        askedAt: iso(r.created_at)!,
        decidedAt: iso(r.decided_at),
        decidedBy: r.decided_by,
        reason: r.reason,
      })),
    };
  }

  /** Approves or rejects a survey for teens. A rejection also stops mails still waiting and takes the cards off. */
  async decide(id: string, panels: PanelCode[], b: TeenSurveyDecision, actor: Actor) {
    const before = (await this.surveys(panels)).items.find((x) => x.id === id);
    if (!before) throw new NotFoundException('No such survey for teens');
    const status: TeenSurveyStatus = b.decision === 'approve' ? 'approved' : 'rejected';
    if (before.status === status) throw new ConflictException(`This survey is already ${status}`);
    await this.db.execute(sql`
      update teen_survey_review set status = ${status}, reason = ${b.reason}, decided_by = ${actor.id}, decided_at = ${this.mail.clock()}, updated_at = now()
      where id = ${id}`);
    if (status === 'rejected')
      await this.mail.cancelWhere(
        sql`id in (select d.mail_id from survey_delivery d join survey_invitation i on i.id = d.invitation_id
          join audience_reservation ar on ar.id = i.reservation_id and ar.audience = 'teens'
          join teen_survey_review t on t.client_id = i.client_id and t.project_ref = i.project_ref and t.id = ${id}
          where d.status = 'queued')`,
        'Dropped: the survey was rejected for teens',
      );
    // Cards follow: a rejected survey leaves the teens' pages, an approved one comes (back).
    await this.db.execute(sql`
      update survey_card c set next_push_at = ${this.mail.clock()}, rev = c.rev + 1, attempts = 0, updated_at = now()
      from teen_survey_review t, survey_invitation i join audience_reservation ar on ar.id = i.reservation_id
      where t.id = ${id} and c.client_id = t.client_id and c.project_ref = t.project_ref and i.id = c.invitation_id and ar.audience = 'teens'`);
    await this.audit.record({
      actorId: actor.id,
      actorType: 'admin',
      action: `family.teen_survey_${status}`,
      targetType: 'teen_survey_review',
      targetId: id,
      reason: b.reason,
      metadata: {
        projectRef: before.projectRef,
        client: before.clientName,
        teens: before.teens,
        checked: b.checked,
      },
      ip: actor.ip,
    });
    return { ok: true, status };
  }
}

interface SurveySql {
  sent: number;
  opened: number;
  completed: number;
  last_sent: string | null;
}
interface ParentSql extends SurveySql {
  id: string;
  panel: string;
  person: string;
  own_account: boolean;
  asked_count: number;
  last_asked_at: string | null;
  created_at: string;
  first_name_enc: string | null;
  last_name_enc: string | null;
  email_enc: string | null;
  country: string | null;
  member: boolean;
  answer: string | null;
  answered_at: string | null;
  teens:
    | {
        m: string;
        person: string;
        first: string | null;
        last: string | null;
        dob: string | null;
        relation: string | null;
      }[]
    | null;
}
interface TeenSql extends SurveySql {
  m: string;
  person: string;
  panel: string;
  first_name_enc: string | null;
  last_name_enc: string | null;
  email_enc: string | null;
  dob: string | null;
  country: string | null;
  device_kind: string | null;
  device_os: string | null;
  parent_id: string;
  p_first: string | null;
  p_last: string | null;
  p_email: string | null;
  relation: string | null;
  permission_at: string | null;
  stopped: boolean;
}
const iso = (d: string | Date | null | undefined) => (d ? new Date(d).toISOString() : null);
