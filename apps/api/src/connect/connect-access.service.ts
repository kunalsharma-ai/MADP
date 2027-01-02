import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, count, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import {
  CONNECT_COUNTRIES,
  CONNECT_PARENT_DAYS,
  teensOpenedBy,
  type ConnectAccess,
  type ConnectAccessCounts,
  type ConnectAccessHistory,
  type ConnectAccessView,
  type ConnectCountryChecks,
  type ConnectExceptionEnd,
  type ConnectExceptionPage,
  type ConnectExceptionQuery,
  type ConnectExceptionSave,
  type ConnectParentPage,
  type ConnectParentQuery,
  type ConnectParentState,
} from '@madp/contracts';
import { FieldCrypto } from '../crypto/field-crypto.js';
import { Database } from '../db/database.js';
import {
  adminUsers,
  audienceSegments,
  auditEvents,
  connectAnswers,
  connectExceptions,
  connectSettings,
  masterPersons,
  sourceIdentities,
} from '../db/schema.js';
import { countAccess, readPopulation, type PopulationGroup } from './connect-people.js';
import { Connect } from './connect.service.js';

const PAGE = 50;
/** People are read again after this long; settings are always counted fresh. */
const POPULATION_MS = 60_000;
const ACTIONS = {
  'connect.access.save': 'saved',
  'connect.access.discard': 'discarded',
  'connect.access.apply': 'applied',
  'connect.access.member_open': 'member_open',
  'connect.access.member_close': 'member_closed',
  'connect.access.member_reset': 'member_reset',
} as const;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * SampConnect Access & Eligibility Management (asked for by Kunal on 29 Dec 2026): who may use SampConnect, by country,
 * panel, member type, any mix, and single members. "Save" keeps a draft for the team; "Apply" puts it live. Connect
 * carries it out: the panels hide the menu and refuse the address, and SampConnect closes the accounts without deleting
 * anything, so switching on again brings everything back.
 */
@Injectable()
export class ConnectAccessControl {
  private population: { mode: string; key: string; at: Date; groups: Promise<PopulationGroup[]> } | null =
    null;

  constructor(
    private readonly database: Database,
    private readonly crypto: FieldCrypto,
    private readonly connect: Connect,
  ) {}
  private get db() {
    return this.database.db;
  }

  private async counts(
    settings: ConnectAccess[],
    known: { segments: Map<string, string>; minors: Set<string> },
  ): Promise<ConnectAccessCounts[]> {
    const mode = await this.connect.dataMode();
    const exceptions = await this.connect.exceptions(mode);
    const doors = await this.connect.doors(mode);
    const key = JSON.stringify([[...known.segments.keys()], [...known.minors], [...exceptions], [...doors]]);
    const had = this.population;
    if (!had || had.mode !== mode || had.key !== key || Date.now() - +had.at > POPULATION_MS) {
      const groups = readPopulation(this.database, this.crypto, mode, known, exceptions, doors);
      const now = { mode, key, at: new Date(), groups };
      this.population = now;
      groups.catch(() => {
        if (this.population === now) this.population = null;
      });
    }
    const { groups, at } = this.population!;
    const people = await groups;
    return settings.map((x) => countAccess(people, x, at));
  }

  async view(): Promise<ConnectAccessView> {
    const facts = await this.connect.accessFacts();
    const [s] = await this.db.select().from(connectSettings).where(eq(connectSettings.id, 'connect'));
    const live = await this.connect.access();
    const draft = s?.accessDraft ?? null;
    const [[now, then], segments, names, exceptions] = await Promise.all([
      this.counts(draft ? [live, draft] : [live], facts),
      this.db
        .select({
          key: audienceSegments.key,
          label: audienceSegments.label,
          minors: audienceSegments.minors,
        })
        .from(audienceSegments)
        .where(eq(audienceSegments.status, 'active'))
        .orderBy(audienceSegments.sort, audienceSegments.key),
      this.names([s?.accessDraftBy, s?.accessAppliedBy]),
      this.db
        .select({ allow: connectExceptions.allow, n: count() })
        .from(connectExceptions)
        .where(eq(connectExceptions.dataMode, await this.connect.dataMode()))
        .groupBy(connectExceptions.allow),
    ]);
    const of = (allow: boolean) => exceptions.find((x) => x.allow === allow)?.n ?? 0;
    return {
      open: facts.open,
      live,
      draft,
      version: s?.accessVersion ?? 0,
      draftBy: (s?.accessDraftBy && names.get(s.accessDraftBy)) || null,
      appliedAt: s?.accessAppliedAt?.toISOString() ?? null,
      appliedBy: (s?.accessAppliedBy && names.get(s.accessAppliedBy)) || null,
      panels: facts.rows.map((p) => ({
        code: p.panel,
        name: facts.name(p.panel),
        supported: facts.supported(p.panel),
        problem: p.enabled ? null : this.connect.cantSwitchOn(p),
      })),
      segments,
      otherCountries: Object.keys(now!.countries)
        .filter((c) => c && !CONNECT_COUNTRIES.includes(c))
        .sort(),
      counts: { live: now!, draft: then ?? null },
      exceptions: { open: of(true), closed: of(false) },
    };
  }

  private async names(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
    const want = [...new Set(ids.filter((x): x is string => Boolean(x)))];
    if (!want.length) return new Map();
    const rows = await this.db
      .select({ id: adminUsers.id, name: adminUsers.displayName })
      .from(adminUsers)
      .where(inArray(adminUsers.id, want));
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  private stale(): never {
    throw new ConflictException({
      code: 'changed_meanwhile',
      message:
        'Somebody changed these settings meanwhile. The page shows the newest ones now; please look again.',
    });
  }

  /** Keeps a draft. Nothing changes for members. A draft like the live settings is no draft. */
  async save(access: ConnectAccess, version: number, actor: string) {
    await this.connect.access(); // makes sure the row is there
    const known = await this.connect.accessFacts();
    const panels = new Set(known.rows.map((p) => p.panel));
    const bad = [...access.panelsOff, ...access.rules.flatMap((r) => r.panels)].find((p) => !panels.has(p));
    if (bad) throw new BadRequestException(`Unknown panel ${bad}`);
    const types = [...access.segmentsOff, ...access.teensOn, ...access.rules.flatMap((r) => r.segments)];
    const odd = types.find((x) => !known.segments.has(x));
    if (odd) throw new BadRequestException(`Unknown member type ${odd}`);
    if (
      access.segmentsOff.some((x) => known.minors.has(x)) ||
      access.teensOn.some((x) => !known.minors.has(x))
    )
      throw new BadRequestException('Teens have their own list');
    const live = await this.connect.access();
    const [before] = await this.db.select().from(connectSettings).where(eq(connectSettings.id, 'connect'));
    const same = JSON.stringify(access) === JSON.stringify(pick(live));
    const r = await this.db
      .update(connectSettings)
      .set({
        accessDraft: same ? null : access,
        accessDraftBy: same ? null : actor,
        accessVersion: version + 1,
      })
      .where(and(eq(connectSettings.id, 'connect'), eq(connectSettings.accessVersion, version)));
    if (!r.rowCount) this.stale();
    return { before: before?.accessDraft ?? pick(live), after: access };
  }

  async discard(version: number) {
    const [before] = await this.db.select().from(connectSettings).where(eq(connectSettings.id, 'connect'));
    const r = await this.db
      .update(connectSettings)
      .set({ accessDraft: null, accessDraftBy: null, accessVersion: version + 1 })
      .where(and(eq(connectSettings.id, 'connect'), eq(connectSettings.accessVersion, version)));
    if (!r.rowCount) this.stale();
    return { before: before?.accessDraft ?? null, after: pick(await this.connect.access()) };
  }

  async apply(version: number, actor: string, teens: boolean) {
    const [s] = await this.db.select().from(connectSettings).where(eq(connectSettings.id, 'connect'));
    if (!s || s.accessVersion !== version) this.stale();
    const draft = s.accessDraft;
    if (!draft) throw new ConflictException('There is nothing saved to apply');
    const before = pick(await this.connect.access());
    const minors = [...(await this.connect.accessFacts()).minors];
    const had = teensOpenedBy(before, minors);
    if (!teens && teensOpenedBy(draft, minors).some((x) => !had.includes(x)))
      throw new ConflictException({
        code: 'confirm_teens',
        message:
          'These settings open SampConnect for members under 18. Read the warning and tick the box first.',
      });
    // taken first, so a second click or a second admin finds nothing left to apply
    const r = await this.db
      .update(connectSettings)
      .set({ accessVersion: version + 1 })
      .where(and(eq(connectSettings.id, 'connect'), eq(connectSettings.accessVersion, version)));
    if (!r.rowCount) this.stale();
    const panels = await this.connect.applyAccess(draft, actor);
    await this.db
      .update(connectSettings)
      .set({
        accessDraft: null,
        accessDraftBy: null,
        accessAppliedAt: new Date(),
        accessAppliedBy: actor,
      })
      .where(eq(connectSettings.id, 'connect'));
    return { before, after: draft, panels };
  }

  // ---- single members ----
  private async personsOf(ids: string[]) {
    const mode = await this.connect.dataMode();
    const found = new Map<string, string[]>();
    const add = (id: string, person: string) => found.set(id, [...(found.get(id) ?? []), person]);
    for (const r of await this.db
      .select({ member: sourceIdentities.sourceMemberId, person: sourceIdentities.masterPersonId })
      .from(sourceIdentities)
      .where(and(eq(sourceIdentities.dataMode, mode), inArray(sourceIdentities.sourceMemberId, ids))))
      if (r.person) add(r.member, r.person);
    const uuids = ids.filter((x) => UUID.test(x)).map((x) => x.toLowerCase());
    if (uuids.length)
      for (const r of await this.db
        .select({ id: masterPersons.id })
        .from(masterPersons)
        .where(and(eq(masterPersons.dataMode, mode), inArray(masterPersons.id, uuids))))
        add(r.id, r.id);
    const unknown = ids.filter((x) => !found.has(x) && !found.has(x.toLowerCase()));
    return { mode, persons: [...new Set([...found.values()].flat())], unknown };
  }

  async setMembers(b: ConnectExceptionSave, actor: string) {
    const { mode, persons, unknown } = await this.personsOf(b.ids);
    if (!persons.length) throw new NotFoundException('MADP knows none of these member ids');
    const set = { allow: b.allow, grp: b.group, reason: b.reason, createdBy: actor, createdAt: new Date() };
    await this.db
      .insert(connectExceptions)
      .values(persons.map((personId) => ({ personId, dataMode: mode, ...set })))
      .onConflictDoUpdate({ target: connectExceptions.personId, set });
    return { persons, unknown, panels: await this.connect.enforce(actor) };
  }
  async endMembers(b: ConnectExceptionEnd, actor: string) {
    const mode = await this.connect.dataMode();
    const gone = await this.db
      .delete(connectExceptions)
      .where(
        and(
          eq(connectExceptions.dataMode, mode),
          b.group ? eq(connectExceptions.grp, b.group) : inArray(connectExceptions.personId, b.personIds),
        ),
      )
      .returning({ id: connectExceptions.personId });
    if (!gone.length) throw new NotFoundException('Nobody of these has a setting of their own');
    return { persons: gone.map((x) => x.id), panels: await this.connect.enforce(actor) };
  }

  /** Panel and member id of these people; no names, as on the People screen of SampConnect. */
  /** The person behind each panel account, by "panel:member id". */
  private async personOfAccounts(rows: { panel: string; memberId: string }[]) {
    const out = new Map<string, string>();
    if (!rows.length) return out;
    const mode = await this.connect.dataMode();
    for (const r of await this.db
      .select({
        id: sourceIdentities.masterPersonId,
        panel: sourceIdentities.panel,
        memberId: sourceIdentities.sourceMemberId,
      })
      .from(sourceIdentities)
      .where(
        and(
          eq(sourceIdentities.dataMode, mode),
          inArray(
            sourceIdentities.sourceMemberId,
            rows.map((x) => x.memberId),
          ),
        ),
      ))
      out.set(`${r.panel}:${r.memberId}`, r.id);
    return out;
  }

  private async accountsOf(ids: string[]) {
    const out = new Map<string, { panel: string; memberId: string }[]>();
    if (!ids.length) return out;
    for (const r of await this.db
      .select({
        id: sourceIdentities.masterPersonId,
        panel: sourceIdentities.panel,
        memberId: sourceIdentities.sourceMemberId,
      })
      .from(sourceIdentities)
      .where(inArray(sourceIdentities.masterPersonId, ids))
      .orderBy(sourceIdentities.panel))
      if (r.id) out.set(r.id, [...(out.get(r.id) ?? []), { panel: r.panel, memberId: r.memberId }]);
    return out;
  }

  async members(q: ConnectExceptionQuery): Promise<ConnectExceptionPage> {
    const mode = await this.connect.dataMode();
    const persons = q.q ? (await this.personsOf([q.q])).persons : null;
    const where = and(
      eq(connectExceptions.dataMode, mode),
      persons
        ? persons.length
          ? inArray(connectExceptions.personId, persons)
          : eq(connectExceptions.grp, q.q)
        : undefined,
    );
    const [total, rows, groups] = await Promise.all([
      this.db.$count(connectExceptions, where),
      this.db
        .select()
        .from(connectExceptions)
        .where(where)
        .orderBy(desc(connectExceptions.createdAt), connectExceptions.personId)
        .limit(PAGE)
        .offset((q.page - 1) * PAGE),
      this.db
        .select({ name: connectExceptions.grp, people: count() })
        .from(connectExceptions)
        .where(and(eq(connectExceptions.dataMode, mode), sql`${connectExceptions.grp} <> ''`))
        .groupBy(connectExceptions.grp)
        .orderBy(connectExceptions.grp),
    ]);
    const [accounts, names] = [
      await this.accountsOf(rows.map((r) => r.personId)),
      await this.names(rows.map((r) => r.createdBy)),
    ];
    return {
      total,
      page: q.page,
      pageSize: PAGE,
      groups,
      items: rows.map((r) => ({
        personId: r.personId,
        allow: r.allow,
        group: r.grp,
        reason: r.reason,
        by: (r.createdBy && names.get(r.createdBy)) || null,
        at: r.createdAt.toISOString(),
        accounts: accounts.get(r.personId) ?? [],
      })),
    };
  }

  /** Teens whose parent was asked, and what the parent said. Only ids: no name, and never the parent's address. */
  async parents(q: ConnectParentQuery): Promise<ConnectParentPage> {
    const mode = await this.connect.dataMode();
    const a = connectAnswers;
    const state = sql<ConnectParentState>`case
      when ${a.guardianDeclinedAt} is not null and ${a.guardianDeclinedAt} >= coalesce(${a.guardianConsentAt}, '-infinity') then 'no'
      when ${a.guardianConsentAt} is not null and ${a.guardianConsentAt} >= coalesce(${a.askedAt}, '-infinity') then 'yes'
      when ${a.askedAt} < now() - make_interval(days => ${CONNECT_PARENT_DAYS}) then 'expired'
      else 'waiting' end`;
    const asked = and(
      eq(a.dataMode, mode),
      sql`coalesce(${a.askedAt}, ${a.guardianConsentAt}, ${a.guardianDeclinedAt}) is not null`,
    );
    const latest = sql`greatest(${a.askedAt}, ${a.guardianConsentAt}, ${a.guardianDeclinedAt})`;
    const [groups, rows] = await Promise.all([
      this.db
        .select({ state, n: count() })
        .from(a)
        .where(asked)
        .groupBy(sql`1`),
      this.db
        .select({
          panel: a.panel,
          memberId: a.memberId,
          state,
          askedAt: a.askedAt,
          yes: a.guardianConsentAt,
          no: a.guardianDeclinedAt,
          join: a.parentJoinAt,
        })
        .from(a)
        .where(and(asked, q.state ? sql`${state} = ${q.state}` : undefined))
        .orderBy(sql`${latest} desc`, a.panel, a.memberId)
        .limit(PAGE)
        .offset((q.page - 1) * PAGE),
    ]);
    const counts = { waiting: 0, expired: 0, yes: 0, no: 0 };
    for (const g of groups) counts[g.state] = g.n;
    const persons = await this.personOfAccounts(rows);
    return {
      counts,
      total: q.state ? counts[q.state] : counts.waiting + counts.expired + counts.yes + counts.no,
      page: q.page,
      pageSize: PAGE,
      items: rows.map((r) => ({
        panel: r.panel,
        memberId: r.memberId,
        personId: persons.get(`${r.panel}:${r.memberId}`) ?? null,
        state: r.state,
        askedAt: r.askedAt?.toISOString() ?? null,
        answeredAt: (r.state === 'no' ? r.no : r.state === 'yes' ? r.yes : null)?.toISOString() ?? null,
        joinAt: r.join?.toISOString() ?? null,
      })),
    };
  }

  // ---- history and the second look at the country ----
  async history(before?: number): Promise<ConnectAccessHistory> {
    const rows = await this.db
      .select({
        id: auditEvents.id,
        at: auditEvents.at,
        actorId: auditEvents.actorId,
        action: auditEvents.action,
        reason: auditEvents.reason,
        before: auditEvents.before,
        after: auditEvents.after,
        metadata: auditEvents.metadata,
      })
      .from(auditEvents)
      .where(
        and(
          inArray(auditEvents.action, Object.keys(ACTIONS)),
          eq(auditEvents.outcome, 'success'),
          before ? lt(auditEvents.id, before) : undefined,
        ),
      )
      .orderBy(desc(auditEvents.id))
      .limit(PAGE + 1);
    const names = await this.names(rows.map((r) => r.actorId));
    const people = (m: unknown) => {
      const n = (m as { people?: unknown } | null)?.people;
      return typeof n === 'number' ? n : null;
    };
    return {
      items: rows.slice(0, PAGE).map((r) => ({
        id: String(r.id),
        at: r.at.toISOString(),
        by: (r.actorId && names.get(r.actorId)) || null,
        action: ACTIONS[r.action as keyof typeof ACTIONS],
        reason: r.reason,
        before: unpack(r.before),
        after: unpack(r.after),
        people: people(r.metadata),
      })),
      next: rows.length > PAGE ? String(rows[PAGE - 1]!.id) : null,
    };
  }

  async countryChecks(actor: string, page: number): Promise<ConnectCountryChecks> {
    const r = await this.connect.countryChecks(actor, page);
    if (!r) return { supported: false, total: 0, page, pageSize: PAGE, items: [] };
    const accounts = await this.accountsOf(r.items.map((x) => x.personId).filter((x) => UUID.test(x)));
    return {
      supported: true,
      ...r,
      items: r.items.map((x) => ({ ...x, accounts: accounts.get(x.personId) ?? [] })),
    };
  }
}

/** The settings in one order, so two that say the same compare as the same. */
const pick = (a: ConnectAccess): ConnectAccess => ({
  countriesOff: a.countriesOff,
  noCountry: a.noCountry,
  panelsOff: a.panelsOff,
  segmentsOff: a.segmentsOff,
  teensOn: a.teensOn ?? [],
  rules: a.rules,
});

/** For the audit log, which keeps at most 200 entries of a list: there are more countries than that. */
export const pack = (a: ConnectAccess | null) =>
  a && {
    ...a,
    countriesOff: a.countriesOff.join(' '),
    rules: a.rules.map((r) => ({ ...r, countries: r.countries.join(' ') })),
  };
const list = (v: string) => (v ? v.split(' ') : []);
const unpack = (v: unknown): ConnectAccess | null => {
  const a = v as ReturnType<typeof pack>;
  return (
    a && {
      ...a,
      countriesOff: list(a.countriesOff),
      rules: a.rules.map((r) => ({ ...r, countries: list(r.countries) })),
    }
  );
};
