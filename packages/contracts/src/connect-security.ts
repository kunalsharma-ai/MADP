import { z } from 'zod';

/**
 * Link security in SampConnect (its docs/security.md → Links): three levels of links, what members reported, what was
 * removed, and the settings. SampConnect judges and keeps the records; MADP shows them and decides.
 */
const Reason = z.string().trim().min(5).max(500);

/** "https://www.Example.com/page" is saved as "example.com"; its subdomains count too. */
export const ConnectWebsite = z
  .string()
  .trim()
  .toLowerCase()
  .transform((s) =>
    s
      .replace(/^[a-z]+:\/\//, '')
      .replace(/[/?#:].*$/, '')
      .replace(/^(\*?\.|www\.)+/, ''),
  )
  .pipe(
    z
      .string()
      .max(253)
      .regex(
        /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/,
        'Use a website name like example.com',
      ),
  );

export const CONNECT_LINK_ACTIONS = {
  allow: 'Nothing special',
  warn: 'Ask before it opens',
  block: 'Remove the link',
} as const;
export type ConnectLinkAction = keyof typeof CONNECT_LINK_ACTIONS;
/** Links that are not known to be dangerous but need a decision of ours. */
export const CONNECT_LINK_RULES = {
  shortLinks: 'Short links (bit.ly and the like)',
  unreachable: 'Websites that could not be opened for a check',
  newDomains: 'Newly registered websites',
  downloads: 'Links that download a program',
} as const;
export type ConnectLinkRule = keyof typeof CONNECT_LINK_RULES;
const Action = z.enum(['allow', 'warn', 'block']);

export const ConnectLinkSettings = z.object({
  /** Off: no link is judged, only the blocked websites below stay blocked. */
  scan: z.boolean(),
  /** "This website is not verified" before an unknown link opens. */
  warn: z.boolean(),
  /** Members can press "Report link". */
  reports: z.boolean(),
  keepDays: z.number().int().min(30).max(1095),
});
export const ConnectLinkPolicy = z.object({
  links: ConnectLinkSettings,
  rules: z.object({ shortLinks: Action, unreachable: Action, newDomains: Action, downloads: Action }),
});
export type ConnectLinkPolicy = z.infer<typeof ConnectLinkPolicy>;
export const ConnectLinkPolicySave = ConnectLinkPolicy.extend({ reason: Reason }).strict();
export type ConnectLinkPolicySave = z.infer<typeof ConnectLinkPolicySave>;

export const ConnectWebsiteSave = z
  .object({ action: z.enum(['trust', 'block', 'forget']), website: ConnectWebsite, reason: Reason })
  .strict();
export type ConnectWebsiteSave = z.input<typeof ConnectWebsiteSave>;

export interface ConnectSecurity {
  days: number;
  checked: number;
  removed: number;
  reported: number;
  /** Waiting for a decision, however old. */
  pending: number;
  mistakes: number;
  perDay: { day: string; links: number; threats: number }[];
  policy: ConnectLinkPolicy & { trustedDomains: string[]; blockedDomains: string[] };
  /** The free lists of dangerous websites SampConnect downloads. */
  lists: { name: string; entries: number; at: string | null; error: string | null }[];
}

export const CONNECT_LINK_VIEWS = {
  pending: 'To decide',
  reported: 'Reported',
  blocked: 'Removed links',
  mistakes: 'Removed by mistake',
  all: 'Everything',
} as const;
export type ConnectLinkView = keyof typeof CONNECT_LINK_VIEWS;
export const ConnectLinksQuery = z.object({
  view: z.enum(['pending', 'reported', 'blocked', 'mistakes', 'all']).default('pending'),
  q: z.string().trim().max(100).optional(),
  before: z
    .string()
    .regex(/^[\w-]{1,64}$/)
    .optional(),
});
export type ConnectLinksQuery = z.infer<typeof ConnectLinksQuery>;
export const ConnectLinkId = z.string().regex(/^[\w-]{1,64}$/);

export const CONNECT_LINK_REASONS: Record<string, string> = {
  suspicious_link: 'Suspicious link',
  scam_website: 'Scam website',
  phishing: 'Phishing attempt',
  malicious_content: 'Malicious content',
  mistake: 'Removed by mistake',
};
export const CONNECT_LINK_STATUS: Record<string, string> = {
  held: 'To decide',
  escalated: 'To decide',
  blocked: 'Removed',
  confirmed: 'Confirmed dangerous',
  released: 'Released, it was a mistake',
  warned: 'Warned',
  cleared: 'Checked, fine',
};

export interface ConnectLinkRecord {
  id: string;
  ref: string;
  at: string;
  level: string;
  status: string;
  /** Where in SampConnect it was sent, for example "Chat". */
  destination: string;
  reportedBy: string | null;
  reports: { at: string; by: string; reason: string; note: string }[];
  /** The message it was in, never its words. */
  messageRef: string | null;
  history: { at: string; by: string; action: string; note: string }[];
  website: string;
  endsAt: string | null;
  /** The full address: only when one record is opened, which is written down. */
  address: string | null;
  why: string[];
  sender: { personId: string | null; name: string } | null;
  can: { release: boolean; confirm: boolean };
}
export interface ConnectLinkPage {
  items: ConnectLinkRecord[];
  next: string | null;
  total: number;
}

/** About this one address. The whole website is a decision of its own, with a right of its own (`websites`). */
export const ConnectLinkDecision = z
  .object({ action: z.enum(['release', 'confirm']), reason: Reason })
  .strict();
export type ConnectLinkDecision = z.infer<typeof ConnectLinkDecision>;
