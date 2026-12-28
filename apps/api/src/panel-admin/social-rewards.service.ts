import {
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { and, eq, ne, or, sql } from 'drizzle-orm';
import type { ApiEnv } from '@madp/config';
import type {
  PanelCode,
  SocialLinkState,
  SocialRewardDecision,
  SocialRewardItem,
  SocialRewardMatch,
} from '@madp/contracts';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import { AuditService } from '../audit/audit.service.js';
import { API_ENV } from '../common/tokens.js';
import { ConnectorRegistry } from '../connectors/connector-registry.js';
import { FieldCrypto } from '../crypto/field-crypto.js';
import { Database } from '../db/database.js';
import { brandSettings, socialRewards } from '../db/schema.js';
import { PanelAdminService } from './panel-admin.service.js';
import { SocialLinkCheck } from './social-link-check.js';

const CHECK_EVERY_MS = 5 * 60_000;
/** After a release failed, wait this long before the next try. */
const RETRY_AFTER_MS = 60 * 60_000;
/** Submissions handled per panel, kind and round; the rest wait for the next round. */
const BATCH = 100;
/** The actor MADP names on the panel calls this worker makes by itself (no admin involved). */
export const SOCIAL_REWARDS_ACTOR = '00000000-0000-0000-0000-000000000004';
const LOCK_KEY = 4_206_742_320;

type Row = typeof socialRewards.$inferSelect;
/** One submission as the panel sends it. */
export type PanelSubmission = Omit<SocialRewardItem, 'link' | 'finalCheck' | 'problem' | 'awaiting'> & {
  linkKey: string;
  handleKey: string;
  shotHash: string;
};
export interface PanelPage {
  total: number;
  page: number;
  pageSize: number;
  counts: Record<string, number>;
  items: PanelSubmission[];
}
interface PanelMove {
  id: string;
  member: string;
  before: { status: string };
  after: { status: string };
  points: number;
  transactionId: string | null;
  credited: boolean;
}
const WAITING = ['submitted', 'under_verification'];
const messageOf = (e: unknown) => {
  const r = e instanceof HttpException ? e.getResponse() : null;
  const m = r && typeof r === 'object' ? (r as { message?: unknown }).message : null;
  return String(m ?? (e instanceof Error ? e.message : e)).slice(0, 300);
};

/**
 * Social Media Rewards (Panel API Contract 1.18.0, admin.social_rewards; approved by Kunal on 28 Dec 2026).
 *
 * The panel takes the submissions. MADP decides and is the only one that releases points:
 * - every few minutes this worker picks up new submissions, asks the platform whether the link is there, and moves them
 *   to "under verification" for an admin;
 * - an admin approves with the final points; MADP keeps the amount and the transaction id;
 * - once the waiting days since the submission are over the worker looks at the link again and has the panel credit the
 *   points, once per transaction id. When nobody can say the post stayed public as long as it had to, it goes back to
 *   an admin for a final look instead.
 * MADP releases only what its own approval says, whatever the panel answers. Every step is audited.
 */
@Injectable()
export class SocialRewards implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('SocialRewards');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly database: Database,
    private readonly panel: PanelAdminService,
    private readonly registry: ConnectorRegistry,
    private readonly audit: AuditService,
    private readonly crypto: FieldCrypto,
    private readonly links: SocialLinkCheck,
  ) {}

  onApplicationBootstrap() {
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.tickLocked().catch((e) => this.log.warn(`round failed: ${messageOf(e)}`));
    }, CHECK_EVERY_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private get db() {
    return this.database.db;
  }

  mode(brand: PanelCode) {
    return this.registry.get(brand).dataMode;
  }

  async fourEyesAt(brand: PanelCode): Promise<number> {
    const row = await this.db.query.brandSettings.findFirst({ where: eq(brandSettings.panel, brand) });
    return row?.fourEyesPoints ?? 50_000;
  }

  /** Keeps MADP's rows current and gives them back by the panel's id. */
  async remember(brand: PanelCode, items: PanelSubmission[]): Promise<Map<string, Row>> {
    if (!items.length) return new Map();
    const date = (v: string | null) => (v ? new Date(v) : null);
    const rows = await this.db
      .insert(socialRewards)
      .values(
        items.map((x) => ({
          dataMode: this.mode(brand),
          panel: brand,
          sourceId: x.id,
          sourceMemberId: x.member.id,
          activity: x.activity,
          platform: x.platform,
          status: x.status,
          points: x.points,
          linkHash: this.crypto.valueHash('social-link', x.linkKey),
          accountHash: this.crypto.valueHash('social-account', x.handleKey && `${x.platform}:${x.handleKey}`),
          shotHash: this.crypto.valueHash('social-shot', x.shotHash),
          submittedAt: new Date(x.submittedAt),
          keepUntil: new Date(x.keepUntil),
          dueAt: new Date(x.dueAt),
          creditedAt: date(x.creditedAt),
        })),
      )
      .onConflictDoUpdate({
        target: [socialRewards.dataMode, socialRewards.panel, socialRewards.sourceId],
        set: {
          status: sql`excluded.status`,
          linkHash: sql`excluded.link_hash`,
          accountHash: sql`excluded.account_hash`,
          shotHash: sql`excluded.shot_hash`,
          submittedAt: sql`excluded.submitted_at`,
          keepUntil: sql`excluded.keep_until`,
          dueAt: sql`excluded.due_at`,
          creditedAt: sql`excluded.credited_at`,
          syncedAt: new Date(),
          // a new link has not been looked at yet
          linkState: sql`case when excluded.link_hash is distinct from ${socialRewards.linkHash} then null else ${socialRewards.linkState} end`,
          // an approval that waits for a second admin ends when the submission is no longer waiting
          awaitingBy: sql`case when excluded.status in ('submitted', 'under_verification') then ${socialRewards.awaitingBy} else null end`,
        },
      })
      .returning();
    return new Map(rows.map((r) => [r.sourceId, r]));
  }

  /** The panel's answer with MADP's own checks; the comparison keys stay on the server. */
  view(x: PanelSubmission, row: Row | undefined): SocialRewardItem {
    const { linkKey: _l, handleKey: _h, shotHash: _s, ...item } = x;
    const waiting = WAITING.includes(x.status);
    return {
      ...item,
      link:
        row?.linkState && row.linkCheckedAt
          ? { state: row.linkState as SocialLinkState, checkedAt: row.linkCheckedAt.toISOString() }
          : null,
      finalCheck: waiting && Boolean(row?.finalCheck),
      problem: x.status === 'credited' ? null : (row?.problem ?? null),
      awaiting:
        waiting && row?.awaitingBy
          ? {
              by: row.awaitingBy,
              points: row.awaitingPoints ?? 0,
              reason: row.awaitingReason ?? '',
              at: (row.awaitingAt ?? new Date()).toISOString(),
            }
          : null,
    };
  }

  /** The same post, screenshot or account name on another submission, on any panel. */
  async matches(row: Row): Promise<SocialRewardMatch[]> {
    const same = [
      ...(row.linkHash ? [eq(socialRewards.linkHash, row.linkHash)] : []),
      ...(row.shotHash ? [eq(socialRewards.shotHash, row.shotHash)] : []),
      ...(row.accountHash ? [eq(socialRewards.accountHash, row.accountHash)] : []),
    ];
    if (!same.length) return [];
    const rows = await this.db
      .select()
      .from(socialRewards)
      .where(and(eq(socialRewards.dataMode, row.dataMode), ne(socialRewards.id, row.id), or(...same)))
      .limit(50);
    return (
      rows
        .map((r) => ({
          kind:
            r.linkHash && r.linkHash === row.linkHash
              ? ('link' as const)
              : r.shotHash && r.shotHash === row.shotHash
                ? ('screenshot' as const)
                : ('account' as const),
          panel: r.panel as PanelCode,
          id: r.sourceId,
          sameMember: r.panel === row.panel && r.sourceMemberId === row.sourceMemberId,
          status: r.status,
          submittedAt: r.submittedAt.toISOString(),
        }))
        // one member's own account name on several of their submissions is normal
        .filter((m) => m.kind !== 'account' || !m.sameMember)
    );
  }

  /** Asks the platform about the link and notes the answer. DEMO links are never sent anywhere. */
  async checkLink(row: Row, url: string): Promise<SocialLinkState> {
    const state = row.dataMode === 'demo' ? 'unknown' : await this.links.check(row.platform, url);
    await this.db
      .update(socialRewards)
      .set({ linkState: state, linkCheckedAt: new Date() })
      .where(eq(socialRewards.id, row.id));
    return state;
  }

  private move(brand: PanelCode, actor: string, id: string, body: object) {
    return this.panel.call<PanelMove>(brand, actor, 'POST', R.socialRewardStatus(id), undefined, body);
  }

  /** Reads one submission from the panel. */
  async read(brand: PanelCode, actor: string, id: string, timeoutMs?: number) {
    type One = PanelSubmission & { screenshot?: { contentType?: string; data?: string } | null } & {
      memberCounts: Record<string, number>;
      log: { status: string; at: string }[];
    };
    const { screenshot, memberCounts, log, ...item } = await this.panel.call<One>(
      brand,
      actor,
      'GET',
      R.socialReward(id),
      undefined,
      undefined,
      timeoutMs ? { timeoutMs } : {},
    );
    const row = (await this.remember(brand, [item])).get(id)!;
    return { item, row, screenshot, memberCounts, log };
  }

  /**
   * An admin's decision. An approval at or above the brand's four-eyes amount waits here for a second admin, who must
   * approve the same points. When the waiting days are already over the points go out at once.
   */
  async decide(brand: PanelCode, id: string, body: SocialRewardDecision, actor: string) {
    const { item, row } = await this.read(brand, actor, id);
    if (body.decision !== 'approve') {
      const r = await this.move(brand, actor, id, { action: body.decision, reason: body.reason });
      await this.db
        .update(socialRewards)
        .set({ status: r.after.status, finalCheck: false, problem: null, awaitingBy: null })
        .where(eq(socialRewards.id, row.id));
      return { ...r, awaitingSecondAdmin: false, firstApprover: null };
    }
    if (!WAITING.includes(item.status))
      throw new ConflictException({
        code: 'bad_transition',
        message: 'This submission is not waiting for a decision any more; reload it',
      });
    const limit = await this.fourEyesAt(brand);
    let firstApprover: { by: string; reason: string } | null = null;
    if (body.points >= limit) {
      if (!row.awaitingBy || row.awaitingPoints !== body.points) {
        await this.db
          .update(socialRewards)
          .set({
            awaitingBy: actor,
            awaitingPoints: body.points,
            awaitingReason: body.reason,
            awaitingAt: new Date(),
          })
          .where(eq(socialRewards.id, row.id));
        return {
          id,
          member: item.member.id,
          before: { status: item.status },
          after: { status: item.status },
          points: body.points,
          transactionId: null,
          credited: false,
          awaitingSecondAdmin: true,
          firstApprover: null,
        };
      }
      if (row.awaitingBy === actor)
        throw new ConflictException({ code: 'four_eyes', message: 'A second admin must approve this' });
      firstApprover = { by: row.awaitingBy, reason: row.awaitingReason ?? '' };
    }
    // MADP's own approval first: if the panel's answer is lost, the points can still be released later
    const approvedAt = new Date();
    const [approved] = await this.db
      .update(socialRewards)
      .set({
        approvedPoints: body.points,
        approvedBy: actor,
        approvedAt,
        finalCheck: false,
        problem: null,
        nextTryAt: null,
        awaitingBy: null,
      })
      .where(eq(socialRewards.id, row.id))
      .returning();
    const r = await this.move(brand, actor, id, {
      action: 'approve',
      reason: body.reason,
      points: body.points,
      transactionId: row.id,
    });
    const released = new Date(item.dueAt) <= approvedAt ? await this.release(brand, approved!, item) : null;
    return {
      ...r,
      ...(released === 'credited' ? { after: { status: 'credited' }, credited: true } : {}),
      awaitingSecondAdmin: false,
      firstApprover,
    };
  }

  // ---- the worker ------------------------------------------------------------------------------------------------
  private async tickLocked() {
    const client = await this.database.pool.connect();
    try {
      const got = await client.query<{ ok: boolean }>('select pg_try_advisory_lock($1) ok', [LOCK_KEY]);
      if (!got.rows[0]?.ok) return;
      try {
        await this.tick();
      } finally {
        await client.query('select pg_advisory_unlock($1)', [LOCK_KEY]);
      }
    } finally {
      client.release();
    }
  }

  /** One round over every panel that offers the feature. A panel that fails does not stop the others. */
  async tick(now = new Date()) {
    const done = { checked: 0, credited: 0, sentBack: 0, failed: 0 };
    for (const { panel: brand } of this.registry.all()) {
      if (!this.panel.configured(brand)) continue;
      if (!this.registry.contract(brand).capabilities.includes('admin.social_rewards')) continue;
      try {
        done.checked += await this.pickUp(brand);
        await this.releaseDue(brand, now, done);
      } catch (e) {
        done.failed++;
        this.log.warn(`${brand}: ${messageOf(e)}`);
      }
    }
    return done;
  }

  private list(brand: PanelCode, query: Record<string, string | number>) {
    return this.panel.call<PanelPage>(brand, SOCIAL_REWARDS_ACTOR, 'GET', R.socialRewards, {
      page: 1,
      limit: BATCH,
      ...query,
    });
  }

  /** New submissions: look at the link, then hand them to the admins. */
  private async pickUp(brand: PanelCode): Promise<number> {
    const { items } = await this.list(brand, { status: 'submitted' });
    const rows = await this.remember(brand, items);
    let n = 0;
    for (const x of items) {
      if (x.url) await this.checkLink(rows.get(x.id)!, x.url);
      try {
        await this.move(brand, SOCIAL_REWARDS_ACTOR, x.id, { action: 'check' });
        n++;
      } catch (e) {
        this.log.warn(`${brand} ${x.id}: ${messageOf(e)}`); // the member just changed it: next round
      }
    }
    return n;
  }

  private async releaseDue(
    brand: PanelCode,
    now: Date,
    done: { credited: number; sentBack: number; failed: number },
  ) {
    // read all due rows first: releasing them changes what the later pages hold
    const items: PanelSubmission[] = [];
    for (let page = 1; page <= 10; page++) {
      const r = await this.list(brand, { status: 'approved,reward_processing', due: 1, page });
      items.push(...r.items);
      if (r.items.length < BATCH) break;
    }
    const rows = await this.remember(brand, items);
    for (const x of items) {
      const row = rows.get(x.id)!;
      if (row.nextTryAt && row.nextTryAt > now) continue;
      const r = await this.release(brand, row, x, now);
      if (r === 'credited') done.credited++;
      else if (r === 'sent_back') done.sentBack++;
      else done.failed++;
    }
  }

  /**
   * The points of one approved submission whose waiting days are over: credited, sent back for a final look, or
   * failed (kept with the reason and tried again later). Never throws.
   */
  private async release(brand: PanelCode, row: Row, x: PanelSubmission, now = new Date()) {
    const set = (v: Partial<Row>) => this.db.update(socialRewards).set(v).where(eq(socialRewards.id, row.id));
    try {
      if (row.approvedPoints === null || !row.approvedAt)
        throw new Error('The panel says approved, but MADP has no approval for it');
      const halfDone = x.status === 'reward_processing';
      const seenAfterwards = row.approvedAt >= row.keepUntil;
      // a story is gone by itself after its hours, so the approval of its screenshot is the check
      if (!halfDone && !seenAfterwards && row.activity !== 'story') {
        const state = x.url ? await this.checkLink(row, x.url) : 'unknown';
        if (state !== 'live') {
          const why =
            state === 'gone'
              ? 'Final check: the post is not public any more'
              : 'Final check: MADP could not confirm that it is still public';
          const r = await this.move(brand, SOCIAL_REWARDS_ACTOR, x.id, { action: 'recheck', reason: why });
          await set({ status: r.after.status, finalCheck: true, problem: null });
          await this.note(brand, x, 'social_reward.final_check', {
            reason: why,
            before: r.before,
            after: r.after,
          });
          return 'sent_back' as const;
        }
      }
      const r = await this.move(brand, SOCIAL_REWARDS_ACTOR, x.id, {
        action: 'credit',
        points: row.approvedPoints,
        transactionId: row.id,
      });
      await set({ status: 'credited', creditedAt: now, problem: null, nextTryAt: null });
      await this.note(brand, x, 'social_reward.credit', {
        before: r.before,
        after: r.after,
        metadata: {
          member: x.member.id,
          points: row.approvedPoints,
          transactionId: row.id,
          added: r.credited,
        },
      });
      return 'credited' as const;
    } catch (e) {
      const problem = messageOf(e);
      await set({ problem, nextTryAt: new Date(now.getTime() + RETRY_AFTER_MS) });
      if (problem !== row.problem)
        await this.note(brand, x, 'social_reward.credit', { outcome: 'failure', reason: problem });
      return 'failed' as const;
    }
  }

  private note(
    brand: PanelCode,
    x: PanelSubmission,
    action: string,
    extra: Partial<Parameters<AuditService['record']>[0]>,
  ) {
    return this.audit.record({
      actorId: SOCIAL_REWARDS_ACTOR,
      actorType: 'system',
      action,
      panel: brand,
      targetType: 'social_reward',
      targetId: x.id,
      ...extra,
    });
  }
}
