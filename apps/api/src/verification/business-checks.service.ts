import { createHash } from 'node:crypto';
import {
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import type { ApiEnv } from '@madp/config';
import type { BusinessDecisionKind, BusinessFilter, DataMode, PanelCode } from '@madp/contracts';
import { API_ENV } from '../common/tokens.js';
import { AuditService, type AuditEntry } from '../audit/audit.service.js';
import { AudienceService } from '../audience/audience.service.js';
import { FieldCrypto } from '../crypto/field-crypto.js';
import { Database } from '../db/database.js';
import { adminUsers, businessChecks, categoryMemberships, sourceIdentities } from '../db/schema.js';
import { Mongo } from '../mongo/mongo.js';
import { BUSINESS_PANELS, evaluate, parseWebsite, questionRole, type CheckLine } from './business-rules.js';
import { probeWebsite } from './business-probe.js';

/** How often the worker looks for newly synced answers. */
const CHECK_EVERY_MS = 60_000;
/** Members checked per round, and how many website visits run at once. Keeps the panels' sync and MADP light. */
const PER_ROUND = 15;
const PARALLEL = 3;
/** Answers read per round while looking for members to check. */
const SCAN = 300;
/** Members the backfill looks at per round (unchanged ones cost a few database reads, no website visit). */
const BACKFILL_MEMBERS = 200;
/** "Check again" requests that may run at the same time across admins. */
const MAX_MANUAL = 2;
const LOCK_KEY = 4_206_742_310;
/** Question ids per panel are read again after this long (a new question shows up after a Full import). */
const QUESTIONS_TTL_MS = 10 * 60_000;

type Actor = Pick<AuditEntry, 'actorId' | 'actorType' | 'actorRole' | 'ip' | 'userAgent' | 'requestId'> & {
  actorId: string;
};
type Row = typeof businessChecks.$inferSelect;

export const BUSINESS_FILTER_SQL = (f: BusinessFilter, panel?: PanelCode) => {
  const p = panel ? sql` and bc.panel = ${panel}` : sql``;
  const cond =
    f === 'approved' || f === 'rejected' || f === 'needs_info'
      ? sql`bc.decision = ${f}`
      : sql`bc.decision is null and bc.auto_status = ${f}`;
  return sql`exists (select 1 from business_check bc where bc.person_id = mp.id and bc.data_mode = mp.data_mode and ${cond}${p})`;
};

/**
 * Business website and company check for T2O and MFR business professionals (rules only, no AI).
 *
 * After each sync, a background round (every minute, one API instance at a time) picks members whose website or
 * company answer is new or changed, at most 15 a round, 3 website visits at a time, each visit capped at a few
 * seconds and to public addresses only. Nothing runs when a page opens. An admin can run one member again ("Check
 * again") and decide by hand (approved, rejected, needs info) with a reason; every decision is audited. Nothing is
 * sent to the panel or the member.
 */
@Injectable()
export class BusinessChecks implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('BusinessChecks');
  private timer: NodeJS.Timeout | null = null;
  private manual = 0;
  /** Per data mode and panel: where the last round stopped in the answers (ingestedAt, member id). */
  private readonly cursor = new Map<string, { at: Date; member: string }>();
  private readonly questions = new Map<string, { at: number; website: string[]; company: string[] }>();
  /** Per data mode and panel: the backfill's place (member id), while one is due. */
  private readonly backfill = new Map<string, { after: string }>();
  /** Website visits made since the process started (the backfill stops a round after PER_ROUND of them). */
  private probes = 0;

  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly database: Database,
    private readonly mongo: Mongo,
    private readonly crypto: FieldCrypto,
    private readonly audit: AuditService,
    private readonly audience: AudienceService,
  ) {}

  private get db() {
    return this.database.db;
  }

  onApplicationBootstrap() {
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(
      () => void this.tickLocked().catch((e) => this.log.warn(String(e))),
      CHECK_EVERY_MS,
    );
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tickLocked() {
    const client = await this.database.pool.connect();
    try {
      const got = await client.query<{ ok: boolean }>('select pg_try_advisory_lock($1) ok', [LOCK_KEY]);
      if (!got.rows[0]?.ok) return;
      try {
        const mode = this.audience.defaultMode();
        for (const panel of BUSINESS_PANELS) {
          await this.round(mode, panel);
          await this.backfillRound(mode, panel);
        }
      } finally {
        await client.query('select pg_advisory_unlock($1)', [LOCK_KEY]);
      }
    } finally {
      client.release();
    }
  }

  /**
   * The website and company question ids of one panel: the known ids, any question whose label says so, and any
   * answered question whose id says so (a question MADP has no label for yet, e.g. MFR's `organizationname` at v0).
   * When the set changes (and once after each start), every member who answered one of them is looked at again by
   * the backfill, so members who answered before a question was recognised are not left as "Not filled".
   */
  async questionIds(mode: DataMode, panel: PanelCode) {
    const key = `${mode}|${panel}`;
    const hit = this.questions.get(key);
    if (hit && Date.now() - hit.at < QUESTIONS_TTL_MS) return hit;
    const docs = await this.mongo.questionVersions
      .find({ dataMode: mode, panel }, { projection: { _id: 0, sourceQuestionId: 1, label: 1 } })
      .toArray();
    const labels = new Map<string, string>();
    for (const d of docs) if (d.label) labels.set(d.sourceQuestionId, d.label);
    const answered = (await this.mongo.profileAnswers.distinct('sourceQuestionId', {
      dataMode: mode,
      panel,
    })) as string[];
    const website = new Set(['orgwebsite', 'add-company-website']);
    const company = new Set<string>([
      'add-company',
      'orgname',
      'companyname',
      'company-name',
      'organisation-name',
      'organization-name',
      'organizationname',
      'organisationname',
    ]);
    for (const id of new Set([...docs.map((d) => d.sourceQuestionId), ...answered])) {
      const role = questionRole(id, labels.get(id) ?? null);
      if (role === 'website') website.add(id);
      if (role === 'company') company.add(id);
    }
    const out = { at: Date.now(), website: [...website].sort(), company: [...company].sort() };
    const same =
      hit &&
      hit.website.join('|') === out.website.join('|') &&
      hit.company.join('|') === out.company.join('|');
    if (!same) this.backfill.set(key, { after: '' });
    this.questions.set(key, out);
    return out;
  }

  /**
   * Looks again at every member who answered a website or company question, by member id, after the question set
   * changed. Members whose answers are unchanged cost no website visit (same input hash); at most PER_ROUND visits
   * and BACKFILL_MEMBERS members a round. Returns how many members were looked at.
   */
  async backfillRound(mode: DataMode, panel: PanelCode): Promise<number> {
    const key = `${mode}|${panel}`;
    const q = await this.questionIds(mode, panel);
    const state = this.backfill.get(key);
    if (!state) return 0;
    const docs = await this.mongo.profileAnswers
      .find(
        {
          dataMode: mode,
          panel,
          sourceQuestionId: { $in: [...q.website, ...q.company] },
          sourceMemberId: { $gt: state.after },
        },
        { projection: { _id: 0, sourceMemberId: 1 } },
      )
      .sort({ sourceMemberId: 1 })
      .limit(SCAN)
      .toArray();
    const members = [...new Set(docs.map((d) => d.sourceMemberId))].slice(0, BACKFILL_MEMBERS);
    if (!members.length) {
      this.backfill.delete(key);
      return 0;
    }
    const probesAtStart = this.probes;
    let looked = 0;
    for (let i = 0; i < members.length && this.probes - probesAtStart < PER_ROUND; i += PARALLEL) {
      const batch = members.slice(i, i + PARALLEL);
      await Promise.all(
        batch.map((m) =>
          this.checkMember(mode, panel, m, false).catch((e) =>
            this.log.warn(`${panel} member check failed: ${String(e)}`),
          ),
        ),
      );
      looked += batch.length;
      state.after = batch.at(-1)!;
    }
    return looked;
  }

  /** One round for one panel: members whose answers came in after the cursor. Returns how many were checked. */
  async round(mode: DataMode, panel: PanelCode, limit = PER_ROUND): Promise<number> {
    const key = `${mode}|${panel}`;
    let cur = this.cursor.get(key);
    if (!cur) {
      const [last] = await this.db
        .select({ at: businessChecks.answersAt, member: businessChecks.sourceMemberId })
        .from(businessChecks)
        .where(and(eq(businessChecks.dataMode, mode), eq(businessChecks.panel, panel)))
        .orderBy(sql`${businessChecks.answersAt} desc, ${businessChecks.sourceMemberId} desc`)
        .limit(1);
      cur = last ?? { at: new Date(0), member: '' };
    }
    const q = await this.questionIds(mode, panel);
    const ids = [...q.website, ...q.company];
    const docs = await this.mongo.profileAnswers
      .find(
        {
          dataMode: mode,
          panel,
          sourceQuestionId: { $in: ids },
          $or: [{ ingestedAt: { $gt: cur.at } }, { ingestedAt: cur.at, sourceMemberId: { $gt: cur.member } }],
        },
        { projection: { _id: 0, sourceMemberId: 1, ingestedAt: 1 } },
      )
      .sort({ ingestedAt: 1, sourceMemberId: 1 })
      .limit(SCAN)
      .toArray();
    // The cursor moves past every answer read for the members checked this round, not only each member's first one:
    // a member's website and company answers can be ingested at different times, and stopping at the first would
    // check that member again next round.
    const members: string[] = [];
    let next = cur;
    for (const d of docs) {
      if (!members.includes(d.sourceMemberId)) {
        if (members.length >= limit) break;
        members.push(d.sourceMemberId);
      }
      next = { at: d.ingestedAt, member: d.sourceMemberId };
    }
    if (!members.length) {
      this.cursor.set(key, cur);
      return 0;
    }
    let done = 0;
    for (let i = 0; i < members.length; i += PARALLEL) {
      await Promise.all(
        members.slice(i, i + PARALLEL).map((m) =>
          this.checkMember(mode, panel, m, false)
            .then(() => done++)
            .catch((e) => this.log.warn(`${panel} member check failed: ${String(e)}`)),
        ),
      );
    }
    this.cursor.set(key, next);
    return done;
  }

  /** Reads the member's two answers and registered e-mail domain, runs the rules, saves the result. */
  async checkMember(
    mode: DataMode,
    panel: PanelCode,
    sourceMemberId: string,
    force: boolean,
  ): Promise<Row | null> {
    const q = await this.questionIds(mode, panel);
    const answers = await this.mongo.profileAnswers
      .find(
        { dataMode: mode, panel, sourceMemberId, sourceQuestionId: { $in: [...q.website, ...q.company] } },
        { projection: { _id: 0, personId: 1, sourceQuestionId: 1, values: 1, ingestedAt: 1 } },
      )
      .toArray();
    const pick = (list: string[]) =>
      answers
        .filter((a) => list.includes(a.sourceQuestionId))
        .map((a) => a.values.join(' ').trim())
        .find(Boolean) ?? null;
    const website = pick(q.website)?.slice(0, 500) ?? null;
    const company = pick(q.company)?.slice(0, 300) ?? null;
    const [existing] = await this.db
      .select()
      .from(businessChecks)
      .where(
        and(
          eq(businessChecks.dataMode, mode),
          eq(businessChecks.panel, panel),
          eq(businessChecks.sourceMemberId, sourceMemberId),
        ),
      );
    if (!website && !company) return existing ?? null;
    const personId = answers[0]!.personId;
    const answersAt = new Date(Math.max(...answers.map((a) => a.ingestedAt.getTime())));
    const [ident] = await this.db
      .select({ emailEnc: sourceIdentities.emailEnc })
      .from(sourceIdentities)
      .where(
        and(
          eq(sourceIdentities.dataMode, mode),
          eq(sourceIdentities.panel, panel),
          eq(sourceIdentities.sourceMemberId, sourceMemberId),
        ),
      )
      .limit(1);
    const email = ident ? this.crypto.decrypt(ident.emailEnc) : null;
    const emailDomain = email?.includes('@') ? email.split('@').pop()!.trim().toLowerCase() : null;
    const inputHash = createHash('sha256')
      .update(JSON.stringify([website, company, emailDomain]))
      .digest('hex');
    if (existing && !force && existing.inputHash === inputHash) {
      if (existing.personId !== personId || existing.answersAt < answersAt)
        await this.db
          .update(businessChecks)
          .set({ personId, answersAt })
          .where(eq(businessChecks.id, existing.id));
      return existing;
    }
    const site = website ? parseWebsite(website) : null;
    if (site?.ok && !site.shared) this.probes++;
    const probe = site?.ok && !site.shared ? await probeWebsite(site.url) : null;
    const domain = site?.ok ? site.domain : null;
    let duplicates = 0;
    if (domain && !(site?.ok && site.shared)) {
      const [r] = await this.db
        .select({ n: sql<number>`count(*)::int` })
        .from(businessChecks)
        .where(
          and(
            eq(businessChecks.dataMode, mode),
            eq(businessChecks.panel, panel),
            eq(businessChecks.domain, domain),
            ne(businessChecks.sourceMemberId, sourceMemberId),
          ),
        );
      duplicates = r?.n ?? 0;
    }
    const { status, checks } = evaluate({ website, company, emailDomain, duplicates }, site, probe);
    const now = new Date();
    const values = {
      personId,
      website,
      company,
      domain,
      inputHash,
      answersAt,
      autoStatus: status,
      checks,
      checkedAt: now,
      updatedAt: now,
    };
    const [row] = await this.db
      .insert(businessChecks)
      .values({ dataMode: mode, panel, sourceMemberId, ...values })
      .onConflictDoUpdate({
        target: [businessChecks.dataMode, businessChecks.panel, businessChecks.sourceMemberId],
        set: values,
      })
      .returning();
    return row ?? null;
  }

  /**
   * The member page card: one entry per T2O/MFR account that answered, or that is in the Business (b2b) segment
   * ("not filled" when no answer was synced yet). Consumers who never answered get no card.
   */
  async forPerson(personId: string) {
    const mode = this.audience.defaultMode();
    const memberships = await this.db
      .select({ panel: categoryMemberships.panel })
      .from(categoryMemberships)
      .where(
        and(
          eq(categoryMemberships.masterPersonId, personId),
          eq(categoryMemberships.dataMode, mode),
          eq(categoryMemberships.category, 'b2b'),
          inArray(categoryMemberships.panel, [...BUSINESS_PANELS]),
        ),
      );
    const rows = await this.db
      .select()
      .from(businessChecks)
      .where(and(eq(businessChecks.personId, personId), eq(businessChecks.dataMode, mode)));
    const deciders = [...new Set(rows.map((r) => r.decidedBy).filter((x): x is string => !!x))];
    const names = new Map(
      deciders.length
        ? (
            await this.db
              .select({ id: adminUsers.id, name: adminUsers.displayName })
              .from(adminUsers)
              .where(inArray(adminUsers.id, deciders))
          ).map((a) => [a.id, a.name])
        : [],
    );
    const panels = [...new Set([...memberships.map((m) => m.panel), ...rows.map((r) => r.panel)])].sort();
    return {
      dataMode: mode,
      items: panels.map((panel) => {
        const r = rows.find((x) => x.panel === panel);
        if (!r) return { panel, filled: false as const };
        return {
          panel,
          filled: true as const,
          website: r.website,
          company: r.company,
          autoStatus: r.autoStatus,
          checks: r.checks as CheckLine[],
          checkedAt: r.checkedAt.toISOString(),
          decision: r.decision,
          decisionReason: r.decisionReason,
          decidedBy: r.decidedBy ? (names.get(r.decidedBy) ?? 'an admin') : null,
          decidedAt: r.decidedAt?.toISOString() ?? null,
          /** The member changed the answers after the admin decided. */
          changedSinceDecision: !!r.decision && r.decidedHash !== r.inputHash,
        };
      }),
    };
  }

  private async sourceMember(mode: DataMode, personId: string, panel: PanelCode) {
    const [m] = await this.db
      .select({ id: sourceIdentities.sourceMemberId })
      .from(sourceIdentities)
      .where(
        and(
          eq(sourceIdentities.dataMode, mode),
          eq(sourceIdentities.panel, panel),
          eq(sourceIdentities.masterPersonId, personId),
        ),
      )
      .limit(1);
    if (!m) throw new NotFoundException(`This person is not a member of ${panel.toUpperCase()}`);
    return m.id;
  }

  /** "Check again" for one member: runs now, at most two at a time across admins, well inside the gateway limit. */
  async recheck(personId: string, panel: PanelCode, actor: Actor) {
    if (!(BUSINESS_PANELS as readonly string[]).includes(panel))
      throw new NotFoundException('The business check covers T2O and MFR only');
    if (this.manual >= MAX_MANUAL)
      throw new HttpException(
        'Another check is running. Try again in a few seconds.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    this.manual++;
    try {
      const mode = this.audience.defaultMode();
      const member = await this.sourceMember(mode, personId, panel);
      const row = await this.checkMember(mode, panel, member, true);
      if (!row)
        throw new NotFoundException('This member has not answered the website or company question yet');
      await this.audit.record({
        ...actor,
        panel,
        action: 'business_check.rechecked',
        targetType: 'master_person',
        targetId: personId,
        metadata: { result: row.autoStatus },
      });
      return { autoStatus: row.autoStatus };
    } finally {
      this.manual--;
    }
  }

  /** An admin's decision, with a reason. It sits beside the auto-check result and is audited. */
  async decide(
    personId: string,
    panel: PanelCode,
    decision: BusinessDecisionKind,
    reason: string,
    actor: Actor,
  ) {
    const mode = this.audience.defaultMode();
    const [row] = await this.db
      .select()
      .from(businessChecks)
      .where(
        and(
          eq(businessChecks.dataMode, mode),
          eq(businessChecks.panel, panel),
          eq(businessChecks.personId, personId),
        ),
      )
      .limit(1);
    if (!row)
      throw new NotFoundException('Nothing to decide: the member has not answered these questions yet');
    const now = new Date();
    const [updated] = await this.db
      .update(businessChecks)
      .set({
        decision,
        decisionReason: reason,
        decidedBy: actor.actorId,
        decidedAt: now,
        decidedHash: row.inputHash,
        updatedAt: now,
      })
      .where(and(eq(businessChecks.id, row.id), eq(businessChecks.updatedAt, row.updatedAt)))
      .returning();
    if (!updated) throw new ConflictException('Changed by someone else; reload');
    await this.audit.record({
      ...actor,
      panel,
      action: 'business_check.decided',
      targetType: 'master_person',
      targetId: personId,
      before: { decision: row.decision, autoStatus: row.autoStatus },
      after: { decision },
      reason,
      metadata: { businessCheckId: row.id },
    });
    return { decision };
  }
}
