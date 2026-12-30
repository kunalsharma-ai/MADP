import { z } from 'zod';

/**
 * Ready-made messages in SampConnect, run from here (asked by Kunal on 30 Dec 2026): the greetings that go with a
 * connection request and the lines people pick in every chat. They are kept in SampConnect; the shapes follow its
 * `packages/contracts/src/ready-lines.ts`, and its docs are in `docs/ready-messages.md` there.
 */
export const CR_LINE_MAX = 160;
export const CrId = z.string().regex(/^[\w-]{1,80}$/);
const Words = z.string().trim().min(2, 'Write the message in both languages').max(CR_LINE_MAX);
export const CrLineSave = z.strictObject({
  group: z.string().regex(/^[a-z-]{2,40}$/),
  en: Words,
  hi: Words,
});
export type CrLineSave = z.infer<typeof CrLineSave>;
export const CrLineSwitch = z.strictObject({ on: z.boolean() });
export type CrLineSwitch = z.infer<typeof CrLineSwitch>;

/** Where a group is offered. */
export const CR_PLACES = {
  request: 'With a connection request',
  chat: 'In a chat with one person',
  group: 'In groups, channels, calls and live',
  game: 'In games',
  support: 'In the support chat',
} as const;
export type CrPlace = keyof typeof CR_PLACES;

export interface CrGroup {
  id: string;
  places: CrPlace[];
  emoji: string;
  en: string;
  hi: string;
  /** About work: members of the panels don't get it. */
  work?: true;
}
export interface CrLine {
  id: string;
  group: string;
  en: string;
  hi: string;
  on: boolean;
  /** Came with SampConnect: can be put back as it was, not deleted. */
  builtIn: boolean;
  changed: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
}
export interface CrLibrary {
  groups: CrGroup[];
  lines: CrLine[];
  max: number;
}
