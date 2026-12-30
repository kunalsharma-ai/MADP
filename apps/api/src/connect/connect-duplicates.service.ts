import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  CONNECT_MERGE_BLOCKS,
  type ConnectAccountPair,
  type ConnectDoorPage,
  type ConnectDoorQuery,
  type ConnectDoorSave,
  type ConnectMergeAccounts,
  type ConnectMergePage,
  type ConnectMergePreview,
  type ConnectMergeRecord,
  type ConnectTwin,
  type ConnectTwinPage,
  type PanelCode,
} from '@madp/contracts';
import { Database } from '../db/database.js';
import { adminUsers, connectDoors, identityMatchCandidates, sourceIdentities } from '../db/schema.js';
import { IdentityService } from '../identity/identity.service.js';
import { Connect, isUnknownRoute } from './connect.service.js';

const PAGE = 25;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** As SampConnect answers (its packages/contracts/src/account-merge.ts). */
interface RemoteTwins {
  total: number;
  page: number;
  pageSize: number;
  twins: {
    id: string;
    userIds: string[];
    names: string[];
    kinds: ConnectTwin['accounts'][number]['kind'][];
    personIds: (string | null)[];
    email: string | null;
    at: string;
  }[];
}
interface RemotePreview extends ConnectMergePreview {
  keepPersonIds: string[];
  fromPersonIds: string[];
}
type RemoteRecord = Omit<ConnectMergeRecord, 'who'> & { byId: string };
interface RemoteMerges {
  total: number;
  page: number;
  pageSize: number;
  merges: RemoteRecord[];
}

/**
 * One person, one SampConnect account, opened from one panel (Kunal, 30 Dec 2026). SampConnect finds accounts with the
 * same e-mail and joins them; MADP joins its own two persons first, so that only one panel opens the account after it.
 */
@Injectable()
export class ConnectDuplicates {
  constructor(
    private readonly database: Database,
    private readonly connect: Connect,
    private readonly identity: IdentityService,
  ) {}
  private get db() {
    return this.database.db;
  }
  /** Null from a build that does not know this yet. */
  private async ask<T>(actor: string, path: string): Promise<T | null> {
    return (await this.connect.client()).admin<T>(actor, 'GET', path).catch((e) => {
      if (isUnknownRoute(e)) return null;
      throw e;
    });
  }

  async twins(page: number, actor: string): Promise<ConnectTwinPage> {
    const mode = await this.connect.dataMode();
    const [r, toReview] = await Promise.all([
      this.ask<RemoteTwins>(actor, `twins?page=${page}`),
      this.db.$count(
        identityMatchCandidates,
        and(eq(identityMatchCandidates.dataMode, mode), eq(identityMatchCandidates.status, 'pending')),
      ),
    ]);
    const persons = (r?.twins ?? []).flatMap((t) =>
      t.personIds.filter((x): x is string => !!x && UUID.test(x)),
    );
    const panels = new Map<string, PanelCode[]>();
    if (persons.length)
      for (const i of await this.db
        .select({ person: sourceIdentities.masterPersonId, panel: sourceIdentities.panel })
        .from(sourceIdentities)
        .where(inArray(sourceIdentities.masterPersonId, persons))
        .orderBy(sourceIdentities.panel))
        panels.set(i.person, [...(panels.get(i.person) ?? []), i.panel]);
    return {
      supported: r !== null,
      total: r?.total ?? 0,
      page,
      pageSize: r?.pageSize ?? PAGE,
      toReview,
      items: (r?.twins ?? []).map((t) => ({
        id: t.id,
        email: t.email,
        at: t.at,
        accounts: t.userIds.map((id, i) => ({
          id,
          name: t.names[i] ?? 'Member',
          kind: t.kinds[i]!,
          personId: t.personIds[i] ?? null,
          panels: panels.get(t.personIds[i] ?? '') ?? [],
        })),
      })),
    };
  }

  private preview(b: ConnectAccountPair, actor: string) {
    return this.ask<RemotePreview>(actor, `twins/preview?${new URLSearchParams({ a: b.a, b: b.b })}`);
  }
  async look(b: ConnectAccountPair, actor: string): Promise<ConnectMergePreview> {
    const r = await this.preview(b, actor);
    if (!r) throw this.tooOld();
    const { keepPersonIds: _k, fromPersonIds: _f, ...shown } = r;
    return shown;
  }
  private tooOld = () =>
    new ConflictException({
      code: 'too_old',
      message: 'SampConnect runs a build that can’t join accounts yet',
    });

  /** Joins two accounts for good; for 30 days it can be taken back. Nothing is deleted. */
  async merge(b: ConnectMergeAccounts, actor: { id: string; ip: string | null }) {
    const look = await this.preview(b, actor.id);
    if (!look) throw this.tooOld();
    if (look.blocks.length)
      throw new ConflictException({
        code: 'blocked',
        message: look.blocks.map((x) => CONNECT_MERGE_BLOCKS[x] ?? x).join(' '),
      });
    // The persons first: two of them would open the one account from two panels.
    const persons = [...look.keepPersonIds, ...look.fromPersonIds].filter((x) => UUID.test(x));
    const [to, ...others] = persons;
    let separate = false;
    for (const from of others)
      if (!(await this.identity.joinPersons(to!, from, b.reason, actor))) separate = true;
    if (others.length) await this.connect.sendNow(persons, actor.id);
    const c = await this.connect.client();
    const r = await c.admin<RemoteRecord>(actor.id, 'POST', 'merges', { a: b.a, b: b.b, reason: b.reason });
    if (others.length) await this.connect.enforce(actor.id);
    return { mergeId: r.id, persons, separate };
  }

  async merges(page: number, actor: string): Promise<ConnectMergePage> {
    const r = await this.ask<RemoteMerges>(actor, `merges?page=${page}`);
    const names = await this.names((r?.merges ?? []).map((m) => m.byId));
    return {
      supported: r !== null,
      total: r?.total ?? 0,
      page,
      pageSize: r?.pageSize ?? PAGE,
      items: (r?.merges ?? []).map((m) => ({
        id: m.id,
        displayName: m.displayName,
        by: m.by,
        who: m.by === 'admin' ? (names.get(m.byId) ?? 'Team member') : null,
        reason: m.reason,
        state: m.state,
        at: m.at,
        undoUntil: m.undoUntil,
        undoneAt: m.undoneAt,
        counts: m.counts,
        leftAsIs: m.leftAsIs,
      })),
    };
  }
  async undo(id: string, reason: string, actor: string) {
    const c = await this.connect.client();
    return c.admin<RemoteRecord>(actor, 'POST', `merges/${encodeURIComponent(id)}/undo`, { reason });
  }

  // ---- which panel opens it ----
  async doors(q: ConnectDoorQuery): Promise<ConnectDoorPage> {
    const mode = await this.connect.dataMode();
    const several = sql`
      select s.master_person_id as id from source_identity s where s.data_mode = ${mode} and s.source_active
      group by 1 having count(*) > 1`;
    const picked = sql`select i.master_person_id from connect_door d join source_identity i on i.id = d.source_identity_id
      where d.data_mode = ${mode}`;
    const where = sql`
      ${q.show === 'chosen' ? sql`p.id in (${picked})` : sql`true`}
      and ${
        !q.q
          ? sql`true`
          : UUID.test(q.q)
            ? sql`p.id = ${q.q}::uuid`
            : sql`p.id in (select master_person_id from source_identity where data_mode = ${mode} and source_member_id = ${q.q})`
      }`;
    const [totals, page] = await Promise.all([
      this.db.execute<{ total: number; chosen: number }>(sql`
        with p as (${several}) select count(*) filter (where ${where})::int as total,
          count(*) filter (where p.id in (${picked}))::int as chosen from p`),
      this.db.execute<{ id: string }>(sql`
        with p as (${several}) select p.id from p where ${where} order by p.id
        limit ${PAGE} offset ${(q.page - 1) * PAGE}`),
    ]);
    const ids = page.rows.map((r) => r.id);
    const [people, rows, chosen] = await Promise.all([
      this.connect.doorsOf(ids),
      ids.length
        ? this.db.select().from(sourceIdentities).where(inArray(sourceIdentities.masterPersonId, ids))
        : [],
      ids.length
        ? this.db
            .select({ door: connectDoors, person: sourceIdentities.masterPersonId })
            .from(connectDoors)
            .innerJoin(sourceIdentities, eq(sourceIdentities.id, connectDoors.sourceIdentityId))
            .where(inArray(sourceIdentities.masterPersonId, ids))
            .orderBy(connectDoors.chosenAt)
        : [],
    ]);
    // after a merge there can be two; the last one counts
    const last = new Map(chosen.map((c) => [c.person, c]));
    const names = await this.names([...last.values()].map((c) => c.door.chosenBy ?? ''));
    return {
      total: totals.rows[0]?.total ?? 0,
      chosen: totals.rows[0]?.chosen ?? 0,
      page: q.page,
      pageSize: PAGE,
      items: ids.map((personId) => {
        const p = people.get(personId);
        const door = p?.active ? p.accounts[0] : undefined;
        const c = last.get(personId);
        return {
          personId,
          accounts: rows
            .filter((r) => r.masterPersonId === personId)
            .map((r) => ({
              id: r.id,
              panel: r.panel,
              memberId: r.sourceMemberId,
              since: (r.sourceCreatedAt ?? r.createdAt).toISOString(),
              exact: r.sourceCreatedAt !== null,
              active: r.sourceActive,
              opens: door?.panel === r.panel && door.memberId === r.sourceMemberId,
              addedAt: r.createdAt.getTime(),
            }))
            .sort((a, b) => a.since.localeCompare(b.since) || a.addedAt - b.addedAt)
            .map(({ addedAt: _a, ...a }) => a),
          chosen: c
            ? {
                id: c.door.sourceIdentityId,
                by: names.get(c.door.chosenBy ?? '') ?? null,
                at: c.door.chosenAt.toISOString(),
                reason: c.door.reason,
              }
            : null,
        };
      }),
    };
  }

  /** Stays until an admin changes it. The account, its chats and its points are the same from either panel. */
  async pick(b: ConnectDoorSave, actor: string) {
    const mode = await this.connect.dataMode();
    const mine = await this.db
      .select({
        id: sourceIdentities.id,
        panel: sourceIdentities.panel,
        active: sourceIdentities.sourceActive,
      })
      .from(sourceIdentities)
      .where(and(eq(sourceIdentities.dataMode, mode), eq(sourceIdentities.masterPersonId, b.personId)));
    if (!mine.length) throw new NotFoundException('MADP does not know this person');
    const to = b.accountId ? mine.find((m) => m.id === b.accountId) : null;
    if (b.accountId && !to) throw new NotFoundException('This account is not theirs');
    if (to && !to.active) throw new BadRequestException('This panel account is closed');
    const before = await this.db.transaction(async (tx) => {
      const had = await tx
        .delete(connectDoors)
        .where(
          inArray(
            connectDoors.sourceIdentityId,
            mine.map((m) => m.id),
          ),
        )
        .returning();
      if (to)
        await tx
          .insert(connectDoors)
          .values({ sourceIdentityId: to.id, dataMode: mode, reason: b.reason, chosenBy: actor });
      return had.sort((x, y) => +y.chosenAt - +x.chosenAt)[0] ?? null;
    });
    const panelOf = (id?: string | null) => mine.find((m) => m.id === id)?.panel ?? 'first_account';
    return {
      before: panelOf(before?.sourceIdentityId),
      after: panelOf(to?.id),
      panels: await this.connect.enforce(actor),
    };
  }

  private async names(ids: string[]): Promise<Map<string, string>> {
    const known = [...new Set(ids.map((x) => x.replace(/^madp:/, '')))].filter((x) => UUID.test(x));
    if (!known.length) return new Map();
    const rows = await this.db
      .select({ id: adminUsers.id, name: adminUsers.displayName, email: adminUsers.email })
      .from(adminUsers)
      .where(inArray(adminUsers.id, known));
    return new Map(rows.flatMap((r) => [r.id, `madp:${r.id}`].map((k) => [k, r.name || r.email] as const)));
  }
}
