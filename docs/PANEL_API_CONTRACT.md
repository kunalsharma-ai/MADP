# MADP Panel API Contract, version 1.1.0

**Simple words mein:** MADP ab kisi ek panel ke code se bandha nahi hai. Ek common API Contract hai. Koi bhi panel
(T2O, MFR, MHO, ya kal ka koi naya panel ya panel network) agar is contract ke routes, shapes aur signing follow karta
hai, to woh MADP ke saath kaam karega. Panel `GET /api/v1/contract` par batata hai ki woh contract ka kaunsa version
bolta hai aur kaun kaun se features (capabilities) deta hai. MADP sirf wahi features call karta hai. Contract T2O ke API
style par bana hai: wahi `/api/v1` routes, wahi `{status, message, data}` envelope, wahi bearer token.

|                 |                                                                                                                |
| --------------- | -------------------------------------------------------------------------------------------------------------- |
| Source of truth | `packages/panel-contract/src` (`operations.ts`, `records.ts`, `capabilities.ts`, `discovery.ts`, `signing.ts`) |
| OpenAPI 3.1     | [`docs/panel-contract/openapi.v1.json`](panel-contract/openapi.v1.json) (generated, checked by a test)         |
| Every route     | [`docs/panel-contract/ROUTES.md`](panel-contract/ROUTES.md) (generated, checked by a test)                     |
| Conformance kit | `packages/panel-contract/bin/conformance.mjs`, and **Run conformance** on Panel connections                    |
| Reference panel | `createReferencePanel()` in `packages/panel-contract/src/reference-panel.ts` (DEMO data only)                  |

## 1. Why

Until now MADP's panel routes were written for one codebase: the T2O backend that T2O, MFR and MHO all run (read and
sync routes, `kunalsharma-ai/turn2opinion` `Project/backend`) and the shared admin API whose code lives in the MFR
repository (`kunalsharma-ai/MFR` `Project/api/app/admin`). A new panel or network could only join by running that exact code. The owner
asked for one contract instead (2026-11-27), and for it to follow T2O's API concepts as far as possible.

So the contract **is** the T2O backend's API, written down, versioned and testable, plus one new route (discovery):

- Routes under `/api/v1`, with T2O's names: `/question`, `/option/{question}`, `/profile`, `/user`,
  `/user/{id}/profile`, `/changes/*`, `/admin/*`.
- The T2O envelope on every answer: `{status: 'success', message?, data}` or `{status: 'error', message, code?}`.
- A bearer token for the read and sync routes (T2O's integration account), and the signed `x-madp-*` headers already
  used by the shared backend's `/api/v1/admin`.
- The T2O record shapes (Question, Option, Profile, User, Answer, Tombstone, Rewards, Response). Panels may send more
  fields; MADP ignores what it does not know.

Nothing changes for the three existing panels: those two backends already serve every route except discovery, and
until they serve discovery MADP assumes their capabilities (section 9). The read and sync routes and the admin API may
run on different hosts; each declares what it serves, and together they must cover the core capabilities.

## 2. Inventory: what MADP calls today

Taken from the code on 2026-11-27 and pinned by tests, so it cannot drift:

- **11 read and sync routes** (`packages/connectors/src/http-connector.ts`, `PanelApiConnector`): contract discovery,
  questions, options, profiles, full member list, one member's answers, and five changes feeds (members, answers,
  deletions, rewards, responses).
- **117 signed admin resources, 138 method + path operations** (`PANEL_ADMIN_ROUTES`), called from 15 files in
  `apps/api/src` (members, duplicates, bulk actions, notes, question bank, questionnaires, content, support, rewards,
  engagement, reminders, reports, activity, fraud alerts, automations).
- **149 operations in total**, in 40 capabilities. The full list is [ROUTES.md](panel-contract/ROUTES.md).

`packages/connectors/src/contract.test.ts` scans every `'METHOD', R.route` call in `apps/api/src` and fails if one is
not a method and route of the contract. `PANEL_ADMIN_ROUTES` has exactly one helper per contract resource and builds
its paths from the contract, so a route can only be added in `operations.ts`.

## 3. Base URL, envelope and errors

The panel gives MADP one base URL (Panel connections). For the read and sync routes MADP calls the brand's own hostname,
because the T2O backend takes its tenant from the Host header. For admin routes the brand is the signed
`x-madp-origin` header, never the Host header.

| HTTP                      | When                                            | MADP does                                                                     |
| ------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------- |
| 200 + `status: 'success'` | OK                                              | uses `data`                                                                   |
| 400, 422                  | bad input (`code` e.g. `reason_required`)       | shows the message                                                             |
| 401, 403                  | credential missing, wrong, stale or replayed    | stops, never retries, shows "the panel refused MADP's credential"             |
| 404                       | not found, **or the capability is not offered** | for a feed: "not supported yet"; otherwise not found                          |
| 409                       | conflict (already decided, already running)     | shows the message                                                             |
| 408, 425, 429, 5xx        | temporary                                       | retries with backoff, honours `Retry-After` (max 60 s)                        |
| 3xx                       | never allowed                                   | MADP refuses to follow it, so a token or signature never goes to another host |

MADP sends `x-madp-contract-version: 1.1.0` on every call. A panel may log it or ignore it.

## 4. Authentication

**Read and sync routes:** `Authorization: Bearer <token>`. The token belongs to an integration account that only reads.
`GET /api/v1/user` and the changes feeds must refuse a non-admin token with 403, not answer an empty list, so a wrong
token fails loudly.

**Admin routes** (`/api/v1/admin/*`) take either credential (since 1.2.0):

- **The panel's admin token**, the same one MADP syncs with: `Authorization: Bearer <token>`, plus `x-madp-origin` (the
  brand) and, optionally, `x-madp-actor`. The token must be an admin or integrated-app token, and it acts only for its
  own brand: a token of one brand naming another brand in `x-madp-origin` gets 403. A member's token gets 403. This
  is what MADP uses when no admin secret is set on Panel connections (the owner's decision, 2026-11-30: one token for
  everything, no separate secret). A panel may switch it off (the shared backend: `MADP_ADMIN_API_TOKEN_AUTH=false`).
- **A signed call** with the shared secret, unchanged from the shared backend (MFR#44, MFR#62). MADP signs when an admin
  secret is set:

| Header             | Value                                                                                         |
| ------------------ | --------------------------------------------------------------------------------------------- |
| `x-madp-timestamp` | Unix seconds. Refused when more than 300 s from the panel's clock                             |
| `x-madp-nonce`     | 32 to 64 hex characters, new per call. Each nonce is accepted once (remember them 10 minutes) |
| `x-madp-origin`    | The brand hostname. Every query filters on it                                                 |
| `x-madp-actor`     | The MADP admin's id (a UUID), for the panel's own log                                         |
| `x-madp-signature` | hex HMAC-SHA256 with the shared secret of the canonical string below                          |

```
${timestamp}\n${nonce}\n${METHOD}\n${path + query}\n${origin}\n${actor}\n${sha256 hex of the raw body}
```

`sign()` and `verifySigned()` in `signing.ts` are the reference (same as `app/admin/auth.js` in the MFR repository).
Answers, all `{status:'error', code:'admin_auth', message}`: 401 for a missing, wrong or stale signature, 403 for a brand
the backend does not serve (the shared backend's `MADP_ADMIN_API_ORIGINS`), 409 for a replayed nonce.

`GET /api/v1/contract` accepts either credential.

## 5. Discovery: `GET /api/v1/contract`

```json
{
  "status": "success",
  "data": {
    "contract": "madp-panel-api",
    "version": "1.1.0",
    "implementation": { "name": "t2o-shared-backend", "version": "2.4.0" },
    "brands": [{ "origin": "www.turn2opinion.com" }, { "origin": "www.myfrequentrewards.com" }],
    "capabilities": [
      "contract.discovery",
      "questions.read",
      "options.read",
      "questionnaires.read",
      "changes.members",
      "changes.answers",
      "changes.deletions",
      "admin.members"
    ],
    "limits": { "maxPageSize": 1000 },
    "webhooks": { "events": ["member.changed", "answers.changed"] }
  }
}
```

No personal data. MADP checks the shape, that the major version is one it speaks, and that every **core** capability is
declared. Unknown capability ids (from a newer minor version) are accepted and ignored.

## 6. Capabilities

**Core** (a panel needs all of them to connect): `contract.discovery`, `questions.read`, `options.read`,
`questionnaires.read`, `changes.members`, `changes.answers`, `changes.deletions`.

**Optional read and sync:** `members.read` and `answers.read` (full import), `changes.rewards`, `changes.responses`
(loyalty mirror), `special_category` (declares health answers, see section 8), `webhooks.push`.

**Optional admin** (the super admin console): `admin.members`, `admin.members.actions`, `admin.members.engagement`,
`admin.members.duplicates`, `admin.members.delete`, `admin.trash`, `admin.members.archive`, `admin.question_bank`, `admin.profiles`, `admin.about_you`,
`admin.segments`,
`admin.audiences`, `admin.surveys`, `admin.points`, `admin.quality`, `admin.experts`, `admin.tickets`,
`admin.messages`, `admin.messages.styles`, `admin.help`, `admin.content`, `admin.switches`, `admin.reminders`, `admin.prize_machines`,
`admin.reports`, `admin.rewards`, `admin.draws`, `admin.offers`, `admin.engagement`, `admin.teens`,
`admin.data_requests`.

When a console screen needs a capability the panel did not declare, MADP answers
`501 {code: 'capability_not_supported', capability}` **before anything is sent** to the panel, and the screen says
"<panel> does not offer <feature>". A panel can start with the core set and add features later.

## 7. Read and sync routes

- `GET /api/v1/question` → `Question[]`. `name` is the question key and must be unique per panel.
- `GET /api/v1/option/{question}` → `Option[]`.
- `GET /api/v1/profile` → `Profile[]`, each with `pages`: arrays of question names.
- `GET /api/v1/user` → `Member[]` (full import, optional).
- `GET /api/v1/user/{id}/profile` → answers keyed by question name (optional).
- `GET /api/v1/changes/{members|answers|deletions|rewards|responses}?cursor=&since=&limit=` →
  `{items, cursor, more}`.

Changes feed rules: ordered by `(updatedAt, _id)`; the newest 5 seconds are held back so a late write is never skipped;
`cursor` is opaque and MADP sends it back unchanged; `since` (ISO time) is used only when there is no cursor; `more:
false` means caught up. The members feed includes deactivated and soft-deleted members (`isDeleted`). Deleting a member
or resetting answers writes a tombstone (`kind: 'member' | 'answers'`), so MADP deletes them too. Rewards carry no
free-text remarks and responses no telemetry. Staff and integration accounts carry `isStaff: true`.

## 8. Privacy rules that are part of the contract

- DEMO data stays labelled: `demo-` ids and `@example.invalid` e-mails in any test or fixture.
- A panel that holds health answers declares `special_category`. MHO is always special-category in MADP whatever it
  declares. MADP never infers a health fact from membership of a panel.
- The conformance kit and MADP read personal data only after the owner approves live sync for that panel.

## 9. How MADP uses the contract (the adapter layer)

```
console screens ─┐                                ┌─► PanelApiConnector  ─ bearer ─► /api/v1/question, /changes/*, ...
sync, import  ───┼─► ConnectorRegistry ───────────┤
                 │   (what the panel declared)    └─► PanelAdminClient   ─ signed ─► /api/v1/admin/*
                 └─► PanelAdminService.call ─ capability check (501 if not declared)
```

- Routes come only from `@madp/panel-contract`; `packages/connectors` fills them in and maps T2O records to MADP's
  canonical types (`mapping.ts`).
- **Check contract** on Panel connections reads discovery (with the sync token, and signed when the admin API is set)
  and saves version, brands and capabilities in `panel_connection` (migration 0031). From then on MADP calls only those.
- Until a check passes, MADP **assumes the shared backend** (`SHARED_BACKEND_CAPABILITIES`: everything except
  `special_category` and `webhooks.push`), so T2O, MFR and MHO keep working today.
- A changes feed the panel did not declare is reported as "not supported" without calling it.

## 10. Versioning

Semantic versioning, separate from `/api/v1` in the path (that is the panel's own API generation).

- **1.0.x**: wording only.
- **1.x.0**: additive only: new optional capabilities, routes, fields or query parameters. A 1.0 panel keeps working
  with a newer MADP and the other way round, because MADP never calls an undeclared capability.
- **2.0.0**: breaking. MADP will then speak both majors for at least six months, and Panel connections shows which
  panel is still on the old one.

What 1.0 pins exactly: every method and path, authentication, the envelope, errors, discovery, the read and sync record
shapes and the changes-feed rules. For admin routes 1.0 pins method, path, authentication, envelope and errors; their
request and answer bodies are those of the shared backend (the reference implementation) as of 2026-11-27, and moving
each one into a zod schema in `records.ts` is planned 1.x work (additive).

### Changes

- **1.28.0** (2027-01-02): additive. `admin.students`: `GET`/`PUT /students`, `GET`/`POST /students/typed` and
  `GET /students/list` run the student questions. An adult member whose employment status is Student gets study, study life,
  career and higher studies questions inside the Education profile, and no work or personal income questions. Off until MADP
  turns it on. The answers arrive with the other answers, under the same names (`student-*`) and values on every panel.
- **1.27.0** (2027-01-02): additive. `admin.members.outbox`: `GET /members/{id}/mails` and `GET /members/{id}/mails/{mailId}`
  show what the panel itself e-mailed to a member or, with `who=parent`, to a teen's parent. The panel saves each e-mail
  without links, scripts, codes and tokens, finds it by a hash of the address, and drops the content after 180 days.
  MADP reads it only when an admin opens it and keeps no copy.
- **1.26.0** (2027-01-02): additive. `admin.connect.guardian_asks`: `POST /connect/guardian-mails` asks the parents of
  given teens about SampConnect from MADP, at most three times and a week apart; the panel sends the e-mail and keeps the
  link, MADP only learns what became of each. The page behind it also offers the parents SampConnect of their own, a
  separate and optional choice: `GET /connect/members` carries it as `parentJoinAt`. A parent who has just filled in the
  panel's consent form is led to the same page without an e-mail.
- **1.25.0** (2027-01-02): additive, in `admin.teens.parents`. Each row also carries `surveys` (`{answer: yes|no, at}` or
  null): what the parent chose on the consent page when asked whether they want surveys of their own. It is a separate,
  optional question with nothing chosen beforehand, and the teen's permission never depends on it. MADP keeps the newest
  answer and mails its own question only to parents who never answered.
- **1.24.0** (2027-01-02): additive. `admin.teens.parents`: `GET /teens/parents` lists the parent of every teen of 13 to
  17 whose permission is active, one row per teen, and nobody else; MADP still asks each parent for a yes of their own
  before any survey. `admin.partner_surveys.teens`: a card for a member under 18 carries `teen: true` and is refused
  without an active permission. `admin.members.device`: `device {kind, os, at}` in the member list and the changes feed,
  with the filters `device` and `os` and sorting by both. A panel stores the two words and the date only.
- **1.23.0** (2026-12-30): additive, in `admin.connect`. `GET /connect/members` also answers `askedAt`: when the panel last
  sent a teen's parent the e-mail, so MADP can show who still waits for an answer. The page behind that e-mail shows the
  SampConnect Terms and takes a yes only with the box ticked; the panel hands the parent's agreement to SampConnect with
  the next launch, so the teen is not asked. A new version of the Terms asks the parent again.
- **1.22.0** (2026-12-30): additive, in `admin.connect`. `PUT /connect/settings` may carry `news` (`{adults, teens}`, both
  off at first; left out, it stays as it is), and `GET` answers it. While on, the panel tells its own members that a new
  survey or profile came, in the bell of its dashboard and in the SampConnect frame inside it. The member side
  (`/api/v1/me/connect/panel`) is the panel's own: the kind, how many and when the newest came, never a name, a topic or a
  link. Only what came after the switch counts, teens also need their parent's yes, and SampConnect's server is told
  nothing.
- **1.21.0** (2026-12-29): additive, in `admin.connect`. `PUT /connect/settings` may carry `access`: who may use Connect by
  country (ISO codes), member type, a mix of the two, and single members. The panel decides for each member from it, also
  for one who signed up a minute ago, so the entry, the bell and the address are gone at once; SampConnect closes the
  account too. Without `access` the `categories` decide alone. A member under 18 only gets in by a teen category
  that `types` and either `categories` or a rule name; a wider rule, a single member's entry or a call without `access`
  never opens it for one. Closed means the dashboard does not mention Connect at all.
- **1.20.0** (2026-12-28): one optional capability, `admin.connect`: Connect (SampConnect) in the member dashboards. MADP
  saves the switch, the address, the launch key, the segments and the notice (`GET`/`PUT /api/v1/admin/connect/settings`)
  and reads which members saw the notice, opted out, or have a parent's yes or no (`GET /connect/members`). The panel's
  backend opens Connect with its own key; the key is never sent to a browser and never answered. The member side is the
  panel's own (`/api/v1/me/connect`). The members feed may also carry `profilePicture`, the address of the member's photo
  on the panel's own storage (`/storage/…`): with the name, city and country it starts their SampConnect profile.
- **1.19.0** (2026-12-28): one optional capability for the special-day themes of the member dashboards. Not assumed for
  the shared backend; a panel without it is skipped, and MADP says so on the Special events screen.
  - `admin.event_themes`: `PUT /api/v1/admin/event-themes` replaces the panel's whole calendar: `on`, a `version`, and the
    `events` of the coming months, each with its days, countries, audiences, words and theme. `GET` gives back what the
    panel holds (`version`, number of events, last day), so MADP sends only when something changed.
  - The calendar holds no member data. The panel gives each member the days of their own country and keeps the member's
    choice (all days, no religious days, off). The member site's own route (`/api/v1/me/event-themes`) is not part of
    this contract.
- **1.18.0** (2026-12-28): one optional capability, `admin.social_rewards`: Social Media Rewards. MADP reads and saves
  the settings (`GET`/`PUT /api/v1/admin/social-rewards/settings`), lists submissions (`GET /social-rewards`), reads one
  (`GET /social-rewards/{id}`) and its screenshot, and moves it on (`POST /social-rewards/{id}/status`). The panel keeps
  the rules that protect the balance: one post earns once, no credit before `dueAt`, and one credit per
  `transactionId`. The member side is the panel's own (`/api/v1/me/social-rewards`).
- **1.17.0** (2026-12-28): one optional capability, `admin.messages.styles`, with no new route. A portal message can carry
  `style`: `normal` (the default), `new_year`, `festival` or `thank_you`. The member site shows a festive card when the
  member opens it. A panel that does not declare the capability is never sent a style.
- **1.16.0** (2026-12-28): one optional capability for the "please complete your profile" pop-up members see at login.
  Not assumed for the shared backend; a panel without it answers 501 in MADP before anything is sent.
  - `admin.profile_prompt`: `GET /api/v1/admin/profile-prompt` gives the settings and, per segment, `on` and the counts
    `members` (saw it), `shown` (times), `opened`, `later` and `completed`. `PUT` saves `{on: [categories], title,
    message, button, gapDays, laterDays, reason}`. Every segment is off until MADP switches it on.
  - The panel decides who sees it from the member's live answers: only required questions that apply to the member, in
    profiles open to them, and never a teen without the guardian's consent. Only counts travel, never who or which
    question. The member site's own route (`/api/v1/me/profile-prompt`) is not part of this contract.
- **1.15.0** (2026-12-24): one optional capability so a partner's survey (Supply360) shows on the member's own Surveys
  page. A panel survey has one link for everybody; here every member has their own. Not assumed for the shared
  backend; MADP sends nothing to a panel without it and says so on the project page.
  - `admin.partner_surveys`: `POST /api/v1/admin/partner-surveys` with `{project, items}` (up to 200), each
    `{key, memberId, name, link (https), minutes, points, closesAt | null, status}`. `status` is `open`, `started`,
    `review` (finished, points wait for an admin), `complete`, `terminate`, `overquota`, `rejected` or `withdrawn`.
    `key` is MADP's id of the card, so the same list can be sent again. Answers `{results: [{key, ok, status?,
    reason?}]}`; one bad item never stops the others. Points are credited only by `complete`, and only once.
- **1.14.0** (2026-12-16): one optional capability so support fixes a guardian e-mail the teen typed wrong. Not assumed
  for the shared backend; a panel without it answers 501 in MADP before anything is sent.
  - `admin.teens.guardian_address`: `PUT /api/v1/admin/teens/registrations/{id}/guardian-email` with `{email, reason,
ticket_no?}` (`{id}` as the registration pipeline lists it: MFR's registration id, T2O's and MHO's teen member id).
    Only while the guardian has not answered (`pending_guardian_approval` or `expired`; MHO also before the teen
    confirmed their e-mail); otherwise 409 `bad_state`. 422 `invalid_email`, `guardian_own_email` (the teen's
    address), `guardian_is_teen`; 409 `unchanged`; a reason of at least 5 characters. The old guardian link stops
    working at once, and a fresh invitation goes to the new address while the panel's `email_admin_actions` switch is
    on. Answers `{id, reference, status, before {email}, after {email} (masked), linkSent, linkReason (null |
    email_off | teen_not_verified | send_failed)}`.
- **1.13.0** (2026-12-09): one optional capability so the team answers members' Messages-page chat from MADP. MFR
  already serves these routes (it declared `admin.chat` before MADP knew it). Not assumed for the shared backend; a
  panel without it answers 501 in MADP before anything is sent. T2O and MHO have no member chat.
  - `admin.chat`: `GET /api/v1/admin/chat/summary` answers `{unread, open, late, lateHours}`.
    `GET .../chat/threads?status=open|waiting|closed|all&unread=1&late=1&segment=&assignedTo=&q=&full=1&page=`
    (default open and waiting, newest activity first, 30 a page) answers `{total, page, pageSize, summary, items}`; an
    item is `{id, status, topic, segment, assignedTo, messages, unread, memberUnread, last {at, from, text}, late,
member {id, name, email (masked unless full=1), segment, country, status}, createdAt, updatedAt}`.
    `GET .../chat/threads/{id}?before=&full=1` adds `{conversation [{id, from member|team, text, agent, at, readAt,
clientId}], more}`. `POST .../chat/threads/{id}/reply` with `{message, agentName?, clientId?, close?}` answers
    `{message, status, duplicate, emailSent, pushSent, emailReason}`. `POST .../read`, `POST .../status` with
    `{status}`, `PUT .../chat/threads/{id}` with `{assignedTo?, topic?}`, `POST .../chat/threads` with `{memberId,
message}` and `GET .../chat/members/{id}`. A reply e-mails the member only when the panel's own
    `email_chat_reply` switch is on.
- **1.12.0** (2026-12-08): one optional capability so the ratings members give from the About section of each site
  are approved in MADP. Not assumed for the shared backend; a panel without it answers 501 in MADP before anything is
  sent.
  - `admin.ratings`: `GET /api/v1/admin/ratings?status=pending|approved|rejected|all&rating=1-5&member=&page=&limit=`
    (newest first; `limit` 1-100, default 50) answers `{total, page, pageSize, counts {pending, approved, rejected},
average (approved only, or null), items}`; an item is `{id, member {id, name, email (masked), segment, country},
rating (1-5), message, status, createdAt, decidedAt, decidedBy, reason}`. `GET .../ratings/{id}` answers one item.
    `POST .../ratings/{id}/decision` with `{decision: approve|reject, reason}` answers `{id, member, before {status},
after {status}}`. Approve shows the rating on the panel's public list (`GET /api/v1/testimonial`), reject hides
    it; either can be reversed later, the same decision twice is 409 `bad_transition`, a reason of at least 5
    characters is required. No points move.
- **1.11.0** (2026-12-08): one optional capability so members' "I follow you on social media" requests land in MADP.
  Not assumed for the shared backend; a panel without it answers 501 in MADP before anything is sent.
  - `admin.social_follows`: `GET /api/v1/admin/social-follows?status=pending|approved|rejected|all&platform=&member=&page=&limit=`
    (pending oldest first, others newest first; `limit` 1-100, default 50) answers `{total, page, pageSize, counts
{pending, approved, rejected}, platforms, items}`; an item is `{id, member {id, name, email (masked)}, platform,
handle, status, points, hasScreenshot, createdAt, decidedAt, decidedBy, reason}`. `GET .../social-follows/{id}` adds
    `screenshot: {contentType, data (base64)} | null`. `POST .../social-follows/{id}/decision` with `{decision:
approve|reject, reason}` answers `{id, member, before {status}, after {status}, points, credited}`. Approving credits
    the page's points once in the panel's own ledger; an approved request is final (409); a reason of at least 5
    characters is required.
- **1.10.0** (2026-12-08): two optional capabilities so an admin adds a profile and changes one answer of a question
  from MADP. Not assumed for the shared backend; a panel without them answers 501 in MADP before anything is sent.
  - `admin.profiles.create`: `POST /api/v1/admin/profiles` with `{slug, name, category, icon?, points?,
estimatedMinutes?, sortOrder?, reason}`. The panel creates it switched off (`isActive: false`) with no pages, so
    members see nothing until the questionnaire builder fills it (second-admin approval) and it is switched on with
    `PUT /profiles/{id}`. 409 `duplicate` when the slug or name is taken in that segment (MHO matches segment
    spellings such as "Caregiver" / "care giver"). Answers `{id, before: null, after}`.
  - `admin.question_bank.option`: `POST /api/v1/admin/questions/{name}/options` adds one answer `{value, label,
parentValue?, isExclusive?, describeLabel?, countries?, sortOrder?, reason}` (a retired answer with the same value
    and wording comes back; 409 `duplicate` if it is already there); `PUT .../options/{id}` changes one answer, never
    its value; `POST .../options/{id}/retire` hides one (`isDeleted`, never removed; members' answers keep it). Only
    that answer is read and written, so lists like city (~129k answers) stay fast. Option ids come from
    `GET /questions/{name}`.
- **1.9.0** (2026-12-07): one optional capability so an admin can change a member's contact details from MADP when the
  member asks (see [MEMBER_DETAILS_EDIT.md](MEMBER_DETAILS_EDIT.md)). Not assumed for the shared backend.
  - `admin.members.contact`: `PUT /api/v1/admin/members/{id}/contact` with any of `{email, phone, dob, address}` plus
    `{reason, ticket_no?}`. `dob` is `YYYY-MM-DD`; `address` is `{house, street, city, state, country, zipcode}` (each
    optional, replaces the member's first address). The panel validates each value, answers 409 `email_in_use` or
    `phone_in_use` when another member of the same brand has it, 409 `dob_changes_age_group` when the new date of birth
    would move the member across 18 (that goes through the teen path), and sets `isVerified.email` / `isVerified.phone`
    back to `unverified` for a changed e-mail or phone. It answers `{changed: [fields], before, after}` with masked
    values (e-mail and phone masked, birth year only, city and country only) for MADP's audit entry.
- **1.8.0** (2026-12-05): one optional capability so the panel's member help desk needs nothing in the panel server's
  environment (see [SUPPORT_AUTOMATION.md](SUPPORT_AUTOMATION.md)). Not assumed for the shared backend.
  - `admin.support.link`: `GET /api/v1/admin/support/link` answers
    `{linked, source: "madp"|"env"|null, madp_url, panel_code, key_last4, linked_at}` (never the key). `PUT` with
    `{madp_url, panel_code, key}` stores, per brand, MADP's address (scheme and host only; https, or http to a local
    or internal name), the panel's code in MADP and the key the help desk signs its Ticket API calls with, and answers
    like `GET`. MADP makes the key itself, checks the link every few minutes over the panel token and sends it again
    when anything differs. A panel that keeps the old `MADP_SUPPORT_*` environment values reports `source: "env"`
    until MADP links it; the link then wins.
- **1.7.0** (2026-12-04): one optional capability for the Quality thresholds screen (see
  [QUALITY_THRESHOLDS.md](QUALITY_THRESHOLDS.md)). Not assumed for the shared backend: a panel offers it only by
  declaring it in discovery.
  - `admin.quality_settings`: `GET /api/v1/admin/quality/settings` answers
    `{scale, startScore, tiers: [{key, label, min}], perProfile, perSurvey}`: the numbers the panel itself uses for
    the quality score. `PUT` takes the same body plus `{reason, approvedBy}` and answers `{before, after}`. MADP sends a
    PUT only after a second MADP admin approved the change. The panel should keep scores already earned as they are
    (a new scale or tiers apply from then on; a score above a smaller scale is cut to it when it next changes).
- **1.6.0** (2026-12-02): two optional capabilities for MADP's automated support tickets (see
  [SUPPORT_AUTOMATION.md](SUPPORT_AUTOMATION.md)). Neither is assumed for the shared backend: a panel offers them only
  by declaring them in discovery.
  - `admin.support.status`: `GET /api/v1/admin/support/members/{id}/snapshot?survey_ref=&redemption_ref=` answers the
    member snapshot (`SupportSnapshot` in `packages/contracts/src/support.ts`): account status, fraud flag, points and
    threshold, profile completion and pending sections, the chosen survey and redemption, the last 90 days of point
    deductions, referral and HCP status. Contact details are masked. MADP waits 3 seconds and asks once more, then
    hands the ticket to a person.
  - `admin.support.actions`: `POST /api/v1/admin/support/actions` with body
    `{action_code, member_id, ref, value, reason, ticket_no, idempotency_key}` answers `{ok, detail?}`. Only the codes
    `RESEND_VOUCHER, REOPEN_REDEMPTION, CREDIT_POINTS, CREDIT_BONUS, SEND_RESET_LINK, SEND_CHANGE_CONTACT_LINK,
RESEND_OTP, SEND_FRESH_SURVEY_LINK, UNSUBSCRIBE_EMAILS` are allowed; any other answers 400. A repeated
    `idempotency_key` must return the first result and do nothing again. MADP checks its own limits first and never
    asks a fraud-flagged or on-hold account for a credit; the panel should refuse those too.
    Both use the existing `/api/v1/admin` authentication (signed `x-madp-*` headers or the admin token).
- **1.5.0** (2026-12-01): optional capability `admin.token`, so the owner decides in MADP how long the token MADP calls
  with lasts, and renews it without anyone pasting a new one. `GET /api/v1/admin/token` describes the calling token,
  never the token itself: `{kind: "app"|"sign_in", app, issuedAt, expiresAt (null: never), lifetimeDays, endsAt}`.
  `POST /api/v1/admin/token/renew` with body `{lifetimeDays: 1-3650 | null, label?, previousEndsInMinutes?: 0-1440}`
  answers `{token, kind: "app", app, issuedAt, expiresAt, lifetimeDays, previous: {kind, endsAt}}`. An integrated-app
  token renews its own app: the next token version, and the old token keeps working until `previous.endsAt` (default
  10 minutes) so MADP can save the new one first; an old token in that grace time can't renew again (400). An admin's
  sign-in token makes or reuses the app named `label` (default `MADP`) and gets its first token. `null` means no `exp`
  claim; switching the app off on the panel's Integrated Applications page still stops every token of it at once.
  Bad input answers 400 `invalid`; a signed call (no token) answers 400. Bearer token only. Reference implementations:
  kunalsharma-ai/MFR, kunalsharma-ai/turn2opinion and kunalsharma-ai/MHO.
- **1.4.0** (2026-11-30): optional query parameters, all additive. `full=1` on `GET /api/v1/admin/members`,
  `/members/{id}`, `/members/duplicates`, `/tickets`, `/tickets/{id}` and `/teens/registrations` returns the unmasked
  e-mail and phone; MADP sends it only for admins with `pii.view` and audits it. Tickets: `status=overdue` (new or open
  for 48 hours or more) and `tag=account_deletion|duplicate`; ticket rows may carry `preview`, `tags`, `overdue`,
  `duplicateOf` and `from.phone`, and the list a `summary {overdue, resolvedToday, accountDeletion, overdueHours}`.
  Teen registrations: `expiring` (hours), `stuckDays`, `birthYear` and `q` (reference, guardian e-mail, teen's first
  name); the answer may carry `todo {manualReview, expiringSoon, stuck, expired, stuckDays, expiringHours}` and each
  item `daysWaiting` and `timeline`. New action `POST /api/v1/admin/teens/registrations/{id}/remind` (body `{reason}`):
  a fresh guardian link by e-mail while the registration waits on the guardian; the old link stops working. It is sent
  only while the brand's console e-mail switch is on, otherwise 409 `email_off`. Reference implementation:
  kunalsharma-ai/MFR.
- **1.3.0** (2026-11-30): optional capability `admin.members.delete`, routes `POST /api/v1/admin/members/{id}/delete`
  and `POST /api/v1/admin/members/{id}/undelete` (body `{reason}`). Delete is soft: the member status becomes `deleted`,
  the member cannot sign in and drops out of duplicate searches, mailings and audiences, and nothing is erased or
  moved. Undelete puts back the status the member had before, within 30 days of the delete; after that the panel
  answers 409 `restore_window_over`. `POST /api/v1/admin/members/{id}/purge` (body `{reason}`) removes a deleted member
  for good: the member record, profile answers, sign-in codes and teen registration go, the ledger keeps the id only,
  and `member` and `answers` tombstones are written. Only a deleted member, and only another admin than the one who
  deleted them (409 `four_eyes`). Reference implementation: kunalsharma-ai/MFR.
  Optional capability `admin.trash`: `GET /api/v1/admin/trash?kind=` lists deleted console content, and
  `POST /api/v1/admin/trash/{kind}/{id}/delete|restore|purge` (body `{reason}`) deletes, restores (30 days) and removes
  for good (another admin than the deleter) an `audience`, `survey` (not while live), `message` (not once sent),
  `help` article, `reward` item, `offer`, `draw` (not once drawn), `task` or `story`.
  Query `full=1` on `GET /admin/members`, `/admin/members/{id}`, `/admin/members/duplicates`, `/admin/tickets` and
  `/admin/tickets/{id}` returns the full e-mail and phone; MADP sends it only for admins with `pii.view` and logs the
  read. Tickets also carry `preview`, `from.phone`, `tags` (`account_deletion`, `duplicate` with `duplicateOf`),
  `overdue` and a `summary` (`overdue`, `resolvedToday`), and take `status=overdue` and `tag=`.
- **1.2.0** (2026-11-30): admin routes also accept the panel's admin token as a Bearer token (section 4), so a panel
  needs no shared secret. Signed calls work as before. A 1.1 panel answers a token call with 401 or 404; set an admin
  secret for it. Reference implementation: kunalsharma-ai/MFR (admin API token sign-in).
- **1.1.0** (2026-11-27): optional capability `admin.about_you`, routes `GET` and `PUT /api/v1/admin/about-you`: the
  list of About You profiles a member must finish before the panel opens any survey or other profile, per brand and
  per segment (`{groups, byCategory, reason}`; `groups: null` = the panel's default). The panel enforces the lock
  itself, on survey links and its member API. Reference implementation: kunalsharma-ai/MFR#122.
- **1.0.0** (2026-11-27): first version.

## 11. Conformance kit

Read-only: it never calls a route that writes. It checks discovery; that a call without credentials, a wrong token, a
wrong secret, a 10-minute-old timestamp, a replayed nonce (409 or 401) and a changed brand header are all refused; the 404 error
envelope; every declared read route and record shape; that changes feeds page with a moving cursor and honour `since`;
and every declared admin list route. Admin routes are read signed when a secret is given; with `PANEL_ADMIN_TOKEN` (default:
the sync token) they are read with the admin token (section 4) when no secret is given, or when the panel refuses signed
calls. A panel that takes only the token (T2O and MHO) then gets a warning on "A signed call is accepted", the other
signed checks are skipped, and it is not failed for it. Routes with personal data are probed only with live approval, with `limit` 1 or 2,
and the report keeps counts and problems, never records.

From a terminal (any panel team):

```
pnpm --filter @madp/panel-contract build
PANEL_BASE_URL=https://panel.example PANEL_SYNC_TOKEN=... \
PANEL_ADMIN_SECRET=... PANEL_ORIGIN=panel.example \
node packages/panel-contract/bin/conformance.mjs            # add --allow-personal-data only with the owner's OK
```

Exit code 0 = conformant. From the console: Panel connections → **Run conformance** (Super Admin). When the sync routes
and the admin API are on different hosts, the console runs the kit once per host and shows both.

## 12. Adding a new panel or network

1. Add the panel (Panels screen) and its hostname (Brands & settings).
2. The panel team implements the core routes and discovery, and runs the kit against a test copy until it passes.
3. On Panel connections: save address and token (and admin API if it has one), **Test connection**, **Check
   contract**, **Run conformance**.
4. The owner turns on live sync. Then run conformance again: it now also checks the member-data routes.

A network on other software that cannot serve these routes uses the inbox instead (upload or signed push; see the
Networks screen).

## 13. Status (2026-11-27)

- MADP side: built and tested against the reference panel (unit tests in `packages/panel-contract` and
  `packages/connectors`, integration test `apps/api/test/panel-contract.test.ts`).
- Panel backends (T2O, MFR, MHO): every route is served today except `GET /api/v1/contract`. Checked against the code on
  2026-11-27: the changes feeds match section 7 (`turn2opinion` `app/routes/api/Changes.js`, `utils/changesFeed.js`),
  and the signing matches section 4 (`MFR` `app/admin/auth.js`). Adding discovery is one small route in each of the two
  backends (bearer in the T2O backend, signed in the admin API). Those are panel-repository changes: they need the
  owner's approval before they are merged, and his go-ahead before they are deployed. Until then the three panels run on
  the assumed shared-backend capabilities, which is exactly what they do today.
- No live conformance run has happened yet: the panels are not live and this workspace cannot reach them.
