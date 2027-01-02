import { createHmac } from 'node:crypto';
import { sql } from 'drizzle-orm';
import {
  connectAccessOf,
  type ConnectAccess,
  type ConnectAccessAccount,
  type ConnectAccessCount,
  type ConnectAccessCounts,
  type DataMode,
} from '@madp/contracts';
import type { FieldCrypto } from '../crypto/field-crypto.js';
import type { Database } from '../db/database.js';

const ADULT_AGE = 18;
/** The youngest a teen can be, also with teens switched on. */
const MIN_AGE = 13;

export interface ConnectScope {
  dataMode: DataMode;
  /** Who may use SampConnect: panels, member types, countries and rules. */
  access: ConnectAccess;
  /** Single members who are always in or always out. */
  exceptions: Map<string, boolean>;
  /** The member types with their neutral code. */
  segments: Map<string, string>;
  /** Those of them that are for teens. */
  minors: Set<string>;
  nameStyle: 'initial' | 'full';
  /** The panel accounts an admin picked to open SampConnect, by identity, and when. */
  doors: Map<string, number>;
  /** SampConnect's own key for comparing e-mails. Null from a build that doesn't compare them. */
  emailSalt: string | null;
}

/** A person as MADP wants them in SampConnect. `held`: MADP can't tell yet, so nothing is sent. */
export interface ConnectPerson {
  personId: string;
  audience: 'adult' | 'teen';
  active: boolean;
  held: string | null;
  /** The one panel account that opens SampConnect. */
  accounts: { panel: string; memberId: string }[];
  /** Those that could open it as well, and don't: one person, one door. */
  shut: { panel: string; memberId: string }[];
  segments: string[];
  /**
   * What goes to SampConnect: name, photo, city and country, as on the panel. No e-mail, phone, date of birth, panel
   * answers or segment names; of a teen only the first name. The basic profile follows once a member agreed to
   * SampConnect's terms (connect-basics.ts).
   */
  payload: {
    personId: string;
    displayName: string;
    audience: 'adult' | 'teen';
    active: boolean;
    /** SampConnect is on for this teen; it makes no account for one without it. */
    teenAccess: boolean;
    accounts: { panel: string; externalUserId: string }[];
    noticeAt: string | null;
    optedOutAt: string | null;
    guardianConsentAt: string | null;
    place: { country: string | null; city: string | null } | null;
    photo: { panel: string; path: string } | null;
    groups: string[];
    host: boolean;
    mergedFrom: string[];
    /** Keyed hashes of the e-mails their panels checked, so nobody gets a second account. Never the e-mail. */
    emailKeys?: string[];
  };
}

const GMAIL = new Set(['gmail.com', 'googlemail.com']);
/** One mailbox, one spelling, exactly as SampConnect does it (its packages/contracts/src/email-key.ts). */
export function mailboxOf(email: string): string | null {
  const s = email.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
  const at = s.lastIndexOf('@');
  if (at < 1 || at === s.length - 1) return null;
  let local = s.slice(0, at);
  let domain = s.slice(at + 1).replace(/\.$/, '');
  if (!domain || domain.endsWith('.invalid')) return null;
  const plus = local.indexOf('+');
  if (plus > 0) local = local.slice(0, plus);
  if (GMAIL.has(domain)) {
    domain = 'gmail.com';
    local = local.replaceAll('.', '');
  }
  return local ? `${local}@${domain}` : null;
}

/** SampConnect's panel ids know no underscore. */
export const connectPanelId = (panel: string) => panel.replaceAll('_', '-');

/** A first name, with the initial or the whole last name. Never something that looks like contact data. */
export function connectName(first: string | null, last: string | null, style: 'initial' | 'full'): string {
  const clean = (v: string | null) => {
    const s = (v ?? '').replace(/\p{C}/gu, '').replace(/\s+/g, ' ').trim();
    return /[@/\\<>]|\d{4}/.test(s) ? '' : s;
  };
  const f = clean(first);
  const l = clean(last);
  const name = f && l ? `${f} ${style === 'full' ? l : `${[...l][0]!.toUpperCase()}.`}` : f || l;
  return [...name].slice(0, 60).join('') || 'Member';
}

/** Full years on `now`. With only the birth year, the youngest and the oldest the person can be. */
export function ageOn(dob: string | null, birthYear: number | null, now: Date): [number, number] | null {
  const d = dob && /^\d{4}-\d{2}-\d{2}/.test(dob) ? new Date(`${dob.slice(0, 10)}T00:00:00Z`) : null;
  if (d && !Number.isNaN(d.getTime())) {
    const had =
      now.getUTCMonth() > d.getUTCMonth() ||
      (now.getUTCMonth() === d.getUTCMonth() && now.getUTCDate() >= d.getUTCDate());
    const age = now.getUTCFullYear() - d.getUTCFullYear() - (had ? 0 : 1);
    return [age, age];
  }
  const y = birthYear ? now.getUTCFullYear() - birthYear : null;
  return y === null ? null : [y - 1, y];
}

/** Country and city only: no state, street or postcode. */
function placeOf(r: { country: string | null; city: string | null }) {
  const country = /^[a-z]{2}$/i.test(r.country ?? '') ? r.country!.toUpperCase() : null;
  const city = (r.city ?? '').replace(/\p{C}/gu, '').trim();
  const clean = city && !/[@/\\<>]|\d{4}/.test(city) ? [...city].slice(0, 80).join('') : null;
  return country || clean ? { country, city: clean } : null;
}

interface Row extends Record<string, unknown> {
  id: string;
  personId: string;
  /** When the panel account was made; without that date, when it came into MADP. */
  since: Date | string;
  addedAt: Date | string;
  email: string | null;
  emailVerified: boolean;
  panel: string;
  memberId: string;
  active: boolean;
  first: string | null;
  last: string | null;
  dob: string | null;
  birthYear: number | null;
  country: string | null;
  city: string | null;
  photo: string | null;
  noticeAt: Date | string | null;
  optedOutAt: Date | string | null;
  consentAt: Date | string | null;
  declinedAt: Date | string | null;
  categories: { category: string; isMinor: boolean }[] | null;
}
const ms = (v: Date | string | null) => (v ? new Date(v).getTime() : 0);
const iso = (n: number) => (n ? new Date(n).toISOString() : null);

/**
 * The account that opens SampConnect comes first: the one an admin picked, otherwise the panel account that was made
 * first (Kunal, 30 Dec 2026). Whoever is first and may not use it is passed over.
 */
function byDoor<T extends Pick<Row, 'id' | 'since' | 'addedAt'>>(rows: T[], doors: Map<string, number>): T[] {
  return [...rows].sort(
    (a, b) =>
      (doors.get(b.id) ?? 0) - (doors.get(a.id) ?? 0) ||
      ms(a.since) - ms(b.since) ||
      ms(a.addedAt) - ms(b.addedAt) ||
      (a.id < b.id ? -1 : 1),
  );
}
const WHEN = sql`s.id, coalesce(s.source_created_at, s.created_at) as since, s.created_at as "addedAt"`;

/**
 * The next people in id order (or just `after.ids`), as SampConnect should have them. A person is in while at least one of their accounts is
 * active on a panel and in a segment that are switched on; only the first of those accounts is sent (byDoor).
 */
export async function readPeople(
  database: Database,
  crypto: FieldCrypto,
  scope: ConnectScope,
  after: string | null | { ids: string[] },
  limit: number,
  now = new Date(),
): Promise<{ people: ConnectPerson[]; last: string | null }> {
  const only = after && typeof after === 'object' ? after.ids : null;
  const { rows } = await database.db.execute<Row>(sql`
    with p as (
      select m.id from master_person m
      where m.data_mode = ${scope.dataMode} and m.status <> 'guardian' ${typeof after === 'string' ? sql`and m.id > ${after}::uuid` : sql``}
        ${only ? sql`and m.id in (${sql.join(only.length ? only.map((i) => sql`${i}::uuid`) : [sql`null`], sql`, `)})` : sql``}
        and exists (select 1 from source_identity s where s.master_person_id = m.id)
      order by m.id limit ${limit}
    )
    select ${WHEN}, s.master_person_id as "personId", s.panel, s.source_member_id as "memberId", s.source_active as active,
      s.email_enc as email, s.email_verification = 'verified' as "emailVerified", s.first_name_enc as first, s.last_name_enc as last, s.date_of_birth_enc as dob, s.birth_year as "birthYear",
      s.country, s.city, s.photo_path_enc as photo,
      a.notice_at as "noticeAt", a.opted_out_at as "optedOutAt",
      a.guardian_consent_at as "consentAt", a.guardian_declined_at as "declinedAt",
      (select json_agg(json_build_object('category', c.category, 'isMinor', c.is_minor))
         from category_membership c where c.master_person_id = s.master_person_id and c.panel = s.panel) as categories
    from p join source_identity s on s.master_person_id = p.id
    left join connect_answer a on a.data_mode = s.data_mode and a.panel = s.panel and a.member_id = s.source_member_id
    order by s.master_person_id, s.panel, s.source_member_id`);
  const by = new Map<string, Row[]>();
  for (const r of rows) by.set(r.personId, [...(by.get(r.personId) ?? []), r]);
  const merged = await mergedInto(database, [...by.keys()]);
  const people = [...by].map(([id, rs]) =>
    personOf(id, byDoor(rs, scope.doors), scope, crypto, merged.get(id) ?? [], now),
  );
  return { people, last: [...by.keys()].at(-1) ?? null };
}

/** The country as the panels compare it: two capitals, or nothing. */
export const countryCode = (v: string | null) => (/^[a-z]{2}$/i.test(v ?? '') ? v!.toUpperCase() : null);
type Types = Pick<ConnectScope, 'segments' | 'minors'>;
/** Of a teen only the types for teens count: a type for adults never opens anything for them. */
const typesOf = (r: Pick<Row, 'categories'>, known: Types, teen: boolean) =>
  [...new Set((r.categories ?? []).map((c) => c.category))]
    .filter((s) => known.segments.has(s) && known.minors.has(s) === teen)
    .sort();
const asAccount = (
  r: Pick<Row, 'country' | 'panel'>,
  segments: string[],
  teen: boolean,
): ConnectAccessAccount => ({ country: countryCode(r.country), panel: r.panel, segments, teen });
/** One sign of a minor anywhere is enough, also on a panel that is not switched on. */
function ageCheck(rows: Pick<Row, 'categories' | 'dob' | 'birthYear'>[], crypto: FieldCrypto, now: Date) {
  const cats = rows.flatMap((r) => r.categories ?? []);
  const ages = rows.flatMap((r) => {
    const age = ageOn(crypto.decrypt(r.dob), r.birthYear, now);
    return age ? [age] : [];
  });
  const teen = cats.some((c) => c.isMinor) || ages.some(([youngest]) => youngest < ADULT_AGE);
  return { teen, child: ages.some(([, oldest]) => oldest < MIN_AGE), unknown: !cats.length };
}

/** People who are the same for every access setting, counted together. */
export interface PopulationGroup {
  people: number;
  kind: 'adult' | 'teen' | 'unknown';
  accounts: ConnectAccessAccount[];
  /** Always in or always out. */
  always: boolean | null;
}
/** Everybody with a working panel account, in a few hundred groups, so any setting can be counted without a new read. */
export async function readPopulation(
  database: Database,
  crypto: FieldCrypto,
  dataMode: DataMode,
  known: Types,
  exceptions: Map<string, boolean>,
  doors: Map<string, number>,
  now = new Date(),
): Promise<PopulationGroup[]> {
  const out = new Map<string, PopulationGroup>();
  for (let after = '00000000-0000-0000-0000-000000000000'; ;) {
    type Lean = Pick<
      Row,
      | 'id'
      | 'since'
      | 'addedAt'
      | 'personId'
      | 'panel'
      | 'active'
      | 'dob'
      | 'birthYear'
      | 'country'
      | 'categories'
    >;
    const { rows } = await database.db.execute<Lean & Record<string, unknown>>(sql`
      with p as (
        select m.id from master_person m where m.data_mode = ${dataMode} and m.status <> 'guardian' and m.id > ${after}::uuid
          and exists (select 1 from source_identity s where s.master_person_id = m.id)
        order by m.id limit 2000)
      select ${WHEN}, s.master_person_id as "personId", s.panel, s.source_active as active, s.date_of_birth_enc as dob,
        s.birth_year as "birthYear", s.country,
        (select json_agg(json_build_object('category', c.category, 'isMinor', c.is_minor))
           from category_membership c where c.master_person_id = s.master_person_id and c.panel = s.panel) as categories
      from p join source_identity s on s.master_person_id = p.id order by s.master_person_id, s.panel, s.source_member_id`);
    if (!rows.length) return [...out.values()];
    const by = new Map<string, Lean[]>();
    for (const r of rows) by.set(r.personId, [...(by.get(r.personId) ?? []), r]);
    for (const [id, rs] of by) {
      const { teen, child, unknown } = ageCheck(rs, crypto, now);
      const accounts = byDoor(rs, doors)
        .filter((r) => r.active)
        .map((r) => asAccount(r, typesOf(r, known, teen), teen));
      if (!accounts.length) continue;
      const kind = unknown ? 'unknown' : teen ? 'teen' : 'adult';
      const always = child ? false : (exceptions.get(id) ?? null);
      const key = JSON.stringify([kind, always, accounts]);
      const g = out.get(key);
      if (g) g.people++;
      else out.set(key, { people: 1, kind, accounts, always });
    }
    after = rows.at(-1)!.personId;
  }
}

/** How many people a setting lets in. The same decision as for the accounts themselves. */
export function countAccess(groups: PopulationGroup[], access: ConnectAccess, at: Date): ConnectAccessCounts {
  const out: ConnectAccessCounts = {
    total: { people: 0, open: 0 },
    teens: { people: 0, open: 0 },
    unknown: 0,
    countries: {},
    panels: {},
    segments: {},
    at: at.toISOString(),
  };
  const add = (to: Record<string, ConnectAccessCount>, key: string, n: number, open: boolean) => {
    const c = (to[key] ??= { people: 0, open: 0 });
    c.people += n;
    if (open) c.open += n;
  };
  for (const g of groups) {
    if (g.kind === 'unknown') {
      out.unknown += g.people;
      continue;
    }
    const opens = g.accounts.map(
      (a) =>
        g.always !== false &&
        a.segments.length > 0 &&
        (g.always && !a.teen ? !access.panelsOff.includes(a.panel) : connectAccessOf(access, a).open),
    );
    const door = opens.indexOf(true);
    const any = door >= 0;
    out.total.people += g.people;
    if (any) out.total.open += g.people;
    if (g.kind === 'teen') {
      out.teens.people += g.people;
      if (any) out.teens.open += g.people;
    }
    add(out.countries, g.accounts[0]!.country ?? '', g.people, any);
    for (const panel of new Set(g.accounts.map((a) => a.panel)))
      add(
        out.panels,
        panel,
        g.people,
        // one person, one door
        any && g.accounts[door]!.panel === panel,
      );
    for (const s of new Set(g.accounts.flatMap((a) => a.segments)))
      add(
        out.segments,
        s,
        g.people,
        g.accounts.some((a, i) => a.segments.includes(s) && opens[i]),
      );
  }
  return out;
}

function personOf(
  personId: string,
  rows: Row[],
  scope: ConnectScope,
  crypto: FieldCrypto,
  mergedFrom: string[],
  now: Date,
): ConnectPerson {
  const onPanel = rows.filter((r) => !scope.access.panelsOff.includes(r.panel));
  const { teen, child, unknown } = ageCheck(rows, crypto, now);
  const types = (r: Row) => typesOf(r, scope, teen);
  // A member who is always in still needs a working account of a known type on a panel that is on; it lets no teen in.
  const always = scope.exceptions.get(personId);
  const open =
    always === false
      ? []
      : onPanel.filter(
          (r) =>
            r.active &&
            types(r).length &&
            ((always && !teen) || connectAccessOf(scope.access, asAccount(r, types(r), teen)).open),
        );
  const used = open.length ? open : onPanel;
  const births = rows.map((r) => [crypto.decrypt(r.dob), r.birthYear] as const);
  const held =
    child && open.length
      ? 'Younger than 13 by the date of birth on file'
      : unknown && always !== false && onPanel.some((r) => r.active)
        ? 'No member type yet, so MADP can’t tell whether they are an adult'
        : null;
  const asPanel = (r: Row) => ({ panel: r.panel, memberId: r.memberId });
  const accounts = used.slice(0, 1).map(asPanel);
  const emails = rows.flatMap((r) => (r.active && r.emailVerified ? [crypto.decrypt(r.email)] : []));
  const mailboxes = emails.flatMap((e) => mailboxOf(e ?? '') ?? []);
  const segments = [...new Set(used.flatMap(types))].sort();
  const named = used.find((r) => r.first || r.last);
  const placed = used.find((r) => placeOf(r));
  const pictured = teen ? undefined : used.find((r) => r.photo);
  const path = crypto.decrypt(pictured?.photo ?? null);
  // A notice they saw as a teen does not count now that they are 18.
  const asAdult = (at: number) =>
    births.every(([dob, year]) => (ageOn(dob, year, new Date(at))?.[0] ?? ADULT_AGE) >= ADULT_AGE);
  const notices = used.map((r) => ms(r.noticeAt)).filter((at) => at && asAdult(at));
  const active = open.length > 0 && !held;
  const consent = Math.max(0, ...used.map((r) => ms(r.consentAt)));
  // A parent's later no on any panel counts for all of them.
  const declined = Math.max(0, ...rows.map((r) => ms(r.declinedAt)));
  return {
    personId,
    audience: teen ? 'teen' : 'adult',
    active,
    held,
    accounts,
    shut: open.slice(1).map(asPanel),
    segments,
    payload: {
      personId,
      displayName: connectName(
        crypto.decrypt(named?.first ?? null),
        // a teen's last name is never sent
        teen ? null : crypto.decrypt(named?.last ?? null),
        scope.nameStyle,
      ),
      audience: teen ? 'teen' : 'adult',
      active,
      teenAccess: teen && active,
      accounts: accounts.map((a) => ({ panel: connectPanelId(a.panel), externalUserId: a.memberId })),
      noticeAt: notices.length ? iso(Math.min(...notices)) : null,
      optedOutAt: iso(Math.max(0, ...rows.map((r) => ms(r.optedOutAt)))),
      guardianConsentAt: teen && consent > declined ? iso(consent) : null,
      place: teen || !placed ? null : placeOf(placed),
      photo: pictured && path ? { panel: connectPanelId(pictured.panel), path } : null,
      groups: segments.map((s) => scope.segments.get(s)!).sort(),
      // members never hold official live sessions; MADP's own team does (Connect.openForStaff)
      host: false,
      mergedFrom,
      // a teen's account is never joined with another one, so nothing is compared
      ...(scope.emailSalt && !teen
        ? {
            emailKeys: [
              ...new Set(
                mailboxes.map((m) => createHmac('sha256', scope.emailSalt!).update(m).digest('hex')),
              ),
            ]
              .sort()
              .slice(0, 20),
          }
        : {}),
    },
  };
}

/** Persons MADP merged into these, also over several steps, who already have an account in SampConnect. */
async function mergedInto(database: Database, ids: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!ids.length) return out;
  const { rows } = await database.db.execute<{ into: string; id: string }>(sql`
    with recursive m(target, id) as (
      select e.to_person_id, e.from_person_id from identity_link_event e
        where e.action = 'merge' and e.to_person_id in (${sql.join(
          ids.map((i) => sql`${i}::uuid`),
          sql`, `,
        )})
      union
      select m.target, e.from_person_id from m join identity_link_event e on e.to_person_id = m.id and e.action = 'merge'
    )
    select distinct m.target as into, m.id from m
      join master_person p on p.id = m.id and p.status = 'merged'
      join connect_account c on c.person_id = m.id and c.sent_hash is not null
      where m.id <> m.target order by m.id`);
  for (const r of rows) out.set(r.into, [...(out.get(r.into) ?? []), r.id].slice(0, 20));
  return out;
}
