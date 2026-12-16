import { z } from 'zod';

/**
 * Site videos: the YouTube video behind the "Watch our videos" button and the video band on each page of a panel's
 * public website, and the panel's YouTube channel link (Kunal, 16 Dec 2026).
 *
 * MADP keeps them as an ordinary console page (admin.content, no new panel route) with the key `site-videos`: one
 * table, columns Page | YouTube link. The websites read it from GET /api/v1/content/site-videos
 * (frontend-1 src/data/siteVideos.js in turn2opinion, MFR and MHO). A page with no link, or anything the site cannot
 * read, keeps the video built into the website, so a mistake here can never leave a page with a broken player.
 */
export const SITE_VIDEOS_KEY = 'site-videos';
export const SITE_VIDEOS_TITLE = 'Site videos';
export const SITE_VIDEOS_HEAD = ['Page', 'YouTube link'] as const;
/** The row name the sites read as the YouTube channel link. */
export const SITE_VIDEOS_CHANNEL = 'channel';

/** A page as the websites name it: a path ("/", "/how-it-works"), "*" (MFR's default) or "legal" (MHO's legal pages). */
export const SiteVideoPage = z
  .string()
  .trim()
  .toLowerCase()
  .max(200)
  .refine(
    (p) => p === '*' || p === 'legal' || /^\/[a-z0-9\-/_.]*$/.test(p),
    'a page path such as / or /how-it-works',
  )
  .transform((p) => (p.length > 1 && p.startsWith('/') ? p.replace(/\/+$/, '') || '/' : p));

/** "https://youtu.be/ID?t=30" → { id, start } (null if it is not a YouTube video link). Same rules as the sites. */
export function parseYouTubeLink(url: string): { id: string; start: number } | null {
  const s = String(url || '').trim();
  if (/^[\w-]{11}$/.test(s)) return { id: s, start: 0 };
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
    const id =
      host === 'youtu.be'
        ? u.pathname.slice(1).split('/')[0]
        : /^youtube(-nocookie)?\.com$/.test(host)
          ? u.searchParams.get('v') || (u.pathname.match(/\/(embed|shorts|live)\/([\w-]{11})/) || [])[2]
          : null;
    if (!id || !/^[\w-]{11}$/.test(id)) return null;
    const t = String(u.searchParams.get('t') || u.searchParams.get('start') || '').match(
      /^(?:(\d+)m)?(?:(\d+)s?)?$/,
    );
    return { id, start: t ? (Number(t[1]) || 0) * 60 + (Number(t[2]) || 0) : 0 };
  } catch {
    return null;
  }
}

/** A YouTube channel link (https://www.youtube.com/@Name, /channel/…, /c/…, /user/…), cleaned; '' otherwise. */
export function parseChannelLink(url: string): string {
  try {
    const u = new URL(String(url || '').trim());
    const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
    if (u.protocol !== 'https:' || host !== 'youtube.com') return '';
    const p = u.pathname.replace(/\/+$/, '');
    if (!/^\/(@[\w.-]{1,100}|channel\/[\w-]{1,100}|c\/[\w.-]{1,100}|user\/[\w.-]{1,100})$/.test(p)) return '';
    return `https://www.youtube.com${p}`;
  } catch {
    return '';
  }
}

const VideoLink = z
  .string()
  .trim()
  .max(500)
  .refine(
    (v) => v === '' || parseYouTubeLink(v) !== null,
    'a YouTube video link (youtu.be/… or youtube.com/watch?v=…)',
  );
const ChannelLink = z
  .string()
  .trim()
  .max(500)
  .refine(
    (v) => v === '' || parseChannelLink(v) !== '',
    'a YouTube channel link such as https://www.youtube.com/@Name',
  );

/** Save: every row MADP shows. An empty link means "use the video built into the website". */
export const SiteVideosSave = z
  .object({
    rows: z
      .array(z.object({ page: SiteVideoPage, link: VideoLink }).strict())
      .max(290)
      .refine((r) => new Set(r.map((x) => x.page)).size === r.length, 'each page once'),
    channel: ChannelLink,
    reason: z.string().trim().max(500).optional(),
  })
  .strict();
export type SiteVideosSave = z.infer<typeof SiteVideosSave>;

export interface SiteVideoRow {
  page: string;
  label: string;
  /** The link the website has built in (what plays when MADP has no link). '' = none (opens the channel). */
  builtIn: string;
  /** The link saved in MADP and live on the site; '' = the built-in one plays. */
  link: string;
  /** false for a page MADP doesn't know from the website's built-in list (added by an admin). */
  known: boolean;
}
export interface SiteVideosView {
  rows: SiteVideoRow[];
  channel: { builtIn: string; link: string };
  /** The console page on the panel, once saved. */
  page: { id: string; version: number; publishedAt: string | null } | null;
}

/** Turns the panel's published table into page → link and the channel link. Bad rows are skipped. */
export function readSiteVideosBody(body: unknown): { links: Map<string, string>; channel: string } {
  const links = new Map<string, string>();
  let channel = '';
  for (const b of Array.isArray(body) ? body : []) {
    const rows = (b as { table?: { rows?: unknown } } | null)?.table?.rows;
    if (!Array.isArray(rows)) continue;
    for (const r of rows) {
      if (!Array.isArray(r) || r.length < 2) continue;
      const name = String(r[0] ?? '').trim();
      const link = String(r[1] ?? '').trim();
      if (!name || !link) continue;
      if (name.toLowerCase() === SITE_VIDEOS_CHANNEL) {
        channel = parseChannelLink(link) || channel;
        continue;
      }
      const p = SiteVideoPage.safeParse(name);
      if (p.success && parseYouTubeLink(link)) links.set(p.data, link);
    }
  }
  return { links, channel };
}

/** The page body the sites read: only rows with a link, plus the channel row when one is set. */
export function siteVideosBody(save: Pick<SiteVideosSave, 'rows' | 'channel'>) {
  const rows = save.rows.filter((r) => r.link).map((r) => [r.page, r.link]);
  if (save.channel) rows.push([SITE_VIDEOS_CHANNEL, parseChannelLink(save.channel)]);
  // the panel refuses an empty table, so "nothing set" is one note row the sites skip (no link)
  return [{ table: { head: [...SITE_VIDEOS_HEAD], rows: rows.length ? rows : [['-', '']] } }];
}

type Builtin = { channel: string; pages: [page: string, label: string, link: string][] };
const MFR_INTRO = 'https://youtu.be/WtviSqm8rEE';
const MHO_FILM = 'https://youtu.be/dYAhbVpQsXw';

/**
 * The videos built into each website today (turn2opinion frontend-1 src/data/videos.js, MFR frontend-1
 * src/data/videos.js, MHO frontend-1 src/data/pageVideos.js, read 16 Dec 2026). MADP shows them as the starting
 * links, so saving the screen unchanged keeps every page playing what it plays now. Home page first.
 */
export const SITE_VIDEO_BUILTINS: Record<string, Builtin> = {
  t2o: {
    channel: 'https://www.youtube.com/@Turn2Opinion',
    pages: [
      ['/', 'Home page', ''],
      ['/how-it-works', 'How it works', ''],
      ['/paid-surveys', 'Paid surveys', ''],
      ['/earn/consumers', 'Earn: consumers', ''],
      ['/earn/business-professionals', 'Earn: business professionals', ''],
      ['/earn/teens', 'Earn: teens', ''],
      ['/earn/who-can-join', 'Who can join', ''],
      ['/profiling', 'Profiling', ''],
      ['/rewards', 'Rewards', ''],
      ['/faq', 'FAQ', ''],
      ['/about', 'About us', ''],
      ['/about/reviews', 'Reviews', ''],
      ['/about/scan-connect', 'Scan & connect', ''],
      ['/blog', 'Blog (and every article)', ''],
      ['/contact', 'Contact', ''],
      ['/join', 'Join (sign-up)', ''],
      ['/login', 'Log in', ''],
      ['/forgot-password', 'Forgot password', ''],
      ['/reset-password', 'Reset password', ''],
      ['/privacy', 'Privacy policy', ''],
      ['/gdpr', 'GDPR', ''],
      ['/cookies', 'Cookie policy', ''],
      ['/terms', 'Terms', ''],
      ['/sitemap', 'Sitemap', ''],
      ['/404', 'Page not found', ''],
    ],
  },
  mfr: {
    channel: 'https://www.youtube.com/@MyFrequentRewards',
    pages: [
      ['/', 'Home page', MFR_INTRO],
      ['/how-it-works', 'How it works', MFR_INTRO],
      ['/rewards', 'Rewards', MFR_INTRO],
      ['/paid-surveys-for-consumers', 'Surveys for consumers', MFR_INTRO],
      ['/paid-surveys-for-professionals', 'Surveys for professionals', MFR_INTRO],
      ['/who-can-join', 'Who can join', MFR_INTRO],
      ['/trust-and-safety', 'Trust & safety', MFR_INTRO],
      ['/about-us', 'About us', 'https://youtu.be/zMY_KjJ8j0s'],
      ['/about-us/reviews', 'Ratings & reviews', MFR_INTRO],
      ['/faq', 'FAQ', MFR_INTRO],
      ['/contact-us', 'Contact us', MFR_INTRO],
      ['/blog', 'Blog (and every article)', MFR_INTRO],
      ['/paid-surveys-for-teens', 'Teen panel', MFR_INTRO],
      ['/scan-and-connect', 'Scan & connect', 'https://youtu.be/euWdgxLd0pk'],
      ['*', 'Every other page (sign-up, log in, legal)', MFR_INTRO],
    ],
  },
  mho: {
    channel: 'https://www.youtube.com/@MyHealthOpinions',
    pages: [
      ['/', 'Home page (and pages without their own video)', MHO_FILM],
      ['/about-us', 'About us', MHO_FILM],
      ['/reviews', 'Reviews', MHO_FILM],
      ['/scan-and-connect', 'Scan & connect', MHO_FILM],
      ['/earn', 'Earn', MHO_FILM],
      ['/healthcare-professionals', 'Healthcare professionals', MHO_FILM],
      ['/caregivers', 'Caregivers', MHO_FILM],
      ['/patients', 'Patients', MHO_FILM],
      ['/how-it-works', 'How it works', MHO_FILM],
      ['/rewards', 'Rewards', MHO_FILM],
      ['/trust-safety', 'Trust & safety', MHO_FILM],
      ['/blog', 'Blog (and every article)', MHO_FILM],
      ['/faq', 'FAQ', MHO_FILM],
      ['/contact', 'Contact', MHO_FILM],
      ['/join', 'Join (sign-up)', MHO_FILM],
      ['legal', 'Legal pages (privacy, GDPR, cookies, terms, profiling, sitemap)', MHO_FILM],
    ],
  },
};

/** The rows MADP shows for a panel: the website's built-in pages (home first), then any other saved page. */
export function siteVideoView(
  brand: string,
  saved: { links: Map<string, string>; channel: string },
): Pick<SiteVideosView, 'rows' | 'channel'> {
  const b = SITE_VIDEO_BUILTINS[brand] ?? { channel: '', pages: [] };
  const rows: SiteVideoRow[] = b.pages.map(([page, label, builtIn]) => ({
    page,
    label,
    builtIn,
    link: saved.links.get(page) ?? '',
    known: true,
  }));
  for (const [page, link] of saved.links) {
    if (!rows.some((r) => r.page === page)) rows.push({ page, label: page, builtIn: '', link, known: false });
  }
  return { rows, channel: { builtIn: b.channel, link: saved.channel } };
}
