import { z } from 'zod';

/**
 * What SampConnect may tell its members, and how loud. SampConnect decides what happens to each notification
 * (its docs/notifications.md); MADP only sets these switches. A member's own settings always come on top.
 */
export const CONNECT_NOTIFICATIONS = {
  connections: {
    label: 'Connection requests',
    hint: 'A new request, and a request that was accepted. Several together become one.',
    level: 'sound',
  },
  games: {
    label: 'Games',
    hint: 'Opponent found, a challenge or party invitation, “your move” and a cup round that starts.',
    level: 'sound',
  },
  reminders: {
    label: 'Calendar reminders',
    hint: 'Reminders members set themselves, and events they are invited to.',
    level: 'sound',
  },
  community_posts: {
    label: 'New Community Posts',
    hint: 'Every adult hears a new post. Patient and Caregiver posts only reach members who follow them.',
    level: 'soft',
  },
  surveys: {
    label: 'New surveys and profiles',
    hint: 'What is new on the member’s panel. The panel must also be switched on for it under Panels.',
    level: 'soft',
  },
  jobs: {
    label: 'Jobs',
    hint: 'Somebody is interested in a member’s job, or answered an application.',
    level: 'soft',
  },
  rewards: { label: 'Rewards', hint: 'A reward order that is ready or ends soon.', level: 'soft' },
  streaks: { label: 'Streaks', hint: 'A streak that ends tonight.', level: 'soft' },
  activity: {
    label: 'Likes, followers, results and badges',
    hint: 'Also birthdays of others, points and ranks. They wait in the bell and never make a sound.',
    level: 'bell',
  },
} as const satisfies Record<string, { label: string; hint: string; level: 'sound' | 'soft' | 'bell' }>;
export type ConnectNotificationKind = keyof typeof CONNECT_NOTIFICATIONS;
export const CONNECT_NOTIFICATION_KINDS = Object.keys(CONNECT_NOTIFICATIONS) as [
  ConnectNotificationKind,
  ...ConnectNotificationKind[],
];

const PerDay = z.number().int().min(0).max(20);
export const ConnectNotificationRule = z
  .object({
    /** Off: nobody gets it, not even in the bell. */
    on: z.boolean(),
    /** Off: only in the bell. */
    sound: z.boolean(),
    /** How many of a less urgent kind one member hears a day. null: only the limit for all together. */
    perDay: PerDay.nullable(),
  })
  .strict();
export type ConnectNotificationRule = z.infer<typeof ConnectNotificationRule>;

export const ConnectNotificationRules = z
  .object({
    /** All less urgent kinds together, for one member and a day. */
    softPerDay: PerDay,
    kinds: z.record(z.enum(CONNECT_NOTIFICATION_KINDS), ConnectNotificationRule),
  })
  .strict();
export type ConnectNotificationRules = z.infer<typeof ConnectNotificationRules>;
export const ConnectNotificationsSave = ConnectNotificationRules.extend({
  reason: z.string().trim().min(5).max(500),
}).strict();
export type ConnectNotificationsSave = z.infer<typeof ConnectNotificationsSave>;

export interface ConnectNotificationsView {
  /** False: this SampConnect has no such rules yet. */
  supported: boolean;
  rules: ConnectNotificationRules;
}

/** How SampConnect starts, for every kind nobody has set yet. */
const START: Record<ConnectNotificationKind, ConnectNotificationRule> = Object.fromEntries(
  CONNECT_NOTIFICATION_KINDS.map((k) => [
    k,
    {
      on: true,
      sound: CONNECT_NOTIFICATIONS[k].level !== 'bell',
      perDay: k === 'community_posts' || k === 'surveys' ? 3 : null,
    },
  ]),
) as Record<ConnectNotificationKind, ConnectNotificationRule>;
export function readConnectNotifications(saved?: {
  softPerDay?: number;
  kinds?: Partial<Record<string, ConnectNotificationRule>>;
}): ConnectNotificationRules {
  return {
    softPerDay: saved?.softPerDay ?? 6,
    kinds: Object.fromEntries(
      CONNECT_NOTIFICATION_KINDS.map((k) => {
        const { on, sound, perDay } = { ...START[k], ...saved?.kinds?.[k] };
        return [k, { on, sound, perDay }];
      }),
    ) as ConnectNotificationRules['kinds'],
  };
}
