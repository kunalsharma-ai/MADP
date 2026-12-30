import { inArray } from 'drizzle-orm';
import type { DataMode } from '@madp/contracts';
import type { FieldCrypto } from '../crypto/field-crypto.js';
import type { Database } from '../db/database.js';
import { sourceIdentities } from '../db/schema.js';
import type { Mongo } from '../mongo/mongo.js';
import { countryCode } from './connect-people.js';
import { stateName } from './state-names.js';

/** One line of a member's basic information, as SampConnect takes it (its docs/panel-network.md → Basics). */
export interface Basic {
  value: string;
  verified: boolean;
  at: string | null;
}
export type Basics = Record<string, Basic>;

/**
 * The questions of the panels' basic profile that go to the member's own profile in SampConnect, where only the member
 * sees them until they open a line themselves. Everything else stays in MADP: health and survey answers, religion,
 * ethnicity, income and what a caregiver said about somebody else. A new line here is a decision, never a default.
 */
const FROM_ANSWERS: Record<string, string> = {
  relationship: 'maritalStatus',
  'relationship-status': 'maritalStatus',
  children: 'children',
  'children-num': 'children',
  rural: 'area',
  education: 'educationLevel',
  'doc-education': 'educationLevel',
  'education-doctorate': 'qualification',
  'education-pg': 'qualification',
  'education-ug': 'qualification',
  'education-associate-degree': 'qualification',
  'education-diploma': 'qualification',
  'doc-education-doctorate': 'qualification',
  'doc-education-masters': 'qualification',
  'doc-education-bachelors': 'qualification',
  'doc-education-diploma': 'qualification',
  empstat: 'employmentStatus',
  'doc-employment-status': 'employmentStatus',
  'employment-status': 'employmentStatus',
  'empstat-homeuser': 'employmentStatus',
  jobrole: 'occupation',
  'patient-jobrole': 'occupation',
  'employment-jobrole': 'occupation',
  'cg-jobrole': 'occupation',
  'doc-joblevel': 'jobLevel',
  'healthcare-management-job-role': 'jobLevel',
  industry: 'industry',
  'employment-industry': 'industry',
  department: 'department',
  'employment-department': 'department',
  sector: 'specialisation',
  'doc-specialization': 'specialisation',
  specialization: 'specialisation',
  experience: 'experience',
  'experience-patient': 'experience',
  'experience-caregiver': 'experience',
  languages: 'preferredLanguage',
  hobbies: 'hobbies',
};
/** The same name, another question: on MHO "sector" asks for public or private. */
const NOT_THERE = new Set(['mho:sector']);
const ASKED = Object.keys(FROM_ANSWERS);
const RANK = new Map(ASKED.map((q, i) => [q, i]));

/** The longest value SampConnect keeps on a line; longer ones would be dropped there. */
const LONGEST: Record<string, number> = {
  hobbies: 400,
  qualification: 160,
  specialisation: 160,
  educationLevel: 120,
  occupation: 120,
  jobLevel: 120,
  industry: 120,
  department: 120,
  experience: 120,
};

/** What the panel keeps as an answer but is contact data: encrypted on source_identity, never in MongoDB. */
export interface ExtraContact {
  altEmail?: string;
  altPhone?: string;
  zip?: string;
}

const spoken = (v: string) => v.charAt(0).toUpperCase() + v.slice(1).replaceAll('-', ' ');

/** Whole answers, joined, as many as fit on the line. */
function joined(field: string, labels: string[]): string {
  const max = LONGEST[field] ?? 80;
  let out = '';
  for (const l of new Set(labels.map((x) => x.replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim()))) {
    if (!l) continue;
    const next = out ? `${out}, ${l}` : l;
    if (next.length <= max) out = next;
  }
  if (field === 'experience' && /^\d+$/.test(out)) return `${out} ${out === '1' ? 'year' : 'years'}`;
  return out;
}

export interface BasicsPerson {
  personId: string;
  /** Only the accounts SampConnect works with: a panel that is switched off gives nothing. */
  accounts: { panel: string; memberId: string }[];
}

/** The basic information of these members from their panel accounts: checked by a panel first, then the newest. */
export async function readBasics(
  database: Database,
  mongo: Mongo,
  crypto: FieldCrypto,
  dataMode: DataMode,
  people: BasicsPerson[],
): Promise<Map<string, Basics>> {
  const out = new Map<string, Basics>(people.map((p) => [p.personId, {}]));
  if (!people.length) return out;
  const ids = people.map((p) => p.personId);
  const uses = new Set(
    people.flatMap((p) => p.accounts.map((a) => `${p.personId}:${a.panel}:${a.memberId}`)),
  );
  const identities = (
    await database.db.select().from(sourceIdentities).where(inArray(sourceIdentities.masterPersonId, ids))
  ).filter((i) => i.dataMode === dataMode && uses.has(`${i.masterPersonId}:${i.panel}:${i.sourceMemberId}`));
  const offered = new Map<string, Map<string, (Basic & { rank: number })[]>>();
  const offer = (
    person: string,
    field: string,
    value: string | null,
    at: Date | null,
    verified = false,
    rank = 0,
  ) => {
    const v = value?.trim();
    if (!v) return;
    const fields = offered.get(person) ?? new Map<string, (Basic & { rank: number })[]>();
    offered.set(person, fields);
    fields.set(field, [
      ...(fields.get(field) ?? []),
      { value: v, verified, at: at?.toISOString() ?? null, rank },
    ]);
  };
  for (const i of identities) {
    const at = i.sourceUpdatedAt ?? i.sourceCreatedAt;
    const tell = (field: string, value: string | null, verified = false) =>
      offer(i.masterPersonId, field, value, at, verified);
    tell('firstName', crypto.decrypt(i.firstNameEnc));
    tell('lastName', crypto.decrypt(i.lastNameEnc));
    tell('dateOfBirth', crypto.decrypt(i.dateOfBirthEnc)?.slice(0, 10) ?? null);
    tell('email', crypto.decrypt(i.emailEnc), i.emailVerification === 'verified');
    tell('mobile', crypto.decrypt(i.phoneEnc), i.phoneVerification === 'verified');
    tell('gender', i.gender ? i.gender.charAt(0).toUpperCase() + i.gender.slice(1) : null);
    tell('country', countryCode(i.country));
    tell('state', stateName(i.state));
    tell('city', i.city);
    tell('timeZone', i.timezone);
    const extra = extraOf(crypto, i.extraContactEnc);
    tell('altEmail', extra.altEmail ?? null);
    tell('altMobile', extra.altPhone ?? null);
    tell('postalCode', extra.zip ?? null);
  }
  const answers = (
    await mongo.profileAnswers
      .find({ dataMode, personId: { $in: ids }, sourceQuestionId: { $in: ASKED } })
      .toArray()
  ).filter(
    (a) =>
      uses.has(`${a.personId}:${a.panel}:${a.sourceMemberId}`) &&
      !NOT_THERE.has(`${a.panel}:${a.sourceQuestionId}`),
  );
  const labels = await labelsOf(mongo, dataMode, answers);
  for (const a of answers) {
    const field = FROM_ANSWERS[a.sourceQuestionId]!;
    const known = labels.get(`${a.panel}:${a.sourceQuestionId}`);
    const value = joined(
      field,
      // job titles are a list MADP keeps no copy of: "sales-manager" reads as "Sales manager"
      a.values.map((v) => known?.get(v) ?? (/^[a-z0-9]+(-[a-z0-9]+)+$/.test(v) ? spoken(v) : v)),
    );
    offer(a.personId, field, value, a.sourceUpdatedAt, false, RANK.get(a.sourceQuestionId));
  }
  for (const [person, fields] of offered)
    for (const [field, all] of fields) {
      const [best] = all.sort(
        (x, y) =>
          Number(y.verified) - Number(x.verified) ||
          // a doctorate says more than the bachelor's degree before it, whichever was filled in last
          (field === 'qualification' ? x.rank - y.rank : 0) ||
          (y.at ?? '').localeCompare(x.at ?? '') ||
          x.rank - y.rank,
      );
      out.get(person)![field] = { value: best!.value, verified: best!.verified, at: best!.at };
    }
  // always in the same order, so an unchanged member looks unchanged
  for (const [id, f] of out)
    out.set(id, Object.fromEntries(Object.entries(f).sort(([a], [b]) => (a < b ? -1 : 1))));
  return out;
}

export function extraOf(crypto: FieldCrypto, enc: string | null): ExtraContact {
  try {
    const v: unknown = JSON.parse(crypto.decrypt(enc) ?? '{}');
    return v && typeof v === 'object' ? (v as ExtraContact) : {};
  } catch {
    return {};
  }
}

/** What the options of these answers are called, in the version that was asked last. */
async function labelsOf(
  mongo: Mongo,
  dataMode: DataMode,
  answers: { panel: string; sourceQuestionId: string; values: string[] }[],
): Promise<Map<string, Map<string, string>>> {
  const out = new Map<string, Map<string, string>>();
  const wanted = new Map<string, Set<string>>();
  for (const a of answers) {
    const key = `${a.panel}:${a.sourceQuestionId}`;
    wanted.set(key, new Set([...(wanted.get(key) ?? []), ...a.values]));
  }
  if (!wanted.size) return out;
  // Job titles have thousands of options: only the ones somebody picked are read.
  const docs = await mongo.questionVersions
    .aggregate<{
      panel: string;
      sourceQuestionId: string;
      options: { value: string; label: string }[];
    }>([
      {
        $match: {
          dataMode,
          $or: [...wanted.keys()].map((k) => {
            const [panel, ...q] = k.split(':');
            return { panel, sourceQuestionId: q.join(':') };
          }),
        },
      },
      { $sort: { version: 1 } },
      {
        $project: {
          panel: 1,
          sourceQuestionId: 1,
          options: {
            $filter: {
              input: { $ifNull: ['$options', []] },
              as: 'o',
              cond: { $in: ['$$o.value', [...new Set([...wanted.values()].flatMap((v) => [...v]))]] },
            },
          },
        },
      },
    ])
    .toArray();
  for (const d of docs) {
    const key = `${d.panel}:${d.sourceQuestionId}`;
    const known = out.get(key) ?? new Map<string, string>();
    for (const o of d.options) if (o.label) known.set(o.value, o.label);
    out.set(key, known);
  }
  return out;
}
