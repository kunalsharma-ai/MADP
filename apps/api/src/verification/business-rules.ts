import { isIP } from 'node:net';
import type { BusinessAutoStatus } from '@madp/contracts';

/**
 * Business website and company check: the fixed rules (no AI). Everything here is pure, so it is unit-tested without
 * the network; `business-probe.ts` does the DNS and HTTPS look-ups.
 */

/** The panels whose business professionals answer the website and company questions (T2O and MFR). */
export const BUSINESS_PANELS = ['t2o', 'mfr'] as const;

/**
 * The panels' website questions: "Organisation website" (orgwebsite, T2O and MFR) and T2O's "Company website"
 * (add-company-website, in Additional details → Work & business).
 */
export const WEBSITE_IDS = new Set([
  'add-company-website',
  'orgwebsite',
  'org-website',
  'organisation-website',
  'organization-website',
  'company-website',
  'website',
]);
/**
 * Company name questions: T2O's "Company / organisation name" (add-company) and likely ids of the one added on MFR;
 * the label is checked too, as the id is set on the panel.
 */
export const COMPANY_IDS = new Set([
  'add-company',
  'orgname',
  'org-name',
  'companyname',
  'company-name',
  'company',
  'organisation',
  'organization',
  'organisation-name',
  'organization-name',
  'organisationname',
  'organizationname',
  'employer',
  'employer-name',
]);
const COMPANY_LABEL =
  /\b(company|organi[sz]ation|employer|business|firm)('?s)?\s+name\b|\bname of (your |the )?(company|organi[sz]ation|employer|business|firm)\b/i;

/**
 * Question ids that say what they are even without a label (a question MADP has not read yet, e.g. MFR's
 * `organizationname`, stored as v0 until a Full import brings its label).
 */
const COMPANY_ID_PATTERN =
  /^(add[-_]?)?(org|organi[sz]ation|company|employer|business|firm)[-_]?name$|name[-_]?of[-_]?(the[-_]?|your[-_]?)?(organi[sz]ation|company|employer|business|firm)$/;
const WEBSITE_ID_PATTERN =
  /^(add[-_]?)?(org|organi[sz]ation|company|employer|business|firm)[-_]?web[-_]?site$/;

export type QuestionRole = 'website' | 'company' | null;

/** Which of the two questions a profile question is, from its id and label. LinkedIn and address questions are not. */
export function questionRole(id: string, label: string | null | undefined): QuestionRole {
  const k = id.toLowerCase();
  const l = (label ?? '').toLowerCase();
  if (/linkedin|address|revenue|size|industry/.test(k) || /linkedin|address/.test(l)) return null;
  if (
    WEBSITE_IDS.has(k) ||
    WEBSITE_ID_PATTERN.test(k) ||
    (/\bweb ?site\b/.test(l) && /(organi[sz]ation|company|business|employer|work)/.test(l))
  )
    return 'website';
  if (COMPANY_IDS.has(k) || COMPANY_ID_PATTERN.test(k) || COMPANY_LABEL.test(l)) return 'company';
  return null;
}

/** Free and personal e-mail providers: a sign-up with one of these says nothing about the company. */
export const FREE_MAIL = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.in',
  'yahoo.in',
  'ymail.com',
  'rocketmail.com',
  'hotmail.com',
  'hotmail.co.uk',
  'outlook.com',
  'outlook.in',
  'live.com',
  'live.in',
  'msn.com',
  'aol.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'proton.me',
  'protonmail.com',
  'pm.me',
  'zoho.com',
  'zohomail.in',
  'gmx.com',
  'gmx.de',
  'mail.com',
  'yandex.com',
  'yandex.ru',
  'rediffmail.com',
  'rediff.com',
  'tutanota.com',
  'qq.com',
  '163.com',
  'web.de',
]);

/** Sites that host many people's pages, so they are not a company's own website. */
const SHARED_HOSTS = [
  'facebook.com',
  'fb.com',
  'instagram.com',
  'linkedin.com',
  'twitter.com',
  'x.com',
  'youtube.com',
  'wa.me',
  'whatsapp.com',
  't.me',
  'google.com',
  'sites.google.com',
  'business.site',
  'blogspot.com',
  'wordpress.com',
  'wixsite.com',
  'weebly.com',
  'github.io',
  'medium.com',
  'justdial.com',
  'indiamart.com',
  'linktr.ee',
];

/** Second-level parts under a country code, e.g. co.in, so "abc.co.in" keeps three labels. */
const SECOND_LEVEL = new Set([
  'co',
  'com',
  'net',
  'org',
  'gov',
  'edu',
  'ac',
  'firm',
  'gen',
  'ind',
  'ltd',
  'plc',
]);

/** The registrable part of a host: "www.shop.abc.co.in" -> "abc.co.in". */
export function registrable(host: string): string {
  const parts = host.toLowerCase().replace(/\.$/, '').split('.');
  if (parts.length <= 2) return parts.join('.');
  const keep = parts.at(-1)!.length === 2 && SECOND_LEVEL.has(parts.at(-2)!) ? 3 : 2;
  return parts.slice(-keep).join('.');
}

export type ParsedSite =
  { ok: true; url: URL; host: string; domain: string; shared: boolean } | { ok: false; text: string };

/** Reads the website answer the way a person would type it ("abc.com", "www.abc.com/about", "https://abc.in"). */
export function parseWebsite(raw: string): ParsedSite {
  const t = raw.trim();
  if (!t) return { ok: false, text: 'The website answer is empty.' };
  if (/\s/.test(t)) return { ok: false, text: `"${t.slice(0, 80)}" has spaces, so it is not a web address.` };
  if (/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^https?:\/\//i.test(t))
    return { ok: false, text: 'Only http:// or https:// web addresses can be checked.' };
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
  } catch {
    return { ok: false, text: `"${t.slice(0, 80)}" is not a web address.` };
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (url.username || url.password)
    return { ok: false, text: 'The address has a user name or password in it.' };
  if (isIP(host.replace(/^\[|\]$/g, '')))
    return { ok: false, text: 'The address is a bare IP number, not a domain name.' };
  if (
    !host.includes('.') ||
    host === 'localhost' ||
    /\.(local|localhost|internal|test|example|invalid)$/.test(host)
  )
    return { ok: false, text: `"${host}" is not a public domain name.` };
  const tld = host.split('.').at(-1)!;
  if (!/^(xn--[a-z0-9-]+|[a-z]{2,})$/.test(tld))
    return { ok: false, text: `".${tld}" is not a real domain ending.` };
  if (url.port && url.port !== '443' && url.port !== '80')
    return { ok: false, text: 'Only normal web ports (80 and 443) are checked.' };
  url.protocol = 'https:';
  url.port = '';
  const domain = registrable(host);
  const shared = SHARED_HOSTS.some((s) => host === s || host.endsWith(`.${s}`));
  return { ok: true, url, host, domain, shared };
}

/** Words that say nothing about which company it is. */
const COMPANY_FILLER = new Set([
  'the',
  'and',
  'of',
  'pvt',
  'private',
  'ltd',
  'limited',
  'llp',
  'llc',
  'inc',
  'incorporated',
  'corp',
  'corporation',
  'co',
  'company',
  'plc',
  'gmbh',
  'group',
  'india',
  'solutions',
  'services',
  'technologies',
  'technology',
  'tech',
  'enterprises',
  'enterprise',
  'industries',
  'international',
  'global',
  'consulting',
  'consultants',
  'opc',
]);

/** Legal endings, left out of initials ("Tata Consultancy Services Ltd" -> tcs). */
const LEGAL = new Set([
  'the',
  'and',
  'of',
  'pvt',
  'private',
  'ltd',
  'limited',
  'llp',
  'llc',
  'inc',
  'corp',
  'plc',
  'gmbh',
  'opc',
  'co',
]);

/** The company name's meaningful words, lower case, without legal endings. */
export function companyTokens(name: string): string[] {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}\s&]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !COMPANY_FILLER.has(w));
}

/** Answers that only say "none" or "not applicable". */
export function isPlaceholder(v: string): boolean {
  return /^(n\/?a|na|none|nil|no|not applicable|-+|\.+|null|test|xyz|abc|self|self[- ]employed|freelancer?)$/i.test(
    v.trim(),
  );
}

/** Does the company name show in the domain? "Frequent Research" ~ frequentresearch.com, or the initials (fr.com). */
export function nameInDomain(company: string, domain: string): boolean {
  const label = domain.split('.')[0]!.replace(/-/g, '');
  const words = companyTokens(company);
  if (!words.length) return false;
  if (words.some((w) => w.length >= 4 && label.includes(w))) return true;
  const joined = words.join('');
  if (joined.length >= 4 && (label.includes(joined) || joined.includes(label)) && label.length >= 4)
    return true;
  const initials = company
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w && !LEGAL.has(w))
    .map((w) => w[0])
    .join('');
  return initials.length >= 2 && label === initials;
}

/** Does the company name show on the home page (title or text)? At least half its words, and the longest one. */
export function nameOnPage(company: string, pageText: string): boolean {
  const words = companyTokens(company);
  if (!words.length) return false;
  const text = pageText.toLowerCase();
  const found = words.filter((w) => text.includes(w));
  const longest = [...words].sort((a, b) => b.length - a.length)[0]!;
  return found.length * 2 >= words.length && found.includes(longest);
}

/** The visible text of an HTML page: the title and the body without tags, scripts or styles. Bounded. */
export function pageText(html: string): { title: string; text: string } {
  const h = html.slice(0, 400_000);
  const title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(h)?.[1] ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
  const metas = [...h.matchAll(/<meta[^>]+content=["']([^"']{1,300})["'][^>]*>/gi)]
    .map((m) => m[1])
    .join(' ');
  const text = h
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ');
  return { title: decodeTitle(title), text: `${title} ${metas} ${text}`.slice(0, 200_000) };
}

function decodeTitle(t: string) {
  return t
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&[a-z#0-9]+;/gi, ' ');
}

/** What the network look-ups found; `null` when they were not run (bad address, or a shared site). */
export interface ProbeResult {
  /** The domain has public addresses. */
  dns: 'ok' | 'no_domain' | 'private' | 'error';
  /** The home page over HTTPS: status code of the last answer, or why it failed. */
  https: { status: number; finalHost: string; title: string; text: string } | { error: string } | null;
}

export type CheckResult = 'pass' | 'warn' | 'fail' | 'info';
export interface CheckLine {
  key: string;
  result: CheckResult;
  text: string;
}

export interface CheckInput {
  website: string | null;
  company: string | null;
  /** The domain of the member's registered e-mail (never the address). */
  emailDomain: string | null;
  /** How many other members of the same panel gave the same website domain. */
  duplicates: number;
}

/**
 * The verdict and its reasons. Failed: the website cannot be a real company site (bad address, no such domain).
 * Verified: the site opens over HTTPS, the company name is given, it matches the site or the domain (or the e-mail
 * domain matches), and no other member gave the same site. Anything else: needs review by a person.
 */
export function evaluate(input: CheckInput, site: ParsedSite | null, probe: ProbeResult | null) {
  const lines: CheckLine[] = [];
  const add = (key: string, result: CheckResult, text: string) => lines.push({ key, result, text });
  const company = input.company && !isPlaceholder(input.company) ? input.company.trim() : null;
  let failed = false;
  let strong = false;

  if (!input.company) add('company', 'warn', 'Company name is not filled.');
  else if (!company)
    add('company', 'warn', `Company name "${input.company.slice(0, 60)}" is not a real name.`);
  else add('company', 'pass', `Company name given: ${company.slice(0, 120)}.`);

  if (!input.website) add('website', 'warn', 'Website is not filled.');
  else if (isPlaceholder(input.website))
    add('website', 'warn', `Website "${input.website.slice(0, 60)}" is not a web address.`);
  else if (site && !site.ok) {
    add('format', 'fail', site.text);
    failed = true;
  } else if (site?.ok) {
    add('format', 'pass', `Web address looks right (${site.host}).`);
    if (site.shared)
      add('shared', 'warn', `${site.domain} is a social or shared site, not the company's own website.`);
  }

  if (site?.ok && !site.shared && probe) {
    if (probe.dns === 'no_domain') {
      add('dns', 'fail', `The domain ${site.domain} does not exist (no DNS record).`);
      failed = true;
    } else if (probe.dns === 'private') {
      add('dns', 'fail', `${site.host} points to a private or internal address, not a public website.`);
      failed = true;
    } else if (probe.dns === 'error')
      add('dns', 'warn', 'The domain could not be looked up just now. Try "Check again" later.');
    else add('dns', 'pass', `The domain ${site.domain} exists.`);

    const h = probe.https;
    if (probe.dns === 'ok' && h) {
      if ('error' in h) add('https', 'warn', `The website did not open over HTTPS: ${h.error}.`);
      else if (h.status >= 200 && h.status < 400) {
        add(
          'https',
          'pass',
          `The website opens over HTTPS (answer ${h.status}${h.finalHost !== site.host ? `, moved to ${h.finalHost}` : ''}).`,
        );
        if (h.title) add('title', 'info', `Page title: "${h.title.slice(0, 120)}".`);
        if (registrable(h.finalHost) !== site.domain && !SHARED_HOSTS.some((s) => h.finalHost.endsWith(s)))
          add(
            'redirect',
            'warn',
            `The website sends visitors on to another domain (${registrable(h.finalHost)}).`,
          );
        if (company) {
          if (nameOnPage(company, h.text)) {
            add('name_on_site', 'pass', 'The company name appears on the website.');
            strong = true;
          } else add('name_on_site', 'info', 'The company name was not found on the home page.');
        }
      } else
        add('https', 'warn', `The website answered with error ${h.status} (it may block automatic checks).`);
    }
  }

  if (site?.ok && !site.shared && company) {
    if (nameInDomain(company, site.domain)) {
      add('name_in_domain', 'pass', `The company name matches the domain ${site.domain}.`);
      strong = true;
    } else add('name_in_domain', 'info', `The company name does not match the domain ${site.domain}.`);
  }

  if (input.emailDomain) {
    if (FREE_MAIL.has(input.emailDomain))
      add(
        'email',
        'info',
        `Signed up with a free e-mail (${input.emailDomain}), so the e-mail says nothing about the company.`,
      );
    else if (site?.ok && registrable(input.emailDomain) === site.domain) {
      add('email', 'pass', `Registered e-mail is on the same domain as the website (${input.emailDomain}).`);
      strong = true;
    } else add('email', 'info', `Registered e-mail domain (${input.emailDomain}) differs from the website.`);
  }

  if (input.duplicates > 0)
    add(
      'duplicate',
      'warn',
      `${input.duplicates} other member${input.duplicates === 1 ? '' : 's'} of this panel gave the same website.`,
    );

  let status: BusinessAutoStatus;
  if (failed) status = 'failed';
  else {
    const httpsOk = lines.some((l) => l.key === 'https' && l.result === 'pass');
    const warns = lines.some((l) => l.result === 'warn');
    status = httpsOk && company && strong && !warns ? 'verified' : 'needs_review';
  }
  return { status, checks: lines };
}
