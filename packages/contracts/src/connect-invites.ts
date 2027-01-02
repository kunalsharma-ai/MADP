import { z } from 'zod';
import { ParentCountry, type FamilyPanelState, type ParentAutoState } from './family.js';
import { PanelCode } from './panels.js';

/**
 * The team asks the parents of teens about SampConnect, without waiting for the teen's button (Kunal, 2 Jan 2027): first
 * of all the parents who gave their permission for the panel before SampConnect was there. The panel sends the e-mail and
 * keeps the link; MADP picks whom, and learns what became of it. The page behind the link asks two separate things: a yes
 * to the SampConnect Terms for the teen, and whether the parent wants SampConnect too.
 */
export const CONNECT_INVITE_MAX = 3;
export const CONNECT_INVITE_GAP_DAYS = 7;
/** Mails per press; the rest goes with the next one. */
export const CONNECT_INVITE_BATCH = 200;

export const CONNECT_INVITE_STATES = ['not_asked', 'waiting'] as const;
export type ConnectInviteState = (typeof CONNECT_INVITE_STATES)[number];

export const ConnectInvite = z
  .object({
    panel: PanelCode.optional(),
    countries: z.array(ParentCountry).min(1).max(250).optional(),
    state: z.enum(CONNECT_INVITE_STATES).optional(),
    /** The teens' memberships. */
    ids: z.array(z.string().uuid()).min(1).max(1000).optional(),
    dryRun: z.boolean().default(true),
    reason: z.string().trim().min(5, 'Say why in a few words').max(500).optional(),
  })
  .strict()
  .refine((b) => b.dryRun || !!b.reason, { message: 'Say why in a few words', path: ['reason'] });
export type ConnectInvite = z.infer<typeof ConnectInvite>;

export const PANEL_INVITE_RESULTS = [
  'ready',
  'sent',
  'failed',
  'yes',
  'no',
  'wait',
  'limit',
  'no_parent',
  'no_permission',
  'closed',
  'unknown',
] as const;
export const PanelInviteAnswer = z.object({
  items: z.array(z.object({ id: z.string(), result: z.enum(PANEL_INVITE_RESULTS) })),
  sample: z.object({ subject: z.string().max(300), html: z.string().max(200_000) }).nullish(),
});

export const CONNECT_INVITE_SKIPS = [
  'answered',
  'limit',
  'too_soon',
  'closed',
  'no_permission',
  'no_parent',
  'unknown',
  'failed',
  'opted_out',
  'demo',
  'sending_off',
  'panel_old',
  'panel_error',
] as const;
export type ConnectInviteSkip = (typeof CONNECT_INVITE_SKIPS)[number];
export interface ConnectInviteResult {
  dryRun: boolean;
  /** Mails sent now, or how many would be. */
  asked: number;
  /** Still to do: one press sends a limited number. */
  left: number;
  skipped: Partial<Record<ConnectInviteSkip, number>>;
  /** The panel's own mail with made-up names (dry run only). */
  samples: { panel: string; subject: string; html: string }[];
}

/** A teen whose parent has not answered yet. */
export interface ConnectInviteRow {
  /** The teen's membership. */
  id: string;
  personId: string;
  panel: string;
  /** Names and addresses are null without panellists.pii.read. */
  teen: string | null;
  parent: string | null;
  email: string | null;
  country: string | null;
  permissionAt: string | null;
  state: ConnectInviteState;
  askedAt: string | null;
  /** The parent has an account of their own on this panel. */
  member: boolean;
}
export interface ConnectInviteView {
  dataMode: 'demo' | 'live';
  namesShown: boolean;
  panels: FamilyPanelState[];
  /** One switch per panel: MADP asks the parents of new teens by itself. */
  auto: ParentAutoState[];
  items: ConnectInviteRow[];
}
