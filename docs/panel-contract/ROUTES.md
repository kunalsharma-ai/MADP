# MADP Panel API Contract: every route

Generated from `packages/panel-contract/src/operations.ts` (contract 1.28.0). Do not edit by hand:
run `pnpm --filter @madp/panel-contract build && pnpm --filter @madp/panel-contract openapi`.

Auth: `bearer` = sync token, `signed` = x-madp-* signature, `either` = one of them. Personal = returns member data.


## `admin.about_you` About You lock

Which profiles a member must finish before surveys and the other profiles open, per brand and segment (contract 1.1).

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/about-you` | either |  |  | About You profiles per segment |
| PUT | `/api/v1/admin/about-you` | either | yes |  | Change the About You list with a reason |

## `admin.audiences` Audiences

Saved audiences and their counts.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| POST | `/api/v1/admin/audiences/count` | either | yes |  | Count members for a filter (no ids) |
| GET | `/api/v1/admin/audiences` | either |  |  | Saved audiences |
| POST | `/api/v1/admin/audiences` | either | yes |  | Save an audience |
| PUT | `/api/v1/admin/audiences/{id}` | either | yes |  | Change an audience |
| POST | `/api/v1/admin/audiences/{id}/count` | either | yes |  | Count a saved audience again |

## `admin.chat` Team chat

Members write to the panel's team from the Messages page of the member area. MADP lists the conversations, opens one, answers, marks it read, assigns it and closes it. A reply e-mails the member only when the panel's own switch for that is on.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/chat/summary` | either |  | yes | Counts for the menu badge: {unread (conversations with member messages the team has not read), open, late (open, member wrote last, unanswered longer than lateHours), lateHours} |
| GET | `/api/v1/admin/chat/threads` | either |  | yes | Conversations, newest activity first, one page at a time: {total, page, pageSize, summary {open, waiting, closed, unread, late, lateHours}, items [{id, status (open|waiting|closed), topic, segment, assignedTo, messages, unread, memberUnread, last {at, from (member|team), text (preview)}, late, member {id, name, email (masked unless full=1), segment, country, status}, createdAt, updatedAt}]} |
| POST | `/api/v1/admin/chat/threads` | either | yes | yes | Start (or continue) a conversation with a member: body {memberId, message, agentName?, clientId?}. Answers {thread, message, status, emailSent, pushSent, emailReason} |
| GET | `/api/v1/admin/chat/threads/{id}` | either |  | yes | One conversation: the list item plus {conversation [{id, from (member|team), text, agent, at, readAt, clientId}] (the latest 50, oldest first), more}. Query before=<message id> pages back, full=1 unmasks the e-mail. Reading does not mark it read |
| PUT | `/api/v1/admin/chat/threads/{id}` | either | yes | yes | Assign or label it: body {assignedTo?, topic?}. Answers {id, assignedTo, topic} |
| POST | `/api/v1/admin/chat/threads/{id}/reply` | either | yes | yes | Answer the member: body {message (plain text, at most 2000 characters), agentName?, clientId? (the same clientId twice stores one message), close?}. The conversation becomes waiting (or closed with close). E-mails the member only when the panel's own email_chat_reply switch is on. Answers {message, status, duplicate, emailSent, pushSent, emailReason} |
| POST | `/api/v1/admin/chat/threads/{id}/read` | either | yes | yes | Mark the member's messages read by the team. Answers {id, unread: 0, teamReadAt} |
| POST | `/api/v1/admin/chat/threads/{id}/status` | either | yes | yes | Set the status: body {status: open|waiting|closed}. Answers {before {status}, after {status}} |
| GET | `/api/v1/admin/chat/members/{id}` | either |  | yes | One member's conversation, if any: {thread: the conversation as in GET chat/threads/{id}, or null} |

## `admin.connect` Connect in the member dashboards

The panel shows one Connect entry in its dashboards and opens SampConnect for the signed-in member, without another sign-up. MADP sets the switch, the address, the launch key, the segments and the notice, and reads which members saw the notice, opted out, or have a parent’s yes.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/connect/settings` | either |  | yes | What the panel runs with: {live, url, keySet, listing (join|notice), noticeDays, notice {title, message}, categories (its own values that see Connect), access (since 1.21.0, null when none was sent; its members as two counts), guardianMails (the panel may ask a parent when a teen asks for their yes), news {adults, teens} (since 1.22.0), counts {noticed, optedOut, guardianYes, guardianNo}, updatedBy, updatedAt, reason}. The key is never answered. Not live until MADP switches it on |
| PUT | `/api/v1/admin/connect/settings` | either | yes | yes | Save everything: body {live, url, key?, listing, noticeDays, notice {title, message}, categories, access?, guardianMails, news?, reason}. A left-out key stays; live without a key answers 400 `no_key`. While live, the dashboards show one Connect entry to these categories. access (since 1.21.0) says who else may not or may: {types (the category values that may have it at all; those of teens only while MADP has teens on), countriesOff [ISO codes], noCountry (members without a country), rules [{allow, countries, categories}] in the order they are asked, an empty list meaning all, members {on [], off []}}. The panel decides for each member: members.off, then types, then members.on, then the first rule that fits, then categories with countriesOff. A member under 18 only gets in by a teen category named in categories or in the rule, never by members.on, a wider rule or a call without access, and opens it after a parent’s yes. Who may not gets no entry, no bell, no terms and no way in by the address; their panel account is not touched. news (since 1.22.0) is {adults, teens}, both false until MADP switches them on; left out, it stays. While on, the panel tells its own members, in its own bell and in the SampConnect frame of its dashboard, that a survey or profile came after the switch: only the kind, how many and when, never a name, topic or link, and nothing to SampConnect’s server. Teens also need their parent’s yes to the panel. And the panel’s backend asks `<url>/api/v1/panel-network/launch` with the key to open it. Answers the same shape as GET |
| GET | `/api/v1/admin/connect/members` | either |  | yes | Members who answered about Connect, oldest change first: {total, page, pageSize, items [{id, noticeAt, optedOutAt, askedAt (since 1.23.0: when a teen last had their parent asked), guardianConsentAt, guardianDeclinedAt, parentJoinAt (since 1.26.0: when the parent chose SampConnect for themselves on the same page), changedAt}]}. since gives those changed at or after that moment. No names or contact details |

## `admin.connect.guardian_asks` Ask parents about SampConnect

The team asks the parents of teens for their yes to SampConnect from MADP, without waiting for the teen’s button, and offers the parents SampConnect of their own. The panel sends the e-mail and keeps the link, so nobody can answer for a parent. At most three e-mails, a week apart.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| POST | `/api/v1/admin/connect/guardian-mails` | either | yes | yes | Ask the parents of these teens: body {members (1 to 50 member ids), dryRun, reason (needed to send)}. The panel sends its own e-mail, one per teen, to the parent whose permission for the teen is active: never the address or the link to MADP. Answers {dryRun, items [{id, result}], sample {subject, html} (dryRun only: the e-mail with made-up names and no link)}. result: ready (dryRun), sent, failed (the mail service refused; not counted), yes or no (the parent answered; never asked again), wait (asked in the last 7 days, by the teen or the team), limit (3 e-mails from the team), no_parent, no_permission (no active permission for the panel), closed (SampConnect is not open to this teen, or settings.guardianMails is off), unknown (no teen of this panel) |

## `admin.content` Content and legal pages

Pages with drafts, second-person review, revisions and restore.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/content` | either |  |  | Content and legal pages |
| POST | `/api/v1/admin/content` | either | yes |  | Add a page |
| GET | `/api/v1/admin/content/{id}` | either |  |  | One page |
| PUT | `/api/v1/admin/content/{id}` | either | yes |  | Save a draft |
| POST | `/api/v1/admin/content/{id}/{action}` | either | yes |  | Review, publish or discard a draft (second person) |
| GET | `/api/v1/admin/content/{id}/revisions` | either |  |  | Revisions of a page |
| GET | `/api/v1/admin/content/{id}/revisions/{version}` | either |  |  | One revision |
| POST | `/api/v1/admin/content/{id}/revisions/{version}/restore` | either | yes |  | Restore a revision as a draft |

## `admin.data_requests` Data requests

Member access and deletion requests.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/data-requests` | either |  | yes | Access and deletion requests |
| GET | `/api/v1/admin/data-requests/{id}` | either |  | yes | One request |
| POST | `/api/v1/admin/data-requests/{id}/decision` | either | yes | yes | Decide on a request |

## `admin.draws` Lucky draws

Draws, run and cancel.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/draws` | either |  |  | Lucky draws |
| POST | `/api/v1/admin/draws` | either | yes |  | Add a draw |
| POST | `/api/v1/admin/draws/{id}/run` | either | yes |  | Run a draw |
| POST | `/api/v1/admin/draws/{id}/cancel` | either | yes |  | Cancel a draw |

## `admin.engagement` Engagement studio

Tasks, ideas, stories and streaks.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/engagement/tasks` | either |  |  | Tasks |
| POST | `/api/v1/admin/engagement/tasks` | either | yes |  | Add a task |
| PUT | `/api/v1/admin/engagement/tasks/{id}` | either | yes |  | Change a task |
| GET | `/api/v1/admin/engagement/ideas` | either |  |  | Member ideas |
| POST | `/api/v1/admin/engagement/ideas/{id}` | either | yes |  | Decide on an idea |
| GET | `/api/v1/admin/engagement/stories` | either |  |  | Stories |
| POST | `/api/v1/admin/engagement/stories` | either | yes |  | Add a story |
| PUT | `/api/v1/admin/engagement/stories/{id}` | either | yes |  | Change a story |
| GET | `/api/v1/admin/engagement/streaks` | either |  |  | Streak rules and counts |

## `admin.event_themes` Special-event themes on the member dashboards

MADP sends the calendar of special events (dates, countries, dashboards, colours and animation as data) for the coming months. The panel keeps it and its member site shows the right event by itself, on the member’s own local day, also while MADP is away. A member can hide an event, all religious and cultural days, or all themes.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/event-themes` | either |  |  | What the panel holds now: {on, version, from, to, events (count), receivedAt, members {all, essential, off} (members per choice)} |
| PUT | `/api/v1/admin/event-themes` | either | yes |  | Replace the whole schedule: body {on, version (hash), from, to (YYYY-MM-DD), events [{id, name, category, level 1-4, tone, start, end, from, to, countries [], except [], audiences [], cultural, boost, greeting, message, theme}]}, at most 1500 events. The same version again changes nothing. No personal data. Answers the same shape as GET |

## `admin.experts` Expert verification

Review B2B and HCP verification requests.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/experts` | either |  | yes | Expert verification requests |
| GET | `/api/v1/admin/experts/{id}` | either |  | yes | One request with its evidence |
| POST | `/api/v1/admin/experts/{id}/decision` | either | yes | yes | Approve or decline with a reason |

## `admin.help` Help centre

Help articles per brand.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/help` | either |  |  | Help articles |
| POST | `/api/v1/admin/help` | either | yes |  | Add an article |
| PUT | `/api/v1/admin/help/{id}` | either | yes |  | Change an article |
| POST | `/api/v1/admin/help/{id}/status` | either | yes |  | Publish or unpublish an article |

## `admin.members` Member admin

Search, view and edit members, status, segment, ledger and unmasking with a reason.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/members` | either |  | yes | Search members |
| GET | `/api/v1/admin/members/{id}` | either |  | yes | One member (masked) |
| PUT | `/api/v1/admin/members/{id}` | either | yes | yes | Change member fields |
| GET | `/api/v1/admin/members/{id}/ledger` | either |  | yes | Points ledger of a member |
| POST | `/api/v1/admin/members/{id}/status` | either | yes | yes | Set member status with a reason |
| POST | `/api/v1/admin/members/{id}/segment` | either | yes | yes | Move a member to another segment |
| POST | `/api/v1/admin/members/{id}/unmask` | either | yes | yes | Unmask contact details with a reason |

## `admin.members.actions` Member actions

Password reset and welcome e-mails, and “log in as member” with session tracking.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| POST | `/api/v1/admin/members/{id}/reset-password` | either | yes | yes | Send a password reset e-mail |
| POST | `/api/v1/admin/members/{id}/resend-welcome` | either | yes | yes | Send the welcome e-mail again |
| POST | `/api/v1/admin/members/{id}/login-as` | either | yes | yes | Start a “log in as member” session |
| GET | `/api/v1/admin/members/{id}/admin-sessions` | either |  | yes | Admin sessions on this member |
| POST | `/api/v1/admin/members/{id}/admin-sessions/{sid}/end` | either | yes | yes | End an admin session |

## `admin.members.archive` Six-month check and archive

Archive inactive members and restore them.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| POST | `/api/v1/admin/members/archive-run` | either | yes | yes | Six-month check: archive inactive members (dry run first) |
| POST | `/api/v1/admin/members/restore` | either | yes | yes | Restore archived members |

## `admin.members.contact` Member contact details

An admin changes a member’s e-mail, phone, date of birth or address from MADP when the member asks (for example in a support ticket), with a reason. The panel checks the new values, refuses an e-mail or phone another member already uses, and asks the member to verify a changed e-mail or phone again.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| PUT | `/api/v1/admin/members/{id}/contact` | either | yes | yes | Change e-mail, phone, date of birth or address: body {email?, phone?, dob? (YYYY-MM-DD), address? {house, street, city, state, country, zipcode}, reason, ticket_no?}; answers {changed, before, after} with masked values |

## `admin.members.delete` Delete and restore members

Delete an account (soft: hidden and signed out, data kept), restore it within 30 days, or remove it for good.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| POST | `/api/v1/admin/members/{id}/delete` | either | yes | yes | Delete a member (soft, with a reason); restorable for 30 days |
| POST | `/api/v1/admin/members/{id}/purge` | either | yes | yes | Permanently delete a deleted member (second admin, cannot be undone) |
| POST | `/api/v1/admin/members/{id}/undelete` | either | yes | yes | Restore a deleted member within 30 days |

## `admin.members.duplicates` Duplicate accounts

Find, merge (dry run first) and undo merges of duplicate accounts.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/members/duplicates` | either |  | yes | Likely duplicate accounts |
| POST | `/api/v1/admin/members/merge` | either | yes | yes | Merge accounts (dry run unless dryRun=0) |
| GET | `/api/v1/admin/members/merges` | either |  | yes | Past merges |
| POST | `/api/v1/admin/members/merges/{id}/undo` | either | yes | yes | Undo a merge |

## `admin.members.engagement` Member engagement view

What the member sees, survey history, alert channels and payout method.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/members/{id}/engagement` | either |  | yes | What the member sees: streaks, alerts, payout method |
| GET | `/api/v1/admin/members/{id}/responses` | either |  | yes | Survey participation of a member |
| PUT | `/api/v1/admin/members/{id}/alerts` | either | yes | yes | Alert channels of a member |
| POST | `/api/v1/admin/members/{id}/payout/clear` | either | yes | yes | Clear the saved payout method |

## `admin.members.outbox` Show the e-mails the panel sent to a member

An admin opens what one member, or a teen’s parent, got from the panel itself: confirmations, consent requests, ticket answers. The panel keeps each e-mail without its links and codes, for 180 days; after that only the line with subject and time stays.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/members/{id}/mails` | either |  | yes | E-mails the panel sent to this member or, with who=parent, to the parent whose permission for the teen is active, newest first: {items [{id, subject, ok (the mail service took it), at}], total, page, pageSize, to (masked address, null without one)}. Only e-mails sent since the panel runs 1.27.0 |
| GET | `/api/v1/admin/members/{id}/mails/{mailId}` | either |  | yes | One of them: {id, subject, ok, at, to (masked), html}. The panel takes links, scripts, codes and tokens out before it saves an e-mail. html is null once the content is older than 180 days |

## `admin.messages` Portal messages

Messages shown in the member portal.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/messages` | either |  |  | Portal messages |
| POST | `/api/v1/admin/messages` | either | yes |  | Draft a message. With `admin.messages.styles` (since 1.17.0) the body may carry `style` (normal|new_year|festival|thank_you), and every message answers with it |
| GET | `/api/v1/admin/messages/{id}` | either |  |  | One message |
| PUT | `/api/v1/admin/messages/{id}` | either | yes |  | Change a draft (also its `style`, with `admin.messages.styles`) |
| POST | `/api/v1/admin/messages/{id}/preview` | either | yes |  | Count and preview before sending |
| POST | `/api/v1/admin/messages/{id}/send` | either | yes |  | Send a message |
| POST | `/api/v1/admin/messages/{id}/withdraw` | either | yes |  | Withdraw a message |

## `admin.offers` Offers

Bonus offers and ending them.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/offers` | either |  |  | Offers |
| POST | `/api/v1/admin/offers` | either | yes |  | Add an offer |
| POST | `/api/v1/admin/offers/{id}/end` | either | yes |  | End an offer |

## `admin.partner_surveys` Partner surveys on the member's Surveys page

MADP sends one card per member for a partner's survey (Supply360): the name, minutes, points and the member's own link. The panel lists it with the member's other surveys and gives out the link only when the member starts it. How it ended and whether points are due come from MADP, never from the member's browser.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| POST | `/api/v1/admin/partner-surveys` | either | yes | yes | Create, change, withdraw or end up to 200 cards of one project: body {project, items [{key, memberId, name, link (https), minutes, points, closesAt (or null), status (open|started|review|complete|terminate|overquota|rejected|withdrawn)}]}. `key` is MADP's id of the card; the same list can be sent again safely. Since 1.24.0 an item for a member under 18 carries `teen: true` and needs the parent’s active permission, else `teen_not_allowed`; `teen` on an adult answers `not_a_teen`. Answers {results [{key, ok, status?, reason?}]} |

## `admin.points` Points

Point adjustments with four-eyes approval, and holds.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| POST | `/api/v1/admin/members/{id}/points` | either | yes | yes | Add or remove points (four eyes above the limit) |
| GET | `/api/v1/admin/points/approvals` | either |  | yes | Point changes waiting for a second admin |
| POST | `/api/v1/admin/points/approvals/{id}` | either | yes | yes | Approve or reject a point change |
| GET | `/api/v1/admin/points/holds` | either |  | yes | Points on hold |
| POST | `/api/v1/admin/points/holds` | either | yes | yes | Put points on hold |
| POST | `/api/v1/admin/points/holds/{id}/release` | either | yes | yes | Release a hold |

## `admin.prize_machines` Prize machines

One prize machine per segment.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/prize-machines` | either |  |  | Prize machines per segment |
| PUT | `/api/v1/admin/prize-machines/{segment}` | either | yes |  | Set the machine of a segment |
| GET | `/api/v1/admin/prize-machines/{segment}/plays` | either |  |  | Plays of a machine |

## `admin.profile_prompt` "Please complete your profile" pop-up at login

A member with a required profile question still open sees a pop-up in the member area; its button opens the profile at that question. MADP switches it on per segment, sets the words and how often it comes, and reads how many members saw it, opened it and finished. The panel works out who sees it from the live answers. Only counts travel, never who or which question.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/profile-prompt` | either |  |  | The settings and the counts per segment: {title, message, button, gapDays, laterDays, segments [{category, on, members (saw it), shown (times), opened, later, completed (members)}], defaults, limits, updatedBy, updatedAt, reason}. Every segment is off until MADP switches it on |
| PUT | `/api/v1/admin/profile-prompt` | either | yes |  | Save all settings: body {on [categories], title (80), message (300), button (30), gapDays (1-30), laterDays (1-60), reason}. Plain text; {name} and {left} are filled in for the member. Answers the same shape as GET |

## `admin.profiles` Profiles

Profile questionnaires and completion rates.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/profiles` | either |  |  | Profile questionnaires |
| GET | `/api/v1/admin/profiles/completion` | either |  |  | Completion per profile |
| PUT | `/api/v1/admin/profiles/{id}` | either | yes |  | Change a profile |

## `admin.profiles.create` New profiles

An admin adds a new profile to a segment from MADP. The panel creates it switched off and empty, so members see nothing until its questions are added through the questionnaire builder (approved by a second admin) and it is switched on.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| POST | `/api/v1/admin/profiles` | either | yes |  | Add a profile: body {slug, name, category, icon?, points?, estimatedMinutes?, sortOrder?, reason}; it starts switched off with no pages, so members see nothing until it is filled and switched on. Answers {id, before: null, after}; 409 duplicate when the slug or name is taken in that segment |

## `admin.quality` Quality and referral checks

Quality tiers, review queue, per-member quality and referral fraud.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/members/{id}/quality` | either |  | yes | Quality history of a member |
| POST | `/api/v1/admin/members/{id}/quality` | either | yes | yes | Set a quality decision |
| GET | `/api/v1/admin/quality/tiers` | either |  | yes | Members per quality tier |
| GET | `/api/v1/admin/quality/review` | either |  | yes | Members to review |
| GET | `/api/v1/admin/referrals/fraud` | either |  | yes | Suspicious referral chains |

## `admin.quality_settings` Quality score settings

MADP reads and sets the numbers the panel uses for the quality score: the scale, the starting score, the tiers and the points a finished profile or survey adds. Every change is approved by two MADP admins first.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/quality/settings` | either |  |  | Quality score settings the panel uses: {scale, startScore, tiers [{key,label,min}], perProfile, perSurvey} |
| PUT | `/api/v1/admin/quality/settings` | either | yes |  | Set the quality score settings (approved by two MADP admins): same body as GET, plus {reason, approvedBy} |

## `admin.question_bank` Question bank

Questions, options, translations, rules, Excel import and export, and versions with review.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/qb/export` | either |  |  | Export the question bank |
| POST | `/api/v1/admin/qb/import` | either | yes |  | Import questions (dry run first) |
| GET | `/api/v1/admin/qb/rules/check` | either |  |  | Check the skip and show rules |
| GET | `/api/v1/admin/questions` | either |  |  | Question bank list |
| POST | `/api/v1/admin/questions` | either | yes |  | Add a question |
| GET | `/api/v1/admin/questions/{name}` | either |  |  | One question |
| PUT | `/api/v1/admin/questions/{name}` | either | yes |  | Change a question |
| PUT | `/api/v1/admin/questions/{name}/options` | either | yes |  | Replace the options of a question |
| PUT | `/api/v1/admin/questions/{name}/translations` | either | yes |  | Translations of a question |
| GET | `/api/v1/admin/qb/translations/missing` | either |  |  | Questions missing a translation |
| GET | `/api/v1/admin/qb/versions` | either |  |  | Question bank versions |
| POST | `/api/v1/admin/qb/versions` | either | yes |  | Start a new version |
| GET | `/api/v1/admin/qb/versions/{n}` | either |  |  | One version with its changes |
| POST | `/api/v1/admin/qb/versions/{n}/{action}` | either | yes |  | Review, publish or discard a version (second person) |

## `admin.question_bank.option` Add, change or retire one answer

An admin adds, changes or retires one answer of a question without sending the whole list again, so very long lists such as cities can be kept up to date. A retired answer is hidden from members, never deleted, and members’ saved answers keep it.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| POST | `/api/v1/admin/questions/{name}/options` | either | yes |  | Add one answer: body {value, label, parentValue?, isExclusive?, describeLabel?, countries?, sortOrder?, reason}; a retired answer with the same value and wording comes back. Answers {id, before: null, after}; 409 duplicate when it is already there |
| PUT | `/api/v1/admin/questions/{name}/options/{id}` | either | yes |  | Change one answer: body {label?, parentValue?, isExclusive?, describeLabel?, countries?, sortOrder?, reason}. The value never changes (members’ answers keep it). Answers {id, before, after} |
| POST | `/api/v1/admin/questions/{name}/options/{id}/retire` | either | yes |  | Retire one answer: body {reason}. It is hidden from members, never deleted, and members’ answers keep it. Answers {id, before, after} |

## `admin.ratings` Member ratings

Members rate the panel (1 to 5 stars and a few words) from the About section of its site. A rating waits until an admin approves it in MADP; only approved ratings show on the site. An admin can also take an approved rating down again, always with a reason.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/ratings` | either |  | yes | Member ratings, newest first, one page at a time: {total, page, pageSize, counts {pending, approved, rejected}, average (approved only, or null), items [{id, member {id, name, email (masked), segment, country}, rating (1-5), message, status, createdAt, decidedAt, decidedBy, reason}]} |
| GET | `/api/v1/admin/ratings/{id}` | either |  | yes | One rating: the list item |
| POST | `/api/v1/admin/ratings/{id}/decision` | either | yes | yes | Approve (show on the site) or reject (hide): body {decision: approve|reject, reason}. An approved rating can be rejected later and the other way round; the same decision twice answers 409 bad_transition. Answers {id, member, before {status}, after {status}} |

## `admin.reminders` Auto reminders and channels

Rule-based reminders and the WhatsApp and SMS provider settings.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/reminders` | either |  |  | Reminder rules |
| PUT | `/api/v1/admin/reminders` | either | yes |  | Change reminder rules |
| POST | `/api/v1/admin/reminders/preview` | either | yes |  | Who would get a reminder now (nothing sent) |
| GET | `/api/v1/admin/channels` | either |  |  | WhatsApp and SMS providers (secrets never returned) |
| PUT | `/api/v1/admin/channels/{channel}` | either | yes |  | Set a provider |
| POST | `/api/v1/admin/channels/{channel}/check` | either | yes |  | Check a provider |
| POST | `/api/v1/admin/channels/{channel}/remove` | either | yes |  | Remove a provider |

## `admin.reports` Reports

Aggregate counts per brand. No personal data.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/reports/{name}` | either |  |  | One aggregate report |

## `admin.rewards` Rewards and redemptions

Reward catalogue and the redemption queue.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/rewards/catalogue` | either |  | yes | Reward catalogue |
| POST | `/api/v1/admin/rewards/catalogue` | either | yes | yes | Add a reward |
| PUT | `/api/v1/admin/rewards/catalogue/{key}` | either | yes | yes | Change a reward |
| GET | `/api/v1/admin/redemptions` | either |  | yes | Redemption queue |
| GET | `/api/v1/admin/redemptions/{id}` | either |  | yes | One redemption |
| POST | `/api/v1/admin/redemptions/{id}/decision` | either | yes | yes | Approve or reject with a reason |

## `admin.segments` Segments

Panel segments such as consumer, B2B, teens, HCP.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/segments` | either |  |  | Segments of the brand |
| PUT | `/api/v1/admin/segments/{name}` | either | yes |  | Change a segment |

## `admin.social_follows` Social follow verification

Members send their handle and a screenshot to show they follow the panel on social media. MADP lists the requests, shows the screenshot and approves or rejects each with a reason; approving credits the points once.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/social-follows` | either |  | yes | Social follow requests, one page at a time (pending oldest first, others newest first): {total, page, pageSize, counts {pending, approved, rejected}, platforms, items [{id, member {id, name, email (masked)}, platform, handle, status, points, hasScreenshot, createdAt, decidedAt, decidedBy, reason}]} |
| GET | `/api/v1/admin/social-follows/{id}` | either |  | yes | One request with its screenshot: the list item plus {screenshot: {contentType, data (base64)} or null} |
| POST | `/api/v1/admin/social-follows/{id}/decision` | either | yes | yes | Approve or reject: body {decision: approve|reject, reason}. Approving credits the points once; an approved request is final. Answers {id, member, before {status}, after {status}, points, credited} |

## `admin.social_rewards` Social Media Rewards

Members send the link or a screenshot of a post, reel, video, story, follow or share about the panel. MADP switches each activity on per segment and sets its points, reviews every submission, and releases the points after the waiting days with its own transaction id. The panel credits its points ledger once per transaction id.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/social-rewards/settings` | either |  | yes | The settings and totals: {live, activities [{key (video|post|story|subscribe|follow|share), on [categories], points, keepHours, perMonth}], accounts [{platform, url}], tag, waitDays, teensConfirmed, popup {on [categories], title, message, button, laterDays, maxShown}, segments [{category, teen, saw, opened, later (members)}], counts (submissions per status), points {waiting, credited}, platforms, updatedBy, updatedAt, reason}. Not live until MADP switches it on |
| PUT | `/api/v1/admin/social-rewards/settings` | either | yes | yes | Save everything: body {live, activities (all six), accounts, tag, waitDays (1-30), teensConfirmed, popup, reason}. Teen segments answer 400 `teens_not_confirmed` unless teensConfirmed is true. Answers the same shape as GET |
| GET | `/api/v1/admin/social-rewards` | either |  | yes | Submissions, newest first, one page at a time: {total, page, pageSize, counts (per status), items [{id, member {id, name, email (masked), segment}, activity, platform, url, linkKey, handle, handleKey, comment, hasScreenshot, shotHash, status (submitted|under_verification|approved|reward_processing|credited|rejected|resubmit), points, finalPoints, transactionId, submittedAt, keepUntil, dueAt, decidedAt, decidedBy, reason, creditedAt, log}]}. status is all, waiting (submitted and under_verification) or a comma-separated list; due=1 gives those whose waiting days are over, oldest first |
| GET | `/api/v1/admin/social-rewards/{id}` | either |  | yes | One submission: the list item plus {memberCounts (the member's other submissions per status), screenshot: {contentType, data (base64)} or null} |
| POST | `/api/v1/admin/social-rewards/{id}/status` | either | yes | yes | Move one submission: body {action, reason, points?, transactionId?}. check (submitted to under_verification, no reason needed), approve (needs points and transactionId), reject, resubmit (the member corrects it; both reasons are shown to the member), recheck (approved back to under_verification) and credit (points and transactionId as approved; only once dueAt has passed; adds the points once per transactionId, and is safe to send again). Answers {id, member, before {status}, after {status}, points, transactionId, credited} |

## `admin.students` Student questions, run from MADP

An adult member whose employment status is Student is asked about studies and career plans inside the Education profile, and not about work or personal income. MADP turns this on and off, switches single questions, changes their wording, and decides what members typed under Other: it joins the list, is merged with a listed answer, or stays out. Off until MADP turns it on. MADP sees typed texts with a count, never who wrote them.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/students` | either |  |  | The student questions of this panel: {enabled, students (members whose employment status is Student), changedAt, changedBy, questions [{name, page, emoji, label, defaultLabel, type, required, on, other (offers Other), max, needs (the question above it, or null), perCountry, options}], added [{question, scope, label, at, by}], hiddenWork (how many work questions students are not asked)} |
| PUT | `/api/v1/admin/students` | either | yes |  | Body {enabled?, off?: [question names], labels?: {question: wording}}; `off` and `labels` replace the saved ones. Answers the same as GET. While `enabled` is false every member is asked exactly as before |
| GET | `/api/v1/admin/students/typed` | either |  |  | What members typed under Other and nobody decided on yet: {total, items [{question, label, scope (the country, level, field, branch ... whose list it would join, or ""), text, members, countries {code: number}}]}, most members first. Never who wrote it |
| POST | `/api/v1/admin/students/typed` | either | yes |  | Body {question, scope, text, action: add|merge|remove|drop, label?, to?}: add puts the text (or the corrected `label`) into that list and gives it to the members who typed it; merge gives them the listed answer `to`; remove keeps it out of list and queue; drop takes back an earlier add. Answers {members, answer} |
| GET | `/api/v1/admin/students/list` | either |  |  | The answers of one list that a typed text can be merged into: {total, items [text]}, at most 50 |

## `admin.support.actions` Support auto-fixes

The automated support engine asks the panel to do an approved fix (resend a voucher, send a reset link, credit points within limits), each with an idempotency key.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| POST | `/api/v1/admin/support/actions` | either | yes |  | Run an approved support action: body {action_code, member_id, ref, value, reason, ticket_no, idempotency_key} |

## `admin.support.link` Support help desk link

MADP tells the panel, over the same token, where its Ticket API is, which panel code to sign as and the key to sign with, so the panel server needs no MADP address or ticket key in its environment. MADP checks it every few minutes and sends it again when anything differs.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/support/link` | either |  |  | Where the member help desk sends tickets: {linked, source (madp|env|null), madp_url, panel_code, key_last4, linked_at}. Never the key |
| PUT | `/api/v1/admin/support/link` | either | yes |  | Link the member help desk to MADP: body {madp_url, panel_code, key}; answers like GET |

## `admin.support.status` Support member snapshot

The automated support engine reads one member’s points, threshold, profile completion and the chosen survey and redemption, to answer a ticket with the member’s real status.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/support/members/{id}/snapshot` | either |  | yes | Support snapshot of one member: points, threshold, profile, the chosen survey and redemption (masked contact) |

## `admin.surveys` Surveys

Surveys, feasibility, invitations, responses and reconciliation.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/surveys` | either |  | yes | Surveys |
| POST | `/api/v1/admin/surveys` | either | yes | yes | Add a survey |
| GET | `/api/v1/admin/surveys/{id}` | either |  | yes | One survey |
| PUT | `/api/v1/admin/surveys/{id}` | either | yes | yes | Change a survey |
| POST | `/api/v1/admin/surveys/{id}/status` | either | yes | yes | Open, pause or close a survey |
| POST | `/api/v1/admin/surveys/{id}/feasibility` | either | yes | yes | How many members fit |
| POST | `/api/v1/admin/surveys/{id}/invite` | either | yes | yes | Invite members (dry run first) |
| GET | `/api/v1/admin/surveys/{id}/responses` | either |  | yes | Responses of a survey |
| POST | `/api/v1/admin/surveys/{id}/reconcile` | either | yes | yes | Reconcile completes with the client list |

## `admin.switches` Feature switches

Feature on/off per brand, segment and country.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/switches` | either |  |  | Feature switches with their rules |
| PUT | `/api/v1/admin/switches/{key}` | either | yes |  | Set a switch rule with a reason |

## `admin.teens` Teens and guardians

Teen registrations, guardian links, turning 18.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/teens` | either |  | yes | Teen members |
| GET | `/api/v1/admin/teens/{id}` | either |  | yes | One teen with guardian status |
| POST | `/api/v1/admin/teens/{id}/revoke-links` | either | yes | yes | Revoke guardian links |
| POST | `/api/v1/admin/teens/{id}/graduate` | either | yes | yes | Move a member who turned 18 to adult terms |
| POST | `/api/v1/admin/teens/{id}/close` | either | yes | yes | Close when adult terms were not accepted in time |
| GET | `/api/v1/admin/teens/registrations` | either |  | yes | Teen registration pipeline |
| POST | `/api/v1/admin/teens/registrations/{id}/{action}` | either | yes | yes | Approve, cancel, renew or remind (fresh guardian link by e-mail) a registration |

## `admin.teens.guardian_address` Change a teen's guardian e-mail

When a teen typed the parent's or guardian's e-mail wrong, an admin changes it from MADP with a reason, while the registration still waits for the guardian's first answer. The old link stops working and a fresh invitation goes to the new address while the panel's console e-mail switch is on.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| PUT | `/api/v1/admin/teens/registrations/{id}/guardian-email` | either | yes | yes | Change the guardian's e-mail while the registration waits for the guardian's first answer: body {email, reason, ticket_no?}; answers {id, reference, status, before {email}, after {email} (masked), linkSent, linkReason} |

## `admin.teens.parents` The parents of teens who may take surveys

One row per teen of 13 to 17 whose parent or guardian has an active permission: who the parent is and which teen is theirs. A parent who declined, withdrew or never answered is never listed. Being listed is not a yes to surveys of their own: MADP asks the parent for that first.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/teens/parents` | either |  | yes | One row per teen of 13 to 17 with an active permission: {total, page, pageSize, items [{teenId, relation (mother|father|guardian|other or null), firstName, lastName, email (in full), memberId (the parent’s own member account, or null), country, timezone, permissionAt, surveys (since 1.25.0: the parent’s own answer on the consent page about surveys for themselves, {answer yes|no, at}, or null when they left it open)}]}. Nobody who declined, withdrew or never answered |

## `admin.tickets` Support tickets

Ticket desk with replies and notes.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/tickets` | either |  | yes | Ticket desk |
| GET | `/api/v1/admin/tickets/{id}` | either |  | yes | One ticket |
| PUT | `/api/v1/admin/tickets/{id}` | either | yes | yes | Change a ticket |
| POST | `/api/v1/admin/tickets/{id}/reply` | either | yes | yes | Reply or add an internal note |
| POST | `/api/v1/admin/tickets/{id}/status` | either | yes | yes | Change ticket status |

## `admin.token` Token lifetime and renew

Shows when the token MADP calls with ends, and renews it with the lifetime the owner picks (days or never).

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/token` | either |  |  | The token MADP calls with: kind, issue date and expiry. Never the token itself |
| POST | `/api/v1/admin/token/renew` | either | yes |  | Renew the token MADP calls with: body {lifetimeDays (1-3650, or null for never), label?, previousEndsInMinutes?} |

## `admin.trash` Archive of console content

Delete audiences, surveys, messages, help articles, rewards, offers, draws, tasks and stories; restore them within 30 days or remove them for good.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/trash` | either |  |  | Deleted console content, newest first |
| POST | `/api/v1/admin/trash/{kind}/{id}/delete` | either | yes |  | Delete (soft) an audience, survey, message, help article, reward, offer, draw, task or story |
| POST | `/api/v1/admin/trash/{kind}/{id}/restore` | either | yes |  | Restore deleted content within 30 days |
| POST | `/api/v1/admin/trash/{kind}/{id}/purge` | either | yes |  | Remove deleted content for good (second admin) |

## `answers.read` One member’s answers

A full answer import for named members.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/user/{id}/profile` | bearer |  | yes | One member’s answers keyed by question name |

## `changes.answers` Answer changes feed (core)

Automatic sync: answers changed since the last run.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/changes/answers` | bearer |  | yes | Answers changed since a cursor |

## `changes.deletions` Deletions feed (core)

Deleted members and reset answers, so MADP deletes them too.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/changes/deletions` | bearer |  | yes | Tombstones of deleted members and reset answers |

## `changes.members` Member changes feed (core)

Automatic sync: members changed since the last run.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/changes/members` | bearer |  | yes | Members changed since a cursor, including deactivated and soft-deleted |

## `changes.responses` Survey response changes feed

Survey outcomes for the loyalty mirror and survey reports.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/changes/responses` | bearer |  | yes | Survey responses changed since a cursor (no telemetry) |

## `changes.rewards` Reward changes feed

Points rows for MADP’s read-only loyalty mirror.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/changes/rewards` | bearer |  | yes | Reward rows changed since a cursor (no free-text remarks) |

## `contract.discovery` Contract discovery (core)

Tells MADP which contract version the panel speaks and which capabilities it offers.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/contract` | either |  |  | Contract version, brands and capabilities of this panel |

## `members.read` Member list (full import)

A full member import. Optional when the changes feeds are served.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/user` | bearer |  | yes | All members (admin token only). Full import |

## `options.read` Answer options (core)

The options of each question, for value mapping.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/option/{question}` | bearer |  |  | Options of one question |

## `questionnaires.read` Profile questionnaires (core)

Which questions belong to which profile, page by page.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/profile` | bearer |  |  | Profile questionnaires with their pages of question names |

## `questions.read` Question list (core)

The profile questions, so MADP can map them to its attribute registry.

| Method | Path | Auth | Writes | Personal | What it does |
|---|---|---|---|---|---|
| GET | `/api/v1/question` | bearer |  |  | All profile questions |
