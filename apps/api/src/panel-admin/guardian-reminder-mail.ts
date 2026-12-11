import { assertFilled, supportMailTheme, type SupportMailBrand } from '../support/support-mail-template.js';

/**
 * The guardian reminder (11 Dec 2026): a polite, branded e-mail to a teen's parent or guardian whose permission is
 * still missing. Same look as the panel's support and birthday mails (its own colours, wordmark and artwork, a
 * bulletproof button, legal footer and privacy link), with a plain-text part.
 *
 * It names the teen by first name only, as the panel's own guardian e-mails do, so the guardian knows which request it
 * is. It holds no guardian link: the button opens the panel's own guardian page, where one click e-mails a fresh,
 * signed link to the address the panel has on file. Every value is fixed text or the brand's settings, so nothing
 * can go out with a {placeholder} left in.
 */
export interface GuardianMailInput {
  step: 1 | 2;
  /** The teen's first name, or empty. */
  teenFirstName: string | null;
  /** mother, father, guardian or empty. */
  relation: string | null;
  /** The panel's guardian page for this registration. */
  pageUrl: string;
  /** The "Stop these reminders" link. */
  stopUrl: string;
  /** Registration reference (T2O-TN-…), shown so support can find it. */
  reference: string;
}

const ART: Record<string, string> = {
  t2o: '/mailers/t2o/heroes/07-parent-consent.png',
  mfr: '/mailers/mfr-system/heroes/d-shield.png',
  mho: '/mailers/mho-patient/discs/shield.png',
};

const FONT = `Inter,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;
const HEAD = `Manrope,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;
const esc = (x: string) => x.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** "Kuldip S." -> "Kuldip"; anything odd -> "". */
export function teenFirst(name: string | null | undefined): string {
  const first =
    String(name ?? '')
      .trim()
      .split(/\s+/)[0] ?? '';
  return /^[\p{L}][\p{L}'-]{0,39}$/u.test(first) ? first : '';
}

export function guardianMailSubject(
  brand: Pick<SupportMailBrand, 'name'>,
  m: Pick<GuardianMailInput, 'step' | 'teenFirstName'>,
) {
  const who = m.teenFirstName || 'Your teen';
  return m.step === 1
    ? `${who} is waiting for your OK to join the ${brand.name} Teen Panel`
    : `A last, gentle reminder: ${who}'s ${brand.name} Teen Panel request`;
}

export function renderGuardianMail(brand: SupportMailBrand, m: GuardianMailInput) {
  const th = supportMailTheme(brand.code);
  const teen = m.teenFirstName || 'your teen';
  const Teen = m.teenFirstName || 'Your teen';
  const rel = ['mother', 'father', 'guardian'].includes(String(m.relation))
    ? String(m.relation)
    : 'parent or guardian';
  const last = m.step === 2;
  const subject = guardianMailSubject(brand, m);
  const intro = `${Teen} asked to join the ${brand.name} Teen Panel and named you as their ${rel}. Nothing happens without your permission, and the request is still waiting for you.`;
  const how = `Tap the button below to open the request. On that page, press "Email me a new link": for your teen's safety we send the secure form only to this e-mail address, and the link works for 7 days.`;
  const notYou = `Not you, or would you rather not? Simply ignore this e-mail. The request will not go ahead without you, and ${teen} cannot take part.`;
  const howMany = last
    ? 'This is our last reminder. We will not write about this request again.'
    : 'We will send at most one more reminder, then stop.';

  // ---- Plain text ----
  const text = [
    `${brand.name.toUpperCase()} TEEN PANEL · ${last ? 'LAST REMINDER' : 'REMINDER'}`,
    'Hello,',
    intro,
    how,
    `Open the request: ${m.pageUrl}`,
    notYou,
    howMany,
    `Request reference: ${m.reference}`,
    `Thank you,\n${brand.signature}`,
    brand.supportEmail ? `Questions? ${brand.supportEmail}` : '',
    '--',
    `Stop these reminders: ${m.stopUrl}`,
    brand.legalFooter ?? '',
    brand.privacyUrl ? `Privacy policy: ${brand.privacyUrl}` : '',
    `You get this e-mail because your address was given as the ${rel} on a ${brand.name} Teen Panel request.`,
  ]
    .filter(Boolean)
    .join('\n\n');

  // ---- HTML ----
  const asset = (path: string | null | undefined) =>
    path && brand.assetOrigin ? `${brand.assetOrigin}${path}` : null;
  const art = asset(brand.code ? ART[brand.code] : null);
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

  const logo = brand.logoUrl
    ? `<img src="${esc(brand.logoUrl)}" width="${th.logoWidth}" alt="${esc(brand.name)}" style="display:block;border:0;width:${th.logoWidth}px;max-width:100%;height:auto;${font(20, th.ink, 'font-weight:800')}">`
    : `<span style="font-family:${HEAD};font-size:22px;font-weight:800;color:${th.ink}">${esc(brand.name)}</span>`;
  const topBar = `<tr><td class="px" style="padding:22px 32px 14px"><table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0"><tr>
<td valign="middle">${logo}</td>
<td valign="middle" align="right"><table role="presentation" border="0" cellpadding="0" cellspacing="0" align="right"><tr><td style="border:1px solid #E1E6F5;border-radius:999px;padding:6px 12px;background-color:#FFFFFF;${font(
    12,
    th.ink,
    'font-weight:600;white-space:nowrap;line-height:1.3',
  )}"><span style="color:${th.accent}">&#9679;</span>&nbsp; Teen Panel</td></tr></table></td>
</tr></table></td></tr>`;

  const heading = last
    ? `${esc(Teen)} is <span style="color:${th.highlight}">still waiting</span> for you.`
    : `${esc(Teen)} is <span style="color:${th.highlight}">waiting for your OK</span>.`;
  const sub = last
    ? 'A last, gentle reminder about the Teen Panel request. It takes about five minutes.'
    : 'A quick reminder about the Teen Panel request. It takes about five minutes.';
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
  )}">${last ? 'Last reminder' : 'Friendly reminder'}</td></tr></table>
<h1 class="h1" style="margin:0 0 12px;font-family:${HEAD};font-size:27px;line-height:1.2;font-weight:800;color:#FFFFFF;letter-spacing:-0.02em">${heading}</h1>
<p class="stage-sub" style="margin:0;${font(15, th.stageText)}">${sub}</p>
</td></tr></table></td></tr>
<tr><td class="facts-pad" style="padding:12px 22px 20px 26px"><table role="presentation" border="0" cellpadding="0" cellspacing="0"><tr>${pill(
    'Your permission needed',
    '#FFD872',
  )}${pill(`Reminder ${m.step} of 2`, '#FFFFFF')}${pill('About 5 minutes', '#7CF0C5')}</tr></table></td></tr>
</table></td></tr>`;

  const steps = [
    ['Open the request', 'Tap the button below.'],
    ['Ask for your secure link', 'Press "Email me a new link". It comes only to this address.'],
    ['Say yes or no', 'Read about the Teen Panel, then decide. You stay in control.'],
  ]
    .map(
      ([t, d], i) =>
        `<tr><td width="40" valign="top" style="padding:8px 12px 8px 0"><table role="presentation" border="0" cellpadding="0" cellspacing="0"><tr><td width="30" height="30" align="center" bgcolor="${th.accent}" style="width:30px;height:30px;border-radius:999px;background-color:${th.accent};${font(14, '#FFFFFF', 'font-weight:700;line-height:30px')}">${i + 1}</td></tr></table></td><td valign="top" style="padding:8px 0"><p style="margin:0;${font(15, th.ink, 'font-weight:700;line-height:1.4')}">${esc(t!)}</p><p style="margin:2px 0 0;${font(14, th.text, 'line-height:1.5')}">${esc(d!)}</p></td></tr>`,
    )
    .join('');
  const stepCard = `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="margin:18px 0 0"><tr><td height="4" bgcolor="${th.accent}" style="height:4px;line-height:4px;font-size:4px;background-color:${th.accent};background-image:${th.buttonGradient};border-radius:14px 14px 0 0">&nbsp;</td></tr>
<tr><td style="border:1px solid #E1E6F5;border-top:0;border-radius:0 0 14px 14px;padding:12px 22px 10px">
<p style="margin:4px 0 4px;${font(11, th.muted, 'font-weight:700;letter-spacing:.1em;text-transform:uppercase')}">Three easy steps</p>
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0">${steps}</table></td></tr></table>`;

  const btnLabel = 'Open the request';
  const button = `<table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin:24px auto 4px"><tr><td align="center">
<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${esc(
    m.pageUrl,
  )}" style="height:50px;v-text-anchor:middle;width:260px" arcsize="50%" stroke="f" fillcolor="${th.button}"><w:anchorlock/><center style="color:#FFFFFF;font-family:Arial,sans-serif;font-size:16px;font-weight:bold">${btnLabel} &#8594;</center></v:roundrect><![endif]-->
<!--[if !mso]><!--><table role="presentation" border="0" cellpadding="0" cellspacing="0"><tr><td class="btn" bgcolor="${th.button}" style="background-color:${th.button};background-image:${th.buttonGradient};border-radius:999px;padding:15px 38px;text-align:center"><a href="${esc(
    m.pageUrl,
  )}" style="${font(16, '#FFFFFF', 'font-weight:700;text-decoration:none;display:inline-block;line-height:1.2')}">${btnLabel} &#8594;</a></td></tr></table><!--<![endif]-->
</td></tr></table>`;

  const info = `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="margin:22px 0 0"><tr><td bgcolor="${th.soft}" style="background-color:${th.soft};border:1px solid ${th.softBorder};border-radius:16px;padding:16px 22px">
<p style="margin:0 0 4px;${font(15, th.ink, 'font-weight:700')}">Your choice, always</p><p style="margin:0;${font(14, th.text)}">${esc(notYou)} ${esc(howMany)}</p></td></tr></table>`;

  const signOff = `<table role="presentation" border="0" cellpadding="0" cellspacing="0" style="margin:24px 0 0"><tr><td style="background-color:${th.soft};border:1px solid ${th.softBorder};border-radius:4px 16px 16px 16px;padding:12px 18px">
<p style="margin:0;${font(15, th.ink, 'font-weight:700;line-height:1.4')}">Thank you for your time.</p>
<p style="margin:2px 0 0;${font(13, th.accent, 'font-weight:600;line-height:1.4')}">&#8212; ${esc(brand.signature)}</p></td></tr></table>`;

  const footerCard = `<tr><td class="stage-out" style="padding:28px 22px 0"><table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="${th.footer}" style="background-color:${th.footer};border-radius:22px"><tr><td align="center" style="padding:24px 26px;text-align:center">
<p style="margin:0 0 4px;font-family:${HEAD};font-size:22px;font-weight:800;letter-spacing:.06em;color:${th.ink}">${esc(brand.name)}</p>
${th.tagline ? `<p style="margin:0 0 12px;${font(13, th.accent, 'font-weight:600')}">${esc(th.tagline)}</p>` : ''}
${
  brand.supportEmail
    ? `<p style="margin:0 0 10px;${font(14, th.text)}">Questions? Write to <a href="mailto:${esc(brand.supportEmail)}" style="color:${th.accent};font-weight:600">${esc(brand.supportEmail)}</a> and quote <strong style="color:${th.ink}">${esc(m.reference)}</strong>.</p>`
    : ''
}
${brand.privacyUrl ? `<p style="margin:0;${font(13, th.ink)}"><a href="${esc(brand.privacyUrl)}" style="color:${th.ink};font-weight:600;text-decoration:none">Privacy policy</a></p>` : ''}
</td></tr></table></td></tr>`;
  const legal = `<tr><td class="px" align="center" style="padding:18px 32px 28px;text-align:center;${font(12, th.muted)}">You get this e-mail because your address was given as the ${esc(rel)} on a ${esc(
    brand.name,
  )} Teen Panel request (${esc(m.reference)}). <a href="${esc(m.stopUrl)}" style="color:${th.muted}">Stop these reminders</a>.${brand.legalFooter ? `<br>${esc(brand.legalFooter)}` : ''}</td></tr>`;

  const preheader = last
    ? `${Teen}'s Teen Panel request still needs you. This is our last reminder.`
    : `${Teen}'s Teen Panel request is waiting for your permission. It takes about five minutes.`;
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
    preheader,
  )}</div>
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#FFFFFF" style="background-color:#FFFFFF"><tr><td align="center" style="padding:0">
<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" class="wrap" width="600" border="0" cellpadding="0" cellspacing="0" align="center" style="width:600px;max-width:600px;margin:0 auto;background-color:#FFFFFF">
${topBar}
${stage}
<tr><td class="px" style="padding:28px 32px 0"><h2 style="margin:0 0 10px;font-family:${HEAD};font-size:21px;line-height:1.3;font-weight:800;color:${th.ink}">Hello,</h2>${p(esc(intro))}${p(esc(how))}${stepCard}${button}${info}${signOff}</td></tr>
${footerCard}
${legal}
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
  assertFilled(subject, text, html);
  return { subject, text, html };
}
