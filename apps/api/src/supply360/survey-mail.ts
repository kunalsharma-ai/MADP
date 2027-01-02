import type { SurveyAudience, SurveyDeliveryKind } from '@madp/contracts';
import { memberFirst, mailDate } from '../panel-admin/account-mail.js';
import { assertFilled, supportMailTheme, type SupportMailBrand } from '../support/support-mail-template.js';

/**
 * The survey mail a member gets when Supply360 invites them (24 Dec 2026): invitation, reminder or reinvite, in their
 * own panel's colours, wordmark and artwork, with one button to the survey. It names no client, topic or reward, so it
 * can't promise points MADP does not credit or hint at a member's health.
 */
export interface SurveyMailInput {
  kind: SurveyDeliveryKind;
  /** Parents get their own survey; for teens the mail goes to the parent and the survey waits on the teen's page. */
  audience?: SurveyAudience;
  firstName?: string | null;
  /** The teen's first name, in the mail to their parent. */
  teenName?: string | null;
  /** The button. For teens the panel's site, never the survey itself. */
  link: string;
  minutes: number | null;
  closesAt: Date | null;
  unsubscribeUrl: string;
  /** Parents without an account on the panel, after their yes: where they can open one. */
  signUpUrl?: string | null;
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

interface MailWords {
  subject: string;
  eyebrow: string;
  heading: string[];
  intro: string;
  button: string;
}
interface MailShell {
  words: MailWords;
  greeting: string;
  facts: [string, string][];
  link: string;
  note: string;
  /** Three short promises under the text, each with a small picture where the panel has one. */
  points?: [title: string, text: string][];
  /** Another picture than the survey one. */
  art?: Record<string, string>;
  /** A second, quiet link under the button. */
  extra?: { text: string; label: string; url: string };
  why: string;
  stop: { label: string; url: string };
}

const PARENT_WHY = (name: string) => `You get this e-mail because you are the parent or guardian of a ${name} member and said yes to surveys of your own.`;

/** The mail to a parent about a survey that waits on their teen's own Surveys page. */
function teenWords(kind: SurveyDeliveryKind, name: string, teen: string | null): MailWords {
  const who = teen ?? 'your teen';
  const Who = teen ?? 'Your teen';
  const open = `It is on ${who}'s own Surveys page after signing in to ${name}. Our team checked it: it suits ages 13 to 17 and asks nothing about health.`;
  switch (kind) {
    case 'invitation':
      return {
        subject: `A new ${name} survey for ${who}`,
        eyebrow: 'New survey for your teen',
        heading: ['A new survey is ', `ready for ${who}`],
        intro: `You gave permission for ${who} to take part in ${name}, so we are telling you first. There is a new survey for ${who}. ${open}`,
        button: `Open ${name}`,
      };
    case 'reminder':
      return {
        subject: `Reminder: a ${name} survey is waiting for ${who}`,
        eyebrow: 'Friendly reminder',
        heading: [`${Who} still has `, 'a survey open'],
        intro: `A little while ago we told you about a ${name} survey for ${who}. It is still open. ${open}`,
        button: `Open ${name}`,
      };
    case 'reinvite':
      return {
        subject: `${Who} can still finish a ${name} survey`,
        eyebrow: 'Almost there',
        heading: [`${Who} can still `, 'finish the survey'],
        intro: `${Who} opened a ${name} survey but did not get to the end. There is still time to finish it. ${open}`,
        button: `Open ${name}`,
      };
  }
}

function parentWords(kind: SurveyDeliveryKind, name: string): MailWords {
  switch (kind) {
    case 'invitation':
      return {
        subject: `A new survey for parents at ${name}`,
        eyebrow: 'Survey for parents',
        heading: ['A new survey is ', 'ready for you'],
        intro: `You told us that you would like surveys too. We have one for parents and guardians, and we would love to hear what you think.`,
        button: 'Start the survey',
      };
    case 'reminder':
      return {
        subject: `Reminder: your ${name} parent survey is still open`,
        eyebrow: 'Friendly reminder',
        heading: ['Your survey is ', 'still open'],
        intro: `A little while ago we invited you to a ${name} survey for parents and guardians. It is still open, and your opinion would really help.`,
        button: 'Take the survey',
      };
    case 'reinvite':
      return {
        subject: `You can still finish your ${name} parent survey`,
        eyebrow: 'Almost there',
        heading: ['You can still ', 'finish your survey'],
        intro: `You opened a ${name} survey for parents and guardians but did not get to the end. There is still time to finish it.`,
        button: 'Continue the survey',
      };
  }
}

function words(kind: SurveyDeliveryKind, name: string): MailWords {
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
  const audience = m.audience ?? 'adults';
  const first = memberFirst(m.firstName);
  const teen = memberFirst(m.teenName) || null;
  const personal = 'This link is personal to you, so please do not forward it. Surveys can close early once enough people have answered.';
  return shell(brand, {
    words: audience === 'teens' ? teenWords(m.kind, brand.name, teen) : audience === 'parents' ? parentWords(m.kind, brand.name) : words(m.kind, brand.name),
    greeting: first ? `Hi ${first},` : 'Hello,',
    facts: [
      ...(m.minutes ? ([['Time needed', `About ${Math.max(1, Math.round(m.minutes))} minutes`]] as [string, string][]) : []),
      ...(m.closesAt ? ([['Open until', mailDate(m.closesAt)]] as [string, string][]) : []),
    ],
    link: m.link,
    ...(audience === 'parents' && m.signUpUrl
      ? {
          extra: {
            text: 'Want to collect points with our regular surveys as well?',
            label: 'Create your free account',
            url: m.signUpUrl,
          },
        }
      : {}),
    note: audience === 'teens' ? 'Taking part is always up to your teen and to you. Surveys can close early once enough people have answered.' : personal,
    why:
      audience === 'teens'
        ? `You get this e-mail because you gave permission for your teen's ${brand.name} account.`
        : audience === 'parents'
          ? PARENT_WHY(brand.name)
          : `You get this e-mail because you are a member of ${brand.name}.`,
    stop: {
      label: audience === 'teens' ? "Stop surveys for my teen" : audience === 'parents' ? 'Stop surveys for me' : 'Unsubscribe',
      url: m.unsubscribeUrl,
    },
  });
}

/** The pictures of the question to parents; T2O's is its own one for a parent who approved. */
const ASK_ART: Record<string, string> = {
  t2o: '/mailers/t2o/heroes/09-minor-permitted-parent.png',
  mfr: '/mailers/mfr-system/heroes/d-survey.png',
  mho: '/mailers/mho-patient/discs/chat.png',
};
const POINT_ART: Record<string, string[]> = {
  t2o: ['d-user', 'd-check', 'd-shield'].map((x) => `/mailers/mfr-system/heroes/${x}.png`),
  mfr: ['d-user', 'd-check', 'd-shield'].map((x) => `/mailers/mfr-system/heroes/${x}.png`),
  mho: ['survey', 'badge', 'shield'].map((x) => `/mailers/mho-patient/discs/${x}.png`),
};

/** First, second and third time. It says what it is about and promises no points: the parent has not said yes yet. */
function askWords(name: string, time: 1 | 2 | 3): MailWords {
  const button = 'Yes, tell me more';
  const how = 'We only send them to you if you say yes, and you can stop at any time.';
  if (time === 1)
    return {
      subject: `Would you like ${name} surveys too?`,
      eyebrow: 'A question for parents',
      heading: ['Your opinion ', 'counts too'],
      intro: `You gave permission for your teen to take part in ${name}. We would love to hear from you as well: sometimes we have surveys just for parents and guardians. ${how}`,
      button,
    };
  if (time === 2)
    return {
      subject: `Parents have a say at ${name} too`,
      eyebrow: 'For parents and guardians',
      heading: ['There is a place ', 'for you as well'],
      intro: `Last time we asked whether you would like ${name} surveys of your own, and we have not heard from you yet. ${how}`,
      button,
    };
  return {
    subject: `Last question: ${name} surveys for you?`,
    eyebrow: 'A last friendly question',
    heading: ['Shall we ', 'count you in'],
    intro: `This is the last time we ask: would you like ${name} surveys for parents and guardians? ${how}`,
    button,
  };
}

/** Asks a parent, once their teen has permission, whether they would like surveys of their own. Nothing is sent without a yes. */
export function renderParentAskMail(
  brand: SupportMailBrand,
  m: { firstName?: string | null; answerUrl: string; time?: 1 | 2 | 3; last?: boolean },
) {
  const first = memberFirst(m.firstName);
  return shell(brand, {
    words: askWords(brand.name, m.time ?? 1),
    greeting: first ? `Hi ${first},` : 'Hello,',
    facts: [],
    link: m.answerUrl,
    points: [
      ['Made for parents', 'Surveys for parents and guardians, in your own name. Your teen sees none of them.'],
      ['You choose every time', 'Answer the ones that suit you and skip the rest.'],
      ['Stop whenever you like', 'Every mail has a link that ends it at once.'],
    ],
    art: ASK_ART,
    note: `Nothing changes for your teen, whatever you choose. If you don't answer, we send you no surveys${m.last ? ', and this is the last time we ask' : ''}.`,
    why: `You get this e-mail because you gave permission for your teen's ${brand.name} account.`,
    stop: { label: 'No, thank you', url: m.answerUrl },
  });
}

function shell(brand: SupportMailBrand, m: MailShell) {
  const th = supportMailTheme(brand.code);
  const { words: w, greeting, facts, note, why } = m;

  const text = [
    greeting,
    w.intro,
    ...(facts.length ? [facts.map(([k, v]) => `${k}: ${v}`).join('\n')] : []),
    ...(m.points ? [m.points.map(([t, x]) => `- ${t}: ${x}`).join('\n')] : []),
    `${w.button}: ${m.link}`,
    m.extra ? `${m.extra.text} ${m.extra.label}: ${m.extra.url}` : '',
    note,
    `Thank you,\n${brand.signature}`,
    '--',
    why,
    `${m.stop.label}: ${m.stop.url}`,
    brand.legalFooter ?? '',
    brand.privacyUrl ? `Privacy policy: ${brand.privacyUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const font = (size: number, color: string, extra = '') =>
    `font-family:${FONT};font-size:${size}px;line-height:1.6;color:${color};${extra}`;
  const artPath = brand.code ? (m.art ?? ART)[brand.code] : undefined;
  const pointArt = (brand.code && brand.assetOrigin && POINT_ART[brand.code]) || null;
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
}${
  m.points
    ? `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="${th.soft}" style="margin-top:6px;background-color:${th.soft};border:1px solid ${th.softBorder};border-radius:18px"><tr><td style="padding:10px 20px"><table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0">${m.points
        .map(
          ([t, x], i) =>
            `<tr>${pointArt ? `<td width="58" valign="middle" style="padding:10px 0;width:58px"><img src="${esc(`${brand.assetOrigin}${pointArt[i]}`)}" width="44" height="44" alt="" style="display:block;border:0"></td>` : ''}<td valign="middle" style="padding:10px 0;${font(14, th.text)}"><strong style="color:${th.ink};font-size:15px">${esc(t)}</strong><br>${esc(x)}</td></tr>`,
        )
        .join('')}</table></td></tr></table>`
    : ''
}
<table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin:24px auto 20px"><tr><td align="center">
<!--[if mso]><v:roundrect href="${href}" style="height:50px;v-text-anchor:middle;width:280px" arcsize="50%" stroke="f" fillcolor="${th.button}"><center style="color:#FFFFFF;font-family:Arial,sans-serif;font-size:16px;font-weight:bold">${esc(w.button)}</center></v:roundrect><![endif]-->
<!--[if !mso]><!--><a href="${href}" style="background-color:${th.button};background-image:${th.buttonGradient};border-radius:999px;padding:15px 38px;display:inline-block;${font(16, '#FFFFFF', 'font-weight:700;text-decoration:none;line-height:1.2')}">${esc(w.button)} &#8594;</a><!--<![endif]-->
</td></tr></table>
<p style="margin:0 0 16px;${font(13, th.muted)}">${esc(note)}</p>
${m.extra ? `<p style="margin:0 0 16px;${font(14, th.text)}">${esc(m.extra.text)} <a href="${esc(m.extra.url)}" style="color:${th.accent};font-weight:700">${esc(m.extra.label)}</a></p>` : ''}
<p style="margin:0;${font(15, th.ink, 'font-weight:600')}">Thank you,<br>${esc(brand.signature)}</p>
</td></tr>
<tr><td class="px" align="center" style="padding:26px 32px 28px;text-align:center;${font(12, th.muted)}">${esc(why)}${
    brand.supportEmail ? `<br>Questions? <a href="mailto:${esc(brand.supportEmail)}" style="color:${th.accent}">${esc(brand.supportEmail)}</a>` : ''
  }${brand.legalFooter ? `<br>${esc(brand.legalFooter)}` : ''}<br>${
    brand.privacyUrl ? `<a href="${esc(brand.privacyUrl)}" style="color:${th.muted}">Privacy policy</a> &middot; ` : ''
  }<a href="${esc(m.stop.url)}" style="color:${th.muted}">${esc(m.stop.label)}</a></td></tr>
</table></td></tr></table></body></html>`;
  // The link is Supply360's and is checked separately; everything else must be filled in.
  assertFilled(w.subject, text.replace(m.link, ''));
  return { subject: w.subject, text, html };
}
