import { sql } from 'drizzle-orm';
import type { DataMode, PanelCode } from '@madp/contracts';
import type { FieldCrypto } from '../crypto/field-crypto.js';
import type { Database } from '../db/database.js';

/** Under this age nobody gets an account, whatever a panel says. */
const MIN_AGE = 13;
const ADULT_AGE = 18;

export interface ConnectScope {
  dataMode: DataMode;
  /** Panels whose members get an account. */
  panels: PanelCode[];
  /** Segments that are in, with their neutral code. */
  segments: Map<string, { code: string; enabled: boolean }>;
  nameStyle: 'initial' | 'full';
}

/** A person as MADP wants them in SampConnect. `held`: MADP can't tell yet, so nothing is sent. */
export interface ConnectPerson {
  personId: string;
  audience: 'adult' | 'teen';
  active: boolean;
  held: string | null;
  accounts: { panel: string; memberId: string }[];
  segments: string[];
  /**
   * What goes to SampConnect: name, photo, city and country, as on the panel. No e-mail, phone, date of birth, panel
   * answers or segment names; of a teen only the first name.
   */
  payload: {
    personId: string;
    displayName: string;
    audience: 'adult' | 'teen';
    active: boolean;
    accounts: { panel: string; externalUserId: string }[];
    noticeAt: string | null;
    optedOutAt: string | null;
    guardianConsentAt: string | null;
    place: { country: string | null; city: string | null } | null;
    photo: { panel: string; path: string } | null;
    groups: string[];
    host: boolean;
    mergedFrom: string[];
  };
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
  personId: string;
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
 * The next people in id order (or just `after.ids`), as SampConnect should have them. A person is in while at least one of their accounts is
 * active on a panel and in a segment that are switched on; only those accounts are sent.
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
      where m.data_mode = ${scope.dataMode} ${typeof after === 'string' ? sql`and m.id > ${after}::uuid` : sql``}
        ${only ? sql`and m.id in (${sql.join(only.length ? only.map((i) => sql`${i}::uuid`) : [sql`null`], sql`, `)})` : sql``}
        and exists (select 1 from source_identity s where s.master_person_id = m.id)
      order by m.id limit ${limit}
    )
    select s.master_person_id as "personId", s.panel, s.source_member_id as "memberId", s.source_active as active,
      s.first_name_enc as first, s.last_name_enc as last, s.date_of_birth_enc as dob, s.birth_year as "birthYear",
      s.country, s.city, s.photo_path_enc as photo,
      a.notice_at as "noticeAt", a.opted_out_at as "optedOutAt", a.guardian_consent_at as "consentAt",
      a.guardian_declined_at as "declinedAt",
      (select json_agg(json_build_object('category', c.category, 'isMinor', c.is_minor))
         from category_membership c where c.master_person_id = s.master_person_id and c.panel = s.panel) as categories
    from p join source_identity s on s.master_person_id = p.id
    left join connect_answer a on a.data_mode = s.data_mode and a.panel = s.panel and a.member_id = s.source_member_id
    order by s.master_person_id, s.panel, s.source_member_id`);
  const by = new Map<string, Row[]>();
  for (const r of rows) by.set(r.personId, [...(by.get(r.personId) ?? []), r]);
  const merged = await mergedInto(database, [...by.keys()]);
  const people = [...by].map(([id, rs]) => personOf(id, rs, scope, crypto, merged.get(id) ?? [], now));
  return { people, last: [...by.keys()].at(-1) ?? null };
}

function personOf(
  personId: string,
  rows: Row[],
  scope: ConnectScope,
  crypto: FieldCrypto,
  mergedFrom: string[],
  now: Date,
): ConnectPerson {
  const onPanel = rows.filter((r) => scope.panels.includes(r.panel));
  const open = onPanel.filter(
    (r) => r.active && (r.categories ?? []).some((c) => scope.segments.get(c.category)?.enabled),
  );
  const used = open.length ? open : onPanel;
  const cats = rows.flatMap((r) => r.categories ?? []);
  const ages = rows
    .map((r) => ageOn(crypto.decrypt(r.dob), r.birthYear, now))
    .filter((a): a is [number, number] => a !== null);
  // One sign of a minor anywhere is enough, also on a panel that is not switched on.
  const teen = cats.some((c) => c.isMinor) || ages.some(([youngest]) => youngest < ADULT_AGE);
  const held = ages.some(([, oldest]) => oldest < MIN_AGE)
    ? 'Younger than 13 by the date of birth on file'
    : !cats.length && onPanel.some((r) => r.active)
      ? 'No member type yet, so MADP can’t tell an adult from a teen'
      : null;
  const accounts = used.map((r) => ({ panel: r.panel, memberId: r.memberId }));
  const segments = [...new Set(used.flatMap((r) => (r.categories ?? []).map((c) => c.category)))]
    .filter((s) => scope.segments.get(s)?.enabled)
    .sort();
  const named = used.find((r) => r.first || r.last);
  const placed = used.find((r) => placeOf(r));
  const pictured = teen ? undefined : used.find((r) => r.photo);
  const path = crypto.decrypt(pictured?.photo ?? null);
  const consent = Math.max(0, ...used.map((r) => ms(r.consentAt)));
  // A parent's later no on any panel counts for all of them.
  const declined = Math.max(0, ...rows.map((r) => ms(r.declinedAt)));
  const notices = used.map((r) => ms(r.noticeAt)).filter(Boolean);
  const active = open.length > 0 && !held;
  return {
    personId,
    audience: teen ? 'teen' : 'adult',
    active,
    held,
    accounts,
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
      accounts: accounts.map((a) => ({ panel: connectPanelId(a.panel), externalUserId: a.memberId })),
      noticeAt: notices.length ? iso(Math.min(...notices)) : null,
      optedOutAt: iso(Math.max(0, ...rows.map((r) => ms(r.optedOutAt)))),
      guardianConsentAt: consent > declined ? iso(consent) : null,
      place: teen || !placed ? null : placeOf(placed),
      photo: pictured && path ? { panel: connectPanelId(pictured.panel), path } : null,
      groups: segments.map((s) => scope.segments.get(s)!.code).sort(),
      // members never hold official live sessions; MADP's own team does (Connect.openForStaff)
      host: false,
      mergedFrom,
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
