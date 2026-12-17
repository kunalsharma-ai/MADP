#!/usr/bin/env node
// "Please check your profile details" mailers for the mailer library (Kunal, 17 Dec 2026). The Verification & quality
// and Profile freshness pages make a "please check your details" automation draft from the panel's profile-recovery
// message, and the packs had none that fits every member (T2O/MFR's "No profiles completed" and "Partial profiles"
// need the panel's own counts; MHO had none). MADP makes one per pack from that pack's newsletter, so it keeps the
// same logo, colours, fonts, header, social links and legal footer; only the words change: a polite reminder to check
// and complete the profile details (country, city and the other About You basics), a button to the member's profile
// page, the reason the member gets it, and Email preferences / Unsubscribe.
//
// They are campaign kind `profile_recovery` (basis onboarding: sent only to members who accepted the panel's terms,
// never to minors, inside the frequency caps). The wording is general: nothing says or suggests anything about a
// member's health. Nothing here sends anything.
//
//   node ops/mailers/profile-check.mjs      writes apps/api/mailers/<pack>/profile-check.{liquid,html,txt}
//                                           and adds the entries to apps/api/mailers/catalogue.json
//
// import-mailers.mjs runs it after the newsletters, so a pack re-import keeps it. Edit this script, not the files.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEGAL_FOOTER } from './newsletters.mjs';

export const ID = 'profile-check';

const reason = (panel) =>
  `You are receiving this because you are a member of ${panel} and some of your profile details may be missing or out of date. You can change which e-mails you get at any time.`;

const PREHEADER = 'Two minutes to check your details, such as your country, so the right surveys reach you.';
const NL_PREHEADER = 'Panel news, one tip for more invitations and how to redeem. A two-minute read.';
const NL_REASON = (panel) =>
  `You are receiving this because you chose to receive news and offers from ${panel}. You can unsubscribe at any time.`;

const subjects = (panel) => [
  `{{ user.name.first }}, could you check your ${panel} profile?`,
  `A quick check of your ${panel} profile details`,
  `Is your ${panel} profile still up to date?`,
];

const INTRO = (panel) =>
  `Thank you for being part of ${panel}. Some of your profile details, such as your country, may be missing or no longer correct. Could you take two minutes to check them?`;
const SUB =
  'Please take a moment to check and complete your details, so we can invite you to the surveys that fit you.';

/** Shared by the three MyHealthOpinions packs (their newsletters use the same words here). */
const mhoText = (items) => [
  ['Your MyHealthOpinions newsletter is', 'Is your MyHealthOpinions profile'],
  [
    'A short round-up from the team: what is new on the panel, one tip for more invitations and how to redeem your rewards.',
    SUB,
  ],
  ['From', 'What'],
  ['The MHO team', 'A quick profile check'],
  ['Reading time', 'Time needed'],
  ['Action needed', 'Please'],
  ['None', 'Check your details'],
  ['In this issue', 'What to check'],
  ['Go to my dashboard', 'Check my profile'],
  ['Go to my dashboard →', 'Check my profile →'],
  ...items,
];

/** The headline is a question here, so its full stop becomes a question mark. */
const MHO_RAW = [['>here</span>.', '>up to date</span>?']];

const MHO_ITEMS = [
  'Log in and open About You on your dashboard',
  'Check your country, city and the other basic details — correct anything that has changed',
  'Fill in any question you skipped. Your answers save as you go',
];

/**
 * One mailer per pack: `text` replaces whole text nodes of the pack's newsletter (the words between two tags,
 * trimmed). Every replacement must match exactly once (or every time, with `all`), so a change to the newsletter
 * fails loudly here instead of producing a half-changed mailer.
 */
export const PROFILE_CHECKS = [
  {
    pack: 't2o',
    panel: 'Turn2Opinion',
    site: 'www.turn2opinion.com',
    sample: { name: 'Aarav', email: 'aarav.mehta@example.com' },
    // The newsletter's survey art stays: the welcome art says "Account active".
    raw: [],
    text: [
      ['Newsletter', 'Profile check'],
      ['This month at Turn2Opinion', 'A quick profile check'],
      ['Your newsletter is', 'Is your profile'],
      ['here', 'up to date'],
      ['. News, tips and rewards inside.', '? It takes two minutes.'],
      [
        'A short round-up from the team: what is new on the panel, one tip for more invitations and how to redeem what you earn.',
        SUB,
      ],
      ['Panel news', 'About 2 minutes'],
      ['2-minute read', 'Country & basics'],
      ['Rewards inside', 'Better matched surveys'],
      [
        'Thank you for being part of Turn2Opinion. Here is what has been happening this month.',
        INTRO('Turn2Opinion'),
      ],
      ['In this issue', 'Your profile check'],
      ['Three things worth knowing', 'Three quick steps'],
      ['New surveys every week', 'Log in to your dashboard'],
      [
        'Fresh studies are added all the time. Each invitation shows its reward and length before you start.',
        'Use the e-mail address and password you registered with.',
      ],
      ['Keep your profiles up to date', 'Check your details'],
      [
        'A two-minute update helps us match you to more of the studies that fit you.',
        'Make sure your country, city and the other basics are correct, and change anything that is out of date.',
      ],
      ['Redeem what you earn', 'Fill in anything missing'],
      [
        'Your points are waiting on your dashboard. Redeem once you reach the minimum shown there.',
        'Answer any question you skipped. Correct details mean surveys that fit you and fewer screen-outs.',
      ],
      ['Go to my dashboard &rarr;', 'Check my profile &rarr;'],
      ['Go to my dashboard&nbsp;&nbsp;&rarr;', 'Check my profile&nbsp;&nbsp;&rarr;'],
    ],
  },
  {
    pack: 'mfr-system',
    panel: 'MyFrequentRewards',
    site: 'www.myfrequentrewards.com',
    sample: { name: 'Priya', email: 'priya.s@example.com' },
    raw: [],
    text: [
      ['Your newsletter is', 'Is your profile'],
      ['here', 'up to date'],
      ['. News, tips and rewards inside.', '? It takes two minutes.'],
      [
        'A short round-up from the MyFrequentRewards team: what is new on the panel, one tip for more invitations and how to redeem what you earn.',
        SUB,
      ],
      ['Panel news', 'About 2 minutes'],
      ['A profile tip', 'Country & basics'],
      ['2-minute read', 'Better matched surveys'],
      [', here’s what’s new.', ', a quick favour?'],
      [
        'Thank you for being part of the panel. Here is what has been happening this month.',
        INTRO('MyFrequentRewards'),
      ],
      ['Go to my account', 'Check my profile', { all: true }],
      ['In this issue', 'What to check'],
      ['Four quick things from the panel this month.', 'Two minutes is all it takes.'],
      ['New surveys every week', 'Log in to your account'],
      ['Fresh studies are added all the time.', 'Use the e-mail address you registered with.'],
      ['Keep your profile up to date', 'Check your country and city'],
      [
        'A two-minute update helps us match you to more studies.',
        'Make sure where you live is correct, so the studies for your area reach you.',
      ],
      ['Watch your inbox and dashboard', 'Look over your other details'],
      [
        'Every invitation shows the reward and the length before you start.',
        'Correct anything that has changed since you last answered.',
      ],
      ['Redeem what you earn', 'Fill in anything missing'],
      [
        'Paid by UPI, bank transfer, PayPal or vouchers.',
        'Your answers save as you go. Correct details mean fewer screen-outs.',
      ],
      ['Thank you for every opinion you share.', 'Thank you for keeping your profile up to date.'],
    ],
  },
  {
    pack: 'mho-patient',
    panel: 'MyHealthOpinions',
    site: 'www.myhealthopinions.com',
    sample: { name: 'Rohan', email: 'rohan.mehta@example.com' },
    raw: MHO_RAW,
    text: mhoText([
      ['Here’s what’s new this month.', 'Could you check your profile?'],
      [
        'Thank you for being part of MyHealthOpinions. Every opinion you share helps make healthcare research better.',
        INTRO('MyHealthOpinions'),
      ],
      ['New studies are added every week — each shows the reward and the length first', MHO_ITEMS[0]],
      [
        'Keep your About You profiles up to date — it helps us invite you to studies that fit you',
        MHO_ITEMS[1],
      ],
      ['Redeem your points from your dashboard, whenever suits you', MHO_ITEMS[2]],
    ]),
  },
  {
    pack: 'mho-caregiver',
    panel: 'MyHealthOpinions',
    site: 'www.myhealthopinions.com',
    sample: { name: 'Meera', email: 'meera.nair@example.com' },
    raw: MHO_RAW,
    text: mhoText([
      ['Here’s what’s new this month.', 'Could you check your profile?'],
      [
        'Thank you for being part of the Circle of Care. Every opinion you share helps make care better for families.',
        INTRO('the Circle of Care'),
      ],
      ['New studies are added every week — each shows the reward and the length first', MHO_ITEMS[0]],
      [
        'Keep your About You profiles up to date — it helps us invite you to studies that fit you',
        MHO_ITEMS[1],
      ],
      ['Redeem your Care Points from your dashboard, whenever care allows', MHO_ITEMS[2]],
    ]),
  },
  {
    pack: 'mho-hcp',
    panel: 'MyHealthOpinions',
    site: 'www.myhealthopinions.com',
    sample: { name: 'Ananya', email: 'ananya.rao@example.com' },
    raw: MHO_RAW,
    text: mhoText([
      ['Monthly · Newsletter', 'Action · Profile check'],
      ['▸ Briefing', '▸ Checklist'],
      ['Here’s what’s new on the panel this month.', 'Could you check your professional profile?'],
      [
        'Thank you for the expertise you share with us. A short round-up that fits between clinics.',
        'Thank you for the expertise you share with us. Some of your profile details, such as your country or practice details, may be missing or no longer correct. It takes about two minutes.',
      ],
      [
        'New studies are added every week — each shows the reward and the length before you start',
        MHO_ITEMS[0],
      ],
      [
        'Keep your professional profiles up to date — it helps us invite you to studies that fit your practice',
        'Check your country, city and practice details — correct anything that has changed',
      ],
      ['Redeem your Reward Points from your dashboard, whenever suits you', MHO_ITEMS[2]],
    ]),
  },
];

function replaceOnce(s, from, to, what, all = false) {
  const n = s.split(from).length - 1;
  if (n === 0 || (!all && n > 1)) throw new Error(`${what}: "${from.slice(0, 70)}" found ${n} times`);
  return s.split(from).join(to);
}

/** Builds one "please check your profile" mailer from its pack's newsletter. */
export function buildProfileCheck(mailersDir, spec) {
  const what = `${spec.pack}/${ID}`;
  let s = readFileSync(join(mailersDir, spec.pack, 'newsletter.liquid'), 'utf8');
  s = s.replace(/^\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}\n?/, '');
  s = s.replace(/<!-- MADP newsletter:[^>]*-->/, '');
  s = replaceOnce(s, NL_PREHEADER, PREHEADER, what);
  s = replaceOnce(s, NL_REASON(spec.panel), reason(spec.panel), what);
  for (const [from, to] of spec.raw) s = replaceOnce(s, from, to, what);
  for (const [from, to, opt] of spec.text) {
    const re = new RegExp(`>(\\s*)${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s*)<`, 'g');
    const n = [...s.matchAll(re)].length;
    if (n === 0 || (!opt?.all && n > 1))
      throw new Error(`${what}: text "${from.slice(0, 70)}" found ${n} times`);
    s = s.replace(re, (_, a, b) => `>${a}${to}${b}<`);
  }
  // Every "log in" button and link goes to the member's profile page; the panel's login page when it is not set.
  const login = `https://${spec.site}/?login`;
  const profile = `{{ links.profiles | default: "${login}" }}`;
  s = replaceOnce(s, `href="${login}"`, `href="${profile}"`, what, true);
  s = s.split(`>${login}<`).join(`>${profile}<`);
  s = s.replace(/<title>[^<]*<\/title>/, `<title>${subjects(spec.panel)[1]}</title>`);
  for (const must of ['{{ unsubscribe_url }}', '{{ preferences_url }}', LEGAL_FOOTER, PREHEADER, profile])
    if (!s.includes(must)) throw new Error(`${what}: ${must} is missing`);
  const left = s.match(/newsletter|in this issue|news and offers/i);
  if (left) throw new Error(`${what}: newsletter wording left: ${left[0]}`);
  if (/\{%/.test(s)) throw new Error(`${what}: Liquid logic left in the template`);
  const header = [
    '{%- comment -%}',
    '===============================================================================',
    `  ${spec.panel} — Please check your profile (made by MADP from this pack's newsletter)`,
    '  -----------------------------------------------------------------------------',
    '  File       : profile-check.liquid (generated by ops/mailers/profile-check.mjs —',
    '               edit that script, not this file)',
    '  Class      : Lifecycle reminder (onboarding — preferences and unsubscribe kept)',
    '  Sent by    : MADP automations, campaign kind "profile_recovery": the "please check',
    '               your details" drafts on Verification & quality and Profile freshness.',
    '               Only to members who accepted the terms, never to minors.',
    '',
    '  SUBJECT LINES',
    ...subjects(spec.panel).map((x, i) => `    ${i + 1}. ${x}`),
    '',
    '  PREHEADER',
    `    ${PREHEADER}`,
    '===============================================================================',
    '{%- endcomment -%}',
  ].join('\n');
  const liquid = `${header}\n${s}`;
  const html = s
    .split('{{ user.name.first }}')
    .join(spec.sample.name)
    .split('{{ user.mail }}')
    .join(spec.sample.email)
    .split('{{ member.email }}')
    .join(spec.sample.email)
    .split(profile)
    .join(login)
    .split('{{ preferences_url }}')
    .join(`https://${spec.site}/account/preferences`)
    .split('{{ unsubscribe_url }}')
    .join(`https://${spec.site}/unsubscribe`);
  return { liquid, html, text: plainText(spec, profile), entry: catalogueEntry(spec, liquid) };
}

function plainText(spec, profile) {
  return [
    subjects(spec.panel)[1],
    '',
    'Hi {{ user.name.first }},',
    '',
    INTRO(spec.panel),
    '',
    'THREE QUICK STEPS',
    '1. Log in and open your profile (About You).',
    '2. Check your country, city and the other basic details, and correct anything that has changed.',
    '3. Fill in any question you skipped. Your answers save as you go.',
    '',
    'Correct details mean we can invite you to the surveys that fit you, with fewer screen-outs.',
    '',
    `Check my profile: ${profile}`,
    '',
    `Questions? Write to support@${spec.site.replace(/^www\./, '')}`,
    '',
    reason(spec.panel),
    'Sent to {{ user.mail }}',
    'Email preferences: {{ preferences_url }}',
    'Unsubscribe: {{ unsubscribe_url }}',
    '',
    LEGAL_FOOTER.replace(' · ', '\n'),
    '',
  ].join('\n');
}

function catalogueEntry(spec, liquid) {
  const found = new Set();
  const body = liquid.replace(/\{%-?\s*comment[\s\S]*?endcomment\s*-?%\}/, '');
  for (const m of `${body} ${subjects(spec.panel).join(' ')}`.matchAll(/\{\{-?\s*([A-Za-z_][\w.]*)/g))
    found.add(m[1]);
  found.add('user.mail');
  return {
    id: ID,
    code: null,
    name: 'Please check your profile',
    group: 'Lifecycle reminders',
    transactional: false,
    internal: false,
    trigger:
      'Sent by MADP from a "please check your details" automation (Verification & quality, Profile freshness)',
    subjects: subjects(spec.panel),
    subjectsSample: subjects(spec.panel).map((x) => x.split('{{ user.name.first }}').join(spec.sample.name)),
    preheader: PREHEADER,
    cta: 'Check my profile',
    reason: reason(spec.panel),
    campaignKind: 'profile_recovery',
    fields: [...found].sort(),
  };
}

/** Writes every profile check and puts its entry in the catalogue (replacing an older one). Needs the newsletters. */
export function writeProfileChecks(mailersDir) {
  const path = join(mailersDir, 'catalogue.json');
  const catalogue = JSON.parse(readFileSync(path, 'utf8'));
  for (const spec of PROFILE_CHECKS) {
    const pack = catalogue.packs.find((p) => p.id === spec.pack);
    if (!pack) throw new Error(`Pack ${spec.pack} is not in the catalogue`);
    const n = buildProfileCheck(mailersDir, spec);
    writeFileSync(join(mailersDir, spec.pack, `${ID}.liquid`), n.liquid);
    writeFileSync(join(mailersDir, spec.pack, `${ID}.html`), n.html);
    writeFileSync(join(mailersDir, spec.pack, `${ID}.txt`), n.text);
    pack.templates = [...pack.templates.filter((t) => t.id !== ID), n.entry];
    console.log(`${spec.pack}: ${ID} written`);
  }
  writeFileSync(path, `${JSON.stringify(catalogue, null, 1)}\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  writeProfileChecks(join(dirname(fileURLToPath(import.meta.url)), '../../apps/api/mailers'));
