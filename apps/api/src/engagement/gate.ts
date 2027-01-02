import { sql } from 'drizzle-orm';
import { isAdultAudience, TEEN_AGE_MAX, TEEN_AGE_MIN, type SuppressionReason, type SurveyAudience } from '@madp/contracts';

/** What the contact gate needs to know about one member of one panel. */
export interface GateRow {
  status: string;
  minor: boolean;
  opted_out: boolean;
  consent: string | null;
  has_email: boolean;
  email_rejected: boolean;
  bounced: boolean;
  week: string | number;
  month: string | number;
}

/**
 * The first rule that stops a message, in a fixed order, or null. Service messages skip the minor, opt-out and
 * frequency rules; everything else needs the basis's consent, a usable address, and room under the caps.
 */
export function gate(
  r: GateRow,
  basis: 'marketing' | 'onboarding' | 'service',
  consent: string | null,
  policy: { maxPerWeek: number; maxPerMonth: number },
  alreadySent = false,
): SuppressionReason | null {
  if (r.status !== 'active') return 'membership_not_active';
  if (r.minor && basis !== 'service') return 'minor_excluded';
  if (r.opted_out && basis !== 'service') return 'opted_out';
  if (consent && r.consent !== 'granted') return 'no_consent';
  if (!r.has_email || r.email_rejected) return 'no_email';
  if (r.bounced) return 'bounced_or_complained';
  if (alreadySent) return 'already_sent';
  if (basis !== 'service' && Number(r.week) >= policy.maxPerWeek) return 'frequency_cap_week';
  if (basis !== 'service' && Number(r.month) >= policy.maxPerMonth) return 'frequency_cap_month';
  return null;
}

/**
 * Real delivery states that count towards frequency caps. Opens and clicks are reactions to a message already
 * counted, not new contacts. Dry-run rows never count.
 */
export const CONTACT_STATES = ['queued', 'sent', 'delivered'];
const contactStates = `{${CONTACT_STATES.join(',')}}`;

/** The member's latest MADP opt-out (the unsubscribe link, or recorded by an admin). */
export const optedOut = (now: Date) => sql`(exists (select 1 from communication_event e where e.master_person_id = pm.master_person_id and e.panel = pm.panel
      and not e.dry_run and e.state = 'opted_out' and e.occurred_at <= ${now})
      or coalesce((select cp.status = 'opted_out' from contact_preference cp
        where cp.panel_membership_id = pm.id and cp.channel in ('email', 'all') and cp.recorded_at <= ${now}
        order by cp.recorded_at desc, cp.id limit 1), false))`;

/** One column of the parent a teen's permission came from, as a subquery on `panel_membership pm` (the teen's). */
export const parentOf = (column: 'email_enc' | 'first_name_enc' | 'timezone' | 'email_verification') => sql`(
    select ${sql.raw(`psi.${column}`)} from guardian_teen gt join guardian g on g.id = gt.guardian_id and g.active
      join panel_membership ppm on ppm.id = g.panel_membership_id and ppm.status in ('active', 'guardian')
      join source_identity psi on psi.id = ppm.source_identity_id
    where gt.teen_membership_id = pm.id and gt.active)`;

/**
 * The GateRow columns for `panel_membership pm` joined to `source_identity si`, as of `now`. `consent` is the
 * purpose the message basis needs (null for service messages). For teens the address is their parent's.
 */
export function contactColumns(consent: string | null, now: Date, audience: SurveyAudience = 'adults') {
  const week = new Date(now.getTime() - 7 * 86_400_000);
  const month = new Date(now.getTime() - 30 * 86_400_000);
  const teens = audience === 'teens';
  return sql`pm.status, ${teens ? sql`${parentOf('email_enc')} is not null` : sql`si.email_enc is not null`} as has_email,
    ${teens ? sql`coalesce(${parentOf('email_verification')} = 'rejected', false)` : sql`si.email_verification = 'rejected'`} as email_rejected,
    exists (select 1 from category_membership cm where cm.master_person_id = pm.master_person_id and cm.panel = pm.panel and cm.is_minor) as minor,
    (select cr.status::text from consent_record cr where cr.master_person_id = pm.master_person_id and cr.panel = pm.panel
      and cr.purpose = ${consent ?? ''} limit 1) as consent,
    (select count(*) from communication_event e where e.master_person_id = pm.master_person_id and e.panel = pm.panel
      and not e.dry_run and e.state = any(${contactStates}::text[]) and e.occurred_at > ${week} and e.occurred_at <= ${now}) as week,
    (select count(*) from communication_event e where e.master_person_id = pm.master_person_id and e.panel = pm.panel
      and not e.dry_run and e.state = any(${contactStates}::text[]) and e.occurred_at > ${month} and e.occurred_at <= ${now}) as month,
    ${
      teens
        ? sql`(${optedOut(now)} or exists (select 1 from consent_record cr where cr.master_person_id = pm.master_person_id and cr.panel = pm.panel
            and cr.purpose = ${TEEN_MAILS_PURPOSE} and cr.status in ('denied', 'withdrawn')))`
        : optedOut(now)
    } as opted_out,
    exists (select 1 from communication_event e where e.master_person_id = pm.master_person_id and e.panel = pm.panel
      and not e.dry_run and e.state in ('bounced', 'complained') and e.occurred_at <= ${now}) as bounced
    ${
      audience === 'parents'
        ? sql`, exists (select 1 from guardian g where g.panel_membership_id = pm.id and g.active) as listed`
        : teens
          ? sql`, (exists (select 1 from guardian_teen gt join guardian g on g.id = gt.guardian_id and g.active
                where gt.teen_membership_id = pm.id and gt.active)
              and not exists (select 1 from consent_record cr where cr.master_person_id = pm.master_person_id and cr.panel = pm.panel
                and cr.purpose = 'guardian_consent' and cr.status in ('denied', 'withdrawn'))) as listed, si.date_of_birth_enc as dob_enc`
          : sql``
    }`;
}

/** A parent's own yes or no to surveys of their own; asked by MADP, kept in consent_record. */
export const PARENT_SURVEYS_PURPOSE = 'parent_surveys';
/** Withdrawn when a parent stops the mails about their teen's surveys. */
export const TEEN_MAILS_PURPOSE = 'teen_survey_mails';

/** What survey invitations need per audience: a parent's own yes, or the panel's terms. */
export const surveyConsent = (audience: SurveyAudience) => (audience === 'parents' ? PARENT_SURVEYS_PURPOSE : 'terms');

/** Whole years on `now`, or null when the date is missing or wrong. */
export function ageFrom(dob: string | null | undefined, now: Date): number | null {
  const d = dob ? new Date(dob) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  const before =
    now.getUTCMonth() < d.getUTCMonth() || (now.getUTCMonth() === d.getUTCMonth() && now.getUTCDate() < d.getUTCDate());
  return now.getUTCFullYear() - d.getUTCFullYear() - (before ? 1 : 0);
}

/**
 * The gate for survey invitations. Adults, and students among them: as always, never a minor. Parents: listed while a teen has their
 * permission, and only after their own yes. Teens: 13 to 17 with an active permission; the mail is their parent's.
 */
export function surveyGate(
  r: GateRow & { listed?: boolean; dob_enc?: string | null },
  audience: SurveyAudience,
  policy: { maxPerWeek: number; maxPerMonth: number },
  age: (dobEnc: string | null | undefined) => number | null,
): SuppressionReason | null {
  const consent = surveyConsent(audience);
  if (isAdultAudience(audience)) return gate(r, 'onboarding', consent, policy);
  if (audience === 'parents') {
    if (r.status === 'deleted') return 'membership_not_active';
    if (!r.listed) return 'parent_not_listed';
    return gate({ ...r, status: r.status === 'guardian' ? 'active' : r.status }, 'onboarding', consent, policy);
  }
  if (r.status !== 'active') return 'membership_not_active';
  if (!r.minor) return 'teen_age';
  const years = age(r.dob_enc);
  if (years === null || years < TEEN_AGE_MIN || years > TEEN_AGE_MAX) return 'teen_age';
  if (!r.listed) return 'teen_permission_missing';
  return gate({ ...r, minor: false }, 'onboarding', consent, policy);
}

/** Members of one panel in one data mode, narrowed to the audience's categories and countries. */
export function audienceFilter(
  mode: string,
  panel: string,
  audience: { categories?: string[]; countries?: string[] },
) {
  // A parent without an account (status `guardian`) is no member: no campaign or automation is for them.
  const conds = [sql`pm.data_mode = ${mode}`, sql`pm.panel = ${panel}`, sql`pm.status <> 'guardian'`];
  if (audience.categories?.length)
    conds.push(sql`exists (select 1 from category_membership cm where cm.master_person_id = pm.master_person_id
      and cm.panel = pm.panel and cm.category::text = any(${`{${audience.categories.join(',')}}`}::text[]))`);
  if (audience.countries?.length) conds.push(sql`mp.country = any(${`{${audience.countries.join(',')}}`}::text[])`);
  return sql.join(conds, sql` and `);
}
