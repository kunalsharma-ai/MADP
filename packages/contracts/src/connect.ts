import { z } from 'zod';
import { PanelCode } from './panels.js';

/**
 * Connect (SampConnect) inside the panels' dashboards, run from MADP (approved by Kunal on 28 Dec 2026).
 *
 * Panel members are in SampConnect's one Network together with its workspaces and personal accounts, but without a
 * sign-up or admins of their own: MADP makes their accounts, one per person, and holds every setting. The shapes below follow SampConnect's `packages/contracts/src/panel-network.ts` and
 * `panel-content.ts`; its docs are in `docs/panel-network.md` there.
 */

/** The 16 sections, in menu order. The names are fixed. */
export const CONNECT_SECTIONS = {
  'my-space': 'My Space',
  'my-calendar': 'My Calendar',
  'my-journey': 'My Journey',
  live: 'Live',
  vibe: 'Vibe',
  'streaks-rewards': 'Streaks & Rewards',
  'avatar-studio': 'Avatar Studio',
  publish: 'Publish',
  celebration: 'Celebration',
  insights: 'Insights',
  communities: 'Communities',
  games: 'Games',
  'brain-arena': 'Brain Arena',
  'learning-hub': 'Learning Hub',
  network: 'Network',
  messages: 'Messages',
} as const;
export type ConnectSection = keyof typeof CONNECT_SECTIONS;
export const ConnectSection = z.enum(Object.keys(CONNECT_SECTIONS) as [ConnectSection, ...ConnectSection[]]);
/** The most a teen can ever get; SampConnect refuses anything else on its side too. */
export const TEEN_CONNECT_SECTIONS = ['games', 'publish'] as const satisfies readonly ConnectSection[];
/** No attachment over 1 MB. The limit can be lowered, never raised. */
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
const Id = z.string().regex(/^[a-f0-9]{24}$/i, 'an id');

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
  sectionsOff: z.array(ConnectSection).max(16),
  teenSections: z.array(z.enum(TEEN_CONNECT_SECTIONS)).max(2),
  connectionRequests: z.boolean(),
  messaging: z.boolean(),
  attachments: z.boolean(),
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

/** Whole segments (Consumer, HCP, Teen…) in or out, and sections hidden for one segment. */
export const ConnectSegmentSave = z.object({
  enabled: z.boolean(),
  sectionsOff: z.array(ConnectSection).max(16),
  reason: Reason,
});
export type ConnectSegmentSave = z.infer<typeof ConnectSegmentSave>;

/** The words of the notice members see before they are listed, with "No thanks" beside it. */
export const ConnectNotice = z.object({
  title: z.string().trim().min(3).max(80),
  message: z.string().trim().min(20).max(600),
});
export type ConnectNotice = z.infer<typeof ConnectNotice>;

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
  /** The panel may e-mail a parent when a teen asks for their yes. Off until the owner agrees to these mails. */
  guardianMails: z.boolean(),
  /** The owner confirms that the panel's published privacy page describes Connect. Needed to switch a panel on. */
  privacyPageUpdated: z.boolean(),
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
  audience: 'adult' | 'teen';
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
  guardianMails: boolean;
  privacyPageUpdated: boolean;
  keySet: boolean;
  /** People with an account on this panel. */
  people: number;
  /** What members answered there, as last read. */
  noticed: number;
  optedOut: number;
  guardianYes: number;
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
    minors: boolean;
    enabled: boolean;
    sectionsOff: ConnectSection[];
    people: number;
  }[];
  rules: ConnectRules | null;
  runs: ConnectRunView[];
}

/** Official content. Members read, react, vote and save. */
export const ConnectPlace = z.enum(['publish', 'vibe', 'community']);
const PostBase = z.object({
  title: z.string().trim().max(120),
  body: z.string().trim().max(4000),
  mediaIds: z.array(Id).max(6),
  options: z.array(z.string().trim().min(1).max(80)).max(6),
  audience: z.object({
    adults: z.boolean(),
    teens: z.boolean(),
    /** MADP segments; empty: everyone. SampConnect only ever sees neutral codes for them. */
    segments: z.array(z.string().max(40)).max(20),
  }),
  publishAt: z.iso.datetime().nullable(),
  pinned: z.boolean(),
});
export const ConnectPostCreate = PostBase.extend({
  place: ConnectPlace,
  communityId: Id.nullable(),
  status: z.enum(['draft', 'published']),
});
export type ConnectPostCreate = z.infer<typeof ConnectPostCreate>;
export const ConnectPostUpdate = PostBase.extend({ status: z.enum(['draft', 'published', 'removed']) })
  .partial()
  .strict();
export type ConnectPostUpdate = z.infer<typeof ConnectPostUpdate>;
export interface ConnectPostView {
  postId: string;
  place: 'publish' | 'vibe' | 'community';
  communityId: string | null;
  title: string;
  body: string;
  media: { mediaId: string; url: string; kind: 'image' | 'video' }[];
  pinned: boolean;
  publishedAt: string;
  reactions: Record<string, number>;
  options: { id: number; text: string; votes: number | null }[];
  status: 'draft' | 'scheduled' | 'published' | 'removed';
  publishAt: string | null;
  audience: { adults: boolean; teens: boolean; segments: string[] };
  saves: number;
  createdBy: string;
  updatedAt: string;
}

export const ConnectCommunitySave = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(500),
  emoji: z.string().trim().min(1).max(8),
  segments: z.array(z.string().max(40)).max(20),
  open: z.boolean(),
});
export type ConnectCommunitySave = z.infer<typeof ConnectCommunitySave>;
export interface ConnectCommunityView {
  communityId: string;
  name: string;
  description: string;
  emoji: string;
  segments: string[];
  open: boolean;
  members: number;
  createdAt: string;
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
/** Totals only, never about one person. */
export interface ConnectAnalytics {
  days: { day: string; opened: number; connections: number; messages: number; reactions: number }[];
  totals: {
    listed: number;
    connections: number;
    pendingRequests: number;
    messages: number;
    posts: number;
    communities: number;
    openReports: number;
  };
}

// ---- the support chat every member has in SampConnect ("T2O Support Team"), answered from MADP ----
/** `<panel>:<member id on the panel>`, the panel written as SampConnect writes it. */
export const ConnectSupportId = z.string().regex(/^[a-z][a-z0-9-]{1,23}:[^\s/?#]{1,128}$/, 'a chat id');
export const ConnectSupportList = z.object({
  /** `waiting`: the member wrote last and nobody has answered. */
  state: z.enum(['waiting', 'open', 'closed', 'all']).default('waiting'),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type ConnectSupportList = z.infer<typeof ConnectSupportList>;
export const ConnectSupportReply = z.object({
  /** The same id twice is one message, so a double click never answers twice. */
  clientId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  text: z.string().trim().min(1, 'Write an answer').max(2000),
  close: z.boolean().default(false),
});
export type ConnectSupportReply = z.infer<typeof ConnectSupportReply>;
export const ConnectSupportState = z.object({ state: z.enum(['open', 'closed']) });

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
  audience: 'adult' | 'teen';
  state: 'open' | 'closed';
  waiting: boolean;
  unread: number;
  last: { from: 'member' | 'team'; text: string; at: string } | null;
}
export interface ConnectSupportPage {
  items: ConnectSupportChat[];
  total: number;
  page: number;
  limit: number;
  counts: { waiting: number; open: number; closed: number };
}
export interface ConnectSupportThread extends ConnectSupportChat {
  messages: {
    messageId: string;
    from: 'member' | 'team';
    /** Who of the team wrote it: for MADP only, the member sees the team's name. */
    by: string | null;
    text: string;
    file: ConnectSupportFile | null;
    at: string;
  }[];
  before: string | null;
  seenAt: string | null;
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
      guardianConsentAt: z.iso.datetime().nullable(),
      guardianDeclinedAt: z.iso.datetime().nullable(),
      changedAt: z.iso.datetime(),
    }),
  ),
});
export type PanelConnectMembers = z.infer<typeof PanelConnectMembers>;
