import { z } from 'zod';

/**
 * SampConnect's terms, Network offers, privacy policy and consent words, written from here (asked by Kunal on 1 Jan
 * 2027). They are kept in SampConnect; the shapes follow its `packages/contracts/src/legal-texts.ts`, and its docs are
 * in `docs/legal-texts.md` there. SampTrek shows the same words.
 */
export const CL_LANGS = { en: 'English', hinglish: 'Hinglish' } as const;
export type ClLang = keyof typeof CL_LANGS;
export const CL_DOCS = { terms: 'Terms', offers: 'Network offers', privacy: 'Privacy policy' } as const;
export type ClDocId = keyof typeof CL_DOCS;

const line = (max: number) =>
  z
    .string()
    .trim()
    .min(1, 'Empty: write something or remove it')
    .max(max, `Too long: at most ${max} characters`);
const LINKS = ['{terms}', '{offers}', '{privacy}'];

/** The short words beside the boxes: where they stand, how long they may be, and what must stay in them once. */
export const CL_WORDS = {
  signup: { label: 'SampConnect sign-up: beside the box', max: 300, places: LINKS },
  note: { label: 'SampConnect sign-up: under the box', max: 400, places: [] },
  login: { label: 'SampConnect sign-in: under the form', max: 300, places: [] },
  appSignup: { label: 'SampTrek register: beside the box', max: 300, places: LINKS },
  appNote: { label: 'SampTrek register: under the box', max: 400, places: ['{app}'] },
  appLogin: { label: 'SampTrek sign-in: under the form', max: 300, places: ['{app}'] },
} as const satisfies Record<string, { label: string; max: number; places: readonly string[] }>;
export type ClWordId = keyof typeof CL_WORDS;

const words = (id: ClWordId) => {
  const { max, places } = CL_WORDS[id];
  return line(max).refine((s) => places.every((p) => s.split(p).length === 2), {
    message: `Keep ${places.join(', ')} in the text, each once`,
  });
};

export const CL_MAX = { title: 80, intro: 600, heading: 120, point: 1200, sections: 25, points: 20 } as const;
export const ClDoc = z.strictObject({
  title: line(CL_MAX.title),
  intro: line(CL_MAX.intro),
  sections: z
    .array(
      z.strictObject({
        title: line(CL_MAX.heading),
        points: z.array(line(CL_MAX.point)).min(1, 'Needs at least one point').max(CL_MAX.points),
      }),
    )
    .min(1, 'Needs at least one section')
    .max(CL_MAX.sections),
});
export type ClDoc = z.infer<typeof ClDoc>;
const ClText = z.strictObject({
  terms: ClDoc,
  offers: ClDoc,
  privacy: ClDoc,
  consent: z.strictObject({
    signup: words('signup'),
    note: words('note'),
    login: words('login'),
    appSignup: words('appSignup'),
    appNote: words('appNote'),
    appLogin: words('appLogin'),
  }),
});
export const ClTexts = z.strictObject({ en: ClText, hinglish: ClText });
export type ClTexts = z.infer<typeof ClTexts>;

export const ClDraftSave = z.strictObject({
  texts: ClTexts,
  /** The draft this one was made from (0: none), so two admins don’t overwrite each other. */
  rev: z.number().int().min(0),
});
export type ClDraftSave = z.infer<typeof ClDraftSave>;
export const ClPublish = z.strictObject({
  rev: z.number().int().min(1),
  note: z.string().trim().min(5, 'Say what changed').max(500),
});
export type ClPublish = z.infer<typeof ClPublish>;
export const ClVersionNo = z.coerce.number().int().min(1).max(1_000_000);

export interface ClLive {
  version: number;
  /** null: the text that came with SampConnect. */
  publishedAt: string | null;
  texts: ClTexts;
}
export interface ClAdmin {
  live: ClLive;
  draft: { rev: number; texts: ClTexts; savedAt: string; savedBy: string } | null;
  versions: { version: number; publishedAt: string | null; by: string | null; note: string }[];
}
