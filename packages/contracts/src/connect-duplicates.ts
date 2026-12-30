import { z } from 'zod';
import type { PanelCode } from './panels.js';

const Reason = z.string().trim().min(5, 'Say why, in a few words').max(300);
/** SampConnect's own id of an account: never a member id of a panel. */
const AccountId = z.string().regex(/^[0-9a-f]{24}$/);
const Page = z.coerce.number().int().min(1).max(100_000).default(1);

/** What two accounts hold, counted by SampConnect (its packages/contracts/src/account-merge.ts). */
export interface ConnectAccountCounts {
  chats: number;
  messages: number;
  connections: number;
  posts: number;
  follows: number;
  games: number;
  points: number;
}
export const CONNECT_ACCOUNT_COUNTS: Record<keyof ConnectAccountCounts, string> = {
  chats: 'Chats',
  messages: 'Messages',
  connections: 'Connections',
  posts: 'Posts',
  follows: 'Follows',
  games: 'Games',
  points: 'Points',
};
export type ConnectAccountKind = 'signup' | 'work' | 'panel';
export const CONNECT_ACCOUNT_KINDS: Record<ConnectAccountKind, string> = {
  signup: 'Own sign-up',
  work: 'Company login',
  panel: 'From a panel',
};
/** Why two accounts can't be made one here. */
export const CONNECT_MERGE_BLOCKS: Record<string, string> = {
  work: 'One of them is a company login. Only the person can join it, signed in to both.',
  mfa: 'One of them has two-step sign-in. Only the person can join it, signed in to both.',
  teen: 'One of them belongs to a teen. Teens’ accounts are never joined.',
  suspended: 'One of them is suspended. Restore it first.',
  legal_hold: 'One of them is kept for a legal reason.',
};

export interface ConnectTwin {
  id: string;
  accounts: {
    id: string;
    name: string;
    kind: ConnectAccountKind;
    /** MADP's person, where MADP made the account, and the panels they are on. */
    personId: string | null;
    panels: PanelCode[];
  }[];
  /** Masked by SampConnect already. */
  email: string | null;
  at: string;
}
export interface ConnectTwinPage {
  /** False while SampConnect runs a build that doesn't look for them yet. */
  supported: boolean;
  total: number;
  page: number;
  pageSize: number;
  items: ConnectTwin[];
  /** The same e-mail on two panels, not confirmed on both: decided in Identity review. */
  toReview: number;
}
export interface ConnectMergeSide {
  userId: string;
  displayName: string;
  kind: ConnectAccountKind;
  createdAt: string;
  counts: ConnectAccountCounts;
}
export interface ConnectMergePreview {
  keep: ConnectMergeSide;
  from: ConnectMergeSide;
  blocks: string[];
  undoDays: number;
}
export interface ConnectMergeRecord {
  id: string;
  displayName: string;
  by: 'admin' | 'member';
  /** The admin's name; null when the member did it. */
  who: string | null;
  reason: string;
  state: 'running' | 'done' | 'undone';
  at: string;
  undoUntil: string;
  undoneAt: string | null;
  counts: ConnectAccountCounts;
  leftAsIs: number;
}
export interface ConnectMergePage {
  supported: boolean;
  total: number;
  page: number;
  pageSize: number;
  items: ConnectMergeRecord[];
}

export const ConnectPageQuery = z.object({ page: Page });
export const ConnectAccountPair = z
  .object({ a: AccountId, b: AccountId })
  .refine((p) => p.a !== p.b, 'Two different accounts');
export type ConnectAccountPair = z.infer<typeof ConnectAccountPair>;
export const ConnectMergeAccounts = z
  .object({ a: AccountId, b: AccountId, reason: Reason })
  .strict()
  .refine((p) => p.a !== p.b, 'Two different accounts');
export type ConnectMergeAccounts = z.infer<typeof ConnectMergeAccounts>;
export const ConnectMergeId = z.string().regex(/^[\w-]{1,64}$/);
export const ConnectUndoMerge = z.object({ reason: Reason }).strict();
export type ConnectUndoMerge = z.infer<typeof ConnectUndoMerge>;

/** Members with accounts on several panels, and the one that opens SampConnect. */
export const ConnectDoorQuery = z.object({
  q: z.string().trim().max(128).default(''),
  show: z.enum(['all', 'chosen']).default('all'),
  page: Page,
});
export type ConnectDoorQuery = z.infer<typeof ConnectDoorQuery>;
export interface ConnectDoorRow {
  personId: string;
  accounts: {
    id: string;
    panel: PanelCode;
    memberId: string;
    /** When the panel account was made. */
    since: string;
    /** False: the panel gave no date, so it is the day the account came into MADP. */
    exact: boolean;
    active: boolean;
    /** This one opens SampConnect now. */
    opens: boolean;
  }[];
  /** What an admin picked; null: the account that was made first. */
  chosen: { id: string; by: string | null; at: string; reason: string } | null;
}
export interface ConnectDoorPage {
  total: number;
  chosen: number;
  page: number;
  pageSize: number;
  items: ConnectDoorRow[];
}
/** `accountId` null: back to the account that was made first. */
export const ConnectDoorSave = z
  .object({ personId: z.uuid(), accountId: z.uuid().nullable(), reason: Reason })
  .strict();
export type ConnectDoorSave = z.infer<typeof ConnectDoorSave>;
