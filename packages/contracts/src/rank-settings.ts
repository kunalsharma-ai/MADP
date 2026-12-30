import { z } from 'zod';

/**
 * Ranks of Games and Brain Arena, streak titles and achievements. SampConnect keeps them and checks them
 * once more (its docs/player-ranks.md, packages/contracts/src/{player-ranks,game-achievements,rank-settings}.ts);
 * this mirrors those files: change both.
 */
export const RANK_COUNT = 10;
const RankStepSchema = z
  .object({
    title: z.string().trim().min(1).max(30),
    /** The rating it starts at. */
    from: z.number().int().min(0).max(5000),
    /** Which of the ten emblems it wears. */
    art: z.number().int().min(1).max(RANK_COUNT),
  })
  .strict();
export type RankStep = z.infer<typeof RankStepSchema>;

const ladder = z
  .array(RankStepSchema)
  .length(RANK_COUNT)
  .superRefine((l, ctx) => {
    if (l[0] && l[0].from !== 0)
      ctx.addIssue({ code: 'custom', path: [0, 'from'], message: 'The first rank starts at 0' });
    l.slice(1).forEach((r, i) => {
      if (r.from <= l[i]!.from)
        ctx.addIssue({
          code: 'custom',
          path: [i + 1, 'from'],
          message: `${r.title} must start above ${l[i]!.title}`,
        });
    });
    if (new Set(l.map((r) => r.title.toLowerCase())).size !== l.length)
      ctx.addIssue({ code: 'custom', message: 'Two ranks have the same name' });
  });

export const RankSettingsSchema = z
  .object({
    ranks: z
      .object({
        games: ladder,
        brain: ladder.refine((l) => (l.at(-1)?.from ?? 0) <= 1000, 'A Brain rating ends at 1,000'),
        /** Rated matches in one game before its rating counts. */
        placement: z.number().int().min(1).max(20),
      })
      .strict(),
    streak: z
      .array(
        z
          .object({
            days: z.number().int().min(1).max(3650),
            title: z.string().trim().min(1).max(60),
            points: z.number().int().min(0).max(10_000),
          })
          .strict(),
      )
      .min(1)
      .max(20)
      .refine((l) => l.slice(1).every((r, i) => r.days > l[i]!.days), {
        message: 'Each streak title needs more days than the one before it',
      }),
    achievements: z.record(
      z.string().max(40),
      z
        .object({
          on: z.boolean(),
          title: z.string().trim().min(1).max(40),
          target: z.number().int().min(1).max(10_000),
          coins: z.number().int().min(0).max(1000),
        })
        .strict(),
    ),
  })
  .strict();
export type RankSettings = z.infer<typeof RankSettingsSchema>;
export const SaveRankSettingsSchema = z
  .object({ settings: RankSettingsSchema, note: z.string().trim().min(3).max(200) })
  .strict();
export type SaveRankSettings = z.infer<typeof SaveRankSettingsSchema>;

export interface RankSettingsView {
  settings: RankSettings;
  builtIn: RankSettings;
  /** What each achievement is about; `N` stands for its target. */
  achievements: { id: string; emoji: string; about: string; max: number }[];
}
