import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import type { DataMode, IdentityCandidateQuery, PanelCode } from '@madp/contracts';
import { Database, type Db } from '../db/database.js';
import {
  identityLinkEvents,
  identityMatchCandidates,
  masterPersons,
  panelMemberships,
  sourceIdentities,
} from '../db/schema.js';
import { Mongo } from '../mongo/mongo.js';
import { AuditService } from '../audit/audit.service.js';
import { recomputePerson } from './precedence.js';

interface Actor {
  /** Null: MADP itself. */
  id: string | null;
  ip: string | null;
}

/** How many pairs one look may handle; the next look goes on. */
const RECHECK = 200;
const RECHECK_LOCK = 'madp.identity.recheck';

/**
 * Merges and unmerges of source identities between master persons. A move takes the identity's panel membership,
 * that panel's category memberships and consents, and that panel's answers with it. Nothing from other panels moves,
 * and panel reward balances and communications are never combined.
 *
 * Postgres and MongoDB cannot share a transaction. Postgres changes first; the answers in MongoDB are then pointed at
 * whatever person Postgres says owns the identity, keyed by (data mode, panel, source member id), so repeating that
 * step is always safe (see `repairAnswerOwners`).
 */
@Injectable()
export class IdentityService {
  private readonly log = new Logger(IdentityService.name);
  constructor(
    private readonly database: Database,
    private readonly mongo: Mongo,
    private readonly audit: AuditService,
  ) {}

  async candidates(mode: DataMode, q: IdentityCandidateQuery) {
    const db = this.database.db;
    const rows = await db
      .select({
        id: identityMatchCandidates.id,
        rule: identityMatchCandidates.rule,
        status: identityMatchCandidates.status,
        createdAt: identityMatchCandidates.createdAt,
        decidedAt: identityMatchCandidates.decidedAt,
        candidatePersonId: identityMatchCandidates.candidatePersonId,
        identityId: sourceIdentities.id,
        panel: sourceIdentities.panel,
        sourceCategory: sourceIdentities.sourceCategory,
        emailMasked: sourceIdentities.emailMasked,
        emailVerification: sourceIdentities.emailVerification,
        personId: sourceIdentities.masterPersonId,
      })
      .from(identityMatchCandidates)
      .innerJoin(sourceIdentities, eq(sourceIdentities.id, identityMatchCandidates.sourceIdentityId))
      .where(
        and(
          eq(identityMatchCandidates.dataMode, mode),
          eq(identityMatchCandidates.status, q.status),
          q.panel ? eq(sourceIdentities.panel, q.panel) : sql`true`,
        ),
      )
      .orderBy(asc(identityMatchCandidates.createdAt))
      .limit(q.limit);
    const personIds = [...new Set(rows.map((r) => r.candidatePersonId))];
    const others = personIds.length
      ? await db
          .select({
            personId: sourceIdentities.masterPersonId,
            id: sourceIdentities.id,
            panel: sourceIdentities.panel,
            sourceCategory: sourceIdentities.sourceCategory,
            emailMasked: sourceIdentities.emailMasked,
            emailVerification: sourceIdentities.emailVerification,
          })
          .from(sourceIdentities)
          .where(inArray(sourceIdentities.masterPersonId, personIds))
      : [];
    const totals = await db.execute<{ status: string; n: string }>(
      sql`select status::text, count(*) as n from identity_match_candidate where data_mode = ${mode} group by 1`,
    );
    return {
      dataMode: mode,
      totals: Object.fromEntries(totals.rows.map((r) => [r.status, Number(r.n)])),
      items: rows.map((r) => ({
        id: r.id,
        rule: r.rule,
        status: r.status,
        createdAt: r.createdAt,
        decidedAt: r.decidedAt,
        linked: r.personId === r.candidatePersonId,
        identity: {
          id: r.identityId,
          personId: r.personId,
          panel: r.panel,
          sourceCategory: r.sourceCategory,
          emailMasked: r.emailMasked,
          emailVerification: r.emailVerification,
        },
        candidate: {
          personId: r.candidatePersonId,
          identities: others
            .filter((o) => o.personId === r.candidatePersonId && o.id !== r.identityId)
            .map(({ personId: _p, ...o }) => o),
        },
      })),
    };
  }

  /** Approve merges the identity into the candidate person; reject leaves both people as they are. */
  async decide(
    candidateId: string,
    decision: 'approve' | 'reject',
    reason: string | undefined,
    actor: Actor,
  ) {
    const db = this.database.db;
    const c = await db.query.identityMatchCandidates.findFirst({
      where: eq(identityMatchCandidates.id, candidateId),
    });
    if (!c) throw new NotFoundException();
    if (c.status !== 'pending') throw new ConflictException(`This match was already ${c.status}`);
    if (decision === 'reject') {
      await db
        .update(identityMatchCandidates)
        .set({ status: 'rejected', decidedBy: actor.id, decidedAt: new Date() })
        .where(and(eq(identityMatchCandidates.id, c.id), eq(identityMatchCandidates.status, 'pending')));
      await this.audit.record({
        actorId: actor.id,
        actorType: 'admin',
        action: 'identity.match_rejected',
        targetType: 'identity_match_candidate',
        targetId: c.id,
        metadata: { reason: reason ?? null },
        ip: actor.ip,
      });
      return { status: 'rejected' as const };
    }
    const moved = await db.transaction(async (tx) => {
      // Lock the candidate so two reviewers cannot both merge it.
      const locked = await tx.execute<{ status: string }>(
        sql`select status::text from identity_match_candidate where id = ${c.id} for update`,
      );
      if (locked.rows[0]?.status !== 'pending') throw new ConflictException('This match was already decided');
      const r = await this.move(
        tx,
        c.sourceIdentityId,
        c.candidatePersonId,
        'merge',
        reason ?? null,
        actor,
        c.id,
      );
      await tx
        .update(identityMatchCandidates)
        .set({ status: 'approved', decidedBy: actor.id, decidedAt: new Date() })
        .where(eq(identityMatchCandidates.id, c.id));
      return r;
    });
    const answersMoved = await this.repairAnswerOwners(moved.identity);
    await this.audit.record({
      actorId: actor.id,
      actorType: 'admin',
      action: 'identity.merged',
      targetType: 'master_person',
      targetId: moved.toPersonId,
      metadata: {
        candidateId: c.id,
        sourceIdentityId: c.sourceIdentityId,
        panel: moved.identity.panel,
        fromPersonId: moved.fromPersonId,
        answersMoved,
        reason: reason ?? null,
      },
      ip: actor.ip,
    });
    return {
      status: 'approved' as const,
      personId: moved.toPersonId,
      fromPersonId: moved.fromPersonId,
      answersMoved,
    };
  }

  /**
   * Takes one identity out of its person. It goes back to the person it came from when that person is still empty
   * (so the old id is restored), otherwise to a new person. Works for automatic links as well as reviewed ones.
   */
  async unlink(identityId: string, reason: string, actor: Actor) {
    const db = this.database.db;
    const identity = await db.query.sourceIdentities.findFirst({
      where: eq(sourceIdentities.id, identityId),
    });
    if (!identity) throw new NotFoundException();
    const moved = await db.transaction(async (tx) => {
      await tx.execute(sql`select id from master_person where id = ${identity.masterPersonId} for update`);
      const siblings = await tx
        .select({ id: sourceIdentities.id })
        .from(sourceIdentities)
        .where(
          and(
            eq(sourceIdentities.masterPersonId, identity.masterPersonId),
            ne(sourceIdentities.id, identityId),
          ),
        );
      if (!siblings.length)
        throw new ConflictException('This is the only identity of its person; there is nothing to unmerge');
      // The person this identity was last merged away from, if it is still empty.
      const lastMerge = await tx
        .select({ fromPersonId: identityLinkEvents.fromPersonId })
        .from(identityLinkEvents)
        .where(
          and(eq(identityLinkEvents.sourceIdentityId, identityId), eq(identityLinkEvents.action, 'merge')),
        )
        .orderBy(desc(identityLinkEvents.createdAt))
        .limit(1);
      let target = lastMerge[0]?.fromPersonId;
      if (target) {
        const [{ n } = { n: '1' }] = (
          await tx.execute<{ n: string }>(
            sql`select count(*) as n from source_identity where master_person_id = ${target}`,
          )
        ).rows;
        if (Number(n) > 0) target = undefined;
      }
      if (!target) {
        const [p] = await tx
          .insert(masterPersons)
          .values({ dataMode: identity.dataMode })
          .returning({ id: masterPersons.id });
        target = p!.id;
      }
      const r = await this.move(tx, identityId, target, 'unmerge', reason, actor, null);
      // An approved match for this identity no longer holds.
      await tx
        .update(identityMatchCandidates)
        .set({ status: 'rejected', decidedBy: actor.id, decidedAt: new Date() })
        .where(
          and(
            eq(identityMatchCandidates.sourceIdentityId, identityId),
            eq(identityMatchCandidates.status, 'approved'),
          ),
        );
      return r;
    });
    const answersMoved = await this.repairAnswerOwners(moved.identity);
    await this.audit.record({
      actorId: actor.id,
      actorType: 'admin',
      action: 'identity.unmerged',
      targetType: 'master_person',
      targetId: moved.fromPersonId,
      metadata: {
        sourceIdentityId: identityId,
        panel: moved.identity.panel,
        toPersonId: moved.toPersonId,
        answersMoved,
        reason,
      },
      ip: actor.ip,
    });
    return { personId: moved.toPersonId, fromPersonId: moved.fromPersonId, answersMoved };
  }

  async history(personId: string) {
    return this.database.db
      .select({
        id: identityLinkEvents.id,
        action: identityLinkEvents.action,
        sourceIdentityId: identityLinkEvents.sourceIdentityId,
        panel: sourceIdentities.panel,
        fromPersonId: identityLinkEvents.fromPersonId,
        toPersonId: identityLinkEvents.toPersonId,
        candidateId: identityLinkEvents.candidateId,
        reason: identityLinkEvents.reason,
        actorId: identityLinkEvents.actorId,
        createdAt: identityLinkEvents.createdAt,
      })
      .from(identityLinkEvents)
      .innerJoin(sourceIdentities, eq(sourceIdentities.id, identityLinkEvents.sourceIdentityId))
      .where(
        sql`${identityLinkEvents.fromPersonId} = ${personId} or ${identityLinkEvents.toPersonId} = ${personId}`,
      )
      .orderBy(asc(identityLinkEvents.createdAt));
  }

  /**
   * Looks again for the same e-mail on two panels. An import only looks when a member is new, so an e-mail that was
   * confirmed or changed later, and two panels imported at the same moment, were missed before.
   *
   * Joined by itself, as an import does, only when both panels confirmed the e-mail, neither is a teen, and they don't
   * both have a SampConnect account yet: joining those closes one of the two, so a person decides. Everything else
   * becomes a match to review. What somebody rejected or took apart stays apart.
   */
  async recheck(dataMode: DataMode): Promise<{ joined: number; toReview: number }> {
    const out = { joined: 0, toReview: 0 };
    const client = await this.database.pool.connect();
    try {
      const got = await client.query<{ ok: boolean }>('select pg_try_advisory_lock(hashtext($1)) as ok', [
        RECHECK_LOCK,
      ]);
      if (!got.rows[0]?.ok) return out;
      try {
        const { rows } = await this.database.db.execute<{
          id: string;
          to: string;
          from: string;
          free: boolean;
        }>(sql`
          with pair as (
            select a.id, a.master_person_id as "from", b.master_person_id as "to",
              a.email_verification = 'verified' and b.email_verification = 'verified'
              and not exists (select 1 from category_membership c
                where c.master_person_id in (a.master_person_id, b.master_person_id) and c.is_minor)
              and (select count(*) from connect_account x
                where x.person_id in (a.master_person_id, b.master_person_id) and x.sent_hash is not null) < 2 as free
            from source_identity a join source_identity b
              on b.data_mode = a.data_mode and b.email_hash = a.email_hash and b.panel <> a.panel
                and b.master_person_id <> a.master_person_id
                and (b.created_at, b.id) < (a.created_at, a.id)
            where a.data_mode = ${dataMode} and a.source_active and b.source_active
              and not exists (select 1 from panel_membership m
                where m.master_person_id = b.master_person_id and m.panel = a.panel and m.status <> 'deleted')
              and not exists (select 1 from identity_match_candidate c where c.status = 'rejected'
                and ((c.source_identity_id = a.id and c.candidate_person_id = b.master_person_id)
                  or (c.source_identity_id = b.id and c.candidate_person_id = a.master_person_id)))
          )
          select distinct on (id) * from pair p
          where free or not exists (select 1 from identity_match_candidate c
            where c.status = 'pending' and (c.source_identity_id = p.id and c.candidate_person_id = p."to"
              or c.candidate_person_id = p."from" and c.source_identity_id in
                (select i.id from source_identity i where i.master_person_id = p."to")))
          order by id, free desc limit ${RECHECK}`);
        for (const r of rows) {
          if (!r.free) {
            await this.database.db.insert(identityMatchCandidates).values({
              dataMode,
              sourceIdentityId: r.id,
              candidatePersonId: r.to,
              rule: 'exact_email_keyed_hash',
            });
            out.toReview++;
            continue;
          }
          try {
            await this.joinPair(dataMode, r.id, r.from, r.to);
            out.joined++;
          } catch (e) {
            // an earlier pair of this look moved one of the two; the next look sees them as they are now
            if (!(e instanceof ConflictException)) throw e;
          }
        }
      } finally {
        await client.query('select pg_advisory_unlock(hashtext($1))', [RECHECK_LOCK]);
      }
    } finally {
      client.release();
    }
    if (out.joined + out.toReview)
      this.log.log(`same e-mail on two panels: ${out.joined} joined, ${out.toReview} to review`);
    return out;
  }
  private async joinPair(dataMode: DataMode, identityId: string, fromPersonId: string, toPersonId: string) {
    const actor: Actor = { id: null, ip: null };
    const reason = 'Both panels confirmed the same e-mail';
    const moved = await this.database.db.transaction(async (tx) => {
      const [now] = await tx
        .select({ person: sourceIdentities.masterPersonId })
        .from(sourceIdentities)
        .where(eq(sourceIdentities.id, identityId))
        .for('update');
      if (now?.person !== fromPersonId) throw new ConflictException('Moved meanwhile');
      const had = await tx
        .update(identityMatchCandidates)
        .set({ status: 'approved', decidedAt: new Date() })
        .where(
          and(
            eq(identityMatchCandidates.sourceIdentityId, identityId),
            eq(identityMatchCandidates.candidatePersonId, toPersonId),
            eq(identityMatchCandidates.status, 'pending'),
          ),
        )
        .returning({ id: identityMatchCandidates.id });
      const [made] = had.length
        ? had
        : await tx
            .insert(identityMatchCandidates)
            .values({
              dataMode,
              sourceIdentityId: identityId,
              candidatePersonId: toPersonId,
              rule: 'exact_email_keyed_hash',
              status: 'approved',
              decidedAt: new Date(),
            })
            .returning({ id: identityMatchCandidates.id });
      return this.move(tx, identityId, toPersonId, 'merge', reason, actor, made!.id);
    });
    await this.settleMatches([moved.fromPersonId, moved.toPersonId]);
    await this.repairAnswerOwners(moved.identity);
    await this.audit.record({
      actorId: null,
      actorType: 'system',
      action: 'identity.merged',
      targetType: 'master_person',
      targetId: moved.toPersonId,
      metadata: { sourceIdentityId: identityId, panel: moved.identity.panel, fromPersonId, automatic: true },
      reason,
    });
  }

  /**
   * Two people an admin found to be one: every panel account of the second goes to the first. Accounts on the same panel
   * are never put together, so with one of those the two people stay two; `false` says so.
   */
  async joinPersons(
    toPersonId: string,
    fromPersonId: string,
    reason: string,
    actor: Actor,
  ): Promise<boolean> {
    if (toPersonId === fromPersonId) return true;
    const moved = await this.database.db.transaction(async (tx) => {
      await tx.execute(
        sql`select id from master_person where id in (${toPersonId}::uuid, ${fromPersonId}::uuid) order by id for update`,
      );
      const theirs = async (id: string) =>
        tx
          .select({ id: sourceIdentities.id, panel: sourceIdentities.panel })
          .from(sourceIdentities)
          .where(eq(sourceIdentities.masterPersonId, id));
      const [to, from] = [await theirs(toPersonId), await theirs(fromPersonId)];
      if (from.some((f) => to.some((t) => t.panel === f.panel))) return null;
      const out = [];
      for (const f of from) out.push(await this.move(tx, f.id, toPersonId, 'merge', reason, actor, null));
      return out;
    });
    if (!moved) return false;
    await this.settleMatches([toPersonId, fromPersonId]);
    for (const m of moved) {
      const answersMoved = await this.repairAnswerOwners(m.identity);
      await this.audit.record({
        actorId: actor.id,
        actorType: 'admin',
        action: 'identity.merged',
        targetType: 'master_person',
        targetId: toPersonId,
        metadata: {
          sourceIdentityId: m.identity.id,
          panel: m.identity.panel,
          fromPersonId,
          answersMoved,
          reason,
        },
        ip: actor.ip,
      });
    }
    return true;
  }
  /** Matches still waiting between people who are one now have nothing left to decide. */
  private async settleMatches(ids: string[]) {
    await this.database.db.execute(sql`
      update identity_match_candidate c set status = 'approved', decided_at = now()
      from source_identity s
      where c.status = 'pending' and s.id = c.source_identity_id
        and s.master_person_id in (${sql.join(
          ids.map((i) => sql`${i}::uuid`),
          sql`, `,
        )})
        and (c.candidate_person_id = s.master_person_id or exists (select 1 from identity_link_event e
          where e.from_person_id = c.candidate_person_id and e.to_person_id = s.master_person_id and e.action = 'merge'
            and not exists (select 1 from source_identity x where x.master_person_id = c.candidate_person_id)))`);
  }

  /** Points this identity's answers and answer history at the person that owns it in Postgres. Idempotent. */
  async repairAnswerOwners(identity: {
    id: string;
    dataMode: DataMode;
    panel: PanelCode;
    sourceMemberId: string;
  }): Promise<number> {
    const current = await this.database.db.query.sourceIdentities.findFirst({
      where: eq(sourceIdentities.id, identity.id),
      columns: { masterPersonId: true },
    });
    if (!current) return 0;
    const key = {
      dataMode: identity.dataMode,
      panel: identity.panel,
      sourceMemberId: identity.sourceMemberId,
    };
    const set = { $set: { personId: current.masterPersonId } };
    const a = await this.mongo.profileAnswers.updateMany(
      { ...key, personId: { $ne: current.masterPersonId } },
      set,
    );
    await this.mongo.answerHistory.updateMany({ ...key, personId: { $ne: current.masterPersonId } }, set);
    return a.modifiedCount;
  }

  private async move(
    tx: Db,
    identityId: string,
    toPersonId: string,
    action: 'merge' | 'unmerge',
    reason: string | null,
    actor: Actor,
    candidateId: string | null,
  ) {
    const identity = await tx.query.sourceIdentities.findFirst({
      where: eq(sourceIdentities.id, identityId),
    });
    if (!identity) throw new NotFoundException();
    const fromPersonId = identity.masterPersonId;
    if (fromPersonId === toPersonId)
      throw new ConflictException('This identity already belongs to that person');
    const to = await tx.query.masterPersons.findFirst({ where: eq(masterPersons.id, toPersonId) });
    if (!to || to.dataMode !== identity.dataMode) throw new NotFoundException('Person not found');
    if (action === 'merge' && to.status === 'merged')
      throw new ConflictException(
        'That person has since been merged into another one; review the newer match',
      );
    // One live account per panel per person: two accounts on the same panel stay two memberships of two people.
    const clash = await tx
      .select({ id: panelMemberships.id })
      .from(panelMemberships)
      .where(
        and(
          eq(panelMemberships.masterPersonId, toPersonId),
          eq(panelMemberships.panel, identity.panel),
          ne(panelMemberships.status, 'deleted'),
        ),
      )
      .limit(1);
    if (clash.length)
      throw new ConflictException(
        `That person already has a ${identity.panel.toUpperCase()} membership; accounts on the same panel are not merged`,
      );
    const p = identity.panel;
    await tx
      .update(sourceIdentities)
      .set({ masterPersonId: toPersonId, updatedAt: new Date() })
      .where(eq(sourceIdentities.id, identityId));
    await tx
      .update(panelMemberships)
      .set({ masterPersonId: toPersonId, updatedAt: new Date() })
      .where(eq(panelMemberships.sourceIdentityId, identityId));
    // This panel's categories and consents follow the identity. A leftover row of a deleted account on the same
    // panel gives way to the moving one.
    await tx.execute(sql`
      delete from category_membership t using category_membership f
      where t.master_person_id = ${toPersonId} and f.master_person_id = ${fromPersonId}
        and t.panel = ${p} and f.panel = ${p} and t.category = f.category`);
    await tx.execute(sql`
      update category_membership set master_person_id = ${toPersonId}
      where master_person_id = ${fromPersonId} and panel = ${p}`);
    await tx.execute(sql`
      delete from consent_record t using consent_record f
      where t.master_person_id = ${toPersonId} and f.master_person_id = ${fromPersonId}
        and t.panel = ${p} and f.panel = ${p} and t.purpose = f.purpose and t.data_mode = f.data_mode`);
    await tx.execute(sql`
      update consent_record set master_person_id = ${toPersonId}
      where master_person_id = ${fromPersonId} and panel = ${p}`);
    await tx.insert(identityLinkEvents).values({
      dataMode: identity.dataMode,
      action,
      sourceIdentityId: identityId,
      fromPersonId,
      toPersonId,
      candidateId,
      reason,
      actorId: actor.id,
    });
    await recomputePerson(tx, fromPersonId);
    await recomputePerson(tx, toPersonId);
    return { identity, fromPersonId, toPersonId };
  }
}
