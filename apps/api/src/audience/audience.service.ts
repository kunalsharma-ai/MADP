import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { ApiEnv } from '@madp/config';
import {
  AGE_BANDS,
  AUDIENCE_GENDERS,
  DEVICE_KINDS,
  DEVICE_SYSTEMS,
  countryAliases,
  normaliseCountry,
  TZ_ALIASES,
  type AttributeFilter,
  type CountCell,
  type CountsRequest,
  type CountsResponse,
  type DataMode,
  type GeoRequest,
  type GeoResponse,
  type OverlapResponse,
  type PanelCode,
  type SurveyAudience,
  STUDENT_ATTRIBUTES,
  STUDENT_OTHER,
  STUDENT_QUESTIONS,
  studentAttribute,
  TEEN_AGE_MAX,
  TEEN_AGE_MIN,
} from '@madp/contracts';
import { API_ENV } from '../common/tokens.js';
import { Database } from '../db/database.js';
import { ConnectorRegistry } from '../connectors/connector-registry.js';
import { attributeDefinitions, sourceQuestionMappings } from '../db/schema.js';
import { Mongo } from '../mongo/mongo.js';
import { FieldCrypto } from '../crypto/field-crypto.js';
import { ageFrom } from '../engagement/gate.js';
import { memberKey, studentMembers } from '../students/student-members.js';

/** Age this calendar year from the person's birth year, as one of AGE_BANDS. */
export const AGE_BAND_SQL = sql.raw(`(case
  when mp.birth_year is null then 'unknown'
  when extract(year from current_date)::int - mp.birth_year < 18 then 'under-18'
  when extract(year from current_date)::int - mp.birth_year < 25 then '18-24'
  when extract(year from current_date)::int - mp.birth_year < 35 then '25-34'
  when extract(year from current_date)::int - mp.birth_year < 45 then '35-44'
  when extract(year from current_date)::int - mp.birth_year < 55 then '45-54'
  when extract(year from current_date)::int - mp.birth_year < 65 then '55-64'
  else '65+' end)`);
/** Panels write gender in their own words; fold it to AUDIENCE_GENDERS. */
const GENDER_SQL = sql.raw(`(case lower(trim(coalesce(mp.gender, '')))
  when '' then 'unknown'
  when 'female' then 'female' when 'f' then 'female' when 'woman' then 'female'
  when 'male' then 'male' when 'm' then 'male' when 'man' then 'male'
  else 'other' end)`);

/** Folds rows whose keys mean the same place (a person has one country, so the counts add up). */
function mergeRows<T extends { key: string; n: string }>(rows: T[], norm: (k: string) => string): T[] {
  const out = new Map<string, T>();
  for (const r of rows) {
    const key = norm(r.key);
    const cur = out.get(key);
    out.set(key, cur ? { ...cur, n: String(Number(cur.n) + Number(r.n)) } : { ...r, key });
  }
  return [...out.values()];
}

/** Old IANA names folded to today's (Asia/Calcutta is Asia/Kolkata), in SQL so each person counts once. */
const TZ_SQL = sql.raw(
  `(case coalesce(nullif(si.timezone, ''), 'unknown') ${Object.entries(TZ_ALIASES)
    .map(([a, b]) => `when '${a}' then '${b}'`)
    .join(' ')} else coalesce(nullif(si.timezone, ''), 'unknown') end)`,
);

/** Country rows stored as names ("india") join their code's row; each person has one country, so numbers add. */
function mergeGeo<T extends { key: string; people: string; t2o: string; mfr: string; mho: string }>(
  rows: T[],
): T[] {
  const out = new Map<string, T>();
  for (const r of rows) {
    const key = r.key === 'unknown' ? r.key : (normaliseCountry(r.key) ?? 'unknown');
    const c = out.get(key);
    const add = (a: string, b: string) => String(Number(a) + Number(b));
    out.set(
      key,
      c
        ? {
            ...c,
            people: add(c.people, r.people),
            t2o: add(c.t2o, r.t2o),
            mfr: add(c.mfr, r.mfr),
            mho: add(c.mho, r.mho),
          }
        : { ...r, key },
    );
  }
  return [...out.values()].sort((a, b) => Number(b.people) - Number(a.people) || a.key.localeCompare(b.key));
}

type ResolvedFilter = NonNullable<CountsResponse['attributeFilters']>[number];

export interface CountsCaller {
  permissions: readonly string[];
}

@Injectable()
export class AudienceService {
  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly database: Database,
    private readonly registry: ConnectorRegistry,
    private readonly mongo: Mongo,
    private readonly crypto: FieldCrypto,
  ) {}

  /**
   * Resolves canonical attribute filters to the set of master person ids that match all of them, using only
   * APPROVED source question mappings (pending suggestions never affect counts). Returns null when no
   * attribute filter was given.
   *
   * Scale note: the person set is passed to SQL as an array. That is fine for DEMO and early live volumes;
   * a materialised attribute read model replaces it in M3 (docs/IMPLEMENTATION_PLAN.md).
   */
  async resolveAttributes(
    mode: DataMode,
    filters: AttributeFilter[],
    caller: CountsCaller | undefined,
    purpose?: string,
  ): Promise<{ personIds: string[]; resolved: ResolvedFilter[] } | null> {
    if (!filters.length) return null;
    const db = this.database.db;
    const defs = await db.query.attributeDefinitions.findMany({
      where: inArray(
        attributeDefinitions.key,
        filters.map((f) => f.key),
      ),
    });
    const defByKey = new Map(defs.map((d) => [d.key, d]));
    const study = filters.filter((f) => studentAttribute(f.key));
    const now = study.length ? new Set((await studentMembers(this.database, this.mongo, mode, this.codes())).map(memberKey)) : null;
    let people: Set<string> | null = null;
    const resolved: ResolvedFilter[] = [];
    for (const f of filters) {
      const own = studentAttribute(f.key);
      if (own) {
        const matched = await this.studentsWith(mode, own.question, f.values, now!);
        resolved.push({ key: f.key, sensitivity: 'standard', approvedMappings: matched.panels.length, panels: matched.panels });
        const before: Set<string> = people ?? matched.people;
        people = new Set([...before].filter((id) => matched.people.has(id)));
        continue;
      }
      const def = defByKey.get(f.key);
      if (!def) throw new NotFoundException(`Unknown attribute ${f.key}`);
      if (def.sensitivity === 'special_category' && !caller?.permissions.includes('health.sensitive.read')) {
        throw new ForbiddenException(`Filtering on ${f.key} requires health.sensitive.read`);
      }
      if (def.sensitivity === 'special_category' && caller && !purpose) {
        throw new ForbiddenException(`Filtering on ${f.key} needs a stated purpose (purpose)`);
      }
      const mappings = await db
        .select()
        .from(sourceQuestionMappings)
        .where(
          and(
            eq(sourceQuestionMappings.dataMode, mode),
            eq(sourceQuestionMappings.attributeKey, f.key),
            eq(sourceQuestionMappings.status, 'approved'),
          ),
        );
      resolved.push({
        key: f.key,
        sensitivity: def.sensitivity,
        approvedMappings: mappings.length,
        panels: [...new Set(mappings.map((m) => m.panel))].sort(),
      });
      const wanted = new Set(f.values);
      const matched = new Set<string>();
      for (const m of mappings) {
        // A value map translates source codes to canonical values; without one, values are taken as-is.
        const valueMap = (m.valueMap ?? null) as Record<string, string> | null;
        const answers = this.mongo.profileAnswers.find(
          {
            dataMode: mode,
            panel: m.panel,
            sourceQuestionId: m.sourceQuestionId,
            questionVersion: m.questionVersion,
          },
          { projection: { personId: 1, values: 1 } },
        );
        for await (const a of answers) {
          if (a.values.some((v) => wanted.has(valueMap?.[v] ?? v))) matched.add(a.personId);
        }
      }
      const current: Set<string> = people ?? matched;
      people = new Set([...current].filter((id) => matched.has(id)));
    }
    return { personIds: [...(people ?? [])], resolved };
  }

  private codes(): PanelCode[] {
    return this.registry.all().map((s) => s.connector.panel);
  }

  /** People who are students now and gave one of these answers to a student question. */
  private async studentsWith(dataMode: DataMode, question: string, values: string[], now: Set<string>) {
    const people = new Set<string>();
    const panels = new Set<PanelCode>();
    const answers = this.mongo.profileAnswers.find(
      { dataMode, panel: { $in: this.codes() }, sourceQuestionId: question, values: { $in: values } },
      { projection: { panel: 1, sourceMemberId: 1, personId: 1 } },
    );
    for await (const a of answers)
      if (now.has(memberKey(a))) {
        people.add(a.personId);
        panels.add(a.panel);
      }
    return { people, panels: [...panels].sort() };
  }

  private readonly studentLists = new Map<string, { at: number; lists: Map<string, { value: string; label: string }[]> }>();
  /**
   * What each student attribute can be filtered on: the list of its question, then what students on these panels
   * answered (schools, degrees, branches ... and names added in MADP), the most common first. Kept for five minutes.
   */
  async studentOptions(dataMode: DataMode, panels: readonly PanelCode[], max: number) {
    const key = `${dataMode}|${[...panels].sort().join('+')}|${max}`;
    const kept = this.studentLists.get(key);
    if (kept && Date.now() - kept.at < 300_000) return kept.lists;
    const seen = await this.mongo.profileAnswers
      .aggregate<{ _id: { q: string; v: string }; n: number }>([
        { $match: { dataMode, panel: { $in: [...panels] }, sourceQuestionId: { $in: STUDENT_ATTRIBUTES.map((a) => a.question) } } },
        { $unwind: '$values' },
        { $group: { _id: { q: '$sourceQuestionId', v: '$values' }, n: { $sum: 1 } } },
        { $sort: { n: -1, '_id.v': 1 } },
      ])
      .toArray();
    const lists = new Map(
      STUDENT_ATTRIBUTES.map((a) => {
        const q = STUDENT_QUESTIONS.find((x) => x.name === a.question)!;
        const mine = seen.filter((s) => s._id.q === a.question && s._id.v !== STUDENT_OTHER && s._id.v.length <= 200);
        const all = [...new Set([...q.list, ...mine.map((s) => s._id.v)])].slice(0, max - 1);
        const options = all.map((value) => ({ value, label: value }));
        return [a.key, q.other && all.length ? [...options, { value: STUDENT_OTHER, label: 'Other' }] : options];
      }),
    );
    this.studentLists.set(key, { at: Date.now(), lists });
    return lists;
  }

  /** LIVE as soon as any panel is live; DEMO otherwise. Counts are never computed across both modes. */
  defaultMode(): DataMode {
    return this.registry.all().some((s) => s.dataMode === 'live') ? 'live' : 'demo';
  }

  /**
   * The memberships of one family audience: parents with an active permission for a teen of 13 to 17, or those teens,
   * narrowed to the teens' ages. Null for adults, who need no list. Ages come from the encrypted birth dates, so they
   * are worked out here and not in SQL. Students are found by their own answer about employment.
   */
  async family(
    mode: DataMode,
    audience: SurveyAudience | undefined,
    ages?: number[],
    now = new Date(),
  ): Promise<string[] | null> {
    if (!audience || audience === 'adults') return null;
    if (audience === 'students')
      return (await studentMembers(this.database, this.mongo, mode, this.codes())).map((s) => s.membershipId);
    const { rows } = await this.database.db.execute<{ parent: string; teen: string; dob: string | null }>(sql`
      select g.panel_membership_id as parent, gt.teen_membership_id as teen, si.date_of_birth_enc as dob
      from guardian_teen gt join guardian g on g.id = gt.guardian_id
        join panel_membership tm on tm.id = gt.teen_membership_id join source_identity si on si.id = tm.source_identity_id
      where g.data_mode = ${mode} and g.active and gt.active and tm.status = 'active'`);
    const out = new Set<string>();
    for (const r of rows) {
      const age = ageFrom(this.crypto.decrypt(r.dob), now);
      if (age === null || age < TEEN_AGE_MIN || age > TEEN_AGE_MAX || (ages?.length && !ages.includes(age)))
        continue;
      out.add(audience === 'parents' ? r.parent : r.teen);
    }
    return [...out];
  }

  /** `memberships`: the family audience from `family()`; parents without an account of their own count there. */
  where(
    mode: DataMode,
    f: CountsRequest,
    personIds: string[] | null = null,
    memberships: string[] | null = null,
  ): SQL {
    const parts: SQL[] = [
      sql`pm.data_mode = ${mode}`,
      memberships
        ? sql`pm.status in ('active', 'guardian') and pm.id = any(${`{${memberships.join(',')}}`}::uuid[])`
        : sql`pm.status = 'active'`,
    ];
    // Passed as one array literal parameter (drizzle would expand a JS array into a value list).
    if (personIds) parts.push(sql`pm.master_person_id = any(${`{${personIds.join(',')}}`}::uuid[])`);
    if (f.panels?.length)
      parts.push(
        sql`pm.panel::text in (${sql.join(
          f.panels.map((p) => sql`${p}`),
          sql`, `,
        )})`,
      );
    if (f.countries?.length) {
      // Rows synced before country names were folded to codes ("india") still match their code.
      const wanted = [...new Set(f.countries.flatMap((c) => [c.toLowerCase(), ...countryAliases(c)]))];
      parts.push(
        sql`lower(trim(mp.country)) in (${sql.join(
          wanted.map((c) => sql`${c}`),
          sql`, `,
        )})`,
      );
    }
    if (f.verifiedEmailOnly) parts.push(sql`si.email_verification = 'verified'`);
    if (f.ageBands?.length)
      parts.push(
        sql`${AGE_BAND_SQL} in (${sql.join(
          f.ageBands.map((b) => sql`${b}`),
          sql`, `,
        )})`,
      );
    if (f.genders?.length)
      parts.push(
        sql`${GENDER_SQL} in (${sql.join(
          f.genders.map((g) => sql`${g}`),
          sql`, `,
        )})`,
      );
    const oneOf = (column: SQL, values: readonly string[]) =>
      sql`${column} in (${sql.join(
        values.map((v) => sql`${v}`),
        sql`, `,
      )})`;
    if (f.devices?.length) parts.push(oneOf(sql`si.device_kind`, f.devices));
    if (f.operatingSystems?.length) parts.push(oneOf(sql`si.device_os`, f.operatingSystems));
    if (f.categories?.length) {
      parts.push(sql`exists (select 1 from category_membership cm2 where cm2.master_person_id = pm.master_person_id and cm2.panel = pm.panel
        and cm2.category::text in (${sql.join(
          f.categories.map((c) => sql`${c}`),
          sql`, `,
        )}))`);
    }
    return sql.join(parts, sql` and `);
  }

  async counts(
    f: CountsRequest & { audience?: SurveyAudience; teenAges?: number[] },
    mode: DataMode = this.defaultMode(),
    minimumCellSize = this.env.MIN_CELL_SIZE,
    caller?: CountsCaller,
  ): Promise<CountsResponse> {
    const db = this.database.db;
    const family = await this.family(mode, f.students ? 'students' : f.audience, f.teenAges);
    const attr = await this.resolveAttributes(mode, f.attributes ?? [], caller, f.purpose);
    const ids = attr?.personIds ?? null;
    if (f.audience === 'teens' && attr?.resolved.some((r) => r.sensitivity === 'special_category'))
      throw new ForbiddenException('Teens are never counted by health or other special-category answers');
    // Counts narrowed by health or other special-category answers use a larger minimum cell.
    if (attr?.resolved.some((r) => r.sensitivity === 'special_category'))
      minimumCellSize = Math.max(minimumCellSize, this.env.SENSITIVE_MIN_CELL_SIZE);
    const base = sql`from panel_membership pm join master_person mp on mp.id = pm.master_person_id join source_identity si on si.id = pm.source_identity_id where ${this.where(mode, f, ids, family)}`;
    const catFilter = f.categories?.length
      ? sql`and cm.category::text in (${sql.join(
          f.categories.map((c) => sql`${c}`),
          sql`, `,
        )})`
      : sql``;
    // One pass over the matching memberships, kept for the totals and every breakdown.
    const rows = (
      await db.execute<{ kind: string; key: string; n: string }>(sql`
        with hit as materialized (
          select pm.master_person_id as person, pm.panel, coalesce(mp.country, 'unknown') as country,
            ${AGE_BAND_SQL} as age, ${GENDER_SQL} as gender,
            coalesce(si.device_kind, 'unknown') as device, coalesce(si.device_os, 'unknown') as os ${base}),
        cat as (
          select distinct cm.master_person_id as person, cm.category::text as category
          from category_membership cm join hit on hit.person = cm.master_person_id and hit.panel = cm.panel
          where cm.data_mode = ${mode} ${catFilter})
        select 'total' as kind, 'people' as key, count(distinct person) as n from hit
        union all select 'total', 'memberships', count(*) from hit
        union all select 'total', 'categories', count(*) from cat
        union all (select 'panel', panel::text, count(distinct person) from hit group by 2)
        union all (select 'country', country, count(distinct person) from hit group by 2)
        union all (select 'category', category, count(distinct person) from cat group by 2)
        union all (select 'age', age, count(distinct person) from hit group by 2)
        union all (select 'gender', gender, count(distinct person) from hit group by 2)
        union all (select 'device', device, count(distinct person) from hit group by 2)
        union all (select 'os', os, count(distinct person) from hit group by 2)`)
    ).rows;
    const total = (key: string) => Number(rows.find((r) => r.kind === 'total' && r.key === key)?.n ?? 0);
    const part = (kind: string) => rows.filter((r) => r.kind === kind);
    const byKey = (a: { key: string }, b: { key: string }) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
    const byPanel = part('panel').sort(byKey);
    const byCountry = mergeRows(part('country'), (k) =>
      k === 'unknown' ? k : (normaliseCountry(k) ?? 'unknown'),
    ).sort((a, b) => Number(b.n) - Number(a.n) || byKey(a, b));
    const byCategory = part('category').sort(byKey);
    const order = (keys: readonly string[]) => (a: { key: string }, b: { key: string }) =>
      keys.indexOf(a.key) - keys.indexOf(b.key);
    const byAge = part('age').sort(order(AGE_BANDS));
    const byGender = part('gender').sort(order(AUDIENCE_GENDERS));
    const panels = f.panels?.length ? f.panels : this.registry.all().map((x) => x.panel);
    const sync = await db.execute<{ min: Date | null; max: Date | null }>(sql`
      select min(last_success_at) as min, max(last_success_at) as max from sync_checkpoint
      where data_mode = ${mode} and stream = 'respondents' and panel::text in (${sql.join(
        panels.map((p) => sql`${p}`),
        sql`, `,
      )})`);

    const cell = (rows: { key: string; n: string }[]): CountCell[] =>
      rows.map(({ key, n }) => {
        const v = Number(n);
        const suppressed = v > 0 && v < minimumCellSize;
        return { key, value: suppressed ? null : v, suppressed };
      });
    const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);
    return {
      dataMode: mode,
      uniquePeople: total('people'),
      panelMemberships: total('memberships'),
      categoryMemberships: total('categories'),
      byPanel: cell(byPanel),
      byCategory: cell(byCategory),
      byCountry: cell(byCountry),
      byAge: cell(byAge),
      byGender: cell(byGender),
      byDevice: cell(part('device').sort(order([...DEVICE_KINDS, 'unknown']))),
      bySystem: cell(part('os').sort(order([...DEVICE_SYSTEMS, 'unknown']))),
      minimumCellSize,
      computedAt: new Date().toISOString(),
      freshestSourceSyncAt: iso(sync.rows[0]?.max),
      oldestSourceSyncAt: iso(sync.rows[0]?.min),
      ...(attr ? { attributeFilters: attr.resolved } : {}),
    };
  }

  /** Narrowing filters shared by geo and overlap: the counts filters plus attribute matches and their cell size. */
  private async scope(f: CountsRequest, mode: DataMode, minimumCellSize: number, caller?: CountsCaller) {
    const attr = await this.resolveAttributes(mode, f.attributes ?? [], caller, f.purpose);
    if (attr?.resolved.some((r) => r.sensitivity === 'special_category'))
      minimumCellSize = Math.max(minimumCellSize, this.env.SENSITIVE_MIN_CELL_SIZE);
    const hide = (v: number) => v > 0 && v < minimumCellSize;
    const memberships = await this.family(mode, f.students ? 'students' : undefined);
    return { ids: attr?.personIds ?? null, memberships, resolved: attr?.resolved ?? [], minimumCellSize, hide };
  }

  /** Country, then state or province, then city. Unique people per place, split by panel, small cells hidden. */
  async geo(
    f: GeoRequest,
    mode: DataMode = this.defaultMode(),
    caller?: CountsCaller,
  ): Promise<GeoResponse & { attributeFilters: unknown[] }> {
    const db = this.database.db;
    const s = await this.scope(f, mode, this.env.MIN_CELL_SIZE, caller);
    const level = f.state ? 'city' : f.country ? 'state' : 'country';
    const place = (c: string) => sql.raw(`coalesce(nullif(mp.${c}, ''), 'unknown')`);
    const col = place(level);
    const narrow = [this.where(mode, { ...f, countries: f.country ? [f.country] : undefined }, s.ids, s.memberships)];
    if (f.state) narrow.push(sql`coalesce(nullif(mp.state, ''), 'unknown') = ${f.state}`);
    const base = sql`from panel_membership pm join master_person mp on mp.id = pm.master_person_id
      join source_identity si on si.id = pm.source_identity_id where ${sql.join(narrow, sql` and `)}`;
    const rows = (
      await db.execute<{ key: string; people: string; t2o: string; mfr: string; mho: string }>(sql`
        select ${col} as key, count(distinct pm.master_person_id) as people,
          count(distinct pm.master_person_id) filter (where pm.panel = 't2o') as t2o,
          count(distinct pm.master_person_id) filter (where pm.panel = 'mfr') as mfr,
          count(distinct pm.master_person_id) filter (where pm.panel = 'mho') as mho
        ${base} group by 1 order by 2 desc, 1`)
    ).rows;
    const [total] = (
      await db.execute<{ n: string }>(sql`select count(distinct pm.master_person_id) as n ${base}`)
    ).rows;
    const tz =
      level === 'city'
        ? []
        : (
            await db.execute<{ key: string; n: string }>(sql`
            select ${TZ_SQL} as key, count(distinct pm.master_person_id) as n
            ${base} group by 1 order by 2 desc, 1 limit 12`)
          ).rows;
    const v = (x: string) => (s.hide(Number(x)) ? null : Number(x));
    return {
      dataMode: mode,
      level,
      country: f.country ?? null,
      state: f.state ?? null,
      uniquePeople: Number(total?.n ?? 0),
      rows: (level === 'country' ? mergeGeo(rows) : rows).map((r) => ({
        key: r.key,
        uniquePeople: v(r.people),
        byPanel: { t2o: v(r.t2o), mfr: v(r.mfr), mho: v(r.mho) },
        suppressed: s.hide(Number(r.people)),
      })),
      timezones: tz.map((t) => ({ key: t.key, people: v(t.n) })),
      minimumCellSize: s.minimumCellSize,
      computedAt: new Date().toISOString(),
      attributeFilters: s.resolved,
    };
  }

  /** Which panel combinations people hold, and how the five categories overlap. Never adds memberships. */
  async overlap(
    f: CountsRequest,
    mode: DataMode = this.defaultMode(),
    caller?: CountsCaller,
  ): Promise<OverlapResponse & { attributeFilters: unknown[] }> {
    const db = this.database.db;
    const s = await this.scope(f, mode, this.env.MIN_CELL_SIZE, caller);
    const w = this.where(mode, f, s.ids, s.memberships);
    const base = sql`from panel_membership pm join master_person mp on mp.id = pm.master_person_id join source_identity si on si.id = pm.source_identity_id where ${w}`;
    const combos = (
      await db.execute<{ key: string; n: string }>(sql`
        select key, count(*) as n from (
          select string_agg(distinct pm.panel::text, '+' order by pm.panel::text) as key ${base} group by pm.master_person_id
        ) x group by 1 order by 2 desc, 1`)
    ).rows;
    const matrix = (
      await db.execute<{ a: string; b: string; n: string }>(sql`
        with c as (
          select distinct cm.master_person_id as id, cm.category::text as cat from category_membership cm
          where cm.data_mode = ${mode} and exists (
            select 1 from panel_membership pm join master_person mp on mp.id = pm.master_person_id join source_identity si on si.id = pm.source_identity_id
            where pm.master_person_id = cm.master_person_id and pm.panel = cm.panel and ${w}))
        select a.cat as a, b.cat as b, count(*) as n from c a join c b on a.id = b.id group by 1, 2 order by 1, 2`)
    ).rows;
    const [total] = (
      await db.execute<{ n: string }>(sql`select count(distinct pm.master_person_id) as n ${base}`)
    ).rows;
    const cell = (n: string) => ({
      people: s.hide(Number(n)) ? null : Number(n),
      suppressed: s.hide(Number(n)),
    });
    return {
      dataMode: mode,
      uniquePeople: Number(total?.n ?? 0),
      panelCombinations: combos.map((c) => ({ panels: c.key.split('+'), ...cell(c.n) })),
      categoryMatrix: matrix.map((m) => ({ a: m.a, b: m.b, ...cell(m.n) })),
      minimumCellSize: s.minimumCellSize,
      computedAt: new Date().toISOString(),
      attributeFilters: s.resolved,
    };
  }
}
