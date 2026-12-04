import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, desc, eq, inArray } from 'drizzle-orm';
import {
  QUALITY_DEFAULT_MADP,
  QUALITY_DEFAULT_PANEL,
  QUALITY_DEFAULT_PANEL_BY_CODE,
  QualityThresholds,
  type DataMode,
  type PanelCode,
  type QualityPanelThresholds,
  type QualityPushState,
  type QualityThresholdChange,
  type QualityThresholdDraft,
  type QualityThresholdView,
  type QualityTier,
} from '@madp/contracts';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import { Database } from '../db/database.js';
import { adminUsers, qualityThresholds } from '../db/schema.js';
import { AuditService } from '../audit/audit.service.js';
import { PanelAdminService } from '../panel-admin/panel-admin.service.js';

type Actor = { id: string; ip: string | null };
type Row = typeof qualityThresholds.$inferSelect;

/** Built-in values of one panel: what it uses today, read from its code on 2026-12-04. */
export function defaultsFor(panel: string): QualityThresholds {
  return {
    madp: structuredClone(QUALITY_DEFAULT_MADP),
    panel: { ...structuredClone(QUALITY_DEFAULT_PANEL), ...(QUALITY_DEFAULT_PANEL_BY_CODE[panel] ?? {}) },
  };
}

/** The settings of the newest approved row, else the built-in values. Rows are newest first. */
export function effectiveOf(panel: string, rows: Pick<Row, 'status' | 'settings' | 'decidedAt'>[]) {
  const approved = rows
    .filter((r) => r.status === 'approved')
    .sort((a, b) => (b.decidedAt?.getTime() ?? 0) - (a.decidedAt?.getTime() ?? 0))[0];
  if (approved) {
    const parsed = QualityThresholds.safeParse(approved.settings);
    if (parsed.success) return { settings: parsed.data, source: 'approved' as const };
  }
  return { settings: defaultsFor(panel), source: 'default' as const };
}

/** The tier a score falls in. */
export function tierOf(score: number, tiers: QualityTier[]): QualityTier | null {
  let out: QualityTier | null = null;
  for (const t of [...tiers].sort((a, b) => a.min - b.min)) if (score >= t.min) out = t;
  return out;
}

const samePanelNumbers = (a: QualityPanelThresholds, b: QualityPanelThresholds) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Quality thresholds per panel: one admin drafts the whole set with a reason, a second admin approves or rejects it.
 * On approval the MADP-side numbers apply at once; the panel-side numbers are sent to the panel when it offers
 * `admin.quality_settings` (contract 1.7.0). Every step is audited with the old and new values.
 */
@Injectable()
export class QualityThresholdsService {
  constructor(
    private readonly database: Database,
    private readonly panels: PanelAdminService,
    private readonly audit: AuditService,
  ) {}

  private rows(mode: DataMode, panel: string, limit = 50) {
    return this.database.db
      .select()
      .from(qualityThresholds)
      .where(and(eq(qualityThresholds.dataMode, mode), eq(qualityThresholds.panel, panel)))
      .orderBy(desc(qualityThresholds.createdAt))
      .limit(limit);
  }

  /** What applies now for a panel. Used by other screens (Quality page, member page, new survey). */
  async effective(mode: DataMode, panel: string) {
    const rows = await this.database.db
      .select({
        status: qualityThresholds.status,
        settings: qualityThresholds.settings,
        decidedAt: qualityThresholds.decidedAt,
      })
      .from(qualityThresholds)
      .where(
        and(
          eq(qualityThresholds.dataMode, mode),
          eq(qualityThresholds.panel, panel),
          eq(qualityThresholds.status, 'approved'),
        ),
      )
      .orderBy(desc(qualityThresholds.decidedAt))
      .limit(1);
    return effectiveOf(panel, rows);
  }

  async view(mode: DataMode, panel: PanelCode, actor: string): Promise<QualityThresholdView> {
    const rows = await this.rows(mode, panel);
    const names = await this.names(rows);
    const { settings, source } = effectiveOf(panel, rows);
    const panelTakesSettings = this.panels.offers(panel, 'admin.quality_settings');
    let panelLive: QualityThresholdView['panelLive'] = null;
    let panelLiveError: string | null = null;
    if (this.panels.configured(panel)) {
      try {
        if (panelTakesSettings) {
          const s = await this.panels.call<Partial<QualityPanelThresholds>>(
            panel,
            actor,
            'GET',
            R.qualitySettings,
          );
          panelLive = {
            scale: s.scale ?? null,
            startScore: s.startScore ?? null,
            tiers: s.tiers ?? [],
            perProfile: s.perProfile ?? null,
            perSurvey: s.perSurvey ?? null,
          };
        } else {
          const t = await this.panels.call<{ scale?: number; default?: number; tiers?: QualityTier[] }>(
            panel,
            actor,
            'GET',
            R.qualityTiers,
          );
          panelLive = { scale: t.scale ?? null, startScore: t.default ?? null, tiers: t.tiers ?? [] };
        }
      } catch (e) {
        panelLiveError = e instanceof HttpException ? messageOf(e) : 'The panel could not be reached';
      }
    } else panelLiveError = 'The panel’s admin API is not set up on Panel connections';
    const out = rows.map((r) => toChange(r, names));
    return {
      panel,
      effective: settings,
      source,
      defaults: defaultsFor(panel),
      panelTakesSettings,
      panelLive,
      panelLiveError,
      pending: out.filter((r) => r.status === 'draft'),
      history: out.filter((r) => r.status !== 'draft').slice(0, 20),
    };
  }

  async draft(mode: DataMode, b: QualityThresholdDraft, actor: Actor) {
    const open = await this.database.db
      .select({ id: qualityThresholds.id })
      .from(qualityThresholds)
      .where(
        and(
          eq(qualityThresholds.dataMode, mode),
          eq(qualityThresholds.panel, b.panel),
          eq(qualityThresholds.status, 'draft'),
        ),
      )
      .limit(1);
    if (open.length)
      throw new ConflictException(
        'A change for this panel is already waiting for approval. Approve or reject it first.',
      );
    const before = (await this.effective(mode, b.panel)).settings;
    const [row] = await this.database.db
      .insert(qualityThresholds)
      .values({ dataMode: mode, panel: b.panel, settings: b.settings, reason: b.reason, createdBy: actor.id })
      .returning();
    await this.audit.record({
      actorId: actor.id,
      actorType: 'admin',
      action: 'quality.thresholds.draft',
      targetType: 'quality_threshold',
      targetId: row!.id,
      panel: b.panel,
      before,
      after: b.settings,
      reason: b.reason,
      ip: actor.ip,
    });
    return row!;
  }

  /** Four eyes: whoever drafted the change cannot decide it. */
  async decide(
    id: string,
    decision: 'approve' | 'reject',
    note: string | undefined,
    actor: Actor,
    allowed: PanelCode[],
  ) {
    const row = await this.database.db.query.qualityThresholds.findFirst({
      where: eq(qualityThresholds.id, id),
    });
    if (!row || !allowed.includes(row.panel)) throw new NotFoundException();
    if (row.createdBy === actor.id)
      throw new ForbiddenException('Another admin has to approve or reject a change you drafted');
    if (row.status !== 'draft') throw new ConflictException(`This change is already ${row.status}`);
    const before = (await this.effective(row.dataMode, row.panel)).settings;
    const [out] = await this.database.db
      .update(qualityThresholds)
      .set({
        status: decision === 'approve' ? 'approved' : 'rejected',
        decidedBy: actor.id,
        decidedAt: new Date(),
        decisionNote: note ?? null,
      })
      .where(and(eq(qualityThresholds.id, id), eq(qualityThresholds.status, 'draft')))
      .returning();
    if (!out) throw new ConflictException('Changed by someone else; reload');
    let push: { state: QualityPushState; message: string | null } | null = null;
    if (decision === 'approve') {
      const settings = QualityThresholds.parse(row.settings);
      // MADP-only changes leave the panel alone; otherwise the full panel set is sent (the panel may have missed an
      // earlier one), so it always ends up equal to what was approved.
      push = await this.push(row.panel, settings.panel, before.panel, row.reason, actor.id);
      await this.database.db
        .update(qualityThresholds)
        .set({ pushState: push.state, pushMessage: push.message })
        .where(eq(qualityThresholds.id, id));
    }
    await this.audit.record({
      actorId: actor.id,
      actorType: 'admin',
      action: `quality.thresholds.${decision}`,
      targetType: 'quality_threshold',
      targetId: id,
      panel: row.panel,
      before,
      after: decision === 'approve' ? row.settings : before,
      reason: note ?? null,
      metadata: { draftedBy: row.createdBy, push: push?.state ?? null },
      ip: actor.ip,
    });
    return { ...out, pushState: push?.state ?? null, pushMessage: push?.message ?? null };
  }

  /** Send the panel-side numbers. A panel without the capability keeps its own; that is not an error. */
  private async push(
    panel: PanelCode,
    next: QualityPanelThresholds,
    prev: QualityPanelThresholds | null,
    reason: string,
    actor: string,
  ): Promise<{ state: QualityPushState; message: string | null }> {
    if (prev && samePanelNumbers(next, prev)) return { state: 'unchanged', message: null };
    if (!this.panels.offers(panel, 'admin.quality_settings'))
      return {
        state: 'not_supported',
        message: `${panel.toUpperCase()} does not take quality settings from MADP yet (Panel API Contract 1.7.0, "Quality score settings"). It keeps its own numbers until it does.`,
      };
    try {
      await this.panels.call(panel, actor, 'PUT', R.qualitySettings, undefined, {
        ...next,
        reason,
        approvedBy: actor,
      });
      return { state: 'applied', message: null };
    } catch (e) {
      return {
        state: 'failed',
        message: e instanceof HttpException ? messageOf(e) : 'The panel could not be reached',
      };
    }
  }

  /** Send the approved panel numbers again, e.g. after the panel added the capability or was down. */
  async resend(mode: DataMode, panel: PanelCode, actor: Actor) {
    const [row] = await this.database.db
      .select()
      .from(qualityThresholds)
      .where(
        and(
          eq(qualityThresholds.dataMode, mode),
          eq(qualityThresholds.panel, panel),
          eq(qualityThresholds.status, 'approved'),
        ),
      )
      .orderBy(desc(qualityThresholds.decidedAt))
      .limit(1);
    if (!row) throw new NotFoundException('No approved change to send');
    const settings = QualityThresholds.parse(row.settings);
    const push = await this.push(panel, settings.panel, null, row.reason, actor.id);
    await this.database.db
      .update(qualityThresholds)
      .set({ pushState: push.state, pushMessage: push.message })
      .where(eq(qualityThresholds.id, row.id));
    await this.audit.record({
      actorId: actor.id,
      actorType: 'admin',
      action: 'quality.thresholds.resend',
      targetType: 'quality_threshold',
      targetId: row.id,
      panel,
      metadata: { push: push.state },
      ip: actor.ip,
    });
    return push;
  }

  private async names(rows: Row[]) {
    const ids = [...new Set(rows.flatMap((r) => [r.createdBy, r.decidedBy]).filter((x): x is string => !!x))];
    if (!ids.length) return new Map<string, string>();
    const users = await this.database.db
      .select({ id: adminUsers.id, name: adminUsers.displayName })
      .from(adminUsers)
      .where(inArray(adminUsers.id, ids));
    return new Map(users.map((u) => [u.id, u.name]));
  }
}

function toChange(r: Row, names: Map<string, string>): QualityThresholdChange {
  return {
    id: r.id,
    panel: r.panel,
    settings: r.settings as QualityThresholds,
    reason: r.reason,
    status: r.status as QualityThresholdChange['status'],
    createdBy: r.createdBy,
    createdByName: names.get(r.createdBy) ?? null,
    createdAt: r.createdAt.toISOString(),
    decidedBy: r.decidedBy,
    decidedByName: r.decidedBy ? (names.get(r.decidedBy) ?? null) : null,
    decidedAt: r.decidedAt?.toISOString() ?? null,
    decisionNote: r.decisionNote,
    pushState: (r.pushState as QualityPushState | null) ?? null,
    pushMessage: r.pushMessage,
  };
}

function messageOf(e: HttpException): string {
  const r = e.getResponse();
  if (typeof r === 'string') return r;
  const m = (r as { message?: unknown }).message;
  return typeof m === 'string' ? m : e.message;
}
