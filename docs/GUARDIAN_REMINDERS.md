# Guardian reminders (teen registrations)

Kunal, 11 Dec 2026: 235 T2O teen registrations sat at "Waiting for guardian". This adds a rule-based (no AI) reminder
to the parent or guardian, built in MADP only. No panel change, nothing switched on.

Screen: **Panel → Teen registrations**, card "Guardian reminders", plus **Remind now (e-mail)** on ticked rows.

## What the panel allows (checked in the panel code, 11 Dec 2026)

| Panel | Admin `remind` action (contract) | Guardian page | Own reminder job |
| --- | --- | --- | --- |
| T2O | 501 by design (`admin/teens.js`: its own flow) | `/parent-consent/?user=<id>`: without a code it shows "Email me a new link", which calls `POST /api/v1/user/parent-link-renew/:id` and e-mails a fresh signed link to the address on file | `POST /api/v1/user/teen-reminders` with `TEEN_CRON_KEY` (2 days, then every 3, max 3, renew after 7). **Off** unless the env var is set and something calls it hourly. Expired = 0 on the live screen says it has never run. |
| MFR | Yes (fresh link by e-mail, only while its console e-mail switch is on) | — | `app/jobs/teen-reminders.js` / `POST /api/v1/teen/jobs/sweep` with `TEEN_JOB_KEY` |
| MHO | 501 | none found | none |

MADP never makes, sees or stores a guardian link: only the panel can sign one.

**Do not run both.** If devops ever sets T2O's `TEEN_CRON_KEY` (or MFR's job key) with a scheduler, switch MADP's
guardian reminders off for that brand, or guardians get two sets of reminders.

## How MADP reminds

- A panel that offers `remind` on a registration (its `actions`): MADP calls it; the panel sends its own e-mail.
- Otherwise, with a guardian page set (T2O by default): MADP queues its own branded mail (the panel's logo, colours and
  artwork, like the birthday and support mails) to the guardian address the panel lists. The button opens the panel's
  guardian page; one click there sends the fresh link. The mail names the teen by first name only.
- Otherwise: skipped ("no way").

The guardian is the only recipient, never the teen.

## Rules (defaults, editable)

- Reminder 1 once the request has waited **3 days**; reminder 2 (the last) **4 days later** (day 7) if nothing changed
  for 2 days; then never again. At most 2 per registration (unique per step).
- Only the steps picked (default "Waiting for guardian"; onboarding and consent can be added).
- Requests waiting over **60 days** are left alone. At most **50** per hourly run. One mail per guardian per run.
- A guardian who presses "Stop these reminders" (also the mail's List-Unsubscribe) gets none again for that brand
  (keyed e-mail hash only).
- Quiet hours are the brand's (Sending control), counted in the rule's time zone (default Asia/Kolkata).

## Who switches what (all off by default)

1. Edit rules (`teen.review`, with a reason): status "Waiting for a second admin", automation off.
2. A different admin approves (`communications.approve`). The editor cannot approve.
3. Super Admin switches it Live (`switches.flip`, reason). Switching off cancels waiting automatic mails.
4. Mails still wait for Sending control: master and brand switches, the brand's mail server, daily limit, 48-hour
   stale drop, Stop all. DEMO data is never e-mailed.

Dry run (button) shows who would get which reminder and why others are left out, with masked addresses only.
"Remind now (e-mail)" on ticked rows: dry run first, then a reason; ignores the day thresholds but keeps the 2-day gap,
the two-reminder limit and stops.

Audit: `teen.guardian_reminders.saved|approved|rejected|live|dry_run|run|send_now|stopped` (no e-mail addresses).
Tables: `guardian_reminder_setting`, `guardian_reminder_log`, `guardian_reminder_stop`; mails are `mail_outbox` rows
with `source = 'guardian'`.

## When a reminder does not go out (11 Dec 2026)

- MFR reminders go "· panel": MADP asks MFR's own Remind route, and **MFR sends the mail itself** through its own
  mail service. Since 17 Dec 2026 each such reminder is also written to Sending control → Queue and log as **sent by
  panel** (MFR accepted it) or **panel did not send** (MFR refused, with its reason). The same happens when an admin
  presses Remind or Renew on Teen registrations. These rows are a record only: MADP never sends, retries or cancels
  them, they do not count towards the brand's daily limit, and the master/brand switches do not apply to them.
  MHO and T2O have no `remind` route (501), so nothing is listed for them from the panel; T2O's reminders are MADP's
  own mails and already show as normal rows.
- MFR answers 409 `email_off` while its Feature switch `email_admin_actions` is off. MADP used to drop such an attempt
  silently and try again every hour. Now the attempt is kept as **failed with the panel's reason**, the card shows
  "Last reminder that did not go out" plus a "Recent reminders" list (by the panel / by e-mail, accepted / not sent),
  and the step is tried again in the next run. After one refusal, a run asks the panel no more.
- "Accepted by the panel" means MFR took the request. Whether MFR's own mail service delivered it is recorded only
  in MFR (the registration's `emails` log).
