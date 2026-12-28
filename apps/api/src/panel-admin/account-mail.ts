import { assertFilled, supportMailTheme, type SupportMailBrand } from '../support/support-mail-template.js';

/**
 * The account mails (14 Dec 2026, Kunal: "jiska account ham delete kar rahe us user ko mail bhi toh jaani chahiye"):
 * a polite, branded e-mail that tells a member what MADP just did to their account from Data requests. Same look as
 * the panel's support and guardian mails (its own colours, wordmark and artwork, legal footer and privacy link), with
 * a plain-text part.
 *
 * - hold:        the account is on hold, with no end date.
 * - deactivate:  the account is switched off for 30/60/90 days and comes back by itself on `until`.
 * - delete:      the account is deleted; the member can still ask support to restore it until `restoreUntil`, and it
 *                is deleted for good after `until`.
 * - purged:      the account is now deleted for good (sent with the address read before the purge).
 * - reactivate:  the account is active again (Carry out, the end of a deactivation, an early end or a restore).
 * - merged:      two accounts of the same person were joined; this one stays and the duplicate is closed (28 Dec 2026).
 *
 * It is a service message about the member's own account, not marketing: no opt-in, no unsubscribe link. Every value
 * is fixed text, the brand's settings, a date or the admin's optional note for the member, so nothing can go out with a
 * {placeholder} left in.
 */
export const ACCOUNT_MAIL_KINDS = ['hold', 'deactivate', 'delete', 'purged', 'reactivate', 'merged'] as const;
export type AccountMailKind = (typeof ACCOUNT_MAIL_KINDS)[number];

export interface AccountMailInput {
  kind: AccountMailKind;
  /** The member's first name, or empty. */
  firstName?: string | null;
  /** deactivate: the day it comes back. delete: the day it can be deleted for good. */
  until?: Date | null;
  /** deactivate: 30, 60 or 90. delete: the 30- or 60-day window. */
  days?: number | null;
  /** delete: the last day support can restore the account. */
  restoreUntil?: Date | null;
  /** The admin's note for the member (Data requests, "Note for the member"), or empty. */
  note?: string | null;
  /** When it happened (the mail's "since" date). */
  at: Date;
}

/** Hero artwork per panel and kind, from the panels' own mailer packs (plain icon discs, no words baked in). */
const ART: Record<string, Record<AccountMailKind, string>> = {
  t2o: {
    hold: '/mailers/mfr-system/heroes/d-shield.png',
    deactivate: '/mailers/mfr-system/heroes/d-shield.png',
    delete: '/mailers/mfr-system/heroes/d-shield.png',
    purged: '/mailers/mfr-system/heroes/d-shield.png',
    reactivate: '/mailers/t2o/heroes/02-welcome.png',
    merged: '/mailers/mfr-system/heroes/d-check.png',
  },
  mfr: {
    hold: '/mailers/mfr-system/heroes/d-key.png',
    deactivate: '/mailers/mfr-system/heroes/d-clock.png',
    delete: '/mailers/mfr-system/heroes/d-user.png',
    purged: '/mailers/mfr-system/heroes/d-user.png',
    reactivate: '/mailers/mfr-system/heroes/d-check.png',
    merged: '/mailers/mfr-system/heroes/d-user.png',
  },
  mho: {
    hold: '/mailers/mho-patient/discs/lock.png',
    deactivate: '/mailers/mho-patient/discs/lock.png',
    delete: '/mailers/mho-patient/discs/shield.png',
    purged: '/mailers/mho-patient/discs/shield.png',
    reactivate: '/mailers/mho-patient/discs/badge.png',
    merged: '/mailers/mho-patient/discs/badge.png',
  },
};

const FONT = `Inter,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;
const HEAD = `Manrope,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;
const esc = (x: string) => x.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** "14 December 2026" (UTC), or "" for no date. */
export function mailDate(d: Date | null | undefined): string {
  return d
    ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    : '';
}

/** "Asha K." -> "Asha"; anything odd -> "". */
export function memberFirst(name: string | null | undefined): string {
  const first =
    String(name ?? '')
      .trim()
      .split(/\s+/)[0] ?? '';
  return /^[\p{L}][\p{L}'-]{0,39}$/u.test(first) ? first : '';
}

export function accountMailSubject(brand: Pick<SupportMailBrand, 'name'>, kind: AccountMailKind) {
  switch (kind) {
    case 'hold':
      return `Your ${brand.name} account is on hold`;
    case 'deactivate':
      return `Your ${brand.name} account is deactivated for now`;
    case 'delete':
      return `Your ${brand.name} account has been deleted`;
    case 'purged':
      return `Your ${brand.name} account is now deleted for good`;
    case 'reactivate':
      return `Welcome back: your ${brand.name} account is active again`;
    case 'merged':
      return `Your ${brand.name} accounts are now merged into one`;
  }
}

interface Words {
  eyebrow: string;
  /** Heading with one highlighted part: [before, highlight, after]. */
  heading: [string, string, string];
  sub: string;
  intro: string;
  /** The facts card: label and value. */
  facts: [string, string][];
  /** The info box: title and text. */
  infoTitle: string;
  info: string;
  pills: string[];
  /** Status dot colour key. */
  good: boolean;
  preheader: string;
}

function words(brand: SupportMailBrand, m: AccountMailInput): Words {
  const since = mailDate(m.at);
  const until = mailDate(m.until);
  const restore = mailDate(m.restoreUntil);
  const help = brand.supportEmail
    ? `If you did not ask for this, or you have a question, write to us at ${brand.supportEmail} and we will help.`
    : 'If you did not ask for this, or you have a question, reply to this e-mail and we will help.';
  switch (m.kind) {
    case 'hold':
      return {
        eyebrow: 'Account on hold',
        heading: ['Your account is ', 'on hold', '.'],
        sub: `We have paused your ${brand.name} account.`,
        intro: `We have put your ${brand.name} account on hold. While it is on hold you cannot sign in, and we will not send you surveys. Your points and your profile stay safe.`,
        facts: [
          ['Status', 'On hold'],
          ['Since', since],
          ['Your points', 'Kept safe'],
        ],
        infoTitle: 'Want it back?',
        info: `Your account stays on hold until our team switches it back on. ${help}`,
        pills: ['On hold', `Since ${since}`],
        good: false,
        preheader: `Your ${brand.name} account is on hold. Your points and profile stay safe.`,
      };
    case 'deactivate':
      return {
        eyebrow: 'Account deactivated',
        heading: ['Your account is taking a ', 'break', '.'],
        sub: until
          ? `It comes back by itself on ${until}.`
          : 'It comes back by itself when the break is over.',
        intro: `We have deactivated your ${brand.name} account${m.days ? ` for ${m.days} days` : ''}. Until then you cannot sign in, and we will not send you surveys. Your points and your profile stay safe.`,
        facts: [
          ['Status', 'Deactivated'],
          ['Since', since],
          ['Active again on', until || 'When the break is over'],
          ['Your points', 'Kept safe'],
        ],
        infoTitle: 'Nothing to do',
        info: `We switch your account back on by itself${until ? ` on ${until}` : ''} and let you know by e-mail. ${help}`,
        pills: ['Deactivated', ...(m.days ? [`${m.days} days`] : []), ...(until ? [`Back on ${until}`] : [])],
        good: false,
        preheader: `Your ${brand.name} account is deactivated${until ? ` until ${until}` : ''}. Your points and profile stay safe.`,
      };
    case 'delete':
      return {
        eyebrow: 'Account deleted',
        heading: ['Your account has been ', 'deleted', '.'],
        sub: 'You are signed out and can no longer sign in.',
        intro: `We have deleted your ${brand.name} account. You cannot sign in any more, and we will not send you surveys.`,
        facts: [
          ['Status', 'Deleted'],
          ['Deleted on', since],
          ...(restore ? ([['Change of mind possible until', restore]] as [string, string][]) : []),
          ...(until ? ([['Deleted for good after', until]] as [string, string][]) : []),
        ],
        infoTitle: 'Changed your mind?',
        info: `${
          restore
            ? `Until ${restore} our support team can still bring your account back.`
            : 'For a short time our support team can still bring your account back.'
        } ${
          brand.supportEmail
            ? `Write to ${brand.supportEmail} from this e-mail address.`
            : 'Reply to this e-mail.'
        }${until ? ` After ${until} the account can be deleted for good, and that cannot be undone.` : ''}`,
        pills: ['Deleted', ...(restore ? [`Restore until ${restore}`] : [])],
        good: false,
        preheader: `Your ${brand.name} account has been deleted.${restore ? ` You can still change your mind until ${restore}.` : ''}`,
      };
    case 'purged':
      return {
        eyebrow: 'Deleted for good',
        heading: ['Your account is now ', 'deleted for good', '.'],
        sub: 'This is the last e-mail you will get about it.',
        intro: `As planned, your ${brand.name} account has now been deleted for good. It cannot be restored.`,
        facts: [
          ['Status', 'Deleted for good'],
          ['On', since],
        ],
        infoTitle: 'Thank you',
        info: `Thank you for the time you gave to ${brand.name}. You are always welcome to join again with a new account.${
          brand.supportEmail ? ` Questions? Write to ${brand.supportEmail}.` : ''
        }`,
        pills: ['Deleted for good', since],
        good: false,
        preheader: `Your ${brand.name} account has now been deleted for good.`,
      };
    case 'reactivate':
      return {
        eyebrow: 'Welcome back',
        heading: ['Your account is ', 'active again', '.'],
        sub: 'You can sign in and take surveys again.',
        intro: `Good news: your ${brand.name} account is active again. You can sign in, take surveys and earn rewards as before.`,
        facts: [
          ['Status', 'Active'],
          ['Since', since],
        ],
        infoTitle: 'Good to know',
        info: `Your points and your profile are just as you left them. ${
          brand.supportEmail
            ? `If you did not expect this, write to us at ${brand.supportEmail}.`
            : 'If you did not expect this, reply to this e-mail.'
        }`,
        pills: ['Active again', since],
        good: true,
        preheader: `Your ${brand.name} account is active again. Sign in any time.`,
      };
    case 'merged':
      return {
        eyebrow: 'Accounts merged',
        heading: ['Your accounts are now ', 'merged', '.'],
        sub: 'One person, one account. Nothing you earned is lost.',
        intro: `We found more than one ${brand.name} account in your name. We do not allow duplicate accounts, so we have merged them into this one and closed the other.`,
        facts: [
          ['Status', 'Merged into one account'],
          ['Merged on', since],
          ['Your points', 'Moved to this account'],
        ],
        infoTitle: 'What to do now',
        info: `Please sign in with this e-mail address from now on, and do not open another account. ${
          brand.supportEmail
            ? `If this looks wrong to you, write to us at ${brand.supportEmail} and we will check it.`
            : 'If this looks wrong to you, reply to this e-mail and we will check it.'
        }`,
        pills: ['Merged', since],
        good: true,
        preheader: `Your duplicate ${brand.name} account was merged into this one. Your points moved with it.`,
      };
  }
}

export function renderAccountMail(brand: SupportMailBrand, m: AccountMailInput) {
  const th = supportMailTheme(brand.code);
  const w = words(brand, m);
  const subject = accountMailSubject(brand, m.kind);
  const first = (m.firstName ?? '').trim();
  const greeting = first ? `Hi ${first},` : 'Hello,';
  const note = (m.note ?? '').trim();
  const button =
    (m.kind === 'reactivate' || m.kind === 'merged') && brand.siteUrl
      ? { label: 'Sign in to my account', url: brand.siteUrl }
      : null;

  // ---- Plain text ----
  const text = [
    `${brand.name.toUpperCase()} · ${w.eyebrow.toUpperCase()}`,
    greeting,
    w.intro,
    ...(note ? [`A note from our team: ${note}`] : []),
    w.facts.map(([k, v]) => `${k}: ${v}`).join('\n'),
    `${w.infoTitle}\n${w.info}`,
    ...(button ? [`${button.label}: ${button.url}`] : []),
    `Thank you,\n${brand.signature}`,
    '--',
    brand.legalFooter ?? '',
    brand.privacyUrl ? `Privacy policy: ${brand.privacyUrl}` : '',
    `This is a service e-mail about your ${brand.name} account. We send it even if you do not get our newsletters.`,
  ]
    .filter(Boolean)
    .join('\n\n');

  // ---- HTML ----
  const asset = (path: string | null | undefined) =>
    path && brand.assetOrigin ? `${brand.assetOrigin}${path}` : null;
  const art = asset(brand.code ? ART[brand.code]?.[m.kind] : null);
  const font = (size: number, color: string, extra = '') =>
    `font-family:${FONT};font-size:${size}px;line-height:1.6;color:${color};${extra}`;
  const p = (s: string, color = th.text, size = 15) =>
    `<p style="margin:0 0 12px;${font(size, color)}">${s}</p>`;
  const pill = (label: string, dot: string) =>
    `<td style="padding:0 8px 8px 0"><table role="presentation" border="0" cellpadding="0" cellspacing="0"><tr><td style="background-color:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.4);border-radius:999px;padding:6px 13px;${font(
      12.5,
      '#FFFFFF',
      'font-weight:600;white-space:nowrap;line-height:1.3',
    )}"><span style="color:${dot}">&#9679;</span>&nbsp; ${esc(label)}</td></tr></table></td>`;
  const dot = w.good ? th.ok : th.accent;

  const logo = brand.logoUrl
    ? `<img src="${esc(brand.logoUrl)}" width="${th.logoWidth}" alt="${esc(brand.name)}" style="display:block;border:0;width:${th.logoWidth}px;max-width:100%;height:auto;${font(20, th.ink, 'font-weight:800')}">`
    : `<span style="font-family:${HEAD};font-size:22px;font-weight:800;color:${th.ink}">${esc(brand.name)}</span>`;
  const topBar = `<tr><td class="px" style="padding:22px 32px 14px"><table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0"><tr>
<td valign="middle">${brand.siteUrl ? `<a href="${esc(brand.siteUrl)}" style="text-decoration:none">${logo}</a>` : logo}</td>
<td valign="middle" align="right"><table role="presentation" border="0" cellpadding="0" cellspacing="0" align="right"><tr><td style="border:1px solid #E1E6F5;border-radius:999px;padding:6px 12px;background-color:#FFFFFF;${font(
    12,
    th.ink,
    'font-weight:600;white-space:nowrap;line-height:1.3',
  )}"><span style="color:${dot}">&#9679;</span>&nbsp; Your account</td></tr></table></td>
</tr></table></td></tr>`;

  const [h1, h2, h3] = w.heading;
  const heading = `${esc(h1)}<span style="color:${th.highlight}">${esc(h2)}</span>${esc(h3)}`;
  const pillDots = ['#FFD872', '#FFFFFF', '#7CF0C5'];
  const stage = `<tr><td class="stage-out" style="padding:4px 22px 0">
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="${th.stage}" style="background-color:${th.stage};background-image:${th.stageGradient};border-radius:26px">
<tr><td style="padding:0"><table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" dir="rtl"><tr>
${
  art
    ? `<td dir="ltr" width="${th.artSize + 20}" valign="middle" align="center" class="stack art-cell" style="padding:22px 18px 6px 0;width:${th.artSize + 20}px"><img class="art" src="${esc(art)}" width="${th.artSize}" height="${th.artSize}" alt="" style="display:block;border:0;width:${th.artSize}px;height:${th.artSize}px;margin:0 auto"></td>`
    : ''
}
<td dir="ltr" valign="middle" class="stack stage-text" style="padding:30px 8px 8px 30px;text-align:left">
<table role="presentation" border="0" cellpadding="0" cellspacing="0" style="margin:0 0 14px"><tr><td bgcolor="#FFFFFF" style="background-color:#FFFFFF;border-radius:14px 14px 14px 4px;padding:6px 12px;${font(
    11,
    th.eyebrow,
    'font-weight:700;letter-spacing:.08em;text-transform:uppercase;white-space:nowrap;line-height:1.3',
  )}">${esc(w.eyebrow)}</td></tr></table>
<h1 class="h1" style="margin:0 0 12px;font-family:${HEAD};font-size:27px;line-height:1.2;font-weight:800;color:#FFFFFF;letter-spacing:-0.02em">${heading}</h1>
<p class="stage-sub" style="margin:0;${font(15, th.stageText)}">${esc(w.sub)}</p>
</td></tr></table></td></tr>
<tr><td class="facts-pad" style="padding:12px 22px 20px 26px"><table role="presentation" border="0" cellpadding="0" cellspacing="0"><tr>${w.pills
    .map((l, i) => pill(l, pillDots[i % pillDots.length]!))
    .join('')}</tr></table></td></tr>
</table></td></tr>`;

  const noteHtml = note
    ? `<p style="margin:6px 0 6px;${font(12, th.muted, 'font-weight:600')}">${esc(brand.name)} team &middot; A note for you</p>
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0"><tr><td bgcolor="${th.soft}" style="background-color:${th.soft};border:1px solid ${th.softBorder};border-radius:4px 18px 18px 18px;padding:16px 20px 6px">${p(
        esc(note).replace(/\n/g, '<br>'),
        th.ink,
      )}</td></tr></table>`
    : '';

  const row = (k: string, v: string, last: boolean) =>
    `<tr><td style="padding:10px 0;${last ? '' : 'border-bottom:1px dashed #E1E6F5;'}${font(14, th.muted)}" width="45%">${esc(k)}</td><td style="padding:10px 0;${last ? '' : 'border-bottom:1px dashed #E1E6F5;'}${font(
      15,
      k === 'Status' ? (w.good ? th.ok : th.accent) : th.ink,
      'font-weight:700',
    )}">${esc(v)}</td></tr>`;
  const factsCard = `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="margin:22px 0 0"><tr><td height="4" bgcolor="${th.accent}" style="height:4px;line-height:4px;font-size:4px;background-color:${th.accent};background-image:${th.buttonGradient};border-radius:14px 14px 0 0">&nbsp;</td></tr>
<tr><td style="border:1px solid #E1E6F5;border-top:0;border-radius:0 0 14px 14px;padding:16px 22px 10px">
<p style="margin:0 0 4px;${font(11, th.muted, 'font-weight:700;letter-spacing:.1em;text-transform:uppercase')}">Your account</p>
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0">${w.facts
    .map(([k, v], i) => row(k, v, i === w.facts.length - 1))
    .join('')}</table></td></tr></table>`;

  const info = `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="margin:20px 0 0"><tr><td bgcolor="${th.soft}" style="background-color:${th.soft};border:1px solid ${th.softBorder};border-radius:16px;padding:16px 22px">
<p style="margin:0 0 4px;${font(15, th.ink, 'font-weight:700')}">${esc(w.infoTitle)}</p><p style="margin:0;${font(14, th.text)}">${esc(w.info)}</p></td></tr></table>`;

  const buttonHtml = button
    ? `<table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin:24px auto 4px"><tr><td align="center">
<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${esc(
        button.url,
      )}" style="height:50px;v-text-anchor:middle;width:280px" arcsize="50%" stroke="f" fillcolor="${th.button}"><w:anchorlock/><center style="color:#FFFFFF;font-family:Arial,sans-serif;font-size:16px;font-weight:bold">${button.label} &#8594;</center></v:roundrect><![endif]-->
<!--[if !mso]><!--><table role="presentation" border="0" cellpadding="0" cellspacing="0"><tr><td class="btn" bgcolor="${th.button}" style="background-color:${th.button};background-image:${th.buttonGradient};border-radius:999px;padding:15px 38px;text-align:center"><a href="${esc(
        button.url,
      )}" style="${font(16, '#FFFFFF', 'font-weight:700;text-decoration:none;display:inline-block;line-height:1.2')}">${button.label} &#8594;</a></td></tr></table><!--<![endif]-->
</td></tr></table>`
    : '';

  const signOff = `<table role="presentation" border="0" cellpadding="0" cellspacing="0" style="margin:24px 0 0"><tr><td style="background-color:${th.soft};border:1px solid ${th.softBorder};border-radius:4px 16px 16px 16px;padding:12px 18px">
<p style="margin:0;${font(15, th.ink, 'font-weight:700;line-height:1.4')}">${m.kind === 'reactivate' ? 'Good to have you back.' : 'Thank you for being with us.'}</p>
<p style="margin:2px 0 0;${font(13, th.accent, 'font-weight:600;line-height:1.4')}">&#8212; ${esc(brand.signature)}</p></td></tr></table>`;

  const footerCard = `<tr><td class="stage-out" style="padding:28px 22px 0"><table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="${th.footer}" style="background-color:${th.footer};border-radius:22px"><tr><td align="center" style="padding:24px 26px;text-align:center">
<p style="margin:0 0 4px;font-family:${HEAD};font-size:22px;font-weight:800;letter-spacing:.06em;color:${th.ink}">${esc(brand.name)}</p>
${th.tagline ? `<p style="margin:0 0 12px;${font(13, th.accent, 'font-weight:600')}">${esc(th.tagline)}</p>` : ''}
${
  brand.supportEmail
    ? `<p style="margin:0 0 10px;${font(14, th.text)}">Questions? Write to <a href="mailto:${esc(brand.supportEmail)}" style="color:${th.accent};font-weight:600">${esc(brand.supportEmail)}</a></p>`
    : ''
}
${brand.privacyUrl ? `<p style="margin:0;${font(13, th.ink)}"><a href="${esc(brand.privacyUrl)}" style="color:${th.ink};font-weight:600;text-decoration:none">Privacy policy</a></p>` : ''}
</td></tr></table></td></tr>`;
  const legal = `<tr><td class="px" align="center" style="padding:18px 32px 28px;text-align:center;${font(12, th.muted)}">This is a service e-mail about your ${esc(
    brand.name,
  )} account. We send it even if you do not get our newsletters.${brand.legalFooter ? `<br>${esc(brand.legalFooter)}` : ''}${
    brand.privacyUrl
      ? `<br><a href="${esc(brand.privacyUrl)}" style="color:${th.muted}">Privacy policy</a>`
      : ''
  }</td></tr>`;

  const html = `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="x-apple-disable-message-reformatting"><meta name="format-detection" content="telephone=no,address=no,email=no,date=no,url=no"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><title>${esc(
    subject,
  )}</title><!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:AllowPNG/><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><style>td,th,p,a,span,h1,h2{font-family:'Segoe UI',Arial,sans-serif!important}</style><![endif]--><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&amp;family=Manrope:wght@700;800&amp;display=swap" rel="stylesheet"><style>
body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
table,td{mso-table-lspace:0pt;mso-table-rspace:0pt}
img{-ms-interpolation-mode:bicubic;border:0;outline:none;text-decoration:none}
body{margin:0!important;padding:0!important;width:100%!important;background:#FFFFFF}
a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important}
@media screen and (max-width:600px){
.wrap{width:100%!important;max-width:100%!important}
.px{padding-left:20px!important;padding-right:20px!important}
.stage-out{padding-left:12px!important;padding-right:12px!important}
.stack{display:block!important;width:100%!important;max-width:100%!important;box-sizing:border-box}
.art-cell{padding:22px 0 0!important;text-align:center!important}
.art{width:150px!important;height:150px!important}
.stage-text{padding:12px 22px 4px!important}
.h1{font-size:23px!important}
.facts-pad{padding:10px 18px 18px!important}
}
:root{color-scheme:light only;supported-color-schemes:light only}
</style></head><body style="margin:0;padding:0;background-color:#FFFFFF;width:100%"><div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all">${esc(
    w.preheader,
  )}</div>
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#FFFFFF" style="background-color:#FFFFFF"><tr><td align="center" style="padding:0">
<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" class="wrap" width="600" border="0" cellpadding="0" cellspacing="0" align="center" style="width:600px;max-width:600px;margin:0 auto;background-color:#FFFFFF">
${topBar}
${stage}
<tr><td class="px" style="padding:28px 32px 0"><h2 style="margin:0 0 10px;font-family:${HEAD};font-size:21px;line-height:1.3;font-weight:800;color:${th.ink}">${esc(greeting)}</h2>${p(esc(w.intro))}${noteHtml}${factsCard}${info}${buttonHtml}${signOff}</td></tr>
${footerCard}
${legal}
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
  assertFilled(subject, text, html);
  return { subject, text, html };
}
