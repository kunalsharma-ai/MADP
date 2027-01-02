# Sending control: live e-mail from MADP

MADP's own mailers (lifecycle automations, campaigns, one-off mails by hand, test mails) can now reach members by
e-mail, through the SMTP server set in **Support settings**. The owner decides, in the console, when anything goes
out. Screen: **Engagement → Sending control** (`/communications/sending`).

## The switches (all start off)

| Switch | Where | Who | What it does |
| --- | --- | --- | --- |
| Master | Sending control | Super Admin (`switches.flip`) | Off: nothing goes to any member. |
| Brand (T2O, MFR, MHO, any later panel) | Sending control | Super Admin | Off: nothing goes to that brand's members. Daily limit (default 500 mails in 24 hours). |
| Supply360 survey invites | Sending control | Super Admin | Off: MADP takes no survey invites from Supply360 and its waiting ones wait. The master and brand switches must be on too. |
| Automation | Lifecycle automations, on each automation | Super Admin | Off: dry runs only. On: it runs every hour while the brand and master are on. |
| Steps | the same row (tick boxes) | Super Admin | Untick a step to skip it; its waiting mails are cancelled. |
| Stop all | Sending control | `communications.approve` | Master off and every waiting mail cancelled, at once. |

Every change asks for a reason and goes to the audit log (`mail.*`, `automation.sending_updated`).

## What still applies to every member mail

- Consent: marketing kinds (re-engagement, birthday, festival, newsletter) only to members whose `email_marketing`
  consent is granted; onboarding kinds need `terms`; service mails need neither.
- Opt-outs (MADP's contact preferences and the unsubscribe link), bounces and complaints.
- Teens (minors) are never e-mailed, except service mails.
- Frequency caps per brand (default 2 a week, 6 a month) and quiet hours (default 21:00 to 08:00 in the member's
  time zone): the mail waits until quiet hours end.
- The brand's daily limit. A member mail more than 48 hours late is dropped, never sent stale.
- DEMO members are never e-mailed, whatever the switches say (the row is marked `skipped`).

## Sending by hand

- **Test mail**: any template version to an address on the test list. Works while sending is off. Subject starts
  with `[TEST]`.
- **One member**: brand, approved template, the member's registered e-mail, MADP member id or panel member id.
  "Check first" says whether it would go and why not; "Send" needs the master and brand switches on.
- **A segment or audience**: a campaign in the Engagement studio (segments and countries), approved by a second
  person. "Dry run" counts; "Send now" queues it for real.
- **An automation now**: "Send now" on the automation row runs it once for real; each member gets each step once.

## How it works

- `mail_outbox`: one row per mail, rendered when queued (brand logo and legal footer added, as in the preview). The
  member's timeline line (`communication_event`) moves from `queued` to `sent`, `failed` or `cancelled`.
- Queue and log (11 Dec 2026): pages of 25, 50 or 100 rows (`GET /communications/sending/queue?limit=&page=`
  returns `total`, `page`, `size`). Each row carries `why`, a plain-words reason for its status, built when the list is
  read from the row and the switches and daily limits right now (`apps/api/src/engagement/mail-reasons.ts`): a queued
  mail names the master or brand switch, the daily limit, a missing mail server, its planned time (quiet hours) or its
  next retry; a failed one explains the mail server's error; cancelled, stopped, dropped and skipped say who or what.
  Mail server errors are shown with addresses masked and passwords, tokens and AUTH payloads removed, and are stored
  that way from now on. Hover, tap or tab to a status badge to see it.
- `MailWorker` hands due rows to SMTP every 15 seconds and runs live automations every hour, each under a Postgres
  advisory lock (one replica at a time). Failed mails retry after 1, 5, 15, 60 and 240 minutes, then `failed`.
- Each mail has `List-Unsubscribe` and one-click headers. The link (`/api/v1/mail/unsubscribe?t=...`, signed with a
  key derived from `PII_HASH_KEY`) asks first; the button records an e-mail opt-out for that brand in MADP and
  cancels waiting mails. The panel itself is not told (no panel change).
- The From address is the brand's Support settings sender, else Brands & settings `support_email`.
- **A mail server per panel** (9 Dec 2026). Support settings → "E-mail server per panel" holds each brand's own SMTP
  (server, port, user, encrypted password, TLS, its own "Send e-mail to <brand> members" switch, Test login, test
  support mail). A brand with its own server sends only through it; with its switch off its mail waits, it never
  falls back. A brand without one uses the shared server ("Shared e-mail server (fallback)"). The same choice is used
  for support ticket mails, team alerts and these Sending control mails, so each brand's mail leaves from a login
  that is allowed to send as its address (the shared login answered `501 5.5.4 not allowed to send from this address`
  for the other brands).
- **Support mails** (`source = 'support'`, 9 Dec 2026): a Ticket desk reply to the member, or a panel ticket marked
  resolved/closed, queues the panel's branded support mail (logo, ticket number, the team's words, signature, legal
  footer, privacy link; `apps/api/src/support/support-mail-template.ts`). It waits here like every member mail: master
  and brand switches, daily limit, 48-hour stale drop, Stop all, never DEMO. Teens get none. It answers the member's
  own ticket, so it needs no marketing opt-in and has no unsubscribe link. When the panel says it already e-mailed the
  member (`emailSent`), MADP queues nothing.
  Since 10 Dec 2026 the support mail has each panel's own look from its mailer pack (like the birthday mailer): the
  pack's wordmark, a coloured hero card with the panel's artwork, the team's words in a speech bubble, a ticket card, a
  bulletproof button (VML for Outlook), the signature, the support address, legal footer and privacy link, plus a
  plain-text part. Colours and pictures per panel are in `SUPPORT_MAIL_THEMES`; pictures are served by the admin site
  (`/mailers/...`, `ADMIN_ORIGIN`). A panel added later gets MADP's indigo look without artwork. Mailer library →
  **Support mails** (`/communications/mailers/support`) shows every panel's reply and solved mail with sample words,
  read-only.
- **Survey invites** (`source = 'supply360'`, 24 Dec 2026): invitation, reminder or reinvite for a Supply360 project,
  in the panel's look with the member's own survey link (`apps/api/src/supply360/survey-mail.ts`). Terms consent, caps,
  quiet hours, the daily limit and the unsubscribe link apply; never teens or DEMO members. Supply360 decides who gets one; nobody chooses in MADP. Invites that can't go now
  are left out of a sending run, so a large batch never holds up other mails. Contract: `docs/API_CONTRACTS.md`.
- **Reply-To** (9 Dec 2026): every member mail (Sending control, test, support) carries a Reply-To of the brand's
  support address, so a member's Reply reaches T2O support@turn2opinion.com, MFR support@myfrequentrewards.com or MHO
  support@myhealthopinions.com even though From is the SMTP mailbox. Order: Support settings → Each panel →
  "Reply-to", else the brand's support address (Brands & settings), else the From address. A ticket mail on a panel
  with a "Reply-by-e-mail domain" keeps its `support+TICKET@domain` address. One rule: `apps/api/src/support/reply-to.ts`.

## Safe order to switch on

1. Save each brand's own mail server (Support settings → E-mail server per panel), Test login, and add your own
   address to the test list. Send a test mail and a test support mail per brand.
2. Dry-run the automations and campaigns you want; read the counts and reasons.
3. Master on, one brand on, daily limit low (for example 50). Switch on one automation, or send one campaign.
4. Watch Queue and log. Then raise the limit and add the other brands.
5. Anything wrong: Stop all.

## The question to parents (2 Jan 2027)

Panel → Parents asks parents and guardians whether they want surveys of their own. An admin ticks parents or filters by
panel, country and answer, checks who can be asked, and sends. Each parent is asked at most three times, seven days
apart, and never after a yes or a no; the three mails have their own words.

**Automation**, one switch per panel, off until a Super Admin turns it on (`mail_control` scope `parents:<panel>`): the
hourly run asks parents whose permission for the teen came after the switch went on and who left the question open. Its
options are the days before the first mail, how many mails, the gap and the countries. The master and brand switches, the
daily limit and quiet hours apply as for every other mail.

The mail names no points and no membership. Only after the parent's own yes does their page (and the surveys they get)
offer a free account, with a link to the panel's own sign-up page.
