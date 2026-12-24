import type { SurveyDeliveryKind } from '@madp/contracts';
import { memberFirst, mailDate } from '../panel-admin/account-mail.js';
import { assertFilled, supportMailTheme, type SupportMailBrand } from '../support/support-mail-template.js';

/**
 * The survey mail a member gets when Supply360 invites them (24 Dec 2026): invitation, reminder or reinvite, in their
 * own panel's colours, wordmark and artwork, with one button to the survey. It names no client, topic or reward, so it
 * can't promise points MADP does not credit or hint at a member's health.
 */
export interface SurveyMailInput {
  kind: SurveyDeliveryKind;
  firstName?: string | null;
  link: string;
  minutes: number | null;
  closesAt: Date | null;
  unsubscribeUrl: string;
}

const ART: Record<string, string> = {
  // T2O's own survey picture shows a points coin, and this mail promises none: the plain survey disc instead.
  t2o: '/mailers/mfr-system/heroes/d-survey.png',
  mfr: '/mailers/mfr-system/heroes/d-survey.png',
  mho: '/mailers/mho-patient/discs/survey.png',
};
const FONT = `Inter,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;
const HEAD = `Manrope,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;
const esc = (x: string) => x.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function words(kind: SurveyDeliveryKind, name: string) {
  switch (kind) {
    case 'invitation':
      return {
        subject: `A new survey is ready for you at ${name}`,
        eyebrow: 'New survey',
        heading: ['A new survey is ', 'ready for you'],
        intro: `We have a new survey that fits your ${name} profile, and we would love to hear what you think.`,
        button: 'Start the survey',
      };
    case 'reminder':
      return {
        subject: `Reminder: your ${name} survey is still open`,
        eyebrow: 'Friendly reminder',
        heading: ['Your survey is ', 'still open'],
        intro: `A little while ago we invited you to a ${name} survey. It is still open, and your opinion would really help.`,
        button: 'Take the survey',
      };
    case 'reinvite':
      return {
        subject: `You can still finish your ${name} survey`,
        eyebrow: 'Almost there',
        heading: ['You can still ', 'finish your survey'],
        intro: `You opened a ${name} survey but did not get to the end. There is still time to finish it.`,
        button: 'Continue the survey',
      };
  }
}

export function renderSurveyMail(brand: SupportMailBrand, m: SurveyMailInput) {
  const th = supportMailTheme(brand.code);
  const w = words(m.kind, brand.name);
  const first = memberFirst(m.firstName);
  const greeting = first ? `Hi ${first},` : 'Hello,';
  const facts: [string, string][] = [
    ...(m.minutes ? ([['Time needed', `About ${Math.max(1, Math.round(m.minutes))} minutes`]] as [string, string][]) : []),
    ...(m.closesAt ? ([['Open until', mailDate(m.closesAt)]] as [string, string][]) : []),
  ];
  const note = 'This link is personal to you, so please do not forward it. Surveys can close early once enough people have answered.';
  const why = `You get this e-mail because you are a member of ${brand.name}.`;

  const text = [
    greeting,
    w.intro,
    ...(facts.length ? [facts.map(([k, v]) => `${k}: ${v}`).join('\n')] : []),
    `${w.button}: ${m.link}`,
    note,
    `Thank you,\n${brand.signature}`,
    '--',
    why,
    `Unsubscribe: ${m.unsubscribeUrl}`,
    brand.legalFooter ?? '',
    brand.privacyUrl ? `Privacy policy: ${brand.privacyUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const font = (size: number, color: string, extra = '') =>
    `font-family:${FONT};font-size:${size}px;line-height:1.6;color:${color};${extra}`;
  const artPath = brand.code ? ART[brand.code] : undefined;
  const art = artPath && brand.assetOrigin ? `${brand.assetOrigin}${artPath}` : null;
  const logo = brand.logoUrl
    ? `<img src="${esc(brand.logoUrl)}" width="${th.logoWidth}" alt="${esc(brand.name)}" style="display:block;border:0;width:${th.logoWidth}px;max-width:100%;height:auto">`
    : `<span style="font-family:${HEAD};font-size:22px;font-weight:800;color:${th.ink}">${esc(brand.name)}</span>`;
  const href = esc(m.link);
  const html = `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${esc(w.subject)}</title><style>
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
</style></head><body style="margin:0;padding:0;background-color:#FFFFFF"><div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${esc(w.intro)}</div>
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#FFFFFF"><tr><td align="center">
<table role="presentation" class="wrap" width="600" border="0" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;margin:0 auto">
<tr><td class="px" style="padding:22px 32px 14px">${brand.siteUrl ? `<a href="${esc(brand.siteUrl)}" style="text-decoration:none">${logo}</a>` : logo}</td></tr>
<tr><td class="out" style="padding:4px 22px 0"><table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="${th.stage}" style="background-color:${th.stage};background-image:${th.stageGradient};border-radius:26px" dir="rtl"><tr>
${art ? `<td dir="ltr" width="${th.artSize + 20}" valign="middle" align="center" class="stack art" style="padding:20px 18px 20px 0;width:${th.artSize + 20}px"><img src="${esc(art)}" width="${th.artSize}" height="${th.artSize}" alt="" style="display:block;border:0;margin:0 auto"></td>` : ''}
<td dir="ltr" valign="middle" class="stack words" style="padding:32px 8px 32px 30px;text-align:left">
<p style="margin:0 0 10px;${font(12, th.highlight, 'font-weight:700;letter-spacing:.08em;text-transform:uppercase')}">${esc(w.eyebrow)}</p>
<h1 style="margin:0;font-family:${HEAD};font-size:27px;line-height:1.2;font-weight:800;color:#FFFFFF">${esc(w.heading[0]!)}<span style="color:${th.highlight}">${esc(w.heading[1]!)}</span>.</h1>
</td></tr></table></td></tr>
<tr><td class="px" style="padding:28px 32px 0">
<h2 style="margin:0 0 10px;font-family:${HEAD};font-size:21px;line-height:1.3;font-weight:800;color:${th.ink}">${esc(greeting)}</h2>
<p style="margin:0 0 16px;${font(15, th.text)}">${esc(w.intro)}</p>
${
  facts.length
    ? `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="${th.soft}" style="background-color:${th.soft};border:1px solid ${th.softBorder};border-radius:16px"><tr><td style="padding:12px 22px"><table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0">${facts
        .map(([k, v]) => `<tr><td width="45%" style="padding:6px 0;${font(14, th.muted)}">${esc(k)}</td><td style="padding:6px 0;${font(15, th.ink, 'font-weight:700')}">${esc(v)}</td></tr>`)
        .join('')}</table></td></tr></table>`
    : ''
}
<table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin:24px auto 20px"><tr><td align="center">
<!--[if mso]><v:roundrect href="${href}" style="height:50px;v-text-anchor:middle;width:280px" arcsize="50%" stroke="f" fillcolor="${th.button}"><center style="color:#FFFFFF;font-family:Arial,sans-serif;font-size:16px;font-weight:bold">${esc(w.button)}</center></v:roundrect><![endif]-->
<!--[if !mso]><!--><a href="${href}" style="background-color:${th.button};background-image:${th.buttonGradient};border-radius:999px;padding:15px 38px;display:inline-block;${font(16, '#FFFFFF', 'font-weight:700;text-decoration:none;line-height:1.2')}">${esc(w.button)} &#8594;</a><!--<![endif]-->
</td></tr></table>
<p style="margin:0 0 16px;${font(13, th.muted)}">${esc(note)}</p>
<p style="margin:0;${font(15, th.ink, 'font-weight:600')}">Thank you,<br>${esc(brand.signature)}</p>
</td></tr>
<tr><td class="px" align="center" style="padding:26px 32px 28px;text-align:center;${font(12, th.muted)}">${esc(why)}${
    brand.supportEmail ? `<br>Questions? <a href="mailto:${esc(brand.supportEmail)}" style="color:${th.accent}">${esc(brand.supportEmail)}</a>` : ''
  }${brand.legalFooter ? `<br>${esc(brand.legalFooter)}` : ''}<br>${
    brand.privacyUrl ? `<a href="${esc(brand.privacyUrl)}" style="color:${th.muted}">Privacy policy</a> &middot; ` : ''
  }<a href="${esc(m.unsubscribeUrl)}" style="color:${th.muted}">Unsubscribe</a></td></tr>
</table></td></tr></table></body></html>`;
  // The link is Supply360's and is checked separately; everything else must be filled in.
  assertFilled(w.subject, text.replace(m.link, ''));
  return { subject: w.subject, text, html };
}
