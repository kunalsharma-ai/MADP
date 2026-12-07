# Editing a member's details from MADP

Kunal, 2026-12-07: when a member asks (in a support ticket or otherwise) to change their phone, name or other
details, the change is made from MADP, not from a panel's own screens.

## Where

- **Members → a member → Edit details.** Fill only what changes, give a reason and, if there is one, the ticket
  number, then Save changes.
- **Auto support → a ticket → Change member details.** Picks the ticket's panel and opens the member page with the
  form open and the ticket number filled in. It is the main button on "Change e-mail or mobile number" (intent A2)
  tickets.

## What can be changed

| Field | Route (Panel API Contract) | Who |
| --- | --- | --- |
| First, middle, last name, gender, timezone | `PUT /api/v1/admin/members/{id}` (`admin.members`, every contract version) | `members.edit` |
| E-mail, phone, date of birth, address | `PUT /api/v1/admin/members/{id}/contact` (`admin.members.contact`, contract 1.9.0) | `members.edit` and `pii.view` |

Every save needs a reason and is written to the audit log (`members.edit`, `members.contact.edit`) with masked old
and new values, the changed fields and the ticket number. Teen records also need `teen.read`. There is no four-eyes
step: Super Admins and Brand Admins hold both permissions; Panel Managers can change the name but not contact
details; Support Agents can't edit.

## What the panel checks (T2O, MFR, MHO `app/admin/members.js` `updateContact`)

- E-mail: a valid address; refused with 409 `email_in_use` when another member of the same brand has it. A changed
  e-mail is set to `unverified`; the member still signs in with it and their password.
- Phone: parsed with the country code and stored as E.164 (+919876543210); refused with 409 `phone_in_use` when
  another member of the brand has it. An empty value removes the phone. A changed phone is set to `unverified`.
- Date of birth: `YYYY-MM-DD`, age 13 to 120; refused with 409 `dob_changes_age_group` when it would move the member
  across 18 (that goes through the teen path).
- Address: house, street, city, state, country, PIN/ZIP; changes the member's first (main) address, only the parts
  given.
- The answer carries masked values only (e-mail and phone masked, birth year, city and country).

A panel build without contract 1.9.0 answers 501 before anything is sent; the form says the panel needs its new
image. After the new panel images run, press **Check contract** on Panel connections.
