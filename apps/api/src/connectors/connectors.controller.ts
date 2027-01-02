import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { tokenExpiry } from './token-expiry.js';
import { and, count, desc, eq, lt, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { PANELS, PanelCode, isBuiltInPanel } from '@madp/contracts';
import { PanelDirectory } from '../panels/panel-directory.js';
import type { Request } from 'express';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { Database } from '../db/database.js';
import {
  deadLetters,
  importJobs,
  panelMemberships,
  sourceIdentities,
  sourceQuestionMappings,
  syncCheckpoints,
} from '../db/schema.js';
import { Mongo } from '../mongo/mongo.js';
import { MEMBER_NOT_SYNCED, type ImportCounts } from '../ingestion/ingestion.service.js';
import { ConnectorRegistry } from './connector-registry.js';
import { IngestionService } from '../ingestion/ingestion.service.js';
import { SyncScheduler } from '../ingestion/sync-scheduler.js';
import { AuditService } from '../audit/audit.service.js';

const JobsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  /** Older than this time (load more). */
  before: z.string().datetime({ offset: true }).optional(),
  panel: PanelCode.optional(),
});

@Controller()
export class ConnectorsController {
  constructor(
    private readonly registry: ConnectorRegistry,
    private readonly ingestion: IngestionService,
    private readonly database: Database,
    private readonly audit: AuditService,
    private readonly mongo: Mongo,
    private readonly scheduler: SyncScheduler,
    private readonly panels: PanelDirectory,
  ) {}

  /** Proposed Supply360-facing health endpoint (spec section 12): no panel data, only status. */
  @RequirePermissions('connectors.read')
  @Get('integrations/health')
  async health() {
    const checks = await Promise.all(this.registry.all().map((s) => s.connector.health()));
    return { checkedAt: new Date().toISOString(), panels: checks };
  }

  @RequirePermissions('connectors.read')
  @Get('connectors')
  async list() {
    const db = this.database.db;
    return Promise.all(
      this.registry.all().map(async (slot) => {
        const [health, lastJob, checkpoint, lastSync] = await Promise.all([
          slot.connector.health(),
          db.query.importJobs.findFirst({
            where: eq(importJobs.panel, slot.panel),
            orderBy: [desc(importJobs.createdAt)],
          }),
          db.query.syncCheckpoints.findFirst({
            where: (c, { and, eq }) =>
              and(eq(c.panel, slot.panel), eq(c.dataMode, slot.dataMode), eq(c.stream, 'respondents')),
          }),
          db.query.importJobs.findFirst({
            where: and(
              eq(importJobs.panel, slot.panel),
              eq(importJobs.dataMode, slot.dataMode),
              eq(importJobs.kind, 'sync'),
              eq(importJobs.status, 'succeeded'),
            ),
            orderBy: [desc(importJobs.createdAt)],
          }),
        ]);
        // The last full import or the last automatic sync, whichever is newer: a panel that only syncs changes
        // still shows when it last succeeded.
        const lastSuccessAt =
          [checkpoint?.lastSuccessAt, lastSync?.finishedAt]
            .filter((d): d is Date => d instanceof Date)
            .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
        return {
          panel: slot.panel,
          name: this.panels.name(slot.panel),
          shortName: this.panels.shortName(slot.panel),
          sensitive: this.panels.sensitive(slot.panel),
          sourceRepository: isBuiltInPanel(slot.panel) ? PANELS[slot.panel].sourceRepository : null,
          dataMode: slot.dataMode,
          reason: slot.reason,
          health,
          capabilities: slot.connector.capabilities(),
          lastJob: lastJob ?? null,
          lastSuccessAt,
          pendingCursor: checkpoint?.cursor ?? null,
        };
      }),
    );
  }

  @RequirePermissions('connectors.read')
  @Get('imports')
  async jobs(@Query(new ZodPipe(JobsQuery)) q: z.infer<typeof JobsQuery>) {
    const conds = [
      q.panel ? eq(importJobs.panel, q.panel) : undefined,
      q.before ? lt(importJobs.createdAt, new Date(q.before)) : undefined,
    ].filter((c) => c !== undefined);
    return this.database.db
      .select()
      .from(importJobs)
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(importJobs.createdAt))
      .limit(q.limit);
  }

  /**
   * Panels whose last three saved runs (syncs or imports, not test runs) all failed, for the header alert and the
   * dashboard. Rule-based: three failures in a row, nothing else. Each item says how many in a row and the last error.
   */
  @RequirePermissions('connectors.read')
  @Get('sync-alerts')
  async syncAlerts() {
    const rows = await this.database.db.execute<{
      panel: string;
      mode: string;
      status: string;
      error: string | null;
      at: Date;
      n: number;
    }>(sql`
      select * from (
        select panel, data_mode::text as mode, status::text as status, error, coalesce(finished_at, created_at) as at,
          row_number() over (partition by panel, data_mode order by created_at desc) as n
        from import_job where not dry_run and status in ('succeeded', 'failed') and created_at > now() - interval '30 days'
      ) x where n <= 50`);
    // Only runs in the mode each panel is in now, so old DEMO failures never raise an alert on a live panel.
    const mode = new Map(this.registry.all().map((x) => [x.panel as string, x.dataMode as string]));
    const byPanel = new Map<string, typeof rows.rows>();
    for (const r of rows.rows.filter((x) => mode.get(x.panel) === x.mode))
      byPanel.set(r.panel, [...(byPanel.get(r.panel) ?? []), r]);
    const items = [];
    for (const [panel, list] of byPanel) {
      const sorted = list.sort((a, b) => Number(a.n) - Number(b.n));
      let streak = 0;
      while (streak < sorted.length && sorted[streak]!.status === 'failed') streak++;
      if (streak >= 3)
        items.push({
          panel,
          failedInARow: streak,
          lastError: sorted[0]!.error,
          lastFailedAt: sorted[0]!.at,
          failingSince: sorted[streak - 1]!.at,
        });
    }
    // Sync tokens that end within 7 days, or already ended. Read from the token's own `exp`; never returns the token.
    const tokens = [];
    for (const slot of this.registry.all()) {
      const token = this.registry.connection(slot.panel).syncToken;
      const e = token ? tokenExpiry(token) : null;
      if (e?.kind !== 'date') continue;
      const left = new Date(e.at).getTime() - Date.now();
      if (left <= 7 * 24 * 60 * 60 * 1000)
        tokens.push({ panel: slot.panel as string, expiresAt: e.at, expired: left <= 0 });
    }
    return {
      items: items.sort((a, b) => a.panel.localeCompare(b.panel)),
      tokens: tokens.sort((a, b) => a.panel.localeCompare(b.panel)),
    };
  }

  /**
   * Sync and import activity for the charts: each run of the last 24 hours (compact), and per panel and day for the
   * last 7 days the runs, failures and what changed. Each row carries its data mode, so the console never adds
   * DEMO runs to a live panel's numbers.
   */
  @RequirePermissions('connectors.read')
  @Get('imports/activity')
  async activity() {
    const db = this.database.db;
    const changed = sql`coalesce((counts->>'identitiesCreated')::int, 0) + coalesce((counts->>'identitiesUpdated')::int, 0)
      + coalesce((counts->>'membersRemoved')::int, 0)
      + case when kind = 'sync' then coalesce((counts->>'respondentsSeen')::int, 0) else 0 end`;
    const answers = sql`coalesce((counts->>'answersChanged')::int, 0)`;
    const recent = await db.execute<{
      id: string;
      panel: string;
      mode: string;
      kind: string;
      status: string;
      dry_run: boolean;
      at: Date;
      people: number;
      answers: number;
    }>(sql`
      select id, panel, data_mode::text as mode, kind, status::text as status, dry_run, coalesce(started_at, created_at) as at,
        ${changed} as people, ${answers} as answers
      from import_job where created_at > now() - interval '24 hours'
      order by created_at desc limit 1000`);
    const days = await db.execute<{
      day: string;
      panel: string;
      mode: string;
      runs: string;
      failed: string;
      people: string;
      answers: string;
    }>(sql`
      select to_char(date_trunc('day', created_at), 'YYYY-MM-DD') as day, panel, data_mode::text as mode, count(*) as runs,
        count(*) filter (where status = 'failed') as failed,
        sum(case when dry_run then 0 else ${changed} end) as people,
        sum(case when dry_run then 0 else ${answers} end) as answers
      from import_job where created_at > date_trunc('day', now()) - interval '6 days'
      group by 1, 2, 3 order by 1, 2`);
    return {
      recent: recent.rows.map((r) => ({
        id: r.id,
        panel: r.panel,
        dataMode: r.mode,
        kind: r.kind,
        status: r.status,
        dryRun: r.dry_run,
        at: r.at,
        people: Number(r.people),
        answers: Number(r.answers),
      })),
      days: days.rows.map((d) => ({
        day: d.day,
        panel: d.panel,
        dataMode: d.mode,
        runs: Number(d.runs),
        failed: Number(d.failed),
        people: Number(d.people),
        answers: Number(d.answers),
      })),
    };
  }

  @RequirePermissions('imports.run')
  @Post('connectors/:panel/import')
  @HttpCode(200)
  async runImport(
    @Param('panel', new ZodPipe(PanelCode)) panel: PanelCode,
    @Body(
      new ZodPipe(z.object({ dryRun: z.boolean().default(true), background: z.boolean().default(false) })),
    )
    body: { dryRun: boolean; background: boolean },
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    await this.audit.record({
      actorId: p.id,
      actorType: 'admin',
      action: 'import.requested',
      targetType: 'panel',
      targetId: panel,
      metadata: { dryRun: body.dryRun, dataMode: this.registry.get(panel).dataMode },
      ip: req.ip ?? null,
    });
    // The console asks for background: it gets the job at once and reads the result from the history.
    if (body.background) return this.ingestion.startImport(panel, { dryRun: body.dryRun, requestedBy: p.id });
    return this.ingestion.runImport(panel, { dryRun: body.dryRun, requestedBy: p.id });
  }

  /**
   * One automatic-sync run now: reads only what changed since the last run (changed members with consent,
   * changed answers, deletions). Answers 409 while another import or sync of the panel is running.
   */
  @RequirePermissions('imports.run')
  @Post('connectors/:panel/sync')
  @HttpCode(200)
  async runSync(
    @Param('panel', new ZodPipe(PanelCode)) panel: PanelCode,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    await this.audit.record({
      actorId: p.id,
      actorType: 'admin',
      action: 'sync.requested',
      targetType: 'panel',
      targetId: panel,
      metadata: { dataMode: this.registry.get(panel).dataMode },
      ip: req.ip ?? null,
    });
    let res;
    try {
      res = await this.scheduler.runLocked(panel, p.id);
    } catch (e) {
      throw e;
    }
    if (!res) throw new ConflictException(`A sync of ${panel} is already running`);
    return res;
  }

  /** Automatic sync status per panel: schedule, feed checkpoints, last run and parked answers. Counts only. */
  @RequirePermissions('connectors.read')
  @Get('sync-status')
  async syncStatus() {
    const db = this.database.db;
    const scheduled = new Set(this.scheduler.panels());
    return {
      intervalMinutes: this.scheduler.intervalMinutes,
      panels: await Promise.all(
        this.registry.all().map(async (slot) => {
          const [lastRun, lastOk, streams, [parked]] = await Promise.all([
            db.query.importJobs.findFirst({
              where: and(eq(importJobs.panel, slot.panel), eq(importJobs.kind, 'sync')),
              orderBy: [desc(importJobs.createdAt)],
            }),
            db.query.importJobs.findFirst({
              where: and(
                eq(importJobs.panel, slot.panel),
                eq(importJobs.kind, 'sync'),
                eq(importJobs.status, 'succeeded'),
              ),
              orderBy: [desc(importJobs.createdAt)],
            }),
            db
              .select({ stream: syncCheckpoints.stream, lastSuccessAt: syncCheckpoints.lastSuccessAt })
              .from(syncCheckpoints)
              .where(and(eq(syncCheckpoints.panel, slot.panel), eq(syncCheckpoints.dataMode, slot.dataMode))),
            db
              .select({ n: count() })
              .from(deadLetters)
              .where(
                and(
                  eq(deadLetters.panel, slot.panel),
                  eq(deadLetters.status, 'open'),
                  eq(deadLetters.errorKind, MEMBER_NOT_SYNCED),
                ),
              ),
          ]);
          const supported = slot.connector
            .capabilities()
            .find((c) => c.capability === 'answers.updatedSince');
          return {
            panel: slot.panel,
            dataMode: slot.dataMode,
            scheduled: scheduled.has(slot.panel),
            // The panel's own interval (Panel connections, else SYNC_INTERVAL_MINUTES), not the env default.
            intervalMinutes: this.scheduler.intervalFor(slot.panel),
            feedFinding: supported ?? null,
            lastRun: lastRun
              ? {
                  id: lastRun.id,
                  status: lastRun.status,
                  startedAt: lastRun.startedAt,
                  finishedAt: lastRun.finishedAt,
                  error: lastRun.error,
                  counts: lastRun.counts,
                }
              : null,
            lastSucceededAt: lastOk?.finishedAt ?? null,
            streams: streams.filter((s) => s.stream.startsWith('changes.')),
            parkedAnswerBatches: parked!.n,
          };
        }),
      ),
    };
  }

  @RequirePermissions('connectors.read')
  @Get('sync-checkpoints')
  async checkpoints() {
    return this.database.db.select().from(syncCheckpoints);
  }

  @RequirePermissions('connectors.read')
  @Get('dead-letters')
  async deadLetters(
    @Query(
      new ZodPipe(
        z.object({ panel: PanelCode.optional(), status: z.enum(['open', 'resolved']).default('open') }),
      ),
    )
    q: {
      panel?: PanelCode;
      status: 'open' | 'resolved';
    },
  ) {
    const rows = await this.database.db
      .select()
      .from(deadLetters)
      .where(and(eq(deadLetters.status, q.status), q.panel ? eq(deadLetters.panel, q.panel) : undefined))
      .orderBy(desc(deadLetters.createdAt))
      .limit(200);
    // Member ids are pseudonymous source references; the list shows how many, not which.
    return rows.map(({ sourceMemberIds, ...r }) => ({ ...r, memberCount: sourceMemberIds.length }));
  }

  @RequirePermissions('imports.run')
  @Post('connectors/:panel/dead-letters/retry')
  @HttpCode(200)
  async retryDeadLetters(
    @Param('panel', new ZodPipe(PanelCode)) panel: PanelCode,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.ingestion.retryDeadLetters(panel, p.id);
  }

  /**
   * Reconciliation report for one import: what the source returned vs what MADP holds now, with explicit
   * checks. Counts only - no personal data.
   */
  /** One import job: its status, counts and error (counts only). The console polls it after starting an import. */
  @RequirePermissions('connectors.read')
  @Get('imports/:id')
  async job(@Param('id', new ZodPipe(z.string().uuid())) id: string) {
    const job = await this.database.db.query.importJobs.findFirst({ where: eq(importJobs.id, id) });
    if (!job) throw new NotFoundException('Import job not found');
    return job;
  }

  @RequirePermissions('connectors.read')
  @Get('imports/:id/reconciliation')
  async reconciliation(@Param('id', new ZodPipe(z.string().uuid())) id: string) {
    const db = this.database.db;
    const job = await db.query.importJobs.findFirst({ where: eq(importJobs.id, id) });
    if (!job) throw new NotFoundException('Import job not found');
    const c = job.counts as Partial<ImportCounts>;
    const scope = { dataMode: job.dataMode, panel: job.panel };
    const [[touched], [identities], [memberships], [openDl], [pendingMappings], answers, questions] =
      await Promise.all([
        db.select({ n: count() }).from(sourceIdentities).where(eq(sourceIdentities.lastImportJobId, job.id)),
        db
          .select({ n: count() })
          .from(sourceIdentities)
          .where(
            and(
              eq(sourceIdentities.dataMode, scope.dataMode),
              eq(sourceIdentities.panel, scope.panel),
              ne(sourceIdentities.sourceCategory, 'guardian'),
            ),
          ),
        db
          .select({ n: count() })
          .from(panelMemberships)
          .where(
            and(
              eq(panelMemberships.dataMode, scope.dataMode),
              eq(panelMemberships.panel, scope.panel),
              ne(panelMemberships.status, 'guardian'),
            ),
          ),
        db
          .select({ n: count() })
          .from(deadLetters)
          .where(and(eq(deadLetters.importJobId, job.id), eq(deadLetters.status, 'open'))),
        db
          .select({ n: count() })
          .from(sourceQuestionMappings)
          .where(
            and(
              eq(sourceQuestionMappings.dataMode, scope.dataMode),
              eq(sourceQuestionMappings.panel, scope.panel),
              eq(sourceQuestionMappings.status, 'pending'),
            ),
          ),
        this.mongo.profileAnswers.countDocuments(scope),
        this.mongo.questionVersions.distinct('sourceQuestionId', scope),
      ]);
    const unknown = Object.values(c.unknownCategories ?? {}).reduce((a, b) => a + b, 0);
    const checks = job.dryRun
      ? [{ check: 'Source categories all recognised', expected: 0, actual: unknown, ok: unknown === 0 }]
      : [
          {
            check: 'Every respondent read from the source was written to MADP',
            expected: c.respondentsSeen ?? 0,
            actual: touched!.n,
            ok: touched!.n === (c.respondentsSeen ?? 0),
          },
          {
            check: 'Every source question is in the registry',
            expected: c.questions ?? 0,
            actual: questions.length,
            ok: questions.length >= (c.questions ?? 0),
          },
          {
            check: 'No answer batches left in the dead-letter queue',
            expected: 0,
            actual: openDl!.n,
            ok: openDl!.n === 0,
          },
          { check: 'Source categories all recognised', expected: 0, actual: unknown, ok: unknown === 0 },
        ];
    return {
      job: { id: job.id, panel: job.panel, dataMode: job.dataMode, dryRun: job.dryRun, status: job.status },
      source: {
        questionnaires: c.questionnaires ?? 0,
        questions: c.questions ?? 0,
        respondents: c.respondentsSeen ?? 0,
        answers: c.answersSeen ?? 0,
      },
      madp: {
        identitiesWrittenByJob: touched!.n,
        identitiesTotal: identities!.n,
        panelMemberships: memberships!.n,
        questionsInRegistry: questions.length,
        currentAnswers: answers,
        pendingMappings: pendingMappings!.n,
        openDeadLetters: openDl!.n,
      },
      checks,
      status:
        job.status !== 'succeeded' ? 'failed' : checks.every((x) => x.ok) ? 'reconciled' : 'discrepancies',
    };
  }
}
