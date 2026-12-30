import { z } from 'zod';
import { BENEFIT_ARTS, type BenefitArt } from './benefit-art.js';

/**
 * Rewards & Benefits of SampConnect, run from MADP (Kunal, 30 Dec 2026): what members can use their SampConnect points
 * for. Not the reward catalogue of the panels (loyalty.ts), whose points come from surveys; the two never mix.
 *
 * SampConnect keeps the points, the stock and the codes and decides every draw; MADP is the only place anything of it is
 * set. The shapes follow SampConnect's `packages/contracts/src/benefits.ts` (its docs/rewards-benefits.md): change both.
 */

const plain = (max: number, min = 0) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters`)
    .refine((v) => v.length >= min, 'Fill this in')
    // eslint-disable-next-line no-control-regex
    .refine((v) => !/[\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/.test(v), {
      message: 'Use plain text',
    });
const Id = z.string().regex(/^[a-f0-9]{24}$/);
const Colour = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Choose a colour');
const Points = z.number().int().min(0).max(10_000_000);
const Count = z.number().int().min(1).max(1_000_000);
const When = z.string().datetime().nullable();
const Emoji = z.string().trim().min(1).max(12);
export const BenefitCountrySchema = z.string().regex(/^[A-Z]{2}$/, 'Use a two-letter country code');
const Countries = z.array(BenefitCountrySchema).max(250);
const Currency = z.string().regex(/^[A-Z]{3}$/, 'Use a three-letter currency code');
const WebAddress = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === 'https:' && !u.username && !u.password;
    } catch {
      return false;
    }
  }, 'Use a full address that starts with https://');
const dates = (v: { from?: string | null; to?: string | null }) =>
  !v.from || !v.to || Date.parse(v.to) > Date.parse(v.from);
const DATES = { path: ['to'], message: 'The end is before the start' };

// ─── who and which kind ──────────────────────────────────────────────────────

/**
 * Who sees something. All empty: every adult. MADP keeps its own names of member types; on the way to SampConnect they
 * become neutral codes (`groups`), and a member type that says something about somebody's health is refused.
 */
export const BenefitAudienceSchema = z
  .object({
    segments: z.array(z.string().min(1).max(60)).max(50).default([]),
    /** People of SampConnect who come from no panel. */
    others: z.boolean().default(false),
    /** Chosen members, by their account on a panel. */
    people: z
      .array(
        z.object({ panel: z.string().min(1).max(40), externalUserId: z.string().min(1).max(128) }).strict(),
      )
      .max(2000)
      .default([]),
  })
  .strict();
export type BenefitAudience = z.output<typeof BenefitAudienceSchema>;
export const EVERYBODY: BenefitAudience = { segments: [], others: false, people: [] };

/**
 * What it is. A gift card holds money, a voucher takes something off a price, cashback comes back
 * after buying, a deal is a partner's own offer.
 */
export const BENEFIT_OFFERS = ['gift_card', 'percent', 'fixed', 'bogo', 'cashback', 'deal'] as const;
export type BenefitOffer = (typeof BENEFIT_OFFERS)[number];
export const BENEFIT_OFFER_LABELS: Record<BenefitOffer, string> = {
  gift_card: 'Gift card',
  percent: 'Percent off',
  fixed: 'Fixed amount off',
  bogo: 'Buy one get one',
  cashback: 'Cashback',
  deal: 'Partner deal',
};
export const BENEFIT_TAGS = ['none', 'member', 'limited', 'first'] as const;
export type BenefitTag = (typeof BENEFIT_TAGS)[number];
export const BENEFIT_TAG_LABELS: Record<BenefitTag, string> = {
  none: '',
  member: 'Members only',
  limited: 'Limited time',
  first: 'First reward',
};
const Money = z.number().positive().max(10_000_000).nullable().default(null);
/** How an offer looks and what it takes off: kept on an order as it was that day. */
export interface BenefitOfferInfo {
  offer: BenefitOffer;
  percent: number | null;
  minSpend: number | null;
  maxOff: number | null;
  currency: string;
  art: BenefitArt;
  colors: [string, string];
}

// ─── settings ────────────────────────────────────────────────────────────────

export const BenefitSettingsSchema = z
  .object({
    /** The whole section. Off: nobody sees it and nothing can be taken. */
    enabled: z.boolean(),
    /** Points can be used. Off: people can look, but take nothing. */
    redeem: z.boolean(),
    /**
     * Scratch cards and wheels. A switch of its own, off until a lawyer has said yes for the
     * countries it is opened in (docs/rewards-benefits.md → Spin and scratch).
     */
    chance: z.boolean(),
    /** Who said so, and when: asked for when `chance` is switched on. */
    chanceNote: plain(300),
    /** Countries where scratch cards and wheels are open. Empty: nowhere. */
    chanceCountries: Countries,
    /** Places inside those countries where they stay closed, by name. */
    chanceClosed: z
      .array(
        z
          .object({
            country: BenefitCountrySchema,
            place: plain(60, 2),
            /** Panels send the city only, so its cities are named too. */
            cities: z.array(plain(60, 2)).max(100).default([]),
          })
          .strict(),
      )
      .max(100),
    /** Fewest usable points before anything can be taken. */
    minBalance: Points,
    /** Most points one person uses in a day and in a month (0 = no limit). */
    maxPointsDay: Points,
    maxPointsMonth: Points,
    /** Most rewards one person takes in a day (0 = no limit). */
    maxOrdersDay: z.number().int().min(0).max(1000),
    /** Days an account must exist before it can take something. */
    minAccountDays: z.number().int().min(0).max(365),
    /** How many of the points from before the start can be used here. */
    oldPoints: Points,
    /** Points not used within this many days run out, oldest first. null: never. */
    expireAfterDays: z.number().int().min(30).max(3650).nullable(),
    /** A reward that costs at least this many points waits for a yes in MADP (0 = never). */
    reviewFrom: Points,
    /** So many different people from one address in a day: the next one waits for a yes (0 = off). */
    reviewSameAddress: z.number().int().min(0).max(100),
    /** Somebody who comes in from another country than their profile says waits for a yes. */
    reviewOtherCountry: z.boolean(),
    /** Tell people days before a voucher of theirs runs out (0 = don't). */
    remindDays: z.number().int().min(0).max(60),
    /** MADP is told when this few are left of a reward. */
    lowStock: z.number().int().min(0).max(100_000),
    /** Shown before the first reward; a changed version is asked again. */
    terms: plain(8000, 20),
    /** The words of the notices. {reward}, {points} and {days} are filled in. */
    texts: z
      .object({
        ready: plain(200, 3),
        waiting: plain(200, 3),
        failed: plain(200, 3),
        won: plain(200, 3),
        expiring: plain(200, 3),
        fresh: plain(200, 3),
      })
      .strict(),
  })
  .strict();
export type BenefitSettings = z.infer<typeof BenefitSettingsSchema>;
/** Everything starts switched off. */
export const DEFAULT_BENEFIT_SETTINGS: BenefitSettings = {
  enabled: false,
  redeem: false,
  chance: false,
  chanceNote: '',
  chanceCountries: [],
  chanceClosed: [
    {
      country: 'IN',
      place: 'Tamil Nadu',
      cities: [
        'Chennai',
        'Coimbatore',
        'Madurai',
        'Tiruchirappalli',
        'Trichy',
        'Salem',
        'Tirunelveli',
        'Tiruppur',
        'Erode',
        'Vellore',
        'Thoothukudi',
        'Hosur',
      ],
    },
  ],
  minBalance: 0,
  maxPointsDay: 0,
  maxPointsMonth: 0,
  maxOrdersDay: 5,
  minAccountDays: 7,
  oldPoints: 5000,
  expireAfterDays: null,
  reviewFrom: 0,
  reviewSameAddress: 3,
  reviewOtherCountry: true,
  remindDays: 7,
  lowStock: 10,
  terms:
    'SampCoins are earned in SampConnect and have no cash value. They can’t be withdrawn, sold or sent to somebody else.\n' +
    'A reward is yours once it says “Ready”. If we can’t deliver it, your SampCoins come back.\n' +
    'Vouchers follow the terms of the brand that issues them: where they can be used, until when, and on what.\n' +
    'One person, one account. Rewards taken with more than one account, or with SampCoins that were not earned fairly, can be stopped.\n' +
    'For adults only. Rewards for surveys are separate and follow the rules of your panel.',
  texts: {
    ready: '{reward} is ready. Open My Rewards to see it.',
    waiting: 'We are checking your request for {reward}. We tell you as soon as it is ready.',
    failed: '{reward} could not be delivered. {points} SC are back in your wallet.',
    won: 'You got {reward}. Open My Rewards to see it.',
    expiring: '{reward} runs out in {days} days.',
    fresh: 'New in Rewards & Benefits: {reward}',
  },
};
export const UpdateBenefitSettingsSchema = BenefitSettingsSchema.partial().strict();

// ─── categories and brands ───────────────────────────────────────────────────

export const SaveBenefitCategorySchema = z
  .object({
    name: plain(40, 2),
    description: plain(200).default(''),
    emoji: Emoji.default('🎁'),
    colors: z.tuple([Colour, Colour]).default(['#4F46E5', '#DB2777']),
    /** A picture put up before (`BenefitPicture.pictureId`). */
    iconId: Id.nullable().default(null),
    bannerId: Id.nullable().default(null),
    on: z.boolean().default(true),
  })
  .strict();
export type SaveBenefitCategory = z.input<typeof SaveBenefitCategorySchema>;
export type BenefitCategoryValues = z.output<typeof SaveBenefitCategorySchema>;
export const SaveBenefitBrandSchema = z
  .object({
    name: plain(60, 1),
    color: Colour.default('#334155'),
    logoId: Id.nullable().default(null),
    website: WebAddress.nullable().default(null),
    /** We may show the logo: without it only the name is shown. */
    logoAllowed: z.boolean().default(false),
    on: z.boolean().default(true),
  })
  .strict();
export type SaveBenefitBrand = z.input<typeof SaveBenefitBrandSchema>;
export type BenefitBrandValues = z.output<typeof SaveBenefitBrandSchema>;
export const BenefitOrderSchema = z.object({ ids: z.array(Id).max(500) }).strict();
export interface BenefitCategory {
  categoryId: string;
  name: string;
  description: string;
  emoji: string;
  colors: [string, string];
  iconId: string | null;
  bannerId: string | null;
}
export interface BenefitBrand {
  brandId: string;
  name: string;
  color: string;
  logoId: string | null;
}
export interface BenefitAdminCategory extends BenefitCategory {
  on: boolean;
  rewards: number;
}
export interface BenefitAdminBrand extends BenefitBrand {
  website: string | null;
  logoAllowed: boolean;
  on: boolean;
  rewards: number;
}
// ─── rewards ─────────────────────────────────────────────────────────────────

/**
 * How a reward reaches the person.
 * - codes: every person gets a code of their own out of the list put up in MADP.
 * - shared: one coupon code for everybody.
 * - link: an address of a partner (affiliate), opened from here.
 * - manual: somebody of the team delivers it and says so in MADP.
 */
export const BENEFIT_DELIVERIES = ['codes', 'shared', 'link', 'manual'] as const;
export type BenefitDelivery = (typeof BENEFIT_DELIVERIES)[number];
export const BENEFIT_DELIVERY_LABELS: Record<BenefitDelivery, string> = {
  codes: 'A code for each person',
  shared: 'One coupon code for everybody',
  link: 'A partner’s link',
  manual: 'Delivered by the team',
};

export const SaveBenefitRewardSchema = z
  .object({
    categoryId: Id,
    brandId: Id.nullable().default(null),
    title: plain(80, 2),
    description: plain(600).default(''),
    /** What to do with it. */
    how: plain(1500).default(''),
    terms: plain(3000).default(''),
    pictureId: Id.nullable().default(null),
    delivery: z.enum(BENEFIT_DELIVERIES),
    /** What it is worth, as printed on it. null for an offer without an amount. */
    worth: z
      .object({ amount: z.number().positive().max(10_000_000), currency: Currency })
      .strict()
      .nullable()
      .default(null),
    /** Price in points; 0 = free. */
    points: Points,
    /** Only given by a scratch card or a wheel, never shown in the shop. */
    prizeOnly: z.boolean().default(false),
    /** Coupon code for everybody (`shared`). Left out on an edit: stays as it is. */
    code: plain(200).optional(),
    /** The partner's address (`link`). `{click}` becomes the number of this click. */
    url: WebAddress.nullable().default(null),
    /** We may earn something from it: said beside the button. */
    affiliate: z.boolean().default(false),
    /** How many there are, for anything without codes of its own. null: no limit (not for manual). */
    stock: z.number().int().min(0).max(1_000_000).nullable().default(null),
    /** Two-letter codes. Empty: everywhere. */
    countries: Countries.default([]),
    from: When.default(null),
    to: When.default(null),
    /** Days it can be used after it was given, when the code has no date of its own. */
    validDays: z.number().int().min(1).max(3650).nullable().default(null),
    /** Most for one person, ever (0 = no limit). */
    perPerson: z.number().int().min(0).max(1000).default(1),
    offer: z.enum(BENEFIT_OFFERS).default('deal'),
    percent: z.number().min(1).max(100).nullable().default(null),
    /** Smallest order it works on, and the most it takes off, in `currency`. */
    minSpend: Money,
    maxOff: Money,
    currency: Currency.default('INR'),
    /** `first`: only for somebody who never took a reward. The others are words on the card. */
    tag: z.enum(BENEFIT_TAGS).default('none'),
    /** The drawing on the card when there is no picture. */
    art: z.enum(BENEFIT_ARTS).default('gift'),
    colors: z.tuple([Colour, Colour]).default(['#FF4F7B', '#8D1168']),
    /** When it can be used at the shop, which can be other days than taking it. */
    useFrom: When.default(null),
    useTo: When.default(null),
    /** Shown as "Coming soon" before it opens. */
    teaser: z.boolean().default(false),
    audience: BenefitAudienceSchema.default(EVERYBODY),
    campaignId: Id.nullable().default(null),
    /** One notice to everybody it is for, once, when it opens. Empty words: the usual ones. */
    notify: z
      .object({ on: z.boolean(), title: plain(60), text: plain(180) })
      .strict()
      .default({ on: false, title: '', text: '' }),
    /** Only for people with at least this many days in a row right now (0 = everybody). */
    minStreak: z.number().int().min(0).max(3650).default(0),
    featured: z.boolean().default(false),
    on: z.boolean().default(false),
  })
  .strict()
  .refine(dates, DATES)
  .refine((v) => v.delivery !== 'link' || !!v.url, {
    path: ['url'],
    message: 'Add the address of the offer',
  })
  .refine((v) => v.delivery !== 'manual' || v.stock !== null, {
    path: ['stock'],
    message: 'Say how many you can deliver',
  })
  .refine((v) => v.offer !== 'percent' || v.percent !== null, {
    path: ['percent'],
    message: 'Say how many percent',
  })
  .refine((v) => !['gift_card', 'fixed'].includes(v.offer) || v.delivery === 'link' || !!v.worth, {
    path: ['worth'],
    message: 'Say what it is worth',
  })
  .refine((v) => dates({ from: v.useFrom, to: v.useTo }), {
    path: ['useTo'],
    message: 'The end is before the start',
  });
export type SaveBenefitReward = z.input<typeof SaveBenefitRewardSchema>;
export type BenefitRewardValues = z.output<typeof SaveBenefitRewardSchema>;

export interface BenefitStock {
  /** null: no limit. */
  left: number | null;
  given: number;
  /** Codes that ran out before anybody got them, and codes taken out in MADP. */
  expired: number;
  cancelled: number;
  /** Held for somebody whose request isn't finished. */
  reserved: number;
  /** Three different things: handed over, looked at, and used at the shop. */
  issued: number;
  viewed: number;
  /** Marked as used by the person. */
  used: number;
  /** The shop or the partner said it was used. */
  confirmed: number;
}
export interface BenefitAdminReward extends Omit<SaveBenefitReward, 'code'> {
  rewardId: string;
  brandName: string | null;
  categoryName: string;
  /** The end of the coupon code, never all of it. */
  codeEnd: string | null;
  state: BenefitRewardState;
  stockNow: BenefitStock;
  /** People who were told when it opened; null: nobody was. */
  told: number | null;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
}
export const BENEFIT_REWARD_STATES = [
  'live',
  'out',
  'scheduled',
  'ended',
  'draft',
  'off',
  'archived',
] as const;
export type BenefitRewardState = (typeof BENEFIT_REWARD_STATES)[number];

/** What a reward is right now. The one rule for MADP, the shop, the scratch cards and the wheels. */
export function benefitState(
  r: {
    on: boolean;
    archivedAt?: Date | string | null;
    from?: Date | string | null;
    to?: Date | string | null;
    /** null: it was never on. */
    publishedAt?: Date | string | null;
  },
  left: number | null,
  now: Date,
): BenefitRewardState {
  if (r.archivedAt) return 'archived';
  if (!r.on) return r.publishedAt === null ? 'draft' : 'off';
  if (r.to && new Date(r.to) <= now) return 'ended';
  if (r.from && new Date(r.from) > now) return 'scheduled';
  return left === 0 ? 'out' : 'live';
}
/** Codes put up for a reward: one by one or out of a CSV. */
export const BENEFIT_CODES_AT_ONCE = 1000;
export const AddBenefitCodesSchema = z
  .object({
    codes: z
      .array(
        z
          .object({
            code: z
              .string()
              .trim()
              .min(3)
              .max(200)
              .regex(/^[\x21-\x7e]+( [\x21-\x7e]+)*$/, 'A code has no line breaks or odd characters'),
            pin: z.string().trim().max(60).nullable().default(null),
            /** Last day it can be used. */
            expiresOn: z.iso.date().nullable().default(null),
          })
          .strict(),
      )
      .min(1)
      .max(BENEFIT_CODES_AT_ONCE),
    /** Where they were bought, for the list in MADP. */
    batch: plain(80).default(''),
    /** Only look, write nothing. */
    dry: z.boolean().default(false),
  })
  .strict();
export interface BenefitCodesAdded {
  added: number;
  /** In the list twice, or put up before (for any reward). */
  twice: number;
  /** Their last day has passed. */
  old: number;
}
export interface BenefitCodeRow {
  codeId: string;
  /** Only the end of it. */
  end: string;
  hasPin: boolean;
  expiresOn: string | null;
  state: 'available' | 'reserved' | 'issued' | 'redeemed' | 'expired' | 'cancelled';
  /** The order it belongs to, as the person sees it. */
  ref: string | null;
  batch: string;
  addedAt: string;
}

/** "CODE,PIN,2027-03-31" per line, with or without a heading. Pure; used by MADP before it sends. */
export function readBenefitCodes(csv: string): {
  codes: { code: string; pin: string | null; expiresOn: string | null }[];
  wrong: { line: number; why: string }[];
} {
  const codes: { code: string; pin: string | null; expiresOn: string | null }[] = [];
  const wrong: { line: number; why: string }[] = [];
  csv
    .replace(/^\ufeff/, '')
    .split(/\r?\n/)
    .forEach((row, i) => {
      if (!row.trim()) return;
      const [code = '', pin = '', day = ''] = row.split(/[,;\t]/).map((c) =>
        c
          .trim()
          .replace(/^"(.*)"$/, '$1')
          .trim(),
      );
      if (!codes.length && !wrong.length && /^(voucher ?)?code$/i.test(code)) return;
      const shape = AddBenefitCodesSchema.shape.codes.element.safeParse({
        code,
        pin: pin || null,
        expiresOn: day || null,
      });
      if (shape.success) codes.push(shape.data);
      else
        wrong.push({
          line: i + 1,
          why:
            shape.error.issues[0]?.path[0] === 'expiresOn'
              ? 'Write the last day as 2027-03-31'
              : 'This is not a code',
        });
    });
  return { codes, wrong };
}

// ─── scratch cards and wheels ────────────────────────────────────────────────

export const BENEFIT_GAMES = ['scratch', 'wheel'] as const;
export type BenefitGameKind = (typeof BENEFIT_GAMES)[number];
/**
 * milestone: a turn opens each time somebody has earned so many points; none are taken.
 * free: one turn a day, a week or a month.
 * activity: one turn on a day with so many finished activities.
 * campaign: only the turns everybody gets once (`bonus`).
 * points: a turn costs points.
 */
export const BENEFIT_TURNS = ['milestone', 'free', 'activity', 'campaign', 'points'] as const;
export type BenefitTurn = (typeof BENEFIT_TURNS)[number];

export const BenefitPartSchema = z
  .object({
    /** Made by MADP and kept: the count of what is left hangs on it. */
    id: z.string().regex(/^[a-z0-9]{4,24}$/),
    label: plain(40, 1),
    emoji: Emoji.default('🎁'),
    color: Colour.default('#4F46E5'),
    pictureId: Id.nullable().default(null),
    /** null: nothing won, said openly. */
    rewardId: Id.nullable().default(null),
    /** Points won, straight into the wallet. Not together with a reward. */
    points: z.number().int().min(0).max(100_000).default(0),
    art: z.enum(BENEFIT_ARTS).nullable().default(null),
    /** Comes up only in this time. */
    from: When.default(null),
    to: When.default(null),
    /** Its chance, as a share of all the weights that are open. */
    weight: z.number().int().min(0).max(1_000_000),
    /** Most times it can be won in this campaign. null: as long as the reward has stock. */
    most: Count.nullable().default(null),
    on: z.boolean().default(true),
  })
  .strict()
  .refine((v) => !v.rewardId || !v.points, {
    path: ['points'],
    message: 'Choose SampCoins or a reward, not both',
  })
  .refine(dates, DATES);
/** Something is won when it comes up. */
export const partWins = (p: { rewardId: string | null; points?: number }): boolean =>
  !!p.rewardId || !!p.points;
export type BenefitPart = z.infer<typeof BenefitPartSchema>;
export const SaveBenefitGameSchema = z
  .object({
    kind: z.enum(BENEFIT_GAMES),
    title: plain(60, 2),
    description: plain(400).default(''),
    terms: plain(3000).default(''),
    colors: z.tuple([Colour, Colour]).default(['#7C3AED', '#DB2777']),
    emoji: Emoji.default('🎉'),
    pictureId: Id.nullable().default(null),
    turn: z.enum(BENEFIT_TURNS).default('milestone'),
    /** Points to earn for a turn, or its price. */
    points: z.number().int().min(1).max(10_000_000).default(10_000),
    /** free: how often. */
    every: z.enum(['day', 'week', 'month']).default('day'),
    /** activity: finished activities on one day. */
    needs: z.number().int().min(1).max(20).default(3),
    /** Turns everybody gets once on top. */
    bonus: z.number().int().min(0).max(100).default(0),
    teaser: z.boolean().default(false),
    audience: BenefitAudienceSchema.default(EVERYBODY),
    campaignId: Id.nullable().default(null),
    /** milestone: again after the same number of points; else once. */
    again: z.boolean().default(true),
    /** Turns of one person (0 = no limit). */
    perDay: z.number().int().min(0).max(100).default(1),
    perWeek: z.number().int().min(0).max(500).default(0),
    perMonth: z.number().int().min(0).max(2000).default(0),
    countries: Countries.default([]),
    from: When.default(null),
    to: When.default(null),
    parts: z.array(BenefitPartSchema).min(2, 'Add at least two results').max(16),
    on: z.boolean().default(false),
  })
  .strict()
  .refine(dates, DATES)
  .refine((v) => new Set(v.parts.map((p) => p.id)).size === v.parts.length, {
    path: ['parts'],
    message: 'Two results have the same id',
  })
  .refine((v) => v.parts.some((p) => p.on && p.weight > 0), {
    path: ['parts'],
    message: 'At least one result needs a chance',
  })
  .refine((v) => v.turn !== 'campaign' || v.bonus > 0, {
    path: ['bonus'],
    message: 'Say how many turns everybody gets',
  });
export type SaveBenefitGame = z.input<typeof SaveBenefitGameSchema>;
export type BenefitGameValues = z.output<typeof SaveBenefitGameSchema>;

/** Chances in percent with two decimals, over the parts that can come up now. Pure. */
export function benefitChances<T extends { weight: number }>(
  open: readonly T[],
): { part: T; percent: number }[] {
  const all = open.reduce((n, p) => n + p.weight, 0);
  return open.map((part) => ({
    part,
    percent: all ? Math.round((part.weight / all) * 10_000) / 100 : 0,
  }));
}
export interface BenefitAdminGame extends SaveBenefitGame {
  gameId: string;
  state: BenefitRewardState;
  parts: (BenefitPart & {
    won: number;
    percent: number;
    rewardTitle: string | null;
    stock: number | null;
  })[];
  plays: number;
  people: number;
  wins: number;
  archivedAt: string | null;
  createdAt: string;
}

// ─── orders: My Rewards ──────────────────────────────────────────────────────

/**
 * pending: on its way (seconds). waiting: somebody of the team checks or delivers it.
 * ready: yours. used: you said so. expired: its last day passed.
 * failed: couldn't be given; whatever it cost is back.
 */
export const BENEFIT_ORDER_STATES = ['pending', 'waiting', 'ready', 'used', 'expired', 'failed'] as const;
export type BenefitOrderState = (typeof BENEFIT_ORDER_STATES)[number];
export const BENEFIT_ORDER_LABELS: Record<BenefitOrderState, string> = {
  pending: 'On its way',
  waiting: 'Being checked',
  ready: 'Ready',
  used: 'Used',
  expired: 'Expired',
  failed: 'Not delivered',
};
export const BENEFIT_SOURCES = ['points', 'free', 'scratch', 'wheel'] as const;
export type BenefitSource = (typeof BENEFIT_SOURCES)[number];

/**
 * What happened to it, each on its own: handed over, looked at, copied, marked as used by the
 * person, and used at the shop. The last one is said only when the shop or the partner confirmed it.
 */
export interface BenefitEvents {
  issuedAt: string | null;
  viewedAt: string | null;
  copiedAt: string | null;
  usedAt: string | null;
  confirmedAt: string | null;
}
export interface BenefitHelp {
  text: string;
  at: string;
  answer: string | null;
  answeredAt: string | null;
}
export const SaveBenefitCampaignSchema = z
  .object({
    title: plain(60, 2),
    description: plain(200).default(''),
    colors: z.tuple([Colour, Colour]).default(['#6B21C8', '#E5195F']),
    art: z.enum(BENEFIT_ARTS).default('gift'),
    pictureId: Id.nullable().default(null),
    from: When.default(null),
    to: When.default(null),
    /** Off: everything in it is closed. What people have stays theirs. */
    on: z.boolean().default(false),
  })
  .strict()
  .refine(dates, DATES);
export type SaveBenefitCampaign = z.input<typeof SaveBenefitCampaignSchema>;
export type BenefitCampaignValues = z.output<typeof SaveBenefitCampaignSchema>;
export interface BenefitCampaign {
  campaignId: string;
  title: string;
  description: string;
  colors: [string, string];
  art: BenefitArt;
  pictureId: string | null;
  until: string | null;
}
export interface BenefitAdminCampaign extends BenefitCampaignValues {
  campaignId: string;
  state: BenefitRewardState;
  rewards: number;
  games: number;
}

/** "₹500", "20%", "1 + 1": the big words on a card. Pure. */
export function offerBig(
  o: Pick<BenefitOfferInfo, 'offer' | 'percent'>,
  worth: { amount: number; currency: string } | null | undefined,
): string {
  if (o.offer === 'percent' && o.percent) return `${o.percent}%`;
  if (o.offer === 'bogo') return '1 + 1';
  return worthText(worth ?? null);
}
/** "On orders over ₹499, up to ₹150". Empty when there is nothing to say. Pure. */
export function offerSmall(o: Pick<BenefitOfferInfo, 'minSpend' | 'maxOff' | 'currency'>): string {
  const say = (amount: number) => worthText({ amount, currency: o.currency });
  const parts = [
    ...(o.minSpend ? [`on orders over ${say(o.minSpend)}`] : []),
    ...(o.maxOff ? [`up to ${say(o.maxOff)}`] : []),
  ].join(', ');
  return parts && parts[0]!.toUpperCase() + parts.slice(1);
}

/** "₹100", "$5.50"; the code when the platform doesn't know the currency. */
export function worthText(w: { amount: number; currency: string } | null): string {
  if (!w) return '';
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: w.currency,
      minimumFractionDigits: Number.isInteger(w.amount) ? 0 : 2,
    }).format(w.amount);
  } catch {
    return `${w.currency} ${w.amount}`;
  }
}

export const BenefitAdminOrdersQuerySchema = z.object({
  offer: z.enum(BENEFIT_OFFERS).optional(),
  /** Only the ones with a question nobody answered yet. */
  help: z.enum(['open']).optional(),
  state: z.enum(BENEFIT_ORDER_STATES).optional(),
  source: z.enum(BENEFIT_SOURCES).optional(),
  rewardId: Id.optional(),
  brandId: Id.optional(),
  categoryId: Id.optional(),
  gameId: Id.optional(),
  country: BenefitCountrySchema.optional(),
  /** Members of the panels, or everybody else. */
  who: z.enum(['members', 'others']).optional(),
  /** Reference, or a person's id. */
  q: z.string().trim().max(60).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(1000).default(25),
});
export type BenefitAdminOrdersQuery = z.output<typeof BenefitAdminOrdersQuerySchema>;
export interface BenefitAdminOrder {
  orderId: string;
  ref: string;
  /** The account in SampConnect. */
  userId: string;
  /** Their accounts on the panels, for the link to the member's page. Empty: no panel member. */
  accounts: { panel: string; externalUserId: string }[];
  name: string;
  member: boolean;
  country: string | null;
  title: string;
  brandName: string | null;
  worth: { amount: number; currency: string } | null;
  delivery: BenefitDelivery;
  source: BenefitSource;
  points: number;
  state: BenefitOrderState;
  /** Why it waits: the check that stopped it. */
  checks: BenefitCheck[];
  note: string | null;
  at: string;
  until: string | null;
  events: BenefitEvents;
  help: BenefitHelp | null;
}
export const AnswerBenefitHelpSchema = z.object({ answer: plain(600, 2) }).strict();
/** Used at the shop, as the shop or the partner reports it. */
export const ConfirmBenefitsSchema = z
  .object({
    refs: z
      .array(
        z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^RB-[2-9A-Z]{4}-[2-9A-Z]{4}$/, 'A number looks like RB-7K3M-9QTX'),
      )
      .min(1)
      .max(2000),
  })
  .strict();
export const BENEFIT_CHECKS = ['manual', 'cost', 'address', 'country'] as const;
export type BenefitCheck = (typeof BENEFIT_CHECKS)[number];
export const BENEFIT_CHECK_LABELS: Record<BenefitCheck, string> = {
  manual: 'To be delivered by you',
  cost: 'Costs many SampCoins',
  address: 'Several people from one address',
  country: 'Came in from another country',
};
export interface BenefitAdminOrders {
  items: BenefitAdminOrder[];
  total: number;
  pages: number;
}
export const DecideBenefitOrderSchema = z
  .object({
    decision: z.enum(['deliver', 'refuse']),
    /** Shown to the person. */
    note: plain(300).default(''),
    /** manual: the code or the words to hand over. */
    code: plain(200).optional(),
  })
  .strict()
  .refine((v) => v.decision !== 'refuse' || v.note.length >= 3, {
    path: ['note'],
    message: 'Say why, the person sees it',
  });

export const BenefitStatsQuerySchema = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  country: BenefitCountrySchema.optional(),
  who: z.enum(['members', 'others']).optional(),
  categoryId: Id.optional(),
  brandId: Id.optional(),
  gameId: Id.optional(),
  campaignId: Id.optional(),
  offer: z.enum(BENEFIT_OFFERS).optional(),
  state: z.enum(BENEFIT_ORDER_STATES).optional(),
});
export type BenefitStatsQuery = z.output<typeof BenefitStatsQuerySchema>;
export interface BenefitStats {
  from: string;
  to: string;
  points: { earned: number; used: number; back: number };
  people: number;
  orders: Record<BenefitOrderState, number>;
  steps: { issued: number; viewed: number; copied: number; used: number; confirmed: number };
  /** Points won on wheels and scratch cards. */
  won: number;
  days: { day: string; orders: number; points: number; plays: number }[];
  top: {
    rewardId: string;
    title: string;
    brandName: string | null;
    orders: number;
    points: number;
  }[];
  games: {
    gameId: string;
    title: string;
    kind: BenefitGameKind;
    plays: number;
    people: number;
    wins: number;
  }[];
  offers: {
    rewardId: string;
    title: string;
    clicks: number;
    people: number;
    conversions: number;
  }[];
  countries: { country: string | null; orders: number }[];
}
/** What people hold against what there is to give. */
export interface BenefitLiability {
  people: number;
  /** Points everybody holds, and the part that can be used here. */
  held: number;
  usable: number;
  /** All rewards in stock, at their price in points. */
  stockPoints: number;
  /** usable points that the stock covers, in percent (100 = all). */
  covered: number;
  /** What the stock is worth, and what the held points would cost, per currency. */
  money: { currency: string; stock: number; ifAllUsed: number | null }[];
  /** Orders that wait, in points and pieces. */
  waiting: { orders: number; points: number };
  low: { rewardId: string; title: string; left: number }[];
  unlimited: number;
}
export interface BenefitDesk {
  /** Member types an offer can be for; those about health and teens are left out. Added by MADP. */
  segments: { key: string; label: string }[];
  settings: BenefitSettings;
  /** When it was first switched on; points from before count up to `oldPoints`. */
  startedAt: string | null;
  categories: BenefitAdminCategory[];
  brands: BenefitAdminBrand[];
  rewards: BenefitAdminReward[];
  games: BenefitAdminGame[];
  campaigns: BenefitAdminCampaign[];
  waiting: number;
  /** Questions about a reward nobody answered yet. */
  helpOpen: number;
  earning: BenefitEarning;
}
/** What brings points, as far as MADP sets it here. */
export const BenefitEarningSchema = z
  .object({
    /** Most points a day from activities and streaks, and from games. */
    activitiesDay: z.number().int().min(10).max(10_000),
    gamesDay: z.number().int().min(10).max(100_000),
    streakDay: z.number().int().min(0).max(1000),
    weeklyBonus: z.number().int().min(0).max(1000),
    monthlyBonus: z.number().int().min(0).max(1000),
  })
  .strict();
export type BenefitEarning = z.infer<typeof BenefitEarningSchema>;

/** A picture for a brand, a reward, a category or a campaign: PNG, JPEG or WebP. */
export const BENEFIT_PICTURE_BYTES = 900 * 1024;
export interface BenefitPicture {
  pictureId: string;
}

/** Results a partner reports: "click,amount" lines, or one by one over the partner's own call. */
export const BenefitConversionsSchema = z
  .object({
    clicks: z
      .array(z.string().regex(/^[a-f0-9]{24}$/))
      .min(1)
      .max(5000),
  })
  .strict();

/** Everything a page of the console needs to know about the partner's address. */
export interface BenefitPartner {
  /** What a partner's server calls, with the number of the click in the place of {click}. */
  url: string;
}
