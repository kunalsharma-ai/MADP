/**
 * Capabilities a panel can declare in its discovery answer. MADP calls only the routes of declared capabilities and
 * shows "this panel does not offer that" for the rest, so a small panel can join with the core set and grow later.
 *
 * `core` capabilities are required for a panel to be connected at all. Everything else is optional.
 * `personal` marks capabilities whose read routes return personal data: the conformance kit probes them only when the
 * owner has approved live access to that panel.
 */
export interface CapabilityInfo {
  title: string;
  /** One plain sentence on what MADP does with it. */
  purpose: string;
  surface: 'sync' | 'admin' | 'push';
  core?: true;
  personal?: true;
}

export const CAPABILITIES = {
  // ---- read and sync (bearer token) ------------------------------------------------------------------------------
  'contract.discovery': {
    title: 'Contract discovery',
    purpose: 'Tells MADP which contract version the panel speaks and which capabilities it offers.',
    surface: 'sync',
    core: true,
  },
  'questions.read': {
    title: 'Question list',
    purpose: 'The profile questions, so MADP can map them to its attribute registry.',
    surface: 'sync',
    core: true,
  },
  'options.read': {
    title: 'Answer options',
    purpose: 'The options of each question, for value mapping.',
    surface: 'sync',
    core: true,
  },
  'questionnaires.read': {
    title: 'Profile questionnaires',
    purpose: 'Which questions belong to which profile, page by page.',
    surface: 'sync',
    core: true,
  },
  'members.read': {
    title: 'Member list (full import)',
    purpose: 'A full member import. Optional when the changes feeds are served.',
    surface: 'sync',
    personal: true,
  },
  'answers.read': {
    title: 'One member’s answers',
    purpose: 'A full answer import for named members.',
    surface: 'sync',
    personal: true,
  },
  'changes.members': {
    title: 'Member changes feed',
    purpose: 'Automatic sync: members changed since the last run.',
    surface: 'sync',
    core: true,
    personal: true,
  },
  'changes.answers': {
    title: 'Answer changes feed',
    purpose: 'Automatic sync: answers changed since the last run.',
    surface: 'sync',
    core: true,
    personal: true,
  },
  'changes.deletions': {
    title: 'Deletions feed',
    purpose: 'Deleted members and reset answers, so MADP deletes them too.',
    surface: 'sync',
    core: true,
    personal: true,
  },
  'changes.rewards': {
    title: 'Reward changes feed',
    purpose: 'Points rows for MADP’s read-only loyalty mirror.',
    surface: 'sync',
    personal: true,
  },
  'changes.responses': {
    title: 'Survey response changes feed',
    purpose: 'Survey outcomes for the loyalty mirror and survey reports.',
    surface: 'sync',
    personal: true,
  },
  special_category: {
    title: 'Special-category answers',
    purpose:
      'Declares that some answers are special-category (health) data. MADP then applies purpose checks, guardian consent for minors and larger cell sizes.',
    surface: 'sync',
  },
  // ---- push (panel to MADP) ---------------------------------------------------------------------------------------
  'webhooks.push': {
    title: 'Change webhooks',
    purpose: 'The panel tells MADP that something changed, so sync runs at once instead of on the schedule.',
    surface: 'push',
  },
  // ---- signed admin API -------------------------------------------------------------------------------------------
  'admin.members': {
    title: 'Member admin',
    purpose: 'Search, view and edit members, status, segment, ledger and unmasking with a reason.',
    surface: 'admin',
    personal: true,
  },
  'admin.members.actions': {
    title: 'Member actions',
    purpose: 'Password reset and welcome e-mails, and “log in as member” with session tracking.',
    surface: 'admin',
    personal: true,
  },
  'admin.members.engagement': {
    title: 'Member engagement view',
    purpose: 'What the member sees, survey history, alert channels and payout method.',
    surface: 'admin',
    personal: true,
  },
  'admin.members.duplicates': {
    title: 'Duplicate accounts',
    purpose: 'Find, merge (dry run first) and undo merges of duplicate accounts.',
    surface: 'admin',
    personal: true,
  },
  'admin.members.delete': {
    title: 'Delete and restore members',
    purpose:
      'Delete an account (soft: hidden and signed out, data kept), restore it within 30 days, or remove it for good.',
    surface: 'admin',
    personal: true,
  },
  'admin.trash': {
    title: 'Archive of console content',
    purpose:
      'Delete audiences, surveys, messages, help articles, rewards, offers, draws, tasks and stories; restore them within 30 days or remove them for good.',
    surface: 'admin',
  },
  'admin.members.archive': {
    title: 'Six-month check and archive',
    purpose: 'Archive inactive members and restore them.',
    surface: 'admin',
    personal: true,
  },
  'admin.question_bank': {
    title: 'Question bank',
    purpose: 'Questions, options, translations, rules, Excel import and export, and versions with review.',
    surface: 'admin',
  },
  'admin.profiles': {
    title: 'Profiles',
    purpose: 'Profile questionnaires and completion rates.',
    surface: 'admin',
  },
  'admin.about_you': {
    title: 'About You lock',
    purpose:
      'Which profiles a member must finish before surveys and the other profiles open, per brand and segment (contract 1.1).',
    surface: 'admin',
  },
  'admin.segments': {
    title: 'Segments',
    purpose: 'Panel segments such as consumer, B2B, teens, HCP.',
    surface: 'admin',
  },
  'admin.audiences': {
    title: 'Audiences',
    purpose: 'Saved audiences and their counts.',
    surface: 'admin',
  },
  'admin.surveys': {
    title: 'Surveys',
    purpose: 'Surveys, feasibility, invitations, responses and reconciliation.',
    surface: 'admin',
    personal: true,
  },
  'admin.points': {
    title: 'Points',
    purpose: 'Point adjustments with four-eyes approval, and holds.',
    surface: 'admin',
    personal: true,
  },
  'admin.quality': {
    title: 'Quality and referral checks',
    purpose: 'Quality tiers, review queue, per-member quality and referral fraud.',
    surface: 'admin',
    personal: true,
  },
  'admin.experts': {
    title: 'Expert verification',
    purpose: 'Review B2B and HCP verification requests.',
    surface: 'admin',
    personal: true,
  },
  'admin.tickets': {
    title: 'Support tickets',
    purpose: 'Ticket desk with replies and notes.',
    surface: 'admin',
    personal: true,
  },
  'admin.messages': {
    title: 'Portal messages',
    purpose: 'Messages shown in the member portal.',
    surface: 'admin',
  },
  'admin.help': { title: 'Help centre', purpose: 'Help articles per brand.', surface: 'admin' },
  'admin.content': {
    title: 'Content and legal pages',
    purpose: 'Pages with drafts, second-person review, revisions and restore.',
    surface: 'admin',
  },
  'admin.switches': {
    title: 'Feature switches',
    purpose: 'Feature on/off per brand, segment and country.',
    surface: 'admin',
  },
  'admin.reminders': {
    title: 'Auto reminders and channels',
    purpose: 'Rule-based reminders and the WhatsApp and SMS provider settings.',
    surface: 'admin',
  },
  'admin.prize_machines': {
    title: 'Prize machines',
    purpose: 'One prize machine per segment.',
    surface: 'admin',
  },
  'admin.reports': {
    title: 'Reports',
    purpose: 'Aggregate counts per brand. No personal data.',
    surface: 'admin',
  },
  'admin.rewards': {
    title: 'Rewards and redemptions',
    purpose: 'Reward catalogue and the redemption queue.',
    surface: 'admin',
    personal: true,
  },
  'admin.draws': { title: 'Lucky draws', purpose: 'Draws, run and cancel.', surface: 'admin' },
  'admin.offers': { title: 'Offers', purpose: 'Bonus offers and ending them.', surface: 'admin' },
  'admin.engagement': {
    title: 'Engagement studio',
    purpose: 'Tasks, ideas, stories and streaks.',
    surface: 'admin',
  },
  'admin.teens': {
    title: 'Teens and guardians',
    purpose: 'Teen registrations, guardian links, turning 18.',
    surface: 'admin',
    personal: true,
  },
  'admin.data_requests': {
    title: 'Data requests',
    purpose: 'Member access and deletion requests.',
    surface: 'admin',
    personal: true,
  },
  'admin.token': {
    title: 'Token lifetime and renew',
    purpose:
      'Shows when the token MADP calls with ends, and renews it with the lifetime the owner picks (days or never).',
    surface: 'admin',
  },
  // ---- automated support (since 1.6.0) -------------------------------------------------------------------------
  'admin.support.status': {
    title: 'Support member snapshot',
    purpose:
      'The automated support engine reads one member’s points, threshold, profile completion and the chosen survey and redemption, to answer a ticket with the member’s real status.',
    surface: 'admin',
    personal: true,
  },
  'admin.support.actions': {
    title: 'Support auto-fixes',
    purpose:
      'The automated support engine asks the panel to do an approved fix (resend a voucher, send a reset link, credit points within limits), each with an idempotency key.',
    surface: 'admin',
  },
  'admin.support.link': {
    title: 'Support help desk link',
    purpose:
      'MADP tells the panel, over the same token, where its Ticket API is, which panel code to sign as and the key to sign with, so the panel server needs no MADP address or ticket key in its environment. MADP checks it every few minutes and sends it again when anything differs.',
    surface: 'admin',
  },
  // ---- quality score settings (since 1.7.0) ----------------------------------------------------------------------
  'admin.quality_settings': {
    title: 'Quality score settings',
    purpose:
      'MADP reads and sets the numbers the panel uses for the quality score: the scale, the starting score, the tiers and the points a finished profile or survey adds. Every change is approved by two MADP admins first.',
    surface: 'admin',
  },
  // ---- member contact details (since 1.9.0) -----------------------------------------------------------------------
  'admin.members.contact': {
    title: 'Member contact details',
    purpose:
      'An admin changes a member’s e-mail, phone, date of birth or address from MADP when the member asks (for example in a support ticket), with a reason. The panel checks the new values, refuses an e-mail or phone another member already uses, and asks the member to verify a changed e-mail or phone again.',
    surface: 'admin',
    personal: true,
  },
  // ---- new profiles and one answer at a time (since 1.10.0) ------------------------------------------------------
  'admin.profiles.create': {
    title: 'New profiles',
    purpose:
      'An admin adds a new profile to a segment from MADP. The panel creates it switched off and empty, so members see nothing until its questions are added through the questionnaire builder (approved by a second admin) and it is switched on.',
    surface: 'admin',
  },
  // ---- social follow verification (since 1.11.0) -----------------------------------------------------------------
  'admin.social_follows': {
    title: 'Social follow verification',
    purpose:
      'Members send their handle and a screenshot to show they follow the panel on social media. MADP lists the requests, shows the screenshot and approves or rejects each with a reason; approving credits the points once.',
    surface: 'admin',
    personal: true,
  },
  // ---- member ratings and reviews (since 1.12.0) ------------------------------------------------------------------
  'admin.ratings': {
    title: 'Member ratings',
    purpose:
      'Members rate the panel (1 to 5 stars and a few words) from the About section of its site. A rating waits until an admin approves it in MADP; only approved ratings show on the site. An admin can also take an approved rating down again, always with a reason.',
    surface: 'admin',
    personal: true,
  },
  // ---- members' team chat (since 1.13.0) --------------------------------------------------------------------------
  'admin.chat': {
    title: 'Team chat',
    purpose:
      "Members write to the panel's team from the Messages page of the member area. MADP lists the conversations, opens one, answers, marks it read, assigns it and closes it. A reply e-mails the member only when the panel's own switch for that is on.",
    surface: 'admin',
    personal: true,
  },
  // ---- the guardian's e-mail on a teen registration (since 1.14.0) ----------------------------------------------
  'admin.teens.guardian_address': {
    title: "Change a teen's guardian e-mail",
    purpose:
      "When a teen typed the parent's or guardian's e-mail wrong, an admin changes it from MADP with a reason, while the registration still waits for the guardian's first answer. The old link stops working and a fresh invitation goes to the new address while the panel's console e-mail switch is on.",
    surface: 'admin',
    personal: true,
  },
  // ---- parents, teen surveys and the member's device (since 1.24.0) -----------------------------------------------
  'admin.teens.parents': {
    title: 'The parents of teens who may take surveys',
    purpose:
      'One row per teen of 13 to 17 whose parent or guardian has an active permission: who the parent is and which teen is theirs. A parent who declined, withdrew or never answered is never listed. Being listed is not a yes to surveys of their own: MADP asks the parent for that first.',
    surface: 'admin',
    personal: true,
  },
  'admin.partner_surveys.teens': {
    title: 'Partner surveys for teens',
    purpose:
      "A card for a member under 18 is taken only when it is marked as a teen survey and the parent's permission is active, and it can't be opened any more once the permission ends.",
    surface: 'admin',
  },
  'admin.members.device': {
    title: 'The device members use',
    purpose:
      'Phone, tablet, laptop or desktop, and the operating system, as the member area last saw them, with filters in the member list. Two words and a date only, never the browser string or a device id.',
    surface: 'admin',
  },
  // ---- partner surveys with a personal link per member (since 1.15.0) --------------------------------------------
  'admin.partner_surveys': {
    title: "Partner surveys on the member's Surveys page",
    purpose:
      "MADP sends one card per member for a partner's survey (Supply360): the name, minutes, points and the member's own link. The panel lists it with the member's other surveys and gives out the link only when the member starts it. How it ended and whether points are due come from MADP, never from the member's browser.",
    surface: 'admin',
    personal: true,
  },
  // ---- "please complete your profile" pop-up (since 1.16.0) ------------------------------------------------------
  'admin.profile_prompt': {
    title: '"Please complete your profile" pop-up at login',
    purpose:
      'A member with a required profile question still open sees a pop-up in the member area; its button opens the profile at that question. MADP switches it on per segment, sets the words and how often it comes, and reads how many members saw it, opened it and finished. The panel works out who sees it from the live answers. Only counts travel, never who or which question.',
    surface: 'admin',
  },
  // ---- celebration look of portal messages (since 1.17.0) --------------------------------------------------------
  'admin.messages.styles': {
    title: 'Celebration look for portal messages',
    purpose:
      'A portal message carries a style: normal, New Year, Festival or Thank you. The member site shows a styled message as a festive card in the panel’s own colours when the member opens it. The words stay the admin’s own.',
    surface: 'admin',
  },
  // ---- Social Media Rewards (since 1.18.0) -----------------------------------------------------------------------
  'admin.social_rewards': {
    title: 'Social Media Rewards',
    purpose:
      'Members send the link or a screenshot of a post, reel, video, story, follow or share about the panel. MADP switches each activity on per segment and sets its points, reviews every submission, and releases the points after the waiting days with its own transaction id. The panel credits its points ledger once per transaction id.',
    surface: 'admin',
    personal: true,
  },
  // ---- special-event themes of the member dashboards (since 1.19.0) ------------------------------------------------
  'admin.event_themes': {
    title: 'Special-event themes on the member dashboards',
    purpose:
      'MADP sends the calendar of special events (dates, countries, dashboards, colours and animation as data) for the coming months. The panel keeps it and its member site shows the right event by itself, on the member’s own local day, also while MADP is away. A member can hide an event, all religious and cultural days, or all themes.',
    surface: 'admin',
  },
  // ---- Connect, the SampConnect module (since 1.20.0) --------------------------------------------------------------
  'admin.connect': {
    title: 'Connect in the member dashboards',
    purpose:
      'The panel shows one Connect entry in its dashboards and opens SampConnect for the signed-in member, without another sign-up. MADP sets the switch, the address, the launch key, the segments and the notice, and reads which members saw the notice, opted out, or have a parent’s yes.',
    surface: 'admin',
    personal: true,
  },
  'admin.connect.guardian_asks': {
    title: 'Ask parents about SampConnect',
    purpose:
      'The team asks the parents of teens for their yes to SampConnect from MADP, without waiting for the teen’s button, and offers the parents SampConnect of their own. The panel sends the e-mail and keeps the link, so nobody can answer for a parent. At most three e-mails, a week apart.',
    surface: 'admin',
    personal: true,
  },
  'admin.members.outbox': {
    title: 'Show the e-mails the panel sent to a member',
    purpose:
      'An admin opens what one member, or a teen’s parent, got from the panel itself: confirmations, consent requests, ticket answers. The panel keeps each e-mail without its links and codes, for 180 days; after that only the line with subject and time stays.',
    surface: 'admin',
    personal: true,
  },
  'admin.students': {
    title: 'Student questions, run from MADP',
    purpose:
      'An adult member whose employment status is Student is asked about studies and career plans inside the Education profile, and not about work or personal income. MADP turns this on and off, switches single questions, changes their wording, and decides what members typed under Other: it joins the list, is merged with a listed answer, or stays out. Off until MADP turns it on. MADP sees typed texts with a count, never who wrote them.',
    surface: 'admin',
  },
  'admin.question_bank.option': {
    title: 'Add, change or retire one answer',
    purpose:
      'An admin adds, changes or retires one answer of a question without sending the whole list again, so very long lists such as cities can be kept up to date. A retired answer is hidden from members, never deleted, and members’ saved answers keep it.',
    surface: 'admin',
  },
} as const satisfies Record<string, CapabilityInfo>;

export type Capability = keyof typeof CAPABILITIES;
export const CAPABILITY_IDS = Object.keys(CAPABILITIES) as Capability[];
export const CORE_CAPABILITIES = CAPABILITY_IDS.filter((c) => (CAPABILITIES[c] as CapabilityInfo).core);

export function isCapability(c: string): c is Capability {
  return Object.hasOwn(CAPABILITIES, c);
}

/**
 * What the shared panel backend (the one image that serves T2O, MFR and MHO today) offers. Used for a panel that has
 * not answered discovery yet, so the three existing panels keep working while the backend adds the discovery route.
 * `special_category` is added per panel (MHO), never assumed.
 */
/** Optional capabilities the shared backend does not serve yet: a panel offers them only by declaring them. */
const NOT_ON_SHARED_BACKEND = new Set<Capability>([
  'special_category',
  'webhooks.push',
  'admin.support.status',
  'admin.support.actions',
  'admin.quality_settings',
  'admin.support.link',
  'admin.members.contact',
  'admin.profiles.create',
  'admin.question_bank.option',
  'admin.social_follows',
  'admin.ratings',
  'admin.chat',
  'admin.teens.guardian_address',
  'admin.partner_surveys',
  'admin.profile_prompt',
  'admin.messages.styles',
  'admin.social_rewards',
  'admin.event_themes',
  'admin.connect',
  'admin.connect.guardian_asks',
  'admin.members.outbox',
  'admin.students',
  'admin.teens.parents',
  'admin.partner_surveys.teens',
  'admin.members.device',
]);

export const SHARED_BACKEND_CAPABILITIES: Capability[] = CAPABILITY_IDS.filter(
  (c) => !NOT_ON_SHARED_BACKEND.has(c),
);
