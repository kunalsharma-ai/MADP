import { z } from 'zod';

/**
 * How SampCoins are earned. SampConnect keeps the rules, checks them once more and pays by them (its
 * docs/sampcoin.md → Earning rules, packages/contracts/src/coin-rules.ts); this mirrors that file: change both.
 */
export const COIN_LEVELS = ['beginner', 'easy', 'medium', 'hard', 'expert', 'impossible'] as const;
export type CoinLevel = (typeof COIN_LEVELS)[number];
export const COIN_LEVEL_LABELS: Record<CoinLevel, string> = {
  beginner: 'Beginner',
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  expert: 'Expert',
  impossible: 'Impossible',
};

const whole = z.number().int();
const levels = <T extends z.ZodType>(x: T) =>
  z.object({ beginner: x, easy: x, medium: x, hard: x, expert: x, impossible: x }).strict();
const sc = whole.min(0).max(10_000);

export const CoinRulesSchema = z
  .object({
    game: z
      .object({
        /** SampCoins for a win on each level. */
        base: levels(whole.min(0).max(1000)),
        /** What a win that only just passed pays, and a perfect one, as a percent of the level. */
        minPct: whole.min(0).max(100),
        maxPct: levels(whole.min(100).max(300)),
        /** How much of that comes from time; the rest from right answers. */
        timeSharePct: whole.min(0).max(100),
        /** Fewer right answers than this percent pay nothing. */
        minAccuracyPct: whole.min(0).max(100),
        partialPct: whole.min(0).max(100),
        winBonusPct: whole.min(0).max(200),
      })
      .strict(),
    gamesOff: z.array(z.string().max(40)).max(400),
    fullWins: whole.min(1).max(100),
    halfWins: whole.min(0).max(100),
    groupMatches: whole.min(1).max(100),
    gamesDay: whole.min(10).max(100_000),
    gamesWeek: whole.min(10).max(500_000),
    activitiesDay: whole.min(10).max(10_000),
    allWeek: whole.min(10).max(500_000),
    allMonth: whole.min(10).max(2_000_000),
    streakDay: sc,
    otherStreakDay: sc,
    milestones: z.array(z.object({ days: whole, points: sc }).strict()).max(20),
    weeklyBonus: sc,
    monthlyBonus: sc,
  })
  .strict();
export type CoinRules = z.infer<typeof CoinRulesSchema>;

export const SaveCoinRulesSchema = z
  .object({ rules: CoinRulesSchema, note: z.string().trim().min(3).max(200) })
  .strict();
export type SaveCoinRules = z.infer<typeof SaveCoinRulesSchema>;
export const SimulateCoinsSchema = z
  .object({ rules: CoinRulesSchema, members: whole.min(1).max(1_000_000) })
  .strict();

export interface CoinRulesView {
  rules: CoinRules;
  builtIn: CoinRules;
  games: { id: string; title: string }[];
  /** Newest first. MADP puts the admin's name in `by`. */
  history: { id: string; at: string; by: string | null; note: string | null }[];
}
export interface CoinSimRow {
  id: string;
  title: string;
  about: string;
  members: number;
  day: number;
  week: number;
  month: number;
  stopped: number;
}
export interface CoinSim {
  days: number;
  members: number;
  rows: CoinSimRow[];
  total: number;
  average: number;
}
export interface CoinSimPair {
  now: CoinSim;
  next: CoinSim;
}
