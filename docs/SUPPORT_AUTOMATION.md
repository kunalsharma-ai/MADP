# Automated support tickets

The MADP side of Kunal's "MADP Automated Support Ticket System — Build Specification" (2 Dec 2026). Members raise
tickets on their panel's Help page; MADP answers most of them in seconds from the member's own data with fixed,
documented rules (no AI), and sends the rest to a person in the console. All three panels (T2O, MFR, MHO) are equal:
every intent, rule, template, switch and screen works per panel.

Code: `apps/api/src/support/` (engine in `engine/`, starter bank in `bank/default-bank.ts`), contracts in
`packages/contracts/src/support.ts`, console screens under **Automated support** (`apps/admin/src/app/(app)/auto-support/`).
Tests: `apps/api/src/support/engine/engine.test.ts` (130 unit tests, 109 rule fixtures covering every bank rule) and
`apps/api/test/support.test.ts` (end to end on DEMO panels).

## How a ticket flows

1. The panel's backend sends the ticket to MADP (signed call, below). MADP gives it a number such as
   `T2O-2612-00451` and queues it. A second ticket from the same member in the same category within 24 h joins the open
   one instead.
2. The worker (a Postgres job queue in the API process; several API replicas never run a job twice) runs the engine:
   - automation switches (global, panel, intent, ticket), then sensitive words (always to a person, priority 1);
   - intent: the form's category wins; free text is scored by keywords after synonyms and spelling fixes (6 points and
     a 2-point lead for a match, 3 to 6 asks the member to pick from a menu);
   - the member's data from the panel's **status route**, then the intent's rules in order (first match wins), with the
     trace saved for the agent;
   - an optional automatic fix through the panel's **action route**, inside the limits, with an idempotency key;
   - the reply, from a template with two or more versions, filled from the data (a reply with a missing value is never
     sent: the ticket goes to a person instead).
3. The member sees the reply in My Tickets (and by e-mail once SMTP is switched on), and answers "Did this solve it?".
   Two "No" answers, a follow-up with new information, a reopen, or any failure hand the ticket to a person with a polite
   acknowledgement and a reply-by time (working hours, IST).
4. Agents work in **Support inbox**: take over (automation stops on that ticket at once), reply with placeholders,
   notes, hand back, drafts under approval mode, and "Turn into rule" suggestions a lead approves.

Background schedules: e-mail outbox (10 s), reply-by-e-mail inbox (1 min), timed pauses (1 min), panel health and
incident alerts (1 min), reply-time watch (5 min), reminders and auto-close (15 min), daily metrics (00:30 IST), weekly
unmatched report (Monday 09:00 IST), retention (24-month anonymising) every 6 h.

## Panel integration guide (what each panel must build)

Nothing here is deployed or changed in the panel repositories without Kunal's go-ahead.

### A. Two optional Panel API Contract routes (contract 1.6.0)

Signed exactly like every other admin route (`x-madp-*` headers, see `docs/PANEL_API_CONTRACT.md`). A panel declares
them in `GET /api/v1/admin/capabilities`; until it does, MADP answers that panel's tickets with the acknowledgement and
sends them to a person (no guessing).

| Capability | Route | What it returns / does |
|---|---|---|
| `admin.support.status` | `GET /api/v1/admin/support/members/{id}/snapshot?survey_ref=&redemption_ref=` | The member snapshot of `SupportSnapshot` (`packages/contracts/src/support.ts`): account status, fraud flag, points balance and threshold, the survey and redemption named by the refs, last 90 days of ledger, profile bonus, referral, HCP verification, reward options. Masked contact details only. 3 s budget. |
| `admin.support.actions` | `POST /api/v1/admin/support/actions` | One action from the approved list (`RESEND_VOUCHER`, `REOPEN_REDEMPTION`, `CREDIT_POINTS`, `CREDIT_BONUS`, `SEND_RESET_LINK`, `SEND_CHANGE_CONTACT_LINK`, `RESEND_OTP`, `SEND_FRESH_SURVEY_LINK`, `UNSUBSCRIBE_EMAILS`) with `idempotency_key`: a repeat returns the first result. 5 s budget. |

### B. One token for everything: the help desk link (contract 1.8.0)

Kunal's rule (2026-12-05): MADP and a panel talk in one way only, through the panel connection token saved on Panel
connections. So the panel server needs **no** `MADP_SUPPORT_*` environment values and nobody copies a ticket key:

| Capability | Route | What it does |
|---|---|---|
| `admin.support.link` | `GET /api/v1/admin/support/link` | `{linked, source: "madp"\|"env"\|null, madp_url, panel_code, key_last4, linked_at}`, never the key |
| | `PUT /api/v1/admin/support/link` with `{madp_url, panel_code, key}` | The panel keeps MADP's address, its code in MADP and the key, per brand |

`SupportLinker` (`apps/api/src/support/support-link.ts`) runs in the support worker every 5 minutes for every live
panel: it makes the panel's ticket key when there is none (or keeps the one that exists, so a panel still on the old
`.env` key agrees), asks the panel what it has, and sends the link only when something differs. `madp_url` is MADP's
own address (`ADMIN_ORIGIN`; the gateway sends `/api/` to the API). Every push is audited as
`support.intake_link.push`. Support settings → **Panel help desk** shows each panel in plain words (connected through
the panel token, waiting for the panel's new image, DEMO, or not connected with the reason), with **Check now** and
**New key** (a new key goes to the panel over the token at once; it is shown only for a panel on an older image).

At deploy: deploy the panel's new image, press **Check contract** on Panel connections, and within 5 minutes (or press
Check now) the panel is connected. Panels that already have `MADP_SUPPORT_URL/KEY/PANEL` in their environment keep
working the whole time; once linked the link wins and those lines can be deleted.

### C. Ticket pages on the panel site, calling MADP's Ticket API

The member's browser never calls MADP. The panel's own backend calls these MADP routes, signed with the panel's
**ticket key**, which it got from MADP over the token (section B):

Headers: `x-madp-origin: <panel code>`, `x-madp-actor: panel`, `x-madp-timestamp`, `x-madp-nonce` (32–64 hex, once),
`x-madp-signature` = hex HMAC-SHA256 over the same canonical string as the contract (`signedHeaders()` in
`@madp/panel-contract`), with the path including `/api/v1/support/intake/...` and the query.

| Route | Use |
|---|---|
| `POST /api/v1/support/intake/tickets` (+ `Idempotency-Key`) | Raise a ticket: member id, e-mail, first name, language, category, sub-category, survey/redemption ref, message (1,000 chars), one screenshot (JPG/PNG/WebP, 2 MB, base64), honeypot `website`. |
| `GET /api/v1/support/intake/members/{member}/tickets` | My Tickets list (status labels members understand, unread counts). |
| `GET /api/v1/support/intake/members/{member}/unread` | Badge count. |
| `GET /api/v1/support/intake/tickets/{no}?member_id=` | One ticket's thread, `show_feedback`, `clarify_options`, `can_reopen`. |
| `POST /api/v1/support/intake/tickets/{no}/messages` | Member reply (reopens a solved ticket within 7 days; later `409 CLOSED`). |
| `POST /api/v1/support/intake/tickets/{no}/feedback` | `{ solved: true \| false }`. |
| `POST /api/v1/support/intake/tickets/{no}/clarify` | The member's pick from the menu (`intent_code` or `OTHER` + `about`, `recent`). |
| `GET /api/v1/support/intake/tickets/{no}/attachments/{id}?member_id=` | The member's own screenshot. |
| `GET /api/v1/support/intake/topics?language=` | Topic tiles and sub-categories for the form. |
| `GET /api/v1/support/intake/faq?q=&language=&topic=`, `POST …/faq/{id}/view`, `POST …/faq/{id}/feedback` | Help Centre search before the form, and "Did this help?". |

Errors: `{ error, message, fields? }` with 401 (signature), 404 (not this member's ticket), 409 (replayed call or closed
ticket), 422 (validation), 429 (5 tickets per member per day).

### D. Reply by e-mail (optional)

Each panel's support inbox (IMAP) can be connected in Support settings. Replies are matched by `support+TICKET@`,
`In-Reply-To` or the ticket number in the subject, and accepted only from the ticket's own member address.

### Change e-mail or mobile number (intent A2)

None of the three panels can send a "change contact" link (`SEND_CHANGE_CONTACT_LINK` answers not supported), so an A2
ticket goes to a person. The ticket page has a **Change member details** button: it opens the member page with the
Edit details form and the ticket number, and the admin changes the e-mail, phone, date of birth or address from MADP
(contract 1.9.0, `admin.members.contact`; see [MEMBER_DETAILS_EDIT.md](MEMBER_DETAILS_EDIT.md)).

## Choices made where the spec left room (or clashed with MADP)

- **No new infrastructure**: a Postgres job queue and advisory locks instead of BullMQ/Redis; own strict template
  engine instead of Handlebars; own Levenshtein.
- **Signing**: the panel → MADP calls reuse the Panel API Contract's signing (with single-use nonces) instead of the
  spec's single `X-Signature` header, so panels use one scheme both ways.
- **Routes**: `/api/v1/support/intake/*` (panels) and `/api/v1/support/desk|config/*` (console) instead of
  `/internal/support/v1`.
- **Audit**: the existing hash-chained audit log, plus `support_version` for history and one-click restore, instead of a
  separate support audit table.
- **E-mail** stays HELD until a Super Admin saves SMTP and ticks "Send e-mail to members" (that is the owner's
  go-ahead to e-mail members). DEMO tickets are never e-mailed. Since 9 Dec 2026 each panel can have its own SMTP
  (`support_setting` key `smtp.<panel>`, the shared one stays `smtp`): a panel with its own server uses only that one
  and its own switch. Member mails go out in the panel's branded layout (logo, signature, legal footer, privacy link),
  and marking a ticket solved posts a short "solved" message that is e-mailed the same way. Team alerts go from a
  panel's own server and address first. See docs/MAIL_SENDING.md for the Ticket desk's panel-ticket mails.
- **Agent soft lock**: while an agent has a ticket open, the engine waits (job deferred) instead of handing over.
- **Hindi**: no machine translation. Templates fall back to English until a native writer adds Hindi versions (the
  launch check lists them).
- **Assumptions to confirm with the content packs**: survey and redemption status words (packs 3 and 4), the point caps
  and daily totals (pack 6, finance sign-off recorded in the console), and the referral policy (R8 does not credit
  automatically until it is agreed).
- **Fixtures**: one or more per rule (109 in all) rather than three per rule.

## One flow for every panel: "Needs a person" (9 Dec 2026)

Kunal's target flow for T2O, MFR and MHO: automation answers what it can and those tickets stay in the **Support
inbox** (Resolved auto); anything it cannot solve, or where the member asks for the team, shows for a person.

- **Ticket desk → Needs a person** (the default view, per brand): the panel's own tickets that are not resolved, plus
  the Support inbox tickets automation handed over (`automation_mode = HUMAN`, not solved). Hand-overs are read from
  MADP first, so they show even when the panel's ticket API is down. "Open and reply" opens the ticket in the Support
  inbox screen, where `{{member_first_name}}` and the other fields are filled.
- **Support bell** (headset next to the bell, `GET /support/alerts`): per panel the admin holds `support.read` on,
  hand-overs (late ones marked), new tickets on the panel's Ticket desk (shared 2-minute cache, unknown when the panel
  does not answer) and today's automated tickets. Numbers, categories and the hand-over reason only, never the
  member's words. Chimes when the count goes up.
- **Alert rules**: two new metrics, "New support tickets" (in the last hour or day) and "Tickets waiting for a person"
  (right now), per panel, for admins with `support.read` there.
- **Alert mail to the team** (`team-alerts`, every 5 minutes): new tickets and hand-overs go to the alert e-mails in
  Support settings, only for brands whose **Sending control** master and brand switches are both on and only when
  SMTP is set. Ticket numbers, panel, category and reason only. Each ticket is looked at once (`team_alerted` tag,
  a starting mark on the first run), so switching sending on later does not mail old tickets.
- **Leftover placeholders are refused**: a member reply that still has `{name}`, `{oswald}` or a broken `{{ }}` after
  MADP fills it is refused with 422 (Support inbox reply and draft send, and the panel Ticket desk reply). The reply
  boxes show a red line and keep Send off until it is fixed. Internal notes are not checked.

Still open (Kunal's approval): T2O's new portal "Raise a query" must use the help desk for automation to run on T2O
(panel change), and a resolve e-mail to the member when MADP resolves a Ticket desk ticket (sends real mail).

## Roles

- `support.read` / `support.reply`: agents (existing permissions).
- `support.manage` (new, **Support Lead** role `support_lead`): rules, templates, intents, FAQ, ready replies,
  suggestions, topic switches, import.
- `support.automation` (new, Super Admin only): global and panel switches, approval mode, incident messages, limits,
  SMTP, inboxes and the panel help desk link (Check now, New key).
