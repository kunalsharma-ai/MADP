import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { and, eq, inArray, isNull, lte, sql } from 'drizzle-orm';
import type { ApiEnv } from '@madp/config';
import { handoffLabel } from '@madp/contracts';
import { API_ENV } from '../common/tokens.js';
import {
  supportAutomationSettings,
  supportDailyMetrics,
  supportEmailOutbox,
  supportJobs,
  supportMessages,
  supportTickets,
} from '../db/schema.js';
import { AuditService } from '../audit/audit.service.js';
import { SupportStore } from './support-store.js';
import { SupportEngine } from './support-engine.js';
import { SupportTickets } from './support-tickets.js';
import { SupportMailer } from './support-mailer.js';
import { SupportReports } from './support-reports.js';
import { LINK_CHECK_MS, SupportLinker } from './support-link.js';
import { Database } from '../db/database.js';
import { readMailControl } from '../engagement/mail-control.js';

const JOB_ATTEMPTS = 3;
const IST = 330 * 60_000;

interface Schedule {
  name: string;
  everyMs: number;
  run: (now: Date) => Promise<unknown>;
}

/**
 * Background work of the support module (spec 16.5), kept in Postgres so it runs once even with several API replicas:
 * jobs are claimed with SKIP LOCKED, and each schedule takes an advisory lock. No Redis or BullMQ is needed; the
 * queue survives a restart because it is a table. In tests nothing runs by itself: tests call `drain()` and the
 * `run*` methods.
 */
@Injectable()
export class SupportWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('SupportWorker');
  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  private stopped = false;
  private readonly lastRun = new Map<string, number>();
  private readonly schedules: Schedule[] = [
    { name: 'outbox', everyMs: 10_000, run: () => this.mailer.sendOutbox() },
    { name: 'inbox', everyMs: 60_000, run: () => this.runInbox() },
    { name: 'autoclose', everyMs: 15 * 60_000, run: (n) => this.runAutoClose(n) },
    { name: 'reminders', everyMs: 15 * 60_000, run: (n) => this.runReminders(n) },
    { name: 'sla', everyMs: 5 * 60_000, run: (n) => this.runSlaWatch(n) },
    { name: 'team-alerts', everyMs: 5 * 60_000, run: (n) => this.runTeamAlerts(n) },
    { name: 'pauses', everyMs: 60_000, run: (n) => this.runPauseExpiry(n) },
    { name: 'health', everyMs: 60_000, run: (n) => this.runHealthChecks(n) },
    { name: 'daily', everyMs: 5 * 60_000, run: (n) => this.runDailyMetrics(n) },
    { name: 'weekly', everyMs: 15 * 60_000, run: (n) => this.runWeeklyReport(n) },
    { name: 'retention', everyMs: 6 * 3_600_000, run: (n) => this.runRetention(n) },
    // each live panel's help desk link over the panel token (contract 1.8.0): no MADP_SUPPORT_* on the panel
    { name: 'link', everyMs: LINK_CHECK_MS, run: () => this.linker.runAll() },
  ];

  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly store: SupportStore,
    private readonly engine: SupportEngine,
    private readonly tickets: SupportTickets,
    private readonly mailer: SupportMailer,
    private readonly reports: SupportReports,
    private readonly audit: AuditService,
    private readonly linker: SupportLinker,
    private readonly database: Database,
  ) {}

  private get db() {
    return this.store.db;
  }

  onApplicationBootstrap() {
    if (this.env.NODE_ENV === 'test') return;
    this.tickets.kick = () => setImmediate(() => void this.tick());
    this.timer = setInterval(() => void this.tick(), 1_000);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    if (this.busy || this.stopped) return;
    this.busy = true;
    try {
      await this.drain();
      const now = Date.now();
      for (const s of this.schedules) {
        if (now - (this.lastRun.get(s.name) ?? 0) < s.everyMs) continue;
        this.lastRun.set(s.name, now);
        await this.once(s.name, () => s.run(new Date()));
      }
    } catch (e) {
      this.log.error(`Support worker: ${(e as Error).message}`);
    } finally {
      this.busy = false;
    }
  }

  /** Runs a schedule under a Postgres advisory lock, so two replicas never run it at the same time. */
  private async once(name: string, fn: () => Promise<unknown>) {
    const key = 4_206_742_100 + this.schedules.findIndex((s) => s.name === name);
    const client = await this.store.pool.connect();
    try {
      const got = await client.query<{ ok: boolean }>('select pg_try_advisory_lock($1) ok', [key]);
      if (!got.rows[0]?.ok) return;
      try {
        await fn();
      } catch (e) {
        this.log.warn(`Support schedule ${name}: ${(e as Error).message}`);
      } finally {
        await client.query('select pg_advisory_unlock($1)', [key]);
      }
    } finally {
      client.release();
    }
  }

  /** Runs every due job (one member message = one job). Returns how many ran. */
  async drain(max = 200): Promise<number> {
    let ran = 0;
    while (ran < max && !this.stopped) {
      const jobs = (
        await this.db.execute<{ id: number; kind: string; ticket_id: number; attempts: number }>(sql`
          update support_job j set state = 'running', attempts = j.attempts + 1, locked_until = now() + interval '2 minutes'
          where j.id in (
            select q.id from support_job q
            where q.state = 'queued' and q.run_at <= now()
              and not exists (select 1 from support_job r where r.ticket_id = q.ticket_id and r.state = 'running' and r.locked_until > now())
            order by q.run_at, q.id limit 10 for update skip locked)
          returning j.id, j.kind, j.ticket_id, j.attempts`)
      ).rows;
      if (!jobs.length) break;
      // One job per ticket at a time, so a ticket's messages are answered in order.
      const seen = new Set<number>();
      for (const j of jobs) {
        if (seen.has(Number(j.ticket_id))) {
          await this.db
            .update(supportJobs)
            .set({ state: 'queued', attempts: sql`${supportJobs.attempts} - 1` })
            .where(eq(supportJobs.id, Number(j.id)));
          continue;
        }
        seen.add(Number(j.ticket_id));
        await this.runJob(j);
        ran++;
      }
    }
    return ran;
  }

  private async runJob(j: { id: number; kind: string; ticket_id: number; attempts: number }) {
    const id = Number(j.id);
    try {
      const r = await this.engine.processTicket(Number(j.ticket_id), { followUp: j.kind === 'followup' });
      if (r === 'deferred') {
        const t = await this.engine.ticket(Number(j.ticket_id));
        const at =
          t?.lockedUntil && t.lockedUntil > new Date()
            ? new Date(t.lockedUntil.getTime() + 5_000)
            : new Date(Date.now() + 30_000);
        await this.db
          .update(supportJobs)
          .set({ state: 'queued', runAt: at, attempts: 0, lockedUntil: null })
          .where(eq(supportJobs.id, id));
        return;
      }
      await this.db
        .update(supportJobs)
        .set({ state: 'done', lockedUntil: null })
        .where(eq(supportJobs.id, id));
    } catch (e) {
      const msg = (e as Error).message.slice(0, 250);
      if (Number(j.attempts) >= JOB_ATTEMPTS) {
        await this.db
          .update(supportJobs)
          .set({ state: 'failed', lastError: msg, lockedUntil: null })
          .where(eq(supportJobs.id, id));
        this.log.error(JSON.stringify({ ticketId: Number(j.ticket_id), step: 'engine_failed', err: msg }));
        const t = await this.engine.ticket(Number(j.ticket_id));
        if (t) await this.engine.handOver(t, 'ENGINE_ERROR');
      } else {
        const backoff = 2_000 * 2 ** (Number(j.attempts) - 1);
        await this.db
          .update(supportJobs)
          .set({ state: 'queued', lastError: msg, lockedUntil: null, runAt: new Date(Date.now() + backoff) })
          .where(eq(supportJobs.id, id));
      }
    }
  }

  async runInbox() {
    return this.mailer.pollInboxes(async (ticketId, text) => {
      const t = await this.engine.ticket(ticketId);
      if (!t) return;
      try {
        await this.tickets.memberMessage(t.panel, t.ticketNo, t.memberId, text, null);
      } catch {
        // A reply to a closed ticket: ignored (the member is told to start a new one in the ticket box).
      }
    });
  }

  /** 72 hours of silence after an automatic reply: solved, with a short closing message (spec 6.10). */
  async runAutoClose(now = new Date()) {
    const cfg = await this.store.config();
    const cutoff = new Date(now.getTime() - cfg.autoCloseHours * 3_600_000);
    const due = await this.db
      .select()
      .from(supportTickets)
      .where(
        and(
          eq(supportTickets.automationMode, 'AUTO'),
          inArray(supportTickets.status, ['AUTO_REPLIED', 'AWAITING_MEMBER']),
          lte(supportTickets.lastReplyAt, cutoff),
          sql`${supportTickets.lastMemberAt} <= ${supportTickets.lastReplyAt}`,
        ),
      )
      .limit(500);
    let closed = 0;
    for (const t of due) {
      const r = await this.engine.sendTemplate(t, 'TPL-CLOSING', null, { status: 'RESOLVED_AUTO' });
      if (r === 'sent') closed++;
    }
    return closed;
  }

  /** One gentle reminder 48 hours after we asked the member something and heard nothing. */
  async runReminders(now = new Date()) {
    const cfg = await this.store.config();
    const cutoff = new Date(now.getTime() - cfg.reminderHours * 3_600_000);
    const due = await this.db
      .select()
      .from(supportTickets)
      .where(
        and(
          eq(supportTickets.automationMode, 'AUTO'),
          eq(supportTickets.status, 'AWAITING_MEMBER'),
          lte(supportTickets.lastReplyAt, cutoff),
          sql`${supportTickets.lastMemberAt} <= ${supportTickets.lastReplyAt}`,
          sql`not ('reminded' = any(${supportTickets.tags}))`,
        ),
      )
      .limit(500);
    let sent = 0;
    for (const t of due) {
      await this.db
        .update(supportTickets)
        .set({
          tags: sql`array(select distinct unnest(${supportTickets.tags} || array['reminded']::text[]))`,
        })
        .where(eq(supportTickets.id, t.id));
      const r = await this.engine.sendTemplate({ ...t }, 'TPL-REMINDER', null, { status: 'AWAITING_MEMBER' });
      if (r === 'sent') sent++;
    }
    return sent;
  }

  /** Marks SLA breaches red and tells the support lead (spec 16.5, 17.4). */
  async runSlaWatch(now = new Date()) {
    const breached = await this.db
      .update(supportTickets)
      .set({ slaBreachedAt: now })
      .where(
        and(
          eq(supportTickets.automationMode, 'HUMAN'),
          inArray(supportTickets.status, ['ESCALATED', 'REOPENED']),
          isNull(supportTickets.slaBreachedAt),
          lte(supportTickets.slaDueAt, now),
        ),
      )
      .returning({ no: supportTickets.ticketNo, panel: supportTickets.panel });
    if (breached.length)
      await this.mailer.alert(
        `${breached.length} ticket(s) past the SLA`,
        `These tickets are waiting longer than promised:\n\n${breached.map((b) => `${b.no} (${b.panel.toUpperCase()})`).join('\n')}\n\nOpen MADP → Support → Automated inbox.`,
      );
    return breached.length;
  }

  /**
   * Tells the support team about new tickets and about tickets automation handed to a person (Kunal, 9 Dec 2026).
   * The header bell and alert rules show them in MADP at once; this adds an e-mail to the alert addresses in Support
   * settings, but only for brands whose Sending control switches (master and brand) are on, and only when SMTP is set.
   * Ticket numbers, panel, category and the hand-over reason only, never the member's words (MHO is health data).
   * A ticket is looked at once: new tickets by id, hand-overs by the `team_alerted` tag, whether or not a mail went,
   * so switching sending on later does not send a pile of old tickets. Returns how many tickets were in the mail.
   */
  async runTeamAlerts(now = new Date()) {
    const mark = (await this.store.setting<{ lastId: number; since: string }>('team_alert_mark')).value;
    const [{ max }] = (
      await this.db.execute<{ max: number | null }>(sql`select max(id)::int as max from support_ticket`)
    ).rows as [{ max: number | null }];
    if (!mark) {
      // first run: start from now, nothing old is mailed
      await this.store.saveSetting('team_alert_mark', { lastId: max ?? 0, since: now.toISOString() }, null);
      return 0;
    }
    const fresh = await this.db
      .select({
        id: supportTickets.id,
        no: supportTickets.ticketNo,
        panel: supportTickets.panel,
        category: supportTickets.category,
        mode: supportTickets.automationMode,
        reason: supportTickets.handoffReason,
      })
      .from(supportTickets)
      .where(and(sql`${supportTickets.id} > ${mark.lastId}`, eq(supportTickets.dataMode, 'live')))
      .orderBy(supportTickets.id)
      .limit(200);
    const handed = await this.db
      .update(supportTickets)
      .set({
        tags: sql`array(select distinct unnest(${supportTickets.tags} || array['team_alerted']::text[]))`,
      })
      .where(
        and(
          eq(supportTickets.automationMode, 'HUMAN'),
          inArray(supportTickets.status, ['ESCALATED', 'REOPENED']),
          eq(supportTickets.dataMode, 'live'),
          sql`not ('team_alerted' = any(${supportTickets.tags}))`,
          sql`${supportTickets.updatedAt} >= ${mark.since}::timestamptz`,
        ),
      )
      .returning({
        id: supportTickets.id,
        no: supportTickets.ticketNo,
        panel: supportTickets.panel,
        category: supportTickets.category,
        reason: supportTickets.handoffReason,
      });
    const lastId = fresh.length ? fresh[fresh.length - 1]!.id : Math.max(mark.lastId, max ?? 0);
    if (lastId !== mark.lastId) await this.store.saveSetting('team_alert_mark', { ...mark, lastId }, null);
    const control = await readMailControl(this.database);
    const handedIds = new Set(handed.map((h) => h.id));
    const newOnes = fresh.filter((t) => control.isLive(t.panel) && !handedIds.has(t.id));
    const handOvers = handed.filter((t) => control.isLive(t.panel));
    const n = newOnes.length + handOvers.length;
    if (!n) return 0;
    const line = (t: { no: string; panel: string; category: string }) =>
      `${t.no} (${t.panel.toUpperCase()}) ${t.category}`;
    const text = [
      ...(handOvers.length
        ? [
            'Needs a person (automation handed these over):',
            ...handOvers.map((t) => `- ${line(t)}: ${handoffLabel(t.reason)}`),
            '',
          ]
        : []),
      ...(newOnes.length
        ? [
            'New tickets (automation is working on them; you will hear again if it hands one over):',
            ...newOnes.map((t) => `- ${line(t)}${t.mode === 'HUMAN' ? `: ${handoffLabel(t.reason)}` : ''}`),
            '',
          ]
        : []),
      'Open MADP → Ticket desk → Needs a person to reply. The member’s words are only in MADP, not in this e-mail.',
    ].join('\n');
    const sent = await this.mailer.alert(
      handOvers.length ? `${handOvers.length} ticket(s) need a person` : `${newOnes.length} new ticket(s)`,
      text,
    );
    return sent ? n : 0;
  }

  /** Writes an audit entry when a timed pause ends (the switch is already ON again by its date). */
  async runPauseExpiry(now = new Date()) {
    const ended = await this.db
      .update(supportAutomationSettings)
      .set({ pauseEndLogged: true })
      .where(
        and(
          eq(supportAutomationSettings.pauseEndLogged, false),
          lte(supportAutomationSettings.pausedUntil, now),
        ),
      )
      .returning();
    for (const r of ended) {
      await this.audit.record({
        actorId: null,
        actorType: 'system',
        panel: r.panel || null,
        action: 'support.switch.pause_ended',
        targetType: 'support_switch',
        targetId: `${r.scope}:${r.panel}:${r.intentCode}`,
        metadata: { pausedUntil: r.pausedUntil },
      });
    }
    if (ended.length) this.store.clearCache();
    return ended.length;
  }

  /** Queue backlog, hand-over spikes, failed e-mails and the auto-credit total (spec 17.4). */
  async runHealthChecks(now = new Date()) {
    const alerts: string[] = [];
    const [q] = (
      await this.db.execute<{ waiting: number; oldest: number | null }>(sql`
        select count(*)::int waiting, extract(epoch from now() - min(run_at))::int oldest from support_job where state = 'queued' and run_at <= now()`)
    ).rows;
    if (q && (q.waiting > 50 || (q.oldest ?? 0) > 120))
      alerts.push(`Queue backlog: ${q.waiting} jobs waiting, the oldest for ${q.oldest} s.`);
    const [spike] = (
      await this.db.execute<{ n: number }>(sql`
        select count(*)::int n from support_ticket where handoff_reason in ('ENGINE_ERROR','TEMPLATE_ERROR','PANEL_API_DOWN')
          and updated_at > ${new Date(now.getTime() - 15 * 60_000).toISOString()}::timestamptz`)
    ).rows;
    if (spike && spike.n > 5)
      alerts.push(`Hand-over spike: ${spike.n} engine, template or panel failures in 15 minutes.`);
    const failedMail = await this.db
      .update(supportEmailOutbox)
      .set({ status: 'FAILED_ALERTED' })
      .where(eq(supportEmailOutbox.status, 'FAILED'))
      .returning({ id: supportEmailOutbox.id });
    if (failedMail.length) alerts.push(`${failedMail.length} e-mail(s) could not be sent after 5 tries.`);
    // A crashed send: back to the queue.
    await this.db
      .update(supportEmailOutbox)
      .set({ status: 'PENDING' })
      .where(
        and(
          eq(supportEmailOutbox.status, 'SENDING'),
          lte(supportEmailOutbox.nextAttemptAt, new Date(now.getTime() - 5 * 60_000)),
        ),
      );
    // Auto-credit total at 80 % of the daily cap: once a day per action and panel.
    for (const panel of this.store.panels.codes()) {
      for (const code of ['CREDIT_POINTS', 'CREDIT_BONUS']) {
        const limit = await this.engine.limitFor(code, panel);
        if (!limit?.dailyTotalValue) continue;
        const today = await this.engine.creditedToday(panel, code);
        const day = new Date(now.getTime() + IST).toISOString().slice(0, 10);
        const k = `alert80.${panel}.${code}.${day}`;
        if (today >= limit.dailyTotalValue * 0.8 && !(await this.store.setting(k)).value) {
          await this.store.saveSetting(k, { at: now.toISOString() }, null);
          alerts.push(
            `${panel.toUpperCase()}: ${code} reached ${today} of the ${limit.dailyTotalValue} daily limit (80 %).`,
          );
        }
      }
    }
    if (alerts.length) await this.mailer.alert('Support health', alerts.join('\n'));
    return alerts;
  }

  /** At 00:30 IST: yesterday's measures per panel (spec 16.5). */
  async runDailyMetrics(now = new Date()) {
    const local = new Date(now.getTime() + IST);
    if (local.getUTCHours() === 0 && local.getUTCMinutes() < 30) return 0;
    const day = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - 1));
    const from = new Date(day.getTime() - IST);
    const to = new Date(from.getTime() + 86_400_000);
    const dayStr = day.toISOString().slice(0, 10);
    let stored = 0;
    for (const panel of this.store.panels.codes()) {
      for (const mode of ['live', 'demo'] as const) {
        const exists = await this.db.query.supportDailyMetrics.findFirst({
          where: and(
            eq(supportDailyMetrics.day, dayStr),
            eq(supportDailyMetrics.panel, panel),
            eq(supportDailyMetrics.dataMode, mode),
          ),
        });
        if (exists) continue;
        const m = await this.reports.metrics({ from, to, panel, mode });
        await this.db
          .insert(supportDailyMetrics)
          .values({ day: dayStr, panel, dataMode: mode, data: { totals: m.totals, measures: m.measures } })
          .onConflictDoNothing();
        stored++;
      }
    }
    return stored;
  }

  /** Monday 09:00 IST: the unmatched report to the leads (spec 9.1). */
  async runWeeklyReport(now = new Date()) {
    const local = new Date(now.getTime() + IST);
    if (local.getUTCDay() !== 1 || local.getUTCHours() < 9) return false;
    const week = local.toISOString().slice(0, 10);
    if ((await this.store.setting('weekly.sent')).value === week) return false;
    await this.store.saveSetting('weekly.sent', week, null);
    const p = { from: new Date(now.getTime() - 7 * 86_400_000), to: now };
    const u = await this.reports.unmatched(p, 15);
    const m = await this.reports.metrics(p);
    const text = [
      `Automated support, last 7 days (live tickets only).`,
      ``,
      `Tickets: ${m.totals.total}. Solved automatically: ${m.measures.autoResolutionRate ?? '-'} % (target 90 %). Unmatched: ${m.measures.unmatchedRate ?? '-'} % (target under 5 %).`,
      ``,
      `Most common words in unmatched tickets: ${u.words.map((w) => `${w.term} (${w.count})`).join(', ') || 'none'}`,
      `Most common phrases: ${u.phrases.map((w) => `${w.term} (${w.count})`).join(', ') || 'none'}`,
      `Why tickets went to a person: ${u.handoffReasons.map((r) => `${r.reason} (${r.n})`).join(', ') || 'none'}`,
      `Most "No, this didn't help": ${u.mostNo.map((r) => `${r.intent} (${r.no})`).join(', ') || 'none'}`,
      ``,
      `Review them in MADP → Support → Unmatched review.`,
    ].join('\n');
    await this.mailer.alert('Weekly unmatched report', text);
    return true;
  }

  /** Tickets older than 24 months are anonymised (spec 12): no e-mail, name or message text is kept. */
  async runRetention(now = new Date()) {
    const cutoff = new Date(now.getTime() - 730 * 86_400_000);
    const old = await this.db
      .update(supportTickets)
      .set({
        memberEmailEnc: '',
        memberEmailMasked: '****',
        memberFirstName: null,
        lastSnapshot: null,
        anonymisedAt: now,
      })
      .where(and(lte(supportTickets.createdAt, cutoff), isNull(supportTickets.anonymisedAt)))
      .returning({ id: supportTickets.id });
    if (old.length) {
      const ids = old.map((o) => o.id);
      await this.db
        .update(supportMessages)
        .set({ body: '[removed after 24 months]', attachmentId: null })
        .where(inArray(supportMessages.ticketId, ids));
      await this.db.execute(
        sql`delete from support_attachment where ticket_id in (${sql.join(
          ids.map((i) => sql`${i}`),
          sql`, `,
        )})`,
      );
      await this.db
        .update(supportEmailOutbox)
        .set({ toEnc: '', body: '' })
        .where(inArray(supportEmailOutbox.ticketId, ids));
    }
    await this.db.execute(
      sql`delete from support_intake_nonce where seen_at < now() - interval '15 minutes'`,
    );
    await this.db.execute(sql`delete from support_idempotency where created_at < now() - interval '7 days'`);
    await this.db.execute(
      sql`delete from support_job where state in ('done','cancelled') and created_at < now() - interval '30 days'`,
    );
    return old.length;
  }
}
