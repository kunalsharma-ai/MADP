import type { WinBackDays } from '@madp/contracts';
import { supportMailTheme } from '../support/support-mail-template.js';

/**
 * Starting copy for the win-back mailers. Each one is only a draft: an admin edits it on Messages and a second admin
 * approves it before any journey can use it. No points or rewards are promised (live rewards need the owner), and
 * nothing in it says or hints at a health fact, so the words are the same for every panel.
 */
const COPY: Record<
  WinBackDays,
  { subject: string; title: string; lines: string[]; cta: string; eyebrow: string; heading: [string, string] }
> = {
  30: {
    eyebrow: 'We miss you',
    heading: ['Your opinion still ', 'matters to us'],
    subject: 'We miss you at {{panelName}}',
    title: 'It has been a while, {{firstName | default: "there"}}',
    lines: [
      'We have not seen you on {{panelName}} for about a month, and your opinion still matters to us.',
      'New surveys come in every week. Keeping your profile up to date helps us send you the ones that fit you.',
    ],
    cta: 'Check my profile',
  },
  60: {
    eyebrow: 'New surveys',
    heading: ['New surveys are ', 'waiting for you'],
    subject: 'New surveys are waiting for you on {{panelName}}',
    title: 'Surveys are waiting, {{firstName | default: "there"}}',
    lines: [
      'There are new surveys on {{panelName}} since your last visit.',
      'It only takes a minute to sign in and see what is open for you.',
    ],
    cta: 'See my surveys',
  },
  90: {
    eyebrow: 'Last reminder',
    heading: ['We would love to ', 'have you back'],
    subject: 'A last reminder from {{panelName}}',
    title: 'Still want to hear from us, {{firstName | default: "there"}}?',
    lines: [
      'You have not been active on {{panelName}} for about three months.',
      'If you would like to keep taking part, sign in any time. If you would rather not get these e-mails, you can change that below.',
    ],
    cta: 'Go to my account',
  },
};

/** Plain picture discs from the panels' own mailer packs. T2O's own art shows points, which these mails never promise. */
const DISCS = { 30: 'd-mail.png', 60: 'd-survey.png', 90: 'd-clock.png' } as const;
const MHO_DISCS = { 30: 'chat.png', 60: 'survey.png', 90: 'mail.png' } as const;
const ART: Record<string, (days: WinBackDays) => string> = {
  t2o: (d) => `/mailers/mfr-system/heroes/${DISCS[d]}`,
  mfr: (d) => `/mailers/mfr-system/heroes/${DISCS[d]}`,
  mho: (d) => `/mailers/mho-patient/discs/${MHO_DISCS[d]}`,
};

/**
 * Where a draft that carries its own logo and design takes the legal footer and privacy link. The studio fills it from
 * Brands & settings each time it renders the mail; a body without it is wrapped in the plain logo and footer instead.
 */
export const LEGAL_SLOT = '<!-- madp:legal-footer -->';

const FONT = `Inter,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;
const HEAD = `Manrope,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;

/**
 * The win-back mail in the panel's own design: its logo, colours and pictures (the same look as its survey, support
 * and account mails). MHO's is one design for all its members, so it names no segment.
 */
export function winBackDraft(days: WinBackDays, panel: string): { subject: string; bodyHtml: string; bodyText: string } {
  const c = COPY[days];
  const th = supportMailTheme(panel);
  const url = days === 30 ? '{{profileUrl}}' : '{{accountUrl}}';
  const art = ART[panel]?.(days);
  const font = (size: number, color: string, extra = '') =>
    `font-family:${FONT};font-size:${size}px;line-height:1.6;color:${color};${extra}`;
  const logo = th.logo
    ? `<img src="${th.logo}" width="${th.logoWidth}" alt="{{panelName}}" style="display:block;border:0;width:${th.logoWidth}px;max-width:100%;height:auto">`
    : `<span style="font-family:${HEAD};font-size:22px;font-weight:800;color:${th.ink}">{{panelName}}</span>`;
  const bodyHtml = `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${c.subject}</title>
<style>
body{margin:0!important;padding:0!important;width:100%!important}
table,td{mso-table-lspace:0pt;mso-table-rspace:0pt}
@media screen and (max-width:600px){
.wrap{width:100%!important}
.px{padding-left:20px!important;padding-right:20px!important}
.out{padding-left:12px!important;padding-right:12px!important}
.stack{display:block!important;width:100%!important;box-sizing:border-box}
.art{padding:22px 0 0!important}
.words{padding:12px 22px 26px!important}
}
</style>
</head>
<body style="margin:0;padding:0;background-color:#FFFFFF">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${c.lines[0]}</div>
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#FFFFFF"><tr><td align="center">
<table role="presentation" class="wrap" width="600" border="0" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;margin:0 auto">
<tr><td class="px" style="padding:22px 32px 14px"><a href="{{accountUrl}}" style="text-decoration:none">${logo}</a></td></tr>
<tr><td class="out" style="padding:4px 22px 0">
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="${th.stage}" style="background-color:${th.stage};background-image:${th.stageGradient};border-radius:26px" dir="rtl"><tr>
${art ? `<td dir="ltr" width="${th.artSize + 20}" valign="middle" align="center" class="stack art" style="padding:20px 18px 20px 0;width:${th.artSize + 20}px"><img src="${art}" width="${th.artSize}" height="${th.artSize}" alt="" style="display:block;border:0;margin:0 auto"></td>\n` : ''}<td dir="ltr" valign="middle" class="stack words" style="padding:32px 8px 32px 30px;text-align:left">
<p style="margin:0 0 10px;${font(12, th.highlight, 'font-weight:700;letter-spacing:.08em;text-transform:uppercase')}">${c.eyebrow}</p>
<h1 style="margin:0;font-family:${HEAD};font-size:27px;line-height:1.2;font-weight:800;color:#FFFFFF">${c.heading[0]}<span style="color:${th.highlight}">${c.heading[1]}</span>.</h1>
</td></tr></table>
</td></tr>
<tr><td class="px" style="padding:28px 32px 0">
<h2 style="margin:0 0 10px;font-family:${HEAD};font-size:21px;line-height:1.3;font-weight:800;color:${th.ink}">${c.title}</h2>
${c.lines.map((l) => `<p style="margin:0 0 14px;${font(15, th.text)}">${l}</p>`).join('\n')}
<table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin:24px auto 20px"><tr><td align="center">
<!--[if mso]><v:roundrect href="${url}" style="height:50px;v-text-anchor:middle;width:280px" arcsize="50%" stroke="f" fillcolor="${th.button}"><center style="color:#FFFFFF;font-family:Arial,sans-serif;font-size:16px;font-weight:bold">${c.cta}</center></v:roundrect><![endif]-->
<!--[if !mso]><!--><a href="${url}" style="background-color:${th.button};background-image:${th.buttonGradient};border-radius:999px;padding:15px 38px;display:inline-block;${font(16, '#FFFFFF', 'font-weight:700;text-decoration:none;line-height:1.2')}">${c.cta} &#8594;</a><!--<![endif]-->
</td></tr></table>
<p style="margin:0;${font(15, th.ink, 'font-weight:600')}">Thank you,<br>Team {{panelName}}</p>
</td></tr>
<tr><td class="px" align="center" style="padding:26px 32px 28px;text-align:center;${font(12, th.muted)}">
You get this because you are a member of {{panelName}}.<br>
<a href="{{preferencesUrl}}" style="color:${th.accent}">E-mail preferences</a> &middot; <a href="{{unsubscribeUrl}}" style="color:${th.accent}">Unsubscribe</a><br>
${LEGAL_SLOT}
</td></tr>
</table>
</td></tr></table>
</body>
</html>
`;
  return { subject: c.subject, bodyHtml, bodyText: winBackText(days) };
}

function winBackText(days: WinBackDays): string {
  const c = COPY[days];
  return [
    c.title,
    '',
    ...c.lines.flatMap((l) => [l, '']),
    `${c.cta}: ${days === 30 ? '{{profileUrl}}' : '{{accountUrl}}'}`,
    '',
    'You get this because you are a member of {{panelName}}.',
    'E-mail preferences: {{preferencesUrl}}',
    'Unsubscribe: {{unsubscribeUrl}}',
  ].join('\n');
}

/**
 * A draft made before 31 Dec 2026 that nobody has reworded: the same words in MADP's plain indigo box. Its next draft
 * can take the panel's design. One with changed words is the admin's own and is left alone.
 */
export function isPlainWinBack(days: WinBackDays, v: { subject: string; bodyHtml: string; bodyText: string }): boolean {
  const c = COPY[days];
  return (
    v.subject === c.subject &&
    v.bodyText === winBackText(days) &&
    v.bodyHtml.includes('<td style="background:#4f46e5;color:#ffffff;padding:20px 28px') &&
    [c.title, ...c.lines, c.cta].every((x) => v.bodyHtml.includes(`>${x}<`))
  );
}
