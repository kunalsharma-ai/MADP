import { z } from 'zod';
import { PanelCode } from './panels.js';

/**
 * Who may use SampConnect (asked for by Kunal on 29 Dec 2026): by country, panel, member type, any mix of these, and
 * single members. MADP decides; the panels and SampConnect enforce it. Teens are off at the start, and stay off until
 * somebody switches a teen type on by name and confirms it (Kunal, 29 Dec 2026: off by default, but never for good).
 */

/** Every country and territory of ISO 3166-1, and Kosovo, by region. Only for finding them; no access is decided here. */
const CODES = {
  'Asia-Pacific':
    'AF AS AU BD BT BN KH CN CX CC CK FJ PF GU HK IN ID JP KZ KI KP KR KG LA MO MY MV MH FM MN MM NR NP NC NZ NU NF MP PK PW PG PH PN WS SG SB LK TW TJ TH TL TK TO TM TV UZ VU VN WF',
  Europe:
    'AX AL AD AM AT AZ BY BE BA BG HR CY CZ DK EE FO FI FR GE DE GI GR GG HU IS IE IM IT JE XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SJ SE CH UA GB VA',
  'North America':
    'AI AG AW BS BB BZ BM BQ VG CA KY CR CU CW DM DO SV GL GD GP GT HT HN JM MQ MX MS NI PA PR BL KN LC MF PM VC SX TT TC US VI',
  'South America': 'AR BO BR CL CO EC FK GF GY PY PE GS SR UY VE',
  Africa:
    'DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU YT MA MZ NA NE NG RE RW SH ST SN SC SL SO ZA SS SD TZ TG TN UG EH ZM ZW',
  'Middle East': 'BH IR IQ IL JO KW LB OM PS QA SA SY TR AE YE',
  Other: 'AQ BV HM IO TF UM',
} as const;
export type ConnectRegion = keyof typeof CODES;
export const CONNECT_REGIONS = Object.fromEntries(
  Object.entries(CODES).map(([k, v]) => [k, v.split(' ')]),
) as Record<ConnectRegion, string[]>;
export const CONNECT_COUNTRIES: string[] = Object.values(CONNECT_REGIONS).flat();

/** Two letters, so a country that is new in the members' profiles works before it is in the list above. */
const Country = z.string().regex(/^[A-Z]{2}$/, 'a two-letter country code');
const SegmentKey = z.string().regex(/^[a-z][a-z0-9_]{1,31}$/);
const unique = <T>(v: T[]) => [...new Set(v)].sort();

/** An empty list means all of them. */
export const ConnectAccessRule = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{4,40}$/),
  allow: z.boolean(),
  countries: z.array(Country).max(300).transform(unique),
  panels: z.array(PanelCode).max(100).transform(unique),
  segments: z.array(SegmentKey).max(100).transform(unique),
});
export type ConnectAccessRule = z.infer<typeof ConnectAccessRule>;

export const ConnectAccess = z
  .object({
    countriesOff: z.array(Country).max(300).transform(unique),
    /** Members whose profile names no country. */
    noCountry: z.boolean(),
    panelsOff: z.array(PanelCode).max(100).transform(unique),
    /** Member types of adults that are off: a new one is on. */
    segmentsOff: z.array(SegmentKey).max(100).transform(unique),
    /** Member types of teens that are on: a new one is off. */
    teensOn: z.array(SegmentKey).max(100).default([]).transform(unique),
    rules: z.array(ConnectAccessRule).max(200),
  })
  .strict()
  .refine((a) => new Set(a.rules.map((r) => r.id)).size === a.rules.length, 'Two rules have the same id')
  .refine(
    (a) => a.rules.every((r) => r.countries.length + r.panels.length + r.segments.length > 0),
    'A rule needs at least one country, panel or member type',
  );
export type ConnectAccess = z.infer<typeof ConnectAccess>;
/** Open for every adult on every panel that has SampConnect, and for no teen. */
export const CONNECT_ACCESS_DEFAULT: ConnectAccess = {
  countriesOff: [],
  noCountry: true,
  panelsOff: [],
  segmentsOff: [],
  teensOn: [],
  rules: [],
};

const parts = (r: ConnectAccessRule) =>
  Number(r.countries.length > 0) + Number(r.panels.length > 0) + Number(r.segments.length > 0);
/** The first one that fits decides: the most exact rule, and of two equally exact ones the one that closes. */
export const accessRulesInOrder = (rules: ConnectAccessRule[]) =>
  [...rules].sort((a, b) => parts(b) - parts(a) || Number(a.allow) - Number(b.allow));

/** One panel account. Country in capitals; of a teen only the member types for minors. */
export interface ConnectAccessAccount {
  country: string | null;
  panel: string;
  segments: string[];
  teen: boolean;
}
export type ConnectAccessWhy = 'open' | 'panel' | 'rule' | 'segment' | 'country' | 'no_country';

/**
 * May this account use SampConnect? A panel that is off has it for nobody. Then the most exact rule that fits decides,
 * and without one the member's types and country must all be on. The panels decide the same way (contract 1.21.0).
 * A teen only gets in by a teen type that is named: a wider rule that opens something never means them.
 */
export function connectAccessOf(
  a: ConnectAccess,
  who: ConnectAccessAccount,
): { open: boolean; why: ConnectAccessWhy } {
  if (a.panelsOff.includes(who.panel)) return { open: false, why: 'panel' };
  const { segments, teen } = who;
  const rule = accessRulesInOrder(a.rules).find(
    (r) =>
      !(teen && r.allow && !r.segments.length) &&
      (!r.countries.length || (who.country !== null && r.countries.includes(who.country))) &&
      (!r.panels.length || r.panels.includes(who.panel)) &&
      (!r.segments.length || segments.some((s) => r.segments.includes(s))),
  );
  if (rule) return { open: rule.allow, why: rule.allow ? 'open' : 'rule' };
  const typeOff = (s: string) => (teen ? !a.teensOn.includes(s) : a.segmentsOff.includes(s));
  if (!segments.length || segments.some(typeOff)) return { open: false, why: 'segment' };
  if (who.country === null)
    return a.noCountry ? { open: true, why: 'open' } : { open: false, why: 'no_country' };
  return a.countriesOff.includes(who.country) ? { open: false, why: 'country' } : { open: true, why: 'open' };
}

/** What of these settings is open to teens: the types that are on, and the rules that open something for them. */
export const teensOpenedBy = (a: ConnectAccess, minors: string[]) => [
  ...a.teensOn,
  ...a.rules
    .filter((r) => r.allow && r.segments.some((s) => minors.includes(s)))
    .map((r) => JSON.stringify([r.countries, r.panels, r.segments.filter((s) => minors.includes(s))])),
];

// ---- what the screen reads and sends ----
const Reason = z.string().trim().min(5, 'Say why, in a few words').max(500);
/** `version`: the one the admin was looking at, so two admins never overwrite each other. */
const Version = z.number().int().min(0);
/** "Save changes": kept for the team, nothing changes for members yet. */
export const ConnectAccessSave = z.object({ access: ConnectAccess, version: Version });
export type ConnectAccessSave = z.infer<typeof ConnectAccessSave>;
/** "Apply": the saved settings go live on every panel and in SampConnect. */
export const ConnectAccessApply = z.object({
  version: Version,
  reason: Reason,
  /** The admin read the warning and wants teens in. Asked for when these settings open more for teens than before. */
  teens: z.boolean().default(false),
});
export type ConnectAccessApply = z.infer<typeof ConnectAccessApply>;

export interface ConnectAccessCount {
  people: number;
  open: number;
}
export interface ConnectAccessCounts {
  /** Everybody with a working account on a panel. A person counts once. */
  total: ConnectAccessCount;
  /** Those of them who are under 18. */
  teens: ConnectAccessCount;
  /** No member type yet, so MADP can't tell. */
  unknown: number;
  /** By the first account's country; '' is no country on the profile. */
  countries: Record<string, ConnectAccessCount>;
  panels: Record<string, ConnectAccessCount>;
  segments: Record<string, ConnectAccessCount>;
  at: string;
}
export interface ConnectAccessView {
  /** SampConnect's main switch; null while it does not answer. */
  open: boolean | null;
  live: ConnectAccess;
  /** Saved and not applied yet. */
  draft: ConnectAccess | null;
  version: number;
  draftBy: string | null;
  appliedAt: string | null;
  appliedBy: string | null;
  panels: {
    code: PanelCode;
    name: string;
    /** Its build knows these settings itself, so the menu follows at once. */
    supported: boolean;
    /** Why it can't be switched on here yet. */
    problem: string | null;
  }[];
  segments: { key: string; label: string; minors: boolean }[];
  /** Countries in members' profiles that no region has. */
  otherCountries: string[];
  counts: { live: ConnectAccessCounts; draft: ConnectAccessCounts | null };
  exceptions: { open: number; closed: number };
}

/** Single members, or a group of them under one name: always open or always closed. */
export const ConnectExceptionSave = z.object({
  /** Member ids on a panel or MADP's person ids. */
  ids: z.array(z.string().trim().min(1).max(128)).min(1).max(1000).transform(unique),
  allow: z.boolean(),
  group: z.string().trim().max(60).default(''),
  reason: Reason,
});
export type ConnectExceptionSave = z.infer<typeof ConnectExceptionSave>;
/** Back to the general settings: some people, or everybody of a group. */
export const ConnectExceptionEnd = z
  .object({
    personIds: z.array(z.uuid()).max(1000).default([]),
    group: z.string().trim().max(60).default(''),
    reason: Reason,
  })
  .refine((b) => b.personIds.length || b.group, 'Choose a member or a group');
export type ConnectExceptionEnd = z.infer<typeof ConnectExceptionEnd>;
export const ConnectExceptionQuery = z.object({
  q: z.string().trim().max(128).default(''),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});
export type ConnectExceptionQuery = z.infer<typeof ConnectExceptionQuery>;
export interface ConnectExceptionPage {
  total: number;
  page: number;
  pageSize: number;
  groups: { name: string; people: number }[];
  items: {
    personId: string;
    allow: boolean;
    group: string;
    reason: string;
    by: string | null;
    at: string;
    accounts: { panel: PanelCode; memberId: string }[];
  }[];
}

/** Who changed what and when. `before` and `after` are only there for the settings. */
export interface ConnectAccessHistory {
  items: {
    id: string;
    at: string;
    by: string | null;
    action: 'saved' | 'discarded' | 'applied' | 'member_open' | 'member_closed' | 'member_reset';
    reason: string | null;
    before: ConnectAccess | null;
    after: ConnectAccess | null;
    people: number | null;
  }[];
  next: string | null;
}

/**
 * The second look at the country: SampConnect saw this person come from another country than the profile says. The
 * address itself is not kept, only the two letters. It never closes anything by itself: people travel and use VPNs.
 */
export interface ConnectCountryChecks {
  /** False while SampConnect runs a build that does not look yet. */
  supported: boolean;
  total: number;
  page: number;
  pageSize: number;
  items: {
    personId: string;
    profile: string | null;
    seen: string;
    at: string;
    accounts: { panel: PanelCode; memberId: string }[];
  }[];
}

/** Where a teen's parent or guardian stands: one e-mail, one page with the SampConnect Terms, a yes or a no. */
export const CONNECT_PARENT_STATES = ['waiting', 'expired', 'yes', 'no'] as const;
export type ConnectParentState = (typeof CONNECT_PARENT_STATES)[number];
/** The link in the e-mail takes a yes for this long; then the teen asks again. */
export const CONNECT_PARENT_DAYS = 14;
export const ConnectParentQuery = z.object({
  state: z.enum(CONNECT_PARENT_STATES).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});
export type ConnectParentQuery = z.infer<typeof ConnectParentQuery>;
export interface ConnectParentPage {
  counts: Record<ConnectParentState, number>;
  total: number;
  page: number;
  pageSize: number;
  items: {
    panel: PanelCode;
    memberId: string;
    personId: string | null;
    state: ConnectParentState;
    /** Null when the panel does not say yet when it asked. */
    askedAt: string | null;
    answeredAt: string | null;
    /** When the parent chose SampConnect for themselves. */
    joinAt: string | null;
  }[];
}
