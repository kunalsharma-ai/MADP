import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  AgeBand,
  AudienceCategory,
  BusinessFilter,
  HealthAccessPurpose,
  PanelCode,
  countryAliases,
  studentQuestion,
  normaliseCountry,
  ContactReveal,
  type RevealedValue,
} from '@madp/contracts';
import { AGE_BAND_SQL } from '../audience/audience.service.js';
import type { Request } from 'express';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { Database } from '../db/database.js';
import { Mongo } from '../mongo/mongo.js';
import { FieldCrypto, maskContactAnswer } from '../crypto/field-crypto.js';
import { AudienceService } from '../audience/audience.service.js';
import { AuditService } from '../audit/audit.service.js';
import { BUSINESS_FILTER_SQL } from '../verification/business-checks.service.js';

const ListQuery = z.object({
  panel: PanelCode.optional(),
  category: AudienceCategory.optional(),
  country: z.string().length(2).optional(),
  /** Exact source member id / respondent ref, or an exact e-mail (matched by keyed hash, never by LIKE). */
  search: z.string().max(200).optional(),
  /** Keyset cursor: last person id of the previous page. */
  after: z.string().uuid().optional(),
  /** Panel membership status: active, inactive (deactivated on the panel) or deleted (removed by the panel). */
  membership: z.enum(['active', 'inactive', 'deleted']).optional(),
  /** Teens only (members flagged as minors). */
  minor: z.enum(['true']).optional(),
  /** Guardian consent status (teens): granted, unknown (not decided yet), denied or withdrawn. */
  guardian: z.enum(['granted', 'unknown', 'denied', 'withdrawn']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  /** One box: exact member id, ref or e-mail, or the start of a member id, ref, city or state. */
  q: z.string().trim().max(200).optional(),
  age: AgeBand.optional(),
  verified: z.enum(['true', 'false']).optional(),
  /** In two or more panels. */
  multi: z.enum(['true']).optional(),
  /** Rows that need a look. */
  issue: z.enum(['under18_not_teen', 'unverified_email', 'no_location', 'no_birth_year']).optional(),
  /** Social follow requests (contract 1.11.0): verified = an approved follow on any (or the chosen) panel; pending = one waiting. */
  social: z.enum(['verified', 'pending']).optional(),
  /** Business website and company check (T2O/MFR): the auto-check result, or the admin's decision. */
  business: BusinessFilter.optional(),
  sort: z.enum(['id', 'newest', 'oldest_born', 'youngest_born', 'country']).default('id'),
  /** Row offset for sorts other than id (id uses the keyset cursor). */
  offset: z.coerce.number().int().min(0).max(10_000).optional(),
});
type ListQuery = z.infer<typeof ListQuery>;

/** Born in a year that makes them under 18 now, but in no minors segment on any panel. */
const UNDER18_NOT_TEEN = (t: 'mp' | 'p') =>
  sql.raw(`(${t}.birth_year is not null and extract(year from current_date)::int - ${t}.birth_year < 18
    and not exists (select 1 from category_membership cm where cm.master_person_id = ${t}.id and cm.is_minor))`);

/**
 * A social follow request of the person's panel account in MADP's copy (social_follow, filled from the panels' Social
 * follows routes), joined on the panel and the panel's member id. Ends without the closing parenthesis so a panel
 * condition can be added.
 */
const SOCIAL_FOLLOW = (t: 'mp' | 'p', status: 'approved' | 'pending') =>
  sql.raw(`select 1 from social_follow sf join source_identity si on si.panel = sf.panel
    and si.source_member_id = sf.source_member_id and si.data_mode = sf.data_mode
    where si.master_person_id = ${t}.id and sf.status = '${status}'`);

function issuesOf(r: {
  birth_year: number | null;
  minor: boolean;
  verified: boolean;
  country: string | null;
}) {
  const out: string[] = [];
  if (r.birth_year !== null && new Date().getFullYear() - r.birth_year < 18 && !r.minor)
    out.push('under18_not_teen');
  if (!r.verified) out.push('unverified_email');
  if (!r.country) out.push('no_location');
  if (r.birth_year === null) out.push('no_birth_year');
  return out;
}

@Controller('panellists')
export class PanellistsController {
  constructor(
    private readonly database: Database,
    private readonly mongo: Mongo,
    private readonly crypto: FieldCrypto,
    private readonly audience: AudienceService,
    private readonly audit: AuditService,
  ) {}

  @RequirePermissions('panellists.read')
  @Get()
  async list(@Query(new ZodPipe(ListQuery)) q: ListQuery) {
    const mode = this.audience.defaultMode();
    const conds = this.conditions(q, mode);
    if (q.after && q.sort === 'id') conds.push(sql`mp.id > ${q.after}`);
    const order =
      q.sort === 'newest'
        ? sql`mp.created_at desc, mp.id`
        : q.sort === 'oldest_born'
          ? sql`mp.birth_year asc nulls last, mp.id`
          : q.sort === 'youngest_born'
            ? sql`mp.birth_year desc nulls last, mp.id`
            : q.sort === 'country'
              ? sql`mp.country asc nulls last, mp.id`
              : sql`mp.id`;
    const offset = q.sort === 'id' ? 0 : (q.offset ?? 0);
    const rows = await this.database.db.execute<{
      id: string;
      country: string | null;
      state: string | null;
      city: string | null;
      birth_year: number | null;
      gender: string | null;
      created_at: Date;
      panels: string[];
      categories: string[];
      email_masked: string | null;
      verified: boolean;
      memberships: { panel: string; status: string }[] | null;
      minor: boolean;
      guardian: string | null;
    }>(sql`
      select mp.id, mp.country, mp.state, mp.city, mp.birth_year, mp.gender, mp.created_at,
        (select array_agg(distinct pm.panel::text) from panel_membership pm where pm.master_person_id = mp.id) as panels,
        (select array_agg(distinct cm.category::text) from category_membership cm where cm.master_person_id = mp.id) as categories,
        (select si.email_masked from source_identity si where si.master_person_id = mp.id order by si.created_at limit 1) as email_masked,
        exists (select 1 from source_identity si where si.master_person_id = mp.id and si.email_verification = 'verified') as verified,
        (select json_agg(json_build_object('panel', pm.panel, 'status', pm.status) order by pm.panel) from panel_membership pm where pm.master_person_id = mp.id) as memberships,
        exists (select 1 from category_membership cm where cm.master_person_id = mp.id and cm.is_minor) as minor,
        (select cr.status::text from consent_record cr where cr.master_person_id = mp.id and cr.purpose = 'guardian_consent' order by cr.created_at desc limit 1) as guardian
      from master_person mp
      where ${sql.join(conds, sql` and `)}
      order by ${order}
      limit ${q.limit + 1} offset ${offset}`);
    const items = rows.rows.slice(0, q.limit);
    return {
      dataMode: mode,
      items: items.map((r) => ({
        id: r.id,
        country: r.country,
        state: r.state,
        city: r.city,
        birthYear: r.birth_year,
        gender: r.gender,
        panels: r.panels ?? [],
        categories: r.categories ?? [],
        emailMasked: r.email_masked,
        emailVerified: r.verified,
        memberships: r.memberships ?? [],
        minor: r.minor,
        guardianConsent: r.guardian,
        createdAt: r.created_at,
        issues: issuesOf(r),
      })),
      nextCursor: q.sort === 'id' && rows.rows.length > q.limit ? (items.at(-1)?.id ?? null) : null,
      nextOffset: q.sort !== 'id' && rows.rows.length > q.limit ? offset + q.limit : null,
    };
  }

  /** Totals for the filters on screen: people, verified, multi-panel, teens waiting for a guardian, issues. */
  @RequirePermissions('panellists.read')
  @Get('summary')
  async summary(@Query(new ZodPipe(ListQuery)) q: ListQuery) {
    const mode = this.audience.defaultMode();
    const where = sql.join(this.conditions(q, mode), sql` and `);
    const [r] = (
      await this.database.db.execute<Record<string, string>>(sql`
        with p as (select mp.id, mp.birth_year, mp.country from master_person mp where ${where})
        select count(*) as people,
          count(*) filter (where exists (select 1 from source_identity si where si.master_person_id = p.id and si.email_verification = 'verified')) as verified,
          count(*) filter (where (select count(distinct pm.panel) from panel_membership pm where pm.master_person_id = p.id) > 1) as multi,
          count(*) filter (where exists (select 1 from category_membership cm where cm.master_person_id = p.id and cm.is_minor)) as teens,
          count(*) filter (where exists (select 1 from category_membership cm where cm.master_person_id = p.id and cm.is_minor)
            and coalesce((select cr.status::text from consent_record cr where cr.master_person_id = p.id and cr.purpose = 'guardian_consent' order by cr.created_at desc limit 1), 'unknown') = 'unknown') as guardian_waiting,
          count(*) filter (where ${UNDER18_NOT_TEEN('p')}) as under18_not_teen,
          count(*) filter (where coalesce(p.country, '') = '') as no_location,
          count(*) filter (where exists (${SOCIAL_FOLLOW('p', 'approved')})) as social_verified,
          count(*) filter (where exists (select 1 from business_check bc where bc.person_id = p.id and bc.data_mode = ${mode}
            and bc.decision is null and bc.auto_status = 'needs_review')) as business_review
        from p`)
    ).rows;
    const n = (k: string) => Number(r?.[k] ?? 0);
    // Countries for the chip row, folded so "India", "IN" and "in" count as one.
    const byCountry = new Map<string, number>();
    for (const c of (
      await this.database.db.execute<{ country: string; n: string }>(sql`
        select mp.country, count(*) as n from master_person mp
        where ${where} and coalesce(mp.country, '') <> '' group by mp.country`)
    ).rows) {
      const k = normaliseCountry(c.country);
      if (k) byCountry.set(k, (byCountry.get(k) ?? 0) + Number(c.n));
    }
    return {
      dataMode: mode,
      people: n('people'),
      verified: n('verified'),
      multiPanel: n('multi'),
      teens: n('teens'),
      guardianWaiting: n('guardian_waiting'),
      under18NotTeen: n('under18_not_teen'),
      noLocation: n('no_location'),
      socialVerified: n('social_verified'),
      businessReview: n('business_review'),
      countries: [...byCountry]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([code, people]) => ({ code, people })),
    };
  }

  private conditions(q: ListQuery, mode: string) {
    const conds = [sql`mp.data_mode = ${mode}`, sql`mp.status not in ('merged', 'guardian')`];
    if (q.country) {
      const wanted = [q.country.toLowerCase(), ...countryAliases(q.country)];
      conds.push(
        sql`lower(trim(mp.country)) in (${sql.join(
          wanted.map((c) => sql`${c}`),
          sql`, `,
        )})`,
      );
    }
    if (q.multi)
      conds.push(
        sql`(select count(distinct x.panel) from panel_membership x where x.master_person_id = mp.id) > 1`,
      );
    if (q.age) conds.push(sql`${AGE_BAND_SQL} = ${q.age}`);
    const verifiedExists = sql`exists (select 1 from source_identity x where x.master_person_id = mp.id and x.email_verification = 'verified')`;
    if (q.verified === 'true') conds.push(verifiedExists);
    if (q.verified === 'false' || q.issue === 'unverified_email') conds.push(sql`not ${verifiedExists}`);
    if (q.issue === 'under18_not_teen') conds.push(UNDER18_NOT_TEEN('mp'));
    if (q.issue === 'no_location') conds.push(sql`coalesce(mp.country, '') = ''`);
    if (q.issue === 'no_birth_year') conds.push(sql`mp.birth_year is null`);
    if (q.q) {
      const t = q.q;
      const h = this.crypto.emailHash(t);
      const like = `${t.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      conds.push(sql`(exists (select 1 from source_identity x where x.master_person_id = mp.id and (x.source_member_id = ${t}
        or x.source_respondent_ref = ${t} or x.source_member_id ilike ${like} or x.source_respondent_ref ilike ${like}
        ${h ? sql`or x.email_hash = ${h}` : sql``})) or mp.city ilike ${like} or mp.state ilike ${like})`);
    }
    if (q.panel)
      conds.push(
        sql`exists (select 1 from panel_membership x where x.master_person_id = mp.id and x.panel = ${q.panel})`,
      );
    const panelCond = q.panel ? sql` and x.panel = ${q.panel}` : sql``;
    if (q.membership)
      conds.push(
        sql`exists (select 1 from panel_membership x where x.master_person_id = mp.id and x.status = ${q.membership}${panelCond})`,
      );
    if (q.minor)
      conds.push(
        sql`exists (select 1 from category_membership x where x.master_person_id = mp.id and x.is_minor${panelCond})`,
      );
    if (q.guardian)
      conds.push(
        sql`exists (select 1 from consent_record x where x.master_person_id = mp.id and x.purpose = 'guardian_consent' and x.status = ${q.guardian}${panelCond})`,
      );
    if (q.category)
      conds.push(
        sql`exists (select 1 from category_membership x where x.master_person_id = mp.id and x.category = ${q.category})`,
      );
    if (q.social)
      conds.push(
        sql`exists (${SOCIAL_FOLLOW('mp', q.social === 'verified' ? 'approved' : 'pending')}${q.panel ? sql` and sf.panel = ${q.panel}` : sql``})`,
      );
    if (q.business) conds.push(BUSINESS_FILTER_SQL(q.business, q.panel));
    if (q.search) {
      const h = this.crypto.emailHash(q.search);
      conds.push(
        sql`exists (select 1 from source_identity x where x.master_person_id = mp.id and (x.source_member_id = ${q.search} or x.source_respondent_ref = ${q.search} ${h ? sql`or x.email_hash = ${h}` : sql``}))`,
      );
    }
    return conds;
  }

  /**
   * 360-degree profile. PII is decrypted only for `panellists.pii.read`. Special-category (health) answers need
   * `health.sensitive.read` and a stated `purpose`; a minor's MHO health answers also need the guardian's consent
   * to be granted. Every view is audited with its purpose.
   */
  @RequirePermissions('panellists.read')
  @Get(':id')
  async detail(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
    @Query('purpose', new ZodPipe(HealthAccessPurpose.optional())) purpose?: HealthAccessPurpose,
  ) {
    const db = this.database.db;
    const person = await db.query.masterPersons.findFirst({ where: (m, { eq }) => eq(m.id, id) });
    if (!person) throw new NotFoundException();
    const canPii = p.permissions.includes('panellists.pii.read');
    const mayHealth = p.permissions.includes('health.sensitive.read');
    const canHealth = mayHealth && Boolean(purpose);
    const identities = await db.query.sourceIdentities.findMany({
      where: (s, { eq }) => eq(s.masterPersonId, id),
    });
    const memberships = await db.query.panelMemberships.findMany({
      where: (m, { eq }) => eq(m.masterPersonId, id),
    });
    const categories = await db.query.categoryMemberships.findMany({
      where: (c, { eq }) => eq(c.masterPersonId, id),
    });
    const candidates = await db.query.identityMatchCandidates.findMany({
      where: (c, { eq, or }) =>
        or(eq(c.candidatePersonId, id), ...identities.map((i) => eq(c.sourceIdentityId, i.id))),
    });
    const consents = await db.query.consentRecords.findMany({
      where: (c, { eq }) => eq(c.masterPersonId, id),
      orderBy: (c, { asc }) => [asc(c.panel), asc(c.purpose)],
    });
    const answers = await this.mongo.profileAnswers
      .find({ personId: id }, { projection: { _id: 0 } })
      .sort({ panel: 1, sourceQuestionId: 1 })
      .toArray();
    const labels = new Map(
      (
        await this.mongo.questionVersions
          .find(
            { dataMode: person.dataMode, sourceQuestionId: { $in: answers.map((a) => a.sourceQuestionId) } },
            { projection: { panel: 1, sourceQuestionId: 1, version: 1, label: 1 } },
          )
          .toArray()
      ).map((d) => [`${d.panel}|${d.sourceQuestionId}|${d.version}`, d.label]),
    );
    // A minor's health answers from a panel stay hidden until that panel's guardian consent is granted.
    const minorPanels = new Set(categories.filter((c) => c.isMinor).map((c) => c.panel));
    const guardianOk = new Set(
      consents.filter((c) => c.purpose === 'guardian_consent' && c.status === 'granted').map((c) => c.panel),
    );
    const minorLocked = (a: { panel: PanelCode; sensitivity: string }) =>
      a.sensitivity === 'special_category' && minorPanels.has(a.panel) && !guardianOk.has(a.panel);
    const showAnswer = (a: { panel: PanelCode; sensitivity: string }) =>
      a.sensitivity !== 'special_category' || (canHealth && !minorLocked(a));
    const hiddenSensitive = answers.filter((a) => !showAnswer(a)).length;
    const hiddenMinor = canHealth ? answers.filter(minorLocked).length : 0;
    await this.audit.record({
      actorId: p.id,
      actorType: 'admin',
      action: 'panellist.viewed',
      targetType: 'master_person',
      targetId: id,
      metadata: { pii: canPii, health: canHealth, purpose: purpose ?? null, hiddenSensitive },
      ip: req.ip ?? null,
    });
    return {
      dataMode: person.dataMode,
      person: {
        id: person.id,
        country: person.country,
        state: person.state,
        city: person.city,
        birthYear: person.birthYear,
        gender: person.gender,
        status: person.status,
        fieldSources: person.fieldSources ?? {},
        createdAt: person.createdAt,
      },
      access: {
        pii: canPii,
        healthSensitive: canHealth,
        /** The viewer may see health answers but has to say why first. */
        healthPurposeRequired:
          mayHealth && !purpose && answers.some((a) => a.sensitivity === 'special_category'),
        purpose: purpose ?? null,
      },
      identities: identities.map((i) => ({
        id: i.id,
        panel: i.panel,
        sourceMemberId: canPii ? i.sourceMemberId : `${i.sourceMemberId.slice(0, 4)}…`,
        sourceRespondentRef: i.sourceRespondentRef,
        sourceCategory: i.sourceCategory,
        // masked for everyone until opened with a reason (Kunal, 28 Dec 2026)
        email: i.emailMasked,
        name: canPii
          ? [this.crypto.decrypt(i.firstNameEnc), this.crypto.decrypt(i.lastNameEnc)]
              .filter(Boolean)
              .join(' ')
          : null,
        emailVerification: i.emailVerification,
        phoneVerification: i.phoneVerification,
        qualityScore: i.qualityScore,
        sourceActive: i.sourceActive,
        sourceCreatedAt: i.sourceCreatedAt,
        sourceUpdatedAt: i.sourceUpdatedAt,
      })),
      memberships: memberships.map((m) => ({ panel: m.panel, status: m.status, joinedAt: m.joinedAt })),
      categories: categories.map((c) => ({
        panel: c.panel,
        category: c.category,
        basis: c.basis,
        isMinor: c.isMinor,
      })),
      consents: consents.map((c) => ({
        panel: c.panel,
        purpose: c.purpose,
        status: c.status,
        channel: c.channel,
        version: (c.evidence as { version?: string | null } | null)?.version ?? null,
        capturedAt: c.capturedAt,
      })),
      identityCandidates: candidates.map((c) => ({
        id: c.id,
        rule: c.rule,
        status: c.status,
        createdAt: c.createdAt,
      })),
      answers: answers.filter(showAnswer).map((a) => ({
        panel: a.panel,
        sourceQuestionId: a.sourceQuestionId,
        label: labels.get(`${a.panel}|${a.sourceQuestionId}|${a.questionVersion}`) ?? studentQuestion(a.sourceQuestionId)?.label ?? null,
        questionVersion: a.questionVersion,
        values: a.values.map((v) => maskContactAnswer(a.sourceQuestionId, v)),
        sensitivity: a.sensitivity,
        sourceUpdatedAt: a.sourceUpdatedAt,
        ingestedAt: a.ingestedAt,
      })),
      hiddenSensitiveAnswers: hiddenSensitive,
      /** Of those, hidden because the member is a minor without granted guardian consent on that panel. */
      hiddenMinorAnswers: hiddenMinor,
    };
  }

  /** The full e-mail, phone or date of birth of one panel account: a reason, audited without the value. */
  @RequirePermissions('panellists.read', 'panellists.pii.read')
  @Post(':id/identities/:identityId/reveal')
  @HttpCode(200)
  async reveal(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('identityId', new ParseUUIDPipe()) identityId: string,
    @Body(new ZodPipe(ContactReveal)) body: ContactReveal,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ): Promise<RevealedValue> {
    const i = await this.database.db.query.sourceIdentities.findFirst({
      where: (s, { and, eq }) => and(eq(s.id, identityId), eq(s.masterPersonId, id)),
    });
    if (!i) throw new NotFoundException();
    await this.audit.record({
      actorId: p.id,
      actorType: 'admin',
      action: 'panellist.unmask',
      targetType: 'master_person',
      targetId: id,
      panel: i.panel,
      reason: body.reason,
      metadata: { identityId, fields: [body.field], via: body.via },
      ip: req.ip ?? null,
    });
    const enc = { email: i.emailEnc, phone: i.phoneEnc, dob: i.dateOfBirthEnc }[body.field];
    return { value: this.crypto.decrypt(enc) };
  }
}
