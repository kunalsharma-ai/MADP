#!/usr/bin/env node
// Newsletter templates for the mailer library (Kunal, 14 Dec 2026). The panels' mailer packs have no newsletter, so
// MADP makes one per pack from that pack's own "Account active" mailer: the same logo, colours, fonts, header, footer
// and social links, with the content changed to a newsletter (headline, intro, "In this issue", a button to the
// member's dashboard, "Good to know", the opt-in reason, Email preferences and Unsubscribe, and the company's legal
// footer). They are campaign kind `newsletter`, so Engagement studio sends them only to members with an e-mail
// marketing opt-in ("Send me news and offers") and never to minors. Nothing here sends anything.
//
//   node ops/mailers/newsletters.mjs            writes apps/api/mailers/<pack>/newsletter.{liquid,html,txt}
//                                               and adds the entries to apps/api/mailers/catalogue.json
//
// import-mailers.mjs runs it after a pack re-import, so a new pack version keeps its newsletter.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const LEGAL_OLD =
  'Frequent Research Fieldwork Solutions Pvt. Ltd. · Mangolpur Kalan, New Delhi 110085, India';
/** The legal footer Kunal gave for every panel (project notes, 24 Nov 2026). */
export const LEGAL_FOOTER =
  'FREQUENT RESEARCH FIELDWORK SOLUTIONS PRIVATE LIMITED · 70/1/2 Mangolpur Kalan, First Floor, West Enclave, Pitampura, Delhi 110085, India';

const reason = (panel) =>
  `You are receiving this because you chose to receive news and offers from ${panel}. You can unsubscribe at any time.`;

const EDIT_NOTE =
  '<!-- MADP newsletter: for each issue, change the headline, the intro and the three "In this issue" items, then send the version for review. -->';

/**
 * One newsletter per pack. `text` replaces whole text nodes (the words between two tags, trimmed); `raw` replaces
 * exact source text; `drop` removes the pack's top-level content rows that contain the given words. Every
 * replacement must match (once, unless `all`), so a pack update that changes the base mailer fails loudly here
 * instead of producing a half-changed newsletter.
 */
export const NEWSLETTERS = [
  {
    pack: 't2o',
    panel: 'Turn2Opinion',
    site: 'www.turn2opinion.com',
    sample: { name: 'Aarav', email: 'aarav.mehta@example.com' },
    subjects: [
      'What’s new at Turn2Opinion this month',
      '{{ user.name.first }}, your Turn2Opinion newsletter is here',
      'News, tips and rewards from Turn2Opinion',
    ],
    preheader: 'Panel news, one tip for more invitations and how to redeem. A two-minute read.',
    raw: [
      [
        'Your password is set. Start with your Basic profile — about 2 minutes and your first 50 points.',
        '{{preheader}}',
      ],
      // The welcome art carries "Account active"; the pack's survey art suits a newsletter.
      ['heroes/02-welcome.png', 'heroes/12-newsurvey.png'],
      [
        'A cheerful member holding a mug in a gold portal, with a gift tile, a +50 coin and sparkles',
        'A member pointing upward in a sky portal beside a clipboard tile, a clock badge and a points coin',
      ],
    ],
    text: [
      ['Account active', 'Newsletter'],
      ['You’re all set', 'This month at Turn2Opinion'],
      ['Your account is', 'Your newsletter is'],
      ['active', 'here'],
      ['. Your first profile is waiting.', '. News, tips and rewards inside.'],
      [
        'Your password is set. The Basic profile is next — it decides which surveys you’re matched to.',
        'A short round-up from the team: what is new on the panel, one tip for more invitations and how to redeem what you earn.',
      ],
      ['Password set', 'Panel news'],
      ['Basic ≈ 2 minutes', '2-minute read'],
      ['First +50 points', 'Rewards inside'],
      [
        'Welcome to Turn2Opinion — where the opinions you already have can earn you rewards.',
        'Thank you for being part of Turn2Opinion. Here is what has been happening this month.',
      ],
      ['Q1 · Three steps', 'In this issue'],
      ['What do I do next?', 'Three things worth knowing'],
      ['Log in to your dashboard', 'New surveys every week'],
      [
        'Use the email and password you just set.',
        'Fresh studies are added all the time. Each invitation shows its reward and length before you start.',
      ],
      ['Complete your Basic profile', 'Keep your profiles up to date'],
      [
        'This is what decides which studies you match. About 2 minutes · +50 points · +1 quality score.',
        'A two-minute update helps us match you to more of the studies that fit you.',
      ],
      ['Start receiving surveys', 'Redeem what you earn'],
      [
        'Invitations arrive by email and on your dashboard, each showing its reward first.',
        'Your points are waiting on your dashboard. Redeem once you reach the minimum shown there.',
      ],
      ['Log in to my dashboard &rarr;', 'Go to my dashboard &rarr;'],
      ['Log in to my dashboard&nbsp;&nbsp;&rarr;', 'Go to my dashboard&nbsp;&nbsp;&rarr;'],
      [
        'You are receiving this because your Turn2Opinion account was just activated.',
        reason('Turn2Opinion'),
      ],
    ],
    drop: ['How does it all work?'],
    // T2O's "Account active" mail has no preferences or unsubscribe link: add both after "Sent to".
    footerLinks: { after: 'Sent to {{ user.mail }}', color: '#56618C' },
  },
  {
    pack: 'mfr-system',
    panel: 'MyFrequentRewards',
    site: 'www.myfrequentrewards.com',
    sample: { name: 'Priya', email: 'priya.s@example.com' },
    subjects: [
      'What’s new at MyFrequentRewards this month',
      '{{ user.name.first }}, your MyFrequentRewards newsletter is here',
      'News, tips and rewards from MyFrequentRewards',
    ],
    preheader: 'Panel news, one tip for more invitations and how to redeem. A two-minute read.',
    raw: [
      ['Log in and complete your profile to start matching to studies.', '{{preheader}}'],
      // The welcome art carries "Account live"; the pack's survey art suits a newsletter.
      ['heroes/h-welcome.jpg', 'heroes/h-survey.jpg'],
      [
        'A member account card carrying an approved seal, beside a struck approval badge',
        'A survey card matched to you, beside a clock and a reward coin',
      ],
      ['heroes/d-check.png', 'heroes/d-mail.png'],
    ],
    text: [
      ['Your account is', 'Your newsletter is'],
      ['active', 'here'],
      ['. Nothing is outstanding.', '. News, tips and rewards inside.'],
      [
        'Your password is created and the panel is open to you. The one thing left that matters is your profile — it is what decides which studies you are invited to.',
        'A short round-up from the MyFrequentRewards team: what is new on the panel, one tip for more invitations and how to redeem what you earn.',
      ],
      ['Account live', 'Panel news'],
      ['Next: your profile', 'A profile tip'],
      ['A few minutes', '2-minute read'],
      [', you’re all set.', ', here’s what’s new.'],
      [
        'Your password is created and the account is live. Nothing is outstanding.',
        'Thank you for being part of the panel. Here is what has been happening this month.',
      ],
      ['Log in to my account', 'Go to my account', { all: true }],
      ['What to do next', 'In this issue'],
      [
        'Your profile is what decides which studies you are invited to, so it is worth doing before anything else.',
        'Four quick things from the panel this month.',
      ],
      ['Log in to your dashboard', 'New surveys every week'],
      ['Everything about your account lives there.', 'Fresh studies are added all the time.'],
      ['Complete your profile', 'Keep your profile up to date'],
      [
        'A few minutes, mostly tick boxes — and it is what matching reads.',
        'A two-minute update helps us match you to more studies.',
      ],
      ['Receive invitations matched to you', 'Watch your inbox and dashboard'],
      [
        'Each one shows the reward and the length before you start.',
        'Every invitation shows the reward and the length before you start.',
      ],
      ['Earn for every completed survey', 'Redeem what you earn'],
      ['We look forward to your insights.', 'Thank you for every opinion you share.'],
      [
        'You are receiving this because your MyFrequentRewards account was just activated.',
        reason('MyFrequentRewards'),
      ],
    ],
    drop: [],
    footerLinks: { preferences: true },
  },
  ...['patient', 'caregiver', 'hcp'].map(mhoSpec),
];

function mhoSpec(segment) {
  const pack = `mho-${segment}`;
  const sample = {
    patient: { name: 'Rohan', email: 'rohan.mehta@example.com' },
    caregiver: { name: 'Meera', email: 'meera.nair@example.com' },
    hcp: { name: 'Ananya', email: 'ananya.rao@example.com' },
  }[segment];
  const preheader = {
    patient: 'Your password is set. 6 short profiles unlock your health surveys.',
    caregiver: 'Your password is set. 7 short profiles unlock your caregiver surveys.',
    hcp: 'Your password is set. Complete your profiles to earn +70 points each and start receiving studies.',
  }[segment];
  const points = { patient: 'points', caregiver: 'Care Points', hcp: 'Reward Points' }[segment];
  // General wording only: nothing in a newsletter says or suggests anything about a member's health.
  const own = {
    patient: [
      ['Welcome! Let’s build your health story together.', 'Here’s what’s new this month.'],
      [
        'Start with a few short profiles about you. Each one helps us invite you to studies that truly fit your life.',
        'Thank you for being part of MyHealthOpinions. Every opinion you share helps make healthcare research better.',
      ],
      [
        'Log in to your dashboard',
        'New studies are added every week — each shows the reward and the length first',
      ],
      [
        'Complete 6 short About You profiles — each adds +50 points and +1 Quality Score',
        'Keep your About You profiles up to date — it helps us invite you to studies that fit you',
      ],
      [
        'Your surveys unlock as your profile grows — each shows the reward and the length first',
        `Redeem your ${points} from your dashboard, whenever suits you`,
      ],
    ],
    caregiver: [
      ['Your care makes a difference. Let’s capture it.', 'Here’s what’s new this month.'],
      [
        'A few warm questions about you and the care you give is all it takes to open your first surveys.',
        'Thank you for being part of the Circle of Care. Every opinion you share helps make care better for families.',
      ],
      [
        'Log in to your dashboard',
        'New studies are added every week — each shows the reward and the length first',
      ],
      [
        'Complete 7 short About You profiles — each adds +50 Care Points and +1 Quality Score',
        'Keep your About You profiles up to date — it helps us invite you to studies that fit you',
      ],
      [
        'Your surveys open one at a time — each shows the reward and the length first',
        `Redeem your ${points} from your dashboard, whenever care allows`,
      ],
    ],
    hcp: [
      ['§02 · Auth', 'Monthly · Newsletter'],
      ['▸ Orders', '▸ Briefing'],
      ['Welcome to the Healthcare Professionals panel.', 'Here’s what’s new on the panel this month.'],
      [
        'Your expertise moves healthcare research forward. Every profile you complete sequences one gene of your Clinical Genome.',
        'Thank you for the expertise you share with us. A short round-up that fits between clinics.',
      ],
      [
        'Log in to your dashboard',
        'New studies are added every week — each shows the reward and the length before you start',
      ],
      [
        'Complete your 11 professional profiles — each adds +70 Reward Points and +5 Quality Score',
        'Keep your professional profiles up to date — it helps us invite you to studies that fit your practice',
      ],
      [
        'Watch for study invitations — each shows the reward and the length before you start',
        `Redeem your ${points} from your dashboard, whenever suits you`,
      ],
    ],
  }[segment];
  return {
    pack,
    panel: 'MyHealthOpinions',
    site: 'www.myhealthopinions.com',
    sample,
    subjects: [
      'What’s new at MyHealthOpinions this month',
      '{{ user.name.first }}, your MyHealthOpinions newsletter is here',
      'News, tips and rewards from MyHealthOpinions',
    ],
    preheader: 'Panel news, one tip for more invitations and how to redeem. A two-minute read.',
    raw: [
      [preheader, '{{preheader}}'],
      // The member id is only known to the panel; a newsletter does not need it.
      ['{{ user.memberId | default: "your member ID" }}', 'About 2 minutes'],
    ],
    text: [
      ['Your password is set and your account is', 'Your MyHealthOpinions newsletter is'],
      ['now active', 'here'],
      [
        'Nothing else is needed to keep it open. What decides how many invitations you receive is your profile — that is the next step.',
        'A short round-up from the team: what is new on the panel, one tip for more invitations and how to redeem your rewards.',
      ],
      ['Status', 'From'],
      ['Active', 'The MHO team'],
      ['Member ID', 'Reading time'],
      ['Next step', 'Action needed'],
      ['Your profiles', 'None'],
      ['What to do next', 'In this issue'],
      ['Log in to my dashboard', 'Go to my dashboard'],
      ['Log in to my dashboard →', 'Go to my dashboard →'],
      ...own,
      [
        'You are receiving this because your MyHealthOpinions account was just activated.',
        reason('MyHealthOpinions'),
      ],
    ],
    drop: ['Your Health Pulse', 'Your Circle of Care', 'Your Clinical Genome'],
    footerLinks: { preferences: true },
  };
}

/** The pack's top-level content rows (the rows of the 600px column), as [start, end) offsets. */
function contentRows(s) {
  const re = /<(\/?)(table|tr|td|tbody)\b[^>]*>/g;
  re.lastIndex = s.indexOf('<body');
  const stack = [];
  const rows = [];
  let m;
  while ((m = re.exec(s))) {
    if (!m[1]) stack.push({ tag: m[2], at: m.index });
    else {
      const open = stack.pop();
      if (open?.tag === 'tr') rows.push({ depth: stack.length, start: open.at, end: re.lastIndex });
    }
  }
  return rows.filter((r) => r.depth === 9).sort((a, b) => a.start - b.start);
}

const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

function replaceOnce(s, from, to, what, all = false) {
  const n = s.split(from).length - 1;
  if (n === 0 || (!all && n > 1)) throw new Error(`${what}: "${from.slice(0, 70)}" found ${n} times`);
  return s.split(from).join(to);
}

/** Builds one newsletter from its pack's "Account active" mailer. */
export function buildNewsletter(mailersDir, spec) {
  let s = readFileSync(join(mailersDir, spec.pack, 'welcome.liquid'), 'utf8');
  const what = `${spec.pack}/newsletter`;
  s = s.replace(/^\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}\n?/, '');
  for (const anchor of spec.drop) {
    const row = contentRows(s).find((r) => plain(s.slice(r.start, r.end)).includes(anchor));
    if (row) s = s.slice(0, row.start) + s.slice(row.end);
  }
  if (
    spec.drop.length &&
    contentRows(s).some((r) => spec.drop.some((a) => plain(s.slice(r.start, r.end)).includes(a)))
  )
    throw new Error(`${what}: a row to drop is still there`);
  for (const [from, to] of spec.raw)
    s = replaceOnce(s, from, to.replace('{{preheader}}', spec.preheader), what);
  for (const [from, to, opt] of spec.text) {
    // A text node: the words between two tags, with any spaces around them.
    const re = new RegExp(`>(\\s*)${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s*)<`, 'g');
    const n = [...s.matchAll(re)].length;
    if (n === 0 || (!opt?.all && n > 1))
      throw new Error(`${what}: text "${from.slice(0, 70)}" found ${n} times`);
    s = s.replace(re, (_, a, b) => `>${a}${to}${b}<`);
  }
  s = replaceOnce(s, '{{ user.origin }}', spec.site, what, true);
  s = replaceOnce(s, LEGAL_OLD, LEGAL_FOOTER, what, true);
  s = s.replace(/<title>[^<]*<\/title>/, `<title>${spec.subjects[0]}</title>`);
  s = s.replace(/(<body[^>]*>)/, `$1${EDIT_NOTE}`);
  if (spec.footerLinks.preferences) {
    s = s.replace(
      /(<a href="\{\{ preferences_url \}\}"([^>]*)>)Email preferences<\/a>/,
      (whole, _open, attrs) => `${whole} · <a href="{{ unsubscribe_url }}"${attrs}>Unsubscribe</a>`,
    );
  } else {
    const st = `color:${spec.footerLinks.color};text-decoration:underline`;
    s = replaceOnce(
      s,
      spec.footerLinks.after,
      `${spec.footerLinks.after} · <a href="{{ preferences_url }}" style="${st}">Email preferences</a> · <a href="{{ unsubscribe_url }}" style="${st}">Unsubscribe</a>`,
      what,
    );
  }
  for (const must of [
    '{{ unsubscribe_url }}',
    '{{ preferences_url }}',
    'Unsubscribe',
    LEGAL_FOOTER,
    spec.preheader,
  ])
    if (!s.includes(must)) throw new Error(`${what}: ${must} is missing`);
  if (/\{%/.test(s)) throw new Error(`${what}: Liquid logic left in the template`);
  const header = [
    '{%- comment -%}',
    '===============================================================================',
    `  ${spec.panel} — Newsletter (made by MADP from this pack's "Account active" mailer)`,
    '  -----------------------------------------------------------------------------',
    '  File       : newsletter.liquid (generated by ops/mailers/newsletters.mjs — edit',
    '               that script, not this file)',
    '  Class      : Engagement (marketing — unsubscribe required)',
    '  Sent by    : MADP Engagement studio, campaign kind "newsletter", only to members',
    '               with an e-mail marketing opt-in ("Send me news and offers"), never',
    '               to minors.',
    '',
    '  SUBJECT LINES',
    ...spec.subjects.map((x, i) => `    ${i + 1}. ${x}`),
    '',
    '  PREHEADER',
    `    ${spec.preheader}`,
    '===============================================================================',
    '{%- endcomment -%}',
  ].join('\n');
  const liquid = `${header}\n${s}`;
  // The designers' sample render: sample name and address, the brand's own preference pages.
  const html = s
    .split('{{ user.name.first }}')
    .join(spec.sample.name)
    .split('{{ user.mail }}')
    .join(spec.sample.email)
    .split('{{ member.email }}')
    .join(spec.sample.email)
    .split('{{ preferences_url }}')
    .join(`https://${spec.site}/account/preferences`)
    .split('{{ unsubscribe_url }}')
    .join(`https://${spec.site}/unsubscribe`);
  const text = newsletterText(spec);
  return { liquid, html, text, entry: catalogueEntry(spec, liquid) };
}

function newsletterText(spec) {
  const mho = spec.panel === 'MyHealthOpinions';
  return [
    spec.subjects[0],
    '',
    'Hi {{ user.name.first }},',
    '',
    `Thank you for being part of ${spec.panel}. Here is a short round-up of what has been happening this month.`,
    '',
    'IN THIS ISSUE',
    `- New ${mho ? 'studies' : 'surveys'} every week: each invitation shows the reward and the length before you start.`,
    '- Keep your profiles up to date: a two-minute update helps us invite you to more of the studies that fit you.',
    '- Redeem what you earn: your rewards are waiting on your dashboard.',
    '',
    `Go to my dashboard: https://${spec.site}/?login`,
    '',
    'Your answers are used for research only. They are reported in aggregate, never attributed to you by name, and never sold on or used for advertising.',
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
  for (const m of `${body} ${spec.subjects.join(' ')}`.matchAll(/\{\{-?\s*([A-Za-z_][\w.]*)/g))
    found.add(m[1]);
  found.add('user.mail');
  return {
    id: 'newsletter',
    code: null,
    name: 'Newsletter',
    group: 'Engagement',
    transactional: false,
    internal: false,
    trigger: 'Sent by MADP as a newsletter campaign, only to members who opted in to news and offers',
    subjects: spec.subjects,
    subjectsSample: spec.subjects.map((x) => x.split('{{ user.name.first }}').join(spec.sample.name)),
    preheader: spec.preheader,
    cta: 'Go to my dashboard',
    reason: reason(spec.panel),
    campaignKind: 'newsletter',
    fields: [...found].sort(),
  };
}

/** Writes every newsletter and puts its entry in the catalogue (replacing an older one). */
export function writeNewsletters(mailersDir) {
  const path = join(mailersDir, 'catalogue.json');
  const catalogue = JSON.parse(readFileSync(path, 'utf8'));
  for (const spec of NEWSLETTERS) {
    const pack = catalogue.packs.find((p) => p.id === spec.pack);
    if (!pack) throw new Error(`Pack ${spec.pack} is not in the catalogue`);
    const n = buildNewsletter(mailersDir, spec);
    writeFileSync(join(mailersDir, spec.pack, 'newsletter.liquid'), n.liquid);
    writeFileSync(join(mailersDir, spec.pack, 'newsletter.html'), n.html);
    writeFileSync(join(mailersDir, spec.pack, 'newsletter.txt'), n.text);
    pack.templates = [...pack.templates.filter((t) => t.id !== 'newsletter'), n.entry];
    console.log(`${spec.pack}: newsletter written`);
  }
  writeFileSync(path, `${JSON.stringify(catalogue, null, 1)}\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  writeNewsletters(join(dirname(fileURLToPath(import.meta.url)), '../../apps/api/mailers'));
