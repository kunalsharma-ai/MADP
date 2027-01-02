import { z } from 'zod';
import { DEVICE_KINDS, DeviceOs } from './devices.js';
import type { PanelCode } from './panels.js';

/**
 * Super admin console, modules 1 to 4 (members, question bank, profiles). MADP checks the admin's permission and
 * brand, writes the audit entry, then calls the panel backend's signed /api/v1/admin for that brand.
 */
const Reason = z.string().trim().min(5).max(500);
const ObjectId = z.string().regex(/^[a-f0-9]{24}$/i, 'a member id');
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');

export const MemberStatus = z.enum(['active', 'suspended', 'banned', 'archived', 'closed', 'deleted']);
export type MemberStatus = z.infer<typeof MemberStatus>;

/** Columns of the Members table that can be sorted. */
export const MemberSortKey = z.enum([
  'name',
  'memberId',
  'email',
  'phone',
  'segment',
  'country',
  'born',
  'gender',
  /** Age in years: the panel sorts by date of birth the other way round. */
  'age',
  'quality',
  'status',
  'marketing',
  'signedUp',
  'lastActivity',
]);
export type MemberSortKey = z.infer<typeof MemberSortKey>;

export const MemberSearch = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(40).optional(),
  segment: z.enum(['teen']).optional(),
  status: MemberStatus.optional(),
  /** Marketing e-mail opt-in ("Send me news and offers"). `unset` means never asked, which counts as no. */
  marketing: z.enum(['granted', 'withdrawn', 'unset']).optional(),
  country: z
    .string()
    .trim()
    .regex(/^[a-zA-Z]{2}$/)
    .optional(),
  from: day.optional(),
  to: day.optional(),
  qualityMin: z.coerce.number().int().min(0).max(200).optional(),
  qualityMax: z.coerce.number().int().min(0).max(200).optional(),
  inactiveSince: day.optional(),
  dueBefore: day.optional(),
  /** Birth year range (the Born column). Needs a panel build that supports it; older builds ignore it. */
  bornFrom: z.coerce.number().int().min(1900).max(2100).optional(),
  bornTo: z.coerce.number().int().min(1900).max(2100).optional(),
  /** Members carrying this admin tag (MADP's own tags; see MemberTag). */
  tag: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9 _-]{0,29}$/)
    .optional(),
  /** Gender as the member gave it at sign-up, and age in whole years today. */
  gender: z.enum(['Male', 'Female', 'Other']).optional(),
  ageMin: z.coerce.number().int().min(0).max(120).optional(),
  ageMax: z.coerce.number().int().min(0).max(120).optional(),
  /** The device the member last used, and its operating system (panel build 1.24.0 and later). */
  device: z.enum([...DEVICE_KINDS, 'unknown']).optional(),
  os: DeviceOs.optional(),
  /** Column to sort the whole list by. Older panel builds ignore it and keep newest sign-ups first. */
  sort: MemberSortKey.optional(),
  dir: z.enum(['asc', 'desc']).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type MemberSearch = z.infer<typeof MemberSearch>;

/** A question key in the panel's question bank (lower case, as the panel stores it). */
const TypeQuestionKey = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[\w.:-]{1,80}$/, 'a question key from the question bank');

/**
 * One "Type" column rule of the Members table: for members whose panel category is `category` (e.g. "b2b",
 * "patient"), show their answers to `questions` under `label` (e.g. Designation, Condition). On a sensitive panel
 * (MHO) every rule counts as special-category and shows only with health.sensitive.read.
 */
export const MemberTypeRule = z
  .object({
    category: z.string().trim().toLowerCase().min(1).max(40),
    label: z.string().trim().min(2).max(40),
    questions: z.array(TypeQuestionKey).min(1).max(3),
    sensitive: z.boolean().default(false),
    /** Shorter words for long option labels ("I provide paid care as part of my work" → "Professional caregiver"). */
    aliases: z.record(z.string().max(300), z.string().trim().min(1).max(40)).optional(),
  })
  .strict();
export type MemberTypeRule = z.infer<typeof MemberTypeRule>;

/** All rules of one brand, replaced together. At most 8 question keys in all (one panel call). */
export const MemberTypeRules = z
  .object({ rules: z.array(MemberTypeRule).max(12) })
  .strict()
  .refine((v) => new Set(v.rules.flatMap((r) => r.questions)).size <= 8, {
    message: 'At most 8 different questions in all',
  })
  .refine(
    (v) => new Set(v.rules.map((r) => `${r.category}|${r.label.toLowerCase()}`)).size === v.rules.length,
    {
      message: 'Each segment can use a label once',
    },
  );
export type MemberTypeRules = z.infer<typeof MemberTypeRules>;

/** What the Members table shows in its Type column for one member. */
export interface MemberTypeValue {
  label: string;
  values: string[];
}

const Verification = z.enum(['unverified', 'verified', 'rejected']);
export const MemberUpdate = z
  .object({
    'name.first': z.string().trim().min(1).max(80).optional(),
    'name.middle': z.string().trim().max(80).optional(),
    'name.last': z.string().trim().max(80).optional(),
    gender: z.enum(['Male', 'Female', 'Other']).optional(),
    timezone: z
      .string()
      .regex(/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/)
      .optional(),
    'isVerified.email': Verification.optional(),
    'isVerified.phone': Verification.optional(),
    'isVerified.video': Verification.optional(),
    'isVerified.inPersonVisit': Verification.optional(),
    reason: Reason,
  })
  .strict();
export type MemberUpdate = z.infer<typeof MemberUpdate>;

/**
 * Contact details an admin changes on the member's request (contract 1.9.0, admin.members.contact). At least one of
 * e-mail, phone, date of birth or address. An empty phone removes it. The panel checks the values again, refuses an
 * e-mail or phone another member of the brand uses, and asks the member to verify a changed e-mail or phone again.
 */
const AddressPart = z.string().trim().max(120);
export const MemberContactUpdate = z
  .object({
    email: z.string().trim().toLowerCase().pipe(z.email().max(254)).optional(),
    phone: z
      .string()
      .trim()
      .max(24)
      .regex(/^$|^\+?[0-9 ()-]{6,24}$/, 'a phone number with the country code, like +91 98765 43210')
      .optional(),
    dob: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'a date like 1990-04-21')
      .optional(),
    address: z
      .object({
        house: AddressPart.optional(),
        street: AddressPart.optional(),
        city: AddressPart.optional(),
        state: AddressPart.optional(),
        country: AddressPart.optional(),
        zipcode: z.string().trim().max(20).optional(),
      })
      .strict()
      .optional(),
    /** The support ticket the member asked in, so the audit entry links to it. */
    ticketNo: z.string().trim().max(40).optional(),
    reason: Reason,
  })
  .strict()
  .refine(
    (b) => b.email !== undefined || b.phone !== undefined || b.dob !== undefined || b.address !== undefined,
    {
      message: 'Change at least one of e-mail, phone, date of birth or address',
    },
  );
export type MemberContactUpdate = z.infer<typeof MemberContactUpdate>;
export const CONTACT_FIELDS = ['email', 'phone', 'dob', 'address'] as const;

export const MemberAction = z.enum(['suspend', 'ban', 'reactivate', 'archive', 'restore']);
export const MemberStatusChange = z.object({ action: MemberAction, reason: Reason });
export type MemberStatusChange = z.infer<typeof MemberStatusChange>;

/** Delete (soft, restorable for 30 days), restore, or permanent delete of a member: always with a reason. */
export const MemberDeleteChange = z.object({ reason: Reason });
export type MemberDeleteChange = z.infer<typeof MemberDeleteChange>;

/** Console content that can go to the Archive (contract 1.3.0, admin.trash), and the permission each one needs. */
export const TrashKind = z.enum([
  'audience',
  'survey',
  'message',
  'help',
  'reward',
  'offer',
  'draw',
  'task',
  'story',
]);
export type TrashKind = z.infer<typeof TrashKind>;
export const TRASH_KINDS: Record<TrashKind, { label: string; permission: string; href: string }> = {
  audience: { label: 'Audience', permission: 'segments.manage', href: '/segments' },
  survey: { label: 'Survey', permission: 'surveys.manage', href: '/surveys' },
  message: { label: 'Portal message', permission: 'messages.send', href: '/messages' },
  help: { label: 'Help article', permission: 'content.manage', href: '/help' },
  reward: { label: 'Reward item', permission: 'rewards.manage', href: '/rewards' },
  offer: { label: 'Bonus offer', permission: 'rewards.manage', href: '/rewards' },
  draw: { label: 'Prize draw', permission: 'rewards.manage', href: '/rewards' },
  task: { label: 'Engagement task', permission: 'content.manage', href: '/engagement' },
  story: { label: 'Story', permission: 'content.manage', href: '/engagement' },
};
export const TrashQuery = z.object({ kind: TrashKind.optional() });
export type TrashQuery = z.infer<typeof TrashQuery>;

export const MemberSegmentChange = z.object({ category: z.string().trim().min(1).max(40), reason: Reason });
export type MemberSegmentChange = z.infer<typeof MemberSegmentChange>;

export const UnmaskField = z.enum(['email', 'phone', 'dob', 'address', 'payment', 'guardianEmail']);
/** Why a masked value was opened: shown on screen, or put on the clipboard with the Copy button (28 Dec 2026). */
export const RevealVia = z.enum(['show', 'copy']);
export type RevealVia = z.infer<typeof RevealVia>;
export const MemberUnmask = z.object({
  fields: z.array(UnmaskField).min(1).max(6),
  reason: Reason,
  via: RevealVia.optional(),
});
export type MemberUnmask = z.infer<typeof MemberUnmask>;

/**
 * Opening one masked e-mail or phone outside the member page (Kunal, 28 Dec 2026: everything stays masked for every
 * admin until they ask for it, with a reason). `status` and `teen` only help MADP find a teen registration's row.
 */
export const ContactReveal = z
  .object({ field: z.enum(['email', 'phone', 'dob']), reason: Reason, via: RevealVia.default('show') })
  .strict();
export type ContactReveal = z.infer<typeof ContactReveal>;
export const GuardianReveal = z
  .object({
    reason: Reason,
    via: RevealVia.default('show'),
    status: z.string().trim().max(60).optional(),
    teen: z.string().trim().max(80).optional(),
  })
  .strict();
export type GuardianReveal = z.infer<typeof GuardianReveal>;
export interface RevealedValue {
  value: string | null;
}

/** Reset link, welcome again or "log in as member": the admin's reason, nothing else. */
export const MemberActionReason = z.object({ reason: Reason }).strict();
export type MemberActionReason = z.infer<typeof MemberActionReason>;

/**
 * Answer of the panel's reset-password and resend-welcome routes. Nothing is sent while the brand's
 * email_admin_actions switch is off; `wouldSend` says what would go out, with the address masked.
 */
export const MemberEmailResult = z.object({
  sent: z.boolean(),
  switch: z.string(),
  wouldSend: z.object({ template: z.string(), to: z.string(), brand: z.string(), subject: z.string() }),
});
export type MemberEmailResult = z.infer<typeof MemberEmailResult>;

/** A one-use "log in as member" link: open it within `redeemBy`; the session ends at `expiresAt` (15 minutes). */
export const MemberLoginAs = z.object({
  sessionId: z.string(),
  url: z.string().url(),
  redeemBy: z.string(),
  expiresAt: z.string(),
  refused: z.array(z.string()),
});
export type MemberLoginAs = z.infer<typeof MemberLoginAs>;

export const AdminSessionState = z.enum(['waiting', 'open', 'unused', 'expired', 'ended']);
export const MemberAdminSessions = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      actor: z.string(),
      reason: z.string(),
      issuedAt: z.string(),
      usedAt: z.string().nullable(),
      expiresAt: z.string(),
      endedAt: z.string().nullable(),
      state: AdminSessionState,
    }),
  ),
});
export type MemberAdminSessions = z.infer<typeof MemberAdminSessions>;

export const ArchiveRun = z.object({
  months: z.number().int().min(1).max(60).optional(),
  dryRun: z.boolean().default(true),
  reason: Reason.optional(),
});
export type ArchiveRun = z.infer<typeof ArchiveRun>;

export const MemberRestore = z.object({ ids: z.array(ObjectId).min(1).max(1000), reason: Reason });
export type MemberRestore = z.infer<typeof MemberRestore>;

// ---- duplicate accounts (MFR#68, Project/api/app/admin/merge.js) -------------------------------------------------
export const DuplicateRule = z.enum(['email', 'phone', 'name_dob', 'ip', 'device']);
export const DuplicateSearch = z.object({
  by: DuplicateRule.default('email'),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type DuplicateSearch = z.infer<typeof DuplicateSearch>;

/** A merge is a dry run unless `apply` is true; applying needs a reason. */
export const MemberMergeRequest = z
  .object({
    keep: ObjectId,
    duplicate: ObjectId,
    apply: z.boolean().default(false),
    reason: Reason.optional(),
  })
  .strict()
  .refine((m) => m.keep !== m.duplicate, { message: 'Choose two different accounts', path: ['duplicate'] })
  .refine((m) => !m.apply || Boolean(m.reason), { message: 'A merge needs a reason', path: ['reason'] });
export type MemberMergeRequest = z.infer<typeof MemberMergeRequest>;

export const MergeHistoryQuery = z.object({ member: ObjectId.optional() });
export type MergeHistoryQuery = z.infer<typeof MergeHistoryQuery>;
export const MergeUndo = z.object({ reason: Reason }).strict();
export type MergeUndo = z.infer<typeof MergeUndo>;

// ---- question bank -------------------------------------------------------------------------------------------------
const QuestionKey = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9_.-]{0,79}$/, 'lower case key');
const QuestionFields = {
  label: z.string().trim().min(1).max(500).optional(),
  type: z.string().trim().min(1).max(40).optional(),
  parent: z.string().trim().max(80).optional(),
  description: z.string().max(2000).optional(),
  adminLabel: z.string().max(200).optional(),
  category: z.array(z.string().trim().toLowerCase().min(1).max(40)).min(1).max(10).optional(),
  isMoney: z.boolean().optional(),
  isRequired: z.boolean().optional(),
  isEditable: z.boolean().optional(),
  hasOthers: z.boolean().optional(),
  hasNone: z.boolean().optional(),
  hasSkip: z.boolean().optional(),
  size: z.string().max(4).optional(),
  topic: z.string().trim().toLowerCase().max(40).nullable().optional(),
  answeredBy: z.enum(['teen', 'parent', 'both']).optional(),
};
export const QuestionCreate = z
  .object({
    name: QuestionKey,
    ...QuestionFields,
    label: z.string().trim().min(1).max(500),
    type: z.string().trim().min(1).max(40),
  })
  .extend({ category: QuestionFields.category.unwrap(), reason: Reason.optional() })
  .strict();
export type QuestionCreate = z.infer<typeof QuestionCreate>;
export const QuestionUpdate = z.object({ ...QuestionFields, reason: Reason.optional() }).strict();
export type QuestionUpdate = z.infer<typeof QuestionUpdate>;

export const OptionInput = z.object({
  value: z.string().trim().min(1).max(200),
  label: z.string().trim().min(1).max(500),
  isExclusive: z.boolean().optional(),
  parentValue: z.array(z.string().max(200)).max(200).optional(),
  describeLabel: z.string().max(200).optional(),
  countries: z
    .array(z.string().regex(/^[a-zA-Z]{2}$/))
    .max(250)
    .optional(),
});
export const OptionsSet = z.object({ options: z.array(OptionInput).max(2000), reason: Reason.optional() });
export type OptionsSet = z.infer<typeof OptionsSet>;

/** One answer at a time (contract 1.10.0, admin.question_bank.option): for lists too long to send whole. */
export const OptionAdd = OptionInput.extend({ reason: Reason }).strict();
export type OptionAdd = z.infer<typeof OptionAdd>;
/** The value is never changed: members' answers are saved under it. Retire the answer and add a new one instead. */
export const OptionChange = OptionInput.omit({ value: true })
  .partial()
  .extend({ reason: Reason })
  .strict()
  .refine((o) => Object.keys(o).some((k) => k !== 'reason'), { message: 'Change at least one thing' });
export type OptionChange = z.infer<typeof OptionChange>;
export const OptionRetire = z.object({ reason: Reason }).strict();
export type OptionRetire = z.infer<typeof OptionRetire>;

/**
 * A new profile (contract 1.10.0, admin.profiles.create). The panel creates it switched off and empty: questions go
 * in through the questionnaire builder (a second admin approves), and it is switched on from Profiles afterwards.
 */
export const ProfileCreate = z
  .object({
    category: z.string().trim().toLowerCase().min(1).max(40),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9][a-z0-9_-]{0,79}$/, 'lower case letters, digits, _ and -'),
    name: z.string().trim().min(1).max(120),
    icon: z.string().trim().max(200).optional(),
    points: z.number().int().min(0).max(10_000).nullable().optional(),
    estimatedMinutes: z.number().int().min(1).max(120).nullable().optional(),
    reason: Reason,
  })
  .strict();
export type ProfileCreate = z.infer<typeof ProfileCreate>;

export const ProfileUpdate = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    icon: z.string().max(200).optional(),
    sortOrder: z.number().int().min(0).max(10_000).optional(),
    isActive: z.boolean().optional(),
    /**
     * Primary ("finish first") profile. T2O, MFR and MHO all keep surveys and the other profiles closed until a
     * member's primary profiles are complete (MFR Profile.isPrimary, T2O/MHO Profile.primary; all three take
     * `isPrimary` on this route).
     */
    isPrimary: z.boolean().optional(),
    points: z.number().int().min(0).max(10_000).nullable().optional(),
    estimatedMinutes: z.number().int().min(1).max(120).nullable().optional(),
    pages: z
      .array(z.array(z.string().max(120)).min(1).max(500))
      .max(50)
      .optional(),
    reason: Reason.optional(),
  })
  .strict();
export type ProfileUpdate = z.infer<typeof ProfileUpdate>;

/**
 * The About You lock (contract 1.1, capability admin.about_you). Each group is one About You profile: the slugs that
 * count for it, the first one a segment has is used. `groups: null` goes back to the panel's default list (T2O's four).
 * `byCategory` gives a segment its own list; an empty list there means nothing is locked for that segment.
 */
const ProfileSlug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9_-]{0,79}$/, 'a profile slug');
export const AboutYouGroups = z.array(z.array(ProfileSlug).min(1).max(10)).max(20);
export const AboutYouSave = z
  .object({
    groups: AboutYouGroups.min(1).nullable(),
    byCategory: z
      .record(
        z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^[a-z0-9][a-z0-9_-]{0,39}$/, 'a profile segment'),
        AboutYouGroups.nullable(),
      )
      .default({}),
    reason: Reason,
  })
  .strict();
export type AboutYouSave = z.infer<typeof AboutYouSave>;
export interface AboutYouCategory {
  category: string;
  source: 'category' | 'brand' | 'default';
  ownGroups: string[][] | null;
  aboutYou: { slug: string; name: string }[];
  locked: number;
  profiles: { slug: string; name: string }[];
}
/**
 * The About You lock as members get it, worked out by MADP from the profiles' primary flags (all three panels), so it
 * also shows on T2O and MHO, which have no About You list route. Saving sets the flag on every live profile of one
 * segment: ticked = finish first.
 */
export const AboutYouPrimarySave = z
  .object({
    /** The segment as the panel spells it (any profile of the segment). */
    category: z.string().trim().min(1).max(60),
    ids: z
      .array(z.string().regex(/^[a-f0-9]{24}$/i, 'a profile id'))
      .min(1, 'Tick at least one profile')
      .max(30),
    reason: Reason,
  })
  .strict();
export type AboutYouPrimarySave = z.infer<typeof AboutYouPrimarySave>;
export interface AboutYouLockProfile {
  id: string;
  slug: string;
  name: string;
  isPrimary: boolean;
}
export interface AboutYouLockSegment {
  /** Normalised segment key ("care giver" and "Caregiver" are one segment). Empty: profiles with no segment. */
  key: string;
  /** The segment as the panel spells it. */
  category: string;
  /**
   * primary: the flagged profiles (what the panel uses). list: MFR's About You list (only for a segment without
   * flags). default: no flag set yet, the panel's built-in default names. none: profiles without a segment.
   */
  source: 'primary' | 'list' | 'default' | 'none';
  first: AboutYouLockProfile[];
  /** Live profiles of the segment, in the members' order. */
  profiles: AboutYouLockProfile[];
  locked: number;
}
export interface AboutYouLock {
  segments: AboutYouLockSegment[];
  /** The panel also refuses locked surveys on direct links and its API (MFR). Otherwise only the member screen. */
  serverLock: boolean;
  canEdit: boolean;
}
/**
 * The "please complete your profile" pop-up a member sees at login (contract 1.16.0). The panel decides who sees it from
 * the live answers; MADP holds the switches, the words and the days. {name} and {left} are filled in by the panel.
 */
const promptText = (max: number) =>
  z
    .string()
    .trim()
    .min(1, 'Write something here')
    .max(max)
    .regex(/^[^<>]*$/, 'plain text, without < or >');
export const ProfilePromptSave = z
  .object({
    /** Segments (as the panel spells them) that get the pop-up; all others are off. */
    on: z.array(z.string().trim().toLowerCase().min(1).max(60)).max(30),
    title: promptText(80),
    message: promptText(300),
    button: promptText(30),
    gapDays: z.number().int().min(1).max(30),
    laterDays: z.number().int().min(1).max(60),
    reason: Reason,
  })
  .strict();
export type ProfilePromptSave = z.infer<typeof ProfilePromptSave>;
export interface ProfilePromptTexts {
  title: string;
  message: string;
  button: string;
  gapDays: number;
  laterDays: number;
}
export interface ProfilePromptSegment {
  category: string;
  on: boolean;
  /** Members who saw it at least once; opened, later and completed count members too. */
  members: number;
  /** Times it was shown. */
  shown: number;
  opened: number;
  later: number;
  completed: number;
}
export interface ProfilePromptView extends ProfilePromptTexts {
  segments: ProfilePromptSegment[];
  defaults: ProfilePromptTexts;
  updatedBy: string | null;
  updatedAt: string | null;
  reason: string | null;
}
export interface AboutYouView {
  saved: boolean;
  groups: string[][];
  defaultGroups: string[][];
  byCategory: Record<string, string[][]>;
  categories: AboutYouCategory[];
  updatedBy: string | null;
  updatedAt: string | null;
  reason: string | null;
  history: {
    groups?: string[][];
    byCategory?: Record<string, string[][]>;
    by: string | null;
    reason: string;
    at: string;
  }[];
}

/** Today's export shape: Profile, Question and Option arrays (plural names accepted too). */
const Rows = z.array(z.record(z.string(), z.unknown())).max(50_000);
export const BankFile = z
  .object({
    Profile: Rows.optional(),
    Profiles: Rows.optional(),
    Question: Rows.optional(),
    Questions: Rows.optional(),
    Option: Rows.optional(),
    Options: Rows.optional(),
  })
  .passthrough();
export type BankFile = z.infer<typeof BankFile>;

// ---- question bank versions and translations ----------------------------------------------------------------------
export const VersionCreate = z.object({ note: z.string().trim().max(500).optional() });
export type VersionCreate = z.infer<typeof VersionCreate>;
export const VersionAction = z.enum(['review', 'publish', 'discard']);
export type VersionAction = z.infer<typeof VersionAction>;
const Lang = z
  .string()
  .trim()
  .regex(/^[a-z]{2}(-[A-Z]{2})?$/, 'a language code like hi or pt-BR');
/** A translation's language: any code but English, which is the question's own wording (the panel refuses `en`). */
const TranslationLang = Lang.refine(
  (l) => l !== 'en',
  'English is the question itself; pick another language',
);
export const TranslationSet = z.object({
  lang: TranslationLang,
  label: z.string().trim().max(500).optional(),
  description: z.string().max(2000).optional(),
  options: z
    .array(z.object({ value: z.string().trim().min(1).max(200), label: z.string().trim().min(1).max(500) }))
    .max(2000)
    .optional(),
});
export type TranslationSet = z.infer<typeof TranslationSet>;
export const MissingTranslations = z.object({
  lang: TranslationLang,
  category: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_-]{1,60}$/, 'a segment category')
    .optional(),
});
export type MissingTranslations = z.infer<typeof MissingTranslations>;
/**
 * The panel's teen guardrail words (MFR `app/admin/qb.js`, TEEN_BLOCKED). The panel refuses them on questions teens can
 * see, in the question and in its translations (422 `teen_guardrail`). The console uses the same list to warn early.
 */
export const TEEN_BLOCKED_WORDS =
  /tobacco|nicotine|cigar|vap(e|ing)\b|smok|e-?cig|alcohol|beer|wine|liquor|spirits|whisk|vodka|health|medic|illness|disease|diagnos|prescri|pharma|cosmetic|make-?up|skin ?care|vehicle|\bcars?\b|motorcycle|automobile|auto insurance/i;

// ---- step 3a: segments, audiences, surveys, points, quality, referrals --------------------------------------------
const Country = z
  .string()
  .trim()
  .regex(/^[a-zA-Z]{2}$/, 'a two-letter country code');
export const SegmentTheme = z.enum([
  'consumer',
  'professional',
  'teen',
  'healthcare',
  'patient',
  'caregiver',
]);
export const SegmentUpdate = z
  .object({
    signupOpen: z.boolean().optional(),
    countries: z.array(Country).max(250).optional(),
    minAge: z.number().int().min(13).max(99).optional(),
    coreProfiles: z.array(z.string().trim().toLowerCase().min(1).max(80)).max(50).optional(),
    theme: SegmentTheme.nullable().optional(),
    reason: Reason,
  })
  .strict();
export type SegmentUpdate = z.infer<typeof SegmentUpdate>;

export const AudienceFilter = z
  .object({
    categories: z.array(z.string().trim().toLowerCase().min(1).max(40)).max(20).optional(),
    countries: z.array(Country).max(250).optional(),
    ageMin: z.number().int().min(13).max(120).optional(),
    ageMax: z.number().int().min(13).max(120).optional(),
    qualityMin: z.number().min(0).max(200).optional(),
    qualityMax: z.number().min(0).max(200).optional(),
    activeWithinDays: z.number().int().min(1).max(3650).optional(),
    verifiedEmail: z.boolean().optional(),
    answers: z
      .array(
        z.object({
          question: z.string().trim().toLowerCase().min(1).max(80),
          values: z.array(z.string().trim().min(1).max(200)).min(1).max(100),
        }),
      )
      .max(20)
      .optional(),
  })
  .strict();
export type AudienceFilter = z.infer<typeof AudienceFilter>;
export const AudienceCount = z.object({ filter: AudienceFilter.default({}) });
export type AudienceCount = z.infer<typeof AudienceCount>;
export const AudienceSave = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().max(500).optional(),
  filter: AudienceFilter,
});
export type AudienceSave = z.infer<typeof AudienceSave>;

const Slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,79}$/, '2 to 80 lower-case letters, digits or dashes');
const SurveyFields = {
  name: z.string().trim().min(1).max(200),
  slug: Slug,
  category: z.string().trim().toLowerCase().min(1).max(40),
  source: z.string().trim().toLowerCase().min(1).max(40),
  points: z.number().int().min(0).max(100_000),
  loi: z.number().int().min(1).max(180),
  summary: z.string().max(500).optional(),
  description: z.string().max(5000).optional(),
  link: z
    .string()
    .trim()
    .regex(/^https:\/\/\S+$/, 'an https link')
    .or(z.literal(''))
    .optional(),
  activeFrom: z.string().datetime({ offset: true }).or(z.literal('')).nullable().optional(),
  activeTo: z.string().datetime({ offset: true }).or(z.literal('')).nullable().optional(),
  minQualityScore: z.number().min(0).max(200).nullable().optional(),
  premium: z
    .object({
      enabled: z.boolean(),
      industries: z.array(z.string().trim().toLowerCase().max(80)).max(50).default([]),
      seniority: z.array(z.string().trim().toLowerCase().max(80)).max(50).default([]),
    })
    .optional(),
  autoInvite: z.boolean().optional(),
  batchSize: z.number().int().min(1).max(1_000_000).nullable().optional(),
};
export const SurveyCreate = z.object({ ...SurveyFields, reason: Reason.optional() }).strict();
export type SurveyCreate = z.infer<typeof SurveyCreate>;
export const SurveyUpdate = z.object(SurveyFields).partial().extend({ reason: Reason.optional() }).strict();
export type SurveyUpdate = z.infer<typeof SurveyUpdate>;
export const SurveyStatus = z.enum(['draft', 'active', 'paused', 'closed']);
export type SurveyStatus = z.infer<typeof SurveyStatus>;
export const SurveyStatusChange = z.object({ status: SurveyStatus, reason: Reason.optional() });
export type SurveyStatusChange = z.infer<typeof SurveyStatusChange>;
export const SurveyList = z.object({
  status: SurveyStatus.optional(),
  category: z.string().trim().max(40).optional(),
  q: z.string().trim().max(80).optional(),
});
export type SurveyList = z.infer<typeof SurveyList>;
export const InviteTarget = z
  .object({
    audienceId: ObjectId.optional(),
    filter: AudienceFilter.optional(),
    limit: z.number().int().min(1).max(50_000).optional(),
  })
  .strict();
export type InviteTarget = z.infer<typeof InviteTarget>;
export const InviteRun = InviteTarget.extend({
  dryRun: z.boolean().default(true),
  reason: Reason.optional(),
});
export type InviteRun = z.infer<typeof InviteRun>;
export const ResponseStatus = z.enum([
  'invited',
  'dropout',
  'complete',
  'terminate',
  'overquota',
  'rejected',
]);
export const ResponseList = z.object({
  status: ResponseStatus.optional(),
  page: z.coerce.number().int().min(1).max(10_000).optional(),
});
export type ResponseList = z.infer<typeof ResponseList>;
export const Reconcile = z.object({
  approve: z.array(ObjectId).max(10_000).default([]),
  reject: z.array(ObjectId).max(10_000).default([]),
  reason: Reason,
});
export type Reconcile = z.infer<typeof Reconcile>;

export const PointsReason = z.enum([
  'goodwill',
  'survey_credit_missing',
  'survey_reversal',
  'fraud_reversal',
  'duplicate_payment',
  'support_fix',
  'migration',
  'other',
]);
export const PointsAdjust = z.object({
  points: z
    .number()
    .int()
    .min(-10_000_000)
    .max(10_000_000)
    .refine((n) => n !== 0, 'not 0'),
  reasonCode: PointsReason,
  note: Reason,
});
export type PointsAdjust = z.infer<typeof PointsAdjust>;
export const PointsDecision = z.object({
  decision: z.enum(['approve', 'reject']),
  note: z.string().max(500).optional(),
});
export type PointsDecision = z.infer<typeof PointsDecision>;
export const ApprovalList = z.object({
  status: z.enum(['pending', 'applied', 'rejected', 'all']).default('pending'),
});
export type ApprovalList = z.infer<typeof ApprovalList>;
export const HoldCreate = z.object({
  member: ObjectId,
  source: z.enum(['survey', 'reward']),
  entry: ObjectId,
  reason: Reason,
  memberNote: z.string().max(200).optional(),
  expectedBy: day.optional(),
});
export type HoldCreate = z.infer<typeof HoldCreate>;
export const HoldRelease = z.object({ reason: Reason });
export type HoldRelease = z.infer<typeof HoldRelease>;

export const QualityRule = z.enum([
  'speeding',
  'straightlining',
  'open_end_quality',
  'attention_check',
  'client_rejection',
  'duplicate_account',
  'manual_review',
  'restore',
]);
export const QualityChange = z.object({
  rule: QualityRule,
  delta: z
    .number()
    .int()
    .min(-200)
    .max(200)
    .refine((n) => n !== 0, 'not 0'),
  note: Reason,
  survey: z.string().trim().max(80).optional(),
});
export type QualityChange = z.infer<typeof QualityChange>;
export const QualityReview = z.object({
  below: z.coerce.number().min(0).max(200).default(60),
  category: z.string().trim().max(40).optional(),
  page: z.coerce.number().int().min(1).max(10_000).optional(),
});
export type QualityReview = z.infer<typeof QualityReview>;
export const ReferralFraud = z.object({ minReferrals: z.coerce.number().int().min(2).max(1000).default(5) });
export type ReferralFraud = z.infer<typeof ReferralFraud>;

// Expert verification queue (Professionals ask to be shown as verified experts; the team checks by hand).
export const ExpertStatus = z.enum(['requested', 'verified', 'declined']);
export const ExpertList = z.object({
  status: z.enum(['requested', 'verified', 'declined', 'all']).default('requested'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type ExpertList = z.infer<typeof ExpertList>;
/** reason goes to the audit log (and the panel's admin note); note is shown to the member and is needed to decline. */
export const ExpertDecision = z
  .object({
    decision: z.enum(['verified', 'declined']),
    reason: Reason,
    note: z.string().trim().min(5).max(300).optional(),
  })
  .strict()
  .refine((b) => b.decision === 'verified' || Boolean(b.note), {
    message: 'Tell the member why it was declined',
    path: ['note'],
  });
export type ExpertDecision = z.infer<typeof ExpertDecision>;

// ---- social follow verification (Panel API Contract 1.11.0, admin.social_follows) ---------------------------------
export const SocialFollowStatus = z.enum(['pending', 'approved', 'rejected']);
export type SocialFollowStatus = z.infer<typeof SocialFollowStatus>;
export const SocialFollowList = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'all']).default('pending'),
  platform: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9 ._-]{1,40}$/, 'a platform')
    .optional(),
  /** The panel's member id: one member's requests (the member page). */
  member: z
    .string()
    .regex(/^[a-f0-9]{24}$/i, 'a member id')
    .optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type SocialFollowList = z.infer<typeof SocialFollowList>;
/** Approving credits the page's points once on the panel; the reason goes to the panel and the audit log. */
export const SocialFollowDecision = z
  .object({
    decision: z.enum(['approve', 'reject']),
    reason: Reason,
  })
  .strict();
export type SocialFollowDecision = z.infer<typeof SocialFollowDecision>;
/** One request as MADP shows it (the panel's answer, plus MADP's own four-eyes state). */
export interface SocialFollowItem {
  id: string;
  member: { id: string; name: string; email: string };
  platform: string;
  handle: string;
  status: SocialFollowStatus;
  points: number;
  hasScreenshot: boolean;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  reason: string;
  /** Set when an approval waits for a second MADP admin (points at or above the brand's four-eyes amount). */
  awaiting?: { by: string; reason: string; at: string } | null;
}

/** Whether MADP can show a request's screenshot, and if not, why. */
export type SocialFollowShotState = 'ok' | 'none' | 'missing' | 'too_large' | 'not_an_image';
/**
 * One request in detail. The screenshot file itself is loaded as an image from
 * GET /panel/social-follows/{id}/screenshot; this only says whether there is one and, when not, why (`note`).
 */
export interface SocialFollowDetail extends SocialFollowItem {
  screenshot: { contentType: string | null; bytes: number; note: string | null };
  shotState: SocialFollowShotState;
  fourEyesAt: number;
}

// ---- Social Media Rewards (Panel API Contract 1.18.0, admin.social_rewards) ----------------------------------------
export const SocialRewardActivity = z.enum(['video', 'post', 'story', 'subscribe', 'follow', 'share']);
export type SocialRewardActivity = z.infer<typeof SocialRewardActivity>;
export const SocialRewardPlatform = z.enum(['instagram', 'facebook', 'youtube', 'linkedin', 'x']);
export type SocialRewardPlatform = z.infer<typeof SocialRewardPlatform>;
export const SocialRewardStatus = z.enum([
  'submitted',
  'under_verification',
  'approved',
  'reward_processing',
  'credited',
  'rejected',
  'resubmit',
]);
export type SocialRewardStatus = z.infer<typeof SocialRewardStatus>;
const RewardPoints = z.number().int().min(1).max(100_000);
const Segments = z.array(z.string().trim().toLowerCase().min(1).max(60)).max(30);
export const SocialRewardSettingsSave = z
  .object({
    /** The master switch: off, no member sees the section or the pop-up. */
    live: z.boolean(),
    activities: z
      .array(
        z
          .object({
            key: SocialRewardActivity,
            on: Segments,
            points: RewardPoints,
            /** How long the post must stay public, counted from the submission. */
            keepHours: z.number().int().min(1).max(720),
            perMonth: z.number().int().min(1).max(31),
          })
          .strict(),
      )
      .length(SocialRewardActivity.options.length),
    accounts: z
      .array(
        z
          .object({
            platform: SocialRewardPlatform,
            url: z
              .string()
              .trim()
              .max(300)
              .regex(/^https:\/\/\S+$/, 'a link that starts with https://'),
          })
          .strict(),
      )
      .max(SocialRewardPlatform.options.length),
    /** What a post must carry, e.g. "@turn2opinion #ad". May be empty. */
    tag: z.string().trim().max(120),
    /** Days from the submission to the points. */
    waitDays: z.number().int().min(1).max(30),
    /** The guardian wording for teens is approved; without it no teen segment can be switched on. */
    teensConfirmed: z.boolean(),
    popup: z
      .object({
        on: Segments,
        title: promptText(80),
        message: promptText(300),
        button: promptText(30),
        laterDays: z.number().int().min(1).max(60),
        maxShown: z.number().int().min(1).max(10),
      })
      .strict(),
    reason: Reason,
  })
  .strict();
export type SocialRewardSettingsSave = z.infer<typeof SocialRewardSettingsSave>;
export interface SocialRewardSettings extends Omit<SocialRewardSettingsSave, 'reason'> {
  segments: { category: string; teen: boolean; saw: number; opened: number; later: number }[];
  counts: Record<SocialRewardStatus, number>;
  points: { waiting: number; credited: number };
  updatedBy: string | null;
  updatedAt: string | null;
  reason: string | null;
}
export const SocialRewardList = z.object({
  status: z.enum(['waiting', 'all', ...SocialRewardStatus.options]).default('waiting'),
  activity: SocialRewardActivity.optional(),
  platform: SocialRewardPlatform.optional(),
  /** The panel's member id: one member's submissions. */
  member: z
    .string()
    .regex(/^[a-f0-9]{24}$/i, 'a member id')
    .optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type SocialRewardList = z.infer<typeof SocialRewardList>;
/** Reject and resubmit reasons are shown to the member. */
export const SocialRewardDecision = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('approve'), points: RewardPoints, reason: Reason }).strict(),
  z.object({ decision: z.literal('reject'), reason: Reason }).strict(),
  z.object({ decision: z.literal('resubmit'), reason: Reason }).strict(),
]);
export type SocialRewardDecision = z.infer<typeof SocialRewardDecision>;
/** What the platform's own public endpoint said about a post: live, gone, or unknown (an admin opens the link). */
export type SocialLinkState = 'live' | 'gone' | 'unknown';
/** One submission as MADP shows it: the panel's answer plus MADP's own checks. */
export interface SocialRewardItem {
  id: string;
  member: { id: string; name: string; email: string; segment: string };
  activity: SocialRewardActivity;
  platform: SocialRewardPlatform;
  url: string;
  handle: string;
  comment: string;
  hasScreenshot: boolean;
  status: SocialRewardStatus;
  points: number;
  finalPoints: number | null;
  transactionId: string | null;
  submittedAt: string;
  keepUntil: string;
  dueAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  reason: string;
  creditedAt: string | null;
  link: { state: SocialLinkState; checkedAt: string } | null;
  /** The waiting days are over but nobody has confirmed the post stayed public: an admin looks once more. */
  finalCheck: boolean;
  /** Why the points of an approved submission have not been released yet. */
  problem: string | null;
  awaiting: { by: string; points: number; reason: string; at: string } | null;
}
export interface SocialRewardMatch {
  kind: 'link' | 'screenshot' | 'account';
  panel: PanelCode;
  id: string;
  sameMember: boolean;
  status: string;
  submittedAt: string | null;
}
export interface SocialRewardDetail extends SocialRewardItem {
  log: { status: SocialRewardStatus; at: string }[];
  memberCounts: Record<SocialRewardStatus, number>;
  matches: SocialRewardMatch[];
  shotState: SocialFollowShotState;
  shotNote: string | null;
  fourEyesAt: number;
}

// ---- member ratings (Panel API Contract 1.12.0, admin.ratings) -----------------------------------------------------
export const RatingStatus = z.enum(['pending', 'approved', 'rejected']);
export type RatingStatus = z.infer<typeof RatingStatus>;
export const RatingList = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'all']).default('pending'),
  /** Only ratings with this many stars. */
  rating: z.coerce.number().int().min(1).max(5).optional(),
  /** The panel's member id: one member's ratings (the member page). */
  member: z
    .string()
    .regex(/^[a-f0-9]{24}$/i, 'a member id')
    .optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type RatingList = z.infer<typeof RatingList>;
/** Approve shows the rating on the panel's site; reject hides it. Either can be undone later, always with a reason. */
export const RatingDecision = z
  .object({
    decision: z.enum(['approve', 'reject']),
    reason: Reason,
  })
  .strict();
export type RatingDecision = z.infer<typeof RatingDecision>;
/** One member rating as the panel sends it. */
export interface RatingItem {
  id: string;
  member: { id: string; name: string; email: string; segment?: string; country?: string };
  rating: number;
  message: string;
  status: RatingStatus;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  reason: string;
}
export interface RatingPage {
  total: number;
  page: number;
  pageSize: number;
  counts: Record<string, number>;
  /** Average stars of the approved ratings, or null when none is approved. */
  average: number | null;
  items: RatingItem[];
}

// ---- members' team chat (Panel API Contract 1.13.0, admin.chat; MFR's Messages page) ---------------------------------
export const ChatStatus = z.enum(['open', 'waiting', 'closed']);
export type ChatStatus = z.infer<typeof ChatStatus>;
export const ChatList = z.object({
  /** Default: open and waiting (everything not closed). */
  status: z.enum(['active', 'open', 'waiting', 'closed', 'all']).default('active'),
  unread: z.enum(['1']).optional(),
  late: z.enum(['1']).optional(),
  /** Name, e-mail or words of the last message. */
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type ChatList = z.infer<typeof ChatList>;
export const ChatThreadQuery = z.object({
  /** A message id: the page of messages before it. */
  before: z
    .string()
    .regex(/^[a-f0-9]{24}$/i, 'a message id')
    .optional(),
});
export type ChatThreadQuery = z.infer<typeof ChatThreadQuery>;
export const ChatReply = z
  .object({
    message: z.string().trim().min(1, 'Write a message first').max(2000),
    /** Close the conversation with this answer. */
    close: z.boolean().default(false),
    /** The same id twice stores one message (a double click). */
    clientId: z
      .string()
      .regex(/^[A-Za-z0-9_-]{6,64}$/)
      .optional(),
  })
  .strict();
export type ChatReply = z.infer<typeof ChatReply>;
export const ChatStatusChange = z.object({ status: ChatStatus }).strict();
export type ChatStatusChange = z.infer<typeof ChatStatusChange>;
export const ChatAssign = z.object({ assignedTo: z.string().trim().max(120) }).strict();
export type ChatAssign = z.infer<typeof ChatAssign>;
export interface ChatMember {
  id: string;
  name: string;
  email: string;
  segment?: string;
  country?: string;
  status?: string;
}
export interface ChatThreadRow {
  id: string;
  status: ChatStatus;
  topic: string;
  segment?: string;
  assignedTo: string;
  messages: number;
  /** Member messages the team has not read. */
  unread: number;
  memberUnread: number;
  last: { at: string | null; from: 'member' | 'team' | ''; text: string };
  /** Open, the member wrote last and nobody answered for lateHours. */
  late: boolean;
  member: ChatMember | null;
  createdAt: string;
  updatedAt: string;
}
export interface ChatMessage {
  id: string;
  from: 'member' | 'team';
  text: string;
  agent: string | null;
  at: string;
  readAt: string | null;
}
export interface ChatThreadDetail extends ChatThreadRow {
  conversation: ChatMessage[];
  more: boolean;
}
export interface ChatSummary {
  unread: number;
  open: number;
  late: number;
  lateHours: number;
}
export interface ChatPage {
  total: number;
  page: number;
  pageSize: number;
  summary: { open: number; waiting: number; closed: number; unread: number; late: number; lateHours: number };
  items: ChatThreadRow[];
}
export interface ChatReplyResult {
  message: ChatMessage;
  status: ChatStatus;
  duplicate: boolean;
  emailSent: boolean;
  emailReason: string;
}

// ---- step 3b: ticket desk, portal messages, help centre ------------------------------------------------------------
export const TicketStatus = z.enum(['new', 'open', 'pending', 'resolved', 'closed']);
export const TicketPriority = z.enum(['low', 'normal', 'high', 'urgent']);
/** Tags the panel puts on a ticket: a request to delete the account, or a repeat of an open ticket. */
export const TicketTag = z.enum(['account_deletion', 'duplicate']);
export type TicketTag = z.infer<typeof TicketTag>;
export const TicketList = z.object({
  /** overdue: new or open for 48 hours or more. */
  status: z.union([TicketStatus, z.literal('open_all'), z.literal('overdue')]).optional(),
  tag: TicketTag.optional(),
  priority: TicketPriority.optional(),
  assignedTo: z.string().trim().max(120).optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(10_000).optional(),
});
export type TicketList = z.infer<typeof TicketList>;
export const TicketReply = z.object({
  message: z.string().trim().min(2).max(5000),
  internal: z.boolean().default(false),
  status: TicketStatus.optional(),
});
export type TicketReply = z.infer<typeof TicketReply>;
export const TicketStatusChange = z.object({
  status: TicketStatus,
  reason: z.string().trim().max(500).optional(),
});
export type TicketStatusChange = z.infer<typeof TicketStatusChange>;
export const TicketUpdate = z
  .object({
    priority: TicketPriority.optional(),
    assignedTo: z.string().trim().max(120).optional(),
    category: z.string().trim().max(60).optional(),
  })
  .strict();
export type TicketUpdate = z.infer<typeof TicketUpdate>;

const MemberPath = z
  .string()
  .trim()
  .regex(/^\/member(\/[A-Za-z0-9/_?=&.-]*)?$/, 'a member-area path like /member/surveys')
  .or(z.literal(''));
/** How a portal message looks when a member opens it (contract 1.17.0, admin.messages.styles). */
export const MessageStyle = z.enum(['normal', 'new_year', 'festival', 'thank_you']);
export type MessageStyle = z.infer<typeof MessageStyle>;
const MessageFields = {
  title: z.string().trim().min(1).max(120),
  subtitle: z.string().trim().max(200).optional(),
  body: z.string().trim().min(1).max(4000),
  cta: MemberPath.optional(),
  ctaLabel: z.string().trim().max(60).optional(),
  style: MessageStyle.optional(),
  filter: AudienceFilter.optional(),
};
export const MessageCreate = z.object(MessageFields).strict();
export type MessageCreate = z.infer<typeof MessageCreate>;
export const MessageUpdate = z.object(MessageFields).partial().strict();
export type MessageUpdate = z.infer<typeof MessageUpdate>;
export const MessageSend = z.object({ audienceId: ObjectId.optional(), reason: Reason });
export type MessageSend = z.infer<typeof MessageSend>;
export const MessagePreview = z.object({ audienceId: ObjectId.optional() });
export type MessagePreview = z.infer<typeof MessagePreview>;
export const MessageWithdraw = z.object({ reason: Reason });
export type MessageWithdraw = z.infer<typeof MessageWithdraw>;

export const HelpTopic = z.enum([
  'start',
  'profiles',
  'surveys',
  'rewards',
  'quality',
  'activity',
  'referrals',
  'account',
  'settings',
  'pro',
  'teen',
  'support',
]);
const HelpText = z.string().trim().min(1).max(2000);
export const HelpBlock = z.union([
  HelpText,
  z.object({ ul: z.array(HelpText).min(1).max(30) }).strict(),
  z.object({ ol: z.array(HelpText).min(1).max(30) }).strict(),
  z.object({ note: HelpText }).strict(),
]);
const HelpFields = {
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-]{1,79}$/),
  topic: HelpTopic,
  title: z.string().trim().min(3).max(200),
  body: z.array(HelpBlock).min(1).max(40),
  keywords: z.array(z.string().trim().toLowerCase().min(1).max(40)).max(30).optional(),
  types: z
    .array(z.enum(['consumer', 'professional', 'teen']))
    .max(3)
    .optional(),
};
export const HelpCreate = z.object(HelpFields).strict();
export type HelpCreate = z.infer<typeof HelpCreate>;
export const HelpUpdate = z.object(HelpFields).partial().strict();
export type HelpUpdate = z.infer<typeof HelpUpdate>;
export const HelpStatus = z.object({ status: z.enum(['draft', 'published', 'archived']) });
export type HelpStatus = z.infer<typeof HelpStatus>;

// ---- step 4: feature switches, rewards, engagement, teens, data requests -------------------------------------------
/** Panel feature switches. `kill` turns every other switch of the brand off at once. */
export const SwitchKey = z.enum([
  'kill',
  'redemptions',
  'teen_redemptions',
  'draw',
  'email_welcome',
  'email_new_user',
  'email_new_survey',
  'email_birthday',
  'email_lifecycle',
  'email_weekly',
  'email_expiry',
  'email_turning18',
  'push',
  // step 4c (MFR#56)
  'points_hold',
  'points_expiry',
  'weekend_multiplier',
  'bonuses',
  'prize_machines',
  'whatsapp',
  // auto reminders (MFR#105)
  'email_reminders',
  'sms',
  // every switch the three panels list (11 Dec 2026: these were refused with "Validation failed" before)
  'email_admin_actions',
  'email_chat_reply',
  'ads_site',
  'ads_member',
]);
export type SwitchKey = z.infer<typeof SwitchKey>;
/** Segments a switch or prize machine can be narrowed to (the panel's member types). */
export const SwitchSegment = z.enum(['consumer', 'professional', 'teen']);
export type SwitchSegment = z.infer<typeof SwitchSegment>;
/** A country as the panel stores it: lower-case name or code, e.g. "india" or "us". */
export const SwitchCountry = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z .'-]{1,59}$/, 'a country name or code');
/** Which members a switch row covers. Neither = the whole brand. */
export const SwitchScope = z
  .object({ segment: SwitchSegment.optional(), country: SwitchCountry.optional() })
  .strict();
export type SwitchScope = z.infer<typeof SwitchScope>;
/**
 * Set a switch for the whole brand or narrowed to a segment and/or country. `on: null` removes a narrower row so the
 * wider one applies again. `value` is the switch's number (hold days, weekend multiplier); the panel checks its range.
 */
export const SwitchSet = z
  .object({
    on: z.boolean().nullable(),
    reason: Reason,
    segment: SwitchSegment.optional(),
    country: SwitchCountry.optional(),
    value: z.number().min(0).max(1000).optional(),
  })
  .strict()
  .refine((v) => v.on !== null || v.segment || v.country, {
    message: 'Only a segment or country setting can be removed',
    path: ['on'],
  });
export type SwitchSet = z.infer<typeof SwitchSet>;
export const SwitchOverride = z.object({
  segment: SwitchSegment.nullable(),
  country: z.string().nullable(),
  on: z.boolean(),
  value: z.number().nullable(),
  reason: z.string().nullable(),
  changedBy: z.string().nullable(),
  changedAt: z.string().nullable(),
  since: z.string().nullable(),
});
export type SwitchOverride = z.infer<typeof SwitchOverride>;
export const SwitchView = z.object({
  key: z.string(),
  group: z.enum(['kill', 'money', 'legal', 'email']),
  label: z.string(),
  /** What members notice when it is on. */
  effect: z.string().optional(),
  default: z.boolean(),
  effective: z.boolean(),
  /** Which row decided `effective` for the scope asked about. */
  from: z.enum(['kill', 'segment+country', 'segment', 'country', 'brand', 'default', 'unknown']).optional(),
  set: z.boolean().nullable(),
  reason: z.string().nullable(),
  changedBy: z.string().nullable(),
  changedAt: z.string().nullable(),
  valued: z
    .object({
      unit: z.string(),
      min: z.number(),
      max: z.number(),
      step: z.number(),
      default: z.number().nullable(),
    })
    .nullable()
    .optional(),
  setValue: z.number().nullable().optional(),
  value: z.number().nullable().optional(),
  overrides: z.array(SwitchOverride).optional(),
});
export type SwitchView = z.infer<typeof SwitchView>;
export const SwitchBoard = z.object({
  killed: z.boolean(),
  scope: z.object({ segment: z.string().nullable(), country: z.string().nullable() }).optional(),
  segments: z.array(z.string()).optional(),
  kill: SwitchView,
  switches: z.array(SwitchView),
  /** Set by a panel whose features don't read the switches yet (T2O, MHO): the board is saved only. */
  note: z.string().optional(),
});
export type SwitchBoard = z.infer<typeof SwitchBoard>;

// ---- prize machines (MFR#56): one per segment, behind the prize_machines legal switch ---------------------------
export const PRIZE_SKINS = { consumer: 'claw', professional: 'lift', teen: 'spiral' } as const;
export const PrizeKind = z.enum(['points', 'badge', 'nothing']);
export type PrizeKind = z.infer<typeof PrizeKind>;
export const PrizeInput = z
  .object({
    key: z.string().trim().max(40).optional(),
    label: z.string().trim().min(2).max(80),
    kind: PrizeKind,
    points: z.number().int().min(0).max(10_000).optional(),
    weight: z.number().min(0).max(100_000),
  })
  .strict();
export type PrizeInput = z.infer<typeof PrizeInput>;
export const PrizeMachineSave = z
  .object({
    title: z.string().trim().min(2).max(80),
    status: z.enum(['draft', 'live', 'paused']),
    dailyPlays: z.number().int().min(1).max(10),
    countries: z.array(SwitchCountry).max(60),
    prizes: z.array(PrizeInput).min(1).max(12),
    reason: Reason,
  })
  .strict()
  .refine((m) => m.prizes.every((p) => p.kind !== 'points' || (p.points ?? 0) >= 1), {
    message: 'A points prize needs points',
    path: ['prizes'],
  })
  .refine((m) => m.status !== 'live' || m.countries.length > 0, {
    message: 'A live machine needs at least one country',
    path: ['countries'],
  });
export type PrizeMachineSave = z.infer<typeof PrizeMachineSave>;
export const PrizeMachineView = z.object({
  segment: SwitchSegment,
  skin: z.string(),
  exists: z.boolean(),
  id: z.string().nullable(),
  title: z.string().nullable(),
  status: z.enum(['draft', 'live', 'paused']),
  dailyPlays: z.number(),
  countries: z.array(z.string()),
  prizes: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      kind: PrizeKind,
      points: z.number(),
      weight: z.number(),
      chance: z.number(),
    }),
  ),
  pointsPerPlay: z.number(),
  reason: z.string().nullable(),
  changedBy: z.string().nullable(),
  changedAt: z.string().nullable(),
  plays: z.object({ last30Days: z.number(), pointsLast30Days: z.number() }),
});
export type PrizeMachineView = z.infer<typeof PrizeMachineView>;
export const PrizeMachineList = z.object({ switchOn: z.boolean(), machines: z.array(PrizeMachineView) });
export type PrizeMachineList = z.infer<typeof PrizeMachineList>;

export const RewardKind = z.enum(['giftcard', 'upi', 'paypal', 'charity', 'learning']);
export const MemberType = z.enum(['consumer', 'professional', 'teen']);
const CatalogueFields = {
  kind: RewardKind,
  title: z.string().trim().min(1).max(80),
  subtitle: z.string().trim().max(120).optional(),
  description: z.string().trim().max(1000).optional(),
  image: z.string().trim().url().max(500).optional(),
  points: z.number().int().min(1).max(10_000_000),
  value: z.number().min(0).max(100_000).optional(),
  audience: z.array(MemberType).max(3).optional(),
  countries: z.array(z.string().trim().toLowerCase().min(2).max(40)).max(250).optional(),
  availableUntil: z.string().datetime().nullable().optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
};
export const CatalogueCreate = z
  .object({
    key: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9-]{2,60}$/, 'letters, digits and dashes'),
    ...CatalogueFields,
  })
  .strict();
export type CatalogueCreate = z.infer<typeof CatalogueCreate>;
export const CatalogueUpdate = z
  .object({ ...CatalogueFields, active: z.boolean().optional(), reason: Reason })
  .partial({ kind: true, title: true, points: true })
  .strict();
export type CatalogueUpdate = z.infer<typeof CatalogueUpdate>;

export const RedemptionStatus = z.enum([
  'requested',
  'guardian_pending',
  'approved',
  'fulfilled',
  'rejected',
  'cancelled',
]);
export const RedemptionList = z.object({
  status: z.union([RedemptionStatus, z.literal('open')]).optional(),
  kind: RewardKind.optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});
export type RedemptionList = z.infer<typeof RedemptionList>;
export const RedemptionDecision = z
  .object({
    status: z.enum(['approved', 'fulfilled', 'rejected']),
    reason: Reason,
    /** Shown to the member. */
    note: z.string().trim().max(300).optional(),
    providerRef: z.string().trim().max(200).optional(),
  })
  .strict();
export type RedemptionDecision = z.infer<typeof RedemptionDecision>;

export const DrawCreate = z
  .object({
    month: z.string().regex(/^\d{4}-\d{2}$/, 'YYYY-MM'),
    title: z.string().trim().min(1).max(120),
    prize: z.string().trim().min(1).max(300),
    ticketPoints: z.number().int().min(1).max(1_000_000),
    maxTicketsPerMember: z.number().int().min(1).max(100).optional(),
    winners: z.number().int().min(1).max(100).optional(),
    closesAt: z.string().datetime(),
    rulesUrl: z.string().trim().url().startsWith('https://').max(500),
    countries: z.array(z.string().trim().toLowerCase().min(2).max(40)).min(1).max(250),
  })
  .strict();
export type DrawCreate = z.infer<typeof DrawCreate>;
export const DrawAction = z.object({ reason: Reason }).strict();
export type DrawAction = z.infer<typeof DrawAction>;
export const OfferCreate = z
  .object({
    title: z.string().trim().min(1).max(80),
    description: z.string().trim().max(300).optional(),
    multiplier: z.number().gt(1).max(5),
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime(),
    audience: z.array(MemberType).max(3).optional(),
    reason: Reason,
  })
  .strict()
  .refine((o) => new Date(o.endsAt) > new Date(o.startsAt), 'endsAt is after startsAt');
export type OfferCreate = z.infer<typeof OfferCreate>;

export const TaskKind = z.enum(['poll', 'design_vote', 'idea', 'challenge']);
const TaskFields = {
  kind: TaskKind,
  title: z.string().trim().min(1).max(120),
  question: z.string().trim().max(300).optional(),
  description: z.string().trim().max(1000).optional(),
  options: z
    .array(
      z.object({
        key: z.string().trim().max(30).optional(),
        label: z.string().trim().min(1).max(120),
        image: z.string().trim().url().max(500).optional(),
      }),
    )
    .max(8)
    .optional(),
  audience: z.array(MemberType).max(3).optional(),
  day: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional(),
  season: z.string().trim().max(40).optional(),
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime().optional(),
  points: z.number().int().min(0).max(1000).optional(),
  goal: z
    .object({
      metric: z.enum(['surveys', 'profiles', 'polls', 'active_days', 'tasks']),
      target: z.number().int().min(1).max(1000),
    })
    .optional(),
};
export const TaskCreate = z.object(TaskFields).strict();
export type TaskCreate = z.infer<typeof TaskCreate>;
export const TaskUpdate = z
  .object({ ...TaskFields, active: z.boolean().optional() })
  .omit({ kind: true })
  .partial()
  .strict();
export type TaskUpdate = z.infer<typeof TaskUpdate>;
export const IdeaDecision = z.object({ status: z.enum(['approved', 'rejected']) }).strict();
export type IdeaDecision = z.infer<typeof IdeaDecision>;
const StoryFields = {
  type: z.enum(['story', 'insight']),
  title: z.string().trim().min(1).max(140),
  summary: z.string().trim().max(400).optional(),
  body: z.string().trim().max(8000).optional(),
  image: z.string().trim().url().max(500).optional(),
  /** Only with the client's written permission. */
  brand: z.string().trim().max(80).optional(),
  stats: z
    .array(z.object({ label: z.string().trim().max(80), value: z.string().trim().max(40) }))
    .max(6)
    .optional(),
  audience: z.array(MemberType).max(3).optional(),
  industries: z.array(z.string().trim().max(60)).max(40).optional(),
  sampleSize: z.number().int().min(0).optional(),
  fileUrl: z.string().trim().url().max(500).optional(),
};
export const StoryCreate = z.object(StoryFields).strict();
export type StoryCreate = z.infer<typeof StoryCreate>;
export const StoryUpdate = z
  .object({ ...StoryFields, active: z.boolean().optional(), published: z.boolean().optional() })
  .omit({ type: true })
  .partial()
  .strict();
export type StoryUpdate = z.infer<typeof StoryUpdate>;

export const TeenList = z.object({
  turning18: z.coerce.number().int().min(0).max(365).optional(),
  /** "Waiting to accept adult terms": turned 18, the move has started. */
  stage: z.enum(['turning_adult']).optional(),
});
export type TeenList = z.infer<typeof TeenList>;
export const TeenReason = z.object({ reason: Reason }).strict();
export type TeenReason = z.infer<typeof TeenReason>;
export const AdultSegment = z.enum(['b2c', 'b2b']);
export type AdultSegment = z.infer<typeof AdultSegment>;
export const TeenGraduate = z
  .object({
    reason: Reason.optional(),
    dryRun: z.boolean().default(true),
    segment: AdultSegment.default('b2c'),
  })
  .strict();
export type TeenGraduate = z.infer<typeof TeenGraduate>;

/** The eleven server-enforced statuses of a Teen Panel registration (MFR teen/rules.js). */
export const TEEN_REGISTRATION_STATUSES = [
  'initial_registration',
  'pending_guardian_approval',
  'guardian_approved',
  'pending_onboarding',
  'pending_consent',
  'manual_review',
  'pending_password',
  'active',
  'rejected',
  'expired',
  'cancelled',
] as const;
export const TeenRegistrationStatus = z.enum(TEEN_REGISTRATION_STATUSES);
export type TeenRegistrationStatus = z.infer<typeof TeenRegistrationStatus>;
export const TeenPipelineQuery = z.object({
  status: TeenRegistrationStatus.optional(),
  /** Guardian link ends within this many hours. */
  expiring: z.coerce.number().int().min(1).max(720).optional(),
  /** No change for this many days or more. */
  stuckDays: z.coerce.number().int().min(1).max(365).optional(),
  birthYear: z.coerce.number().int().min(1990).max(2100).optional(),
  /** Reference, guardian e-mail or the teen's first name. */
  q: z.string().trim().max(80).optional(),
});
export type TeenPipelineQuery = z.infer<typeof TeenPipelineQuery>;
export const TeenRegistrationAction = z.enum(['approve', 'cancel', 'renew', 'remind']);
export type TeenRegistrationAction = z.infer<typeof TeenRegistrationAction>;
/**
 * A new e-mail for the teen's parent or guardian, when the teen typed it wrong (contract 1.14.0,
 * admin.teens.guardian_address). Only while the registration waits for the guardian's first answer.
 */
export const TeenGuardianEmailChange = z
  .object({
    email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
    reason: Reason,
    /** The support ticket the family asked in, so the audit entry links to it. */
    ticketNo: z.string().trim().max(40).optional(),
  })
  .strict();
export type TeenGuardianEmailChange = z.infer<typeof TeenGuardianEmailChange>;
/** The panel's answer: addresses masked; linkReason says why no link went out (email_off, teen_not_verified, send_failed). */
export interface TeenGuardianEmailResult {
  id: string;
  reference: string;
  status: string;
  before: { email: string };
  after: { email: string };
  linkSent: boolean;
  linkReason: string | null;
}

export const DataRequestList = z.object({
  status: z.enum(['open', 'all', 'requested', 'approved', 'rejected', 'done', 'cancelled']).optional(),
});
export type DataRequestList = z.infer<typeof DataRequestList>;
export const DataRequestDecision = z
  .object({
    status: z.enum(['approved', 'rejected', 'done']),
    reason: Reason,
    note: z.string().trim().max(300).optional(),
  })
  .strict();
export type DataRequestDecision = z.infer<typeof DataRequestDecision>;

/**
 * Carry out a member's data request from MADP (9 Dec 2026): hold the account (no end date), deactivate it for 30, 60
 * or 90 days (MADP reactivates it when the days are over), delete it (soft at once; permanent delete by a second admin
 * once the 30- or 60-day window is over), or reactivate a held or deactivated account. The admin may pick another
 * action than the one the member asked for. The member is signed out on the panel as soon as it is applied.
 */
export const AccountActionKind = z.enum(['hold', 'deactivate', 'delete', 'reactivate']);
export type AccountActionKind = z.infer<typeof AccountActionKind>;
export const DEACTIVATE_DAYS = [30, 60, 90] as const;
export const DELETE_WINDOW_DAYS = [30, 60] as const;
export const DataRequestCarryOut = z
  .object({
    action: AccountActionKind,
    /** deactivate: 30, 60 or 90 days. delete: the 30- or 60-day window before the permanent delete. */
    days: z.coerce.number().int().optional(),
    reason: Reason,
    /** Shown to the member on My Account. */
    note: z.string().trim().max(300).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.action === 'deactivate' && !DEACTIVATE_DAYS.includes(v.days as 30))
      ctx.addIssue({ code: 'custom', path: ['days'], message: 'Deactivate for 30, 60 or 90 days' });
    if (v.action === 'delete' && !DELETE_WINDOW_DAYS.includes(v.days as 30))
      ctx.addIssue({
        code: 'custom',
        path: ['days'],
        message: 'Pick a 30- or 60-day window before the permanent delete',
      });
    if ((v.action === 'hold' || v.action === 'reactivate') && v.days !== undefined)
      ctx.addIssue({ code: 'custom', path: ['days'], message: 'Hold and reactivate take no days' });
  });
export type DataRequestCarryOut = z.infer<typeof DataRequestCarryOut>;
export const AccountActionState = z.enum(['active', 'ended', 'restored', 'purged', 'replaced']);
export type AccountActionState = z.infer<typeof AccountActionState>;
export const AccountActionList = z.object({ state: z.enum(['active', 'all']).optional() });
export type AccountActionList = z.infer<typeof AccountActionList>;
/** End a hold or deactivation now, restore a deleted account (panel: within 30 days), or delete it for good. */
export const AccountActionStep = z.object({ reason: Reason }).strict();
export type AccountActionStep = z.infer<typeof AccountActionStep>;

// ---- content and legal pages (kunalsharma-ai/MFR#64, turn2opinion#33, MHO#15: app/admin/content.js) ---------------
/** Keys that are always legal pages on the panel, whatever kind is sent: four eyes to publish. */
export const LEGAL_CONTENT_KEYS = ['privacy', 'terms', 'gdpr', 'cookies'] as const;
export const ContentKind = z.enum(['legal', 'page']);
export type ContentKind = z.infer<typeof ContentKind>;
export const ContentState = z.enum(['editing', 'review', 'published', 'unpublished']);
const ContentText = (max: number) => z.string().trim().min(1).max(max);
const ContentList = z.array(ContentText(5000)).min(1).max(100);
/**
 * One block of a page body, exactly as the panel accepts it: text, { h2 }, { h3 }, { ul }, { ol }, { note } or
 * { table: { head, rows } }. No HTML: the sites render plain elements and turn https and e-mail addresses into links.
 */
export const ContentBlock = z.union([
  ContentText(5000),
  z.object({ h2: ContentText(200) }).strict(),
  z.object({ h3: ContentText(200) }).strict(),
  z.object({ note: ContentText(5000) }).strict(),
  z.object({ ul: ContentList }).strict(),
  z.object({ ol: ContentList }).strict(),
  z
    .object({
      table: z
        .object({
          head: z.array(ContentText(5000)).min(1).max(12),
          rows: z
            .array(z.array(z.string().trim().max(1000)))
            .min(1)
            .max(300),
        })
        .strict()
        .refine((t) => t.rows.every((r) => r.length === t.head.length), 'every row has one cell per column'),
    })
    .strict(),
]);
export type ContentBlock = z.infer<typeof ContentBlock>;
export const ContentBody = z.array(ContentBlock).min(1).max(400);
export const ContentKey = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,59}$/, '2 to 60 lower-case letters, digits or dashes');
export const ContentLang = z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/, 'a language code, e.g. en or es-MX');
export const ContentListQuery = z.object({
  kind: ContentKind.optional(),
  lang: ContentLang.optional(),
  key: ContentKey.optional(),
  state: ContentState.optional(),
});
export type ContentListQuery = z.infer<typeof ContentListQuery>;
export const ContentCreate = z
  .object({
    key: ContentKey,
    kind: ContentKind.optional(),
    lang: ContentLang.optional(),
    title: ContentText(200),
    body: ContentBody,
  })
  .strict();
export type ContentCreate = z.infer<typeof ContentCreate>;
export const ContentUpdate = z
  .object({ title: ContentText(200).optional(), body: ContentBody.optional() })
  .strict()
  .refine((b) => b.title !== undefined || b.body !== undefined, 'Send title, body or both');
export type ContentUpdate = z.infer<typeof ContentUpdate>;
export const ContentAction = z.enum(['review', 'publish', 'discard']);
export type ContentAction = z.infer<typeof ContentAction>;

/** Member alert settings the console may change, the same fields the member can change (MFR#101). */
const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'a time like 22:00');
export const MemberAlertsChange = z.object({
  notifications: z
    .object({
      email: z.boolean(),
      push: z.boolean(),
      whatsapp: z.boolean(),
      weeklySummary: z.boolean(),
      expiryReminders: z.boolean(),
      newSurvey: z.boolean(),
      lifecycle: z.boolean(),
      birthday: z.boolean(),
      quietHours: z.object({ enabled: z.boolean(), start: HHMM, end: HHMM }).partial(),
    })
    .partial()
    .optional(),
  survey: z
    .object({ invitesPerWeek: z.number().int().min(0).max(50).nullable() })
    .partial()
    .optional(),
  reason: Reason,
});
export type MemberAlertsChange = z.infer<typeof MemberAlertsChange>;

export const MemberResponsesQuery = z.object({
  status: z
    .string()
    .trim()
    .regex(/^[a-z_]{1,40}$/)
    .optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type MemberResponsesQuery = z.infer<typeof MemberResponsesQuery>;

// ---- tags and notes (kept in MADP, per brand) ----------------------------------------------------------------------
/** A short admin label on a member: lower case letters, digits, space, dash or underscore, up to 30. */
export const MemberTag = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9 _-]{0,29}$/, 'letters, digits, space, - or _, up to 30');
export type MemberTag = z.infer<typeof MemberTag>;
export const MemberTagsSet = z.object({ tags: z.array(MemberTag).max(10) }).strict();
export type MemberTagsSet = z.infer<typeof MemberTagsSet>;
export const MemberNoteCreate = z
  .object({ body: z.string().trim().min(2).max(2000), pinned: z.boolean().default(false) })
  .strict();
export type MemberNoteCreate = z.infer<typeof MemberNoteCreate>;
export interface MemberNote {
  id: string;
  body: string;
  pinned: boolean;
  author: string | null;
  mine: boolean;
  createdAt: string;
}
export interface MemberTagsNotes {
  tags: string[];
  notes: MemberNote[];
}

// ---- bulk actions on the Members table ------------------------------------------------------------------------------
const BulkIds = z.array(ObjectId).min(1).max(100);
export const MemberBulkAction = z.discriminatedUnion('action', [
  z.object({ action: z.literal('tag_add'), ids: BulkIds, tag: MemberTag, reason: Reason }).strict(),
  z.object({ action: z.literal('tag_remove'), ids: BulkIds, tag: MemberTag, reason: Reason }).strict(),
  /** Soft delete of the ticked members; Archive restores them for 30 days. Needs members.status. */
  z.object({ action: z.literal('delete'), ids: BulkIds, reason: Reason }).strict(),
  z
    .object({
      action: z.literal('segment'),
      ids: BulkIds,
      category: z.string().trim().min(1).max(40),
      reason: Reason,
    })
    .strict(),
]);
export type MemberBulkAction = z.infer<typeof MemberBulkAction>;
export interface MemberBulkResult {
  done: number;
  skipped: { id: string; why: string }[];
  /** delete: members whose mail about it could not be queued (no address, or an error). */
  mailsNotQueued?: number;
}

/** Export of the Members list: the members ticked, or the whole filtered list (up to 2,000). Masked values only. */
export const MemberExport = z
  .object({
    format: z.enum(['csv', 'xlsx']),
    reason: Reason,
    ids: z.array(ObjectId).min(1).max(500).optional(),
    /** The Members filters as they are in the address bar (validated as a search). */
    filters: z.record(z.string(), z.string()).optional(),
  })
  .strict();
export type MemberExport = z.infer<typeof MemberExport>;

// ---- auto reminders and message channels (MFR#105, Project/api/app/engagement/reminders.js and channels.js) -------
/** The reminder cases the panel checks, in the order it picks them. */
export const ReminderCaseKey = z.enum([
  'password',
  'terms',
  'no_profiles',
  'partial',
  'surveys',
  'first_survey',
  'redeem',
  'streak',
]);
export type ReminderCaseKey = z.infer<typeof ReminderCaseKey>;
export const ReminderCaseSetting = z
  .object({
    enabled: z.boolean().optional(),
    everyDays: z.number().int().min(1).max(90).optional(),
    max: z.number().int().min(1).max(50).optional(),
  })
  .strict();
export const RemindersSave = z
  .object({
    cases: z.partialRecord(ReminderCaseKey, ReminderCaseSetting).default({}),
    minGapDays: z.number().int().min(1).max(30).optional(),
    reason: Reason,
  })
  .strict();
export type RemindersSave = z.infer<typeof RemindersSave>;
export const RemindersPreview = z.object({ limit: z.number().int().min(1).max(20000).optional() }).strict();
export type RemindersPreview = z.infer<typeof RemindersPreview>;

export interface ReminderCaseView {
  key: ReminderCaseKey;
  group: 'signup' | 'profile' | 'surveys' | 'rewards';
  label: string;
  kind: 'account' | 'marketing';
  enabled: boolean;
  everyDays: number;
  max: number;
}
export interface ChannelProviderField {
  key: string;
  label: string;
  secret?: boolean;
}
export interface ChannelProviderSpec {
  label: string;
  fields: ChannelProviderField[];
  sender: string;
  templates: string | false;
}
export interface ChannelSetup {
  channel: 'whatsapp' | 'sms';
  provider: string;
  providerLabel: string;
  keyHint: string;
  sender: string;
  templates: Partial<Record<ReminderCaseKey, string>>;
  language: string;
  checkedAt: string | null;
  checkOk: boolean | null;
  checkMessage: string;
  updatedAt: string;
  updatedBy: string | null;
}
export interface RemindersView {
  saved: boolean;
  minGapDays: number;
  updatedAt: string | null;
  updatedBy: string | null;
  cases: ReminderCaseView[];
  switches: { email_reminders: boolean; push: boolean; whatsapp: boolean; sms: boolean };
  channels: { channel: 'whatsapp' | 'sms'; setup: ChannelSetup | null }[];
  /** Set by a panel with no reminder job yet (T2O, MHO): settings are saved, nothing is sent. */
  note?: string;
}
export interface ChannelsView {
  providers: Record<'whatsapp' | 'sms', Record<string, ChannelProviderSpec>>;
  channels: { channel: 'whatsapp' | 'sms'; setup: ChannelSetup | null }[];
}

export const ChannelName = z.enum(['whatsapp', 'sms']);
export type ChannelName = z.infer<typeof ChannelName>;
export const ChannelSave = z
  .object({
    provider: z.enum(['twilio', 'msg91', 'meta']),
    /** Leave a key out (or empty) to keep the saved one. */
    credentials: z.record(z.string().regex(/^[a-zA-Z]{2,30}$/), z.string().trim().max(500)).optional(),
    sender: z.string().trim().max(60).optional(),
    templates: z
      .partialRecord(
        ReminderCaseKey,
        z
          .string()
          .trim()
          .regex(/^[\w.:-]{0,120}$/),
      )
      .optional(),
    language: z
      .string()
      .regex(/^[a-z]{2}(_[A-Z]{2})?$/)
      .optional(),
    reason: Reason,
  })
  .strict();
export type ChannelSave = z.infer<typeof ChannelSave>;
export const ChannelAction = z.object({ reason: Reason }).strict();
export type ChannelAction = z.infer<typeof ChannelAction>;

/** One question in the question bank overview: enough for the list, folders, tree and filters. No member data. */
export interface BankQuestion {
  name: string;
  label: string;
  type: string;
  category: string[];
  parent: string | null;
  /** The parent question's wording, or null when the parent is missing from the bank. */
  parentLabel: string | null;
  /** The folder it is shown in: its subject when set, otherwise its key without the trailing number. */
  group: string;
  topic: string | null;
  required: boolean;
  active: boolean;
  options: number;
  /** Languages with the wording translated. */
  langs: string[];
  profiles: string[];
  issues: BankIssue[];
}

export const BANK_ISSUES = [
  'no_key',
  'no_wording',
  'no_options',
  'missing_parent',
  'not_in_profile',
] as const;
export type BankIssue = (typeof BANK_ISSUES)[number];

export interface BankOverview {
  questions: BankQuestion[];
  counts: {
    questions: number;
    byType: Record<string, number>;
    byCategory: Record<string, number>;
    byIssue: Record<BankIssue, number>;
    languages: Record<string, number>;
  };
  /** When MADP read this copy of the bank from the panel. */
  asOf?: string;
  /** True while a newer copy is being read in the background (after a change, or when this one is a few minutes old). */
  refreshing?: boolean;
}
