# Sending control: live e-mail from MADP

MADP's own mailers (lifecycle automations, campaigns, one-off mails by hand, test mails) can now reach members by
e-mail, through the SMTP server set in **Support settings**. The owner decides, in the console, when anything goes
out. Screen: **Engagement → Sending control** (`/communications/sending`).

## The switches (all start off)

| Switch | Where | Who | What it does |
| --- | --- | --- | --- |
| Master | Sending control | Super Admin (`switches.flip`) | Off: nothing goes to any member. |
| Brand (T2O, MFR, MHO, any later panel) | Sending control | Super Admin | Off: nothing goes to that brand's members. Daily limit (default 500 mails in 24 hours). |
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
- `MailWorker` hands due rows to SMTP every 15 seconds and runs live automations every hour, each under a Postgres
  advisory lock (one replica at a time). Failed mails retry after 1, 5, 15, 60 and 240 minutes, then `failed`.
- Each mail has `List-Unsubscribe` and one-click headers. The link (`/api/v1/mail/unsubscribe?t=...`, signed with a
  key derived from `PII_HASH_KEY`) asks first; the button records an e-mail opt-out for that brand in MADP and
  cancels waiting mails. The panel itself is not told (no panel change).
- The From address is the brand's Support settings sender, else Brands & settings `support_email`. The SMTP login
  must be allowed to send as each brand's address.

## Safe order to switch on

1. Check SMTP (Support settings → Test login) and add your own address to the test list. Send a test mail per brand.
2. Dry-run the automations and campaigns you want; read the counts and reasons.
3. Master on, one brand on, daily limit low (for example 50). Switch on one automation, or send one campaign.
4. Watch Queue and log. Then raise the limit and add the other brands.
5. Anything wrong: Stop all.
