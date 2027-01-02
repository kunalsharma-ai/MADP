import type { Capability } from './capabilities.js';

/**
 * Every route of the contract. This table is the single source of panel routes: MADP's connectors build their paths
 * from it, the OpenAPI document is generated from it, and the conformance kit probes from it.
 *
 * Paths use `{param}` placeholders and are relative to the panel's base URL. They are the T2O backend's routes.
 */
export type Method = 'GET' | 'POST' | 'PUT';
export type Auth = 'bearer' | 'signed' | 'either';

export interface Operation {
  /** Stable id: `<resource>.<method>` for read and sync routes, `admin.<resource>.<method>` for admin ones. Used as the OpenAPI operationId. */
  id: string;
  resource: string;
  method: Method;
  path: string;
  capability: Capability;
  auth: Auth;
  summary: string;
  /** Changes data on the panel. The conformance kit never calls these. */
  writes: boolean;
  /** Query parameters the route understands (all optional). */
  query?: readonly string[];
  /** Allowed values of path parameters that are a fixed list (e.g. `{action}`). */
  enums?: Readonly<Record<string, readonly string[]>>;
  /** For the conformance kit: the record schema of the answer, by name in records.ts. */
  answer?:
    'questions' | 'options' | 'profiles' | 'members' | 'answerMap' | 'changes' | 'discovery' | 'adminList';
}

interface ResourceSpec {
  path: string;
  capability: Capability;
  auth?: Auth;
  methods: Partial<Record<Method, string>>;
  query?: readonly string[];
  enums?: Readonly<Record<string, readonly string[]>>;
  answer?: Operation['answer'];
}

const CHANGES_QUERY = ['cursor', 'since', 'limit'] as const;

/** Read and sync routes (bearer token), the T2O backend's public API. */
const SYNC: Record<string, ResourceSpec> = {
  contract: {
    path: '/api/v1/contract',
    capability: 'contract.discovery',
    auth: 'either',
    methods: { GET: 'Contract version, brands and capabilities of this panel' },
    answer: 'discovery',
  },
  question: {
    path: '/api/v1/question',
    capability: 'questions.read',
    methods: { GET: 'All profile questions' },
    answer: 'questions',
  },
  option: {
    path: '/api/v1/option/{question}',
    capability: 'options.read',
    methods: { GET: 'Options of one question' },
    answer: 'options',
  },
  profile: {
    path: '/api/v1/profile',
    capability: 'questionnaires.read',
    methods: { GET: 'Profile questionnaires with their pages of question names' },
    answer: 'profiles',
  },
  user: {
    path: '/api/v1/user',
    capability: 'members.read',
    methods: { GET: 'All members (admin token only). Full import' },
    answer: 'members',
  },
  changesMembers: {
    path: '/api/v1/changes/members',
    capability: 'changes.members',
    methods: { GET: 'Members changed since a cursor, including deactivated and soft-deleted' },
    query: CHANGES_QUERY,
    answer: 'changes',
  },
  changesAnswers: {
    path: '/api/v1/changes/answers',
    capability: 'changes.answers',
    methods: { GET: 'Answers changed since a cursor' },
    query: CHANGES_QUERY,
    answer: 'changes',
  },
  changesDeletions: {
    path: '/api/v1/changes/deletions',
    capability: 'changes.deletions',
    methods: { GET: 'Tombstones of deleted members and reset answers' },
    query: CHANGES_QUERY,
    answer: 'changes',
  },
  changesRewards: {
    path: '/api/v1/changes/rewards',
    capability: 'changes.rewards',
    methods: { GET: 'Reward rows changed since a cursor (no free-text remarks)' },
    query: CHANGES_QUERY,
    answer: 'changes',
  },
  changesResponses: {
    path: '/api/v1/changes/responses',
    capability: 'changes.responses',
    methods: { GET: 'Survey responses changed since a cursor (no telemetry)' },
    query: CHANGES_QUERY,
    answer: 'changes',
  },
  userProfile: {
    path: '/api/v1/user/{id}/profile',
    capability: 'answers.read',
    methods: { GET: 'One member’s answers keyed by question name' },
    answer: 'answerMap',
  },
};

const A = '/api/v1/admin';
const LIST = ['limit', 'skip', 'q', 'status'] as const;
const VERSION_ACTIONS = { action: ['review', 'publish', 'discard'] } as const;

/** Signed admin routes (the shared backend's `/api/v1/admin`). The brand is the signed `x-madp-origin` header. */
const ADMIN: Record<string, ResourceSpec> = {
  // members
  members: {
    path: `${A}/members`,
    capability: 'admin.members',
    methods: { GET: 'Search members' },
    query: [
      'q',
      'status',
      'segment',
      'country',
      'gender',
      'type',
      'bornFrom',
      'bornTo',
      // mobile, tablet, laptop, desktop or unknown, and the operating system (since 1.24.0, admin.members.device)
      'device',
      'os',
      'sort',
      'order',
      'limit',
      'skip',
      'full',
    ],
    answer: 'adminList',
  },
  member: {
    path: `${A}/members/{id}`,
    capability: 'admin.members',
    query: ['full'],
    methods: { GET: 'One member (masked)', PUT: 'Change member fields' },
  },
  // the e-mails the panel itself sent (since 1.27.0)
  memberMails: {
    path: `${A}/members/{id}/mails`,
    capability: 'admin.members.outbox',
    query: ['who', 'page'],
    methods: {
      GET: 'E-mails the panel sent to this member or, with who=parent, to the parent whose permission for the teen is active, newest first: {items [{id, subject, ok (the mail service took it), at}], total, page, pageSize, to (masked address, null without one)}. Only e-mails sent since the panel runs 1.27.0',
    },
  },
  memberMail: {
    path: `${A}/members/{id}/mails/{mailId}`,
    capability: 'admin.members.outbox',
    query: ['who'],
    methods: {
      GET: 'One of them: {id, subject, ok, at, to (masked), html}. The panel takes links, scripts, codes and tokens out before it saves an e-mail. html is null once the content is older than 180 days',
    },
  },
  // contact details on the member's request (since 1.9.0)
  memberContact: {
    path: `${A}/members/{id}/contact`,
    capability: 'admin.members.contact',
    methods: {
      PUT: 'Change e-mail, phone, date of birth or address: body {email?, phone?, dob? (YYYY-MM-DD), address? {house, street, city, state, country, zipcode}, reason, ticket_no?}; answers {changed, before, after} with masked values',
    },
  },
  memberLedger: {
    path: `${A}/members/{id}/ledger`,
    capability: 'admin.members',
    methods: { GET: 'Points ledger of a member' },
  },
  memberStatus: {
    path: `${A}/members/{id}/status`,
    capability: 'admin.members',
    methods: { POST: 'Set member status with a reason' },
  },
  memberSegment: {
    path: `${A}/members/{id}/segment`,
    capability: 'admin.members',
    methods: { POST: 'Move a member to another segment' },
  },
  memberUnmask: {
    path: `${A}/members/{id}/unmask`,
    capability: 'admin.members',
    methods: { POST: 'Unmask contact details with a reason' },
  },
  memberResetPassword: {
    path: `${A}/members/{id}/reset-password`,
    capability: 'admin.members.actions',
    methods: { POST: 'Send a password reset e-mail' },
  },
  memberResendWelcome: {
    path: `${A}/members/{id}/resend-welcome`,
    capability: 'admin.members.actions',
    methods: { POST: 'Send the welcome e-mail again' },
  },
  memberLoginAs: {
    path: `${A}/members/{id}/login-as`,
    capability: 'admin.members.actions',
    methods: { POST: 'Start a “log in as member” session' },
  },
  memberAdminSessions: {
    path: `${A}/members/{id}/admin-sessions`,
    capability: 'admin.members.actions',
    methods: { GET: 'Admin sessions on this member' },
  },
  memberAdminSessionEnd: {
    path: `${A}/members/{id}/admin-sessions/{sid}/end`,
    capability: 'admin.members.actions',
    methods: { POST: 'End an admin session' },
  },
  memberEngagement: {
    path: `${A}/members/{id}/engagement`,
    capability: 'admin.members.engagement',
    methods: { GET: 'What the member sees: streaks, alerts, payout method' },
  },
  memberResponses: {
    path: `${A}/members/{id}/responses`,
    capability: 'admin.members.engagement',
    methods: { GET: 'Survey participation of a member' },
    query: LIST,
  },
  memberAlerts: {
    path: `${A}/members/{id}/alerts`,
    capability: 'admin.members.engagement',
    methods: { PUT: 'Alert channels of a member' },
  },
  memberPayoutClear: {
    path: `${A}/members/{id}/payout/clear`,
    capability: 'admin.members.engagement',
    methods: { POST: 'Clear the saved payout method' },
  },
  duplicates: {
    path: `${A}/members/duplicates`,
    capability: 'admin.members.duplicates',
    methods: { GET: 'Likely duplicate accounts' },
    query: [...LIST, 'by', 'full'],
    answer: 'adminList',
  },
  merge: {
    path: `${A}/members/merge`,
    capability: 'admin.members.duplicates',
    methods: { POST: 'Merge accounts (dry run unless dryRun=0)' },
    query: ['dryRun'],
  },
  merges: {
    path: `${A}/members/merges`,
    capability: 'admin.members.duplicates',
    methods: { GET: 'Past merges' },
    query: LIST,
    answer: 'adminList',
  },
  mergeUndo: {
    path: `${A}/members/merges/{id}/undo`,
    capability: 'admin.members.duplicates',
    methods: { POST: 'Undo a merge' },
  },
  memberDelete: {
    path: `${A}/members/{id}/delete`,
    capability: 'admin.members.delete',
    methods: { POST: 'Delete a member (soft, with a reason); restorable for 30 days' },
  },
  memberPurge: {
    path: `${A}/members/{id}/purge`,
    capability: 'admin.members.delete',
    methods: { POST: 'Permanently delete a deleted member (second admin, cannot be undone)' },
  },
  memberUndelete: {
    path: `${A}/members/{id}/undelete`,
    capability: 'admin.members.delete',
    methods: { POST: 'Restore a deleted member within 30 days' },
  },
  trash: {
    path: `${A}/trash`,
    capability: 'admin.trash',
    methods: { GET: 'Deleted console content, newest first' },
    query: ['kind'],
  },
  trashDelete: {
    path: `${A}/trash/{kind}/{id}/delete`,
    capability: 'admin.trash',
    methods: {
      POST: 'Delete (soft) an audience, survey, message, help article, reward, offer, draw, task or story',
    },
  },
  trashRestore: {
    path: `${A}/trash/{kind}/{id}/restore`,
    capability: 'admin.trash',
    methods: { POST: 'Restore deleted content within 30 days' },
  },
  trashPurge: {
    path: `${A}/trash/{kind}/{id}/purge`,
    capability: 'admin.trash',
    methods: { POST: 'Remove deleted content for good (second admin)' },
  },
  archiveRun: {
    path: `${A}/members/archive-run`,
    capability: 'admin.members.archive',
    methods: { POST: 'Six-month check: archive inactive members (dry run first)' },
  },
  restore: {
    path: `${A}/members/restore`,
    capability: 'admin.members.archive',
    methods: { POST: 'Restore archived members' },
  },
  memberPoints: {
    path: `${A}/members/{id}/points`,
    capability: 'admin.points',
    methods: { POST: 'Add or remove points (four eyes above the limit)' },
  },
  memberQuality: {
    path: `${A}/members/{id}/quality`,
    capability: 'admin.quality',
    methods: { GET: 'Quality history of a member', POST: 'Set a quality decision' },
  },
  // question bank and profiles
  qbExport: {
    path: `${A}/qb/export`,
    capability: 'admin.question_bank',
    methods: { GET: 'Export the question bank' },
  },
  qbImport: {
    path: `${A}/qb/import`,
    capability: 'admin.question_bank',
    methods: { POST: 'Import questions (dry run first)' },
    query: ['dryRun'],
  },
  qbRulesCheck: {
    path: `${A}/qb/rules/check`,
    capability: 'admin.question_bank',
    methods: { GET: 'Check the skip and show rules' },
  },
  questions: {
    path: `${A}/questions`,
    capability: 'admin.question_bank',
    methods: { GET: 'Question bank list', POST: 'Add a question' },
    query: LIST,
    answer: 'adminList',
  },
  question: {
    path: `${A}/questions/{name}`,
    capability: 'admin.question_bank',
    methods: { GET: 'One question', PUT: 'Change a question' },
  },
  questionOptions: {
    path: `${A}/questions/{name}/options`,
    capability: 'admin.question_bank',
    methods: { PUT: 'Replace the options of a question' },
  },
  questionTranslations: {
    path: `${A}/questions/{name}/translations`,
    capability: 'admin.question_bank',
    methods: { PUT: 'Translations of a question' },
  },
  missingTranslations: {
    path: `${A}/qb/translations/missing`,
    capability: 'admin.question_bank',
    methods: { GET: 'Questions missing a translation' },
    query: ['language'],
  },
  qbVersions: {
    path: `${A}/qb/versions`,
    capability: 'admin.question_bank',
    methods: { GET: 'Question bank versions', POST: 'Start a new version' },
    answer: 'adminList',
  },
  qbVersion: {
    path: `${A}/qb/versions/{n}`,
    capability: 'admin.question_bank',
    methods: { GET: 'One version with its changes' },
  },
  qbVersionAction: {
    path: `${A}/qb/versions/{n}/{action}`,
    capability: 'admin.question_bank',
    methods: { POST: 'Review, publish or discard a version (second person)' },
    enums: VERSION_ACTIONS,
  },
  profiles: {
    path: `${A}/profiles`,
    capability: 'admin.profiles',
    methods: { GET: 'Profile questionnaires' },
    answer: 'adminList',
  },
  profileCompletion: {
    path: `${A}/profiles/completion`,
    capability: 'admin.profiles',
    methods: { GET: 'Completion per profile' },
  },
  profile: { path: `${A}/profiles/{id}`, capability: 'admin.profiles', methods: { PUT: 'Change a profile' } },
  // a new profile from MADP (since 1.10.0): created switched off and empty; questions go in through the builder
  profileCreate: {
    path: `${A}/profiles`,
    capability: 'admin.profiles.create',
    methods: {
      POST: 'Add a profile: body {slug, name, category, icon?, points?, estimatedMinutes?, sortOrder?, reason}; it starts switched off with no pages, so members see nothing until it is filled and switched on. Answers {id, before: null, after}; 409 duplicate when the slug or name is taken in that segment',
    },
  },
  // one answer at a time (since 1.10.0): long lists such as city (~129k answers) can't be sent whole
  questionOptionAdd: {
    path: `${A}/questions/{name}/options`,
    capability: 'admin.question_bank.option',
    methods: {
      POST: 'Add one answer: body {value, label, parentValue?, isExclusive?, describeLabel?, countries?, sortOrder?, reason}; a retired answer with the same value and wording comes back. Answers {id, before: null, after}; 409 duplicate when it is already there',
    },
  },
  questionOption: {
    path: `${A}/questions/{name}/options/{id}`,
    capability: 'admin.question_bank.option',
    methods: {
      PUT: 'Change one answer: body {label?, parentValue?, isExclusive?, describeLabel?, countries?, sortOrder?, reason}. The value never changes (members’ answers keep it). Answers {id, before, after}',
    },
  },
  questionOptionRetire: {
    path: `${A}/questions/{name}/options/{id}/retire`,
    capability: 'admin.question_bank.option',
    methods: {
      POST: 'Retire one answer: body {reason}. It is hidden from members, never deleted, and members’ answers keep it. Answers {id, before, after}',
    },
  },
  // About You lock (contract 1.1): the panel refuses surveys and the other profiles until these are complete
  aboutYou: {
    path: `${A}/about-you`,
    capability: 'admin.about_you',
    methods: { GET: 'About You profiles per segment', PUT: 'Change the About You list with a reason' },
  },
  // segments and audiences
  segments: {
    path: `${A}/segments`,
    capability: 'admin.segments',
    methods: { GET: 'Segments of the brand' },
    answer: 'adminList',
  },
  segment: {
    path: `${A}/segments/{name}`,
    capability: 'admin.segments',
    methods: { PUT: 'Change a segment' },
  },
  audienceCount: {
    path: `${A}/audiences/count`,
    capability: 'admin.audiences',
    methods: { POST: 'Count members for a filter (no ids)' },
  },
  audiences: {
    path: `${A}/audiences`,
    capability: 'admin.audiences',
    methods: { GET: 'Saved audiences', POST: 'Save an audience' },
    answer: 'adminList',
  },
  audience: {
    path: `${A}/audiences/{id}`,
    capability: 'admin.audiences',
    methods: { PUT: 'Change an audience' },
  },
  audienceRecount: {
    path: `${A}/audiences/{id}/count`,
    capability: 'admin.audiences',
    methods: { POST: 'Count a saved audience again' },
  },
  // surveys
  surveys: {
    path: `${A}/surveys`,
    capability: 'admin.surveys',
    methods: { GET: 'Surveys', POST: 'Add a survey' },
    query: LIST,
    answer: 'adminList',
  },
  survey: {
    path: `${A}/surveys/{id}`,
    capability: 'admin.surveys',
    methods: { GET: 'One survey', PUT: 'Change a survey' },
  },
  surveyStatus: {
    path: `${A}/surveys/{id}/status`,
    capability: 'admin.surveys',
    methods: { POST: 'Open, pause or close a survey' },
  },
  surveyFeasibility: {
    path: `${A}/surveys/{id}/feasibility`,
    capability: 'admin.surveys',
    methods: { POST: 'How many members fit' },
  },
  surveyInvite: {
    path: `${A}/surveys/{id}/invite`,
    capability: 'admin.surveys',
    methods: { POST: 'Invite members (dry run first)' },
    query: ['dryRun'],
  },
  surveyResponses: {
    path: `${A}/surveys/{id}/responses`,
    capability: 'admin.surveys',
    methods: { GET: 'Responses of a survey' },
    query: LIST,
  },
  surveyReconcile: {
    path: `${A}/surveys/{id}/reconcile`,
    capability: 'admin.surveys',
    methods: { POST: 'Reconcile completes with the client list' },
  },
  // points and quality
  pointsApprovals: {
    path: `${A}/points/approvals`,
    capability: 'admin.points',
    methods: { GET: 'Point changes waiting for a second admin' },
    answer: 'adminList',
  },
  pointsApproval: {
    path: `${A}/points/approvals/{id}`,
    capability: 'admin.points',
    methods: { POST: 'Approve or reject a point change' },
  },
  holds: {
    path: `${A}/points/holds`,
    capability: 'admin.points',
    methods: { GET: 'Points on hold', POST: 'Put points on hold' },
    answer: 'adminList',
  },
  holdRelease: {
    path: `${A}/points/holds/{id}/release`,
    capability: 'admin.points',
    methods: { POST: 'Release a hold' },
  },
  qualityTiers: {
    path: `${A}/quality/tiers`,
    capability: 'admin.quality',
    methods: { GET: 'Members per quality tier' },
  },
  qualityReview: {
    path: `${A}/quality/review`,
    capability: 'admin.quality',
    methods: { GET: 'Members to review' },
    query: LIST,
    answer: 'adminList',
  },
  referralFraud: {
    path: `${A}/referrals/fraud`,
    capability: 'admin.quality',
    methods: { GET: 'Suspicious referral chains' },
    query: LIST,
    answer: 'adminList',
  },
  // experts
  experts: {
    path: `${A}/experts`,
    capability: 'admin.experts',
    methods: { GET: 'Expert verification requests' },
    query: LIST,
    answer: 'adminList',
  },
  expert: {
    path: `${A}/experts/{id}`,
    capability: 'admin.experts',
    methods: { GET: 'One request with its evidence' },
  },
  expertDecision: {
    path: `${A}/experts/{id}/decision`,
    capability: 'admin.experts',
    methods: { POST: 'Approve or decline with a reason' },
  },
  // support
  tickets: {
    path: `${A}/tickets`,
    capability: 'admin.tickets',
    methods: { GET: 'Ticket desk' },
    query: [...LIST, 'priority', 'assignedTo', 'page', 'noTeens', 'full', 'tag'],
    answer: 'adminList',
  },
  ticket: {
    path: `${A}/tickets/{id}`,
    capability: 'admin.tickets',
    query: ['full'],
    methods: { GET: 'One ticket', PUT: 'Change a ticket' },
  },
  ticketReply: {
    path: `${A}/tickets/{id}/reply`,
    capability: 'admin.tickets',
    methods: { POST: 'Reply or add an internal note' },
  },
  ticketStatus: {
    path: `${A}/tickets/{id}/status`,
    capability: 'admin.tickets',
    methods: { POST: 'Change ticket status' },
  },
  messages: {
    path: `${A}/messages`,
    capability: 'admin.messages',
    methods: {
      GET: 'Portal messages',
      POST: 'Draft a message. With `admin.messages.styles` (since 1.17.0) the body may carry `style` (normal|new_year|festival|thank_you), and every message answers with it',
    },
    answer: 'adminList',
  },
  message: {
    path: `${A}/messages/{id}`,
    capability: 'admin.messages',
    methods: {
      GET: 'One message',
      PUT: 'Change a draft (also its `style`, with `admin.messages.styles`)',
    },
  },
  messagePreview: {
    path: `${A}/messages/{id}/preview`,
    capability: 'admin.messages',
    methods: { POST: 'Count and preview before sending' },
  },
  messageSend: {
    path: `${A}/messages/{id}/send`,
    capability: 'admin.messages',
    methods: { POST: 'Send a message' },
  },
  messageWithdraw: {
    path: `${A}/messages/{id}/withdraw`,
    capability: 'admin.messages',
    methods: { POST: 'Withdraw a message' },
  },
  help: {
    path: `${A}/help`,
    capability: 'admin.help',
    methods: { GET: 'Help articles', POST: 'Add an article' },
    answer: 'adminList',
  },
  helpEntry: { path: `${A}/help/{id}`, capability: 'admin.help', methods: { PUT: 'Change an article' } },
  helpStatus: {
    path: `${A}/help/{id}/status`,
    capability: 'admin.help',
    methods: { POST: 'Publish or unpublish an article' },
  },
  // content
  content: {
    path: `${A}/content`,
    capability: 'admin.content',
    methods: { GET: 'Content and legal pages', POST: 'Add a page' },
    answer: 'adminList',
  },
  contentPage: {
    path: `${A}/content/{id}`,
    capability: 'admin.content',
    methods: { GET: 'One page', PUT: 'Save a draft' },
  },
  contentAction: {
    path: `${A}/content/{id}/{action}`,
    capability: 'admin.content',
    methods: { POST: 'Review, publish or discard a draft (second person)' },
    enums: VERSION_ACTIONS,
  },
  contentRevisions: {
    path: `${A}/content/{id}/revisions`,
    capability: 'admin.content',
    methods: { GET: 'Revisions of a page' },
  },
  contentRevision: {
    path: `${A}/content/{id}/revisions/{version}`,
    capability: 'admin.content',
    methods: { GET: 'One revision' },
  },
  contentRestore: {
    path: `${A}/content/{id}/revisions/{version}/restore`,
    capability: 'admin.content',
    methods: { POST: 'Restore a revision as a draft' },
  },
  // switches, reminders, channels
  switches: {
    path: `${A}/switches`,
    capability: 'admin.switches',
    methods: { GET: 'Feature switches with their rules' },
    answer: 'adminList',
  },
  switch: {
    path: `${A}/switches/{key}`,
    capability: 'admin.switches',
    methods: { PUT: 'Set a switch rule with a reason' },
  },
  reminders: {
    path: `${A}/reminders`,
    capability: 'admin.reminders',
    methods: { GET: 'Reminder rules', PUT: 'Change reminder rules' },
  },
  remindersPreview: {
    path: `${A}/reminders/preview`,
    capability: 'admin.reminders',
    methods: { POST: 'Who would get a reminder now (nothing sent)' },
  },
  channels: {
    path: `${A}/channels`,
    capability: 'admin.reminders',
    methods: { GET: 'WhatsApp and SMS providers (secrets never returned)' },
  },
  channel: {
    path: `${A}/channels/{channel}`,
    capability: 'admin.reminders',
    methods: { PUT: 'Set a provider' },
  },
  channelCheck: {
    path: `${A}/channels/{channel}/check`,
    capability: 'admin.reminders',
    methods: { POST: 'Check a provider' },
  },
  channelRemove: {
    path: `${A}/channels/{channel}/remove`,
    capability: 'admin.reminders',
    methods: { POST: 'Remove a provider' },
  },
  // prize machines, reports
  prizeMachines: {
    path: `${A}/prize-machines`,
    capability: 'admin.prize_machines',
    methods: { GET: 'Prize machines per segment' },
    answer: 'adminList',
  },
  prizeMachine: {
    path: `${A}/prize-machines/{segment}`,
    capability: 'admin.prize_machines',
    methods: { PUT: 'Set the machine of a segment' },
  },
  prizeMachinePlays: {
    path: `${A}/prize-machines/{segment}/plays`,
    capability: 'admin.prize_machines',
    methods: { GET: 'Plays of a machine' },
  },
  report: {
    path: `${A}/reports/{name}`,
    capability: 'admin.reports',
    methods: { GET: 'One aggregate report' },
    query: ['from', 'to', 'segment', 'country'],
  },
  // rewards
  catalogue: {
    path: `${A}/rewards/catalogue`,
    capability: 'admin.rewards',
    methods: { GET: 'Reward catalogue', POST: 'Add a reward' },
    answer: 'adminList',
  },
  catalogueItem: {
    path: `${A}/rewards/catalogue/{key}`,
    capability: 'admin.rewards',
    methods: { PUT: 'Change a reward' },
  },
  redemptions: {
    path: `${A}/redemptions`,
    capability: 'admin.rewards',
    methods: { GET: 'Redemption queue' },
    query: LIST,
    answer: 'adminList',
  },
  redemption: {
    path: `${A}/redemptions/{id}`,
    capability: 'admin.rewards',
    methods: { GET: 'One redemption' },
  },
  redemptionDecision: {
    path: `${A}/redemptions/{id}/decision`,
    capability: 'admin.rewards',
    methods: { POST: 'Approve or reject with a reason' },
  },
  draws: {
    path: `${A}/draws`,
    capability: 'admin.draws',
    methods: { GET: 'Lucky draws', POST: 'Add a draw' },
    answer: 'adminList',
  },
  drawRun: { path: `${A}/draws/{id}/run`, capability: 'admin.draws', methods: { POST: 'Run a draw' } },
  drawCancel: {
    path: `${A}/draws/{id}/cancel`,
    capability: 'admin.draws',
    methods: { POST: 'Cancel a draw' },
  },
  offers: {
    path: `${A}/offers`,
    capability: 'admin.offers',
    methods: { GET: 'Offers', POST: 'Add an offer' },
    answer: 'adminList',
  },
  offerEnd: { path: `${A}/offers/{id}/end`, capability: 'admin.offers', methods: { POST: 'End an offer' } },
  // engagement studio
  tasks: {
    path: `${A}/engagement/tasks`,
    capability: 'admin.engagement',
    methods: { GET: 'Tasks', POST: 'Add a task' },
    answer: 'adminList',
  },
  task: {
    path: `${A}/engagement/tasks/{id}`,
    capability: 'admin.engagement',
    methods: { PUT: 'Change a task' },
  },
  ideas: {
    path: `${A}/engagement/ideas`,
    capability: 'admin.engagement',
    methods: { GET: 'Member ideas' },
    answer: 'adminList',
  },
  idea: {
    path: `${A}/engagement/ideas/{id}`,
    capability: 'admin.engagement',
    methods: { POST: 'Decide on an idea' },
  },
  stories: {
    path: `${A}/engagement/stories`,
    capability: 'admin.engagement',
    methods: { GET: 'Stories', POST: 'Add a story' },
    answer: 'adminList',
  },
  story: {
    path: `${A}/engagement/stories/{id}`,
    capability: 'admin.engagement',
    methods: { PUT: 'Change a story' },
  },
  streaks: {
    path: `${A}/engagement/streaks`,
    capability: 'admin.engagement',
    methods: { GET: 'Streak rules and counts' },
  },
  // teens
  teens: {
    path: `${A}/teens`,
    capability: 'admin.teens',
    methods: { GET: 'Teen members' },
    query: LIST,
    answer: 'adminList',
  },
  teen: {
    path: `${A}/teens/{id}`,
    capability: 'admin.teens',
    methods: { GET: 'One teen with guardian status' },
  },
  teenRevokeLinks: {
    path: `${A}/teens/{id}/revoke-links`,
    capability: 'admin.teens',
    methods: { POST: 'Revoke guardian links' },
  },
  teenGraduate: {
    path: `${A}/teens/{id}/graduate`,
    capability: 'admin.teens',
    methods: { POST: 'Move a member who turned 18 to adult terms' },
  },
  teenClose: {
    path: `${A}/teens/{id}/close`,
    capability: 'admin.teens',
    methods: { POST: 'Close when adult terms were not accepted in time' },
  },
  teenRegistrations: {
    path: `${A}/teens/registrations`,
    capability: 'admin.teens',
    methods: { GET: 'Teen registration pipeline' },
    query: [...LIST, 'expiring', 'stuckDays', 'birthYear', 'full'],
    answer: 'adminList',
  },
  teenRegistrationAction: {
    path: `${A}/teens/registrations/{id}/{action}`,
    capability: 'admin.teens',
    methods: { POST: 'Approve, cancel, renew or remind (fresh guardian link by e-mail) a registration' },
    enums: { action: ['approve', 'cancel', 'renew', 'remind'] },
  },
  // the parent or guardian's e-mail typed wrong by the teen (since 1.14.0)
  teenGuardianEmail: {
    path: `${A}/teens/registrations/{id}/guardian-email`,
    capability: 'admin.teens.guardian_address',
    methods: {
      PUT: "Change the guardian's e-mail while the registration waits for the guardian's first answer: body {email, reason, ticket_no?}; answers {id, reference, status, before {email}, after {email} (masked), linkSent, linkReason}",
    },
  },
  // the parents of teens with an active permission (since 1.24.0)
  teenParents: {
    path: `${A}/teens/parents`,
    capability: 'admin.teens.parents',
    methods: {
      GET: 'One row per teen of 13 to 17 with an active permission: {total, page, pageSize, items [{teenId, relation (mother|father|guardian|other or null), firstName, lastName, email (in full), memberId (the parent’s own member account, or null), country, timezone, permissionAt, surveys (since 1.25.0: the parent’s own answer on the consent page about surveys for themselves, {answer yes|no, at}, or null when they left it open)}]}. Nobody who declined, withdrew or never answered',
    },
    query: ['page', 'limit'],
  },
  // student questions inside the Education profile (since 1.28.0)
  students: {
    path: `${A}/students`,
    capability: 'admin.students',
    methods: {
      GET: 'The student questions of this panel: {enabled, students (members whose employment status is Student), changedAt, changedBy, questions [{name, page, emoji, label, defaultLabel, type, required, on, other (offers Other), max, needs (the question above it, or null), perCountry, options}], added [{question, scope, label, at, by}], hiddenWork (how many work questions students are not asked)}',
      PUT: 'Body {enabled?, off?: [question names], labels?: {question: wording}}; `off` and `labels` replace the saved ones. Answers the same as GET. While `enabled` is false every member is asked exactly as before',
    },
  },
  studentsTyped: {
    path: `${A}/students/typed`,
    capability: 'admin.students',
    methods: {
      GET: 'What members typed under Other and nobody decided on yet: {total, items [{question, label, scope (the country, level, field, branch ... whose list it would join, or ""), text, members, countries {code: number}}]}, most members first. Never who wrote it',
      POST: 'Body {question, scope, text, action: add|merge|remove|drop, label?, to?}: add puts the text (or the corrected `label`) into that list and gives it to the members who typed it; merge gives them the listed answer `to`; remove keeps it out of list and queue; drop takes back an earlier add. Answers {members, answer}',
    },
  },
  studentsList: {
    path: `${A}/students/list`,
    capability: 'admin.students',
    methods: { GET: 'The answers of one list that a typed text can be merged into: {total, items [text]}, at most 50' },
    query: ['question', 'scope', 'q'],
  },
  // data requests
  dataRequests: {
    path: `${A}/data-requests`,
    capability: 'admin.data_requests',
    methods: { GET: 'Access and deletion requests' },
    query: LIST,
    answer: 'adminList',
  },
  dataRequest: {
    path: `${A}/data-requests/{id}`,
    capability: 'admin.data_requests',
    methods: { GET: 'One request' },
  },
  dataRequestDecision: {
    path: `${A}/data-requests/{id}/decision`,
    capability: 'admin.data_requests',
    methods: { POST: 'Decide on a request' },
  },
  // the token MADP calls with (since 1.5.0)
  token: {
    path: `${A}/token`,
    capability: 'admin.token',
    methods: { GET: 'The token MADP calls with: kind, issue date and expiry. Never the token itself' },
  },
  tokenRenew: {
    path: `${A}/token/renew`,
    capability: 'admin.token',
    methods: {
      POST: 'Renew the token MADP calls with: body {lifetimeDays (1-3650, or null for never), label?, previousEndsInMinutes?}',
    },
  },
  // automated support (since 1.6.0): the member snapshot and the approved auto-fixes
  supportSnapshot: {
    path: `${A}/support/members/{id}/snapshot`,
    capability: 'admin.support.status',
    methods: {
      GET: 'Support snapshot of one member: points, threshold, profile, the chosen survey and redemption (masked contact)',
    },
    query: ['survey_ref', 'redemption_ref'],
  },
  supportAction: {
    path: `${A}/support/actions`,
    capability: 'admin.support.actions',
    methods: {
      POST: 'Run an approved support action: body {action_code, member_id, ref, value, reason, ticket_no, idempotency_key}',
    },
  },
  // where the panel's member help desk sends tickets (since 1.8.0): set by MADP over this same token, so the panel
  // server needs no MADP address or ticket key in its environment
  supportLink: {
    path: `${A}/support/link`,
    capability: 'admin.support.link',
    methods: {
      GET: 'Where the member help desk sends tickets: {linked, source (madp|env|null), madp_url, panel_code, key_last4, linked_at}. Never the key',
      PUT: 'Link the member help desk to MADP: body {madp_url, panel_code, key}; answers like GET',
    },
  },
  // quality score settings (since 1.7.0): the numbers the panel itself uses for the quality score
  qualitySettings: {
    path: `${A}/quality/settings`,
    capability: 'admin.quality_settings',
    methods: {
      GET: 'Quality score settings the panel uses: {scale, startScore, tiers [{key,label,min}], perProfile, perSurvey}',
      PUT: 'Set the quality score settings (approved by two MADP admins): same body as GET, plus {reason, approvedBy}',
    },
  },
  // members' "I follow you on social media" requests (since 1.11.0)
  socialFollows: {
    path: `${A}/social-follows`,
    capability: 'admin.social_follows',
    methods: {
      GET: 'Social follow requests, one page at a time (pending oldest first, others newest first): {total, page, pageSize, counts {pending, approved, rejected}, platforms, items [{id, member {id, name, email (masked)}, platform, handle, status, points, hasScreenshot, createdAt, decidedAt, decidedBy, reason}]}',
    },
    query: ['status', 'platform', 'member', 'page', 'limit'],
    answer: 'adminList',
  },
  socialFollow: {
    path: `${A}/social-follows/{id}`,
    capability: 'admin.social_follows',
    methods: {
      GET: 'One request with its screenshot: the list item plus {screenshot: {contentType, data (base64)} or null}',
    },
  },
  socialFollowDecision: {
    path: `${A}/social-follows/{id}/decision`,
    capability: 'admin.social_follows',
    methods: {
      POST: 'Approve or reject: body {decision: approve|reject, reason}. Approving credits the points once; an approved request is final. Answers {id, member, before {status}, after {status}, points, credited}',
    },
  },
  // members' ratings and reviews from the site's About section (since 1.12.0)
  ratings: {
    path: `${A}/ratings`,
    capability: 'admin.ratings',
    methods: {
      GET: 'Member ratings, newest first, one page at a time: {total, page, pageSize, counts {pending, approved, rejected}, average (approved only, or null), items [{id, member {id, name, email (masked), segment, country}, rating (1-5), message, status, createdAt, decidedAt, decidedBy, reason}]}',
    },
    query: ['status', 'rating', 'member', 'page', 'limit'],
    answer: 'adminList',
  },
  rating: {
    path: `${A}/ratings/{id}`,
    capability: 'admin.ratings',
    methods: {
      GET: 'One rating: the list item',
    },
  },
  ratingDecision: {
    path: `${A}/ratings/{id}/decision`,
    capability: 'admin.ratings',
    methods: {
      POST: 'Approve (show on the site) or reject (hide): body {decision: approve|reject, reason}. An approved rating can be rejected later and the other way round; the same decision twice answers 409 bad_transition. Answers {id, member, before {status}, after {status}}',
    },
  },
  // partner surveys: one card with a personal link per member (since 1.15.0)
  partnerSurveys: {
    path: `${A}/partner-surveys`,
    capability: 'admin.partner_surveys',
    methods: {
      POST: "Create, change, withdraw or end up to 200 cards of one project: body {project, items [{key, memberId, name, link (https), minutes, points, closesAt (or null), status (open|started|review|complete|terminate|overquota|rejected|withdrawn)}]}. `key` is MADP's id of the card; the same list can be sent again safely. Since 1.24.0 an item for a member under 18 carries `teen: true` and needs the parent’s active permission, else `teen_not_allowed`; `teen` on an adult answers `not_a_teen`. Answers {results [{key, ok, status?, reason?}]}",
    },
  },
  // "please complete your profile" pop-up in the member area (since 1.16.0)
  profilePrompt: {
    path: `${A}/profile-prompt`,
    capability: 'admin.profile_prompt',
    methods: {
      GET: 'The settings and the counts per segment: {title, message, button, gapDays, laterDays, segments [{category, on, members (saw it), shown (times), opened, later, completed (members)}], defaults, limits, updatedBy, updatedAt, reason}. Every segment is off until MADP switches it on',
      PUT: 'Save all settings: body {on [categories], title (80), message (300), button (30), gapDays (1-30), laterDays (1-60), reason}. Plain text; {name} and {left} are filled in for the member. Answers the same shape as GET',
    },
  },
  // Social Media Rewards (since 1.18.0)
  socialRewardSettings: {
    path: `${A}/social-rewards/settings`,
    capability: 'admin.social_rewards',
    methods: {
      GET: 'The settings and totals: {live, activities [{key (video|post|story|subscribe|follow|share), on [categories], points, keepHours, perMonth}], accounts [{platform, url}], tag, waitDays, teensConfirmed, popup {on [categories], title, message, button, laterDays, maxShown}, segments [{category, teen, saw, opened, later (members)}], counts (submissions per status), points {waiting, credited}, platforms, updatedBy, updatedAt, reason}. Not live until MADP switches it on',
      PUT: 'Save everything: body {live, activities (all six), accounts, tag, waitDays (1-30), teensConfirmed, popup, reason}. Teen segments answer 400 `teens_not_confirmed` unless teensConfirmed is true. Answers the same shape as GET',
    },
  },
  socialRewards: {
    path: `${A}/social-rewards`,
    capability: 'admin.social_rewards',
    methods: {
      GET: 'Submissions, newest first, one page at a time: {total, page, pageSize, counts (per status), items [{id, member {id, name, email (masked), segment}, activity, platform, url, linkKey, handle, handleKey, comment, hasScreenshot, shotHash, status (submitted|under_verification|approved|reward_processing|credited|rejected|resubmit), points, finalPoints, transactionId, submittedAt, keepUntil, dueAt, decidedAt, decidedBy, reason, creditedAt, log}]}. status is all, waiting (submitted and under_verification) or a comma-separated list; due=1 gives those whose waiting days are over, oldest first',
    },
    query: ['status', 'activity', 'platform', 'member', 'due', 'page', 'limit'],
    answer: 'adminList',
  },
  socialReward: {
    path: `${A}/social-rewards/{id}`,
    capability: 'admin.social_rewards',
    methods: {
      GET: "One submission: the list item plus {memberCounts (the member's other submissions per status), screenshot: {contentType, data (base64)} or null}",
    },
  },
  socialRewardStatus: {
    path: `${A}/social-rewards/{id}/status`,
    capability: 'admin.social_rewards',
    methods: {
      POST: 'Move one submission: body {action, reason, points?, transactionId?}. check (submitted to under_verification, no reason needed), approve (needs points and transactionId), reject, resubmit (the member corrects it; both reasons are shown to the member), recheck (approved back to under_verification) and credit (points and transactionId as approved; only once dueAt has passed; adds the points once per transactionId, and is safe to send again). Answers {id, member, before {status}, after {status}, points, transactionId, credited}',
    },
  },
  // special-event themes of the member dashboards (since 1.19.0)
  eventThemes: {
    path: `${A}/event-themes`,
    capability: 'admin.event_themes',
    methods: {
      GET: 'What the panel holds now: {on, version, from, to, events (count), receivedAt, members {all, essential, off} (members per choice)}',
      PUT: 'Replace the whole schedule: body {on, version (hash), from, to (YYYY-MM-DD), events [{id, name, category, level 1-4, tone, start, end, from, to, countries [], except [], audiences [], cultural, boost, greeting, message, theme}]}, at most 1500 events. The same version again changes nothing. No personal data. Answers the same shape as GET',
    },
  },
  // Connect, the SampConnect module in the member dashboards (since 1.20.0; who may use it since 1.21.0; news since 1.22.0)
  connectSettings: {
    path: `${A}/connect/settings`,
    capability: 'admin.connect',
    methods: {
      GET: 'What the panel runs with: {live, url, keySet, listing (join|notice), noticeDays, notice {title, message}, categories (its own values that see Connect), access (since 1.21.0, null when none was sent; its members as two counts), guardianMails (the panel may ask a parent when a teen asks for their yes), news {adults, teens} (since 1.22.0), counts {noticed, optedOut, guardianYes, guardianNo}, updatedBy, updatedAt, reason}. The key is never answered. Not live until MADP switches it on',
      PUT: 'Save everything: body {live, url, key?, listing, noticeDays, notice {title, message}, categories, access?, guardianMails, news?, reason}. A left-out key stays; live without a key answers 400 `no_key`. While live, the dashboards show one Connect entry to these categories. access (since 1.21.0) says who else may not or may: {types (the category values that may have it at all; those of teens only while MADP has teens on), countriesOff [ISO codes], noCountry (members without a country), rules [{allow, countries, categories}] in the order they are asked, an empty list meaning all, members {on [], off []}}. The panel decides for each member: members.off, then types, then members.on, then the first rule that fits, then categories with countriesOff. A member under 18 only gets in by a teen category named in categories or in the rule, never by members.on, a wider rule or a call without access, and opens it after a parent’s yes. Who may not gets no entry, no bell, no terms and no way in by the address; their panel account is not touched. news (since 1.22.0) is {adults, teens}, both false until MADP switches them on; left out, it stays. While on, the panel tells its own members, in its own bell and in the SampConnect frame of its dashboard, that a survey or profile came after the switch: only the kind, how many and when, never a name, topic or link, and nothing to SampConnect’s server. Teens also need their parent’s yes to the panel. And the panel’s backend asks `<url>/api/v1/panel-network/launch` with the key to open it. Answers the same shape as GET',
    },
  },
  connectMembers: {
    path: `${A}/connect/members`,
    capability: 'admin.connect',
    methods: {
      GET: 'Members who answered about Connect, oldest change first: {total, page, pageSize, items [{id, noticeAt, optedOutAt, askedAt (since 1.23.0: when a teen last had their parent asked), guardianConsentAt, guardianDeclinedAt, parentJoinAt (since 1.26.0: when the parent chose SampConnect for themselves on the same page), changedAt}]}. since gives those changed at or after that moment. No names or contact details',
    },
    query: ['since', 'page', 'limit'],
    answer: 'adminList',
  },
  // the team asks the parents of teens about SampConnect, without waiting for the teen's button (since 1.26.0)
  connectGuardianMails: {
    path: `${A}/connect/guardian-mails`,
    capability: 'admin.connect.guardian_asks',
    methods: {
      POST: 'Ask the parents of these teens: body {members (1 to 50 member ids), dryRun, reason (needed to send)}. The panel sends its own e-mail, one per teen, to the parent whose permission for the teen is active: never the address or the link to MADP. Answers {dryRun, items [{id, result}], sample {subject, html} (dryRun only: the e-mail with made-up names and no link)}. result: ready (dryRun), sent, failed (the mail service refused; not counted), yes or no (the parent answered; never asked again), wait (asked in the last 7 days, by the teen or the team), limit (3 e-mails from the team), no_parent, no_permission (no active permission for the panel), closed (SampConnect is not open to this teen, or settings.guardianMails is off), unknown (no teen of this panel)',
    },
  },
  // members' team chat from the panel's Messages page (since 1.13.0)
  chatSummary: {
    path: `${A}/chat/summary`,
    capability: 'admin.chat',
    methods: {
      GET: 'Counts for the menu badge: {unread (conversations with member messages the team has not read), open, late (open, member wrote last, unanswered longer than lateHours), lateHours}',
    },
  },
  chatThreads: {
    path: `${A}/chat/threads`,
    capability: 'admin.chat',
    methods: {
      GET: 'Conversations, newest activity first, one page at a time: {total, page, pageSize, summary {open, waiting, closed, unread, late, lateHours}, items [{id, status (open|waiting|closed), topic, segment, assignedTo, messages, unread, memberUnread, last {at, from (member|team), text (preview)}, late, member {id, name, email (masked unless full=1), segment, country, status}, createdAt, updatedAt}]}',
      POST: 'Start (or continue) a conversation with a member: body {memberId, message, agentName?, clientId?}. Answers {thread, message, status, emailSent, pushSent, emailReason}',
    },
    query: ['status', 'unread', 'late', 'segment', 'assignedTo', 'q', 'full', 'page'],
    answer: 'adminList',
  },
  chatThread: {
    path: `${A}/chat/threads/{id}`,
    capability: 'admin.chat',
    methods: {
      GET: 'One conversation: the list item plus {conversation [{id, from (member|team), text, agent, at, readAt, clientId}] (the latest 50, oldest first), more}. Query before=<message id> pages back, full=1 unmasks the e-mail. Reading does not mark it read',
      PUT: 'Assign or label it: body {assignedTo?, topic?}. Answers {id, assignedTo, topic}',
    },
    query: ['before', 'full'],
  },
  chatThreadReply: {
    path: `${A}/chat/threads/{id}/reply`,
    capability: 'admin.chat',
    methods: {
      POST: "Answer the member: body {message (plain text, at most 2000 characters), agentName?, clientId? (the same clientId twice stores one message), close?}. The conversation becomes waiting (or closed with close). E-mails the member only when the panel's own email_chat_reply switch is on. Answers {message, status, duplicate, emailSent, pushSent, emailReason}",
    },
  },
  chatThreadRead: {
    path: `${A}/chat/threads/{id}/read`,
    capability: 'admin.chat',
    methods: {
      POST: "Mark the member's messages read by the team. Answers {id, unread: 0, teamReadAt}",
    },
  },
  chatThreadStatus: {
    path: `${A}/chat/threads/{id}/status`,
    capability: 'admin.chat',
    methods: {
      POST: 'Set the status: body {status: open|waiting|closed}. Answers {before {status}, after {status}}',
    },
  },
  chatMember: {
    path: `${A}/chat/members/{id}`,
    capability: 'admin.chat',
    methods: {
      GET: "One member's conversation, if any: {thread: the conversation as in GET chat/threads/{id}, or null}",
    },
    query: ['before', 'full'],
  },
};

function expand(specs: Record<string, ResourceSpec>, defaultAuth: Auth, prefix: string): Operation[] {
  return Object.entries(specs).flatMap(([resource, s]) =>
    (Object.entries(s.methods) as [Method, string][]).map(([method, summary]) => ({
      id: `${prefix}${resource}.${method.toLowerCase()}`,
      resource,
      method,
      path: s.path,
      capability: s.capability,
      auth: s.auth ?? defaultAuth,
      summary,
      writes: method !== 'GET',
      ...(s.query ? { query: s.query } : {}),
      ...(s.enums ? { enums: s.enums } : {}),
      ...(s.answer && method === 'GET' ? { answer: s.answer } : {}),
    })),
  );
}

export const SYNC_OPERATIONS: readonly Operation[] = expand(SYNC, 'bearer', '');
// Admin routes take a signed call or, since 1.2.0, the panel's admin token as a Bearer token (no shared secret).
export const ADMIN_OPERATIONS: readonly Operation[] = expand(ADMIN, 'either', 'admin.');
export const OPERATIONS: readonly Operation[] = [...SYNC_OPERATIONS, ...ADMIN_OPERATIONS];

export type SyncResource = keyof typeof SYNC;
export type AdminResource = keyof typeof ADMIN;
export const SYNC_RESOURCES = SYNC as Readonly<Record<string, Readonly<ResourceSpec>>>;
export const ADMIN_RESOURCES = ADMIN as Readonly<Record<string, Readonly<ResourceSpec>>>;

const PARAM = /\{(\w+)\}/g;

/** Fills a path template. Every parameter is URL-encoded; a missing one throws. */
export function fillPath(template: string, params: Record<string, string | number> = {}): string {
  return template.replace(PARAM, (_, k: string) => {
    const v = params[k];
    if (v === undefined || v === '') throw new Error(`Missing path parameter "${k}" for ${template}`);
    return encodeURIComponent(String(v));
  });
}

/** The path of a resource, e.g. `pathOf('admin', 'member', {id})`. */
export function pathOf(
  surface: 'sync' | 'admin',
  resource: string,
  params?: Record<string, string | number>,
): string {
  const spec = (surface === 'sync' ? SYNC : ADMIN)[resource];
  if (!spec) throw new Error(`Unknown ${surface} resource "${resource}" in the panel contract`);
  return fillPath(spec.path, params);
}

interface Compiled {
  op: Operation;
  re: RegExp;
  params: string[];
  literals: number;
}

const compiled: Compiled[] = OPERATIONS.map((op) => {
  const params: string[] = [];
  const segs = op.path.split('/');
  const re = new RegExp(
    '^' +
      segs
        .map((seg) => {
          const m = /^\{(\w+)\}$/.exec(seg);
          if (!m) return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          params.push(m[1]!);
          const allowed = op.enums?.[m[1]!];
          return allowed ? `(${allowed.join('|')})` : '([^/]+)';
        })
        .join('/') +
      '$',
  );
  return { op, re, params, literals: segs.length - params.length };
})
  // A literal segment beats a parameter: /members/duplicates is not /members/{id}.
  .sort((a, b) => b.literals - a.literals);

/** Finds the contract operation of a concrete call. The query string is ignored. Null when the route is not in it. */
export function matchOperation(
  method: string,
  pathWithQuery: string,
): { op: Operation; params: Record<string, string> } | null {
  const path = pathWithQuery.split('?')[0]!;
  for (const c of compiled) {
    if (c.op.method !== method.toUpperCase()) continue;
    const m = c.re.exec(path);
    if (m) {
      const params: Record<string, string> = {};
      c.params.forEach((p, i) => (params[p] = decodeURIComponent(m[i + 1]!)));
      return { op: c.op, params };
    }
  }
  return null;
}
