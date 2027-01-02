import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import {
  CONNECT_INVITE_BATCH,
  CONNECT_INVITE_GAP_DAYS,
  CONNECT_INVITE_MAX,
  PANEL_INVITE_RESULTS,
  PanelInviteAnswer,
  type ConnectInvite,
  type ConnectInviteResult,
  type ConnectInviteSkip,
  type ConnectInviteView,
  type DataMode,
  type PanelCode,
  type ParentAutoOptions,
  type ParentAutoState,
  type ParentAutoUpdate,
} from '@madp/contracts';
import { AuditService } from '../audit/audit.service.js';
import { ConnectorRegistry } from '../connectors/connector-registry.js';
import { FieldCrypto } from '../crypto/field-crypto.js';
import { Database } from '../db/database.js';
import { EngagementService } from '../engagement/engagement.service.js';
import { optedOut } from '../engagement/gate.js';
import { parentAutoOptions, parentAutoSince } from '../engagement/mail-control.js';
import { MailSender } from '../engagement/mail-sender.js';
import { nextSendTime } from '../engagement/schedule.js';
import { isMember } from '../family/parent-join.js';
import { PanelAdminService } from '../panel-admin/panel-admin.service.js';
import { PanelDirectory } from '../panels/panel-directory.js';
import { messageOf } from './connect.service.js';

/** Who asks, in the panels' own audit logs: MADP itself. */
const ACTOR = '00000000-0000-0000-0000-000000000005';
const CAPABILITY = 'admin.connect.guardian_asks' as const;
const AUTO_REASON = 'SampConnect question to a new parent, sent by itself';
const HAND_REASON = 'SampConnect question to a parent';
const DAY = 86_400_000;
/** Teens per call: small enough to be mailed well inside the gateway's minute. */
const SEND_AT_ONCE = 20;
const CHECK_AT_ONCE = 50;
/** A press stops starting new calls after this long; the rest is `left`. */
const TIME_MS = 40_000;
const arr = (xs: readonly string[]) => `{${xs.map((x) => `"${x.replace(/["\\]/g, '')}"`).join(',')}}`;
const iso = (d: string | Date | null) => (d ? new Date(d).toISOString() : null);

type Actor = { id: string; ip: string | null };
type PanelResult = (typeof PANEL_INVITE_RESULTS)[number];
const WHY: Partial<Record<PanelResult, ConnectInviteSkip>> = {
  yes: 'answered',
  no: 'answered',
  limit: 'limit',
  wait: 'too_soon',
  closed: 'closed',
  no_permission: 'no_permission',
  no_parent: 'no_parent',
  unknown: 'unknown',
  failed: 'failed',
};
type Row = Record<string, unknown> & {
  id: string;
  guardian: string;
  panel: PanelCode;
  data_mode: DataMode;
  person: string;
  member_id: string;
  first: string | null;
  last: string | null;
  p_first: string | null;
  p_last: string | null;
  p_email: string | null;
  country: string | null;
  timezone: string | null;
  permission_at: string | null;
  asked_at: string | null;
  asks: number;
  member: boolean;
  opted_out: boolean;
};

/**
 * Asks the parents of teens about SampConnect: once by hand for those who gave their permission before, and by itself for
 * new ones (Kunal, 2 Jan 2027). The panel sends the mail from its own server and keeps the link, so nobody at MADP can
 * answer for a parent; MADP still follows its own sending switches and writes each mail to the Queue and log.
 */
@Injectable()
export class ConnectParentInvites {
  private readonly log = new Logger('ConnectParents');

  constructor(
    private readonly database: Database,
    private readonly crypto: FieldCrypto,
    private readonly registry: ConnectorRegistry,
    private readonly panel: PanelAdminService,
    private readonly mail: MailSender,
    private readonly engagement: EngagementService,
    private readonly names: PanelDirectory,
    private readonly audit: AuditService,
  ) {}

  private get db() {
    return this.database.db;
  }
  private dataMode(): DataMode {
    return this.registry.all().some((s) => s.dataMode === 'live') ? 'live' : 'demo';
  }
  private mode(panel: PanelCode): DataMode {
    return this.registry.get(panel).dataMode;
  }
  private supported(panel: PanelCode) {
    return this.mode(panel) === 'demo' || this.panel.offers(panel, CAPABILITY);
  }

  /** Teens with an active permission whose parent has not said yes or no about SampConnect, longest waiting first. */
  private async open(panels: PanelCode[]): Promise<Row[]> {
    const mode = this.dataMode();
    const list = panels.filter((p) => this.mode(p) === mode);
    const { rows } = await this.db.execute<Row>(sql`
      select tm.id, g.id as guardian, g.panel, g.data_mode, tm.master_person_id as person, ti.source_member_id as member_id,
        ti.first_name_enc as first, ti.last_name_enc as last, si.first_name_enc as p_first, si.last_name_enc as p_last, si.email_enc as p_email,
        coalesce(si.country, ti.country) as country, si.timezone, gt.permission_at, gt.connect_asks as asks,
        greatest(gt.connect_asked_at, a.asked_at) as asked_at, ${isMember} as member, ${optedOut(this.mail.clock())} as opted_out
      from guardian_teen gt join guardian g on g.id = gt.guardian_id and g.active
      join panel_membership pm on pm.id = g.panel_membership_id join source_identity si on si.id = pm.source_identity_id
      join panel_membership tm on tm.id = gt.teen_membership_id and tm.status = 'active' join source_identity ti on ti.id = tm.source_identity_id
      left join connect_answer a on a.data_mode = g.data_mode and a.panel = g.panel and a.member_id = ti.source_member_id
      where gt.active and g.data_mode = ${mode} and g.panel = any(${arr(list)}::text[])
        and a.guardian_declined_at is null and (a.guardian_consent_at is null or a.asked_at > a.guardian_consent_at)
      order by gt.connect_asks, gt.permission_at nulls first, tm.id limit 20000`);
    return rows;
  }

  async view(pii: boolean): Promise<ConnectInviteView> {
    const panels = this.names.all().map((p) => p.code);
    const rows = await this.open(panels);
    const { rows: read } = await this.db.execute<{ panel: string; data_mode: string; at: string | null }>(
      sql`select panel, data_mode, last_success_at as at from sync_checkpoint where stream = 'parents'`,
    );
    const name = (...x: (string | null)[]) =>
      x
        .map((v) => this.crypto.decrypt(v))
        .filter(Boolean)
        .join(' ') || null;
    return {
      dataMode: this.dataMode(),
      namesShown: pii,
      panels: panels.map((panel) => ({
        panel,
        supported: this.supported(panel),
        lastRefreshAt: iso(
          read.find((r) => r.panel === panel && r.data_mode === this.mode(panel))?.at ?? null,
        ),
        error: null,
      })),
      auto: await this.autoStates(panels, rows),
      items: rows.map((r) => ({
        id: r.id,
        personId: r.person,
        panel: r.panel,
        teen: pii ? name(r.first, r.last) : null,
        parent: pii ? name(r.p_first, r.p_last) : null,
        email: pii ? this.crypto.decrypt(r.p_email) : null,
        country: r.country,
        permissionAt: iso(r.permission_at),
        state: r.asked_at ? 'waiting' : 'not_asked',
        askedAt: iso(r.asked_at),
        member: r.member,
      })),
    };
  }

  /** Whether this parent is due by the automation's own options. Its panel keeps the hard limits. */
  private due(r: Row, o: ParentAutoOptions & { since: Date }, now: Date) {
    const given = r.permission_at ? new Date(r.permission_at) : null;
    return (
      !!given &&
      given >= o.since &&
      given.getTime() <= now.getTime() - o.afterDays * DAY &&
      r.asks < o.times &&
      (!r.asked_at || new Date(r.asked_at).getTime() <= now.getTime() - o.gapDays * DAY) &&
      (!o.countries.length || o.countries.includes(r.country?.toLowerCase() ?? 'none'))
    );
  }

  /** Checks (dry run) or has the panels mail these parents. Without an actor it is the automation of one panel. */
  async ask(
    b: ConnectInvite,
    actor: Actor | null,
    auto?: ParentAutoOptions & { since: Date },
  ): Promise<ConnectInviteResult> {
    const now = this.mail.clock();
    const started = Date.now();
    const panels = this.names
      .all()
      .map((p) => p.code)
      .filter((p) => !b.panel || p === b.panel);
    const ids = b.ids ? new Set(b.ids) : null;
    const ctl = await this.mail.control();
    const out: ConnectInviteResult = { dryRun: b.dryRun, asked: 0, left: 0, skipped: {}, samples: [] };
    const skip = (why: ConnectInviteSkip, n = 1) => void (out.skipped[why] = (out.skipped[why] ?? 0) + n);
    const rows = (await this.open(panels)).filter(
      (r) =>
        (!ids || ids.has(r.id)) &&
        (!b.countries || b.countries.includes(r.country?.toLowerCase() ?? 'none')) &&
        (!b.state || (r.asked_at ? 'waiting' : 'not_asked') === b.state) &&
        (!auto || this.due(r, auto, now)),
    );
    if (ids) skip('answered', ids.size - rows.length);
    if (!out.skipped.answered) delete out.skipped.answered;
    for (const panel of panels) {
      const mine = rows.filter((r) => r.panel === panel);
      if (!mine.length) continue;
      if (this.mode(panel) === 'demo') {
        skip('demo', mine.length);
        continue;
      }
      if (!this.supported(panel)) {
        skip('panel_old', mine.length);
        continue;
      }
      const policy = await this.engagement.policy(panel);
      const todo = mine.filter((r) => {
        if (r.asks >= CONNECT_INVITE_MAX) skip('limit');
        else if (r.asked_at && new Date(r.asked_at).getTime() > now.getTime() - CONNECT_INVITE_GAP_DAYS * DAY)
          skip('too_soon');
        else if (r.opted_out) skip('opted_out');
        // The panel mails at once, so the automation itself keeps the quiet hours: those parents wait for a later run.
        else if (auto && nextSendTime(now, r.timezone, policy.quietStartHour, policy.quietEndHour) > now)
          out.left++;
        else return true;
        return false;
      });
      if (!ctl.isLive(panel) && !b.dryRun) {
        skip('sending_off', todo.length);
        continue;
      }
      const size = b.dryRun ? CHECK_AT_ONCE : SEND_AT_ONCE;
      for (let k = 0; k < todo.length; k += size) {
        const room = b.dryRun ? size : Math.min(size, CONNECT_INVITE_BATCH - out.asked);
        if (room <= 0 || Date.now() - started > TIME_MS) {
          out.left += todo.length - k;
          break;
        }
        // The last call before the limit is a smaller one; what it leaves over counts as left.
        const part = todo.slice(k, k + room);
        out.left += Math.min(size, todo.length - k) - part.length;
        let answer;
        try {
          answer = PanelInviteAnswer.parse(
            await this.panel.call(panel, actor?.id ?? ACTOR, 'POST', R.connectGuardianMails, undefined, {
              members: part.map((r) => r.member_id),
              dryRun: b.dryRun,
              reason: b.reason ?? 'Check who can be asked',
            }),
          );
        } catch (e) {
          // The call may have mailed some of them; the panel's own week between mails keeps those from a second one.
          this.log.warn(`${panel}: parents not asked: ${messageOf(e)}`);
          skip('panel_error', todo.length - k);
          break;
        }
        if (answer.sample && !out.samples.some((s) => s.panel === panel))
          out.samples.push({ panel, ...answer.sample });
        const got = new Map(answer.items.map((i) => [i.id, i.result]));
        for (const r of part) {
          const result = got.get(r.member_id) ?? 'unknown';
          const why = WHY[result];
          if (why) skip(why);
          else if (b.dryRun && !ctl.isLive(panel)) skip('sending_off');
          else out.asked++;
          if (!b.dryRun && (result === 'sent' || result === 'failed')) await this.keep(r, result, now, actor);
        }
      }
    }
    if (actor || (out.asked > 0 && !b.dryRun))
      await this.audit.record({
        actorId: actor?.id ?? null,
        actorType: actor ? 'admin' : 'system',
        action: b.dryRun ? 'connect.access.invite_check' : 'connect.access.invite',
        targetType: 'connect_access',
        targetId: panels.join(','),
        reason: b.reason ?? null,
        metadata: {
          asked: out.asked,
          left: out.left,
          skipped: out.skipped,
          ...(ids ? { picked: ids.size } : {}),
          ...(b.countries ? { countries: b.countries } : {}),
          ...(b.state ? { state: b.state } : {}),
        },
        ip: actor?.ip ?? null,
      });
    return out;
  }

  private async keep(r: Row, result: 'sent' | 'failed', now: Date, actor: Actor | null) {
    if (result === 'sent')
      await this.db.execute(sql`
        update guardian_teen set connect_asks = connect_asks + 1, connect_asked_at = ${now}, updated_at = now()
        where guardian_id = ${r.guardian} and teen_membership_id = ${r.id}`);
    await this.mail.recordPanelMail({
      dataMode: r.data_mode,
      panel: r.panel,
      to: this.crypto.decrypt(r.p_email),
      subject: 'SampConnect: question to the parent',
      ok: result === 'sent',
      error: result === 'failed' ? 'The panel’s mail service did not take it' : null,
      reason: actor ? HAND_REASON : AUTO_REASON,
      actor: actor ?? { id: null, ip: null, system: true },
    });
  }

  /** The hourly run, on panels whose own switch, panel switch and master switch are on. */
  async askNew(): Promise<number> {
    const ctl = await this.mail.control();
    let asked = 0;
    for (const { code } of this.names.all()) {
      const row = ctl.connectAuto(code);
      const since = parentAutoSince(row);
      if (!since || !ctl.isLive(code)) continue;
      const r = await this.ask({ panel: code, dryRun: false, reason: 'New parents, asked by itself' }, null, {
        ...parentAutoOptions(row),
        since,
      });
      asked += r.asked;
    }
    return asked;
  }

  async setAuto(b: ParentAutoUpdate, actor: Actor) {
    if (!this.names.get(b.panel)) throw new NotFoundException('Unknown panel');
    const options = b.options ?? parentAutoOptions((await this.mail.control()).connectAuto(b.panel));
    return this.mail.setParentAuto(b.panel, { live: b.live, options }, b.reason, actor, 'connect');
  }

  private async autoStates(panels: PanelCode[], rows: Row[]): Promise<ParentAutoState[]> {
    const ctl = await this.mail.control();
    const now = this.mail.clock();
    const { rows: sent } = await this.db.execute<{ panel: string; n: number }>(sql`
      select panel, count(*)::int as n from mail_outbox where reason = ${AUTO_REASON} and status = 'panel_sent' group by 1`);
    return panels.map((panel) => {
      const a = ctl.connectAuto(panel);
      const since = parentAutoSince(a);
      const options = parentAutoOptions(a);
      return {
        panel,
        live: a.live,
        since: iso(since),
        reason: a.reason,
        options,
        due: since
          ? rows.filter((r) => r.panel === panel && !r.opted_out && this.due(r, { ...options, since }, now))
              .length
          : 0,
        asked: sent.find((r) => r.panel === panel)?.n ?? 0,
        sending: ctl.isLive(panel),
      };
    });
  }
}
