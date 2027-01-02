import { sql } from 'drizzle-orm';
import type { AccessMatrix, ConnectAccess, Look } from '@madp/contracts';
import {
  bigint,
  bigserial,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * PostgreSQL holds identity, memberships, consent, reviews, jobs and audit - the relational, transactional
 * side of MADP. Flexible questionnaire definitions and answers live in MongoDB (see src/mongo).
 * Every row that can hold panel data carries data_mode so DEMO fixtures can never mix with live data.
 */
export const dataMode = pgEnum('data_mode', ['demo', 'live']);
export const reviewStatus = pgEnum('review_status', ['pending', 'approved', 'rejected', 'needs_info']);
export const jobStatus = pgEnum('job_status', ['queued', 'running', 'succeeded', 'failed', 'cancelled']);
export const consentStatus = pgEnum('consent_status', ['granted', 'denied', 'withdrawn', 'unknown']);
export const verificationState = pgEnum('verification_state', ['unverified', 'verified', 'rejected']);
export const sensitivity = pgEnum('sensitivity', ['standard', 'personal', 'special_category']);

const created = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updated = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

/**
 * The panels MADP serves. T2O, MFR and MHO are built in (mandatory: they can't be archived or deleted); a Super
 * Admin adds others on the Panels screen. `sensitive` panels hold special-category (health) data and get the
 * enhanced controls: purpose-limited access, cell size 10, minors locked until guardian consent. It can't be turned
 * off on a panel that already holds data, and MHO's is fixed on.
 */
export const panels = pgTable('panel', {
  /** Short lower-case key used everywhere (a, then letters, digits or _; 2 to 16 characters). */
  code: text('code').primaryKey(),
  name: text('name').notNull(),
  shortName: text('short_name').notNull(),
  siteUrl: text('site_url'),
  description: text('description').notNull().default(''),
  sensitive: boolean('sensitive').notNull().default(false),
  builtIn: boolean('built_in').notNull().default(false),
  /** 'active' or 'archived'. An archived panel isn't synced and its console screens are hidden. */
  status: text('status').notNull().default('active'),
  sort: smallint('sort').notNull().default(100),
  /** 'panel_api' (the shared panel backend) or 'inbox' (a network on other software: file upload or push API). */
  sourceType: text('source_type').notNull().default('panel_api'),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  archivedBy: uuid('archived_by'),
  createdBy: uuid('created_by'),
  createdAt: created(),
  updatedAt: updated(),
});

/**
 * Inbox of a network on other software: members, answers, question definitions and deletions it uploaded or
 * pushed, encrypted (they hold personal data). The panel's connector reads it in id order like a changes feed.
 */
export const networkRecords = pgTable(
  'network_record',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    dataMode: dataMode('data_mode').notNull().default('live'),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    /** member | answer | question | deletion */
    kind: text('kind').notNull(),
    sourceMemberId: text('source_member_id'),
    sourceQuestionId: text('source_question_id'),
    payloadEnc: text('payload_enc').notNull(),
    batch: text('batch').notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('network_record_feed_idx').on(t.panel, t.kind, t.id)],
);

/** One upload or push. A batch id is accepted once per panel, so a retried push is not stored twice. */
export const networkBatches = pgTable(
  'network_batch',
  {
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    batch: text('batch').notNull(),
    source: text('source').notNull(),
    kind: text('kind').notNull(),
    records: integer('records').notNull(),
    createdBy: uuid('created_by'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.panel, t.batch] })],
);

/** The key a network signs its pushes with (HMAC-SHA256), encrypted. Shown once when it is made. */
export const networkPushKeys = pgTable('network_push_key', {
  panel: text('panel')
    .primaryKey()
    .references(() => panels.code),
  secretEnc: text('secret_enc').notNull(),
  hint: text('hint').notNull(),
  createdBy: uuid('created_by'),
  createdAt: created(),
});

/** The column choices a Super Admin made at the last import of each file kind, so the next file maps itself. */
export const networkColumnMaps = pgTable(
  'network_column_map',
  {
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    kind: text('kind').notNull(),
    mapping: jsonb('mapping').notNull(),
    updatedBy: uuid('updated_by'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.panel, t.kind] })],
);

/** "We expect a file every N days." Drives the overdue alert once a second Super Admin approves it. */
export const networkSchedules = pgTable('network_schedule', {
  id: uuid('id').primaryKey().defaultRandom(),
  panel: text('panel')
    .notNull()
    .references(() => panels.code),
  everyDays: integer('every_days').notNull(),
  note: text('note').notNull().default(''),
  /** draft, approved, rejected. */
  status: text('status').notNull().default('draft'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  decidedBy: uuid('decided_by'),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
});

/**
 * MADP's audience segments (consumer, professionals, patients, caregivers, teens, and any a Super Admin adds). A
 * person may hold several. Built-in segments can be renamed but not deleted, and Teens always stays a minors segment.
 */
export const audienceSegments = pgTable('audience_segment', {
  key: text('key').primaryKey(),
  label: text('label').notNull(),
  description: text('description').notNull().default(''),
  /** Every member is a minor: minor protections always apply. */
  minors: boolean('minors').notNull().default(false),
  builtIn: boolean('built_in').notNull().default(false),
  /** 'active' or 'archived'. An archived segment gets no new members and is hidden from filters. */
  status: text('status').notNull().default('active'),
  sort: smallint('sort').notNull().default(100),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  archivedBy: uuid('archived_by'),
  createdBy: uuid('created_by'),
  createdAt: created(),
  updatedAt: updated(),
});

/** A panel's own category value (User.category) and the MADP segment it joins. One value may join several. */
export const segmentRules = pgTable(
  'segment_rule',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    /** Lower case, as the panel stores it (e.g. "b2c", "minor patient"). */
    sourceValue: text('source_value').notNull(),
    segment: text('segment')
      .notNull()
      .references(() => audienceSegments.key),
    minor: boolean('minor').notNull().default(false),
    evidence: text('evidence').notNull().default(''),
    status: text('status').notNull().default('active'),
    createdBy: uuid('created_by'),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [uniqueIndex('segment_rule_key').on(t.panel, t.sourceValue, t.segment)],
);

export const masterPersons = pgTable(
  'master_person',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    /** ISO 3166-1 alpha-2, lower case; from the highest-precedence source identity. */
    country: text('country'),
    state: text('state'),
    city: text('city'),
    birthYear: smallint('birth_year'),
    gender: text('gender'),
    /** `active`, or `merged` once every source identity has moved to another person (kept for unmerge). */
    status: text('status').notNull().default('active'),
    /** Which source identity supplied each field above, by the source precedence rule (identity/precedence.ts). */
    fieldSources: jsonb('field_sources'),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index('master_person_mode_country_idx').on(t.dataMode, t.country)],
);

/** One row per panel account. PII is AES-256-GCM encrypted at field level; lookups use keyed hashes. */
export const sourceIdentities = pgTable(
  'source_identity',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    sourceMemberId: text('source_member_id').notNull(),
    sourceRespondentRef: text('source_respondent_ref'),
    masterPersonId: uuid('master_person_id')
      .notNull()
      .references(() => masterPersons.id),
    sourceCategory: text('source_category').notNull(),
    emailHash: text('email_hash'),
    emailEnc: text('email_enc'),
    emailMasked: text('email_masked'),
    phoneEnc: text('phone_enc'),
    firstNameEnc: text('first_name_enc'),
    lastNameEnc: text('last_name_enc'),
    dateOfBirthEnc: text('date_of_birth_enc'),
    /** Path of the member's photo on the panel's storage; the picture itself is never kept here. */
    photoPathEnc: text('photo_path_enc'),
    /** Alternate and work e-mail, alternate phone and postcode: JSON {altEmail, workEmail, altPhone, zip}. */
    extraContactEnc: text('extra_contact_enc'),
    emailVerification: verificationState('email_verification').notNull().default('unverified'),
    phoneVerification: verificationState('phone_verification').notNull().default('unverified'),
    qualityScore: integer('quality_score'),
    /** Location and demographics as this panel reported them; the person's values are chosen from these. */
    country: text('country'),
    state: text('state'),
    city: text('city'),
    gender: text('gender'),
    birthYear: smallint('birth_year'),
    /** IANA time zone the member gave the panel; used for quiet hours. */
    timezone: text('timezone'),
    /** The device the member last used, as the panel reported it: two words and a date, no browser string. */
    deviceKind: text('device_kind'),
    deviceOs: text('device_os'),
    deviceSeenAt: timestamp('device_seen_at', { withTimezone: true }),
    sourceActive: boolean('source_active').notNull().default(true),
    sourceCreatedAt: timestamp('source_created_at', { withTimezone: true }),
    sourceUpdatedAt: timestamp('source_updated_at', { withTimezone: true }),
    lastImportJobId: uuid('last_import_job_id'),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    uniqueIndex('source_identity_source_key').on(t.dataMode, t.panel, t.sourceMemberId),
    index('source_identity_email_hash_idx').on(t.dataMode, t.emailHash),
    index('source_identity_person_idx').on(t.masterPersonId),
  ],
);

/** A person's membership of one panel. Reward balances and communications stay per membership. */
export const panelMemberships = pgTable(
  'panel_membership',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    masterPersonId: uuid('master_person_id')
      .notNull()
      .references(() => masterPersons.id),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    sourceIdentityId: uuid('source_identity_id')
      .notNull()
      .references(() => sourceIdentities.id),
    status: text('status').notNull().default('active'),
    joinedAt: timestamp('joined_at', { withTimezone: true }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    uniqueIndex('panel_membership_identity_key').on(t.sourceIdentityId),
    index('panel_membership_person_idx').on(t.masterPersonId),
  ],
);

export const categoryMemberships = pgTable(
  'category_membership',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    masterPersonId: uuid('master_person_id')
      .notNull()
      .references(() => masterPersons.id),
    category: text('category')
      .notNull()
      .references(() => audienceSegments.key),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    /** How the membership was derived, e.g. "source_category:b2c". */
    basis: text('basis').notNull(),
    isMinor: boolean('is_minor').notNull().default(false),
    createdAt: created(),
  },
  (t) => [uniqueIndex('category_membership_key').on(t.masterPersonId, t.category, t.panel)],
);

/** Candidate links between master persons. Ambiguous matches always wait for a human; links are reversible. */
export const identityMatchCandidates = pgTable('identity_match_candidate', {
  id: uuid('id').primaryKey().defaultRandom(),
  dataMode: dataMode('data_mode').notNull(),
  sourceIdentityId: uuid('source_identity_id')
    .notNull()
    .references(() => sourceIdentities.id),
  candidatePersonId: uuid('candidate_person_id')
    .notNull()
    .references(() => masterPersons.id),
  rule: text('rule').notNull(),
  status: reviewStatus('status').notNull().default('pending'),
  decidedBy: uuid('decided_by'),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  createdAt: created(),
});

/** Every merge and unmerge of a source identity, so each link can be explained and reversed. Append only. */
export const identityLinkEvents = pgTable(
  'identity_link_event',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    action: text('action').notNull(),
    sourceIdentityId: uuid('source_identity_id')
      .notNull()
      .references(() => sourceIdentities.id),
    fromPersonId: uuid('from_person_id')
      .notNull()
      .references(() => masterPersons.id),
    toPersonId: uuid('to_person_id')
      .notNull()
      .references(() => masterPersons.id),
    candidateId: uuid('candidate_id').references(() => identityMatchCandidates.id),
    reason: text('reason'),
    actorId: uuid('actor_id'),
    createdAt: created(),
  },
  (t) => [
    index('identity_link_event_identity_idx').on(t.sourceIdentityId, t.createdAt),
    index('identity_link_event_from_idx').on(t.fromPersonId),
    index('identity_link_event_to_idx').on(t.toPersonId),
  ],
);

export const consentRecords = pgTable(
  'consent_record',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    masterPersonId: uuid('master_person_id')
      .notNull()
      .references(() => masterPersons.id),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    purpose: text('purpose').notNull(),
    channel: text('channel'),
    status: consentStatus('status').notNull(),
    evidence: jsonb('evidence').notNull(),
    capturedAt: timestamp('captured_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [
    index('consent_person_idx').on(t.masterPersonId, t.panel, t.purpose),
    // One current record per person, panel and purpose; each sync updates it in place.
    uniqueIndex('consent_current_uq').on(t.dataMode, t.masterPersonId, t.panel, t.purpose),
  ],
);

export const attributeDefinitions = pgTable('attribute_definition', {
  key: text('key').primaryKey(),
  label: text('label').notNull(),
  category: text('category').references(() => audienceSegments.key),
  valueType: text('value_type').notNull(),
  sensitivity: sensitivity('sensitivity').notNull().default('standard'),
  description: text('description').notNull().default(''),
  createdAt: created(),
});

/** Review queue + approved mappings from a source question version to a canonical attribute. */
export const sourceQuestionMappings = pgTable(
  'source_question_mapping',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    sourceQuestionId: text('source_question_id').notNull(),
    questionVersion: integer('question_version').notNull(),
    suggestedAttributeKey: text('suggested_attribute_key').references(() => attributeDefinitions.key),
    suggestionBasis: text('suggestion_basis'),
    attributeKey: text('attribute_key').references(() => attributeDefinitions.key),
    status: reviewStatus('status').notNull().default('pending'),
    valueMap: jsonb('value_map'),
    notes: text('notes'),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [
    uniqueIndex('mapping_question_version_key').on(
      t.dataMode,
      t.panel,
      t.sourceQuestionId,
      t.questionVersion,
    ),
  ],
);

/** Who looks after a topic folder on the mapping workbench (one person per folder and mode). */
export const mappingAssignments = pgTable(
  'mapping_assignment',
  {
    dataMode: dataMode('data_mode').notNull(),
    topic: text('topic').notNull(),
    adminId: uuid('admin_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    assignedBy: uuid('assigned_by'),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.dataMode, t.topic] })],
);

export const importJobs = pgTable('import_job', {
  id: uuid('id').primaryKey().defaultRandom(),
  dataMode: dataMode('data_mode').notNull(),
  panel: text('panel')
    .notNull()
    .references(() => panels.code),
  kind: text('kind').notNull(),
  dryRun: boolean('dry_run').notNull().default(false),
  status: jobStatus('status').notNull().default('queued'),
  requestedBy: uuid('requested_by'),
  counts: jsonb('counts')
    .notNull()
    .default(sql`'{}'::jsonb`),
  error: text('error'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  createdAt: created(),
});

/**
 * Dead-letter queue for source reads that still failed after the connector's retries. Holds source member ids
 * (pseudonymous references) and the error only - never answer values or PII. Entries are retried from the
 * Connectors screen and resolved, never deleted.
 */
export const deadLetters = pgTable(
  'dead_letter',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    importJobId: uuid('import_job_id').references(() => importJobs.id),
    stream: text('stream').notNull(),
    sourceMemberIds: jsonb('source_member_ids').$type<string[]>().notNull(),
    errorKind: text('error_kind').notNull(),
    error: text('error').notNull(),
    attempts: integer('attempts').notNull().default(1),
    status: text('status').$type<'open' | 'resolved'>().notNull().default('open'),
    lastAttemptAt: timestamp('last_attempt_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index('dead_letter_open_idx').on(t.dataMode, t.panel, t.status)],
);

export const syncCheckpoints = pgTable(
  'sync_checkpoint',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    stream: text('stream').notNull(),
    cursor: text('cursor'),
    lastSuccessAt: timestamp('last_success_at', { withTimezone: true }),
    lastJobId: uuid('last_job_id'),
    updatedAt: updated(),
  },
  (t) => [uniqueIndex('sync_checkpoint_key').on(t.dataMode, t.panel, t.stream)],
);

/** Inbound source events (webhooks) - none of the panels emits webhooks yet; the table exists for M3. */
export const webhookInbox = pgTable(
  'webhook_inbox',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    idempotencyKey: text('idempotency_key').notNull(),
    eventType: text('event_type').notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    signatureValid: boolean('signature_valid').notNull(),
    payloadRef: text('payload_ref').notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    error: text('error'),
  },
  (t) => [uniqueIndex('webhook_inbox_idem').on(t.panel, t.idempotencyKey)],
);

/** Transactional outbox: rows written in the same transaction as the change they announce. */
export const outbox = pgTable('outbox', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  topic: text('topic').notNull(),
  payload: jsonb('payload').notNull(),
  createdAt: created(),
  publishedAt: timestamp('published_at', { withTimezone: true }),
});

export const adminUsers = pgTable(
  'admin_user',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull().unique(),
    displayName: text('display_name').notNull(),
    passwordHash: text('password_hash').notNull(),
    totpSecretEnc: text('totp_secret_enc'),
    mfaEnabled: boolean('mfa_enabled').notNull().default(false),
    /** The 30-second step of the last accepted authenticator code; a code is accepted once (no replay). */
    totpLastStep: integer('totp_last_step'),
    isActive: boolean('is_active').notNull().default(true),
    failedAttempts: integer('failed_attempts').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    /**
     * The Primary Super Admin, the owner of MADP (Kunal, 29 Dec 2026). One account at most, set by migration 0057 or by
     * create-admin on a new database, never through the API. No other admin can change, reset, sign out or disable it.
     */
    isPrimary: boolean('is_primary').notNull().default(false),
    /** Light or dark and the colour theme of the console, as this admin likes it. */
    look: jsonb('look').$type<Look>(),
    /** When the welcome intro was first shown or skipped; null shows it at the next sign-in. */
    introSeenAt: timestamp('intro_seen_at', { withTimezone: true }),
    /** Rights chosen for this admin alone, section by section; they replace what the role gives. Null: the role's. */
    access: jsonb('access').$type<AccessMatrix>(),
    /** Invited by e-mail and has not set a password yet. */
    invitedAt: timestamp('invited_at', { withTimezone: true }),
    /** Deleted accounts keep their row, so the audit log still names them. The e-mail is freed for a new account. */
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    uniqueIndex('admin_user_primary_uq')
      .on(t.isPrimary)
      .where(sql`${t.isPrimary}`),
  ],
);

/**
 * Roles are data, not code: a role is a name and a list of permission strings, so new roles are made in the console.
 * Built-in roles (`system`) are seeded by migration and cannot be deleted; super_admin cannot be edited.
 */
export const adminRoles = pgTable('admin_role', {
  key: text('key').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  permissions: text('permissions')
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  system: boolean('system').notNull().default(false),
  /** Rights section by section (packages/contracts sections.ts). Null: the role is its list of permissions. */
  access: jsonb('access').$type<AccessMatrix>(),
  /** Panels ticked when the role is picked for a new user; null = every panel. */
  defaultBrands: text('default_brands').array(),
  createdAt: created(),
  updatedAt: updated(),
});

/** A role held by an admin on some brands. `brands` null = every brand. Admin accounts never live in panel data. */
export const adminRoleGrants = pgTable(
  'admin_role_grant',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    adminId: uuid('admin_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    roleKey: text('role_key')
      .notNull()
      .references(() => adminRoles.key),
    brands: text('brands').array(),
    createdAt: created(),
  },
  (t) => [
    uniqueIndex('admin_role_grant_uq').on(t.adminId, t.roleKey),
    index('admin_role_grant_role_idx').on(t.roleKey),
  ],
);

/** Invitation links to set the first password: single use, 48 hours. Only a hash of the token is kept. */
export const adminInvites = pgTable(
  'admin_invite',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    adminId: uuid('admin_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    invitedBy: uuid('invited_by').references(() => adminUsers.id, { onDelete: 'set null' }),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    /** Why the e-mail did not leave, in plain words. */
    problem: text('problem'),
    createdAt: created(),
  },
  (t) => [index('admin_invite_admin_idx').on(t.adminId)],
);

/** Server-side admin sessions: a session ends after ADMIN_IDLE_MINUTES without a request, or on sign-out. */
export const adminSessions = pgTable(
  'admin_session',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    adminId: uuid('admin_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    createdAt: created(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    ip: text('ip'),
    userAgent: text('user_agent'),
  },
  (t) => [index('admin_session_admin_idx').on(t.adminId)],
);

/**
 * Console sign-in policy set by a global Super Admin (one row, id 'console'). Null limits mean "never". Until a row
 * exists the API uses ADMIN_IDLE_MINUTES and AUTH_TOKEN_TTL_MINUTES.
 */
export const sessionPolicy = pgTable('session_policy', {
  id: text('id').primaryKey(),
  idleMinutes: integer('idle_minutes'),
  lifetimeMinutes: integer('lifetime_minutes'),
  updatedBy: uuid('updated_by').references(() => adminUsers.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Per-brand settings. The brand key is the panel code here and the `origin` hostname in the shared panel database;
 * `origins` lists the hostnames that belong to the brand. Money values are settings, not code.
 */
export const brandSettings = pgTable('brand_setting', {
  panel: text('panel')
    .primaryKey()
    .references(() => panels.code),
  displayName: text('display_name').notNull(),
  origins: text('origins').array().notNull(),
  languages: text('languages')
    .array()
    .notNull()
    .default(sql`'{en}'::text[]`),
  currency: text('currency').notNull().default('USD'),
  /** Points worth 1 unit of `currency`. Spec: 1,000 points = 1 USD while testing. */
  pointsPerCurrencyUnit: integer('points_per_currency_unit').notNull().default(1000),
  minRedemptionPoints: integer('min_redemption_points').notNull().default(15000),
  /** Money actions above this need a second admin (four eyes). Spec: 50 USD = 50,000 points. */
  fourEyesPoints: integer('four_eyes_points').notNull().default(50000),
  /** Six-month data check: months between "Still true?" reviews. */
  profileReviewMonths: smallint('profile_review_months').notNull().default(6),
  /** Months without activity before a member is archived. */
  archiveAfterMonths: smallint('archive_after_months').notNull().default(6),
  /** The brand's support address: the From and Reply-To of member e-mails, shown in e-mail previews. */
  supportEmail: text('support_email'),
  /** Legal footer of member e-mails and legal pages: the company that runs the brand. */
  legalName: text('legal_name'),
  /** Registered postal address for the legal footer. */
  postalAddress: text('postal_address'),
  /** The brand's published privacy policy. Null until Kunal confirms it. */
  privacyUrl: text('privacy_url'),
  updatedBy: uuid('updated_by'),
  updatedAt: updated(),
});

/**
 * How MADP reaches each panel, set in the console (Panel connections) instead of environment variables. Tokens and
 * secrets are field-encrypted and never returned. Any column left null falls back to the matching environment
 * value, so a stack configured through env keeps working. A change an admin proposes waits in `pending_enc` until
 * a second super admin approves it, unless no other super admin exists (then the proposer's authenticator code
 * suffices). Turning live sync on is the owner's approval to read that panel's production personal data.
 */
export const panelConnections = pgTable('panel_connection', {
  panel: text('panel')
    .primaryKey()
    .references(() => panels.code),
  /** Changes feeds (`/api/v1/changes/*`), read with `sync_token_enc`. */
  syncBaseUrl: text('sync_base_url'),
  syncTokenEnc: text('sync_token_enc'),
  /** Last four characters of the token, so admins can tell which one is set. */
  syncTokenHint: text('sync_token_hint'),
  /** Signed admin API (`/api/v1/admin/*`) on the shared panel backend. */
  adminBaseUrl: text('admin_base_url'),
  adminSecretEnc: text('admin_secret_enc'),
  adminSecretHint: text('admin_secret_hint'),
  /** Minutes between automatic syncs; 0 is off; null uses SYNC_INTERVAL_MINUTES. */
  syncIntervalMinutes: smallint('sync_interval_minutes'),
  liveApproved: boolean('live_approved').notNull().default(false),
  liveApprovedBy: uuid('live_approved_by'),
  liveApprovedAt: timestamp('live_approved_at', { withTimezone: true }),
  /** Proposed change waiting for a second super admin: field-encrypted JSON. */
  pendingEnc: text('pending_enc'),
  /** What the pending change touches (field names only, never values), for the screen. */
  pendingFields: text('pending_fields').array(),
  pendingBy: uuid('pending_by'),
  pendingAt: timestamp('pending_at', { withTimezone: true }),
  pendingReason: text('pending_reason'),
  lastTestAt: timestamp('last_test_at', { withTimezone: true }),
  lastTestOk: boolean('last_test_ok'),
  lastTestMessage: text('last_test_message'),
  /**
   * The panel's answer to GET /api/v1/contract (MADP Panel API Contract), from "Check contract". Null until checked;
   * MADP then assumes the shared panel backend's capabilities. Holds no personal data.
   */
  contractVersion: text('contract_version'),
  contractImplementation: text('contract_implementation'),
  contractCapabilities: text('contract_capabilities').array(),
  contractBrands: text('contract_brands').array(),
  contractCheckedAt: timestamp('contract_checked_at', { withTimezone: true }),
  contractOk: boolean('contract_ok'),
  contractMessage: text('contract_message'),
  /** Last conformance kit report: check ids, statuses and short details only, never records. */
  conformanceReport: jsonb('conformance_report'),
  conformanceAt: timestamp('conformance_at', { withTimezone: true }),
  /** Token lifetime and auto-renew picked by the owner (PanelTokenPolicy). Null: not set, MADP never renews alone. */
  tokenPolicy: jsonb('token_policy').$type<{
    lifetimeDays: number | null;
    autoRenewDaysBefore: number | null;
  }>(),
  /** The last renew of the sync token (Panel API Contract 1.5.0, admin.token). Never the token. */
  tokenRenewedAt: timestamp('token_renewed_at', { withTimezone: true }),
  tokenRenewOk: boolean('token_renew_ok'),
  tokenRenewMessage: text('token_renew_message'),
  tokenRenewAuto: boolean('token_renew_auto'),
  updatedBy: uuid('updated_by'),
  updatedAt: updated(),
});

/**
 * Append-only and hash-chained. Triggers in the migrations reject UPDATE, DELETE and TRUNCATE, and on INSERT set
 * `prev_hash` to the previous entry's hash and `hash` to sha256 over this entry (see madp_audit_hash), so a changed
 * or missing entry breaks GET /audit/verify. Never stores raw PII: before/after values are masked.
 */
export const auditEvents = pgTable(
  'audit_event',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    actorId: uuid('actor_id'),
    actorType: text('actor_type').notNull(),
    /** Roles the actor held at the time, comma-separated. */
    actorRole: text('actor_role'),
    /**
     * Brand the action was taken in; null for cross-brand or platform actions. No foreign key: the audit trail is
     * append-only and outlives a deleted panel.
     */
    panel: text('panel'),
    action: text('action').notNull(),
    targetType: text('target_type'),
    targetId: text('target_id'),
    outcome: text('outcome').notNull().default('success'),
    metadata: jsonb('metadata')
      .notNull()
      .default(sql`'{}'::jsonb`),
    before: jsonb('before'),
    after: jsonb('after'),
    reason: text('reason'),
    ip: text('ip'),
    userAgent: text('user_agent'),
    requestId: text('request_id'),
    prevHash: text('prev_hash'),
    // Set by the insert trigger; the client value is always replaced.
    hash: text('hash')
      .notNull()
      .$defaultFn(() => ''),
  },
  (t) => [
    index('audit_event_at_idx').on(t.at),
    index('audit_event_actor_idx').on(t.actorId),
    index('audit_event_action_idx').on(t.action),
    index('audit_event_panel_idx').on(t.panel),
    index('audit_event_target_idx').on(t.targetType, t.targetId),
  ],
);

// ---------------------------------------------------------------------------------------------------------------
// Engagement (Milestone 4, part 1). Templates and campaigns belong to one panel: each brand keeps its own sender,
// footer, consents and history. Nothing is sent from here yet: runs are dry runs that record what would happen.

/** A reusable message for one panel. Its content lives in versions; an approved version never changes. */
export const messageTemplates = pgTable(
  'message_template',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    key: text('key').notNull(),
    name: text('name').notNull(),
    /** welcome, newsletter, birthday, festival, reengagement, profile_recovery, survey_reminder, service. */
    kind: text('kind').notNull(),
    channel: text('channel').notNull().default('email'),
    /** Set when the template was made from a mailer pack: { pack, template, importedAt, assetHost }. */
    source: jsonb('source'),
    createdBy: uuid('created_by'),
    createdAt: created(),
  },
  (t) => [uniqueIndex('message_template_key').on(t.panel, t.key)],
);

export const messageTemplateVersions = pgTable(
  'message_template_version',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    templateId: uuid('template_id')
      .notNull()
      .references(() => messageTemplates.id),
    version: integer('version').notNull(),
    language: text('language').notNull().default('en'),
    subject: text('subject').notNull(),
    bodyHtml: text('body_html').notNull(),
    bodyText: text('body_text').notNull(),
    /** draft -> in_review -> approved | rejected; approved -> retired. */
    status: text('status').notNull().default('draft'),
    createdBy: uuid('created_by'),
    reviewedBy: uuid('reviewed_by'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewNote: text('review_note'),
    createdAt: created(),
  },
  (t) => [uniqueIndex('message_template_version_key').on(t.templateId, t.version)],
);

/** Per-panel contact rules. Frequency caps and quiet hours apply to every non-service message of that panel. */
export const fatiguePolicies = pgTable('fatigue_policy', {
  panel: text('panel')
    .primaryKey()
    .references(() => panels.code),
  maxPerWeek: integer('max_per_week').notNull().default(2),
  maxPerMonth: integer('max_per_month').notNull().default(6),
  /** Local hours (0-23) in the member's time zone when nothing is scheduled. */
  quietStartHour: smallint('quiet_start_hour').notNull().default(21),
  quietEndHour: smallint('quiet_end_hour').notNull().default(8),
  /** Fatigue score bands: score >= value -> band. */
  bands: jsonb('bands')
    .notNull()
    .default(sql`'{"high": 60, "medium": 30}'::jsonb`),
  updatedBy: uuid('updated_by'),
  updatedAt: updated(),
});

export const campaigns = pgTable(
  'campaign',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    name: text('name').notNull(),
    kind: text('kind').notNull(),
    templateVersionId: uuid('template_version_id')
      .notNull()
      .references(() => messageTemplateVersions.id),
    /** Audience: categories and countries within this panel. */
    audience: jsonb('audience').notNull(),
    /** draft -> approved -> paused | archived. Only an approved campaign can run. */
    status: text('status').notNull().default('draft'),
    createdBy: uuid('created_by'),
    approvedBy: uuid('approved_by'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index('campaign_panel_idx').on(t.dataMode, t.panel, t.status)],
);

export const campaignRuns = pgTable('campaign_run', {
  id: uuid('id').primaryKey().defaultRandom(),
  campaignId: uuid('campaign_id')
    .notNull()
    .references(() => campaigns.id),
  dryRun: boolean('dry_run').notNull(),
  counts: jsonb('counts'),
  requestedBy: uuid('requested_by'),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
});

/**
 * One line of a person's communication timeline: planned, suppressed (with the reason), and later the provider's
 * delivery states. Dry-run lines are flagged and never count towards frequency caps.
 */
export const communicationEvents = pgTable(
  'communication_event',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    masterPersonId: uuid('master_person_id')
      .notNull()
      .references(() => masterPersons.id),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    campaignId: uuid('campaign_id').references(() => campaigns.id),
    runId: uuid('run_id').references(() => campaignRuns.id),
    automationId: uuid('automation_id').references(() => automations.id),
    automationRunId: uuid('automation_run_id').references(() => automationRuns.id),
    /** The automation step (its day) this line belongs to. */
    step: integer('step'),
    channel: text('channel').notNull(),
    /** planned, suppressed, queued, sent, delivered, bounced, complained, failed, opened, clicked, opted_out. */
    state: text('state').notNull(),
    reason: text('reason'),
    dryRun: boolean('dry_run').notNull(),
    plannedFor: timestamp('planned_for', { withTimezone: true }),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('communication_event_person_idx').on(t.masterPersonId, t.occurredAt),
    index('communication_event_run_idx').on(t.runId),
    index('communication_event_automation_idx').on(t.automationId, t.masterPersonId),
    index('communication_event_panel_state_idx').on(t.panel, t.state, t.occurredAt),
  ],
);

// Lifecycle automations and the celebration calendar (Milestone 4, part 2).

/**
 * A dated greeting for one panel, reviewed by a second person before any automation can use it. `civic` entries go
 * to members in the listed countries; `religious_cultural` entries only to members who chose that greeting.
 */
export const celebrationDates = pgTable(
  'celebration_date',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    name: text('name').notNull(),
    observance: text('observance').notNull(),
    onDate: date('on_date').notNull(),
    countries: text('countries').array().notNull(),
    note: text('note'),
    /** pending -> approved | rejected. */
    status: text('status').notNull().default('pending'),
    createdBy: uuid('created_by'),
    reviewedBy: uuid('reviewed_by'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewNote: text('review_note'),
    createdAt: created(),
  },
  (t) => [index('celebration_date_panel_idx').on(t.panel, t.onDate)],
);

/** A lifecycle automation. Its rules live in versions; `currentVersionId` is the approved one that runs. */
export const automations = pgTable(
  'automation',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    name: text('name').notNull(),
    trigger: text('trigger').notNull(),
    /** draft (nothing approved yet) -> active <-> paused; any -> archived. */
    status: text('status').notNull().default('draft'),
    currentVersionId: uuid('current_version_id'),
    /** Its own Live switch for real sending (Sending control). Off until the owner turns it on. */
    sendLive: boolean('send_live').notNull().default(false),
    /** Steps (by their day) the owner chose to skip while it sends. */
    skipSteps: integer('skip_steps')
      .array()
      .notNull()
      .default(sql`'{}'::integer[]`),
    createdBy: uuid('created_by'),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index('automation_panel_idx').on(t.dataMode, t.panel, t.status)],
);

/** One version of an automation's rules. Approved versions never change; a change or a rollback is a new version. */
export const automationVersions = pgTable(
  'automation_version',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    automationId: uuid('automation_id')
      .notNull()
      .references(() => automations.id),
    version: integer('version').notNull(),
    config: jsonb('config').notNull(),
    steps: jsonb('steps').notNull(),
    /** draft -> in_review -> approved | rejected; approved -> superseded. */
    status: text('status').notNull().default('draft'),
    /** The version this one was restored from, for a rollback. */
    restoredFrom: uuid('restored_from'),
    createdBy: uuid('created_by'),
    reviewedBy: uuid('reviewed_by'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewNote: text('review_note'),
    createdAt: created(),
  },
  (t) => [uniqueIndex('automation_version_key').on(t.automationId, t.version)],
);

export const automationRuns = pgTable('automation_run', {
  id: uuid('id').primaryKey().defaultRandom(),
  automationId: uuid('automation_id')
    .notNull()
    .references(() => automations.id),
  versionId: uuid('version_id')
    .notNull()
    .references(() => automationVersions.id),
  dryRun: boolean('dry_run').notNull(),
  asOf: timestamp('as_of', { withTimezone: true }).notNull(),
  counts: jsonb('counts'),
  error: text('error'),
  requestedBy: uuid('requested_by'),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
});

// Loyalty (Milestone 5). Each panel keeps its own wallet: MADP mirrors it read-only, per panel membership, and
// never merges balances across panels, even for one person.

/** One wallet mirror per panel membership. */
export const loyaltyAccounts = pgTable(
  'loyalty_account',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    panelMembershipId: uuid('panel_membership_id')
      .notNull()
      .references(() => panelMemberships.id),
    sourceMemberId: text('source_member_id').notNull(),
    createdAt: created(),
  },
  (t) => [
    uniqueIndex('loyalty_account_membership_key').on(t.panelMembershipId),
    uniqueIndex('loyalty_account_source_key').on(t.dataMode, t.panel, t.sourceMemberId),
  ],
);

/**
 * Append-only reward ledger (a trigger rejects updates and deletes). Each line moves `points` (signed) into one
 * bucket: pending, approved, reversed or redeemed. A source row's position is the bucket its lines leave
 * non-zero; a change at the source appends lines that move it, numbered by `seq`, so re-reading a feed never
 * books anything twice.
 */
export const rewardLedger = pgTable(
  'reward_ledger',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    accountId: uuid('account_id')
      .notNull()
      .references(() => loyaltyAccounts.id),
    /** reward (panel Rewards row) or response (panel survey Response). */
    sourceKind: text('source_kind').notNull(),
    sourceRef: text('source_ref').notNull(),
    seq: integer('seq').notNull(),
    bucket: text('bucket').notNull(),
    points: integer('points').notNull(),
    /** mirror (follows the panel) or approval (a MADP decision on a pending survey complete). */
    entryKind: text('entry_kind').notNull(),
    category: text('category').notNull(),
    /** Profile slug or survey slug. */
    reference: text('reference'),
    sourceStatus: text('source_status'),
    sourceUpdatedAt: timestamp('source_updated_at', { withTimezone: true }),
    importJobId: uuid('import_job_id'),
    decidedBy: uuid('decided_by'),
    note: text('note'),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('reward_ledger_source_seq_key').on(t.dataMode, t.panel, t.sourceKind, t.sourceRef, t.seq),
    index('reward_ledger_account_idx').on(t.accountId, t.recordedAt),
    index('reward_ledger_panel_bucket_idx').on(t.dataMode, t.panel, t.bucket),
  ],
);

/** Survey responses as the panel reports them: who took which survey, the outcome and its points. */
export const surveyParticipations = pgTable(
  'survey_participation',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    panelMembershipId: uuid('panel_membership_id')
      .notNull()
      .references(() => panelMemberships.id),
    sourceResponseId: text('source_response_id').notNull(),
    surveySlug: text('survey_slug'),
    status: text('status').notNull(),
    points: integer('points').notNull().default(0),
    loi: real('loi'),
    source: text('source'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    sourceUpdatedAt: timestamp('source_updated_at', { withTimezone: true }),
    updatedAt: updated(),
  },
  (t) => [
    uniqueIndex('survey_participation_source_key').on(t.dataMode, t.panel, t.sourceResponseId),
    index('survey_participation_membership_idx').on(t.panelMembershipId, t.endedAt),
  ],
);

/** A reconciliation of one panel's mirrored ledger against a full read of the panel's feeds. */
export const loyaltyReconciliations = pgTable('loyalty_reconciliation', {
  id: uuid('id').primaryKey().defaultRandom(),
  dataMode: dataMode('data_mode').notNull(),
  panel: text('panel')
    .notNull()
    .references(() => panels.code),
  repaired: boolean('repaired').notNull(),
  report: jsonb('report').notNull(),
  requestedBy: uuid('requested_by'),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
});

// Supply360 (Milestone 6). A separate product that calls MADP as a signed service client. It sees counts,
// eligibility and pseudonymous references only; the tables below never hold names, addresses or answers.

export const serviceClients = pgTable(
  'service_client',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    name: text('name').notNull(),
    /** Public id sent in x-madp-client. */
    clientId: text('client_id').notNull(),
    /** HMAC signing secret, field-encrypted (shown once at creation). */
    secretEnc: text('secret_enc').notNull(),
    scopes: text('scopes').array().notNull(),
    panels: text('panels').array().notNull(),
    rateLimitPerMinute: integer('rate_limit_per_minute').notNull().default(120),
    /** active | revoked */
    status: text('status').notNull().default('active'),
    createdBy: uuid('created_by'),
    createdAt: created(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    /** Where MADP posts delivery reports (Supply360's "Delivery reports URL"). Survey links must share its origin. */
    callbackUrl: text('callback_url'),
  },
  (t) => [uniqueIndex('service_client_client_id_key').on(t.clientId)],
);

/** Nonces seen inside the timestamp window; a repeat is a replay. Old rows are pruned. */
export const serviceNonces = pgTable(
  'service_nonce',
  {
    clientId: uuid('client_id')
      .notNull()
      .references(() => serviceClients.id),
    nonce: text('nonce').notNull(),
    seenAt: timestamp('seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('service_nonce_key').on(t.clientId, t.nonce),
    index('service_nonce_seen_idx').on(t.seenAt),
  ],
);

export const serviceIdempotency = pgTable(
  'service_idempotency',
  {
    clientId: uuid('client_id')
      .notNull()
      .references(() => serviceClients.id),
    key: text('key').notNull(),
    route: text('route').notNull(),
    requestHash: text('request_hash').notNull(),
    status: integer('status').notNull(),
    response: jsonb('response').notNull(),
    createdAt: created(),
  },
  (t) => [uniqueIndex('service_idempotency_key').on(t.clientId, t.key)],
);

/**
 * A pseudonymous reference to one panel membership, for one service client. Random, so references cannot be
 * linked across clients or back to a person without MADP.
 */
export const serviceReferences = pgTable(
  'service_reference',
  {
    ref: text('ref').primaryKey(),
    clientId: uuid('client_id')
      .notNull()
      .references(() => serviceClients.id),
    dataMode: dataMode('data_mode').notNull(),
    panelMembershipId: uuid('panel_membership_id')
      .notNull()
      .references(() => panelMemberships.id),
    createdAt: created(),
  },
  (t) => [uniqueIndex('service_reference_member_key').on(t.clientId, t.panelMembershipId)],
);

export const audienceReservations = pgTable(
  'audience_reservation',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    clientId: uuid('client_id')
      .notNull()
      .references(() => serviceClients.id),
    projectRef: text('project_ref').notNull(),
    /** adults, parents or teens; its invitations follow it. */
    audience: text('audience').notNull().default('adults'),
    /** active | released | expired */
    status: text('status').notNull().default('active'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: created(),
    releasedAt: timestamp('released_at', { withTimezone: true }),
  },
  (t) => [index('audience_reservation_client_idx').on(t.clientId, t.projectRef)],
);

export const reservationMembers = pgTable(
  'reservation_member',
  {
    reservationId: uuid('reservation_id')
      .notNull()
      .references(() => audienceReservations.id),
    panelMembershipId: uuid('panel_membership_id')
      .notNull()
      .references(() => panelMemberships.id),
    ref: text('ref').notNull(),
    /** Why the last invitation check left this member out (consent, opt-out, cap, ...); null when they passed. */
    refusedReason: text('refused_reason'),
    refusedAt: timestamp('refused_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('reservation_member_key').on(t.reservationId, t.panelMembershipId),
    index('reservation_member_membership_idx').on(t.panelMembershipId),
  ],
);

/** A survey invitation MADP authorised for one member of a reservation. Its status follows participation events. */
export const surveyInvitations = pgTable(
  'survey_invitation',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    panelMembershipId: uuid('panel_membership_id')
      .notNull()
      .references(() => panelMemberships.id),
    clientId: uuid('client_id')
      .notNull()
      .references(() => serviceClients.id),
    reservationId: uuid('reservation_id')
      .notNull()
      .references(() => audienceReservations.id),
    projectRef: text('project_ref').notNull(),
    ref: text('ref').notNull(),
    /** authorized, then the latest participation event (click, start, complete, terminate, ...). */
    status: text('status').notNull().default('authorized'),
    authorizedAt: timestamp('authorized_at', { withTimezone: true }).notNull().defaultNow(),
    clickedAt: timestamp('clicked_at', { withTimezone: true }),
    updatedAt: updated(),
  },
  (t) => [
    uniqueIndex('survey_invitation_member_key').on(t.reservationId, t.panelMembershipId),
    index('survey_invitation_membership_idx').on(t.panelMembershipId),
  ],
);

/**
 * One hand-off of a survey invitation, reminder or reinvite from Supply360 (24 Dec 2026): queued in `mail_outbox`, or
 * refused with the reason. The status follows the mail and is reported back to the client's callback URL.
 */
export const surveyDeliveries = pgTable(
  'survey_delivery',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    clientId: uuid('client_id')
      .notNull()
      .references(() => serviceClients.id),
    invitationId: uuid('invitation_id')
      .notNull()
      .references(() => surveyInvitations.id),
    /** invitation, reminder or reinvite. */
    kind: text('kind').notNull(),
    channel: text('channel').notNull().default('email'),
    /** queued, sent, delivered, opened, bounced, complained, failed, dropped or refused. */
    status: text('status').notNull(),
    reason: text('reason'),
    mailId: uuid('mail_id'),
    eventId: uuid('event_id'),
    notBefore: timestamp('not_before', { withTimezone: true }),
    /** When the status last changed. */
    statusAt: timestamp('status_at', { withTimezone: true }).notNull().defaultNow(),
    /** The last status Supply360 acknowledged. */
    reportedStatus: text('reported_status'),
    reportAttempts: integer('report_attempts').notNull().default(0),
    nextReportAt: timestamp('next_report_at', { withTimezone: true }).notNull().defaultNow(),
    reportError: text('report_error'),
    createdAt: created(),
  },
  (t) => [
    index('survey_delivery_invitation_idx').on(t.invitationId, t.createdAt),
    index('survey_delivery_status_idx').on(t.status),
    uniqueIndex('survey_delivery_mail_key').on(t.mailId),
  ],
);

/**
 * How one Supply360 project shows on the panels' Surveys page. Supply360 fills it in with the invitations it hands over
 * (26 Dec 2026). No row, or `live` off: nothing shows and survey mails work as they did before.
 */
export const surveyProjects = pgTable(
  'survey_project',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    clientId: uuid('client_id')
      .notNull()
      .references(() => serviceClients.id),
    projectRef: text('project_ref').notNull(),
    name: text('name').notNull(),
    /** Null: the length Supply360 sends. */
    minutes: integer('minutes'),
    points: integer('points').notNull().default(0),
    live: boolean('live').notNull().default(false),
    /** all; `chosen` only on projects an admin limited to chosen members before 26 Dec 2026. */
    audience: text('audience').notNull().default('all'),
    updatedBy: uuid('updated_by'),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [uniqueIndex('survey_project_key').on(t.clientId, t.projectRef)],
);

/** Whether Supply360 has a project open, on hold or closed (26 Dec 2026). No row: open. */
export const surveyProjectStates = pgTable(
  'survey_project_state',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    clientId: uuid('client_id')
      .notNull()
      .references(() => serviceClients.id),
    projectRef: text('project_ref').notNull(),
    /** open, hold or closed. */
    state: text('state').notNull(),
    /** Supply360's own count of changes; an older one is ignored. */
    version: integer('version').notNull(),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [uniqueIndex('survey_project_state_key').on(t.clientId, t.projectRef)],
);

/** One member's card for one Supply360 project: their own link, whether they were chosen, and what the panel shows. */
export const surveyCards = pgTable(
  'survey_card',
  {
    /** Also the card's key on the panel. */
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    clientId: uuid('client_id')
      .notNull()
      .references(() => serviceClients.id),
    projectRef: text('project_ref').notNull(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    panelMembershipId: uuid('panel_membership_id')
      .notNull()
      .references(() => panelMemberships.id),
    /** The invitation Supply360 last handed over for this member; null while only chosen. */
    invitationId: uuid('invitation_id').references(() => surveyInvitations.id),
    linkEnc: text('link_enc'),
    loiMinutes: integer('loi_minutes'),
    closesAt: timestamp('closes_at', { withTimezone: true }),
    chosenAt: timestamp('chosen_at', { withTimezone: true }),
    chosenBy: uuid('chosen_by'),
    /** The points Supply360 offered this member; null: the project's. */
    offeredPoints: integer('offered_points'),
    /** The points the member was shown; kept once they finish. */
    points: integer('points'),
    /** approved or rejected after a complete, by Supply360 (`decided_by` null) or, before 26 Dec 2026, an admin. */
    decision: text('decision'),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decisionReason: text('decision_reason'),
    /** The status the panel last confirmed; null when the card was never there. */
    panelState: text('panel_state'),
    /** When the panel first confirmed the card. Null for cards confirmed before 2 Jan 2027. */
    reachedAt: timestamp('reached_at', { withTimezone: true }),
    /** What the panel last took, so an unchanged card is not sent again. */
    pushedHash: text('pushed_hash'),
    /** Set while a change waits to go to the panel; `rev` tells a change made during a push. */
    nextPushAt: timestamp('next_push_at', { withTimezone: true }),
    rev: integer('rev').notNull().default(0),
    attempts: integer('attempts').notNull().default(0),
    pushError: text('push_error'),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    uniqueIndex('survey_card_member_key').on(t.clientId, t.projectRef, t.panelMembershipId),
    index('survey_card_invitation_idx').on(t.invitationId),
    index('survey_card_push_idx').on(t.nextPushAt),
  ],
);

export const participationEvents = pgTable(
  'participation_event',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clientId: uuid('client_id')
      .notNull()
      .references(() => serviceClients.id),
    eventId: text('event_id').notNull(),
    invitationId: uuid('invitation_id')
      .notNull()
      .references(() => surveyInvitations.id),
    event: text('event').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    receivedAt: created(),
  },
  (t) => [
    uniqueIndex('participation_event_key').on(t.clientId, t.eventId),
    index('participation_event_invitation_idx').on(t.invitationId),
  ],
);

// ---------------------------------------------------------------------------------------------------------------
// Consent and preference center (spec §11, screen 14). consent_record keeps the current state that the panel
// reports. consent_event is its append-only history, written by a database trigger on every change, so the
// evidence of each grant or withdrawal outlives later syncs. contact_preference holds channel opt-outs that a
// member asked MADP for directly. MADP never grants consent itself: only the panel can.

export const consentEvents = pgTable(
  'consent_event',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    dataMode: dataMode('data_mode').notNull(),
    /** No foreign key: the history is kept as evidence even if the person is later merged or erased. */
    masterPersonId: uuid('master_person_id').notNull(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    purpose: text('purpose').notNull(),
    previousStatus: consentStatus('previous_status'),
    status: consentStatus('status').notNull(),
    evidence: jsonb('evidence').notNull(),
    capturedAt: timestamp('captured_at', { withTimezone: true }),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('consent_event_person_idx').on(t.masterPersonId, t.panel),
    index('consent_event_at_idx').on(t.dataMode, t.panel, t.at),
  ],
);

export const contactPreferences = pgTable(
  'contact_preference',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    /** Per panel membership, so the preference follows the account through identity merges and unmerges. */
    panelMembershipId: uuid('panel_membership_id')
      .notNull()
      .references(() => panelMemberships.id),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    /** email, sms, push, whatsapp, or all. */
    channel: text('channel').notNull(),
    /** opted_out, or resumed (lifts an earlier MADP opt-out only; it never grants panel consent). */
    status: text('status').notNull(),
    source: text('source').notNull(),
    reason: text('reason').notNull(),
    recordedBy: uuid('recorded_by').notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('contact_preference_membership_idx').on(t.panelMembershipId, t.channel, t.recordedAt)],
);

// ---------------------------------------------------------------------------------------------------------------
// Privacy requests (spec §11, screen 15): access, correction, deletion and restriction, with due dates and an
// append-only trail. Panels own the member record, so MADP erases its own copy, holds the member out of later
// syncs, and tracks the panel's own deletion until its deletions feed confirms it.

export const privacyRequests = pgTable(
  'privacy_request',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    masterPersonId: uuid('master_person_id').notNull(),
    /** access, correction, deletion, restriction. */
    kind: text('kind').notNull(),
    panels: text('panels').array().notNull(),
    /** received, verified, completed, rejected. Deletion also passes awaiting_panel. */
    status: text('status').notNull().default('received'),
    /** Where it came from, e.g. a ticket number. No personal data. */
    reference: text('reference').notNull(),
    jurisdiction: text('jurisdiction'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by').notNull(),
    verifiedBy: uuid('verified_by'),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    result: jsonb('result')
      .notNull()
      .default(sql`'{}'::jsonb`),
  },
  (t) => [
    index('privacy_request_status_idx').on(t.dataMode, t.status, t.dueAt),
    index('privacy_request_person_idx').on(t.masterPersonId),
  ],
);

export const privacyRequestEvents = pgTable(
  'privacy_request_event',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    requestId: uuid('request_id')
      .notNull()
      .references(() => privacyRequests.id),
    action: text('action').notNull(),
    actorId: uuid('actor_id'),
    note: text('note').notNull().default(''),
    metadata: jsonb('metadata')
      .notNull()
      .default(sql`'{}'::jsonb`),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('privacy_request_event_request_idx').on(t.requestId, t.at)],
);

/** Members erased in MADP on request: later syncs skip them until the panel has deleted them too. */
export const erasureHolds = pgTable(
  'erasure_hold',
  {
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    sourceMemberId: text('source_member_id').notNull(),
    requestId: uuid('request_id')
      .notNull()
      .references(() => privacyRequests.id),
    createdAt: created(),
    panelDeletedAt: timestamp('panel_deleted_at', { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.dataMode, t.panel, t.sourceMemberId] })],
);

/**
 * Independent verification of a member's claim (screen 8): one admin records the check, another decides it. Holds no
 * personal data; `reference` points to where the proof is kept. Erased with the membership on a privacy deletion.
 */
export const verificationEvidence = pgTable(
  'verification_evidence',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    /** The person comes from the membership, so identity merges and unmerges carry the evidence with them. */
    panelMembershipId: uuid('panel_membership_id')
      .notNull()
      .references(() => panelMemberships.id),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    /** identity, age, hcp_licence, employment. */
    claim: text('claim').notNull(),
    method: text('method').notNull(),
    reference: text('reference').notNull(),
    /** pending, verified, rejected, revoked. */
    status: text('status').notNull().default('pending'),
    expiresOn: date('expires_on'),
    recordedBy: uuid('recorded_by').notNull(),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decisionNote: text('decision_note'),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    index('verification_evidence_status_idx').on(t.dataMode, t.panel, t.status),
    index('verification_evidence_membership_idx').on(t.panelMembershipId),
  ],
);

/**
 * Rule-based insights (screen 34), one open row per data mode, panel and rule. Counts only. A person accepts or
 * dismisses each one; a refresh resolves open insights whose rule no longer fires.
 */
export const insights = pgTable(
  'insight',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    rule: text('rule').notNull(),
    /** info, warning, critical. */
    severity: text('severity').notNull(),
    title: text('title').notNull(),
    detail: text('detail').notNull(),
    recommendation: text('recommendation').notNull(),
    /** Where to act, an admin path such as /identity. */
    link: text('link'),
    evidence: jsonb('evidence').notNull(),
    /** open, accepted, dismissed, resolved. */
    status: text('status').notNull().default('open'),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decisionNote: text('decision_note'),
  },
  (t) => [
    uniqueIndex('insight_open_uq')
      .on(t.dataMode, t.panel, t.rule)
      .where(sql`status = 'open'`),
    index('insight_status_idx').on(t.dataMode, t.status, t.lastSeenAt),
  ],
);

/**
 * Questionnaire builder drafts (spec screens 11 and 12): a change to one panel profile's pages and show logic, held
 * in MADP until a second admin approves it, then written to the panel through its admin API. `base` is the profile
 * as it was when the draft started, so the reviewer sees what changes and apply can refuse a profile that moved on.
 * No member data: questions, options and pages only.
 */
export const questionnaireDrafts = pgTable(
  'questionnaire_draft',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    category: text('category').notNull(),
    slug: text('slug').notNull(),
    profileId: text('profile_id').notNull(),
    note: text('note'),
    base: jsonb('base').notNull(),
    spec: jsonb('spec').notNull(),
    /** draft -> review -> approved | rejected; approved -> applied. draft or review -> discarded. */
    status: text('status').notNull().default('draft'),
    createdBy: uuid('created_by').notNull(),
    submittedBy: uuid('submitted_by'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    reviewedBy: uuid('reviewed_by'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewNote: text('review_note'),
    appliedBy: uuid('applied_by'),
    appliedAt: timestamp('applied_at', { withTimezone: true }),
    /** What apply wrote, step by step, and the panel version it opened. */
    applyResult: jsonb('apply_result'),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    index('questionnaire_draft_panel_idx').on(t.dataMode, t.panel, t.status),
    // One open draft per profile, so two admins don't overwrite each other's work.
    uniqueIndex('questionnaire_draft_open_uq')
      .on(t.dataMode, t.panel, t.category, t.slug)
      .where(sql`status in ('draft', 'review', 'approved')`),
  ],
);

/**
 * When each admin last marked a panel's new sign-ups as seen. The console's new-member bell counts members MADP
 * learned about after this moment. No panel data is kept here, so there is no data_mode.
 */
export const adminNewMemberSeen = pgTable(
  'admin_new_member_seen',
  {
    adminUserId: uuid('admin_user_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    seenAt: timestamp('seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.adminUserId, t.panel] })],
);

/**
 * Saved views of the Members table: a name plus list filters and sort, per brand. Filters only (never a search for one
 * person), so no panel data is kept and there is no data_mode.
 */
export const memberSavedViews = pgTable(
  'member_saved_view',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    adminUserId: uuid('admin_user_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    params: jsonb('params').notNull(),
    shared: boolean('shared').notNull().default(false),
    createdAt: created(),
  },
  (t) => [index('member_saved_view_panel_idx').on(t.panel, t.adminUserId)],
);

/**
 * The Members table's "Type" column rules of one brand (which question-bank answers show for which panel
 * category: B2B designation, HCP type, caregiver type, patient condition...). Settings only, no panel data, so no
 * data_mode. A brand with no row uses the defaults in code.
 */
export const memberTypeRules = pgTable('member_type_rules', {
  panel: text('panel')
    .primaryKey()
    .references(() => panels.code),
  rules: jsonb('rules').notNull(),
  updatedBy: uuid('updated_by'),
  updatedAt: updated(),
});

/**
 * Admin tags on panel members ("VIP", "check payout", ...), per brand. The member is the panel's own id. A tag is a
 * label, not personal data, but it is about a panel member, so it carries data_mode.
 */
export const memberTags = pgTable(
  'member_tag',
  {
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    memberId: text('member_id').notNull(),
    tag: text('tag').notNull(),
    dataMode: dataMode('data_mode').notNull(),
    createdBy: uuid('created_by'),
    createdAt: created(),
  },
  (t) => [
    primaryKey({ columns: [t.panel, t.dataMode, t.memberId, t.tag] }),
    index('member_tag_by_tag_idx').on(t.panel, t.dataMode, t.tag),
  ],
);

/** Admin notes on a panel member. Free text may hold personal data: reads are audited, only the author deletes. */
export const memberNotes = pgTable(
  'member_note',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    memberId: text('member_id').notNull(),
    dataMode: dataMode('data_mode').notNull(),
    body: text('body').notNull(),
    pinned: boolean('pinned').notNull().default(false),
    createdBy: uuid('created_by').references(() => adminUsers.id, { onDelete: 'set null' }),
    createdAt: created(),
  },
  (t) => [index('member_note_member_idx').on(t.panel, t.dataMode, t.memberId)],
);

/** When each admin last looked at the possible-duplicate alerts of a panel. Settings only, no panel data. */
export const adminFraudSeen = pgTable(
  'admin_fraud_seen',
  {
    adminUserId: uuid('admin_user_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    seenAt: timestamp('seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.adminUserId, t.panel] })],
);

/**
 * Alert rules an admin sets for themself ("tell me when MHO patient sign-ups in the last hour go above 20"). Settings
 * only: the counts are worked out from MADP's synced data each time they are checked, so no panel data is stored here.
 */
export const adminAlertRule = pgTable(
  'admin_alert_rule',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    adminUserId: uuid('admin_user_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** null: each panel the admin can see, checked one by one. */
    panel: text('panel').references(() => panels.code),
    metric: text('metric').notNull(),
    segment: text('segment'),
    comparator: text('comparator').notNull(),
    threshold: integer('threshold').notNull(),
    window: text('window').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    mutedUntil: timestamp('muted_until', { withTimezone: true }),
    createdAt: created(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('admin_alert_rule_admin_idx').on(t.adminUserId)],
);

/**
 * Searches saved on the Audience explorer: the filters and the count when saved, never a list of people, so no
 * panel data is stored here. Every admin who can count sees them; only the author or a Super Admin removes one.
 */
export const savedAudiences = pgTable(
  'saved_audience',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    filters: jsonb('filters').notNull(),
    people: integer('people'),
    createdBy: uuid('created_by').references(() => adminUsers.id, { onDelete: 'set null' }),
    createdAt: created(),
  },
  (t) => [index('saved_audience_created_idx').on(t.createdAt)],
);

/** One row per panel per day: the Profile freshness numbers that day, for the trend chart and the weekly card. */
export const freshnessSnapshots = pgTable(
  'freshness_snapshot',
  {
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel').notNull(),
    day: date('day').notNull(),
    active: integer('active').notNull(),
    withAnswers: integer('with_answers').notNull(),
    due: integer('due').notNull(),
    /** 0-100, see freshness-rules.ts healthScore. */
    health: smallint('health').notNull(),
    takenAt: timestamp('taken_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.dataMode, t.panel, t.day] })],
);

/** A target the team sets for a panel: health score, share profiled or share fresh (0-100). */
export const freshnessGoals = pgTable(
  'freshness_goal',
  {
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel').notNull(),
    metric: text('metric').notNull(),
    target: smallint('target').notNull(),
    setBy: uuid('set_by'),
    setAt: timestamp('set_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.dataMode, t.panel, t.metric] })],
);

/**
 * How old an answer in one topic folder may get before it counts as stale ("ask again after N days"). Panel '*' is
 * every panel. Rule-based only; MADP uses it for its own freshness numbers and asks nothing of the panel by itself.
 */
export const freshnessRules = pgTable(
  'freshness_rule',
  {
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel').notNull().default('*'),
    topic: text('topic').notNull(),
    maxAgeDays: integer('max_age_days').notNull(),
    setBy: uuid('set_by'),
    setAt: timestamp('set_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.dataMode, t.panel, t.topic] })],
);

/**
 * A bonus-points offer for members who update old answers, as a draft that a second admin approves or rejects. MADP
 * records the decision only: no points move until the panel supports such offers and the owner approves going live.
 */
export const freshnessOffers = pgTable('freshness_offer', {
  id: uuid('id').primaryKey().defaultRandom(),
  dataMode: dataMode('data_mode').notNull(),
  panel: text('panel').notNull(),
  topic: text('topic'),
  points: integer('points').notNull(),
  note: text('note').notNull().default(''),
  status: text('status').notNull().default('draft'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  decidedBy: uuid('decided_by'),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
});

/** One row per panel per day with the quality page's numbers, for the 30-day trend. Taken when the page is opened. */
export const qualitySnapshots = pgTable(
  'quality_snapshot',
  {
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel').notNull(),
    day: date('day').notNull(),
    members: integer('members').notNull(),
    /** 0-100, see verification/quality-rules.ts panelScore. */
    score: smallint('score').notNull(),
    /** Members failing at least one check. */
    flagged: integer('flagged').notNull(),
    emailVerified: integer('email_verified').notNull(),
    takenAt: timestamp('taken_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.dataMode, t.panel, t.day] })],
);

/** A quality target per panel: score, share with a verified e-mail, or share with no problem (0-100). */
export const qualityGoals = pgTable(
  'quality_goal',
  {
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel').notNull(),
    metric: text('metric').notNull(),
    target: smallint('target').notNull(),
    setBy: uuid('set_by'),
    setAt: timestamp('set_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.dataMode, t.panel, t.metric] })],
);

/**
 * "When a member has <check>, take <points> off their trust score." Drafted by one admin, approved by another; the
 * newest approved rule for a panel (else for '*') wins over the built-in points.
 */
export const qualityRules = pgTable('quality_rule', {
  id: uuid('id').primaryKey().defaultRandom(),
  dataMode: dataMode('data_mode').notNull(),
  panel: text('panel').notNull().default('*'),
  check: text('check').notNull(),
  points: smallint('points').notNull(),
  note: text('note').notNull().default(''),
  /** draft, approved, rejected. */
  status: text('status').notNull().default('draft'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  decidedBy: uuid('decided_by'),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
});

/**
 * Quality thresholds per panel (2026-12-04): one row per proposed change, holding the whole set of numbers. Drafted
 * with a reason by one admin, approved or rejected by another; the newest approved row of a panel is what applies.
 * `push_state` records what the panel said when MADP sent the panel-side numbers after approval.
 */
export const qualityThresholds = pgTable(
  'quality_threshold',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel').notNull(),
    settings: jsonb('settings').notNull(),
    reason: text('reason').notNull(),
    /** draft, approved, rejected. */
    status: text('status').notNull().default('draft'),
    createdBy: uuid('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decisionNote: text('decision_note'),
    /** applied, not_supported, failed, unchanged; null until approved. */
    pushState: text('push_state'),
    pushMessage: text('push_message'),
  },
  (t) => [index('quality_threshold_panel_idx').on(t.dataMode, t.panel, t.status, t.decidedAt)],
);

/**
 * Members' social follow requests (Panel API Contract 1.11.0, admin.social_follows), 2026-12-08. The panel keeps the
 * request, the handle and the screenshot; MADP keeps only what its filters and four-eyes need: who (the panel member
 * id), which platform, the status and the points. Refreshed whenever the Social follows screen or a member page reads
 * the panel, and by "Refresh from the panel". `awaiting_*` holds an approval that waits for a second MADP admin (points
 * at or above the brand's four-eyes amount); nothing is sent to the panel until then.
 */
export const socialFollows = pgTable(
  'social_follow',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel').notNull(),
    /** The request's id on the panel. */
    sourceId: text('source_id').notNull(),
    sourceMemberId: text('source_member_id').notNull(),
    platform: text('platform').notNull(),
    /** pending, approved, rejected (as the panel last said). */
    status: text('status').notNull(),
    points: integer('points').notNull().default(0),
    requestedAt: timestamp('requested_at', { withTimezone: true }),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    syncedAt: timestamp('synced_at', { withTimezone: true }).notNull().defaultNow(),
    awaitingBy: uuid('awaiting_by'),
    awaitingReason: text('awaiting_reason'),
    awaitingAt: timestamp('awaiting_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('social_follow_source_idx').on(t.dataMode, t.panel, t.sourceId),
    index('social_follow_member_idx').on(t.dataMode, t.panel, t.sourceMemberId, t.status),
  ],
);

/**
 * MADP's side of Social Media Rewards (Panel API Contract 1.18.0): one row per submission of a panel's member. Holds the
 * decision, the transaction id the points are released with, and MADP's own checks. The link, account name and
 * screenshot stay on the panel; here are only keyed hashes, to find the same post on another account or panel.
 */
export const socialRewards = pgTable(
  'social_reward',
  {
    /** Also the transaction id the panel credits the points with, once. */
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel').notNull(),
    sourceId: text('source_id').notNull(),
    sourceMemberId: text('source_member_id').notNull(),
    activity: text('activity').notNull(),
    platform: text('platform').notNull(),
    /** As the panel last said. */
    status: text('status').notNull(),
    points: integer('points').notNull(),
    /** Set by the approval in MADP; the only amount MADP ever releases. */
    approvedPoints: integer('approved_points'),
    approvedBy: uuid('approved_by'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    linkHash: text('link_hash'),
    accountHash: text('account_hash'),
    shotHash: text('shot_hash'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull(),
    keepUntil: timestamp('keep_until', { withTimezone: true }).notNull(),
    dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
    creditedAt: timestamp('credited_at', { withTimezone: true }),
    /** live, gone or unknown: the platform's own public endpoint, when last asked. */
    linkState: text('link_state'),
    linkCheckedAt: timestamp('link_checked_at', { withTimezone: true }),
    /** Sent back on the day of the points, because nobody could confirm the post stayed public. */
    finalCheck: boolean('final_check').notNull().default(false),
    /** Why the last release failed, and when to try again. */
    problem: text('problem'),
    nextTryAt: timestamp('next_try_at', { withTimezone: true }),
    awaitingBy: uuid('awaiting_by'),
    awaitingPoints: integer('awaiting_points'),
    awaitingReason: text('awaiting_reason'),
    awaitingAt: timestamp('awaiting_at', { withTimezone: true }),
    syncedAt: timestamp('synced_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('social_reward_source_idx').on(t.dataMode, t.panel, t.sourceId),
    index('social_reward_link_idx').on(t.dataMode, t.linkHash),
    index('social_reward_account_idx').on(t.dataMode, t.accountHash),
    index('social_reward_shot_idx').on(t.dataMode, t.shotHash),
  ],
);

/**
 * Connect (SampConnect) in the panels' dashboards, run from MADP. One row holds the installation, its key (encrypted)
 * and MADP's own switches; everything members can do there is a setting of the installation itself.
 */
export const connectSettings = pgTable('connect_setting', {
  id: text('id').primaryKey().default('connect'),
  baseUrl: text('base_url'),
  keyEnc: text('key_enc'),
  nameStyle: text('name_style').notNull().default('full'),
  /** New and changed members get their account by themselves. Off until an admin switches it on. */
  auto: boolean('auto').notNull().default(false),
  /** The key MADP opens Connect with for its own staff. */
  staffKeyEnc: text('staff_key_enc'),
  /** Admins who opened Connect, so their account there closes when their MADP account does. */
  staff: uuid('staff')
    .array()
    .notNull()
    .default(sql`'{}'::uuid[]`),
  /**
   * Who may use it (ConnectAccess), as applied; null is everybody. Which panels and member types are on is kept in
   * connect_panel and connect_segment, so there is one switch for each.
   */
  access: jsonb('access').$type<Pick<ConnectAccess, 'countriesOff' | 'noCountry' | 'rules' | 'teensOn'>>(),
  accessAppliedAt: timestamp('access_applied_at', { withTimezone: true }),
  accessAppliedBy: uuid('access_applied_by'),
  /** Saved and not applied yet. */
  accessDraft: jsonb('access_draft').$type<ConnectAccess>(),
  accessDraftBy: uuid('access_draft_by'),
  /** Goes up with every save and every apply, so two admins never overwrite each other. */
  accessVersion: integer('access_version').notNull().default(0),
  updatedBy: uuid('updated_by'),
  updatedAt: updated(),
});

/** Members for whom SampConnect is always open or always closed, whatever the general settings say. No teen gets in by it. */
export const connectExceptions = pgTable(
  'connect_access_exception',
  {
    personId: uuid('person_id')
      .primaryKey()
      .references(() => masterPersons.id, { onDelete: 'cascade' }),
    dataMode: dataMode('data_mode').notNull(),
    allow: boolean('allow').notNull(),
    /** Members put in together share a name, so they can be taken out together. */
    grp: text('grp').notNull().default(''),
    reason: text('reason').notNull(),
    createdBy: uuid('created_by'),
    createdAt: created(),
  },
  (t) => [index('connect_access_exception_group_idx').on(t.dataMode, t.grp)],
);

/**
 * The panel account an admin picked to open SampConnect, for a person with accounts on several panels. Without a row
 * the account that was made first opens it. It hangs on the panel account, so it follows merges and unmerges.
 */
export const connectDoors = pgTable('connect_door', {
  sourceIdentityId: uuid('source_identity_id')
    .primaryKey()
    .references(() => sourceIdentities.id, { onDelete: 'cascade' }),
  dataMode: dataMode('data_mode').notNull(),
  reason: text('reason').notNull(),
  chosenBy: uuid('chosen_by'),
  chosenAt: timestamp('chosen_at', { withTimezone: true }).notNull().defaultNow(),
});

/** One panel's part in Connect: the switch, how its members are listed, the notice, its launch key. */
export const connectPanels = pgTable('connect_panel', {
  panel: text('panel')
    .primaryKey()
    .references(() => panels.code),
  enabled: boolean('enabled').notNull().default(false),
  listing: text('listing').notNull(),
  origins: text('origins').array().notNull(),
  noticeTitle: text('notice_title').notNull(),
  noticeMessage: text('notice_message').notNull(),
  guardianMails: boolean('guardian_mails').notNull().default(false),
  privacyPageUpdated: boolean('privacy_page_updated').notNull().default(false),
  /** New surveys and profiles of the panel are told in its bell and in SampConnect inside its dashboard. */
  newsAdults: boolean('news_adults').notNull().default(false),
  newsTeens: boolean('news_teens').notNull().default(false),
  /** Which of its members open SampConnect from another panel, as the panel was last told. */
  shutHash: text('shut_hash').notNull().default(''),
  keyEnc: text('key_enc'),
  /** Members' answers on the panel are read from here on. */
  readUntil: timestamp('read_until', { withTimezone: true }),
  readAt: timestamp('read_at', { withTimezone: true }),
  problem: text('problem'),
  updatedBy: uuid('updated_by'),
  updatedAt: updated(),
});

/**
 * A member type in Connect. SampConnect only learns the neutral code (g3), never the name, because "patient" or
 * "caregiver" would tell something about a person's health.
 */
export const connectSegments = pgTable(
  'connect_segment',
  {
    segment: text('segment')
      .primaryKey()
      .references(() => audienceSegments.key),
    no: integer('no').generatedAlwaysAsIdentity().notNull(),
    enabled: boolean('enabled').notNull().default(true),
    sectionsOff: text('sections_off')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    updatedBy: uuid('updated_by'),
    updatedAt: updated(),
  },
  (t) => [uniqueIndex('connect_segment_no_idx').on(t.no)],
);

/** One person's account in Connect: what was sent last and what became of it. No names; MADP already has those. */
export const connectAccounts = pgTable(
  'connect_account',
  {
    personId: uuid('person_id').primaryKey(),
    dataMode: dataMode('data_mode').notNull(),
    audience: text('audience').notNull(),
    /** pending, done, failed or held (MADP can't tell the age or the member type yet). */
    sync: text('sync').notNull().default('pending'),
    /** As SampConnect answered: listed, waiting, left, teen, guardian, suspended or off. */
    state: text('state'),
    /** Should the account be open? False closes one that exists. */
    active: boolean('active').notNull().default(true),
    /** [{panel, memberId}] */
    accounts: jsonb('accounts').$type<{ panel: string; memberId: string }[]>().notNull(),
    segments: text('segments').array().notNull(),
    /** What was last accepted, so an unchanged person isn't sent again. */
    sentHash: text('sent_hash'),
    problem: text('problem'),
    attempts: integer('attempts').notNull().default(0),
    nextTryAt: timestamp('next_try_at', { withTimezone: true }),
    syncedAt: timestamp('synced_at', { withTimezone: true }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    index('connect_account_sync_idx').on(t.dataMode, t.sync),
    index('connect_account_state_idx').on(t.dataMode, t.state),
    index('connect_account_accounts_idx').using('gin', t.accounts),
  ],
);

/**
 * Whose basic information SampConnect has. Only a hash of what was sent, to see when it changed; a member appears here
 * once they agreed to SampConnect's terms.
 */
export const connectBasics = pgTable(
  'connect_basics',
  {
    personId: uuid('person_id').primaryKey(),
    dataMode: dataMode('data_mode').notNull(),
    sentHash: text('sent_hash').notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull(),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('connect_basics_checked_idx').on(t.dataMode, t.checkedAt)],
);

/** What a member (or a teen's parent) answered about Connect on a panel. The panel is where they say it. */
export const connectAnswers = pgTable(
  'connect_answer',
  {
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel').notNull(),
    memberId: text('member_id').notNull(),
    noticeAt: timestamp('notice_at', { withTimezone: true }),
    optedOutAt: timestamp('opted_out_at', { withTimezone: true }),
    /** When the panel last sent a teen's parent the e-mail. */
    askedAt: timestamp('asked_at', { withTimezone: true }),
    guardianConsentAt: timestamp('guardian_consent_at', { withTimezone: true }),
    guardianDeclinedAt: timestamp('guardian_declined_at', { withTimezone: true }),
    /** When the parent chose SampConnect for themselves. */
    parentJoinAt: timestamp('parent_join_at', { withTimezone: true }),
    changedAt: timestamp('changed_at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.dataMode, t.panel, t.memberId] })],
);

/** Every run over the members: dry runs, the ones an admin started, and the automatic ones that changed something. */
export const connectRuns = pgTable(
  'connect_run',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    kind: text('kind').notNull(),
    status: text('status').notNull().default('running'),
    counts: jsonb('counts').$type<Record<string, number>>().notNull().default({}),
    error: text('error'),
    startedBy: uuid('started_by'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [index('connect_run_started_idx').on(t.startedAt)],
);

/**
 * A rule-based fix to MADP's copy of member records (e.g. time zone from a single-zone country). Previewed by one
 * admin, applied only when a second approves. Changes MADP's copy only, never the panel.
 */
export const qualityFixes = pgTable('quality_fix', {
  id: uuid('id').primaryKey().defaultRandom(),
  dataMode: dataMode('data_mode').notNull(),
  panel: text('panel').notNull(),
  kind: text('kind').notNull(),
  /** Members the preview found. */
  affected: integer('affected').notNull(),
  /** Members changed when it was applied. */
  applied: integer('applied'),
  /** draft, applied, rejected. */
  status: text('status').notNull().default('draft'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  decidedBy: uuid('decided_by'),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
});

// ---- automated support tickets (build spec 2026-12-02, docs/SUPPORT_AUTOMATION.md) --------------------------------

/**
 * One support ticket from a panel. The member's e-mail is kept encrypted (FieldCrypto) for replies by e-mail; screens
 * show only the masked copy. `automation_mode` HUMAN means the engine never posts to it again until handed back.
 */
export const supportTickets = pgTable(
  'support_ticket',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    ticketNo: text('ticket_no').notNull().unique(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    memberId: text('member_id').notNull(),
    memberEmailEnc: text('member_email_enc').notNull(),
    memberEmailMasked: text('member_email_masked').notNull(),
    memberFirstName: text('member_first_name'),
    language: text('language').notNull().default('en'),
    category: text('category').notNull(),
    subCategory: text('sub_category'),
    intentCode: text('intent_code'),
    surveyRef: text('survey_ref'),
    redemptionRef: text('redemption_ref'),
    status: text('status').notNull().default('NEW'),
    automationMode: text('automation_mode').notNull().default('AUTO'),
    handoffReason: text('handoff_reason'),
    assignedAgentId: uuid('assigned_agent_id'),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    lockedBy: uuid('locked_by'),
    /** 1 = highest. */
    priority: smallint('priority').notNull().default(3),
    matchedRuleId: text('matched_rule_id'),
    notSolvedCount: smallint('not_solved_count').notNull().default(0),
    reopenedCount: smallint('reopened_count').notNull().default(0),
    clarifyCount: smallint('clarify_count').notNull().default(0),
    resolvedBy: text('resolved_by'),
    /** Free tags: the "Something else" answers, spam, the escalation reason. */
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** The last member snapshot and rule trace the engine used, for the agent's view. Contact details masked. */
    lastSnapshot: jsonb('last_snapshot'),
    lastTrace: jsonb('last_trace'),
    slaDueAt: timestamp('sla_due_at', { withTimezone: true }),
    slaBreachedAt: timestamp('sla_breached_at', { withTimezone: true }),
    firstReplyAt: timestamp('first_reply_at', { withTimezone: true }),
    lastMemberAt: timestamp('last_member_at', { withTimezone: true }).notNull().defaultNow(),
    lastReplyAt: timestamp('last_reply_at', { withTimezone: true }),
    memberUnread: smallint('member_unread').notNull().default(0),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    anonymisedAt: timestamp('anonymised_at', { withTimezone: true }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    uniqueIndex('support_ticket_idem_uq').on(t.panel, t.idempotencyKey),
    index('support_ticket_member_idx').on(t.panel, t.memberId, t.status),
    index('support_ticket_queue_idx').on(t.automationMode, t.status, t.priority, t.slaDueAt),
    index('support_ticket_created_idx').on(t.createdAt),
  ],
);

/** The conversation. `note` messages are internal and never returned to a panel. */
export const supportMessages = pgTable(
  'support_message',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    ticketId: bigint('ticket_id', { mode: 'number' })
      .notNull()
      .references(() => supportTickets.id, { onDelete: 'cascade' }),
    sender: text('sender').notNull(),
    agentId: uuid('agent_id'),
    body: text('body').notNull(),
    templateKey: text('template_key'),
    templateVariant: smallint('template_variant'),
    attachmentId: uuid('attachment_id'),
    /** Menu chips shown under a clarification message: [{code,label}]. */
    clarifyOptions: jsonb('clarify_options'),
    emailMessageId: text('email_message_id'),
    createdAt: created(),
  },
  (t) => [index('support_message_ticket_idx').on(t.ticketId, t.createdAt)],
);

/** Screenshots members attach (images only, 2 MB). Kept private: only signed panel calls and admins read them. */
export const supportAttachments = pgTable('support_attachment', {
  id: uuid('id').primaryKey().defaultRandom(),
  ticketId: bigint('ticket_id', { mode: 'number' })
    .notNull()
    .references(() => supportTickets.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  mime: text('mime').notNull(),
  size: integer('size').notNull(),
  dataB64: text('data_b64').notNull(),
  createdAt: created(),
});

/** Replies the engine prepared under approval mode; an agent sends (or edits and sends) or discards each. */
export const supportDrafts = pgTable(
  'support_draft',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ticketId: bigint('ticket_id', { mode: 'number' })
      .notNull()
      .references(() => supportTickets.id, { onDelete: 'cascade' }),
    subject: text('subject').notNull(),
    body: text('body').notNull(),
    templateKey: text('template_key'),
    templateVariant: smallint('template_variant'),
    ruleId: text('rule_id'),
    nextStatus: text('next_status').notNull(),
    /** pending, sent, discarded. */
    state: text('state').notNull().default('pending'),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index('support_draft_ticket_idx').on(t.ticketId, t.state)],
);

/** The four switches (global, panel, intent; the ticket switch is the ticket's own automation_mode). Missing row = ON. */
export const supportAutomationSettings = pgTable(
  'support_automation_setting',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    scope: text('scope').notNull(),
    panel: text('panel').notNull().default(''),
    intentCode: text('intent_code').notNull().default(''),
    enabled: boolean('enabled').notNull().default(true),
    pausedUntil: timestamp('paused_until', { withTimezone: true }),
    ackWhenOff: boolean('ack_when_off').notNull().default(true),
    requireApproval: boolean('require_approval').notNull().default(false),
    incidentMessage: text('incident_message'),
    incidentUntil: timestamp('incident_until', { withTimezone: true }),
    reason: text('reason'),
    pauseEndLogged: boolean('pause_end_logged').notNull().default(true),
    updatedBy: uuid('updated_by'),
    updatedAt: updated(),
  },
  (t) => [uniqueIndex('support_automation_scope_uq').on(t.scope, t.panel, t.intentCode)],
);

export const supportIntents = pgTable(
  'support_intent',
  {
    code: text('code').primaryKey(),
    name: text('name').notNull(),
    category: text('category').notNull(),
    subCategory: text('sub_category').notNull(),
    panelScope: text('panel_scope').array().notNull(),
    memberLabelEn: text('member_label_en').notNull(),
    memberLabelHi: text('member_label_hi'),
    active: boolean('active').notNull().default(true),
    sortOrder: smallint('sort_order').notNull().default(100),
    version: integer('version').notNull().default(1),
    updatedBy: uuid('updated_by'),
    updatedAt: updated(),
  },
  (t) => [uniqueIndex('support_intent_cat_uq').on(t.category, t.subCategory)],
);

export const supportIntentKeywords = pgTable(
  'support_intent_keyword',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    intentCode: text('intent_code').notNull(),
    keyword: text('keyword').notNull(),
    language: text('language').notNull().default('en'),
    weight: smallint('weight').notNull().default(2),
  },
  (t) => [uniqueIndex('support_keyword_uq').on(t.intentCode, t.keyword, t.language)],
);

export const supportSynonyms = pgTable('support_synonym', {
  word: text('word').primaryKey(),
  mapsTo: text('maps_to').notNull(),
});

export const supportSensitiveWords = pgTable('support_sensitive_word', {
  word: text('word').primaryKey(),
  language: text('language').notNull().default('en'),
});

export const supportRules = pgTable(
  'support_rule',
  {
    id: text('id').primaryKey(),
    intentCode: text('intent_code').notNull(),
    panelScope: text('panel_scope').array().notNull(),
    priority: integer('priority').notNull(),
    conditions: jsonb('conditions').notNull(),
    /** null, a panel action, ESCALATE or FLAG. */
    actionCode: text('action_code'),
    /** For value actions: a number or a snapshot field, e.g. survey.points_expected. */
    actionValue: text('action_value'),
    templateKey: text('template_key').notNull(),
    failTemplateKey: text('fail_template_key').notNull().default('TPL-ESCALATED'),
    nextStatus: text('next_status').notNull().default('AUTO_REPLIED'),
    active: boolean('active').notNull().default(true),
    note: text('note').notNull().default(''),
    version: integer('version').notNull().default(1),
    updatedBy: uuid('updated_by'),
    updatedAt: updated(),
  },
  (t) => [index('support_rule_eval_idx').on(t.intentCode, t.active, t.priority)],
);

export const supportTemplates = pgTable(
  'support_template',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    templateKey: text('template_key').notNull(),
    panel: text('panel').notNull(),
    language: text('language').notNull(),
    variantNo: smallint('variant_no').notNull().default(1),
    subject: text('subject').notNull(),
    body: text('body').notNull(),
    active: boolean('active').notNull().default(true),
    version: integer('version').notNull().default(1),
    updatedBy: uuid('updated_by'),
    updatedAt: updated(),
  },
  (t) => [uniqueIndex('support_template_uq').on(t.templateKey, t.panel, t.language, t.variantNo)],
);

/** Every saved version of a rule, template, intent, limit, switch or setting, for history and one-click restore. */
export const supportVersions = pgTable(
  'support_version',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    entity: text('entity').notNull(),
    entityId: text('entity_id').notNull(),
    version: integer('version').notNull(),
    data: jsonb('data').notNull(),
    actorId: uuid('actor_id'),
    reason: text('reason'),
    createdAt: created(),
  },
  (t) => [index('support_version_entity_idx').on(t.entity, t.entityId, t.version)],
);

export const supportFaqArticles = pgTable(
  'support_faq_article',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    panel: text('panel').notNull(),
    language: text('language').notNull().default('en'),
    topic: text('topic').notNull().default('other'),
    title: text('title').notNull(),
    body: text('body').notNull(),
    keywords: text('keywords')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    active: boolean('active').notNull().default(true),
    views: integer('views').notNull().default(0),
    helpfulYes: integer('helpful_yes').notNull().default(0),
    helpfulNo: integer('helpful_no').notNull().default(0),
    updatedBy: uuid('updated_by'),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index('support_faq_panel_idx').on(t.panel, t.language, t.active)],
);

/** Audit of every automatic action. The idempotency key (ticket + action + ref) makes a retry a no-op. */
export const supportActionsLog = pgTable(
  'support_action_log',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    ticketId: bigint('ticket_id', { mode: 'number' }).notNull(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel').notNull(),
    memberId: text('member_id').notNull(),
    actionCode: text('action_code').notNull(),
    ref: text('ref').notNull().default(''),
    value: integer('value'),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    request: jsonb('request').notNull(),
    response: jsonb('response'),
    success: boolean('success').notNull(),
    createdAt: created(),
  },
  (t) => [
    index('support_action_ticket_idx').on(t.ticketId),
    index('support_action_member_idx').on(t.panel, t.memberId, t.actionCode, t.createdAt),
  ],
);

/** Safety caps per action and panel ('' = every panel). A panel row wins over the '' row. */
export const supportActionLimits = pgTable(
  'support_action_limit',
  {
    actionCode: text('action_code').notNull(),
    panel: text('panel').notNull().default(''),
    maxCount: integer('max_count').notNull(),
    windowHours: integer('window_hours').notNull(),
    /** member: count per member; ref: per survey or redemption. */
    per: text('per').notNull().default('member'),
    maxValue: integer('max_value'),
    dailyTotalValue: integer('daily_total_value'),
    active: boolean('active').notNull().default(true),
    version: integer('version').notNull().default(1),
    updatedBy: uuid('updated_by'),
    updatedAt: updated(),
  },
  (t) => [primaryKey({ columns: [t.actionCode, t.panel] })],
);

/** E-mails wait here and a worker sends them, so a reply is never lost when the mail server is down. */
export const supportEmailOutbox = pgTable(
  'support_email_outbox',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    messageId: bigint('message_id', { mode: 'number' }).notNull().unique(),
    ticketId: bigint('ticket_id', { mode: 'number' }).notNull(),
    panel: text('panel').notNull(),
    toEnc: text('to_enc').notNull(),
    subject: text('subject').notNull(),
    body: text('body').notNull(),
    status: text('status').notNull().default('PENDING'),
    attempts: smallint('attempts').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
    lastError: text('last_error'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index('support_outbox_status_idx').on(t.status, t.nextAttemptAt)],
);

export const supportFeedback = pgTable(
  'support_feedback',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    ticketId: bigint('ticket_id', { mode: 'number' }).notNull(),
    intentCode: text('intent_code'),
    ruleId: text('rule_id'),
    solved: boolean('solved').notNull(),
    createdAt: created(),
  },
  (t) => [index('support_feedback_ticket_idx').on(t.ticketId)],
);

export const supportUnmatchedLog = pgTable('support_unmatched_log', {
  ticketId: bigint('ticket_id', { mode: 'number' }).primaryKey(),
  panel: text('panel').notNull(),
  dataMode: dataMode('data_mode').notNull(),
  normalisedText: text('normalised_text').notNull(),
  reviewed: boolean('reviewed').notNull().default(false),
  convertedToIntent: text('converted_to_intent'),
  createdAt: created(),
});

/** Work for the engine: one row per member message (process) and per delayed step. Runs once across API replicas. */
export const supportJobs = pgTable(
  'support_job',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    kind: text('kind').notNull(),
    dedupeKey: text('dedupe_key').notNull().unique(),
    ticketId: bigint('ticket_id', { mode: 'number' }).notNull(),
    runAt: timestamp('run_at', { withTimezone: true }).notNull().defaultNow(),
    /** queued, running, done, failed, cancelled. */
    state: text('state').notNull().default('queued'),
    attempts: smallint('attempts').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    lastError: text('last_error'),
    createdAt: created(),
  },
  (t) => [index('support_job_due_idx').on(t.state, t.runAt)],
);

/** Key/value settings: SLA, business hours, holidays, reply delay, per-panel signature and links, SMTP, inboxes. */
export const supportSettings = pgTable('support_setting', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  /** Encrypted secret (SMTP or inbox password, panel intake key), never returned. */
  secretEnc: text('secret_enc'),
  version: integer('version').notNull().default(1),
  updatedBy: uuid('updated_by'),
  updatedAt: updated(),
});

export const supportReadyReplies = pgTable('support_ready_reply', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  panel: text('panel').notNull().default(''),
  language: text('language').notNull().default('en'),
  intentCode: text('intent_code').notNull().default(''),
  active: boolean('active').notNull().default(true),
  uses: integer('uses').notNull().default(0),
  updatedBy: uuid('updated_by'),
  updatedAt: updated(),
});

/** "Turn into rule": an agent's suggestion, pending until a lead approves (keywords added, reply saved). */
export const supportSuggestions = pgTable('support_suggestion', {
  id: uuid('id').primaryKey().defaultRandom(),
  ticketId: bigint('ticket_id', { mode: 'number' }).notNull(),
  panel: text('panel').notNull(),
  intentCode: text('intent_code').notNull(),
  keywords: text('keywords')
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  subject: text('subject').notNull().default(''),
  body: text('body').notNull().default(''),
  note: text('note').notNull().default(''),
  status: text('status').notNull().default('pending'),
  suggestedBy: uuid('suggested_by').notNull(),
  decidedBy: uuid('decided_by'),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  decisionNote: text('decision_note'),
  createdAt: created(),
});

/** The day's Section 10 measures per panel, stored at 00:30 IST. */
export const supportDailyMetrics = pgTable(
  'support_daily_metric',
  {
    day: date('day').notNull(),
    panel: text('panel').notNull(),
    dataMode: dataMode('data_mode').notNull(),
    data: jsonb('data').notNull(),
    takenAt: timestamp('taken_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.dataMode, t.panel, t.day] })],
);

/** Nonces of signed panel calls, kept 10 minutes, so a copied request can't be sent again. */
export const supportIntakeNonces = pgTable('support_intake_nonce', {
  nonce: text('nonce').primaryKey(),
  seenAt: timestamp('seen_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Answers to signed create calls by idempotency key, so a repeat returns the first result. */
export const supportIdempotency = pgTable(
  'support_idempotency',
  {
    panel: text('panel').notNull(),
    key: text('key').notNull(),
    response: jsonb('response').notNull(),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.panel, t.key] })],
);

/** FAQ searches and views in a panel's Help Centre that ended without a ticket (deflected). */
export const supportDeflections = pgTable(
  'support_deflection',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    panel: text('panel').notNull(),
    articleId: uuid('article_id'),
    helpful: boolean('helpful'),
    createdAt: created(),
  },
  (t) => [index('support_deflection_panel_idx').on(t.panel, t.createdAt)],
);

// ---------------------------------------------------------------------------------------------------------------
// Live e-mail sending (Sending control). Nothing reaches a member unless the master switch, the brand's switch and,
// for an automation, its own switch are all on. All start off.

/** Sending switches: the row `global` is the master switch (and holds the test list), one row per brand. */
export const mailControls = pgTable('mail_control', {
  scope: text('scope').primaryKey(),
  live: boolean('live').notNull().default(false),
  /** Brand rows: most member mails handed to the mail server in 24 hours. */
  dailyLimit: integer('daily_limit').notNull().default(500),
  /** Global row: addresses that may receive test mails. */
  testAddresses: text('test_addresses')
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  /** Rows of an automation: its options, and when it was turned on. */
  settings: jsonb('settings'),
  reason: text('reason'),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }),
});

/**
 * Every mail MADP sends, rendered when it is queued. A worker hands due rows to the SMTP server set in Support
 * settings. `notBefore` keeps quiet hours. Member rows point at their timeline line (`eventId`), which moves from
 * queued to sent, failed or cancelled.
 */
export const mailOutbox = pgTable(
  'mail_outbox',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel').notNull(),
    /** automation, campaign, manual or test. */
    source: text('source').notNull(),
    masterPersonId: uuid('master_person_id'),
    eventId: uuid('event_id'),
    automationId: uuid('automation_id'),
    step: integer('step'),
    campaignId: uuid('campaign_id'),
    /** Null for a support mail (Ticket desk reply or "solved"), which is not made from a template. */
    templateVersionId: uuid('template_version_id'),
    toEnc: text('to_enc').notNull(),
    toMasked: text('to_masked'),
    subject: text('subject').notNull(),
    bodyHtml: text('body_html').notNull(),
    bodyText: text('body_text').notNull(),
    unsubscribeUrl: text('unsubscribe_url'),
    /** queued, sending, sent, failed, cancelled, skipped (DEMO members are never e-mailed). */
    status: text('status').notNull().default('queued'),
    notBefore: timestamp('not_before', { withTimezone: true }).notNull().defaultNow(),
    attempts: smallint('attempts').notNull().default(0),
    lastError: text('last_error'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    reason: text('reason'),
    createdBy: uuid('created_by'),
    createdAt: created(),
  },
  (t) => [
    index('mail_outbox_due_idx').on(t.status, t.notBefore),
    index('mail_outbox_panel_idx').on(t.panel, t.status, t.sentAt),
    index('mail_outbox_automation_idx').on(t.automationId, t.status),
    // every mail of one member (sent-mails.service.ts)
    index('mail_outbox_person_idx').on(t.masterPersonId, t.createdAt),
    index('mail_outbox_to_idx')
      .on(t.panel, t.toMasked, t.createdAt)
      .where(sql`master_person_id is null`),
  ],
);

/**
 * Guardian reminders (11 Dec 2026): one row per brand with the rules, whether a second admin approved them, and the
 * automation's own Live switch (off until Super Admin turns it on). Changing the rules sends them back for approval
 * and switches the automation off.
 */
export const guardianReminderSettings = pgTable('guardian_reminder_setting', {
  panel: text('panel').primaryKey(),
  rules: jsonb('rules').notNull(),
  /** draft, pending, approved or rejected. */
  status: text('status').notNull().default('draft'),
  live: boolean('live').notNull().default(false),
  editedBy: uuid('edited_by'),
  editedAt: timestamp('edited_at', { withTimezone: true }),
  approvedBy: uuid('approved_by'),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  reason: text('reason'),
  note: text('note'),
  lastRunAt: timestamp('last_run_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Each guardian reminder MADP sent or asked the panel to send: the panel's registration id and reference, the step
 * (1 or 2) and how (`mail` through mail_outbox, or `panel` through the panel's remind action). No e-mail address and
 * no name here; the address is encrypted in mail_outbox only. A step is never sent twice for a registration.
 */
export const guardianReminderLog = pgTable(
  'guardian_reminder_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel').notNull(),
    registrationId: text('registration_id').notNull(),
    reference: text('reference'),
    step: smallint('step').notNull(),
    via: text('via').notNull(),
    /** queued (mail waiting in the outbox), done (panel sent it), failed. */
    state: text('state').notNull(),
    outboxId: uuid('outbox_id'),
    error: text('error'),
    /** auto (hourly run) or manual ("Remind guardian now"). */
    trigger: text('trigger').notNull(),
    createdBy: uuid('created_by'),
    createdAt: created(),
  },
  (t) => [
    uniqueIndex('guardian_reminder_step_uq').on(t.dataMode, t.panel, t.registrationId, t.step),
    index('guardian_reminder_panel_idx').on(t.panel, t.createdAt),
  ],
);

/** A guardian who pressed "Stop these reminders": keyed e-mail hash only, per brand. */
export const guardianReminderStops = pgTable(
  'guardian_reminder_stop',
  {
    panel: text('panel').notNull(),
    emailHash: text('email_hash').notNull(),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.panel, t.emailHash] })],
);

/**
 * Account actions MADP carried out on a panel member from Data requests (9 Dec 2026): hold, deactivate for N days,
 * delete (soft, with a 30/60-day window before the permanent delete) or reactivate. `dueAt` is when a deactivation
 * ends (the worker reactivates the member) or when the permanent delete may happen. Panel ids only, no personal data.
 */
export const accountActions = pgTable(
  'account_action',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    memberId: text('member_id').notNull(),
    dataRequestId: text('data_request_id'),
    /** hold, deactivate, delete or reactivate. */
    action: text('action').notNull(),
    /** What the member asked for (the request's kind), when it came from a request. */
    requestedKind: text('requested_kind'),
    days: integer('days'),
    /** active, ended (reactivated), restored (delete undone), purged (deleted for good), replaced (a later action). */
    state: text('state').notNull().default('active'),
    dueAt: timestamp('due_at', { withTimezone: true }),
    reason: text('reason').notNull(),
    appliedBy: uuid('applied_by').references(() => adminUsers.id, { onDelete: 'set null' }),
    appliedAt: timestamp('applied_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    /** null when MADP's worker ended it. */
    endedBy: uuid('ended_by').references(() => adminUsers.id, { onDelete: 'set null' }),
    endReason: text('end_reason'),
    attempts: smallint('attempts').notNull().default(0),
    lastError: text('last_error'),
    nextTryAt: timestamp('next_try_at', { withTimezone: true }),
  },
  (t) => [
    index('account_action_due_idx').on(t.state, t.action, t.dueAt),
    index('account_action_member_idx').on(t.panel, t.dataMode, t.memberId),
  ],
);

/**
 * Business website and company check for T2O and MFR business professionals: one row per panel member who answered
 * the website or company question. The rule-based auto-check result and reasons are MADP's own; an admin's decision
 * (approved, rejected, needs info) sits beside it and wins on screen. Nothing here goes to the panel or the member.
 */
export const businessChecks = pgTable(
  'business_check',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel').notNull(),
    sourceMemberId: text('source_member_id').notNull(),
    /** The master person the answers belonged to at the last check (moves with identity merges on the next check). */
    personId: uuid('person_id').notNull(),
    website: text('website'),
    company: text('company'),
    /** The website's registrable host (lower case, no www.), for the duplicate check. */
    domain: text('domain'),
    /** A hash of the answers the check ran on; a new answer runs the check again. */
    inputHash: text('input_hash').notNull(),
    /** The newest ingestedAt of the answers read, so the worker resumes after it. */
    answersAt: timestamp('answers_at', { withTimezone: true }).notNull(),
    /** verified, needs_review, failed. */
    autoStatus: text('auto_status').notNull(),
    /** [{ key, result: pass|warn|fail|info, text }] in plain words. */
    checks: jsonb('checks').notNull(),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull(),
    /** approved, rejected, needs_info; null until an admin decides. */
    decision: text('decision'),
    decisionReason: text('decision_reason'),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    /** The input hash the admin decided on; a different current hash means the member changed the answers since. */
    decidedHash: text('decided_hash'),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    uniqueIndex('business_check_member_idx').on(t.dataMode, t.panel, t.sourceMemberId),
    index('business_check_person_idx').on(t.personId),
    index('business_check_domain_idx').on(t.dataMode, t.panel, t.domain),
    index('business_check_status_idx').on(t.dataMode, t.panel, t.autoStatus, t.decision),
  ],
);

/**
 * Four-eyes downloads (28 Dec 2026): one row per file an admin asked for. `file_enc` holds the finished file, field
 * encrypted, only until it is downloaded once, rejected or expired.
 */
export const downloadRequests = pgTable(
  'download_request',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    /** A panel code, or `all` for every brand side by side. */
    brand: text('brand').notNull(),
    title: text('title').notNull(),
    fileName: text('file_name').notNull(),
    contentType: text('content_type').notNull(),
    format: text('format').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    rows: integer('rows'),
    columns: text('columns').array().notNull(),
    scope: text('scope'),
    pii: boolean('pii').notNull(),
    /** Permissions the requester must still hold when downloading. */
    needs: text('needs').array().notNull(),
    /** The export's own audit entry, written when the file is handed over. */
    audit: jsonb('audit').notNull(),
    fileEnc: text('file_enc'),
    reason: text('reason').notNull(),
    /** pending, approved, rejected, downloaded, expired. */
    state: text('state').notNull().default('pending'),
    requestedBy: uuid('requested_by').references(() => adminUsers.id, { onDelete: 'set null' }),
    requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
    decidedBy: uuid('decided_by').references(() => adminUsers.id, { onDelete: 'set null' }),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decisionNote: text('decision_note'),
    /** Approved: the download closes then. */
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    downloadedAt: timestamp('downloaded_at', { withTimezone: true }),
  },
  (t) => [
    index('download_request_state_idx').on(t.state, t.requestedAt),
    index('download_request_requester_idx').on(t.requestedBy, t.requestedAt),
  ],
);

/**
 * Special events (Kunal, 28 Dec 2026). The events themselves are in packages/event-themes; these tables hold only what
 * people and the calendar sync change on top. No member or panel data, so no data_mode.
 */
export const specialEvents = pgTable('special_event', {
  /** A catalogue id, or `own-...` for an event added in the console. */
  id: text('id').primaryKey(),
  enabled: boolean('enabled').notNull().default(true),
  /** -100 to 100: moves the event up or down when two share a day. */
  boost: integer('boost').notNull().default(0),
  /** The whole event (EventDef) when it was added in the console; null for a catalogue event. */
  own: jsonb('own'),
  updatedBy: uuid('updated_by').references(() => adminUsers.id, { onDelete: 'set null' }),
  createdAt: created(),
  updatedAt: updated(),
});

/** Dates that replace the computed one: from a public holiday calendar, or set by an admin (which wins). */
export const specialEventDates = pgTable(
  'special_event_date',
  {
    eventId: text('event_id').notNull(),
    /** The appearance, as `2027`, `2027/2` (second in the year) or `2027+1` (countries that keep it a day later). */
    key: text('key').notNull(),
    /** `calendar` or `admin`. */
    source: text('source').notNull(),
    day: date('day', { mode: 'string' }).notNull(),
    /** What the source calls the day, or the admin's reason. */
    note: text('note'),
    updatedBy: uuid('updated_by').references(() => adminUsers.id, { onDelete: 'set null' }),
    updatedAt: updated(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.key, t.source] })],
);

/** One row: the switches of the whole engine. */
export const specialEventSettings = pgTable('special_event_setting', {
  id: integer('id').primaryKey().default(1),
  /** {t2o, mfr, mho, console}: where themes show. */
  places: jsonb('places').notNull(),
  /** Country the MADP console itself keeps. */
  country: text('country').notNull().default('IN'),
  /** Manual override: this event everywhere until the day, or (with pause) no theme anywhere. */
  forceEventId: text('force_event_id'),
  pause: boolean('pause').notNull().default(false),
  overrideUntil: date('override_until', { mode: 'string' }),
  updatedBy: uuid('updated_by').references(() => adminUsers.id, { onDelete: 'set null' }),
  updatedAt: updated(),
});

/** The last result per job: `calendar:<source>` and `panel:<code>`. */
export const specialEventRuns = pgTable('special_event_run', {
  job: text('job').primaryKey(),
  ok: boolean('ok').notNull(),
  message: text('message').notNull(),
  detail: jsonb('detail'),
  /** Schedule version the panel took. */
  version: text('version'),
  at: timestamp('at', { withTimezone: true }).notNull(),
  /** When it last worked. */
  okAt: timestamp('ok_at', { withTimezone: true }),
});

/**
 * A member's question about a Supply360 survey, raised as a support ticket about that survey (its `survey_ref` is the
 * survey card's key or the invitation id). Supply360 gets the question without the member's identity (by its own
 * invitation id) so it can tell the client; Supply360's answer becomes a draft reply on the ticket that a MADP agent
 * sends (29 Dec 2026).
 */
export const surveyQuestions = pgTable(
  'survey_question',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    clientId: uuid('client_id')
      .notNull()
      .references(() => serviceClients.id),
    ticketId: bigint('ticket_id', { mode: 'number' })
      .notNull()
      .references(() => supportTickets.id, { onDelete: 'cascade' }),
    invitationId: uuid('invitation_id')
      .notNull()
      .references(() => surveyInvitations.id),
    projectRef: text('project_ref').notNull(),
    panel: text('panel').notNull(),
    /** The member's words with e-mail addresses and phone numbers taken out. */
    question: text('question').notNull(),
    askedAt: timestamp('asked_at', { withTimezone: true }).notNull().defaultNow(),
    reportedAt: timestamp('reported_at', { withTimezone: true }),
    reportAttempts: integer('report_attempts').notNull().default(0),
    nextReportAt: timestamp('next_report_at', { withTimezone: true }).notNull().defaultNow(),
    reportError: text('report_error'),
    answer: text('answer'),
    answeredAt: timestamp('answered_at', { withTimezone: true }),
    draftId: uuid('draft_id'),
  },
  (t) => [
    uniqueIndex('survey_question_ticket_key').on(t.ticketId),
    index('survey_question_report_idx').on(t.clientId, t.reportedAt, t.nextReportAt),
  ],
);

/**
 * The parent or guardian of one or more teens of a panel (2 Jan 2027). MADP asks them whether they want surveys of their
 * own; the answer is a consent_record with purpose `parent_surveys`. `panelMembershipId` is the parent's own member
 * account where they have one (MHO), else a membership with status `guardian`, which no member list, campaign or count
 * takes. Their name and e-mail live on its source identity and are wiped once no teen links them any more.
 */
export const guardians = pgTable(
  'guardian',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    panel: text('panel')
      .notNull()
      .references(() => panels.code),
    emailHash: text('email_hash').notNull(),
    panelMembershipId: uuid('panel_membership_id')
      .notNull()
      .references(() => panelMemberships.id),
    ownAccount: boolean('own_account').notNull().default(false),
    /** At least one teen of 13 to 17 has this parent's active permission. */
    active: boolean('active').notNull().default(true),
    askedCount: smallint('asked_count').notNull().default(0),
    lastAskedAt: timestamp('last_asked_at', { withTimezone: true }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    uniqueIndex('guardian_email_key').on(t.dataMode, t.panel, t.emailHash),
    index('guardian_membership_idx').on(t.panelMembershipId),
  ],
);

export const guardianTeens = pgTable(
  'guardian_teen',
  {
    dataMode: dataMode('data_mode').notNull(),
    guardianId: uuid('guardian_id')
      .notNull()
      .references(() => guardians.id),
    teenMembershipId: uuid('teen_membership_id')
      .notNull()
      .references(() => panelMemberships.id),
    relation: text('relation'),
    permissionAt: timestamp('permission_at', { withTimezone: true }),
    /** How often MADP had the panel ask this parent about SampConnect, and when last. */
    connectAsks: integer('connect_asks').notNull().default(0),
    connectAskedAt: timestamp('connect_asked_at', { withTimezone: true }),
    active: boolean('active').notNull().default(true),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    uniqueIndex('guardian_teen_key').on(t.guardianId, t.teenMembershipId),
    // one parent per teen at a time: the one whose permission counts
    uniqueIndex('guardian_teen_active_key')
      .on(t.teenMembershipId)
      .where(sql`active`),
  ],
);

/** An admin's approval of one Supply360 project for teens: nothing reaches a teen before it. */
export const teenSurveyReviews = pgTable(
  'teen_survey_review',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dataMode: dataMode('data_mode').notNull(),
    clientId: uuid('client_id')
      .notNull()
      .references(() => serviceClients.id),
    projectRef: text('project_ref').notNull(),
    /** As Supply360 last sent them. */
    name: text('name'),
    minutes: integer('minutes'),
    /** pending, approved or rejected. */
    status: text('status').notNull().default('pending'),
    reason: text('reason'),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [uniqueIndex('teen_survey_review_key').on(t.clientId, t.projectRef)],
);
