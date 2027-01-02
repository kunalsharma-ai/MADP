import { z } from 'zod';
import { PanelCode } from './panels.js';

/**
 * Connect (SampConnect) inside the panels' dashboards, run from MADP (approved by Kunal on 28 Dec 2026).
 *
 * Panel members are in SampConnect's one Network together with its workspaces and personal accounts, but without a
 * sign-up or admins of their own: MADP makes their accounts, one per person, and holds every setting. The shapes below follow SampConnect's `packages/contracts/src/panel-network.ts` and
 * `sam-terms.ts`; its docs are in `docs/panel-network.md` there.
 */

/** The sections, in menu order. The names are fixed. */
export const CONNECT_SECTIONS = {
  messages: 'Messages',
  network: 'Network',
  'live-now': 'LIVE NOW',
  'community-posts': 'Community Posts',
  jobs: 'Jobs',
  'my-space': 'My Space',
  'my-calendar': 'My Calendar',
  'my-journey': 'My Journey',
  'streaks-rewards': 'Streaks & Rewards',
  rankings: 'Rankings',
  'rewards-benefits': 'Rewards & Benefits',
  'avatar-studio': 'Avatar Studio',
  celebration: 'Celebration',
  insights: 'Insights',
  games: 'Games',
  'brain-arena': 'Brain Arena',
  'knowledge-hub': 'Knowledge Hub',
  'my-notes': 'My Notes',
  'discovery-hub': 'Discovery Hub',
  'language-universe': 'Language Universe',
} as const;
export type ConnectSection = keyof typeof CONNECT_SECTIONS;
export const ConnectSection = z.enum(Object.keys(CONNECT_SECTIONS) as [ConnectSection, ...ConnectSection[]]);
/** The boards of SampConnect's Rankings, and the parts of it that can be off by themselves. */
export const CONNECT_RANKINGS = {
  overall: 'Overall',
  games: 'Games',
  brain: 'Brain Arena',
  streaks: 'Streaks',
  learning: 'Learning',
  country: 'Country boards',
  leagues: 'Weekly leagues',
  daily: 'Challenge of the day',
} as const;
export type ConnectRanking = keyof typeof CONNECT_RANKINGS;
export const ConnectRanking = z.enum(Object.keys(CONNECT_RANKINGS) as [ConnectRanking, ...ConnectRanking[]]);
/** No file over 1 MB (profile photo, calendar, the support chat). The limit can be lowered, never raised. */
export const CONNECT_MAX_FILE_BYTES = 1024 * 1024;

const Reason = z.string().trim().min(5, 'Say why, in a few words').max(500);
/** Local addresses are for tests and development; the API refuses them in production. */
const WebAddress = z
  .string()
  .trim()
  .max(200)
  .regex(
    /^https:\/\/[a-z0-9.-]+(:\d+)?$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
    'Use https://address, without a path',
  );

/** Where SampConnect runs, MADP's key for it, and how names are given. */
/**
 * The code of SampConnect's Console → Connected apps → MADP: its address and MADP's key together, so nobody types
 * either. As secret as the key inside it. Null when it is not such a code.
 */
export function readConnectCode(code: string): { baseUrl: string; key: string } | null {
  const c = code.trim();
  if (!c.startsWith('scc1_')) return null;
  try {
    const raw = atob(c.slice(5).replace(/-/g, '+').replace(/_/g, '/'));
    const v = JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, (x) => x.charCodeAt(0)))) as {
      u?: unknown;
      k?: unknown;
    };
    if (typeof v.k !== 'string' || !/^scmadp_[\w-]{32,120}$/.test(v.k)) return null;
    const url = typeof v.u === 'string' && v.u.endsWith('/api') ? v.u.slice(0, -4) : null;
    const baseUrl = WebAddress.safeParse(url);
    return baseUrl.success ? { baseUrl: baseUrl.data, key: v.k } : null;
  } catch {
    return null;
  }
}

export const ConnectConnectionSave = z
  .object({
    /** The code from SampConnect's Console. Left out: the saved connection stays. */
    code: z.string().trim().max(2000).optional(),
    /** By hand, in place of the code. MADP calls `<baseUrl>/api/v1/panel-network/...`; members open the same address. */
    baseUrl: WebAddress.optional(),
    key: z.string().trim().min(32, 'The key has at least 32 characters').max(200).optional(),
    /** `initial`: "Asha D."; `full`: "Asha Devi". A name the member chose in Connect later is kept. */
    nameStyle: z.enum(['initial', 'full']),
    reason: Reason,
  })
  .refine((b) => !b.code || (!b.baseUrl && !b.key), {
    path: ['code'],
    error: 'Send the code, or an address and a key',
  })
  .refine((b) => !b.code || readConnectCode(b.code), {
    path: ['code'],
    error:
      'This is not a SampConnect code for MADP. Copy it again in SampConnect Console → Connected apps → MADP',
  });
export type ConnectConnectionSave = z.infer<typeof ConnectConnectionSave>;

/** What everybody can do in Connect. */
export const ConnectRules = z.object({
  enabled: z.boolean(),
  sectionsOff: z.array(ConnectSection).max(Object.keys(CONNECT_SECTIONS).length),
  /** Boards nobody sees. The section `rankings` hides all of them. */
  rankingsOff: z.array(ConnectRanking).max(Object.keys(CONNECT_RANKINGS).length),
  connectionRequests: z.boolean(),
  messaging: z.boolean(),
  maxFileBytes: z
    .number()
    .int()
    .min(10 * 1024)
    .max(CONNECT_MAX_FILE_BYTES),
  /** Days between the notice and being listed in the Network, so members can opt out first. */
  noticeDays: z.number().int().min(1).max(90),
});
export type ConnectRules = z.infer<typeof ConnectRules>;
export const ConnectRulesSave = ConnectRules.partial().extend({ reason: Reason }).strict();
export type ConnectRulesSave = z.infer<typeof ConnectRulesSave>;

/** The sections people play and compete in. They have a screen of their own in MADP, with the ranking boards. */
export const CONNECT_GAME_SECTIONS = [
  'games',
  'brain-arena',
  'streaks-rewards',
  'rankings',
] as const satisfies readonly ConnectSection[];
/** What is off among those sections and boards. Every other rule stays as it is. */
export const ConnectGamesSave = z
  .object({
    sectionsOff: z.array(z.enum(CONNECT_GAME_SECTIONS)).max(CONNECT_GAME_SECTIONS.length),
    rankingsOff: z.array(ConnectRanking).max(Object.keys(CONNECT_RANKINGS).length).optional(),
    reason: Reason,
  })
  .strict();
export type ConnectGamesSave = z.infer<typeof ConnectGamesSave>;

/**
 * LIVE NOW: who is online in SampConnect. What holds for members who chose nothing themselves; a member's own choice in
 * SampConnect always wins. Nobody is told that somebody came online.
 */
export const ConnectLive = z.object({
  /** Who finds a member there: every adult member, or only the people they are connected with. */
  visibility: z.enum(['everyone', 'connections']),
  /** SampConnect is open but untouched for longer: the member leaves the list. */
  awayMinutes: z.number().int().min(5).max(240),
  /** New connection requests one member can send in an hour, from any screen. */
  requestsPerHour: z.number().int().min(1).max(40),
});
export type ConnectLive = z.infer<typeof ConnectLive>;
export const ConnectLiveSave = ConnectLive.extend({ on: z.boolean(), reason: Reason }).strict();
export type ConnectLiveSave = z.infer<typeof ConnectLiveSave>;

/** Sections hidden for one member type. Whether the type has SampConnect at all is in connect-access.ts. */
export const ConnectSegmentSave = z.object({
  sectionsOff: z.array(ConnectSection).max(Object.keys(CONNECT_SECTIONS).length),
  reason: Reason,
});
export type ConnectSegmentSave = z.infer<typeof ConnectSegmentSave>;

/** The words of the notice members see before they are listed, with "No thanks" beside it. */
export const ConnectNotice = z.object({
  title: z.string().trim().min(3).max(80),
  message: z.string().trim().min(20).max(600),
});
export type ConnectNotice = z.infer<typeof ConnectNotice>;

/**
 * New surveys and profiles of a panel, in the bell of its dashboard and in SampConnect inside it. Only a kind and a number,
 * and only from the panel to the member's own browser: SampConnect's server is told nothing.
 */
export const ConnectPanelNews = z.object({
  adults: z.boolean(),
  /** Teens have a switch of their own; the panel also needs their parent's yes. */
  teens: z.boolean(),
});
export type ConnectPanelNews = z.infer<typeof ConnectPanelNews>;

export const ConnectPanelSave = z.object({
  /** Accounts are made for this panel's members, and Connect shows in its dashboards. */
  enabled: z.boolean(),
  /**
   * `notice`: adults are listed after a notice and the days to say no. `join`: only after they press Join. A panel with
   * health data is always `join`; the API refuses anything else.
   */
  listing: z.enum(['join', 'notice']),
  /** The addresses of the panel's site that may show Connect inside their page. */
  origins: z.array(WebAddress).min(1).max(10),
  notice: ConnectNotice,
  /** The owner confirms that the panel's published privacy page describes Connect. Needed to switch a panel on. */
  privacyPageUpdated: z.boolean(),
  /** Left out: it stays as it is. */
  news: ConnectPanelNews.optional(),
  reason: Reason,
});
export type ConnectPanelSave = z.infer<typeof ConnectPanelSave>;

export const ConnectReasonBody = z.object({ reason: Reason });
export const ConnectRunBody = z.object({ kind: z.enum(['dry_run', 'provision']), reason: Reason });
export type ConnectRunBody = z.infer<typeof ConnectRunBody>;
export const ConnectAutoBody = z.object({ on: z.boolean(), reason: Reason });

export const CONNECT_ACCOUNT_STATES = [
  'listed',
  'waiting',
  'left',
  'teen',
  'guardian',
  'suspended',
  'off',
] as const;
export type ConnectAccountState = (typeof CONNECT_ACCOUNT_STATES)[number];

export const ConnectPeopleQuery = z.object({
  show: z.enum(['all', 'failed', 'held', 'pending', ...CONNECT_ACCOUNT_STATES]).default('all'),
  /** A member's id on a panel, or MADP's person id. */
  q: z.string().trim().max(128).default(''),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});
export type ConnectPeopleQuery = z.infer<typeof ConnectPeopleQuery>;

export interface ConnectPersonRow {
  personId: string;
  /** pending: not sent yet · done · failed: tried again by itself · held: MADP can't tell the age or segment yet. */
  sync: 'pending' | 'done' | 'failed' | 'held';
  state: ConnectAccountState | null;
  accounts: { panel: PanelCode; memberId: string }[];
  segments: string[];
  problem: string | null;
  attempts: number;
  syncedAt: string | null;
}
export interface ConnectPeoplePage {
  total: number;
  page: number;
  pageSize: number;
  items: ConnectPersonRow[];
}

export interface ConnectRunView {
  id: string;
  kind: 'dry_run' | 'provision';
  status: 'running' | 'succeeded' | 'failed';
  /** People looked at and what happened to them (or would, in a dry run). */
  counts: {
    total: number;
    created: number;
    updated: number;
    unchanged: number;
    failed: number;
    held: number;
  };
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
  startedBy: string | null;
}

export interface ConnectPanelView {
  panel: PanelCode;
  name: string;
  sensitive: boolean;
  /** Its backend knows Connect (Panel API Contract 1.20.0, admin.connect). */
  supported: boolean;
  enabled: boolean;
  listing: 'join' | 'notice';
  origins: string[];
  notice: ConnectNotice;
  privacyPageUpdated: boolean;
  news: ConnectPanelNews;
  /** Its backend can tell members about new surveys and profiles (Panel API Contract 1.22.0). */
  newsSupported: boolean;
  keySet: boolean;
  /** People with an account on this panel. */
  people: number;
  /** What members answered there, as last read. */
  noticed: number;
  optedOut: number;
  readAt: string | null;
  problem: string | null;
}

export interface ConnectOverview {
  connection: {
    baseUrl: string | null;
    keySet: boolean;
    nameStyle: 'initial' | 'full';
    /** Whether SampConnect answered just now, and why not. */
    reachable: boolean;
    problem: string | null;
  };
  dataMode: 'demo' | 'live';
  auto: boolean;
  /** Members who opened SampConnect just now and have no account yet. */
  atDoor: number;
  /** People who may have an account: on an enabled panel and segment. */
  eligible: number;
  provisioned: number;
  /** One person on several panels, with one account. */
  matched: number;
  /** Possible duplicates that wait for a decision on the Identity screen. */
  duplicates: number;
  pending: number;
  held: number;
  failed: number;
  states: Record<ConnectAccountState, number>;
  panels: ConnectPanelView[];
  segments: {
    key: string;
    label: string;
    enabled: boolean;
    sectionsOff: ConnectSection[];
    people: number;
  }[];
  rules: ConnectRules | null;
  /** null: SampConnect is not reachable, or its version has no LIVE NOW yet. */
  live: ConnectLive | null;
  runs: ConnectRunView[];
}

export const ConnectReportAction = z.object({
  action: z.enum(['dismiss', 'remove_content', 'suspend_user']),
  note: z.string().trim().min(3).max(500),
});
export type ConnectReportAction = z.infer<typeof ConnectReportAction>;
export interface ConnectReport {
  reportId: string;
  targetType: string;
  reason: string;
  details: string;
  status: 'open' | 'actioned' | 'dismissed';
  reporter: { displayName: string } | null;
  subject: { displayName: string } | null;
  /** MADP's id of the person it is about. */
  subjectPersonId: string | null;
  /** The text as it was when it was reported. */
  snapshot: string;
  targetState: 'active' | 'removed' | 'suspended';
  alsoReported: number;
  createdAt: string;
  resolution: { action: string; note: string; by: string; at: string } | null;
  /** Held by SampConnect's own check, not reported by a person. */
  automatic: boolean;
  /** The photo or video of a reported status; MADP shows it at `/connect/reports/:id/media`. */
  media: { mimeType: string } | null;
  /** How many other things of this person were taken down before. */
  removedBefore: number;
}
export interface ConnectReportQueue {
  reports: ConnectReport[];
  counts: Record<string, number>;
}
export interface ConnectAuditPage {
  items: {
    id: string;
    at: string;
    action: string;
    by: string | null;
    target: { type: string; id: string } | null;
    detail: Record<string, unknown>;
  }[];
  next: string | null;
}
/** How many accounts were used in the last 24 hours, 7 days and 30 days. */
export interface ConnectActiveCount {
  accounts: number;
  day: number;
  week: number;
  month: number;
}
/** Totals only, never about one person. */
export interface ConnectAnalytics {
  days: { day: string; opened: number; connections: number; messages: number }[];
  totals: {
    listed: number;
    connections: number;
    pendingRequests: number;
    messages: number;
    openReports: number;
  };
  /** Somebody on two panels has one account and counts once in `all`. Missing from an older SampConnect. */
  activity?: {
    at: string;
    all: ConnectActiveCount;
    panels: (ConnectActiveCount & { panel: string; name: string })[];
    /** Accounts that never opened SampConnect. */
    never: number;
    states: Record<ConnectAccountState, number>;
    /** Deleted by the member; no longer part of any number above. */
    deleted: number;
  };
}

// ---- complaints to the Grievance Officer, sent in SampConnect and answered from MADP ----
export const CONNECT_GRIEVANCE_KINDS = {
  person: 'A person or their behaviour',
  content: 'Something that was shown',
  privacy: 'Privacy or data',
  account: 'The account',
  other: 'Something else',
} as const;
/** The number the member is told: SC-2026-000042. */
export const ConnectTicket = z.string().regex(/^SC-\d{4}-\d{6,9}$/, 'a ticket number');
export const ConnectGrievanceList = z.object({
  state: z.enum(['open', 'overdue', 'resolved', 'all']).default('open'),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type ConnectGrievanceList = z.infer<typeof ConnectGrievanceList>;
export const ConnectGrievanceAnswer = z.object({
  /** The same id twice is one answer. */
  clientId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  text: z.string().trim().min(1, 'Write an answer').max(3000),
  resolve: z.boolean().default(false),
});
export type ConnectGrievanceAnswer = z.infer<typeof ConnectGrievanceAnswer>;
export interface ConnectGrievance {
  ticket: string;
  /** MADP's code of the panel, and the member's id there. */
  panel: PanelCode;
  memberId: string;
  displayName: string;
  kind: keyof typeof CONNECT_GRIEVANCE_KINDS;
  text: string;
  state: 'new' | 'acknowledged' | 'resolved';
  createdAt: string;
  /** The first answer is due by then, the solution by `dueAt`. */
  ackDueAt: string;
  dueAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  overdue: boolean;
  /** `by` is for MADP only; the member sees "Grievance Officer". */
  replies: { text: string; at: string; by: string }[];
}
export interface ConnectGrievancePage {
  items: ConnectGrievance[];
  total: number;
  page: number;
  limit: number;
  counts: { open: number; overdue: number; resolved: number };
}

// ---- the support chat every member has in SampConnect ("T2O Support Team"), answered from MADP ----
/** `<panel>:<member id on the panel>`, the panel written as SampConnect writes it. */
export const ConnectSupportId = z.string().regex(/^[a-z][a-z0-9-]{1,23}:[^\s/?#]{1,128}$/, 'a chat id');
export const ConnectSupportList = z.object({
  /** `waiting`: the member wrote last and nobody has answered. */
  state: z.enum(['waiting', 'late', 'open', 'closed', 'all']).default('waiting'),
  /** `me`: the chats given to this admin; `none`: the ones nobody takes care of. */
  who: z.enum(['all', 'me', 'none']).default('all'),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type ConnectSupportList = z.infer<typeof ConnectSupportList>;
const ConnectClientId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
export const ConnectSupportFileId = z.string().regex(/^[A-Za-z0-9-]{8,64}$/);
export const ConnectSupportReply = z
  .object({
    /** The same id twice is one message, so a double click never answers twice. */
    clientId: ConnectClientId,
    text: z.string().trim().max(2000).default(''),
    /** A file added to this chat a moment ago. */
    fileId: ConnectSupportFileId.optional(),
    close: z.boolean().default(false),
  })
  .refine((m) => m.text || m.fileId, 'Write an answer or add a file');
export type ConnectSupportReply = z.infer<typeof ConnectSupportReply>;
/** `closed` is called Resolved on the screens. `assignedTo` is an admin's id, or null for nobody. */
export const ConnectSupportState = z
  .object({ state: z.enum(['open', 'closed']), assignedTo: z.uuid().nullable() })
  .partial()
  .refine((p) => p.state || p.assignedTo !== undefined, 'Nothing to change');
export type ConnectSupportState = z.infer<typeof ConnectSupportState>;
export const ConnectSupportReaction = z.object({
  emoji: z
    .string()
    .min(1)
    .max(16)
    .regex(/\p{Extended_Pictographic}/u)
    .nullable(),
});
export const ConnectSupportVote = z.object({ options: z.array(z.number().int().min(0).max(5)).max(6) });
/** The most a file in a support chat can be, in both directions. */
export const CONNECT_SUPPORT_FILE_BYTES = 1_048_576;
export const CONNECT_SUPPORT_FILE_KINDS = '.png,.jpg,.jpeg,.webp,.pdf,.txt,.csv,.doc,.docx,.xls,.xlsx';
export const ConnectFileName = z.string().trim().min(1).max(200);

export interface ConnectSupportFile {
  fileId: string;
  name: string;
  size: number;
  mimeType: string;
}
export interface ConnectSupportChat {
  chatId: string;
  /** MADP's code of the panel. */
  panel: PanelCode;
  /** The member's id on that panel. */
  memberId: string;
  displayName: string;
  state: 'open' | 'closed';
  waiting: boolean;
  unread: number;
  last: { from: 'member' | 'team'; text: string; at: string } | null;
  /** Since when the member waits, and whether that is more than a day. */
  waitingSince: string | null;
  late: boolean;
  assignedTo: ConnectSupportAdmin | null;
}
export interface ConnectSupportAdmin {
  id: string;
  name: string;
}
export interface ConnectSupportPage {
  items: ConnectSupportChat[];
  total: number;
  page: number;
  limit: number;
  counts: { waiting: number; late: number; open: number; closed: number };
}
export interface ConnectSupportThread extends ConnectSupportChat {
  messages: {
    messageId: string;
    from: 'member' | 'team';
    /** Who of the team wrote it: for MADP only, the member sees the team's name. */
    by: string | null;
    text: string;
    /** The message in words, also when it is a sticker, a greeting card or a poll. */
    line: string;
    file: ConnectSupportFile | null;
    at: string;
    poll?: { question: string; options: string[]; multiple: boolean; chosen: number[] };
    link?: { url: string; label: string };
    replyTo?: { messageId: string; from: 'member' | 'team'; text: string };
    reactions?: { member?: string; team?: string };
  }[];
  before: string | null;
  seenAt: string | null;
  /** Who can take care of this chat: admins who may answer on its panel. */
  team: ConnectSupportAdmin[];
  me: string;
}

// ---- one message to all members of a panel, in the chat each of them has with the support team ----
const BroadcastPanels = z
  .array(PanelCode)
  .min(1, 'Pick at least one panel')
  .max(20)
  .transform((p) => [...new Set(p)]);
export const ConnectBroadcastAudience = z.object({ panels: BroadcastPanels });
export const ConnectBroadcastSend = z
  .object({
    clientId: ConnectClientId,
    panels: BroadcastPanels,
    text: z.string().trim().max(2000).default(''),
    fileId: ConnectSupportFileId.optional(),
    link: z
      .object({
        url: z.url({ protocol: /^https$/, message: 'The link must start with https://' }).max(500),
        label: z.string().trim().min(1).max(40).default('Open'),
      })
      .optional(),
  })
  .refine((m) => m.text || m.fileId, 'Write a message or add a file');
export type ConnectBroadcastSend = z.infer<typeof ConnectBroadcastSend>;
export const ConnectBroadcastId = z.string().regex(/^[A-Za-z0-9-]{8,64}$/);
export const ConnectBroadcastList = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export interface ConnectBroadcast {
  broadcastId: string;
  panels: PanelCode[];
  text: string;
  file: ConnectSupportFile | null;
  link: { url: string; label: string } | null;
  status: 'sending' | 'sent' | 'withdrawing' | 'withdrawn';
  /** Members it was meant for, and members who have it by now. */
  total: number;
  reached: number;
  by: string;
  at: string;
  finishedAt: string | null;
  withdrawnAt: string | null;
  /** It went only to panels this admin works on, so they may take it back. */
  mine: boolean;
}
export interface ConnectBroadcastPage {
  items: ConnectBroadcast[];
  total: number;
  page: number;
  limit: number;
}
export interface ConnectBroadcastReach {
  total: number;
  panels: Partial<Record<PanelCode, number>>;
}

/** What a panel's backend answers on `admin/connect/members` (contract 1.20.0). */
export const PanelConnectMembers = z.object({
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
  items: z.array(
    z.object({
      id: z.string().min(1).max(128),
      noticeAt: z.iso.datetime().nullable(),
      optedOutAt: z.iso.datetime().nullable(),
      /** When a teen last had their parent asked. A panel before 1.23.0 does not send it. */
      askedAt: z.iso.datetime().nullish(),
      guardianConsentAt: z.iso.datetime().nullable(),
      guardianDeclinedAt: z.iso.datetime().nullable(),
      /** When the parent chose SampConnect for themselves. A panel before 1.26.0 does not send it. */
      parentJoinAt: z.iso.datetime().nullish(),
      changedAt: z.iso.datetime(),
    }),
  ),
});
export type PanelConnectMembers = z.infer<typeof PanelConnectMembers>;

// ---- profiles: attributes, status badges and checked titles --------------------------------------------------------

/** Who somebody is on SampConnect ("Sales Executive", "Cardiologist"). The person picks; MADP keeps the list. */
export const CONNECT_ATTRIBUTE_GROUPS = {
  consumer: 'Everyday life',
  professional: 'Work and business',
  healthcare: 'Healthcare professionals',
  caregiver: 'Caregivers',
  patient: 'Living with a condition',
} as const;
export type ConnectAttributeGroup = keyof typeof CONNECT_ATTRIBUTE_GROUPS;
const attributeGroups = Object.keys(CONNECT_ATTRIBUTE_GROUPS) as [ConnectAttributeGroup];
export const CONNECT_BADGE_COLORS = {
  green: 'Green',
  blue: 'Blue',
  violet: 'Violet',
  pink: 'Pink',
  orange: 'Orange',
  red: 'Red',
  slate: 'Grey',
  gold: 'Gold',
} as const;
export type ConnectBadgeColor = keyof typeof CONNECT_BADGE_COLORS;
const badgeColors = Object.keys(CONNECT_BADGE_COLORS) as [ConnectBadgeColor];
/** What a badge counts as in search and for job news. */
export const CONNECT_BADGE_MEANINGS = {
  open_to_work: 'Open to work',
  freelance: 'Freelance',
  part_time: 'Part-time',
  full_time: 'Full-time',
  consulting: 'Consulting',
  hiring: 'Hiring',
  collaboration: 'Collaboration',
  partnership: 'Partnership',
  networking: 'Networking',
  internship: 'Internship',
  offering_internship: 'Offers an internship',
  none: 'Nothing special',
} as const;
export type ConnectBadgeMeaning = keyof typeof CONNECT_BADGE_MEANINGS;
const badgeMeanings = Object.keys(CONNECT_BADGE_MEANINGS) as [ConnectBadgeMeaning];

export const ConnectOptionId = z
  .string()
  .min(2)
  .max(60)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
/** The id a new one gets from its name. */
export const connectOptionId = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-|-$/g, '');
const plain = (max: number) =>
  z
    .string()
    .trim()
    .min(2)
    .max(max)
    .regex(/^[^<>@]*$/, 'Leave out < > and @');

export const ConnectAttributeSave = z.strictObject({
  label: plain(60),
  group: z.enum(attributeGroups),
  /** A title somebody needs proof for: "Self-declared" stands beside it until it is checked. */
  credential: z.boolean(),
  active: z.boolean(),
  /** Other words people search for. */
  words: z.array(z.string().trim().min(1).max(40)).max(12),
  /** The name is new: refused when the id is taken. */
  add: z.boolean().default(false),
  reason: Reason,
});
export type ConnectAttributeSave = z.input<typeof ConnectAttributeSave>;
export const ConnectBadgeSave = z.strictObject({
  label: plain(40),
  color: z.enum(badgeColors),
  meanings: z.array(z.enum(badgeMeanings)).max(4),
  active: z.boolean(),
  add: z.boolean().default(false),
  reason: Reason,
});
export type ConnectBadgeSave = z.input<typeof ConnectBadgeSave>;
/** What people can narrow the Network down by, in SampConnect's order. */
export const CONNECT_PEOPLE_FILTERS = {
  attributes: 'Attribute or role',
  status: 'Status (hiring, open to work…)',
  countries: 'Country',
  regions: 'State',
  cities: 'City',
  titles: 'Job title',
  departments: 'Department',
  industries: 'Industry',
  sectors: 'Sector',
  professions: 'Healthcare profession',
  specialities: 'Speciality',
  experience: 'Experience',
  skills: 'Skill or interest',
  languages: 'Language',
  school: 'School',
  company: 'Company (SampConnect app only)',
  verified: 'Checked titles only',
} as const;
export type ConnectPeopleFilter = keyof typeof CONNECT_PEOPLE_FILTERS;
const peopleFilters = Object.keys(CONNECT_PEOPLE_FILTERS) as [ConnectPeopleFilter];

export const ConnectProfileSwitches = z.strictObject({
  badgesOn: z.boolean().optional(),
  customBadges: z.boolean().optional(),
  verificationOn: z.boolean().optional(),
  /** The tabs and the filters of the Network. */
  segments: z.array(z.enum(attributeGroups)).optional(),
  peopleFilters: z.array(z.enum(peopleFilters)).optional(),
  reason: Reason,
});
export type ConnectProfileSwitches = z.infer<typeof ConnectProfileSwitches>;

export interface ConnectAttribute {
  id: string;
  label: string;
  group: ConnectAttributeGroup;
  credential: boolean;
  active: boolean;
  words: string[];
}
export interface ConnectBadgeOption {
  id: string;
  label: string;
  meanings: ConnectBadgeMeaning[];
  color: ConnectBadgeColor;
  active: boolean;
}
export interface ConnectProfileOptions {
  attributes: ConnectAttribute[];
  badges: ConnectBadgeOption[];
  badgesOn: boolean;
  customBadges: boolean;
  verificationOn: boolean;
  segments: ConnectAttributeGroup[];
  peopleFilters: ConnectPeopleFilter[];
}

/** Somebody asks to have a title checked; `note` is what they wrote about it. */
export interface ConnectTitleCheck {
  id: string;
  displayName: string;
  label: string;
  note: string;
  askedAt: string;
  state: 'waiting' | 'verified' | 'refused';
  decidedAt: string | null;
  decidedBy: string | null;
  answer: string | null;
}
export const ConnectTitleCheckId = z.string().regex(/^[a-f0-9]{24}:[a-z0-9-]{2,60}$/);
export const ConnectTitleDecision = z.strictObject({
  verified: z.boolean(),
  /** The member reads this. */
  note: z.string().trim().max(300).optional(),
  reason: Reason,
});
export type ConnectTitleDecision = z.infer<typeof ConnectTitleDecision>;

/** What a job can be, as SampConnect names it (its `packages/contracts/src/jobs.ts`). */
export const CONNECT_JOB_CATEGORIES = {
  it: 'IT and software',
  research: 'Market research',
  business: 'Business development',
  sales: 'Sales and marketing',
  finance: 'Finance and accounting',
  hr: 'Human resources',
  operations: 'Operations',
  support: 'Customer support',
  design: 'Design and creative',
  health: 'Healthcare',
  data: 'Data and analytics',
  engineering: 'Engineering',
  education: 'Education',
  other: 'Other work',
} as const;
export const CONNECT_JOB_TYPES = {
  full_time: 'Full-time',
  part_time: 'Part-time',
  contract: 'Contract',
  freelance: 'Freelance',
  internship: 'Internship',
  temporary: 'Temporary',
} as const;
export const CONNECT_JOB_EXPERIENCE = {
  fresher: 'Fresher',
  under_1: 'Less than 1 year',
  '1_3': '1 to 3 years',
  '3_5': '3 to 5 years',
  '5_8': '5 to 8 years',
  '8_12': '8 to 12 years',
  '12_plus': 'More than 12 years',
} as const;
export const CONNECT_JOB_REVIEW = {
  none: 'None',
  marked: 'Jobs a rule marks',
  all: 'Every new job',
} as const;
/** Why a job waits for the team. Plain rules, the same for everybody. */
export const CONNECT_JOB_MARKS = {
  money: 'Asks applicants for money',
  papers: 'Asks for bank details, passwords or identity papers',
  same: 'The same job is already online',
  pay: 'The pay is far above what is usual',
  reports: 'Members reported it',
} as const;
const oneOf = <T extends string>(o: Record<T, unknown>) => z.enum(Object.keys(o) as [T, ...T[]]);
/** Never all of them: then nobody could post. */
const off = <T extends string>(o: Record<T, unknown>) => z.array(oneOf(o)).max(Object.keys(o).length - 1);

/** Jobs in SampConnect: the switches and limits, as SampConnect keeps them. Nobody uploads a CV or a file. */
export const ConnectJobSettings = z.strictObject({
  enabled: z.boolean(),
  posting: z.boolean(),
  discovery: z.boolean(),
  applications: z.boolean(),
  comments: z.boolean(),
  questions: z.boolean(),
  alerts: z.boolean(),
  /** Which new jobs the team sees before members do. */
  review: oneOf(CONNECT_JOB_REVIEW),
  postsPerDay: z.number().int().min(1).max(50),
  openJobs: z.number().int().min(1).max(500),
  applicationsPerDay: z.number().int().min(1).max(200),
  commentsPerHour: z.number().int().min(1).max(200),
  alertsPerDay: z.number().int().min(1).max(20),
  /** Applications go so many days after the job ended; 0: they stay. */
  keepDays: z.number().int().min(0).max(3650),
  /** What nobody can choose for a new job. */
  offCategories: off(CONNECT_JOB_CATEGORIES),
  offTypes: off(CONNECT_JOB_TYPES),
  offExperience: off(CONNECT_JOB_EXPERIENCE),
  offCurrencies: z
    .array(z.string().regex(/^[A-Z]{3}$/, 'Use the 3 letters of the currency, such as USD'))
    .max(100),
});
export type ConnectJobSettings = z.infer<typeof ConnectJobSettings>;
export const ConnectJobSettingsSave = ConnectJobSettings.partial().extend({ reason: Reason });
export type ConnectJobSettingsSave = z.infer<typeof ConnectJobSettingsSave>;

export const CONNECT_JOB_LISTS = {
  open: 'Open',
  review: 'To check',
  reported: 'Reported',
  closed: 'Closed',
  removed: 'Taken down',
} as const;
export type ConnectJobList = keyof typeof CONNECT_JOB_LISTS;
export const ConnectJobsQuery = z.object({
  q: z.string().trim().max(80).default(''),
  status: z.enum(Object.keys(CONNECT_JOB_LISTS) as [ConnectJobList, ...ConnectJobList[]]).default('open'),
  page: z.coerce.number().int().min(1).max(500).default(1),
});
export type ConnectJobsQuery = z.output<typeof ConnectJobsQuery>;
export const ConnectJobId = z.string().regex(/^[\w-]{1,64}$/);
export const ConnectJobAct = z.strictObject({ reason: Reason });
/** Featured on a job, the verified tick on a company. */
export const ConnectJobMarkSet = z.strictObject({ on: z.boolean(), reason: Reason });
export const ConnectJobCompaniesQuery = z.object({
  q: z.string().trim().max(80).default(''),
  verified: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
});
export type ConnectJobCompaniesQuery = z.output<typeof ConnectJobCompaniesQuery>;
/** A company members post jobs for. Its tick is given by hand only. */
export interface ConnectJobCompany {
  companyId: string;
  name: string;
  website: string;
  addedBy: string;
  openJobs: number;
  verified: boolean;
  createdAt: string;
}
export interface ConnectJobCompaniesPage {
  items: ConnectJobCompany[];
  total: number;
}

/** A job as the team sees it: who posted it and how many answered, never who applied or what they wrote. */
export interface ConnectJob {
  jobId: string;
  title: string;
  company: string;
  place: string;
  postedBy: string;
  status: 'open' | 'review' | 'paused' | 'closed' | 'expired' | 'archived' | 'removed';
  postedAt: string;
  deadline: string;
  applications: number;
  comments: number;
  reports: number;
  removedReason: string | null;
  marks: (keyof typeof CONNECT_JOB_MARKS)[];
  featured: boolean;
  /** Its company has the tick. */
  verified: boolean;
}
export interface ConnectJobsPage {
  items: ConnectJob[];
  total: number;
  counts: Record<ConnectJobList, number>;
}
