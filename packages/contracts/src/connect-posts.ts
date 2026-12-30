import { z } from 'zod';

/**
 * Community Posts in SampConnect, written here and nowhere else (asked by Kunal on 30 Dec 2026). The shapes follow
 * SampConnect's `packages/contracts/src/community-posts.ts`; its docs are in `docs/community-posts.md` there.
 */
export const CP_ICONS = {
  users: 'People',
  'shopping-bag': 'Shopping',
  briefcase: 'Work',
  stethoscope: 'Medicine',
  'heart-handshake': 'Care',
  'heart-pulse': 'Health',
  megaphone: 'News',
  sparkles: 'New',
  gift: 'Gift',
  'graduation-cap': 'Study',
  globe: 'World',
  star: 'Star',
} as const;
export type CpIcon = keyof typeof CP_ICONS;
export const CP_COLORS = {
  blue: ['#2563EB', '#0E7490'],
  indigo: ['#4F46E5', '#7C3AED'],
  teal: ['#0F766E', '#047857'],
  rose: ['#BE185D', '#E11D48'],
  amber: ['#B45309', '#C2410C'],
  violet: ['#7C3AED', '#A21CAF'],
  green: ['#15803D', '#0F766E'],
  slate: ['#334155', '#475569'],
} as const;
export type CpColor = keyof typeof CP_COLORS;
const Icon = z.enum(Object.keys(CP_ICONS) as [CpIcon, ...CpIcon[]]);
const Color = z.enum(Object.keys(CP_COLORS) as [CpColor, ...CpColor[]]);
export const CpId = z.string().regex(/^[a-f0-9]{24}$/);
const Reason = z.string().trim().min(5, 'Say why, in a few words').max(500);

export interface CpCommunity {
  communityId: string;
  name: string;
  description: string;
  icon: CpIcon;
  color: CpColor;
  /** About health or care: nobody is put in it, only members who follow it hear about its posts. */
  careful: boolean;
  /** Keys of member types (segments) that hear about its posts without following it. */
  segments: string[];
  on: boolean;
  posts: number;
}
export const CpCommunitySave = z
  .strictObject({
    name: z.string().trim().min(2, 'Give it a name').max(40),
    description: z.string().trim().max(200).default(''),
    icon: Icon,
    color: Color,
    careful: z.boolean().default(false),
    segments: z.array(z.string().max(60)).max(20).default([]),
    on: z.boolean().default(true),
  })
  .refine((v) => !v.careful || !v.segments.length, {
    path: ['segments'],
    message: 'A community about health or care has no member types: members follow it themselves',
  });
export type CpCommunitySave = z.input<typeof CpCommunitySave>;
export const CpCommunityOrder = z.strictObject({ ids: z.array(CpId).min(1).max(100) });

export const CP_PIECE_BYTES = 900 * 1024;
export const CP_IMAGES_MAX = 10;
export const CP_LINKS_MAX = 3;
export const CP_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
export const CP_VIDEO_TYPES = ['video/mp4', 'video/webm'] as const;
export const CpMediaStart = z.strictObject({
  kind: z.enum(['image', 'video', 'poster']),
  mimeType: z.enum([...CP_IMAGE_TYPES, ...CP_VIDEO_TYPES]),
  size: z.number().int().min(1),
  width: z.number().int().min(1).max(20_000),
  height: z.number().int().min(1).max(20_000),
  seconds: z.number().min(0).max(36_000).nullable().default(null),
});
export type CpMediaStart = z.input<typeof CpMediaStart>;
export interface CpMedia {
  mediaId: string;
  kind: 'image' | 'video';
  mimeType: string;
  width: number;
  height: number;
  seconds: number | null;
  alt: string;
  posterId: string | null;
}

export const CP_STATES = {
  published: 'Published',
  scheduled: 'Scheduled',
  draft: 'Drafts',
  hidden: 'Hidden',
} as const;
export type CpState = keyof typeof CP_STATES;
export const CP_REACTIONS = {
  like: '👍',
  love: '❤️',
  celebrate: '🎉',
  clap: '👏',
  insightful: '💡',
  support: '🤝',
} as const;

export const CpPostSave = z.strictObject({
  format: z.enum(['post', 'reel']),
  everyone: z.boolean(),
  communityIds: z.array(CpId).max(100),
  title: z.string().trim().max(140),
  text: z.string().trim().max(5000),
  media: z
    .array(
      z.strictObject({
        mediaId: CpId,
        posterId: CpId.nullable().default(null),
        alt: z.string().trim().max(300).default(''),
      }),
    )
    .max(CP_IMAGES_MAX),
  links: z
    .array(
      z.strictObject({
        label: z.string().trim().max(60).default(''),
        url: z.string().trim().min(3, 'Add a web address').max(2000),
      }),
    )
    .max(CP_LINKS_MAX),
  pinned: z.boolean(),
  comments: z.boolean(),
  /** Tell members in the bell. */
  alert: z.boolean(),
  when: z.union([z.literal('draft'), z.literal('now'), z.iso.datetime()]),
  clientActionId: z.string().max(80).optional(),
});
export type CpPostSave = z.input<typeof CpPostSave>;
export const CpPostChange = z.strictObject({
  pinned: z.boolean().optional(),
  comments: z.boolean().optional(),
  hidden: z.boolean().optional(),
});
export type CpPostChange = z.infer<typeof CpPostChange>;
export const CpPostsDelete = z.strictObject({ ids: z.array(CpId).min(1).max(100) });
export const CpReach = z.strictObject({ everyone: z.boolean(), communityIds: z.array(CpId).max(100) });
export type CpReach = z.infer<typeof CpReach>;

export interface CpPost {
  postId: string;
  format: 'post' | 'reel';
  state: CpState;
  everyone: boolean;
  communityIds: string[];
  title: string;
  text: string;
  media: CpMedia[];
  links: { label: string; url: string }[];
  pinned: boolean;
  commentsOn: boolean;
  alert: boolean;
  publishAt: string | null;
  publishedAt: string | null;
  editedAt: string | null;
  createdAt: string;
  reactions: Partial<Record<keyof typeof CP_REACTIONS, number>>;
  comments: number;
  shares: number;
  views: number;
  saves: number;
  told: number;
  telling: boolean;
}
export const CpPostsQuery = z.object({
  state: z.enum(['all', 'published', 'scheduled', 'draft', 'hidden']).default('all'),
  community: CpId.optional().catch(undefined),
  q: z.string().trim().max(80).default(''),
  sort: z.enum(['newest', 'oldest']).default('newest'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
export type CpPostsQuery = z.output<typeof CpPostsQuery>;
export interface CpPostsPage {
  items: CpPost[];
  total: number;
  pages: number;
  counts: Record<CpState | 'all', number>;
}
export interface CpComment {
  commentId: string;
  name: string;
  text: string;
  at: string;
}
export interface CpCommentsPage {
  items: CpComment[];
  next: string | null;
}

export const CpSettings = z.strictObject({
  enabled: z.boolean(),
  reactions: z.boolean(),
  comments: z.boolean(),
  sharing: z.boolean(),
  alerts: z.boolean(),
  imageMaxMb: z.number().int().min(1).max(20),
  videoMaxMb: z.number().int().min(5).max(500),
  reelMaxSeconds: z.number().int().min(10).max(180),
  commentsPerHour: z.number().int().min(1).max(200),
  sharesPerDay: z.number().int().min(1).max(200),
});
export type CpSettings = z.infer<typeof CpSettings>;
export const CpSettingsSave = CpSettings.partial().extend({ reason: Reason });
export type CpSettingsSave = z.infer<typeof CpSettingsSave>;
