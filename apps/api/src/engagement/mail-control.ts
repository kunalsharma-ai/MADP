import { createHmac, timingSafeEqual } from 'node:crypto';
import { PARENT_AUTO_DEFAULT, ParentAutoOptions } from '@madp/contracts';
import type { Database } from '../db/database.js';
import { mailControls } from '../db/schema.js';

export const GLOBAL_SCOPE = 'global';
/** The switch for Supply360 survey invitations. The colon keeps it apart from any panel code. */
export const SUPPLY360_SCOPE = 'source:supply360';
/** Per panel: MADP asks new parents by itself whether they want surveys too. */
export const parentAutoScope = (panel: string) => `parents:${panel}`;
/** Per panel: MADP has the panel ask the parents of new teens about SampConnect. */
export const connectAutoScope = (panel: string) => `connect-parents:${panel}`;
export const DEFAULT_DAILY_LIMIT = 500;

export type MailControlRow = typeof mailControls.$inferSelect;

/** The sending switches: the master row and one row per brand. Missing rows are off. */
export async function readMailControl(database: Database) {
  const rows = await database.db.select().from(mailControls);
  const off = (scope: string): MailControlRow => ({
    scope,
    live: false,
    dailyLimit: DEFAULT_DAILY_LIMIT,
    testAddresses: [],
    settings: null,
    reason: null,
    updatedBy: null,
    updatedAt: null,
  });
  const by = new Map(rows.map((r) => [r.scope, r]));
  const global = by.get(GLOBAL_SCOPE) ?? off(GLOBAL_SCOPE);
  return {
    global,
    panel: (code: string) => by.get(code) ?? off(code),
    supply360: by.get(SUPPLY360_SCOPE) ?? off(SUPPLY360_SCOPE),
    parentAuto: (code: string) => by.get(parentAutoScope(code)) ?? off(parentAutoScope(code)),
    connectAuto: (code: string) => by.get(connectAutoScope(code)) ?? off(connectAutoScope(code)),
    /** Master switch and the brand's switch both on. */
    isLive: (code: string) => global.live && (by.get(code)?.live ?? false),
  };
}

/**
 * The unsubscribe token in a member mail: which membership, signed with a key derived from PII_HASH_KEY so it cannot
 * be guessed or changed. It never expires, as an unsubscribe link must keep working.
 */
export function unsubscribeToken(hashKey: string, membershipId: string): string {
  return `${membershipId}.${sign(hashKey, membershipId)}`;
}

export function readUnsubscribeToken(hashKey: string, token: string): string | null {
  const m = /^([0-9a-f-]{36})\.([A-Za-z0-9_-]{20,64})$/.exec(token.trim());
  if (!m) return null;
  const want = Buffer.from(sign(hashKey, m[1]!));
  const got = Buffer.from(m[2]!);
  return want.length === got.length && timingSafeEqual(want, got) ? m[1]! : null;
}

function sign(key: string, membershipId: string) {
  return createHmac('sha256', key).update(`unsubscribe:${membershipId}`).digest('base64url').slice(0, 32);
}

/** When the automation was turned on, and its options (the usual ones while nothing was set). */
export function parentAutoSince(row: MailControlRow): Date | null {
  const at = new Date((row.settings as { since?: string } | null)?.since ?? NaN);
  return row.live && !Number.isNaN(at.getTime()) ? at : null;
}
export function parentAutoOptions(row: MailControlRow): ParentAutoOptions {
  const s = row.settings as Record<string, unknown> | null;
  const r = ParentAutoOptions.safeParse({
    afterDays: s?.afterDays,
    times: s?.times,
    gapDays: s?.gapDays,
    countries: s?.countries,
  });
  return r.success ? r.data : PARENT_AUTO_DEFAULT;
}
