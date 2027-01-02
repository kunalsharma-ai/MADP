import { z } from 'zod';
import { PanelCode } from './panels.js';

/** What one member, or a teen's parent, was sent: every mail and every Supply360 survey (2 Jan 2027). */
export const SentQuery = z
  .object({
    /** A person, on every panel they are on. */
    person: z.uuid().optional(),
    /** One membership, or with `panel` the member's id on that panel. */
    member: z
      .string()
      .regex(/^[\w-]{1,64}$/, 'a member id')
      .optional(),
    panel: PanelCode.optional(),
    /** `parent`: what the parent of this teen got. */
    who: z.enum(['member', 'parent']).default('member'),
  })
  .strict()
  .refine((q) => Boolean(q.person) !== Boolean(q.member), 'Give a person or a member');
export type SentQuery = z.infer<typeof SentQuery>;

/** One mail of the list: `madp:<id>`, or `panel:<membership>:<id>:<who>` for one the panel keeps. */
export const SentMailKey = z.object({
  key: z.string().regex(/^(madp:[0-9a-f-]{36}|panel:[0-9a-f-]{36}:[0-9a-f]{24}:(member|parent))$/i, 'a mail'),
});
export type SentMailKey = z.infer<typeof SentMailKey>;

export interface SentMailRow {
  key: string;
  panel: string;
  /** Sent by MADP, or by the panel itself. */
  via: 'madp' | 'panel';
  /** Where it came from (`MailSource`), or `panel`. */
  kind: string;
  subject: string;
  /** As in the Queue and log; `panel_sent` or `panel_failed` for a mail of the panel. */
  status: string;
  at: string;
  /** Masked. */
  to: string | null;
  /** It went to the teen's parent, not to the member. */
  toParent: boolean;
}

export interface SentSurveyRow {
  client: string;
  project: string;
  panel: string;
  name: string | null;
  minutes: number | null;
  points: number | null;
  closesAt: string | null;
  sentAt: string;
  audience: string;
  /** `none`: this survey goes by mail only (parents, or no points from Supply360). */
  reached: 'yes' | 'sending' | 'problem' | 'no' | 'none';
  reachedAt: string | null;
  /** As the panel last confirmed it: open, started, review, complete, ... */
  state: string | null;
  error: string | null;
  /** Keys of its mails, newest first. */
  mails: string[];
}

export interface SentView {
  mails: SentMailRow[];
  surveys: SentSurveyRow[];
  /** Panels whose own mails can't be listed: not updated yet, or no answer just now. */
  missing: { panel: string; why: 'update' | 'no_answer' }[];
  /** The newest mails only. */
  more: boolean;
  who: 'member' | 'parent';
  /** A teen with a parent MADP knows: both can be looked at. */
  teen: boolean;
}
export interface SentMailView {
  key: string;
  panel: string;
  subject: string;
  to: string | null;
  at: string;
  status: string;
  /** Without links, codes and addresses. Null once the panel dropped it (180 days). */
  html: string | null;
}
