/**
 * The branded support e-mail a member gets from their own panel (Kunal, 9 Dec 2026; redesigned 10 Dec 2026 to match
 * the panels' own mailer packs, like the birthday mailer): the panel's logo, a coloured hero card with the panel's
 * artwork, the support team's words in a speech bubble, the ticket card, a button, the signature, the support
 * address, the company's legal footer and the panel's privacy link. Used for replies on MADP's own support tickets,
 * for the Ticket desk's reply and "solved" mails on panel tickets, for the test mail in Support settings and for the
 * read-only previews in the Mailer library.
 *
 * Every value is filled here from fixed text or the brand's settings, never from a template the team can edit, so a
 * mail can't go out with a {placeholder} left in. `assertFilled` checks that once more before a mail is queued.
 *
 * Outlook on Windows: tables only, inline styles, solid `bgcolor` under every gradient, a VML button, and the hero art
 * stacked under the text on narrow screens. Gmail and Outlook drop the gradients and rounded corners and still show a
 * complete mail.
 */
export interface SupportMailBrand {
  /** The panel's code (t2o, mfr, mho or a panel added later): picks the colours and artwork. */
  code?: string;
  /** T2O, MFR, MHO: the panel's display name. */
  name: string;
  /** Absolute address of the logo, or null (then the name is shown in its place). */
  logoUrl: string | null;
  /** Where the mail's pictures are served from (MADP's admin site), or null for a mail without artwork. */
  assetOrigin?: string | null;
  /** "Team Turn2Opinion Support" or what Support settings say. */
  signature: string;
  legalFooter: string | null;
  privacyUrl: string | null;
  /** Where the member sees their tickets (the panel's site). */
  siteUrl: string | null;
  /** The address a member writes to (the brand's Reply-To), or null. */
  supportEmail?: string | null;
}

export type SupportMailKind = 'reply' | 'resolved';

export interface SupportMailInput {
  kind: SupportMailKind;
  ticketNo: string;
  /** The member's first name, or empty. */
  firstName?: string | null;
  /** The team's words (reply) or an optional closing note (resolved). Plain text. */
  message?: string | null;
  /** The message already holds its own greeting and signature (automatic and ready replies do). */
  messageIsComplete?: boolean;
}

/** One panel's look, taken from its own mailer pack (apps/api/mailers, pictures in apps/admin/public/mailers). */
export interface SupportMailTheme {
  /** The hero card: solid colour (Outlook) and the gradient on top of it. */
  stage: string;
  stageGradient: string;
  /** The highlighted words in the hero heading. */
  highlight: string;
  /** Text under the hero heading. */
  stageText: string;
  /** Eyebrow label on the hero card. */
  eyebrow: string;
  /** Button colour (solid) and its gradient. */
  button: string;
  buttonGradient: string;
  /** Headings, body text and small text. */
  ink: string;
  text: string;
  muted: string;
  /** The team's speech bubble and the info box. */
  soft: string;
  softBorder: string;
  /** Accent for links and the ticket card's top line. */
  accent: string;
  /** "Solved" green. */
  ok: string;
  /** Footer card. */
  footer: string;
  /** Logo path on the asset origin and its width in the mail. */
  logo: string | null;
  logoWidth: number;
  /** Hero artwork for each kind (square), or null. */
  art: Record<SupportMailKind, string | null>;
  artSize: number;
  tagline: string | null;
}

const FONT = `Inter,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;
const HEAD = `Manrope,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;

export const SUPPORT_MAIL_THEMES: Record<string, SupportMailTheme> = {
  // Turn2Opinion pack v1: the green "ticket" stage, blue buttons, navy ink.
  t2o: {
    stage: '#0A7660',
    stageGradient: 'linear-gradient(135deg,#066450 0%,#0A7660 55%,#0C846A 100%)',
    highlight: '#FFE3A3',
    stageText: '#E3F6EF',
    eyebrow: '#0A7660',
    button: '#1F5BFF',
    buttonGradient: 'linear-gradient(135deg,#2F6BFF 0%,#1F5BFF 100%)',
    ink: '#0E1B4D',
    text: '#434E6E',
    muted: '#6B7493',
    soft: '#EEF3FF',
    softBorder: '#D9E2FB',
    accent: '#1F5BFF',
    ok: '#0A8F68',
    footer: '#F3F6FF',
    logo: '/mailers/t2o/brand/turn2opinion-logo.png',
    logoWidth: 170,
    art: {
      reply: '/mailers/t2o/heroes/16-ticket-updated-user.png',
      resolved: '/mailers/support/t2o-solved.png',
    },
    artSize: 190,
    tagline: 'Speak your mind. Shape what’s next. Get rewarded.',
  },
  // MyFrequentRewards system pack v7: navy and orange.
  mfr: {
    stage: '#0B1E5B',
    stageGradient: 'linear-gradient(135deg,#0B1E5B 0%,#16307F 60%,#1E3F9E 100%)',
    highlight: '#FF9A3C',
    stageText: '#DDE5FF',
    eyebrow: '#E8590C',
    button: '#E8590C',
    buttonGradient: 'linear-gradient(135deg,#FF8A00 0%,#E8590C 100%)',
    ink: '#0B1E5B',
    text: '#434E6E',
    muted: '#6B7493',
    soft: '#FFF7EC',
    softBorder: '#FBE3C8',
    accent: '#E8590C',
    ok: '#0F9F78',
    footer: '#F6F8FD',
    logo: '/mailers/mfr-system/brand/mfr-logo.png',
    logoWidth: 190,
    art: {
      reply: '/mailers/mfr-system/heroes/d-ticket.png',
      resolved: '/mailers/mfr-system/heroes/d-check.png',
    },
    artSize: 170,
    tagline: 'Rewarding loyalty. Enriching everyday.',
  },
  // MyHealthOpinions pack v1: teal, coral buttons, soft aqua.
  mho: {
    stage: '#0E7490',
    stageGradient: 'linear-gradient(135deg,#0E5F78 0%,#0E7490 55%,#1593A6 100%)',
    highlight: '#FFD3BF',
    stageText: '#DDF6FA',
    eyebrow: '#0E7490',
    button: '#E8344E',
    buttonGradient: 'linear-gradient(90deg,#E8344E 0%,#F0562E 100%)',
    ink: '#0E3A4A',
    text: '#35515C',
    muted: '#5E7882',
    soft: '#E6FAFC',
    softBorder: '#BDEDF4',
    accent: '#0E7490',
    ok: '#0F9F78',
    footer: '#F3EFFF',
    logo: '/mailers/mho-patient/brand/mho-logo.png',
    logoWidth: 180,
    art: { reply: '/mailers/mho-patient/discs/chat.png', resolved: '/mailers/mho-patient/discs/badge.png' },
    artSize: 170,
    tagline: null,
  },
};

/** A panel added later has no pack yet: MADP's own indigo, no artwork. */
export const DEFAULT_SUPPORT_THEME: SupportMailTheme = {
  stage: '#4338CA',
  stageGradient: 'linear-gradient(135deg,#3730A3 0%,#4338CA 55%,#4F46E5 100%)',
  highlight: '#FDE68A',
  stageText: '#E0E7FF',
  eyebrow: '#4338CA',
  button: '#4F46E5',
  buttonGradient: 'linear-gradient(135deg,#6366F1 0%,#4F46E5 100%)',
  ink: '#111827',
  text: '#374151',
  muted: '#6B7280',
  soft: '#F5F7FF',
  softBorder: '#E0E7FF',
  accent: '#4F46E5',
  ok: '#059669',
  footer: '#F9FAFB',
  logo: null,
  logoWidth: 160,
  art: { reply: null, resolved: null },
  artSize: 170,
  tagline: null,
};

export const supportMailTheme = (code?: string | null) =>
  (code && SUPPORT_MAIL_THEMES[code]) || DEFAULT_SUPPORT_THEME;

const esc = (x: string) => x.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function supportMailSubject(brand: SupportMailBrand, m: Pick<SupportMailInput, 'kind' | 'ticketNo'>) {
  return m.kind === 'resolved'
    ? `Your ${brand.name} support ticket is solved [${m.ticketNo}]`
    : `A reply from ${brand.name} support [${m.ticketNo}]`;
}

export function renderSupportMail(brand: SupportMailBrand, m: SupportMailInput) {
  const th = supportMailTheme(brand.code);
  const solved = m.kind === 'resolved';
  const first = (m.firstName ?? '').trim().split(/\s+/)[0] ?? '';
  const greeting = first ? `Hi ${first},` : 'Hello,';
  const message = (m.message ?? '').trim();
  const intro = solved
    ? `Good news: we have marked your support ticket ${m.ticketNo} as solved.`
    : `Our support team has replied to your ticket ${m.ticketNo}.`;
  const after = solved
    ? 'If something is still not right, just reply to this e-mail or open the ticket again from the Help page on our site, and we will pick it up.'
    : 'You can reply to this e-mail or answer on the Help page on our site.';
  const subject = supportMailSubject(brand, m);

  // ---- Plain-text part ----
  const textParts = m.messageIsComplete
    ? [message]
    : [greeting, intro, ...(message ? [message] : []), after, `Thank you,\n${brand.signature}`];
  const contact = [
    brand.siteUrl ? `Your account: ${brand.siteUrl}` : '',
    brand.supportEmail ? `Questions? ${brand.supportEmail}` : '',
  ].filter(Boolean);
  const footer = [
    brand.legalFooter ?? '',
    brand.privacyUrl ? `Privacy policy: ${brand.privacyUrl}` : '',
    `You get this e-mail because you contacted ${brand.name} support (ticket ${m.ticketNo}).`,
  ].filter(Boolean);
  const text = [
    `TICKET ${m.ticketNo} · ${solved ? 'SOLVED' : 'NEW REPLY'}`,
    ...textParts,
    ...contact,
    '--',
    ...footer,
  ].join('\n\n');

  // ---- HTML part ----
  const asset = (path: string | null) => (path && brand.assetOrigin ? `${brand.assetOrigin}${path}` : null);
  const art = asset(th.art[m.kind]);
  const font = (size: number, color: string, extra = '') =>
    `font-family:${FONT};font-size:${size}px;line-height:1.6;color:${color};${extra}`;
  const paras = (s: string, color = th.text, size = 15) =>
    s
      .trim()
      .split(/\n{2,}/)
      .map((p) => `<p style="margin:0 0 12px;${font(size, color)}">${esc(p).replace(/\n/g, '<br>')}</p>`)
      .join('');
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
<td valign="middle">${brand.siteUrl ? `<a href="${esc(brand.siteUrl)}" style="text-decoration:none">${logo}</a>` : logo}</td>
<td valign="middle" align="right"><table role="presentation" border="0" cellpadding="0" cellspacing="0" align="right"><tr><td style="border:1px solid #E1E6F5;border-radius:999px;padding:6px 12px;background-color:#FFFFFF;${font(
    12,
    th.ink,
    'font-weight:600;white-space:nowrap;line-height:1.3',
  )}"><span style="color:${solved ? th.ok : th.accent}">&#9679;</span>&nbsp; Support</td></tr></table></td>
</tr></table></td></tr>`;

  const heading = solved
    ? `Your ticket is <span style="color:${th.highlight}">solved</span>.`
    : `There&#8217;s a <span style="color:${th.highlight}">new reply</span> on your ticket.`;
  const sub = solved
    ? 'We have closed your support ticket. The details are below.'
    : 'Our support team has written back. You&#8217;ll find the full message below.';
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
  )}">${solved ? 'Ticket solved' : 'New reply'}</td></tr></table>
<h1 class="h1" style="margin:0 0 12px;font-family:${HEAD};font-size:27px;line-height:1.2;font-weight:800;color:#FFFFFF;letter-spacing:-0.02em">${heading}</h1>
<p class="stage-sub" style="margin:0;${font(15, th.stageText)}">${sub}</p>
</td></tr></table></td></tr>
<tr><td class="facts-pad" style="padding:12px 22px 20px 26px"><table role="presentation" border="0" cellpadding="0" cellspacing="0"><tr>${pill(
    m.ticketNo,
    '#FFD872',
  )}${pill(solved ? 'Solved' : 'Updated', solved ? '#7CF0C5' : '#FFD872')}${pill(`${brand.name} Support`, '#FFFFFF')}</tr></table></td></tr>
</table></td></tr>`;

  const bubble = (inner: string, label: string) =>
    `<p style="margin:0 0 6px;${font(12, th.muted, 'font-weight:600')}">${label}</p>
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0"><tr><td bgcolor="${th.soft}" style="background-color:${th.soft};border:1px solid ${th.softBorder};border-radius:4px 18px 18px 18px;padding:16px 20px 6px">${inner}</td></tr></table>`;
  const greetingHtml = `<h2 style="margin:0 0 10px;font-family:${HEAD};font-size:21px;line-height:1.3;font-weight:800;color:${th.ink}">${esc(greeting)}</h2>`;
  const team = `${esc(brand.name)} Support Team`;
  const body = m.messageIsComplete
    ? bubble(paras(message, th.ink), `${team} &middot; ${solved ? 'Closing note' : 'Latest update'}`)
    : [
        greetingHtml,
        paras(intro),
        message
          ? `<div style="height:6px;line-height:6px;font-size:6px">&nbsp;</div>${bubble(
              paras(message, th.ink),
              `${team} &middot; ${solved ? 'Closing note' : 'Latest update'}`,
            )}`
          : '',
      ].join('');

  const row = (k: string, v: string, color: string, last = false) =>
    `<tr><td style="padding:10px 0;${last ? '' : 'border-bottom:1px dashed #E1E6F5;'}${font(14, th.muted)}" width="45%">${k}</td><td style="padding:10px 0;${last ? '' : 'border-bottom:1px dashed #E1E6F5;'}${font(
      15,
      color,
      'font-weight:700',
    )}">${v}</td></tr>`;
  const ticketCard = `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="margin:22px 0 0"><tr><td height="4" bgcolor="${th.accent}" style="height:4px;line-height:4px;font-size:4px;background-color:${th.accent};background-image:${th.buttonGradient};border-radius:14px 14px 0 0">&nbsp;</td></tr>
<tr><td style="border:1px solid #E1E6F5;border-top:0;border-radius:0 0 14px 14px;padding:16px 22px 10px">
<p style="margin:0 0 4px;${font(11, th.muted, 'font-weight:700;letter-spacing:.1em;text-transform:uppercase')}">Your ticket</p>
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0">${row('Ticket number', esc(m.ticketNo), th.ink)}${row(
    'Status',
    solved ? 'Solved' : 'New reply from our team',
    solved ? th.ok : th.accent,
    true,
  )}</table></td></tr></table>`;

  const infoTitle = solved ? 'Still not right?' : 'Want to answer?';
  const infoText = solved
    ? `Just reply to this e-mail, or open the ticket again from the Help page on our site, quoting <strong style="color:${th.ink}">${esc(m.ticketNo)}</strong>. We will pick it up.`
    : `Reply to this e-mail, or answer on the Help page on our site. Please keep <strong style="color:${th.ink}">${esc(m.ticketNo)}</strong> in the subject.`;
  const info = `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="margin:20px 0 0"><tr><td bgcolor="${th.soft}" style="background-color:${th.soft};border:1px solid ${th.softBorder};border-radius:16px;padding:16px 22px">
<p style="margin:0 0 4px;${font(15, th.ink, 'font-weight:700')}">${infoTitle}</p><p style="margin:0;${font(14, th.text)}">${infoText}</p></td></tr></table>`;

  const btnLabel = solved ? 'Open my account' : 'View my ticket';
  const button = brand.siteUrl
    ? // A table cell carries the colour and padding (Outlook ignores padding on a link), and Outlook on Windows gets a
      // VML rounded button of its own.
      `<table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin:24px auto 4px"><tr><td align="center">
<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${esc(
        brand.siteUrl,
      )}" style="height:50px;v-text-anchor:middle;width:260px" arcsize="50%" stroke="f" fillcolor="${th.button}"><w:anchorlock/><center style="color:#FFFFFF;font-family:Arial,sans-serif;font-size:16px;font-weight:bold">${btnLabel} &#8594;</center></v:roundrect><![endif]-->
<!--[if !mso]><!--><table role="presentation" border="0" cellpadding="0" cellspacing="0"><tr><td class="btn" bgcolor="${th.button}" style="background-color:${th.button};background-image:${th.buttonGradient};border-radius:999px;padding:15px 38px;text-align:center"><a href="${esc(
        brand.siteUrl,
      )}" style="${font(16, '#FFFFFF', 'font-weight:700;text-decoration:none;display:inline-block;line-height:1.2')}">${btnLabel} &#8594;</a></td></tr></table><!--<![endif]-->
</td></tr></table>`
    : '';

  const signOff = m.messageIsComplete
    ? ''
    : `<table role="presentation" border="0" cellpadding="0" cellspacing="0" style="margin:24px 0 0"><tr><td style="background-color:${th.soft};border:1px solid ${th.softBorder};border-radius:4px 16px 16px 16px;padding:12px 18px">
<p style="margin:0;${font(15, th.ink, 'font-weight:700;line-height:1.4')}">${solved ? 'Thank you for your patience.' : 'We hope that helps.'}</p>
<p style="margin:2px 0 0;${font(13, th.accent, 'font-weight:600;line-height:1.4')}">&#8212; ${esc(brand.signature)}</p></td></tr></table>`;

  const links = [
    brand.siteUrl
      ? `<a href="${esc(brand.siteUrl)}" style="color:${th.ink};font-weight:600;text-decoration:none">My account</a>`
      : '',
    brand.privacyUrl
      ? `<a href="${esc(brand.privacyUrl)}" style="color:${th.ink};font-weight:600;text-decoration:none">Privacy policy</a>`
      : '',
  ]
    .filter(Boolean)
    .join(' &nbsp;&middot;&nbsp; ');
  const footerCard = `<tr><td class="stage-out" style="padding:28px 22px 0"><table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="${th.footer}" style="background-color:${th.footer};border-radius:22px"><tr><td align="center" style="padding:24px 26px;text-align:center">
<p style="margin:0 0 4px;font-family:${HEAD};font-size:22px;font-weight:800;letter-spacing:.06em;color:${th.ink}">${esc(brand.name)}</p>
${th.tagline ? `<p style="margin:0 0 12px;${font(13, th.accent, 'font-weight:600')}">${esc(th.tagline)}</p>` : ''}
${
  brand.supportEmail
    ? `<p style="margin:0 0 10px;${font(14, th.text)}">Questions? Write to <a href="mailto:${esc(brand.supportEmail)}" style="color:${th.accent};font-weight:600">${esc(brand.supportEmail)}</a></p>`
    : ''
}
${links ? `<p style="margin:0;${font(13, th.ink)}">${links}</p>` : ''}
</td></tr></table></td></tr>`;
  const legal = `<tr><td class="px" align="center" style="padding:18px 32px 28px;text-align:center;${font(12, th.muted)}">You get this e-mail because you contacted ${esc(
    brand.name,
  )} support (ticket ${esc(m.ticketNo)}).${brand.legalFooter ? `<br>${esc(brand.legalFooter)}` : ''}${
    brand.privacyUrl
      ? `<br><a href="${esc(brand.privacyUrl)}" style="color:${th.muted}">Privacy policy</a>`
      : ''
  }</td></tr>`;

  const preheader = solved
    ? `Ticket ${m.ticketNo} is solved. If anything is still not right, just reply.`
    : `Our support team replied to ticket ${m.ticketNo}. The full message is inside.`;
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
<tr><td class="px" style="padding:28px 32px 0">${body}${ticketCard}${info}${button}${signOff}</td></tr>
${footerCard}
${legal}
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
  assertFilled(subject, text, html);
  return { subject, text, html };
}

/** Refuses a mail with a {placeholder} or {{ placeholder }} still in it ("Hi {oswald},"). */
export function assertFilled(...parts: string[]) {
  for (const p of parts) {
    const left = /\{\{[^}]*\}\}|\{[A-Za-z_][\w.]*\}/.exec(p);
    if (left) throw new Error(`The support e-mail still has ${left[0]} in it: nothing was sent`);
  }
}
