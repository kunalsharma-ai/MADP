import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, lte, or } from 'drizzle-orm';
import type { AccountActionKind, DataRequestCarryOut, PanelCode } from '@madp/contracts';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import type { Request } from 'express';
import type { ApiEnv } from '@madp/config';
import { API_ENV } from '../common/tokens.js';
import { AuditService } from '../audit/audit.service.js';
import { AudienceService } from '../audience/audience.service.js';
import type { Principal } from '../auth/auth.types.js';
import { hasOn } from '../auth/access.js';
import { Database } from '../db/database.js';
import { accountActions } from '../db/schema.js';
import { PanelAdminService } from './panel-admin.service.js';

const DAY = 86_400_000;
/** How often MADP looks for deactivations whose days are over. */
const CHECK_EVERY_MS = 5 * 60_000;
/** After a failed automatic reactivation, wait this long before the next try. */
const RETRY_AFTER_MS = 30 * 60_000;
/** The actor MADP names on panel calls its scheduler makes by itself (no admin involved). */
export const ACCOUNT_SCHEDULER_ACTOR = '00000000-0000-0000-0000-000000000001';
const LOCK_KEY = 4_206_742_200;

type Row = typeof accountActions.$inferSelect;
interface PanelRequest {
  id: string;
  kind: string;
  days: number | null;
  status: string;
  member: { id: string; teen: boolean } | null;
}
interface Change {
  before?: { status?: string };
  after?: { status?: string; restoreUntil?: string };
}

/** What a request asked for, as the action an admin would most likely pick. */
export function suggestedAction(kind: string): AccountActionKind {
  return (['hold', 'deactivate', 'delete', 'reactivate'] as const).find((k) => k === kind) ?? 'delete';
}

/**
 * Carries out members' data requests on the panel (9 Dec 2026, Kunal: "hold karna hai, deactivate karna hai, delete
 * karna hai, madp se"). Every step goes through Panel API Contract routes the panels already serve:
 *
 * - hold:        POST admin/members/{id}/status {action: suspend}. No end date.
 * - deactivate:  the same suspend; when the 30/60/90 days are over this worker sends {action: reactivate}.
 * - delete:      POST admin/members/{id}/delete (soft). The panel refuses sign-in and the member API at once, so the
 *                member is signed out. The permanent delete (admin/members/{id}/purge) opens once the 30- or 60-day
 *                window is over, and the panel refuses the admin who deleted (four eyes). Never automatic.
 * - reactivate:  {action: reactivate} for a held or deactivated member.
 *
 * Then the request is marked done on the panel, with the admin's note for the member.
 */
@Injectable()
export class AccountActions implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('AccountActions');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly database: Database,
    private readonly panel: PanelAdminService,
    private readonly audit: AuditService,
    private readonly audience: AudienceService,
  ) {}

  private get db() {
    return this.database.db;
  }

  private mode() {
    return this.audience.defaultMode();
  }

  onApplicationBootstrap() {
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tickLocked().catch(() => undefined), CHECK_EVERY_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async load(panel: PanelCode, id: string): Promise<Row> {
    const row = await this.db.query.accountActions.findFirst({
      where: and(
        eq(accountActions.id, id),
        eq(accountActions.panel, panel),
        eq(accountActions.dataMode, this.mode()),
      ),
    });
    if (!row) throw new NotFoundException('No such account action');
    return row;
  }

  async list(panel: PanelCode, state: 'active' | 'all' = 'active') {
    const rows = await this.db
      .select()
      .from(accountActions)
      .where(
        and(
          eq(accountActions.panel, panel),
          eq(accountActions.dataMode, this.mode()),
          ...(state === 'active' ? [eq(accountActions.state, 'active')] : []),
        ),
      )
      .orderBy(state === 'active' ? asc(accountActions.dueAt) : desc(accountActions.appliedAt))
      .limit(500);
    const now = Date.now();
    return {
      total: rows.length,
      items: rows.map((r) => ({
        id: r.id,
        memberId: r.memberId,
        dataRequestId: r.dataRequestId,
        action: r.action,
        requestedKind: r.requestedKind,
        days: r.days,
        state: r.state,
        dueAt: r.dueAt?.toISOString() ?? null,
        /** delete: the window is over, so a second admin may delete the account for good. */
        purgeOpen: r.action === 'delete' && r.state === 'active' && !!r.dueAt && r.dueAt.getTime() <= now,
        /** delete: the panel restores only within 30 days of the delete. */
        restoreUntil: r.action === 'delete' ? new Date(r.appliedAt.getTime() + 30 * DAY).toISOString() : null,
        reason: r.reason,
        appliedBy: r.appliedBy,
        appliedAt: r.appliedAt.toISOString(),
        endedAt: r.endedAt?.toISOString() ?? null,
        endReason: r.endReason,
        lastError: r.lastError,
      })),
    };
  }

  /** The member's account on the panel: the step for each action. */
  private apply(
    panel: PanelCode,
    actor: string,
    memberId: string,
    action: AccountActionKind,
    reason: string,
  ) {
    if (action === 'delete')
      return this.panel.call<Change>(panel, actor, 'POST', R.memberDelete(memberId), undefined, { reason });
    const status = action === 'reactivate' ? 'reactivate' : 'suspend';
    return this.panel.call<Change>(panel, actor, 'POST', R.memberStatus(memberId), undefined, {
      action: status,
      reason,
    });
  }

  private decide(
    panel: PanelCode,
    actor: string,
    id: string,
    status: 'approved' | 'done',
    reason: string,
    note?: string,
  ) {
    return this.panel.call<{ before: string; after: string }>(
      panel,
      actor,
      'POST',
      R.dataRequestDecision(id),
      undefined,
      { status, reason, ...(note ? { note } : {}) },
    );
  }

  /** Hold, deactivate, delete or reactivate the member of a data request, then mark the request done. */
  async carryOut(p: Principal, panel: PanelCode, requestId: string, body: DataRequestCarryOut, req: Request) {
    const dr = await this.panel.call<PanelRequest>(panel, p.id, 'GET', R.dataRequest(requestId));
    const memberId = dr.member?.id;
    if (!memberId)
      throw new ConflictException({
        code: 'no_member',
        message: 'This request has no member on the panel any more',
      });
    if (!['requested', 'approved'].includes(dr.status))
      throw new ConflictException({
        code: 'bad_transition',
        message: `This request is already ${dr.status}`,
      });
    if (dr.member?.teen && !hasOn(p, panel, ['teen.read'])) {
      await this.audit.record({
        ...AuditService.fromRequest(req),
        action: 'authz.denied',
        outcome: 'denied',
        panel,
        targetType: 'data_request',
        targetId: requestId,
        metadata: { missing: ['teen.read'] },
      });
      throw new ForbiddenException('Teen records need the teen.read permission');
    }
    const { action, reason, note } = body;
    // A delete is approved first: the panel refuses it while a reward request is still open, before anything changes.
    // Hold, deactivate and reactivate are applied first, so a panel that can't do them leaves the request as it was.
    let status = dr.status;
    if (action === 'delete' && status === 'requested') {
      await this.decide(panel, p.id, requestId, 'approved', reason);
      status = 'approved';
    }
    const change = await this.apply(panel, p.id, memberId, action, reason);
    if (status === 'requested') await this.decide(panel, p.id, requestId, 'approved', reason);
    await this.decide(panel, p.id, requestId, 'done', reason, note);

    const now = new Date();
    const dueAt = body.days ? new Date(now.getTime() + body.days * DAY) : null;
    const row = await this.db.transaction(async (tx) => {
      // an earlier hold or deactivation of the same member is over now
      await tx
        .update(accountActions)
        .set({
          state: action === 'reactivate' ? 'ended' : 'replaced',
          endedAt: now,
          endedBy: p.id,
          endReason: reason,
        })
        .where(
          and(
            eq(accountActions.panel, panel),
            eq(accountActions.dataMode, this.mode()),
            eq(accountActions.memberId, memberId),
            eq(accountActions.state, 'active'),
            inArray(accountActions.action, ['hold', 'deactivate']),
          ),
        );
      const [r] = await tx
        .insert(accountActions)
        .values({
          dataMode: this.mode(),
          panel,
          memberId,
          dataRequestId: requestId,
          action,
          requestedKind: dr.kind,
          days: body.days ?? null,
          state: action === 'reactivate' ? 'ended' : 'active',
          dueAt,
          reason,
          appliedBy: p.id,
          appliedAt: now,
          ...(action === 'reactivate' ? { endedAt: now, endedBy: p.id, endReason: reason } : {}),
        })
        .returning();
      return r!;
    });
    await this.audit.record({
      ...AuditService.fromRequest(req),
      action: `data_request.carry_out.${action}`,
      panel,
      targetType: 'data_request',
      targetId: requestId,
      before: { request: dr.status, member: change.before?.status ?? null },
      after: { request: 'done', member: change.after?.status ?? null },
      reason,
      metadata: {
        memberId,
        requested: dr.kind,
        requestedDays: dr.days,
        days: body.days ?? null,
        dueAt,
        accountActionId: row.id,
      },
    });
    return {
      id: row.id,
      action,
      days: body.days ?? null,
      dueAt: dueAt?.toISOString() ?? null,
      member: { id: memberId, before: change.before?.status ?? null, after: change.after?.status ?? null },
      request: { before: dr.status, after: 'done' },
    };
  }

  /** End a hold or deactivation now (reactivate), or undo a delete (the panel allows it for 30 days). */
  async end(p: Principal, panel: PanelCode, id: string, reason: string, req: Request) {
    const row = await this.load(panel, id);
    if (row.state !== 'active')
      throw new ConflictException({ code: 'not_active', message: `This action is already ${row.state}` });
    const restore = row.action === 'delete';
    const change = restore
      ? await this.panel.call<Change>(panel, p.id, 'POST', R.memberUndelete(row.memberId), undefined, {
          reason,
        })
      : await this.panel.call<Change>(panel, p.id, 'POST', R.memberStatus(row.memberId), undefined, {
          action: 'reactivate',
          reason,
        });
    const state = restore ? 'restored' : 'ended';
    await this.db
      .update(accountActions)
      .set({ state, endedAt: new Date(), endedBy: p.id, endReason: reason, lastError: null })
      .where(and(eq(accountActions.id, row.id), eq(accountActions.state, 'active')));
    await this.audit.record({
      ...AuditService.fromRequest(req),
      action: restore ? 'account_action.restore' : 'account_action.reactivate',
      panel,
      targetType: 'member',
      targetId: row.memberId,
      before: { status: change.before?.status ?? null },
      after: { status: change.after?.status ?? null },
      reason,
      metadata: { accountActionId: row.id, action: row.action },
    });
    return { id: row.id, state, member: change.after?.status ?? null };
  }

  /**
   * Delete for good once the window is over. Cannot be undone: the controller asks for privacy.execute, MADP refuses
   * the admin who deleted, and the panel checks the same (four eyes).
   */
  async purge(p: Principal, panel: PanelCode, id: string, reason: string, req: Request) {
    const row = await this.load(panel, id);
    if (row.action !== 'delete' || row.state !== 'active')
      throw new ConflictException({
        code: 'not_deleted',
        message: 'Only an active delete can be made permanent',
      });
    if (!row.dueAt || row.dueAt.getTime() > Date.now())
      throw new ConflictException({
        code: 'window_open',
        message: `The ${row.days}-day window ends on ${row.dueAt?.toISOString().slice(0, 10)}; the account can be deleted for good after that`,
      });
    if (row.appliedBy === p.id)
      throw new ConflictException({
        code: 'four_eyes',
        message: 'A second admin must confirm a permanent delete',
      });
    const change = await this.panel.call<Change & { removed?: Record<string, number> }>(
      panel,
      p.id,
      'POST',
      R.memberPurge(row.memberId),
      undefined,
      { reason },
    );
    await this.db
      .update(accountActions)
      .set({ state: 'purged', endedAt: new Date(), endedBy: p.id, endReason: reason })
      .where(eq(accountActions.id, row.id));
    await this.audit.record({
      ...AuditService.fromRequest(req),
      action: 'account_action.purge',
      panel,
      targetType: 'member',
      targetId: row.memberId,
      before: { status: change.before?.status ?? 'deleted' },
      after: { status: change.after?.status ?? 'purged' },
      reason,
      metadata: { accountActionId: row.id, ...(change.removed ? { removed: change.removed } : {}) },
    });
    return { id: row.id, state: 'purged' };
  }

  private async tickLocked() {
    const client = await this.database.pool.connect();
    try {
      const got = await client.query<{ ok: boolean }>('select pg_try_advisory_lock($1) ok', [LOCK_KEY]);
      if (!got.rows[0]?.ok) return;
      try {
        await this.reactivateDue();
      } finally {
        await client.query('select pg_advisory_unlock($1)', [LOCK_KEY]);
      }
    } finally {
      client.release();
    }
  }

  /** Reactivates every member whose deactivation days are over. Returns how many were reactivated. */
  async reactivateDue(now = new Date()): Promise<number> {
    const due = await this.db
      .select()
      .from(accountActions)
      .where(
        and(
          eq(accountActions.state, 'active'),
          eq(accountActions.action, 'deactivate'),
          lte(accountActions.dueAt, now),
          or(isNull(accountActions.nextTryAt), lte(accountActions.nextTryAt, now)),
        ),
      )
      .limit(100);
    let done = 0;
    for (const row of due) {
      const panel = row.panel as PanelCode;
      const reason = `The ${row.days}-day deactivation is over`;
      try {
        const change = await this.panel.call<Change>(
          panel,
          ACCOUNT_SCHEDULER_ACTOR,
          'POST',
          R.memberStatus(row.memberId),
          undefined,
          {
            action: 'reactivate',
            reason,
          },
        );
        await this.db
          .update(accountActions)
          .set({
            state: 'ended',
            endedAt: now,
            endedBy: null,
            endReason: reason,
            lastError: null,
            nextTryAt: null,
          })
          .where(and(eq(accountActions.id, row.id), eq(accountActions.state, 'active')));
        await this.audit.record({
          actorId: null,
          actorType: 'system',
          panel,
          action: 'account_action.reactivate',
          targetType: 'member',
          targetId: row.memberId,
          before: { status: change.before?.status ?? null },
          after: { status: change.after?.status ?? null },
          reason,
          metadata: { accountActionId: row.id, automatic: true },
        });
        done++;
      } catch (e) {
        const message = (e as Error).message.slice(0, 500);
        this.log.warn(`Reactivating ${panel} member after ${row.days} days failed: ${message}`);
        await this.db
          .update(accountActions)
          .set({
            attempts: Math.min(row.attempts + 1, 32_000),
            lastError: message,
            nextTryAt: new Date(now.getTime() + RETRY_AFTER_MS),
          })
          .where(eq(accountActions.id, row.id));
      }
    }
    return done;
  }
}
