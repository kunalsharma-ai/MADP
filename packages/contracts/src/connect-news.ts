import { z } from 'zod';

/**
 * Daily News in SampConnect, run from here (asked by Kunal on 30 Dec 2026): stories our own team writes, and the free
 * sources the other stories come from. Only our own stories are saved, in SampConnect. The shapes follow SampConnect's
 * `packages/contracts/src/learning-own-news.ts`; its docs are in `docs/learning-hub.md` there (News → From our team).
 */
export const CnId = z.string().regex(/^[a-f0-9]{24}$/);
/** A publisher's story, or a source, by SampConnect's own id. */
export const CnRef = z.string().regex(/^[\w-]{1,80}$/);
const Country = z.string().regex(/^[A-Z]{2}$/);
const Lang = z.string().regex(/^[a-z]{2}(-[A-Z][a-z]{3})?$/);
const Cat = z.string().regex(/^[a-z]{2,30}$/);
const Https = z
  .string()
  .trim()
  .max(500)
  .regex(/^https:\/\/[^\s/]+\.[^\s]+$/, 'Give a full https:// address');

export const CN_PICTURE_BYTES = 900 * 1024;
export const CnPictureSize = z.strictObject({
  w: z.coerce.number().int().min(1).max(10_000),
  h: z.coerce.number().int().min(1).max(10_000),
});
export const CnStorySave = z.strictObject({
  title: z.string().trim().min(5, 'Write a headline').max(200),
  text: z.string().trim().max(10_000),
  link: z.union([z.literal(''), Https]).default(''),
  lang: Lang,
  cats: z.array(Cat).min(1, 'Choose a category').max(3),
  /** None = shown in every country. */
  countries: z.array(Country).max(10).default([]),
  breaking: z.boolean().default(false),
  pinned: z.boolean().default(false),
  picture: z
    .strictObject({
      id: CnId,
      alt: z.string().trim().max(300).default(''),
      credit: z.string().trim().max(200).default(''),
    })
    .nullable()
    .default(null),
  when: z.union([z.literal('draft'), z.literal('now'), z.iso.datetime()]),
});
export type CnStorySave = z.input<typeof CnStorySave>;
export const CnStoryChange = z.strictObject({ hidden: z.boolean(), pinned: z.boolean() }).partial();
export type CnStoryChange = z.infer<typeof CnStoryChange>;

export const CN_STATES = {
  published: 'Out now',
  scheduled: 'Scheduled',
  draft: 'Drafts',
  hidden: 'Hidden',
  ended: 'Over',
} as const;
export type CnState = keyof typeof CN_STATES;
export interface CnStory {
  id: string;
  state: CnState;
  title: string;
  text: string;
  link: string;
  lang: string;
  cats: string[];
  countries: string[];
  breaking: boolean;
  pinned: boolean;
  picture: { id: string; w: number; h: number; alt: string; credit: string } | null;
  at: string | null;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
}
export const CnStoriesQuery = z.object({
  state: z.enum(['all', 'published', 'scheduled', 'draft', 'hidden', 'ended']).default('all').catch('all'),
  q: z.string().trim().max(80).default('').catch(''),
  page: z.coerce.number().int().min(1).max(200).default(1).catch(1),
});
export type CnStoriesQuery = z.output<typeof CnStoriesQuery>;
export const CN_PAGE = 20;
export interface CnStoriesPage {
  items: CnStory[];
  total: number;
  counts: Record<CnState | 'all', number>;
}

/** One feed as SampConnect reads it. */
export interface CnSource {
  id: string;
  name: string;
  feed: string;
  home: string;
  lang: string;
  category: string;
  country: string | null;
  mostly: string | null;
  licence: string;
  terms: string;
  /** The day somebody read those terms. */
  checked: string | null;
  on: boolean;
  /** Added by us, so it can be taken away again. */
  own: boolean;
  /** Stories of this week. */
  items: number;
  lastOkAt: string | null;
  lastTryAt: string | null;
  fails: number;
  error: string;
}
export interface CnControl {
  on: boolean;
  running: boolean;
  lastRunAt: string | null;
  langs: string[];
  cats: { id: string; name: string }[];
  sources: CnSource[];
}
export const CnTry = z.strictObject({ feed: Https, lang: Lang, category: Cat });
export type CnTry = z.infer<typeof CnTry>;
export interface CnTried {
  n: number;
  dated: number;
  items: { title: string; text: string; publishedAt: string | null }[];
}
export const CnSourceAdd = z.strictObject({
  name: z.string().trim().min(2, 'Give it a name').max(80),
  feed: Https,
  home: Https,
  lang: Lang,
  category: Cat,
  country: Country.nullable().default(null),
  licence: z.string().trim().min(2, 'Say what its terms allow').max(120),
  terms: Https,
  /** Show its first lines, not only the headline. */
  summary: z.boolean().default(true),
  termsRead: z.literal(true, 'Read the terms of the publisher first'),
});
export type CnSourceAdd = z.input<typeof CnSourceAdd>;
export const CnSourceSwitch = z.strictObject({ on: z.boolean() });

/** A publisher's story as members see it now. It is in the memory of SampConnect's server and nowhere else. */
export interface CnItem {
  id: string;
  title: string;
  text: string;
  url: string;
  sourceName: string;
  lang: string;
  cats: string[];
  countries: string[];
  publishedAt: string;
  featured: boolean;
  hidden: boolean;
}
export const CnItemsQuery = z.object({
  q: z.string().trim().max(80).default('').catch(''),
  page: z.coerce.number().int().min(1).max(200).default(1).catch(1),
});
export type CnItemsQuery = z.output<typeof CnItemsQuery>;
export const CN_ITEMS_PAGE = 50;
export const CnItemChange = z.strictObject({ hidden: z.boolean(), featured: z.boolean() }).partial();
export type CnItemChange = z.infer<typeof CnItemChange>;
