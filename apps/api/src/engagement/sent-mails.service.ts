import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import type {
  PanelCode,
  SentMailRow,
  SentMailView,
  SentQuery,
  SentSurveyRow,
  SentView,
  SurveyAudience,
} from '@madp/contracts';
import { AuditService } from '../audit/audit.service.js';
import { hasOn } from '../auth/access.js';
import type { Principal } from '../auth/auth.types.js';
import { ConnectorRegistry } from '../connectors/connector-registry.js';
import { FieldCrypto, maskEmail, normaliseEmail } from '../crypto/field-crypto.js';
import { Database } from '../db/database.js';
import { PanelAdminService } from '../panel-admin/panel-admin.service.js';
import { PanelDirectory } from '../panels/panel-directory.js';
import { mailPreview, previewText } from './mail-preview.js';

const CAPABILITY = 'admin.members.outbox' as const;
/** Newest mails shown for one member; a member gets a few a month. */
const MOST = 100;
/** Mails without a person that share the masked address, compared one by one. */
const NAMELESS = 5000;
/** MADP notes a mail it asked the panel to send; the panel's own record of it is at most this far apart. */
const SAME_MS = 10 * 60_000;
type Who = 'member' | 'parent';
type Membership = Record<string, unknown> & {
  id: string;
  person: string;
  panel: PanelCode;
  data_mode: 'demo' | 'live';
  source: string;
  email_enc: string | null;
  minor: boolean;
  parent: string | null;
  parent_email_enc: string | null;
  /** This membership is itself a parent without an account: the teen they answer for. */
  teen: string | null;
};
type PanelList = {
  items: { id: string; subject: string; ok: boolean; at: string }[];
  total: number;
  to: string | null;
};
type PanelMail = {
  id: string;
  subject: string;
  ok: boolean;
  at: string;
  to: string | null;
  html: string | null;
};
const iso = (d: string | Date | null) => (d ? new Date(d).toISOString() : null);

/**
 * What one member was sent (Kunal, 2 Jan 2027): every mail MADP sent, every mail the panel sent by itself, and every
 * Supply360 survey with whether it reached their Surveys page. Nothing is copied: MADP's mails are read from its outbox
 * and the panel's from the panel, only when an admin opens them, and every opening is audited.
 */
@Injectable()
export class SentMails {
  private readonly log = new Logger('SentMails');

  constructor(
    private readonly database: Database,
    private readonly crypto: FieldCrypto,
    private readonly audit: AuditService,
    private readonly panel: PanelAdminService,
    private readonly registry: ConnectorRegistry,
    private readonly directory: PanelDirectory,
  ) {}

  private get db() {
    return this.database.db;
  }

  private async memberships(q: Partial<SentQuery>): Promise<Membership[]> {
    const uuid = !!q.member && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(q.member);
    const where = q.person
      ? sql`pm.master_person_id = ${q.person} and (${q.panel ?? null}::text is null or pm.panel = ${q.panel ?? null})`
      : uuid
        ? sql`pm.id = ${q.member!}`
        : sql`si.source_member_id = ${q.member!} and pm.panel = ${q.panel ?? ''}`;
    const { rows } = await this.db.execute<Membership>(sql`
      select pm.id, pm.master_person_id as person, pm.panel, pm.data_mode, si.source_member_id as source, si.email_enc,
        exists (select 1 from category_membership cm where cm.master_person_id = pm.master_person_id and cm.is_minor) as minor,
        g.panel_membership_id as parent, gi.email_enc as parent_email_enc,
        case when si.source_category = 'guardian' then (select t.teen_membership_id from guardian x join guardian_teen t on t.guardian_id = x.id
          where x.panel_membership_id = pm.id order by t.active desc limit 1) end as teen
      from panel_membership pm join source_identity si on si.id = pm.source_identity_id
      left join lateral (select guardian_id from guardian_teen where teen_membership_id = pm.id order by active desc limit 1) gt on true
      left join guardian g on g.id = gt.guardian_id
      left join panel_membership gm on gm.id = g.panel_membership_id
      left join source_identity gi on gi.id = gm.source_identity_id
      where ${where} order by pm.data_mode desc, pm.panel limit 20`);
    return rows;
  }

  /** The memberships this admin may look at; refused when there are none. */
  private async allowed(q: Partial<SentQuery>, p: Principal): Promise<Membership[]> {
    const all = await this.memberships(q);
    if (!all.length)
      throw new NotFoundException('This member is not in MADP yet. They come with the next sync.');
    const may = all.filter(
      (m) =>
        hasOn(p, m.panel, ['communications.read']) &&
        (hasOn(p, m.panel, ['members.read']) || hasOn(p, m.panel, ['panellists.read'])) &&
        (!(m.minor || q.who === 'parent') || hasOn(p, m.panel, ['teen.read'])),
    );
    if (!may.length) throw new ForbiddenException('Your role may not see what this member was sent');
    return may;
  }

  async view(q: SentQuery, p: Principal, ip: string | null): Promise<SentView> {
    let members = await this.allowed(q, p);
    // A parent without an account is known through the teen: what they got is what the teen's parent got.
    const teen = members.find((m) => m.teen)?.teen;
    if (teen && q.who === 'member' && members.length === 1) {
      q = { member: teen, who: 'parent' };
      members = await this.allowed(q, p);
    }
    const missing: SentView['missing'] = [];
    const [own, surveys, panels] = await Promise.all([
      Promise.all(members.map((m) => this.fromMadp(m, q.who))),
      Promise.all(members.map((m) => this.surveys(m, q.who))),
      Promise.all(members.map((m) => this.fromPanel(m, q.who, p.id, missing))),
    ]);
    const mails = members.flatMap((_m, i) => {
      const theirs = panels[i]!;
      // The panel keeps the real mail; MADP's row about it is only a note.
      const notes = own[i]!.filter((x) => x.status === 'panel_sent');
      const doubled = new Set(
        notes
          .filter((x) => theirs.some((t) => Math.abs(Date.parse(t.at) - Date.parse(x.at)) < SAME_MS))
          .map((x) => x.key),
      );
      return [...own[i]!.filter((x) => !doubled.has(x.key)), ...theirs];
    });
    mails.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    await this.audit.record({
      actorId: p.id,
      actorType: 'admin',
      action: 'members.sent_viewed',
      targetType: 'panel_membership',
      targetId: members[0]!.id,
      panel: members[0]!.panel,
      ip,
      metadata: {
        who: q.who,
        memberships: members.length,
        mails: mails.length,
        surveys: surveys.flat().length,
      },
    });
    return {
      mails: mails.slice(0, MOST),
      surveys: surveys.flat().sort((a, b) => Date.parse(b.sentAt) - Date.parse(a.sentAt)),
      missing,
      more: mails.length > MOST,
      who: q.who,
      teen: members.some((m) => m.minor && m.parent),
    };
  }

  /**
   * Found by person, and by address where a mail names nobody (account, support). Many addresses share one masked form,
   * so those are compared in full. A parent's mails name the parent or one of their teens; the address tells which are theirs.
   */
  private async fromMadp(m: Membership, who: Who): Promise<SentMailRow[]> {
    const email = normaliseEmail(this.crypto.decrypt(who === 'parent' ? m.parent_email_enc : m.email_enc));
    const people =
      who === 'member'
        ? sql`select ${m.person}::uuid`
        : sql`select master_person_id from panel_membership where id = ${m.parent}
            union select pm.master_person_id from guardian g join guardian_teen gt on gt.guardian_id = g.id
              join panel_membership pm on pm.id = gt.teen_membership_id where g.panel_membership_id = ${m.parent}`;
    const cols = sql`o.id, o.source, o.subject, o.status, coalesce(o.sent_at, o.not_before) as at, o.to_enc, o.to_masked, o.master_person_id as person`;
    const { rows } = await this.db.execute<{
      id: string;
      source: string;
      subject: string;
      status: string;
      at: string;
      to_enc: string;
      to_masked: string | null;
      person: string | null;
    }>(sql`
      (select ${cols} from mail_outbox o where o.panel = ${m.panel} and o.source <> 'test' and o.master_person_id in (${people})
        order by o.created_at desc limit ${MOST * 5})
      union all
      (select ${cols} from mail_outbox o where o.panel = ${m.panel} and o.source <> 'test' and o.master_person_id is null
        and o.to_masked = ${maskEmail(email)} order by o.created_at desc limit ${NAMELESS})`);
    return rows.flatMap((r) => {
      const same = !!email && normaliseEmail(this.crypto.decrypt(r.to_enc || null)) === email;
      if (!same && (who === 'parent' || !r.person)) return [];
      return [
        {
          key: `madp:${r.id}`,
          panel: m.panel,
          via: 'madp' as const,
          kind: r.source,
          subject: previewText(r.subject),
          status: r.status,
          at: iso(r.at)!,
          to: r.to_masked,
          toParent: who === 'parent' || (m.minor && !same),
        },
      ];
    });
  }

  private async fromPanel(
    m: Membership,
    who: Who,
    actor: string,
    missing: SentView['missing'],
  ): Promise<SentMailRow[]> {
    // A parent without an account is known to the panel only through the teen, and a DEMO member not at all.
    if (m.data_mode !== 'live' || this.mode(m.panel) !== 'live' || !/^[0-9a-f]{24}$/i.test(m.source))
      return [];
    if (!this.panel.offers(m.panel, CAPABILITY)) {
      missing.push({ panel: m.panel, why: 'update' });
      return [];
    }
    try {
      const { items, to } = await this.panel.call<PanelList>(m.panel, actor, 'GET', R.memberMails(m.source), {
        who,
      });
      return items.map((x) => ({
        key: `panel:${m.id}:${x.id}:${who}`,
        panel: m.panel,
        via: 'panel' as const,
        kind: 'panel',
        subject: previewText(x.subject),
        status: x.ok ? 'panel_sent' : 'panel_failed',
        at: iso(x.at)!,
        to,
        toParent: who === 'parent',
      }));
    } catch (e) {
      // MADP's own mails still show; the dialog says which panel did not answer.
      this.log.warn(`${m.panel} did not list its mails: ${e instanceof Error ? e.message : 'unknown'}`);
      missing.push({ panel: m.panel, why: 'no_answer' });
      return [];
    }
  }

  private mode(panel: PanelCode) {
    return this.registry.get(panel).dataMode;
  }

  /** One mail, ready to show. */
  async open(key: string, p: Principal, ip: string | null): Promise<SentMailView> {
    const [via, id, mailId, who] = key.split(':') as ['madp' | 'panel', string, string?, Who?];
    const out = via === 'madp' ? await this.openMadp(id, p) : await this.openPanel(id, mailId!, who!, p);
    await this.audit.record({
      actorId: p.id,
      actorType: 'admin',
      action: 'members.mail_opened',
      targetType: via === 'madp' ? 'mail_outbox' : 'panel_membership',
      targetId: id,
      panel: out.panel as PanelCode,
      ip,
      metadata: via === 'madp' ? {} : { mailId, who },
    });
    return { ...out, key };
  }

  /** What a mail says can point to a member's health on a health panel. */
  private mayRead(panel: PanelCode, p: Principal) {
    if (!hasOn(p, panel, ['communications.read']))
      throw new ForbiddenException('Your role may not read mails of this panel');
    if (this.directory.sensitive(panel) && !hasOn(p, panel, ['health.sensitive.read']))
      throw new ForbiddenException(
        'Mails of this panel can speak of health. Your role needs health access to open them.',
      );
  }

  private async openMadp(id: string, p: Principal) {
    const [r] = (
      await this.db.execute<{
        panel: PanelCode;
        subject: string;
        to_masked: string | null;
        status: string;
        at: string;
        body_html: string;
        minor: boolean;
      }>(sql`
        select o.panel, o.subject, o.to_masked, o.status, coalesce(o.sent_at, o.not_before) as at, o.body_html,
          exists (select 1 from category_membership cm where cm.master_person_id = o.master_person_id and cm.is_minor) as minor
        from mail_outbox o where o.id = ${id}`)
    ).rows;
    if (!r) throw new NotFoundException('Mail not found');
    this.mayRead(r.panel, p);
    if (r.minor && !hasOn(p, r.panel, ['teen.read']))
      throw new ForbiddenException('Mails about teens need teen access');
    return {
      panel: r.panel,
      subject: previewText(r.subject),
      to: r.to_masked,
      at: iso(r.at)!,
      status: r.status,
      html: mailPreview(r.body_html),
    };
  }

  private async openPanel(membership: string, mailId: string, who: Who, p: Principal) {
    const [m] = await this.allowed({ member: membership, who }, p);
    this.mayRead(m!.panel, p);
    const r = await this.panel.call<PanelMail>(m!.panel, p.id, 'GET', R.memberMail(m!.source, mailId), {
      who,
    });
    return {
      panel: m!.panel,
      subject: previewText(r.subject),
      to: r.to,
      at: iso(r.at)!,
      status: r.ok ? 'panel_sent' : 'panel_failed',
      html: r.html === null ? null : mailPreview(r.html),
    };
  }

  /** Every Supply360 survey of this membership, with what its card on the Surveys page says and the mails about it. */
  private async surveys(m: Membership, who: Who): Promise<SentSurveyRow[]> {
    const of = who === 'parent' ? m.parent : m.id;
    if (!of) return [];
    const { rows } = await this.db.execute<{
      client: string;
      project: string;
      name: string | null;
      minutes: number | null;
      points: number | null;
      closes_at: string | null;
      sent_at: string;
      audience: SurveyAudience;
      card: string | null;
      panel_state: string | null;
      reached_at: string | null;
      next_push_at: string | null;
      push_error: string | null;
      live: boolean | null;
      mails: string[] | null;
    }>(sql`
      select distinct on (i.client_id, i.project_ref) i.client_id as client, i.project_ref as project, sp.name, coalesce(sp.minutes, c.loi_minutes) as minutes,
        coalesce(c.points, c.offered_points, sp.points) as points, c.closes_at, i.authorized_at as sent_at, ar.audience,
        c.id as card, c.panel_state, c.reached_at, c.next_push_at, c.push_error, sp.live,
        (select array_agg(d.mail_id order by d.created_at desc) from survey_delivery d join survey_invitation x on x.id = d.invitation_id
          where x.client_id = i.client_id and x.project_ref = i.project_ref and x.panel_membership_id = i.panel_membership_id and d.mail_id is not null) as mails
      from survey_invitation i join audience_reservation ar on ar.id = i.reservation_id
      left join survey_project sp on sp.client_id = i.client_id and sp.project_ref = i.project_ref
      left join survey_card c on c.client_id = i.client_id and c.project_ref = i.project_ref and c.panel_membership_id = i.panel_membership_id
      where i.panel_membership_id = ${of} order by i.client_id, i.project_ref, i.authorized_at desc`);
    return rows.map((r) => ({
      client: r.client,
      project: r.project,
      panel: m.panel,
      name: r.name,
      minutes: r.minutes,
      points: r.points,
      closesAt: iso(r.closes_at),
      sentAt: iso(r.sent_at)!,
      audience: r.audience,
      reached:
        r.audience === 'parents' || !r.card || !r.live
          ? 'none'
          : r.panel_state
            ? 'yes'
            : r.push_error
              ? 'problem'
              : r.next_push_at
                ? 'sending'
                : 'no',
      reachedAt: iso(r.reached_at),
      state: r.panel_state,
      error: r.push_error,
      mails: (r.mails ?? []).map((x) => `madp:${x}`),
    }));
  }
}
