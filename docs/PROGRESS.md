# Progress

## Students: questions, segment and Supply360 audience (2027-01-02)

Asked for by Kunal on 2 Jan 2027, prototype approved the same day. Contract 1.28.0 (`admin.students`), migration 0076 (rights
of the new section only). Needs turn2opinion#165, MFR#280, MHO#164. Not deployed, not tried live. Off on every panel until an
admin switches it on.

- A member whose employment status is **Student** gets 44 study, study life and career questions inside the Education profile
  and is no longer asked about work or personal income. Every other profile stays as it was.
- **Students** page: list with filters and download, **Questions** (switch per panel, each question on/off, its wording) and
  **Answers under Other** (add, merge, remove). An added answer joins only the list it was typed for, such as one country's.
- Students on the dashboard, on Audience > Segments and as "Students only" in Count people.
- Supply360: audience `students` and `student.*` attributes. They match only people who are students now. Adults' consent rules.
- Student answers are ordinary answers, also on MHO. Nobody is made a student automatically.

### Not done
- The first names of each country's list are well-known ones, not an official ranking, and the lists are not complete.
- Teens, B2B members and healthcare professionals are not asked these questions.

## What a member was sent: mail and survey preview (2027-01-02)

Asked for by Kunal on 2 Jan 2027. Contract 1.27.0 (`admin.members.outbox`), migration 0075. Not deployed, not tried live.

- **Preview** on Members, the member and panellist pages, Parents, Teens, Teens & surveys, Supply360 project members, and
  Queue and log. It lists every mail MADP sent and every mail the panel sent itself, and opens one at a time.
- For Supply360 surveys: the card in the panel's style, whether and when it reached the Surveys page, where it stands, its mails.
- Links, codes and addresses are taken out and nothing runs, so a look never acts for the member. Every look is audited. MHO
  mails need health access to open; teens and parents need teen access.
- Nothing is read until the button is pressed. Measured locally with 300,000 mails: the list 0.07 s, one mail 0.01 s.

### Not done
- Mails a panel sent before its update can't be shown, and a panel keeps the content of its mails for 180 days.
- The card is drawn by MADP, not a photo of the member's screen; whether the member opened the page is not known.

## SampConnect: terms and privacy (2027-01-01)

Asked for by Kunal on 1 Jan 2027. Needs the SampConnect build with the same change (its guide: `docs/legal-texts.md` there).
Not deployed.

- SampConnect → **Terms & privacy**: terms, Network offers, privacy policy and the words beside the sign-up box, in English and
  Hinglish, with a preview. Save a draft, publish it as the next version, look at older versions and bring one back.
- Kept in SampConnect; MADP saves none of it. SampConnect and SampTrek show the published words. Every change is in the audit log.
- Two admins can't overwrite each other: the older draft is refused.
- A section of its own in Users, "SampConnect terms and privacy": hidden in the ready-made roles until a Super Admin ticks it.

### Not done
- No lawyer has checked the first text.
- Panel members' own terms are not edited here. A new version does not ask people who already have an account.

## SampConnect: Language Universe (2026-12-31)

Asked for by Kunal on 31 Dec 2026, sample approved the same day. How it works: `docs/LANGUAGE_UNIVERSE.md`. Needs the
SampConnect build with Language Universe (migration 231). Not deployed.

- One entry in the SampConnect menu with seven tabs: courses, languages, lessons & words, checking, import & export, reports,
  history. Languages, courses and lessons are added there without a developer.
- Five sections in Users. A teacher can be given only the checking. They are hidden in the ready-made roles until a Super
  Admin ticks them.
- Two people look at everything: whoever approves an entry can't publish it.
- A panel can switch the section off alone (`language-universe` in SampConnect → Settings).
- Checked in a browser against a local SampConnect with DEMO admins, on a desktop and at phone size.

### Not done
- The prepared A1 courses (English, Hindi, French, Spanish) were written with the help of AI. No speaker has checked them.
  Kunal chose on 31 Dec to open them with the label Beta until then. A2 and the other languages are not written.
- No recording of a native speaker yet.

## SampConnect: ready-made messages (2026-12-30)

Asked for and approved by Kunal on 30 Dec 2026. Needs the SampConnect build with the same change (its guide:
`docs/ready-messages.md` there). Not deployed.

- SampConnect → Messages & support → **Ready-made messages**: the greetings of a connection request and the lines people pick in
  every chat, in 15 groups, English and Hindi. Search, filter by place, switch on or off, change, add, delete, and put a
  built-in message back as it was.
- Kept in SampConnect; MADP saves none of them. Every change is in the audit log.
- A section of its own in Users, "SampConnect ready-made messages": hidden in the ready-made roles until a Super Admin ticks it.
- With an older SampConnect the screen says that the new build is needed.
- Test: `apps/api/test/connect.test.ts`.

## SampConnect: one account per person, opened from one panel (2026-12-30)

Asked for by Kunal on 30 Dec 2026. Needs the SampConnect build with the same change. No change in T2O, MFR or MHO. Not deployed.

- SampConnect → Members & access → **One account each** (`/connect-duplicates`), a section of its own in Users: hidden in the
  ready-made roles until a Super Admin ticks it. Joining also needs the right for Identity review.
- **Which panel opens it**: the panel account that was made first (`source_created_at`; without it, the day it came into MADP).
  Closed, or SampConnect off there: the next one. An admin can pick another; it stays until changed (`connect_door`, who, when,
  why). The other panels get the member in `access.members.off` of the panel contract (1.21.0), so no button, bell or old link.
- **Same e-mail twice**: SampConnect finds the pairs. MADP sends keyed hashes of e-mails a panel confirmed, never an address and
  nothing of a teen. Compare, make one with a reason, undo for 30 days. Two persons of two panels become one in MADP first.
- **Same e-mail on two panels** is looked for again after every sync (`IdentityService.recheck`), for an e-mail confirmed or
  changed later and for two panels imported at the same moment. Joined by itself only when both confirmed it, nobody is a teen and
  they don't both have a SampConnect account; otherwise a match in Identity review. A rejected match stays rejected.
- Tests with DEMO data: `apps/api/test/connect.test.ts`.
- **Not done**: accounts on the same panel stay two members; nothing was joined on live data.

## Rewards & Benefits: what SampConnect points can be used for (2026-12-30)

Asked for and approved by Kunal on 30 Dec 2026. How it works: `docs/REWARDS_BENEFITS.md`. Needs the SampConnect build
with Rewards & Benefits (migration 200). Not deployed. Everything starts switched off.

- One entry in the SampConnect menu with five tabs: dashboard, vouchers and offers, scratch cards and wheels, requests
  and history, settings.
  Five sections in Users with their own rights; only Super Admins have them at first, brand admins may look.
- Stock counts itself: a reward without codes says “Out of stock”. Points held are compared with what there is to give.
- Requests that a safety check stopped wait for a yes; a no gives the points back.
- Downloads (Excel, CSV) go through the second admin like every other download.
- Tests: `apps/api/test/benefits.test.ts`, and the engine's in SampConnect `apps/api/test/benefits.test.ts`.

### Not done
- A supplier's API (codes come by CSV or paste until there is a business account with one).
- Scratch cards and wheels stay closed until a lawyer has said yes for each country; the terms are a draft.

## SampConnect: Link security (2026-12-30)

Asked for by Kunal on 30 Dec 2026 ("restrict dangerous links, not normal communication") and approved the same day. Needs the
SampConnect build with the same change (Sampledge-Connect#489). Not deployed.

- SampConnect → Safety → **Link security**: what waits for a decision, reported links, removed links, mistakes, links checked, day by
  day. Search by website or number. A record opens with the full address and a reference to the message, never its words.
- Decide: dangerous or safe, for one address or the whole website, always with a reason.
- Settings: checking, the warning, "Report link", what short, new, unreachable and download links do, how many days records
  are kept; trusted and blocked websites; how the free lists are doing.
- A section of its own in Users, "SampConnect link security": hidden in the ready-made roles until a Super Admin ticks it.
- Every change, every decision and every look at a full address is in the audit log.
- With an older SampConnect the screen says that the new build is needed.
- Test: `apps/api/test/connect.test.ts`.

## LIVE NOW in SampConnect (2026-12-30)

Asked for and approved by Kunal on 30 Dec 2026. Needs the SampConnect build with LIVE NOW (`docs/live-now.md` there); with an
older one the screen says so and saves nothing. The panels stay as they are. Not deployed.

- **SampConnect → LIVE NOW** (`/connect/live-now`, `PUT /connect/live-now`): the section on or off, who finds members who chose
  nothing (every adult, or only their connections), after how many unused minutes somebody leaves the list, and how many
  connection requests one member can send in an hour. Every change needs a reason and is in the log as `connect.live`.
- A member's own choice always wins, so nothing here can show somebody who hid themselves. Teens are never listed.
- The right `connect_live` is new: hidden in the ready-made roles until a Super Admin ticks it.
- Tests: `connect.test.ts` (saves only its own rules, older SampConnect, limits, log), `nav.test.ts`, `users-access.test.ts`.

## One menu section for all of SampConnect (2026-12-30)

Asked for and approved by Kunal on 30 Dec 2026. Only MADP changes; the panels and SampConnect stay as they are. Not deployed.

- **SampConnect** in the menu holds everything about it: Overview, Members & access, Messages & support, Community Posts, Daily News,
  Profiles & jobs, Rankings & games, Digital library, Safety, Settings & log, and Open SampConnect. It has the logo and
  colours of SampConnect and folds. Screens that belong together are tabs under the page title.
- `/connect` is a start page with a card for each part. The ten `?tab=` screens have addresses of their own
  (`/connect/people`, `/connect/jobs`, ...); old addresses lead to them with their filters. The other addresses did not change.
- Rights: each screen can be given by itself in Users (migration 0066 keeps what every admin had). Games, streaks and
  ranking boards have their own screen and route, `PUT /connect/games`, which can't change any other rule.
- Tests: `nav.test.ts` (nothing about SampConnect elsewhere in the menu), `users-access.test.ts`, `connect.test.ts`.

## SampConnect: career details on My Profile (2026-12-30)

Asked for and approved by Kunal on 30 Dec 2026. Needs the SampConnect build with the same change. Not deployed.

- **More of the basic profile goes to SampConnect**, from all three panels: job title, company, company website, department,
  industry, sector, job level, company size, healthcare profession, speciality, qualification, place of work, public or
  private, type of care and the work e-mail. Income, household and health answers still never go. MHO's "Your website" is the
  member's own site and stays out. Answers such as "Other" or "Not applicable" are left out.
- **Who sees it**: for accounts that are only business or healthcare professionals the career lines go with `open`, so
  SampConnect shows them to everyone until the member hides them. For everybody else, and for the work e-mail, nothing opens
  by itself.
- **Profiles tab**: switches for the new people filters (job title, department, sector, healthcare profession, speciality).
- T2O's and MFR's work e-mail is contact data: stored encrypted with the alternate e-mail, never in MongoDB. It arrives with
  a full import or a direct read of the answers, because the panels' changes feed leaves it out.
- Test: `apps/api/test/connect.test.ts`.

## SampConnect: switches for the rankings (2026-12-30)

Asked for and approved by Kunal on 30 Dec 2026. Needs the SampConnect build with the rankings (Sampledge-Connect#487). Not deployed.

- SampConnect → Settings: **Rankings** is a section like the others (for everybody or one segment), and each board, the
  country boards, the weekly leagues and the challenge of the day have a switch of their own. For every panel at once.
- With an older SampConnect a change of these is refused with the reason, never shown as saved.
- Every change is in the audit log with its reason. Test: `apps/api/test/connect.test.ts`.

## Digital Library Management: SampConnect's free e-books, run from MADP (2026-12-29)

How it works: `docs/DIGITAL_LIBRARY.md`.

### Completed and tested
- A menu group of its own, **Digital library**: dashboard, books, upload, genres and collections, languages, upload
  template, reported books, history.
- One upload template with every language and genre; which fields are mandatory is set in MADP. EPUB, PDF, HTML, comics
  (CBZ, ZIP or pictures) and covers; one book, many files, a spreadsheet, or files for books already there.
- Drafts, approval, publishing now or later, unpublish, archive, remove; for one book or up to 200. A file or title that
  is there already, a missing licence and an empty mandatory field are caught first.
- Six sections in Users: who may upload, edit, publish, remove, make categories, manage languages and the template,
  answer reports. Only Super Admins have them at first; brand admins may look.
- Every change is audited in MADP and in the library's history.
- Tests: `apps/api/test/library.test.ts`, `packages/contracts/src/library.test.ts`,
  `apps/admin/src/lib/library-files.test.ts`. Checked in a browser against a local SampConnect with DEMO files on a
  desktop and a phone.

### Not done
- Not deployed. It needs the SampConnect build with the digital library; with an older one the screens say so.

## SampConnect: basic profile, attributes, badges and Jobs (2026-12-29)

Asked for and approved by Kunal on 29 Dec 2026. Needs the SampConnect build with the same change. Not deployed.

- **Basic profile**: the answers of a panel's basic profile go to SampConnect for members who joined, only those. The member
  alone sees them until they open a line. Survey and health answers never go.
- **Profiles tab**: switches for badges, own words and title checks; the Network's tabs and filters; the lists of attributes and
  badges; titles to check.
- **Jobs tab**: the switches and limits, which new jobs are checked first, what a job can be, the list of jobs (open, to check, reported, closed, taken down), put online, feature, take down and bring back
  with a reason, and the companies with their verified tick. MADP sees how many applied, never who or what they wrote.
- Every change is in the audit log with its reason. Tests: `apps/api/test/connect.test.ts`; the tabs were checked in a browser against
  a local SampConnect with DEMO data.

## Users section: rights per section and action, invitations by e-mail (2026-12-29)

How it works: `docs/USERS_AND_RIGHTS.md`.

### Completed and tested
- **Governance → Users** replaces Admins & roles (`/admins` leads there): add, edit, suspend, restore, reset the
  password, delete; search, filters by role, panel and status; what each user opens; the Roles tab with new, edit, copy
  and delete.
- Rights for each of the 77 sections: view, create, edit, delete, manage, download, plus lock and hide. A role gives
  them; they can be chosen for one user. The API checks them on every route. `section-routes.test.ts` fails for a route
  nobody mapped.
- Six ready roles (Operations, T2O, MHO, MFR and Reporting Manager, Standard Member) besides the earlier ones, which
  work as before.
- Only the Primary Super Admin makes, changes or deletes Super Admins, and can limit them. Nobody can change the Primary.
- A new user gets an e-mail with a set-password link: one use, 48 hours, kept only as a hash. It needs the mail server
  of Support settings; without one the console says so, and the link can be sent again.
- Audited: creation, invitation, role and right changes, suspension, restore, reset, deletion, and every refusal.
- Tests: `apps/api/test/users-access.test.ts`. Checked in a browser with DEMO data and a local mail sink: every section
  opened alone (view only and full) on all three panels without a refused request, ten kinds of user on every screen,
  the invitation from mail to first screen, and the Users screens at 360, 820 and 1360 pixels.

### Not done
- Not deployed. No real invitation has been sent.

## MADP logo, loader, welcome intro with music, and colour themes (2026-12-29)

### Completed and tested
- An animated MADP logo on every screen, the browser tab and the sign-in page. It is also the loading screen for pages,
  and a small "Working…" sign appears when an action takes longer than 0.4 seconds.
- A half-minute intro at an admin's first sign-in and a short "Welcome back" later. Both write out "Master Audience Data
  Platform" letter by letter, can be skipped, and can be replayed from My account. Reduced motion shows one still page.
- Its music is an original piece the browser plays from notes (`components/intro-music.ts`): no audio file, no licence.
  The Music button is remembered in that browser. After a page reload without a click, browsers hold sound back; it
  joins at the first click.
- A Look button in the header: light, dark or same as the device, 13 ready themes and one from the admin's own colour,
  saved on their account (`PUT /auth/look`). A special-day theme covers it on its day, with a button to turn that off.
- Checked in a browser with DEMO data on nine screens and nine themes on a desktop, and on a phone, without sideways
  scrolling. API test: `apps/api/test/admin-look.test.ts`.

### Not done
- Not deployed.

## Special-day themes on every dashboard (2026-12-28)

The owner wants every dashboard to dress itself for festivals, national days, UN days, professional and health days, run
from MADP, on and off by itself. How it works: `docs/SPECIAL_EVENTS.md`. Contract 1.19.0 adds `admin.event_themes`.

### Completed and tested
- `packages/event-themes`: 266 days with rules for every year, a design each, the choice between days that fall together,
  and the animation engine. Moon-based days are computed; `test/events.test.ts` checks them against published dates.
- MADP: a job every 5 minutes, holiday calendars once a day, the calendar sent to each panel when it changed, alerts, and
  **Panel → Special events** (calendar, preview of any day, force or pause, change or add an event). The console wears the
  themes too.
- T2O, MFR and MHO PRs: the server route, the member's country, the member's choice, and the theme on each dashboard.
- Second round, after the owner asked for the whole page to change and not one card: a background world, icon shapes and
  a style sheet per event for every section (bars, menu, cards, buttons, inputs, tables, loading and empty states).
  Checked in a browser with DEMO members: 96 views of the sections of all nine member dashboards on phone, tablet and
  desktop without sideways scrolling or a blocked click, and the console; after midnight the normal look came back exactly.
- Run together on one machine with DEMO members: the real MADP sent 115 events to the three real panel servers, and each
  member got their own days. Checked in a browser on simulated dates for all nine member dashboards, on desktop and
  phone, with reduced motion, and across midnight without a refresh.
- The five live Google holiday calendars were read on 2026-12-28: 266 dates checked, 40 of them corrected by a day or
  two (Holi 2027 to 22 March, Eid al-Fitr 2027 in the UAE to 10 March). If they can't be read, the computed dates stay.

### Not done
- Not deployed and not run against a live panel: new panel images first, then MADP, then Check contract on Panel
  connections.
- The words of the events are in English only.

## Social Media Rewards (2026-12-28)

Members of T2O, MFR and MHO post about the panel, send the link, and earn points. The owner approved building it in MADP
and all three panels with a safe start: posts, videos and stories on; follow, subscribe, like or share, and teens off.
Contract 1.18.0 adds `admin.social_rewards`.

### Completed and tested
- Panel → Social rewards (`/social-rewards`): switch the section on per panel, points, hours a post stays public and the
  monthly limit per activity, segments, official accounts, tag, days to the points, the launch pop-up's words and
  frequency; review with link and screenshot; approve, reject or ask to correct; duplicates across panels; totals and
  history.
- Every 5 minutes MADP looks at new links (YouTube, X and Meta's public endpoints; anything else goes to an admin) and
  pays approved posts whose waiting days are over. The days count from the submission. How long the content stays public
  is kept apart from the review status. Each credit carries one transaction id and is added once.
- An approval at or above the brand's four-eyes amount needs a second admin. A post that can't be confirmed on the day
  comes back for a last look instead of being paid.
- T2O, MFR and MHO PRs: the section, tracker, earned history, rules, dashboard banner and pop-up. The old follow card
  gives way to a link once the section is on for the member.
- `test/social-rewards.test.ts` here and 18 tests in each panel. Also run with the three real panel backends and sites
  on local demo data: pop-up, submit, duplicate refused, screenshot, approve, correct, reject, 300 points added once.

### Not done
- Not deployed and not run against a live panel: new panel images, then MADP (migration 0055), then Check contract on
  Panel connections, then Settings → live.
- The platform checks have not answered from a real server yet; the cloud workspace can't reach them. Until they do,
  every post is checked by an admin.
- Teens stay off until the guardian wording is approved.

## Celebration messages and the Withdraw error (2026-12-28)

The owner pressed Withdraw and got "This screen could not load", and wants festive messages to look festive when a
member opens them, on all three panels. Contract 1.17.0 adds `admin.messages.styles`.

### Completed and tested
- When the answer to a click never arrives (the tab is older than a deploy, a gateway timeout, a dropped connection), the
  screen is read again once and a note asks the admin to check the status first. Checked in a browser for each case; the
  error screen no longer shows. This covers the buttons of every screen, not only Withdraw.
- Portal messages: Normal, New Year, Festival or Thank you, a live preview, View on sent messages, and the panel's own
  segments (MHO has healthcare professional, patient, caregiver and teen patient).
- T2O, MFR and MHO PRs: the festive card with one short burst of confetti (none with reduced motion), a teen look, and
  the message in the bell. MHO can now send portal messages; MFR's Read count now works.
- `test/panel-admin-step3b.test.ts` runs the style against a stand-in for each panel.

### Not done
- Not deployed and not run against a live panel: new panel images first, then MADP, then Check contract on Panel
  connections. Messages sent before that keep the plain look.
- Which of the three causes hit the owner's Withdraw is not confirmed.

## A second admin approves every download (2026-12-28)

The owner wants no file to leave MADP on one person's word, whatever is in it.

### Completed and tested
- Every Download button in the console asks for a reason and sends a request. A different admin with `export.approve`
  (Super Admin; other roles can be given it) approves or rejects it on **Overview → Download approvals**. The admin who
  asked then downloads the file once, within 24 hours. A request nobody decides closes after 7 days.
- Covers screen tables and documents, reports, members, audit log, question bank, privacy access exports, and the files
  the browser used to make alone: ticked members on Quality, failed network rows, sample files and the partner guide.
- The file is kept encrypted (`download_requests`, migration 0054) and erased after download, rejection or closing. The
  request, the decision and the download are in the audit log.
- Members and Audit log downloads now also need `export.pii`.
- `test/downloads.test.ts` covers approval, own-request refusal, one-time use, expiry and rejection.

### Not done
- Not deployed. An install with one admin can't download anything until a second admin may approve.
- Pictures shown on a screen (support attachments, social-follow screenshots) are viewing, not a download, and are not
  covered.

## Login pop-up for unfinished profiles (2026-12-28)

The owner wants a member with even one profile question left to see a friendly pop-up at login that opens the profile at
that question. The panel works out who; MADP controls it. Contract 1.16.0 adds `admin.profile_prompt`. Rules only, no AI.

### Completed and tested
- Panel → Profile pop-up (`/profile-prompt`): on/off per segment, title, message, button, days between two pop-ups, quiet
  days after "Later", a preview, and how many members saw it, clicked, chose Later and finished. A reason is needed and
  the old and new settings are audited. `GET`/`PUT /panel/profile-prompt` (`qb.read` / `profiles.manage`).
- T2O, MFR and MHO PRs: the pop-up, the rules and the routes, each tested against MongoDB and in a browser with DEMO
  members. Every segment is off at first.
- `test/profile-prompt.test.ts` runs T2O, MFR and MHO against a stand-in panel.

### Not done
- Not deployed and not run against a live panel: new panel images first, then MADP, then Check contract on Panel
  connections, then switch segments on.
- On T2O and MHO an admin who opens a member's account looks like the member, so such a visit can show and count the
  pop-up. MFR marks admin sessions and leaves them out.

## Copying back on for tickets and connections (2026-12-28)

The copy block stopped the owner from solving tickets and working on panel connections, so he asked for it to go there.

### Completed and tested
- Selecting, Ctrl+A, Ctrl+C and right-click work again on Ticket desk, Support inbox and its settings, Panel
  connections, Connectors & sync and Networks (`COPY_SCREENS` in `apps/admin/src/lib/copy-guard.ts`).
- E-mail and phone stay masked there, with Show and Copy asking for a reason. Every other screen keeps the block.

### Not done
- Not deployed.

## One Audience screen, masked contact details, sorting and the merge mail (2026-12-28)

The owner asked for five changes to the console. MADP code only; no panel change.

### Completed and tested
- **Audience** is one menu entry with tabs: Count people, Segments, Geography & overlap and Duplicates. The old
  addresses still work and the command palette finds each tab. `/audience/duplicates` shows the likely duplicates of
  T2O, MFR and MHO together; merging stays inside a panel, and accounts on two panels are linked on Identity review.
- **Merge mail**: after a real merge the member gets one branded mail (`merged` in the account mails), at the kept
  account's address. It waits in the outbox until Sending control lets it go. A mail that can't be queued never undoes
  the merge.
- **Masking**: e-mail and phone are masked for everyone, Super Admin included, on members, duplicates, tickets, teen
  registrations and the panellist page. This replaces the 30 Nov rule that `pii.view` saw them in full. Show (hides
  again after a minute) and Copy need the permission and a reason. New routes: `POST /panel/tickets/:id/reveal`,
  `POST /panel/teens/registrations/:id/reveal`, `POST /panellists/:id/identities/:identityId/reveal`. The audit entry
  names the field and show or copy, never the value.
- **Copy block**: Ctrl+A, Ctrl+C and right-click do not copy page data; typing fields and Copy buttons work.
- **Profiles**: every column sorts, with filters for on/off, finish rate, points and minutes. "Most stop at" is now
  "First unanswered question", with a note when it is a follow-up, optional or has no answer options.
- **Questionnaire builder**: "Add a question" lists the whole bank A to Z by wording. The order inside a profile is
  unchanged.
- Checked in a browser against DEMO data and a stand-in panel for the three brands.

### Not done
- Not deployed, not run against live panels. Merging on T2O and MHO needs their images with the 16 Dec merge routes.
- The copy block stops ordinary copying, not a screenshot or the browser's developer tools.

## Rename, hold and close a Supply360 survey after sending (2026-12-26)

The owner wants Supply360 to rename, hold and delete a survey that was already sent, with MADP only following.

### Completed and tested
- `POST /supply360/projects/state`: a new name on open cards; `hold` takes cards off and keeps waiting mails back,
  `open` returns both; `closed` takes cards off and drops the mails for good. Finished members still get their points.
- The Supply360 console shows "On hold" or "Closed". Migration `0053`. No panel change (contract 1.15.0 has it all).
- `test/supply360-cards.test.ts` runs it for T2O, MFR and MHO against a stand-in panel.

### Not done
- Not deployed, not run against live panels. Deploy MADP before Supply360.
- A member's hold (at most 14 days) keeps running while a project is on hold; once over, the card does not come back.

## Supply360 runs the survey, MADP only watches (2026-12-26)

The owner wants no survey step in MADP: Supply360 decides who, the name and the points; MADP sends the mail and shows
the result. Needs the Supply360 PR of the same date.

### Completed and tested
- Everyone Supply360 sends to gets the mail and the card on the Surveys page. The name and points come with the hand-off.
- `POST /supply360/rewards`: the client's approval in Supply360 has the panel add the points shown, once. A rejection
  adds none. No amount travels, and offers at the brand's four-eyes amount are refused.
- The project page is read-only: the name, points, choose and approve forms and their routes are gone. One button is
  left for mails an old "only members I choose" project still holds.
- A Supply360 without the new version works as before (mail only). Migration `0052` adds one column.
- `test/supply360-cards.test.ts` runs T2O, MFR and MHO against a stand-in panel. No panel change.

### Not done
- Not deployed and not run against a live panel or the live Supply360.
- Points wait for the client's approval that Supply360 reads from SampTrek; there is no "at once" option.

## Supply360 surveys on the panels' Surveys page (2026-12-24)

A Supply360 survey reached members by e-mail only. A panel survey has one link for everybody, so MADP could not show a
Supply360 survey, whose link is personal, on the Surveys page. Contract 1.15.0 adds `admin.partner_surveys` (T2O, MFR
and MHO PRs).

### Completed and tested
- Project page (`/supply360/projects/...`): name, minutes, points, a switch (off at first) and who gets it: everyone
  Supply360 sends to, or only members chosen in MADP, one by one or the next N. The mails of the others are held.
- The card follows Supply360's events: shown, started, finished, screened out, quota full, taken off when the hold ends.
- Points are added only after an admin with `points.adjust` approves them. Above the brand's four-eyes amount it takes
  `payouts.approve` and an admin other than the one who last saved the points.
- A project without these settings behaves as before; the existing Supply360 tests pass unchanged.
- `test/supply360-cards.test.ts` runs T2O, MFR and MHO against a stand-in panel; `src/supply360/survey-cards.test.ts`
  covers the states. Panel tests in each panel PR (MongoDB). Migration `0051`.
- MHO PR also fixes two bugs: an invited survey disappeared from the member's list and could not be started, and the
  result of a survey was not saved when the member came back.

### Not done
- Not deployed: new panel images first, then MADP (API and admin), then Check contract on Panel connections. Not yet
  run against a live panel or the real Supply360.
- Members mailed before this version get no card, because their link was not kept.
- A card needs an active hold, and Supply360 hands over links only while its mail switches are on.
- Held mails count towards the weekly and monthly mail limits.

## Attribute options and several panels for Supply360 (2026-12-24)

Supply360 got attribute names from MADP but no options, so its filters showed an empty text box.

### Completed and tested
- `GET /supply360/attributes` also returns `approvedMappings`, `values` and `options` per attribute, for the client's
  panels and data mode. Existing fields are unchanged. `test/supply360.test.ts` covers T2O, MFR and MHO.

- `onePerPerson` on match and reservations: a project may use several panels and still reach each person once. Calls
  without it behave as before.

### Not done
- One person across panels means one MADP identity: accounts MADP has not linked count as two people.
- Not deployed. Options appear only for questions approved on the Mappings page; other attributes list none.

## Supply360 survey invites and member list (2026-12-24)

Supply360 could hold and authorise members, but MADP had no route to send the survey, so its batches stayed blocked,
and no screen showed who a survey went to.

### Completed and tested
- `POST /supply360/invitations/send`: branded survey mail per panel with the member's own link; every contact rule is
  checked again. Delivery reports go back signed. Clicks and outcomes use the existing participation route.
- A separate "Supply360 survey invites" switch in Sending control, off by default, next to the master and brand ones.
- Supply360 console: projects with counts, and per project every member with status and the reason for "Not sent".
- `test/supply360-invites.test.ts` runs T2O, MFR and MHO with a fake mail server and a fake Supply360;
  `src/supply360/survey-invites.test.ts` covers the mail, link and bounce rules. Migration `0050`.

### Not done
- Not deployed, no switch turned on, nothing sent to a real member, and not yet run against the real Supply360.
- Points for completes: the owner wants them later, with approval.
- A bounce that arrives after the mail server accepted the mail, and opening the e-mail itself, are not tracked.
- Supply360 sends only its project id, so the console shows the id, not the project's name.

## Change a teen's guardian e-mail from MADP (2026-12-16)

A teen wrote in a ticket that they typed their father's e-mail wrong at sign-up. Nobody could fix it: no panel served a
change and MADP had no screen. Contract 1.14.0 adds `admin.teens.guardian_address` (MFR, T2O and MHO PRs).

### Completed and tested
- Teen registrations: a **Change e-mail** link under the guardian's address on rows still waiting for the guardian
  (and expired ones). New address, reason, optional ticket no.; the toast says whether the fresh link went out, or why
  not (console e-mail switch off, teen not confirmed yet, mail failed). Member page: "Change guardian e-mail" opens the
  registration.
- API `PUT /panel/teens/registrations/:id/guardian-email`: needs `teen.review` and `pii.view`; audited as
  `teen.registration.guardian_email` with masked addresses, the ticket and whether a link was sent.
- `test/teen-guardian-email.test.ts` for T2O, MFR and MHO against a stand-in panel (501 without the capability, 403
  without the permissions, the panel's 409 passed on). Panel tests in each panel PR (MongoDB).

### Not done
- Not deployed: needs new panel images (MFR `main`, T2O and MHO `Main`) and a new MADP image, then Check contract.
- Once the guardian has answered from the wrong address, the change is refused; cancel the registration instead.

## Team chat in MADP (2026-12-09)

Members of MFR write to the team from the Messages page of the member area; until now nobody could read those chats
from MADP. Contract 1.13.0 adds `admin.chat` (MFR already serves and declares it).

### Completed and tested
- New screen Support → Team chat (`/team-chat`): counts (unread, open, waiting, late), tabs, Unread only / Late only,
  search, the conversation, Send / Send and close, close or reopen, assign (same people as the Ticket desk). Opening
  a chat marks its member messages read.
- API `/panel/chat/*`: reads need `support.read`, answers and changes `support.reply`; a reply with a leftover
  `{placeholder}` is refused (422); every look and change is audited without the message text.
- `test/team-chat.test.ts`: MFR flow end to end against a stand-in panel; T2O, MFR and MHO without `admin.chat` answer
  501 and nothing reaches the panel.

### Not done
- T2O and MHO have no member chat (owner's choice: their members use the help desk). Their screen says so.
- Not deployed. MFR's chat e-mail (`email_chat_reply`) stays the panel's own switch; MADP does not change it.

## Sending control: live e-mail with the owner's switches (2026-12-08)

### Completed and tested
- New screen Engagement → Sending control: master switch, a switch and daily limit per brand, test list and test
  mails, Stop all, a mail by hand to one member (check first, then send), Queue and log. All switches start off.
- Lifecycle automations: each has its own Live switch and per-step tick boxes, plus Send now. Live ones run every hour.
- Campaigns: "Send now" after the dry run (segments and countries), behind the same switches.
- Every member mail keeps consent, opt-outs, minors, caps, quiet hours and the daily limit; DEMO members are never
  e-mailed; unsubscribe link with one-click headers. Docs: `docs/MAIL_SENDING.md`.
- `test/mail-sending.test.ts` covers all of this on T2O, MFR and MHO with a fake mail server;
  `src/engagement/mail-control.test.ts` covers the unsubscribe token.

### Not done
- Nothing has been sent to a real member. Turning sending on is the owner's decision, after deploy.
- Opens, clicks, bounces and complaints are not read back from the mail server yet.
- The panels do not learn about an unsubscribe made through MADP's link (no panel change).

## Mailer library (2026-11-24)

Kunal's mailer packs for all three panels are in MADP, read-only.

### Completed and tested
- 98 Liquid templates in 6 packs: T2O v1 (22), MFR v6 lifecycle (4) and system (18), and MHO healthcare
  professional, caregiver and patient (18 each). `ops/mailers/import-mailers.mjs` re-imports them when a pack changes.
  The data is in `apps/api/mailers`, and the images the templates use are in `apps/admin/public/mailers` for previews.
- Every merge field is mapped to where its value comes from (`MERGE_FIELDS` in `packages/contracts/src/mailers.ts`).
  The test fails if a pack adds a field nobody has mapped.
- Communications, Mailer library: a catalogue by pack, showing who sends each one. System emails are sent by the panel
  at the event. New survey, birthday and the two profile reminders can be used as MADP campaigns. Each template page
  shows the designers' sample render in a sandboxed frame, the subjects, trigger, merge fields, plain text and Liquid.
- `test/mailers.test.ts` (4 tests) covers all three panels, field mapping, previews and brand scoping.

### Library mailers as studio templates (2026-11-24)
- A campaign mailer becomes a draft studio template from its library page ("Use in a MADP campaign"), in the mailer's
  own panel (`POST /communications/mailers/:pack/:id/studio`, `communications.manage`, one brand). It then goes through
  the studio's usual four-eyes review. Importing again adds a new draft version to the same template; a studio key
  already used by a hand-made template is refused (409).
- Library merge fields become studio placeholders (`user.name.first` and `member.first_name` to `firstName`,
  `user.mail` and `member.email` to `email`, `links.profiles` to `profileUrl`, `links.account` to `accountUrl`, and the
  unsubscribe and preferences links). Liquid fallbacks are kept: the studio now renders `{{ name | default: "x" }}`.
- Where a pack has no unsubscribe or preferences link in a part, one plain line is added and listed for the reviewer.
- Refused, with the reasons on the page: mailers that use Liquid logic or filters (the T2O profile reminders), need
  values only the panel has when it sends (new-survey mailers), or that the panel sends at an event.
- Ready today: the birthday greeting in all six packs (T2O, MFR, MHO patient, caregiver and HCP) and the MFR profile
  reminders (no profiles, partial profiles).
- The studio lint now also refuses anything left in braces that is not a studio placeholder, so Liquid never goes out
  as literal text. A template from a pack keeps the pack's own logo and footer in the preview, with images served by
  the admin app.
- `test/mailer-studio.test.ts` (12 tests) covers all three panels.

### Not yet
- Previews use the designers' sample data.
- T2O's "no profiles" reminder now becomes a studio template too: its Liquid logic only tests the completed-profile
  count, which its audience fixes at 0, so MADP works the logic out once (the result matches the designers' own render
  word for word) and the template is named and flagged for that audience. T2O's "partial profiles" reminder depends on
  each member's count, so it stays refused; sending it is left to the panel.
- Nothing is sent. Sending needs a provider and Kunal's approval.
## End-to-end check and go-live list (2026-11-24)

- Every console screen was opened on a production build of the admin app for T2O, MFR, MHO and all brands (187
  pages, DEMO data, a stand-in panel). Fixed what it found: a panel answering "not found" crashed 23 panel screens and
  now shows what it means; e-mail previews now load the packs' fonts and images; the communications studio follows
  the brand switcher; a mailer opened under another brand says so. After the fixes: 187 pages, no errors.
- `docs/GO_LIVE.md` lists every secret, setting and scheduled job across MADP and the three panel repos, and the
  decisions only Kunal can make.

## Site and legal pages editor (2026-11-24)

The privacy, terms, GDPR and cookie pages and other site pages of T2O, MFR and MHO, edited from the console. The
panel keeps the pages (kunalsharma-ai/MFR#64, turn2opinion#33, MHO#15: `app/admin/content.js`); MADP calls its signed
admin API with the admin's own id as the actor.
- Screen: Support > Site & legal pages (`content.manage`, one brand). A list with live version and draft state, a new
  page form, and a page screen with a plain-text editor, a preview, review and publish, the live text and the published
  versions with "copy into draft" to roll back.
- API: `/panel/content` (list, create), `/panel/content/:id` (read, edit the draft), `/:id/review|publish|discard`,
  `/:id/revisions`, `/:id/revisions/:version`, `/:id/revisions/:version/restore`. Every write is audited
  (`content.page.*`) with old and new values.
- Legal pages (privacy, terms, gdpr, cookies, or kind legal) need four eyes: published only from review, by an admin
  who neither asked for review nor made the last edit. The panel enforces it; the screen explains why Publish is off.
- Bodies are the panel's blocks (text, headings, lists, notes, tables), checked in MADP before any call. No HTML can
  reach a site: links are plain https or e-mail addresses.
- Until a page is published, the sites show their built-in text.
- `test/content-admin.test.ts` (7 tests) covers all three brands against a stand-in that keeps the panel's rules.
## Admin app: nonce-based Content-Security-Policy (2026-11-24)
- Every page view gets a fresh 128-bit nonce (`apps/admin/src/proxy.ts`). Scripts run only from the admin's own origin
  with that nonce (`'strict-dynamic'` for Next.js chunks); `'unsafe-inline'` scripts are gone, and `'unsafe-eval'` is
  only added in development. `base-uri 'none'`, `object-src 'none'`, `frame-ancestors 'none'` and
  `upgrade-insecure-requests` in production. Styles keep `'unsafe-inline'` for React style attributes.
- The root layout reads the request, so every page renders per request with its own nonce; the theme script carries
  the nonce. Checked on a production build: ten screens load and hydrate with no CSP violation.
- `src/lib/csp.test.ts` (3 tests).

## Production readiness (Milestone 6, 2026-11-24)

Local and DEMO only. Nothing is deployed, and deploying needs Kunal's go-ahead.

### Completed and tested
- Route security inventory (`apps/api/test/security.test.ts`, 9 tests). Every route is checked from the controllers' own
  metadata. Each is either public by design (health, OpenAPI, login, and the Supply360 and webhook routes, which check
  their own signatures) or needs a session and a permission. No route answers without credentials. Tampered, foreign,
  unsigned and expired tokens are refused. Security headers are set, CORS allows only the admin origin, malformed input
  gets 400 or 413, and sign-in is throttled.
- OpenAPI now documents every route for audience, geography, consent, privacy, profiles, verification, reports,
  insights and Supply360 (the test checks this).
- Rate limit per client address is configurable (`RATE_LIMIT_PER_MINUTE`, default 300).
- Backup and restore drill (`ops/backup/restore-drill.sh`). It ran on the preview database and matched 50 tables and 4
  collections exactly in about 11 seconds.
- Load test (`ops/load/load-test.mjs`) at 300 and 5,000 demo people across all three panels, with no errors. Results
  are in `docs/PERFORMANCE.md`.
- Runbooks (`docs/RUNBOOKS.md`): alerts, deploy (not executed), backup and restore, key rotation, panel sync failure,
  privacy deadlines, and security incidents.

### Not yet
- At 5,000 people under load no call has a p95 above 0.17 s. The consent summary (p50 0.9 s to 0.12 s), the
  verification summary (0.39 s to 0.12 s) and the audience counts (0.27 s to 0.09 s filtered) were made set-based;
  see `docs/PERFORMANCE.md`.
- No production environment, monitoring or alerting is set up. That waits for Kunal's deploy decision.

## Super admin console, step 2: members, question bank and profiles (2026-11-24)

Spec modules 1 to 4 for MFR. The panel side is in kunalsharma-ai/MFR#44 and #45 (merged, not deployed).

### Completed and tested
- Write path: the shared panel backend has a new `/api/v1/admin`. MADP signs every call with HMAC-SHA256 over the
  time, method, path and query, brand hostname, admin id and body hash. The brand is the first origin in Brands &
  settings. Without `PANEL_ADMIN_API_SECRET` and the brand's `*_ADMIN_API_BASE_URL`, the screens say the brand is not
  connected. The routes are listed in `packages/connectors/src/http-connector.ts` (`PANEL_ADMIN_ROUTES`).
- Members: search (masked, 50 a page, every filter the spec lists) and a member page with overview, ledger points,
  counts and segment changes.
  - Suspend, ban, reactivate, archive and restore, each with a reason. Suspended and banned members can't sign in.
  - Segment change between adult segments, logged, with answers kept.
  - Verification and allowed-field edits.
  - Unmask needs `pii.view` and a reason. The audit entry names the fields, never the values.
  - Six-month check: a dry run, then archive with a reason. Bulk restore.
  - Teens are hidden from roles without `teen.read`, in the results and in the totals.
- Question bank:
  - Export in today's Profile / Question / Option shape.
  - Import is a dry run first and shows adds, changes, unchanged rows, duplicates, per-segment counts, broken
    references and teen refusals. Writing needs `qb.publish` and a clean file.
  - Show-when rules checker.
  - Question and option editor. Options that are removed are retired, not deleted, and can have a country list.
  - Teen guardrails (tobacco, nicotine, alcohol, health, cosmetic, vehicle) are refused on the server.
- Profiles: order, on/off, points (the member API now pays the profile's own points, default 50), minutes, and a
  completion report with started, finished and the drop-off question.
- Every write is audited with old and new values and the reason. Reads of members are audited.
- Tests: MFR `npm run test:admin` (16 tests). MADP `test/panel-admin.test.ts` (8 tests) runs against a stand-in panel
  that checks the signature. Full MADP integration run: 110 passed.
- Previews from a local MFR backend with DEMO data: `/mnt/project-files/madp/preview-console/step2-members-question-bank/`.

### Question bank in Excel (2026-11-24)
- Question bank > Import and export downloads the bank as an Excel workbook for T2O, MFR and MHO
  (`GET /panel/qb/export/xlsx`, `qb.read`, audited as `qb.export` with `format: xlsx`). The file name and an About
  sheet say DEMO when the brand runs on DEMO data.
- One sheet each for Profile, Question and Option, one row per record. Lists (categories, pages, parent values) are
  JSON in columns marked `[json]`. A hidden sheet keeps each column's type, so a value Excel retypes (option value "1"
  as the number 1) comes back as exported.
- The same page imports a workbook (`POST /panel/qb/import/xlsx`, base64). MADP reads it and sends the panel the same
  JSON as a .json import, so the dry run, the teen guardrails and the `qb.publish` rule for writing are unchanged.
  Formulas, broken JSON cells and files that are not workbooks are refused, with sheet and row, before anything
  reaches the panel. Text that a spreadsheet would run as a formula is stored with a ' prefix and restored on import.
- Tests: `src/panel-admin/bank-workbook.test.ts` (4) and `test/qb-workbook.test.ts` (5, all three brands).

- Versions and translations (MFR `app/admin/versions.js`, teen check on translations in MFR#66): the Versions tab
  shows who may publish (the admin who drafted or asked for review can't; the panel enforces it). Each question has a
  Translations card for one language at a time: wording, help text and option labels. On a question teens can see,
  the teen guardrail words are flagged before saving, and the panel's refusal is shown as it is. A Translations tab
  lists what is missing per language and segment. Option labels now reach the panel as its `{ value: label }` map
  (they were sent as a list, which the panel would have saved under the wrong options), English is refused, and the
  report filters by segment. Tests: `test/qb-translations.test.ts` (5, all three brands).

- Member actions on the member page (Account help card): e-mail a password reset link, send the welcome again, and
  log in as the member. The panel side is MFR `app/admin/memberactions.js` (MFR#67, merged with Kunal's approval on
  25 Nov 2026, not deployed). E-mails go out
  only when the new `email_admin_actions` switch is on (off by default); until then the console shows the template,
  masked address and brand. The reset is the member's own forgot-password code, never a password. Log in as member is
  Super Admin only (`members.impersonate`), needs a reason, refuses teens and panel admins, and gives a one-use link
  (2 minutes to open) for a session that ends 15 minutes after issue. The panel refuses password, e-mail, payout and
  guardian changes, redemptions and point spending, answering or survey taking, data export and deletion in that
  session, and on MHO it reads no answers. The link is never stored or logged; MADP audits the request, the session id
  and its end. Tests: `test/member-actions.test.ts` (3, all three brands) and MFR `tests/admin.memberactions.test.mjs`
  (6).

- Duplicate members (panel side MFR#68, `app/admin/merge.js`, built by the console thread): Members → Find duplicates
  lists likely duplicates by e-mail, phone, or name and date of birth, masked, without the matching value. Picking the
  account to keep and the one to close runs a dry run first (what moves, what stays, points, blockers); the Merge button
  exists only after a dry run of that pair with no blockers, and needs a reason. Merges are listed with an undo that
  needs a reason and a confirm tick. Finding needs `members.read`; dry run, merge and undo need `members.status`. Every
  step is audited (search, dry run, merge with before and after, undo). Teen accounts are never merged. Tests:
  `test/member-duplicates.test.ts` (3, all three brands).

### Not yet
- Merge duplicates, reset password, resend welcome e-mail, log in as member.
- T2O and MHO: the same backend serves them (step 6). Leak tests per brand come before they are switched on.
- The 730 / 241 / 33 count check needs the real Profiles.json, Question.json and Option.json exports. They are not in
  the project files. The teen bank in the MFR repo (237 questions in profiles, 241 keys) imports and round-trips clean.
- Deploy: the shared secret goes into the panel backend (`MADP_ADMIN_API_SECRETS`, `MADP_ADMIN_API_ORIGINS`) and into
  MADP. This needs Kunal's go-ahead.

## Super admin console, step 1: Foundation (2026-11-24)

Kunal's super admin spec (24 Nov 2026) and the MADP master prompt are one plan; the console is built here. This step
covers the spec's Foundation. Everything runs on DEMO data; no panel was contacted.

### Completed and tested
- Roles are data: `admin_role` rows hold a name and permission strings, so new roles are made in the console without
  code. The spec's roles (Super Admin, Brand Admin, Panel Manager, Question Bank Editor, Rewards and Finance, Support
  Agent, Teen Safeguarding, Read Only Analyst) and the earlier MADP roles are seeded by migration 0011.
- Roles are granted per brand (`admin_role_grant`). Cross-brand screens need the permission on every brand, so an MFR
  Brand Admin sees no T2O or MHO rows there. Brand screens take the brand from the switcher (`x-madp-brand`), never
  from the hostname, and the server refuses brands that were not granted. You can only grant what you hold, and the
  last Super Admin on every brand cannot be removed.
- Two-factor is required for every admin (it can no longer be turned off in production). Server-side sessions end
  after 120 idle minutes (`ADMIN_IDLE_MINUTES`) and on sign-out.
- The audit log is hash-chained. Each entry stores the previous entry's hash and a SHA-256 over all its own columns,
  computed in the database on insert. `GET /audit/verify` recomputes the chain, and a changed or deleted entry breaks
  it. Entries now hold brand, actor role, old and new values (personal data masked), reason and request id.
  Filters and CSV export (`GET /audit/export`, logged).
- Brand settings per brand: origin hostnames, languages, currency, points value (1,000 = 1 USD), minimum redemption
  (15,000), four-eyes amount (50,000 points), six-month re-check and archive months. The money values are Super Admin
  only and every change needs a reason.
- Screens: brand switcher in the header, Admins & roles, Brands & settings, and Security audit (filters, chain check,
  CSV export).
- Panel backend: the six member-route holes from the spec are closed in kunalsharma-ai/MFR#42.

### Test results (2026-11-24)
| Suite | Result |
|---|---|
| `pnpm build`, `pnpm typecheck` | pass |
| `pnpm test` (unit) | all pass, including `auth/access.test.ts` (4) and `audit/mask.test.ts` (2) |
| `pnpm test:integration` | api 102 pass, including `test/foundation.test.ts` (7) |

### Next (spec build order step 2)
MFR members and the question bank (modules 1 to 4), through a new `/api/v1/admin` in the shared panel backend that only
MADP can call.

## Turn2Opinion first (2026-11-23)

Kunal asked to start with Turn2Opinion, using the T2O Member Dashboard demo preview as reference. Everything here
runs on DEMO data; no panel was contacted.

### Completed and tested
- Full T2O question bank in the DEMO fixture: all 50 sections (37 consumer, 13 teen), 848 questions, 16,847 options (a blank slot in two sections is skipped),
  extracted from the T2O repo. Option values that were `[label, value]` pairs are no longer flattened into one string.
- DEMO members answer like real ones: the basic section plus a few others that match their member type.
- Member types: consumer (`b2c`), professional (`b2b`) and teen (`minor`, flagged as a minor) map to MADP categories
  through the existing review proposals. DEMO now includes T2O teen members with 13-17 birth dates.
- Consent sync: guardian consent for teens (same rules as the member area's registration status), terms accepted, and
  push, video and location opt-ins become `consent_record` rows, one per person, panel and purpose, refreshed on each
  import. Guardian contact details and IPs are never copied. Shown on the panellist 360 page.
- Answer ingestion writes in bulk per page (one read and two bulk writes instead of one round trip per answer).

### Test results (2026-11-23)
| Suite | Result |
|---|---|
| `pnpm build`, `pnpm typecheck` | pass |
| `pnpm test` | contracts 3, config 4, testing 3, connectors 30, api 4 — all pass |
| `pnpm test:integration` | api 30 — all pass; the opt-in local T2O test (3) passed against the running copy |

### T2O end to end on a local copy
MADP imported a consumer, a business professional and two teens from a running copy of the real T2O backend
(test accounts made through T2O's own sign-up and guardian flows). The import was reconciled and the re-import was
idempotent. Details are in `docs/T2O_LOCAL_E2E.md`. This is not live evidence.

### Automatic sync (2026-11-23)
- T2O changed-since feeds (members, answers, deletions) built as kunalsharma-ai/turn2opinion#20 (draft, not deployed).
- MADP `runSync`: reads only what changed, per-feed cursors, deletions remove contact details, answers and consents,
  answers that arrive before their member wait for it. Scheduler off by default (`SYNC_INTERVAL_MINUTES`).
- Connectors screen: sync health and "Sync changes now". Directory: membership, teen and guardian-consent filters.
- Tested: `apps/api/test/sync.test.ts` for all three panels, and end to end on the local T2O copy
  (`docs/T2O_LOCAL_E2E.md`). Go-live steps: `docs/T2O_GO_LIVE.md`.

### MFR and MHO end to end on local copies (2026-11-24)
The same backend copy served MFR and MHO as two more tenants. Import, consent, categories (including MHO teen
patients), MHO special-category answers, re-import and three sync runs all pass for both (`docs/T2O_LOCAL_E2E.md`).
Staff accounts are now skipped (`isStaff`, kunalsharma-ai/turn2opinion#21, merged, not deployed). Not live evidence.

### Cross-panel identity review (2026-11-24)
- Matches between panels stay candidates: a reviewer merges or rejects them on the new Identity review screen
  (`identity.review`, held by super admins, data stewards and privacy officers). Two verified e-mails still link
  automatically, and every link, automatic or reviewed, can be unmerged with a reason.
- A merge moves one panel account with its own panel membership, categories, consents and answers. Panels are never
  combined, and a person can't hold two live memberships of the same panel.
- Every merge and unmerge goes into an append-only `identity_link_event` table and the audit log.
- Source precedence: the person's country, state, city, gender and birth year come from their accounts in this order:
  deleted memberships ignored, verified e-mail first, latest source update, then first seen. `field_sources` records
  which account supplied each field. This replaces "first seen wins".
- Tests: `apps/api/test/identity.test.ts` (5) and `src/identity/precedence.test.ts` (3), on DEMO data.
### Signed webhooks and key rotation (2026-11-24)
- `POST /webhooks/:panel` takes signed "something changed" events from a panel and starts a sync of that panel.
  HMAC-SHA256, 5-minute replay window, event id idempotency, two secrets at once for rotation, and no personal data in
  the payload. Off for a panel until its secret is set. No panel sends webhooks yet, so scheduled sync stays the main
  path.
- Field-encryption keys can be rotated: several keys by id, one active, and `keys:rotate` re-encrypts stored values.
- Tests: `test/webhooks.test.ts` (7), `src/webhooks/signature.test.ts` (3), crypto and config unit tests.

### Stricter MHO controls (2026-11-24)
- Health answers need the health permission and a stated purpose, recorded in the audit log. This covers the profile
  screen and counts with health filters.
- A minor's MHO health answers stay hidden until the guardian's consent is granted on MHO.
- Health-filtered counts suppress cells below 10 (`SENSITIVE_MIN_CELL_SIZE`).
- Tests: `test/mho-controls.test.ts` (2), plus updated `platform` and `attributes` tests.

### Engagement studio, part 1 (2026-11-24)
- Templates per panel, with versions, automatic checks (known placeholders only, unsubscribe and preference links,
  no scripts), and review by a second person. Approved versions never change.
- Campaigns need an approved version and a second person's approval, and can be paused.
- Dry runs decide, member by member, who would get the message and when (outside their local quiet hours), or why
  not: membership not active, minor, opted out, no consent, no usable e-mail, bounced, already sent, weekly or
  monthly cap. Marketing messages need the e-mail marketing opt-in (see "Marketing e-mail opt-in" below); members
  who never ticked it are held back. Onboarding messages need the panel's terms.
- Per-person communication timeline with a transparent contact-load score per panel.
- Nothing is sent: there is no provider yet, and sending needs the owner's approval.
- Brand kits (sender, footer, logo, colours) are placeholders until each panel owner supplies them.
- Tests: `test/engagement.test.ts` (4) and `src/engagement/engagement.test.ts` (6).

### Engagement studio, part 2: calendar and lifecycle automations (2026-11-24)
- Celebration calendar per panel, reviewed by a second person. `civic` dates (a national day, the new year) go to
  members in the listed countries. `religious_cultural` dates go only to members who chose that greeting, because
  religion is never inferred from country. No panel records that choice yet, so those greetings reach nobody.
- Automations with versioned rules: trigger, segment, conditions, contact gate, approved template per step, e-mail,
  spacing and stop rule. A second person approves each version. A rollback restores an old version as a new draft
  that goes through review. Automations can be paused, resumed and archived. Each run is kept with its counts, and
  a failed run keeps its error and can simply be run again.
- Triggers:
  - Inactivity, with steps by days idle (for example 15, 30, 60 and 90). Activity means joining, a profile answer
    changing, or a real open or click. The panels do not export logins or survey completions yet. A step is never
    repeated, and the ladder starts over once the member is active again.
  - Incomplete profile: below a completion share, or missing required questions. The run reports the most-missed
    required questions. It stops once the profile is complete.
  - Registration: steps by days since joining, each due only in its first week. Later steps can be limited to
    members whose profile is still incomplete.
  - Birthday, on the member's local date. 29 February birthdays are greeted on 28 February in other years.
  - Calendar greeting, from an approved calendar date.
- Every step passes the same contact gate as campaigns, plus spacing between messages from one automation.
- Survey invitation reminders wait until MADP sends the invitations that Supply360 authorises.
- Frequency caps count queued, sent and delivered messages, and ignore events after the run's date. Opens and
  clicks count as activity, not as extra contacts.
- Admin screen: Engagement → Lifecycle automations, with the builder, versions, dry runs and the calendar.
- Tests: `test/automations.test.ts` (9, on all three panels) and unit tests for dates and the gate.

### Loyalty ledger mirror and reconciliation (2026-11-24)
- The T2O backend now serves admin-only feeds of reward rows and survey responses
  (`/api/v1/changes/rewards` and `/changes/responses`, turn2opinion#24, merged, not deployed). Free-text reward
  remarks, response telemetry and review notes are left out.
- MADP mirrors each panel's wallet read-only, with one account per panel membership. Balances are never added
  across panels, even for one person. Nothing in MADP writes to a panel wallet.
- The ledger is append-only (a database trigger rejects edits and deletes). A change at the panel adds lines that
  move points between pending, approved, reversed and redeemed, so reading a feed again never books anything twice.
- Credited panel rewards mirror as approved. Survey completes stay pending until someone with `loyalty.approve`
  records the client's approval for that survey. A complete that later becomes a terminate, or is deleted, is
  reversed.
- The mirror runs after every import and sync. A panel that does not serve the feeds yet is reported as not
  supported, and the sync still succeeds.
- Reconciliation reads both feeds in full and compares every row with the ledger: rows missing, rows that differ,
  rows of members MADP does not know, and rows only MADP still holds. It also compares the panel's own balance rule
  (credited rewards plus complete survey points) with MADP's approved plus pending. Repair books the differences
  and reverses rows the panel no longer has. Every run is kept.
- The liability report gives points per panel and bucket. There is no money value, because the panels do not record
  one, and no redemptions, because the panels have none yet.
- Survey responses are kept per membership and count as activity for inactivity automations. A removed member's
  survey history is deleted; their ledger lines stay, because reward liabilities must stay auditable.
- Admin screens: Loyalty → Loyalty ledger, and reward wallets on the 360° profile.
- Tests: `test/loyalty.test.ts` (6, all three panels), `src/loyalty/position.test.ts` (4), and connector mapping.

### Profile freshness and missing attributes (2026-11-24)
- Per panel, never added across panels: active accounts, members with any answer, never profiled, and members
  due for their 6-month check. Kunal's rule says data is rechecked every 6 months, so the window defaults to 180
  days and can be changed per view. Also shows bands for the share of the question bank answered, the 10
  least-answered questions with their stale answers, and coverage of each canonical attribute through approved
  mappings only.
- Counts only. Health questions and attributes are left out without `health.sensitive.read`, and the screen
  says how many were left out.
- The "Still true?" review and the archive of inactive members belong to the super admin console's Members module.
- Admin screen: Data → Profile freshness. Tests: `test/freshness.test.ts` (4, all three panels).

### Geography explorer, world map and overlap (screens 2 to 4, 2026-11-24)
- A world map (server-rendered SVG from Natural Earth via `world-atlas`, no client script) shades countries by
  unique people; each country links to its drill-down. Country, then state or province, then city, each with
  unique people and the T2O, MFR and MHO split, and the time zones members gave.
- A person counts once, at the place chosen by source precedence; the panel columns count each panel's members.
  Cells under `MIN_CELL_SIZE` are hidden (`SENSITIVE_MIN_CELL_SIZE` with a health filter, which also needs a purpose
  and is audited, as with counts).
- Overlap: people by the exact panels they hold, and a five-category matrix (the diagonal is everyone in the
  category).
- API: `POST /audience/geo` and `POST /audience/overlap` (`audience.counts.read`).
- Admin screen: Audience → Geography & overlap. Tests: `test/geo.test.ts` (4, all three panels).

### AI insights and reviewable recommendations (screen 34, 2026-11-24)
- Twelve fixed, documented rules run per panel over MADP's own counts: low reachability, profiles due for the
  6-month check, never profiled, low quality scores, shared e-mails, identity review backlog, pending mappings,
  pending survey points, stale sync, failed syncs, overdue privacy requests and evidence expiring within 30 days.
- No AI model is called, per the owner's rule. A language model can be added later only with approval and would see
  counts only. Insights hold counts and shares, never personal data.
- A refresh updates open insights instead of duplicating them, resolves those whose rule stopped firing, and keeps
  an accepted or dismissed insight quiet for 7 days. A person accepts or dismisses each insight with a note;
  nothing is acted on automatically. Refreshes and decisions are audited.
- Permissions `insights.read` (super admin, brand admin, panel manager, data steward, privacy officer, platform
  admin, analyst) and `insights.review` (the same without platform admin and analyst). Migration 0014.
- Admin screen: Overview → AI insights. Tests: `test/insights.test.ts` (5, all three panels).

### Reports, analytics and exports (screens 23 and 29, 2026-11-24)
- A report registry (`src/reports/reports.service.ts`): each report is one table, per panel and never added across
  panels, with its own permission. Other modules add a report by adding an entry.
- Nine reports: audience by category, audience by country and state (small cells blank below `MIN_CELL_SIZE`),
  consent funnel, data quality checks, profile freshness, loyalty liability valued at each brand's points rate
  (1,000 points = 1 USD unless changed in Brands & settings), campaign delivery (screen 23), privacy requests and
  deadlines, and sync health. Delivery, privacy and sync reports take a period (last 30 days by default).
- CSV and Excel downloads need `export.read`, carry `data_mode` on every row (Excel also gets an About sheet and a
  "(DEMO)" sheet name), escape cells a spreadsheet would run as formulas, and are audited as `report.exported`.
  A report holding personal data would also need `export.pii`; none does.
- Brand scoped like the other screens. Roles: analyst, data steward and privacy officer gain `reports.read` and
  `export.read`; platform admin gains `reports.read` (migration 0013).
- Admin screen: Overview → Reports & exports. Tests: `test/reports.test.ts` (8, all three panels).

### Verification and data quality center (screen 8, 2026-11-24)
- Per panel, never added across panels: e-mail and phone verification and quality-score bands exactly as each
  panel reported them (labelled source-reported), open identity matches, and ten MADP checks on active members:
  no country, no birth year, age outside 13 to 120, no or unknown time zone, no e-mail, e-mail rejected by the
  panel, an e-mail shared by two or more members of the same panel, quality below the starting score of 100, and
  no quality score. Thresholds come from the T2O and MFR audits.
- A drill-down lists who fails a check with person ids and masked panel ids only (needs `panellists.read`).
- Independent verification evidence (identity, age, HCP licence, employment): one admin records the check with a
  method, a reference with no personal data and an optional expiry; a different admin verifies or rejects it;
  verified evidence can be revoked, and expired evidence is counted apart. Every step is audited. Evidence is tied
  to the panel membership, so identity merges carry it, and a privacy deletion erases it. Access exports include it.
- Works in the brand picked in the brand switcher (`@BrandScoped`), or every brand side by side.
- New permissions `verification.read` (super admin, brand admin, panel manager, data steward, privacy officer) and
  `verification.review` (the same without panel manager). Migration 0012.
- The console's Quality module (panel-side quality actions) is separate and writes to the panels; this center
  only reads MADP's copy and records MADP's own evidence.
- Admin screen: Data → Verification & quality. Tests: `test/verification.test.ts` (5, all three panels).

### Privacy requests and retention (2026-11-24)
- Access, correction, deletion and restriction requests, each with a jurisdiction, a due date set by counsel
  (30 days unless stated), an overdue flag, and an append-only trail.
- Support logs a request. A privacy officer verifies the requester and carries it out, and never for a request
  they logged themselves.
- Deletion erases MADP's copy at once, using the same path as a panel deletion. It clears contact details,
  answers, consents and survey history, and keeps reward ledger lines for liability. An erasure hold keeps the
  member out of later imports and syncs. The request waits until the panel's own deletions feed confirms the
  member is gone, then closes itself. MADP never deletes anything at a panel.
- An access request gives a decrypted JSON export of everything MADP holds on the request's panels. It needs PII
  and health permissions and is audited. Restriction opts the member out of every channel on those panels.
  Correction is forwarded to the panel and closed once the panel has made it.
- Retention schedule: audit, consent history and the reward ledger are kept as evidence. The audit periods are
  marked [Confirm with counsel]. Only Supply360 idempotency answers and old dry-run messages can be purged.
- Admin screen: Governance → Privacy requests. Tests: `test/privacy.test.ts` (6, all three panels).

### Consent and preference center (2026-11-24)
- Consent comes from the panels. MADP shows it per panel and purpose, never added across panels, with a
  contactability funnel: accounts, active, adults, terms accepted, usable e-mail, not opted out, reachable.
- Every change to a consent record is appended to `consent_event` by a database trigger, whichever code path made
  it, including deletions and identity merges. A re-read that only names a new import job is not a change. The
  history cannot be edited or deleted.
- Members can ask MADP to stop contacting them on a channel (e-mail, SMS, push, WhatsApp or all). Support and the
  privacy officer record it with a reference and no personal data, and the contact gate, campaigns, automations
  and Supply360 honour it. Lifting it only removes MADP's own opt-out, adds a new line, and never grants consent.
- Gaps are shown per panel. Since the marketing opt-in is read, no panel is missing e-mail marketing consent on DEMO
  data.
- Admin screen: Governance → Consent & preferences. Tests: `test/consent.test.ts` (4, all three panels).

### Supply360 service API (Milestone 6, 2026-11-24)
- Supply360 calls MADP as a signed service client: HMAC over method, path and body, a 300 s clock window, nonces
  used once, scopes, allowed panels and a rate limit per client. Every refusal is audited with its reason.
- Counts, a catalogue, and match: eligible members as random pseudonymous refs per client, with panel, categories
  and country for quotas. No names, addresses, answers or health data. Below the minimum cell no refs are returned,
  and match refuses health criteria. Health counts need a separate scope and the study feasibility purpose.
- Reservations hold members for a project for up to 14 days. Until 2027-01-01 other projects could not hold or match
  them; since then one member can be in several surveys at once (Kunal), within the weekly and monthly mail caps.
- Invitation authorisation checks consent and the contact rules again and records invitations. Nothing is sent.
- Participation events are idempotent by event id, mark the invitation's status and first click, and credit no
  rewards. A consent check answers per ref and purpose.
- Writes take an idempotency key. Admins create and revoke clients (the secret is shown once and stored encrypted)
  on Supply360 → Supply360 console, with activity counts per client.
- Tests: `test/supply360.test.ts` (13, all three panels).
- Not yet: invitation delivery and reminders, which need approval to send; a live Supply360 client.

### Next for T2O
A T2O-only dry run against the live backend once the token is in the cloud environment, with counts shown to Kunal
before any write.


## Milestone 2, part 1: work that does not need live access (2026-11-23)

### Completed and tested
- Connector retry with exponential backoff, jitter and `Retry-After`; never retries refused access.
- Dead-letter queue for answer batches that fail after retries, with a retry action on the Connectors screen.
- Reconciliation report per import, with pass/fail checks (`/connectors/imports/[id]` in the admin app).
- Attribute-level audience filters through approved mappings only; special-category filters gated and audited.
- Value maps on mapping decisions, validated against the question version's options; editor in the workbench.

### Test results (2026-11-23)
| Suite | Result |
|---|---|
| `pnpm build`, `pnpm typecheck` | pass |
| `pnpm test` | contracts 3, config 4, testing 2, connectors 24, api 4 — all pass |
| `pnpm test:integration` | api 28 — all pass (platform 19, resilience 3, attributes 6) |

### Still blocked for the rest of M2
Live read-only approval and credentials per panel, production hosts, the MFR definitions export, the MHO image.
All data remains DEMO.


## Milestone 1: discovery and foundation (2026-11-23)

### Completed and tested
- Read-only audits of T2O, MFR and MHO (`docs/REPOSITORY_AUDIT_*.md`). No panel repository was changed.
- Monorepo on pinned latest stable versions (`docs/TECHNOLOGY_VERSIONS.md`).
- Postgres schema with migrations, append-only audit trigger, MongoDB collections.
- Auth: argon2id, lockout, TOTP MFA required, six RBAC roles, ABAC for PII and health answers.
- Connectors for all three panels: a DEMO connector, plus LIVE HTTP adapters for the audited routes with contract tests.
  LIVE is locked until approved.
- Ingestion: dry run, idempotent, resumable, versioned questions, mapping queue, identities, memberships, answers
  with history, checkpoints, outbox.
- Identity: auto-link only on verified e-mail hash matches; everything else goes to review.
- Audience counts: unique people vs panel memberships vs category memberships, small-cell suppression, freshness.
- Admin console: login and MFA enrolment, dashboard, audience explorer, connectors and imports, question registry,
  mapping review, panellist directory and 360 view, audit log, command palette, dark mode, mobile layout.
- Local Docker compose, Dockerfiles, CI workflow.

### Test results (last run 2026-11-23)
| Suite | Result |
|---|---|
| `pnpm build` | 6/6 tasks pass |
| `pnpm typecheck` | pass |
| `pnpm test` | contracts 3, config 4, testing 2, connectors 20, api 4 — all pass |
| `pnpm test:integration` | api 19 — all pass (real Postgres 18 and Mongo 8) |

### Demo run
`pnpm db:migrate && pnpm db:seed:demo` imported DEMO data for each panel: T2O 567, MFR 597 and MHO 608 people, which
is **1,500 unique people and 1,658 panel memberships**. All of it is labelled DEMO and none of it is real.
Screenshots are in `docs/screenshots/`.

### Pending
- Everything in M2–M6 (`docs/IMPLEMENTATION_PLAN.md`).
- Consent population, deletion propagation, webhook ingress, merge and unmerge (M3).

### Blocked (needs Kunal)
- Live read-only access approval and a scoped integration credential for each panel.
- Production origin host for each panel.
- MFR question definitions export.
- Which backend MHO production actually runs.

### Known limitations
- No panel has been contacted. Every count shown is DEMO.
- MFR question labels are placeholders because the definitions are not in the repo.
- The Docker image builds of `apps/api` and `apps/admin` were not verified: Docker Hub rate-limited the base image pull
  (HTTP 429) in the build sandbox. The compose data services were verified.
- Not deployed anywhere.

## Super admin step 3a: segments, audiences, surveys, points, quality, referrals (24 Nov 2026)

- Panel side (kunalsharma-ai/MFR#51, merged, not deployed): `/api/v1/admin` segments, audiences, surveys and
  invitations, points adjustments and holds, quality score changes, referral fraud view.
- MADP: `SegmentsController`, `SurveysController`, `PointsQualityController` and question bank versions and translations.
  Every write is audited with old and new values and a reason. Reads that show member names are audited.
- Four eyes: adjustments at or above the brand's `fourEyesPoints` (default 50,000) wait for a second admin; the panel
  refuses the requester.
- Invitations are dry runs by default and never send e-mail. A real run needs `invitations.send` and a reason.
- Screens: Segments & audiences, Surveys (list and detail with invite and reconcile), Points approvals, Quality &
  referrals, member points and quality card, question bank Versions tab.
- Tests: `apps/api/test/panel-admin-step3.test.ts` (6), MFR `tests/admin.step3.test.mjs` (6).
- Previews: `/mnt/project-files/madp/preview-console/step3a-segments-surveys-points-quality/` (DEMO data).
- Not done: the T2O and MHO columns need their panel admin API connected (step 6). Live verification waits for deploy.

## Super admin step 3b: ticket desk, portal messages, help centre (24 Nov 2026)

- Panel side (kunalsharma-ai/MFR#52, merged, not deployed): `/api/v1/admin` tickets, messages and help. Members get
  portal messages from `GET /api/v1/alerts` (the bell and Messages page already called it) and published help entries
  from `GET /api/v1/help`.
- MADP: `SupportAdminController`. Nothing is e-mailed. Ticket replies and notes are audited without their text.
  A message that reaches teens needs `teen.read`; a ticket from a teen needs `teen.read`.
- Screens: Ticket desk (list and detail), Portal messages, Help centre.
- Tests: `apps/api/test/panel-admin-step3b.test.ts` (3), MFR `tests/admin.step3b.test.mjs` (3).

## Super admin step 4: feature switches, rewards, engagement, Teen Panel, data requests (24 Nov 2026)

- Panel side (kunalsharma-ai/MFR#53, merged, not deployed): a per-brand `FeatureSwitch` collection. Every money, legal
  and e-mail feature asks the switch when it acts. That covers redemptions, teen learning rewards, the prize draw,
  push, and the welcome, new-user, new-survey, birthday, lifecycle, weekly and expiry e-mails. The brand's kill switch
  turns them all off. The defaults are unchanged, so everything is still off on every brand.
- `/api/v1/admin` covers:
  - switches
  - the rewards catalogue and redemption queue
  - draws and offers
  - engagement tasks, ideas, stories and streaks
  - teens (turning 18, guardian links)
  - data requests (no code deletes anything)
- MADP: `RewardsAdminController`.
  - Switches: `switches.flip` plus the Super Admin role on that brand, with a reason.
  - Redemptions: marking one paid needs `payouts.approve`. At the brand's four-eyes amount, the admin who approved it
    can't also mark it paid. A teen's request needs `teen.read`.
  - Teen ideas need `teen.review`.
  - Turning 18 needs `teen.review` and `segments.manage`. A dry run comes first, and the real move is audited.
  - Data requests need `data_requests.manage`.
- Screens: Feature switches, Rewards, Engagement, Teen Panel (turning 18), Data requests.
- Tests: `apps/api/test/panel-admin-step4.test.ts` (5) and MFR `tests/admin.step4.test.mjs` (6).
- Nothing was switched on, sent or paid. Turning a switch on in production waits for Kunal.

## Marketing e-mail opt-in read (24 Nov 2026)

- Kunal's decision: only the explicit "Send me news and offers" box counts as `email_marketing` consent. The MFR
  "news-letter" profile answer and a `marketing` id in `User.terms` never do.
- Panel side: shared backend `User.marketingOptIn { granted, at, source, wording }` and `marketingOptInHistory`
  (kunalsharma-ai/MFR#54), sign-up forms in kunalsharma-ai/MHO#13. Both merged, not deployed.
- MADP (`mapConsents`): a tick is `granted`; unticked at sign-up is `denied`; switched off later (profile or admin) is
  `withdrawn`; never asked means no record, which counts as no. Evidence keeps the wording and source
  (`news-offers-v1@signup`), never more. Teens can't opt in at the panel.
- Members screen: a Marketing column, a filter (opted in, declined or withdrawn, never asked) passed to
  `/api/v1/admin/members?marketing=`, and the opt-in with its history on the member page.
- DEMO data: adults get an opt-in record from a separate random stream (about 30% opted in, a third never asked), so
  every other DEMO value is unchanged.
- Read path per panel: MFR and MHO read the field from `GET /api/v1/user` (the field is on the record). T2O has it
  since kunalsharma-ai/turn2opinion#31 (merged, not deployed): the changes feed's `MEMBER_FIELDS` includes
  `marketingOptIn` in the same shape, so the T2O sync reads it with no MADP change. The history is not in the feed.
- Tests: `packages/connectors/src/consents.test.ts` (4 new), and consent, engagement, automations and Supply360 now
  check that only opted-in members are planned or eligible.

## Super admin step 4b: Teen registration pipeline and turning 18 (24 Nov 2026)

Panel side is kunalsharma-ai/MFR#55 (merged, not deployed).

- **Teen registrations** (`/teens/registrations`) shows counts for all eleven statuses and the open registrations, with
  guardian e-mails masked. Support can approve a manual review, cancel an open registration, or renew an expired guardian
  invitation. Each needs a reason (`teen.review`) and is audited as `teen.registration.<action>`.
- **Turning 18** (`/teens`) has three lists: turning 18 in 30 days, waiting to accept adult terms, and every teen.
  - "Move now" asks for Consumer or Business Professional and needs `teen.review` and `segments.manage`.
  - "Close account" needs `teen.review`.
  - On the panel:
    - The 30-day notice and the guardian's "consent ended" e-mail sit behind the new `email_turning18` switch, which is off.
    - On the birthday the account pauses until the member accepts the adult terms on `/member/adult`. Parent-answered
      answers and guardian details are deleted on the move.
    - After 60 days the account closes. Points lapse and a delete request opens.
- Tests: `panel-admin-step4.test.ts` has 6 passing, against the stand-in panel. On MFR, `admin.step4b.test.mjs` has 8 passing.

## Super admin step 4c: switches per segment and country, money switches, prize machines (24 Nov 2026)

Panel side: kunalsharma-ai/MFR#56 (and #57), merged, not deployed. Before deploying, run
`node app/jobs/feature-switch-index.js` once per database (it drops the old unique index on FeatureSwitch).

- **Switches per segment and country.** The most specific rule wins (segment and country > segment > country > whole
  brand > default) and the kill switch still beats every rule. The board takes `?segment=&country=` and shows what
  members in that group get, which rule decided it, the narrower rules and each switch's effect text.
  `PUT /panel/switches/:key` takes `segment`, `country` and `value`; `on: null` removes a narrower rule. Audited as
  `switch.flip` / `switch.scope.remove` with the scope and number in before/after.
- **New switches:** points hold (days), points expiry, weekend multiplier (×), streak/challenge/referral bonuses (on by
  default because they pay today), prize machines (legal), WhatsApp, and the turning-18 e-mails key in the contract.
  Holds and multipliers only count from the moment a rule goes on, so points already earned are never moved back.
  There is no payout provider switch: payouts are manual until a provider is connected.
- **Prize machines** (module 7): one per segment (claw, lift, spiral) with prizes, odds, daily plays and countries.
  `GET /panel/prize-machines`, `PUT /panel/prize-machines/:segment` (rewards.manage, reason, audited
  `prize_machine.save`), `GET /panel/prize-machines/:segment/plays` (member ids only, audited). Teen prizes are never
  points, checked in MADP and again in the panel. Members see a machine only while it is live, their country is
  listed and the prize_machines switch is on for them.
- Tests: `panel-admin-step4.test.ts` 8 pass; MFR `tests/admin.step4c.test.mjs` 5 pass.
- Previews: `/mnt/project-files/madp/preview-console/step4c-switches/`.

## Questionnaire builder, screens 11 and 12 (24 Nov 2026)

- Builder (screen 11, Questions → Questionnaire builder): for one profile of the picked brand, order pages and questions,
  add questions from the segment's bank, set required, and set when each question shows. A preview answers as a member
  would and shows and hides questions by the panel's own rule.
- The logic is the panel's rule, not a new one: a question with a `parent` waits for that answer, and a choice question
  shows the options whose `parentValue` holds it. "Show X when P is yes" is X.parent = P with every option of X
  carrying parentValue ["yes"]. A typed question (number, text, date) with a parent shows once P has any answer; the
  builder says the panel can't limit it further. Per-answer option lists (state by country) are kept as they are.
- Checks before submit: unknown or duplicate questions, a parent after its child, loops, an answer that isn't one of
  the parent's options, values on a typed question, the teen topics on Teen Panel profiles (the panel's own guardrail
  still runs on write), and a parent outside the profile.
- Review and publish (screen 12): the draft lists the writes it will make, in order. qb.edit drafts and submits; a
  second admin with qb.publish approves or rejects (never their own); apply re-reads the profile and refuses if
  anything it touches changed, then writes through the existing admin routes (question, question options, profile
  pages) and opens a panel question bank version for review. Publishing that version stays on the question bank
  screen with the panel's own four-eyes rule.
- Nothing reaches the panel before approval. Drafts live in `questionnaire_draft` (migration 0017, `data_mode`, one
  open draft per profile). Every step is audited.
- No new panel endpoint: it reads `/api/v1/admin/profiles` and `/qb/export`, and `GET /questions/:name` for added
  questions.
- Tests: `packages/contracts/src/questionnaire.test.ts` (9) and `apps/api/test/questionnaire.test.ts` (16, T2O, MFR
  and MHO against a stand-in panel). Previews 80 to 85 use a preview-only stand-in panel with DEMO questions.

## Super admin step 5: reports and dashboards (24 Nov 2026)

The eleven reports from the spec, read from each panel's admin API (`GET /api/v1/admin/reports/:name`,
kunalsharma-ai/MFR#58, merged, not deployed) and registered in the report registry, so they show on Reports & exports
with CSV and Excel downloads like the others: panel health, sign-up funnel, teen pipeline (needs `teen.read`),
profile completion, survey performance, points and liability by segment (valued at each brand's points rate),
redemptions, quality, referrals, support and engagement. One block of rows per panel, never added across panels;
country rows blank counts below `MIN_CELL_SIZE`; a panel whose admin API is not connected gets a note instead of rows.
The panel returns aggregate counts only (no names or e-mails). Test: `panel-admin-step4.test.ts` (9 pass); MFR
`tests/admin.reports.test.mjs` (2 pass).

## Super admin step 6: T2O and MHO through the same console (24 Nov 2026)

All three brands use the same signed `/api/v1/admin`, and the brand comes from `x-madp-origin`. Step 6 shows that T2O
and MHO work on every console screen and that no brand ever sees or changes another brand's data.

- **Panel leak test** (`tests/admin.crossbrand.test.mjs`, kunalsharma-ai/MFR#59, merged, not deployed). It seeds the
  same DEMO data for T2O, MFR and MHO, with a marker in every field the console shows. Then it calls all 59 GET routes
  as each brand and fails on any other brand's marker, database id or e-mail. It also checks that each brand sees its
  own data on 21 lists. Another brand's id gets 404 on 12 detail reads and is refused on 45 write routes, and the
  other brand's rows are checked unchanged. A switch turned off on one brand stays on for the others, and an origin
  that isn't on the allow list gets 403.
- **Two fixes the test found:**
  - The `profile_completion` report listed every brand's profiles, because its query had no `origin`.
  - `GET /members/:id/quality` answered 200 for another brand's member. It now returns 404.
- **Console run.** A local panel backend held DEMO data for all three brands, and MADP had `T2O_ADMIN_API_BASE_URL`,
  `MFR_ADMIN_API_BASE_URL` and `MHO_ADMIN_API_BASE_URL` pointed at it. Twenty panel screens and reports were opened as
  each brand: 60 page loads, no errors, and no other brand's names, references or survey names. The previews are in
  `/mnt/project-files/madp/preview-console/step6-three-brands/`.
- **Member side too** (kunalsharma-ai/MFR#60, merged, not deployed). T2O, MFR and MHO share one database, so the
  older member-side reads now filter on the brand as well: profile status, the question list and its option counts,
  my surveys, feasibility, answer summaries and profile progress. The filter also applies inside `$lookup` and
  `$graphLookup`. In `tests/member.crossbrand.test.mjs`, all three brands use the same profile slug, question names and
  survey slug. The test has 6 cases, and 5 of them fail without the fix.
- **Deploy needs Kunal's go-ahead.** The secret and the three hostnames go into `MADP_ADMIN_API_SECRETS` and
  `MADP_ADMIN_API_ORIGINS` on the panel, and the three base URLs go into MADP.


## Expert verification queue (24 Nov 2026)

Professionals can ask to be shown as a verified expert, giving a LinkedIn link and/or a work e-mail. The new
**Expert verification** screen (Panel nav, `quality.manage`) lists the waiting requests oldest first, with tabs for
verified, declined and all. Each request opens with what the check needs: the LinkedIn link, the work e-mail (masked,
domain in full), the job title, completed surveys, quality score, and how many people at the same domain are already
verified.

- **Deciding.** Verify, or decline with a note the member sees. Both need a reason, which goes to the audit log and is
  kept as the panel's admin note. Only a waiting request can be decided, and only Professionals can be verified.
- **Audit and e-mail.** Every read is audited (`experts.queue.view`, `expert.view`), and so is every decision
  (`expert.verified`, `expert.declined`). Nothing is e-mailed.
- **Panel side.** `GET/POST /api/v1/admin/experts…` in kunalsharma-ai/MFR#61, merged, not deployed. That PR also counts
  MHO's `healthcare professional` category as Professional; it was treated as Consumer before.
- **Tests.** MFR `tests/admin.experts.test.mjs` (3) and the cross-brand test, and MADP `panel-admin-step4.test.ts` (10).
- **Previews.** `/mnt/project-files/madp/preview-console/expert-verification/`.

## Question registry editor (2026-11-26)

- **What.** The Question registry now has **Add a question** and an **Edit** button on every question
  (`/questions/edit`). One editor writes to any of T2O, MFR and MHO: tick the panels, pick the segments (turned into
  each panel's own category words by the segment rules), pick the kind of question from a catalogue of 11 kinds in 5
  groups, add answers, set the rules (required, member can edit, Other / None / Prefer not to say, money, width,
  exclusive answers, countries), set what it depends on (parent question, and for answer lists which parent answers),
  and link the registry copy to an attribute.
- **How it writes.** Through the existing question bank routes, once per ticked panel (brand picked per request), so
  `qb.edit` is checked and every write is audited per panel. No new panel endpoints; the panel repos are unchanged.
  Profile pages still go through the Questionnaire builder (second admin's review).
- **Type words.** `packages/contracts/src/question-types.ts` maps each kind to the word each panel already stores (MFR's
  short text is `open end single line`).
- **Member site design never changes** (Kunal, 2026-11-26). Only content is written: layout fields (width, icon, order)
  are never sent, and a kind a panel has never stored can't be picked or saved for that panel.
- **Not built, by choice.** Extra checks (min/max length, number range, pattern): Kunal declined panel changes.
- **Tests.** `question-types.test.ts` (7). Preview against a local stand-in panel:
  `/mnt/project-files/madp/preview-madp/question-editor/`. No live panel test yet.

## New-member alerts and Members table sort and filter (2026-11-26)

- **What.** A new sign-up on T2O, MFR or MHO shows in MADP with a chime and a pop-up, in the bell at the top (count per
  panel and per segment: Consumers, Teens, Patients and the rest, plus the latest sign-ups), as a badge on Members, and
  as big tiles on the dashboard and the Members screen. "Seen" per panel resets its count for that admin.
- **Where the numbers come from.** MADP's synced `panel_membership` (counts, segment, country and time only, nothing
  personal), so a sign-up shows after the next panel sync. Members who signed up more than 7 days ago never count, so a
  first import of an old panel doesn't ring. Teens are left out for admins without `teen.read`. Seen marks live in
  `admin_new_member_seen`. Routes: `GET /new-members`, `POST /new-members/seen`.
- **Members table.** Every column sorts (click the heading) and has its own filter under the heading, including a new
  birth-year range. The whole list is sorted by the panel backend once kunalsharma-ai/MFR#102 is deployed; until then
  MADP sorts the page shown and says so.
- **Tests.** `test/new-members.test.ts` (all three panels, seen marks, brand scoping, teens hidden), MFR
  `tests/admin.members.test.mjs` (sort and birth year). Preview: `/mnt/project-files/madp/preview-madp/new-members/`.
  No live test yet: needs the real sync on Kunal's server.

## Saved views, welcome journey and live activity (2026-11-26)

- **Saved views** (Members): save the current filters and sort under a name, per brand, optionally shared with the
  brand's admins; "last N days" keeps a rolling sign-up window. Filters only: a search for one person is never saved.
  Table `member_saved_view`, routes `/member-views`. Test `test/member-views.test.ts`.
- **Welcome journey** (Lifecycle automations): one click per panel sets up a New registration automation with day 1
  welcome, day 3 "finish your profile" (only while incomplete) and day 7 "take your first survey" from the panel's
  approved templates, and sends it to a second admin. Registration automations may now use survey-reminder
  templates. Sending stays off; runs are dry runs. Test in `test/automations.test.ts`.
- **Live activity** (`/activity`): sign-ups, survey completes, redemptions (MADP's synced copy) and new tickets (each
  panel's admin API) in one list for all three panels, polled every 20 seconds with a chime for new lines. No names,
  e-mails or ticket text; teens only with teen access. Test `test/activity.test.ts`.

## Members table: gender, age and Type column (2026-11-26)

- The Members table shows **Gender** (as the member gave it at sign-up), **Age** in whole years ("36 yr") and a
  **Type** column with the member's own question-bank answers for their segment, on T2O, MFR and MHO alike.
  Gender and age sort and filter on the whole list; the Segment filter now lists each panel's own categories (MHO:
  healthcare professional, care giver, patient) with their MADP segment names.
- Type rules are per brand (`member_type_rules`, migration 0027). Starting set from the real banks: T2O and MFR
  b2c `empstat` (Work), b2b `jobrole` (Designation); MHO healthcare professional `doc-expertise` (HCP type) and
  `specialty-area`, care giver `caregiving-situation` (shown as Home / Professional caregiver), patient
  `primary-health-condition-currently` (Condition, health data). Segment managers change them on the Members screen
  (`PUT /panel/members/type-columns`, audited with before and after).
- MHO answers are special-category: without `health.sensitive.read` MADP does not ask the panel for them at all, and
  says how many are hidden. Searches that read answers record the keys and `specialCategory` in the audit entry.
- Needs the panel change in MFR#103 (`gender`, `age`, `typeQuestions`, `gender` / `ageMin` / `ageMax`). Older panel
  builds leave the new columns empty ("—") and show the birth year instead of the age.
- Tests: `apps/api/test/member-types.test.ts` (4) and MFR `tests/admin.members.test.mjs`. Screenshots:
  `/mnt/project-files/madp/preview-madp/member-types/`.

## Download and upload across the console

- One Download button (Excel, CSV, PDF, Word) on about 40 screens: `apps/admin/src/components/files.tsx` posts the
  table on screen to `POST /api/v1/files/export/table` (or `/document` for a page). The file holds only what the screen
  showed, so masking, teen hiding and MHO health rules still apply. The data mode comes from the brand's connector and
  is printed on every file. `export.read` is needed, plus `export.pii` on screens listed `pii` in
  `packages/contracts/src/files.ts` (`EXPORT_SCREENS`), plus the screen's own read permission. Every download is
  audited as `screen.exported` (columns and row count, never values); a refusal is audited as `authz.denied`.
- Reports also download as PDF and Word. Writers: `apps/api/src/exports/writers.ts` (no new PDF/Word library beyond
  `pdf-lib` and `jszip`; PDF uses the standard fonts, so non-Latin text shows as `?` there; Excel and Word keep it).
- Uploads never save by themselves: `POST /api/v1/files/parse` reads a spreadsheet or Word file and the screen shows a
  preview first. Translations (Excel/CSV sheet per language, teen guardrail checked), site and legal pages (Word into
  the editor, still Save draft / review / four eyes), help centre (Excel rows saved as drafts), survey reconciliation
  (the client's list ticks Approve / Reject; the admin still gives a reason and presses Reconcile).
- Not done here: the Members table export belongs to the member tools work (bulk actions).
- Tests: `apps/api/src/exports/files.test.ts` (11) and `apps/api/test/files.test.ts` (6).
## Member tags and notes (2026-11-26)

- Admins tag members ("vip", "check payout") and keep notes on them, per brand, for T2O, MFR, MHO and added panels.
  Kept in MADP (`member_tag`, `member_note`, migration 0028, with data_mode), never sent to the panel.
- Members table: tag chips under each name (click one to filter) and a Tag filter; tagged lists read each member's
  list fields from the panel (never the member page's extra fields).
- Member page: "Tags and notes" card. Reading notes is audited (`members.notes_read`); note text stays out of the
  audit trail. Only the author deletes a note. Writes need `members.edit`; teen members need `teen.read`.
- Tests: `apps/api/test/member-tags.test.ts` (3).

## Members bulk actions and download (2026-11-26)

- Tick members on the Members table (or the whole page), then: add a tag, remove a tag, change segment, or download
  the ticked members or the whole filtered list (up to 2,000) as Excel or CSV. T2O, MFR, MHO and added panels alike.
- Every action asks for a reason (audit log). Segment changes go to the panel one member at a time and are audited
  per member as on the member page; teens and unknown ids are skipped and listed. `POST /member-bulk` (members.edit;
  segment also segments.manage), `POST /member-bulk/export` (members.read + export.read).
- Downloads hold masked e-mail and phone only, never the member page's full name; formula cells are neutralised;
  DEMO files are named `-DEMO` and carry a data_mode column.
- Tests: `apps/api/test/member-bulk.test.ts` (3). Screenshots: `/mnt/project-files/madp/preview-madp/tags-bulk/`.

## Duplicate and fraud alert (2026-11-26)

- A red shield next to the bell shows possible duplicate accounts per panel: same phone, same e-mail, or same name
  and birth date (the panel's duplicate finder, MFR#68). It turns red while a group has an account that signed up
  since the admin last looked; each panel row opens the Duplicates screen for that rule. T2O, MFR, MHO alike.
- `GET /fraud-alerts` returns counts and times only; each panel and rule is scanned at most every 10 minutes.
  `POST /fraud-alerts/seen` (table `admin_fraud_seen`, migration 0029). Admins without members.read see nothing.
- Same sign-up IP and same device (Kunal approved, 2026-11-26): the panel keeps only one-way HMAC hashes of the
  sign-up IP and device (MFR#104, not deployed yet). MADP asks for the `ip` and `device` rules too. A panel without
  them yet answers 400; the alert then leaves those counts out rather than calling the panel unreachable, and the
  Duplicates screen says the panel does not record them yet. Accounts from before the change never match.
- Tests: `apps/api/test/fraud-alerts.test.ts` (2).

## Win-back for quiet members (2026-11-26)

- Lifecycle automations has a "Win back quiet members" card per panel (T2O, MFR, MHO alike): how many members had no
  activity for 30, 60 and 90 days (the panel's own member search with `inactiveSince`, teens left out, cached 10
  minutes, totals only, needs members.read on that panel). Each count opens that list on Members.
- "Draft the 3 mailers" makes re-engagement templates `win-back-30/60/90` with ready copy, the legal footer and the
  unsubscribe and preference links, as drafts only. No points are promised and nothing hints at health.
- "Set up" builds the Win-back journey (an inactivity automation, steps 30/60/90, at least 25 days apart) from the
  approved versions and sends it to a second admin. Runs stay dry runs; nothing is sent while sending is off.
- Routes: `GET /communications/automations/win-back`, `POST .../win-back/drafts`, `POST .../win-back`.
- Tests: `apps/api/test/win-back.test.ts` (3). Screenshots: `madp/preview-madp/win-back/`.

## Member health score (2026-11-26)

- Every member gets a 0 to 100 health score from what the panel's member list already shows, the same on every
  panel: recent activity 40, answer quality 30, verified e-mail and phone 15, account standing 15. Bands: Healthy 75+,
  Okay 50+, At risk 25+, Critical (and always Critical when suspended or banned). Nothing health-related is used.
- Shown as a ring in a Health column on Members (hover for each part), as a breakdown on the member page, and as two
  columns in the Members Excel/CSV download. `packages/contracts/src/member-health.ts`, tests in
  `member-health.test.ts` (4).

## Auto reminders and message channels (2026-11-26)

- New screen **Communications → Auto reminders** (`/communications/reminders`), for one brand at a time (T2O, MFR or
  MHO). Admins pick which reminders are on (password not set, terms not accepted, no profile yet, profiles still open,
  surveys waiting, first survey, points to redeem, streak about to break), every how many days, at most how many times,
  and the gap between any two reminders to one member. A reason is required and every change is audited with a diff
  (`reminders.settings_changed`). "Who is due now?" asks the panel for a dry run: counts only, nothing is sent.
- **Message channels** on the same screen: Super Admin (brands.manage) enters the WhatsApp (Twilio or Meta Cloud API)
  and SMS (Twilio or MSG91) provider keys, sender and template ids per reminder. Keys go straight to the panel, which
  stores them encrypted (AES-256-GCM) and shows only the last four characters. "Check connection" sends no message.
  Audit entries never hold a key (`channels.provider_saved/checked/removed`).
- Panel side is MFR#105 (the shared panel backend): reminder rules, branded mailers with each brand's logo, the
  dashboard notice that always goes out, and e-mail, push, WhatsApp and SMS by the member's own choice. Sending stays
  behind the `email_reminders`, `push`, `whatsapp` and `sms` switches, all off by default. Teens are never included.
- Tests: `apps/api/test/reminders.test.ts` (3, a stand-in panel for all three brands); MFR `tests/reminders.test.mjs`
  (6). The screen was checked against the real MFR#105 code with DEMO data on all routes (save, dry run, provider
  save). Real WhatsApp/SMS sending is not verified: it needs Kunal's provider accounts.

## Daily summary (2026-11-27)

- New screen **Overview → Daily summary** (`/daily-summary`, API `GET /api/v1/daily-summary?day=YYYY-MM-DD`). For each
  panel the admin can see (T2O, MFR, MHO and any added panel): sign-ups by segment and country, survey completes,
  members who completed a survey, points earned and redemptions for one day (midnight to midnight India time), each
  compared with the day before, the 7-day sign-up average and a 14-day trend chart. It opens on yesterday and steps
  back or forward a day. Counts only; teens only with teen.read; redemptions only with points.read.
- Built from MADP's synced copy, so it is as fresh as the last sync. No panel change was needed.
- Tests: `apps/api/test/daily-summary.test.ts` (2).
- Also fixed two leftovers of a merge on `main` that stopped the API and admin typechecks: the Members export now
  uses the shared `writeReport`, the member page shows the health score and tags and notes once in its tabbed layout,
  and the duplicates page no longer asks the panel twice.

## Admin alert rules (2026-11-27)

- New screen **Overview → Alert rules** (`/alert-rules`) and an amber siren next to the bell. Each admin sets their
  own rules: what to watch (new sign-ups, optionally one segment; survey completes; redemptions; points redeemed),
  one panel or each panel they can see, the last hour or the last 24 hours, above or below a number. The siren shows
  the rules firing now and chimes when a new one starts; a rule can be muted for 4 hours, turned off, edited or
  removed. Creating, changing and removing a rule is audited.
- API `GET/POST /api/v1/alert-rules`, `PUT /alert-rules/:id`, `POST /alert-rules/:id/mute`, `POST /alert-rules/:id/remove`;
  table `admin_alert_rule` (migration 0030, settings only, no panel data). Counts come from MADP's synced copy;
  teens only with teen.read, redemption rules only with points.read. Nothing is sent outside the console.
- Tests: `apps/api/test/alert-rules.test.ts` (2).

## Panel API Contract 1.0.0 (2026-11-27)

- Kunal asked for one common API contract that any panel (T2O, MFR, MHO or a new one) can follow to work with MADP,
  based on T2O's API concepts. New package `packages/panel-contract`: every panel route (11 read and sync, 138 signed
  admin operations, 149 in all, in 40 capabilities), the T2O record shapes, the signing scheme, capability discovery
  (`GET /api/v1/contract`, the one new route), a read-only conformance kit (CLI and console) and an in-memory reference
  panel with DEMO data. Docs: `docs/PANEL_API_CONTRACT.md`; generated `docs/panel-contract/openapi.v1.json` and
  `ROUTES.md`.
- `packages/connectors` now builds every path from the contract. `PanelAdminService.call` refuses a route outside the
  contract and answers `501 capability_not_supported` for a capability the panel did not declare, before calling it.
- Panel connections: **Check contract** saves what the panel declares (migration 0031, no personal data) and **Run
  conformance** runs the kit; member-data routes only after live sync is approved. Until a check passes MADP assumes
  the shared backend's capabilities, so T2O, MFR and MHO work as before.
- Tests: `packages/panel-contract/src/contract.test.ts` (23), `packages/connectors/src/contract.test.ts` (8, including a
  scan of every panel call in `apps/api`), `apps/api/test/panel-contract.test.ts` (4).
- Not done yet: the shared backend does not serve `GET /api/v1/contract`; that panel-repo change needs Kunal's approval.
  No live conformance run: the panels are not live.

## Delete members, Archive, restore and permanent delete (2026-11-30)

- Kunal asked for a Delete option on duplicate entries and everywhere members need one, an Archive menu where a delete
  can be restored for 30 days, and a permanent delete there. Panel API Contract 1.3.0: optional capability
  `admin.members.delete`, routes `POST /api/v1/admin/members/{id}/delete`, `/undelete` and `/purge`.
- Delete is soft: the panel sets status `deleted`, blocks sign-in and hides the member from the list, duplicate checks,
  mailings and audiences; nothing is erased or moved. Restore puts back the old status within 30 days. Permanent delete
  (only a deleted member, `members.status` and `privacy.execute`, and a different admin from the one who deleted,
  `409 four_eyes`) removes the member record, profile answers, sign-in codes and teen registration; the ledger keeps
  the id only; tombstones tell MADP's sync to drop its copy. Every step needs a reason and is in the audit log.
- Console: Delete on each duplicate row, "delete the duplicates instead" in the merge-all card, Delete on the member
  page, Delete in the Members bulk bar; new **Archive** page (`/members/archive`) with Deleted (days left, Restore,
  Delete permanently with typed DELETE) and Archived (inactive, Restore) tabs.
- Panel side: kunalsharma-ai/MFR#136 (shared backend). T2O and MHO run their own backends without member status
  routes yet, so they answer 501 for delete until those are ported (their duplicates search is not ported either).
- Content Archive (`admin.trash`): Delete on saved audiences, surveys (not live), portal messages (not sent), help
  articles, reward items, ended offers, cancelled draws, engagement tasks and stories. They go to the Archive's
  **Deleted content** tab, with Restore (30 days) and Delete permanently (second admin). Each kind needs the permission
  that manages it. Panel side: kunalsharma-ai/MFR `app/admin/trash.js`. Profile questions are not in it yet: they are
  tied to answers and profile pages.
- Tests: `apps/api/test/member-delete.test.ts` (3), `apps/api/test/trash.test.ts` (2), MFR `tests/admin.delete.test.mjs`
  (5) and `tests/admin.trash.test.mjs` (5).

## Ticket desk with quick actions, full contact for pii.view (2026-11-30)

- Kunal asked for a more usable Ticket desk with immediate actions, and for the full e-mail and phone instead of masked
  values. Contract (no version change, optional query): `full=1` on members, member, duplicates, tickets and ticket;
  `tag` (`account_deletion`, `duplicate`) and `status=overdue` on tickets. MADP sends `full=1` only for admins with
  `pii.view` (Super Admin by default) and the audit entry records `fullContact: true`; other roles still see masked
  values.
- Console: summary tiles (New, Open, Pending, Overdue, Account deletion, Resolved today) that are also filters, status
  and tag chips, search on subject, ticket no., name or e-mail. Rows show a preview, tags, age in red when overdue, and
  Reply / Take / Resolve / Close duplicate. Ticked rows take bulk assign, pending, resolve and priority. A side panel
  shows the contact with copy buttons, the conversation, ready replies, status, priority and assignment, and Delete for
  account-deletion requests. New-member popups are smaller, at most two, and hide after 6 seconds.
- Panel side: kunalsharma-ai/MFR branch `claude/ticket-desk-full-contact` (shared backend). T2O and MHO need the same
  port; until then they ignore `full` and `tag`.
- Tests: `apps/api/test/panel-admin-step3b.test.ts` (full only for pii.view, filters pass through, audit), MFR
  `tests/admin.step3b.test.mjs` and `tests/admin.members.test.mjs`.

## Teen registrations you can act on (2026-11-30)

- Kunal asked for the Teen registrations page to be one he can act on, not only read. Contract 1.4.0 (also covers the
  Ticket desk query parameters above): `GET /admin/teens/registrations` takes `expiring`, `stuckDays`, `birthYear`, `q`
  and `full`, and answers with a `todo` summary and each item's `daysWaiting` and `timeline`. New action `remind`: a
  fresh guardian link by e-mail, only while the brand's console e-mail switch (`email_admin_actions`) is on, otherwise
  409 `email_off`.
- Console: a To do today box (manual review, links ending within 48 h, stuck 3+ days, expired links), the pipeline
  as a flow with the share that went on from each step, search and filters, rows with Approve / Reject (manual review),
  Remind guardian, Renew link, Cancel and Profile, bulk remind, renew and cancel with one reason, and a side panel with
  the timeline and the guardian's contact. Guardian e-mails are full only for `pii.view`, audited.
- Not built: "copy link". A guardian link opened by anyone marks the guardian's e-mail as verified, so handing it to
  an admin would weaken the consent check. Remind sends it to the guardian instead.
- Panel side: kunalsharma-ai/MFR branch `claude/teen-pipeline-actions`. T2O and MHO need the same port.
- Tests: `apps/api/test/panel-admin-step4.test.ts` (filters pass through, full only for pii.view, remind), MFR
  `tests/admin.step4b.test.mjs` (filters, to-do counts, timeline, remind behind the switch).

## Profiles page you can act on (2026-11-30)

- Kunal found the Profiles page hard to read and use. Now: segment tabs; summary tiles (profiles on, finish rate,
  lowest finish, nobody started, no minutes set) that filter the list; one list with icon, name, questions, points,
  minutes, finish-rate bar, the question where most stop (opens it in the Question bank) and an On/Off switch;
  flags with quick fixes (estimate minutes from the number of questions); drag or arrows to reorder; tick rows to
  switch on or off; every change collects in one Save bar with one reason for the audit log. A side panel shows the
  funnel (members, started, finished), the five questions where most stop, and the settings. The About You lock shows,
  per segment, what a member finishes first and how many profiles open after, and is changed by picking chips.
- Panel side: kunalsharma-ai/MFR branch `claude/profile-stops` adds `stops` (top five stop questions) to the completion
  report; without it the page shows the one drop-off question it had before.

## Audience explorer you can click through (2026-11-30)

- Kunal found the explorer hard to use. Now the count changes as you click (no Count button) and shows how much it
  moved; a chip line shows every filter with × to remove it; countries are picked by name with flags (several at
  once); age group and gender chips; every bar (panel, segment, age, gender, country) is also a filter. New visuals:
  people in more than one panel, age columns, gender donut, and the globe beside the countries. Save search keeps the
  filters for the team (never a list of people), Download gives the breakdown numbers, and Draft a message makes a
  campaign draft in the Engagement studio (nothing is sent; it still needs approval and dry runs). Recent searches are
  kept on the device. The feasibility helper was left out at Kunal's request.
- API (MADP only, no panel contract change): `ageBands` and `genders` on counts, geo and overlap; `byAge` and
  `byGender` on counts (from `master_person.birth_year` and `gender`, folded to female, male, other, not given);
  `GET/POST /audience/saved` and `DELETE /audience/saved/:id` (author or Super Admin, audited); new table
  `saved_audience` (filters only, so no `data_mode`).
- Tests: `apps/api/test/audience-explorer.test.ts`.

## Audience segments you can understand at a glance (2026-11-30)

- Kunal found the segments table hard to follow. Now: tiles (active segments, memberships, joined in 30 days, things
  to check); a "Needs a look" list (panel values that join no segment with Add a rule, empty segments, segments with
  no active rule); panel tabs and search; one 3D card per segment with people, a 12-week trend, a panel split bar and
  "Comes from" chips; an animated flow from panel values to segments; a grid of who is in two segments. A side panel
  per segment has Overview (trend, panels, age, gender, top countries; clicks open the explorer), Rules (with how many
  people came in through each, technical details folded away), Overlap and History (audit log with reasons). Edit,
  Archive, Restore and Delete sit in a ⋯ menu and each asks for a reason and says what will happen. Add a rule is a
  three-step panel with a live preview; Add a segment has templates (Students, IT decision makers, Small business
  owners, Parents, Gamers).
- API: `GET /audience-segments/insights` (connectors.read and audience.counts.read; history only with audit.read) and
  `GET /audience-segments/rules/preview`. No panel contract change.
- Tests: `apps/api/test/audience-explorer.test.ts` (insights and preview on all three panels).

## Geography & overlap made simple (2026-11-30)

- Kunal found the page hard to read. Now: panel and segment chips apply straight away (no Show button); tiles for
  people here, countries reached, top place share, people in 2+ panels and location not given; World › country ›
  state breadcrumb; the world map at world level and 3D columns of the top states or cities below it; places with
  fewer than the minimum folded into one "N more" line; a Venn diagram of panel overlap; pick a segment to see who
  else its people are; local time now for the main time zones with a good-time-to-send badge; Open in explorer, Save
  search and Download.
- Data: country names ("India", "india") fold into their code and old time zone names (Asia/Calcutta) into the
  current one, both at sync (`normaliseCountry`, `normaliseTimezone` in `packages/contracts/src/places.ts`) and when
  counting rows synced earlier; a country filter also matches those older rows.
- Tests: `packages/contracts/src/places.test.ts`, `apps/api/test/audience-explorer.test.ts` (geography folding).

## Panellist directory you can use at a glance (2026-11-30)

- Six tiles that act as filters: people, verified e-mail, in 2+ panels, teens, under 18 but not in Teens, no location
  (`GET /panellists/summary`, same filters as the list, plus the top countries folded by `normaliseCountry`).
- Live chips for panel, segment, country (with flags and counts), age band, verified, teens, 2+ panels, membership and
  guardian consent; the address updates so a view can be shared.
- One search box: exact member id, ref or e-mail (by keyed hash), or the start of a member id, ref, city or state.
  Names are encrypted and cannot be searched; the screen says so.
- Readable cards ("MFR + T2O member, 43 years, London, United Kingdom") with an age avatar in the panel colour and a
  verified tick, or a table with column sort (newest, age, country).
- Needs-a-look chips per row (under 18 not in Teens, e-mail not verified, no location, no birth year) and an "only
  these" filter (`issue=`).
- Side panel per person with Open full profile (audited as before) and People like this (explorer link).
- Tick people and download only them; Load more with "30 of 582" (keyset by id, offset for other sorts).
- E-mails stay masked everywhere. Tests: `apps/api/test/audience-explorer.test.ts` (summary vs list on all three
  panels, issue filters, prefix search, sort and offset paging).

## Connectors & sync made simple (2026-12-01)

- One card per panel: logo, health in plain words (Connected, Slow, Not reachable), a ring with how many source
  capabilities are ready, last sync as "2 min ago", the next scheduled sync, what the last sync brought, and one main
  button (Sync now). Test run and Full import sit under More.
- What MADP can read: a side panel lists each capability in plain words (Ready, Partly ready, Not there yet); the audit
  evidence is behind "Show technical details".
- Alerts on top: last sync failed, could-not-read answer groups (Try again), answers waiting for their member, an
  import that stopped part-way. Errors are explained in plain words with a fix link (`lib/sync-errors.ts`).
- Test run result card (nothing saved) with "Run the real import"; live import progress with steps (questions, members
  and answers, saving) read from the job's counts, which the import now writes as it goes (`counts.stage`).
- Freshness meters per stream, a last-24-hours sentence per panel, a 24-hour dot timeline and a 7-day per-panel chart
  (`GET /imports/activity`, each row with its data mode so DEMO runs never count for a live panel).
- Sync history in plain rows, with panel and status chips; syncs with no changes fold into one line; a run opens a side
  panel; Load older (`GET /imports?limit&before&panel`).
- Rule-based alert after three failed saved runs in a row (`GET /sync-alerts`): a red plug in the header and a card on
  the dashboard. Test runs never count; it clears after the next good run.
- Tests: `apps/api/test/connectors-screen.test.ts` (all three panels). Checked at 1440, 820 and 390 px wide.

## Sessions & tokens: the owner decides sign-in limits (2026-12-01)

- New Governance screen **Sessions & tokens** (global Super Admin only): pick the idle time (15 min to 30 days, or
  Never) and the longest sign-in (8 hours to 1 year, or Never), with a reason. Saved in `session_policy` (migration
  0033) and enforced by the API on every request, so it applies to sessions already open. Defaults until saved:
  `ADMIN_IDLE_MINUTES` and `AUTH_TOKEN_TTL_MINUTES`.
- Signed in now: every open session with device, IP, sign-in and last activity; sign out one session or everyone else.
- The console's cookie no longer ends the session after one hour; the API alone decides (`GET/PUT
  /security/session-policy`, `GET /security/sessions`, `POST /security/sessions/revoke`, all audited).
- Tests: `apps/api/test/session-policy.test.ts`.
## Question bank redesign (2026-12-01)

- `GET /panel/qb/overview` (qb.read): the brand's whole bank summed up from the panel's own export (folder, option
  count, languages, profiles, problems per question, plus counts). Kept 3 minutes per brand and dropped on any write
  made through MADP. No member data, so not audited as an export. Tested in `test/bank-overview.test.ts`.
- Question bank screen: tiles that filter (all, single, multiple, written, teens, need a fix), colourful topic folders,
  instant search, segment and problem chips, natural order (automobile2 before automobile10), numbered pages, a family
  tree of parent and follow-up questions, and a side panel showing the question on a phone with its answers.
- Question editor: four steps (Wording, Answers, Who & when, Translations), answer rows with add, order, remove and
  "show only if they picked", the rule as a sentence with a parent search, segment pills, technical settings folded
  away, a live phone preview, and translations side by side with the English and a language picker.

## Mapping workbench redesign (2026-12-01)

- `GET /mappings/workbench` (mappings.review): every panel question with its options, answer total (a count only),
  topic folder, who decided it, and up to three rule-based suggestions (shared words, same key, or the import's own
  suggestion; no AI). Also the common questions with the panels and values already linked, folder owners, active admins
  and the last 60 mapping decisions.
- `POST /mappings/:id/decision` takes `reopen` (Undo): the question goes back to pending with no attribute, value map or
  decider. Audited as `mapping.reopen`.
- `POST /mappings/attributes` makes a new common question (audited, links nothing). `PUT /mappings/assignments` gives a
  topic folder to one admin (new table `mapping_assignment`, migration 0034, audited).
- Screen: progress ring and counts, card view with suggestions as % chips, a common-question search, answer options side
  by side with auto-matching and a mismatch warning, audience impact, bulk approve and "approve all 95%+" (each still its
  own audited decision, with Undo all), topic folders with owners, parallel view (rows are common questions, columns
  are panels, options lined up, "Link" in empty cells), focus mode with keys A/N/X/S, phone swipe and confetti, and a
  history drawer with Undo.
- Tests: `src/registry/workbench.test.ts`, `test/mapping-workbench.test.ts`.

## Questionnaire builder redesign (2026-12-01)

- Home: a three-step guide (pick a profile, make changes, get it approved), "where is this question asked" search
  over the bank overview, profile cards per segment with question count and time estimate, a start-draft dialog
  with ready ideas, a drafts board by stage, and a first-time guide when there are no drafts.
- Draft: an approval tracker (started, sent, approved or sent back with the comment, sent to the panel), the
  changes for the panel with added and removed questions, and the approve or send-back buttons beside them.
- Editor: page cards, drag questions within and between pages, add a question by search, show rules as a
  sentence with answer chips, required as a switch, removed questions shown struck out with put back, undo and
  redo (Ctrl+Z), auto-save, a live problem checker with "Show me", time per page, and a phone to answer as a
  member page by page.

## Profile freshness redesign (2026-12-01)

- `GET /profiles/freshness` now also gives, per panel: a 0-100 health score (profiled 35%, up to date 40%, half the bank
  answered 25%), rule-based advice ("what to do now"), topic folders with their age limit, the biggest-impact old
  answers (weighted by questionnaires and links to common questions), a year of answer updates per day, and goals.
  `?segment=` narrows everything to one audience segment. Health answers stay hidden without health access. The
  unfiltered view saves one row per panel per day (`freshness_snapshot`) for the 90-day trend.
- `GET /profiles/freshness/weekly`: this week against last week, for the dashboard card (red when below a goal).
- `PUT /profiles/freshness/goals` and `PUT /profiles/freshness/rules` ("ask again after N days" per topic, one panel or
  all; MADP's own numbers only, nothing changes on the panel). Audited.
- `POST /profiles/freshness/reminder-draft`: makes a `stale_profile` automation draft (new trigger: newest answer older
  than the step's days) with the panel's newest profile-recovery message. It still needs submit, a second admin's
  approval and switching on in Lifecycle automations.
- `POST /profiles/freshness/offers` and `/offers/:id/decision`: bonus-points offer drafts with four eyes. MADP records
  the decision only; no points move.
- `GET /profiles/freshness/member/:personId?panel=`: one member's answers with their age (panellists.read, audited).
- Reminder results: members each profile reminder really contacted and how many updated an answer afterwards.
- Migration 0035 (`freshness_snapshot`, `freshness_goal`, `freshness_rule`, `freshness_offer`).
- Tests: `src/profiles/freshness-rules.test.ts`, `test/freshness.test.ts`.

## Verification & quality redesign (2026-12-01)
Kunal approved points 1-24 for the Verification & data quality screen. Everything stays rule-based and four-eyes.
- Score: a member's trust starts at 100 and loses fixed points per failing check (`verification/quality-rules.ts`);
  a panel's quality score is the average. Green from 80, amber from 60, red below. Panels side by side with rings,
  30-day trend (`quality_snapshot`, saved when the full page is opened) and goals (`quality_goal`).
- "What to fix today": advice cards sorted by points lost; passing checks fold into green ticks. Buttons: preview
  the time-zone-from-country fix (single-zone countries only), show duplicate e-mail groups (masked ids, link to
  Identity review), a "please check your details" reminder (automation draft, sends nothing), or see the members.
- Fixes (`quality_fix`) and sentence rules (`quality_rule`, "when a member has X, take N points off") are drafts;
  a second admin approves (403 for the drafter). An approved fix changes MADP's copy only, never the panel.
- Members list with traffic lights and filter chips, bulk tray (Identity review, reminder draft, CSV), and a trust
  card (audited `verification.member.read`). "Check before a survey" narrows everything to one audience segment.
- Proof board in four columns (waiting, approved, runs out within 30 days, rejected), a 3-step add-proof wizard,
  "My reviews" with A / R keys and phone swipe, team streaks and badges, a 4-step tour and an "i" on the page.
- Routes: `GET /verification/overview|team|members|member/:id|duplicates`, `PUT /verification/goals`,
  `POST /verification/rules(/:id/decision)`, `POST /verification/fixes(/preview|/:id/decision)`,
  `POST /verification/reminder-draft`. Tests: `src/verification/quality-rules.test.ts` (4) and 4 new cases in
  `test/verification.test.ts` (all three panels in the overview).

## Networks redesign (2026-12-01)
Kunal approved points 1-24 for the Networks screen. Imports and live sync still need approval.
- Add a network from the page (2-step wizard; the panel is created as `sourceType: inbox`), a 5-step guide, network
  cards with a traffic light and a 7-step checklist ring, search and filter chips, and an empty-state button.
- Upload: pick questions, members or answers; drag and drop with a progress bar; columns matched by name with a
  dropdown per column (required first). The choices are saved per network and kind (`network_column_map`) when a
  file is imported, so the next file maps itself. The dry run returns the first 10 rows as ok or not
  (`preview`, values never echoed); the browser shows them beside your own cells. Failed rows can be downloaded or
  fixed in place (CSV) and checked again. A successful import shows a summary with confetti and, for questions, a
  link to the Mapping workbench.
- Live push: address and a ready curl example to copy, a readiness list, and a signature checker that runs in the
  browser (the key never leaves the page). A partner guide (Markdown) is downloaded for Kunal to send himself.
- Compare: members per panel next to T2O, MFR and MHO, and how many of the network's members are already in each
  panel after identity matching (counts only).
- History as a timeline with download. Upload schedule ("expect data every N days", `network_schedule`) is a draft
  until a second Super Admin approves; it only drives the red "no new data" alert (7 days without a schedule).
- Tests: 2 new cases in `test/networks.test.ts` (mapping memory and row preview; schedule four eyes).

## Panel token lifetime and renew (2026-12-01)

- Kunal wants to decide himself how long the T2O/MFR/MHO integration token lasts, including never, and to renew it from
  the console. Panel API Contract 1.5.0 adds the optional capability `admin.token` (`GET /api/v1/admin/token`,
  `POST /api/v1/admin/token/renew`). The panels use their Integrated Applications token: renewing makes the app's next
  token, and the old one stops after a 10-minute grace time. A "never" token still stops when the app is switched off.
  Panel code: kunalsharma-ai/turn2opinion (also gains Integrated Applications), kunalsharma-ai/MFR, kunalsharma-ai/MHO.
  Not deployed.
- Panel connections, step 2, has a Token lifetime card: pick 30 days to 2 years, any number of days, or Never; turn on
  auto-renew 3 to 30 days before the end; Renew now. A lifetime change is a normal connection change (authenticator
  code, four eyes with a second Super Admin); Renew now needs the code. MADP renews on its own once an hour checks a
  token is inside the window (retry after 6 hours on failure). The token never reaches the screen, logs or audit trail.

## T2O and MHO panel sections (issues #131-#134, 2026-12-01)

- #133: the More menu on Connectors & sync cards opened into the card's clipped area. It now opens upward, above the
  neighbouring cards, and closes on Escape or an outside click (MADP#135).
- #134, #131, #132: T2O and MHO only served members, question bank, profiles and token renew, so Segments & audiences,
  Surveys, Points, Quality/Referrals, Ticket desk and Teen Panel had nothing to show. Kunal chose option A: each panel's
  own records, no copy of the MFR engine. kunalsharma-ai/turn2opinion#79 and kunalsharma-ai/MHO#63 add
  `admin.segments`, `admin.audiences`, `admin.surveys`, `admin.points`, `admin.quality`, `admin.tickets` and
  `admin.teens` (teen actions other than MHO's revoke-links answer 501). MHO's member ledger now reads MHO's own Reward
  rows. Not deployed.
- Profiles and the new-survey form now list each panel's own segments (MHO: healthcare professional, patient, care
  giver, minor patient; T2O's teen segment is `minor`), so MHO's Profiles screen is no longer empty. A feature a panel
  does not offer now shows "doesn't offer this screen yet" instead of an error page.
- Checked live against local copies of the T2O and MHO backends with DEMO data: every one of these screens loads for
  both. Experts, rewards catalogue, draws, offers, engagement, messages and help stay MFR-only.

## Reports from MADP's own copy for T2O and MHO (2026-12-01)

Kunal: no changes inside the panels, but MADP should show their data. Panel health, Survey performance and Quality
now come from MADP's synced copy (members, survey responses, quality scores) for any panel that does not serve the
report itself (its admin API is not connected, does not declare `admin.reports`, or has no such route). Each such
block says so in the report notes. The other panel reports still need the panel's own admin API.
The member page's "Surveys, points & engagement" tab works the same way: for a panel without the member engagement
routes, MADP shows the member's surveys, points (reward ledger) and activity days from its synced copy, read-only,
with a note saying so (`apps/api/src/panel-admin/member-copy.ts`).

### Engagement streaks, Rewards and Data requests for T2O and MHO from MADP's copy (2026-12-01)

Kunal's rule: no changes inside the panels. Where a panel's admin API has no route for a screen (501 from the
contract check, or 404 from an older backend), MADP now answers from what it holds itself, marked
`source: 'madp_copy'` and read-only (`apps/api/src/panel-admin/panel-copy.ts`):

- Engagement streaks: a streak day is a day with survey activity (synced `survey_participation`).
- Rewards: the points members redeemed, from the synced `reward_ledger` (`bucket = 'redeemed'`). No queue, payout
  details or switches, so nothing can be approved or paid there.
- Data requests: MADP's own `privacy_request` rows that name the panel, without names or e-mails; they are worked on
  Privacy.

Cards whose data MADP has no copy of (reward catalogue, prize draws, bonus offers, polls/tasks, stories, ideas) now
say so on their own card instead of hiding the whole screen. Experts, Help centre and Site & legal pages still need
the panel to serve them. Test: `apps/api/test/panel-copy.test.ts` (T2O and MHO).

## Automated support tickets, MADP side (2026-12-02)

Kunal's "MADP Automated Support Ticket System — Build Specification", built on the MADP side for all three panels
(`docs/SUPPORT_AUTOMATION.md`): 24 support tables (migrations 0040, 0041), a rule engine with no AI (intent detection
with synonyms and spelling fixes, ordered rules on the member's data, strict templates, masking), the starter bank (24
intents, every rule with a fixture, about 60 reply templates in two versions, limits, FAQ), the signed Ticket API for
panels, the agent desk (take over, hand back, replies, notes, approval drafts, "Turn into rule"), automation switches,
limits with finance sign-off, e-mail outbox and reply-by-e-mail (held until a Super Admin switches sending on),
background jobs, reports and the weekly unmatched review, CSV import with dry run, the replay test and the launch check.
Contract 1.6.0 adds two optional panel routes (support status and actions); no panel serves them yet, so live tickets
go to a person until a panel does. Tested on DEMO: `apps/api/src/support/engine/engine.test.ts`,
`apps/api/test/support.test.ts`. Not deployed; no message sent.

## Quality thresholds from MADP (2026-12-04)

Kunal asked to manage the quality-score numbers of all three panels from MADP. New screen Panel → Quality thresholds
(`docs/QUALITY_THRESHOLDS.md`): per panel, with a reason, four eyes and audit. MADP's own numbers (flag limit, the
points each rule suggests, a new survey's minimum score) apply on approval. The panel numbers (scale, starting score,
tiers, +per profile, +per survey) are stored in MADP and sent through the new optional contract capability
`admin.quality_settings` (contract 1.7.0) once a panel serves it; none does yet, and no panel repo was changed.
Tested on DEMO for T2O, MFR and MHO (`apps/api/test/quality-thresholds.test.ts`). Not deployed.

## Edit member details from MADP (2026-12-07)

Kunal asked that a member's phone, name or other details, when the member asks, are changed from MADP. Members → a
member → Edit details changes name, gender and timezone (existing `admin.members` route) and, with `pii.view`, e-mail,
phone, date of birth and address through the new optional capability `admin.members.contact` (contract 1.9.0,
`docs/MEMBER_DETAILS_EDIT.md`). Reason, ticket number and audit with masked values; the panel validates, refuses an
e-mail or phone another member uses and asks for verification again. Support tickets have a "Change member details"
button. Panel routes in turn2opinion, MFR and MHO (code only). Tested with a stand-in panel for all three brands
(`apps/api/test/member-contact.test.ts`) and in each panel's own tests. Not deployed.

## New profile and one answer at a time from MADP (2026-12-08)

Kunal asked to add a whole new profile and to add or change single answers of a question from MADP, for T2O, MFR and
MHO, without slowing the sites down. Contract 1.10.0 adds `admin.profiles.create` and `admin.question_bank.option`
(panel routes in turn2opinion, MFR and MHO, code only). Profiles → New profile adds a profile switched off and empty
(reason, audit `qb.profile.create`) and opens the questionnaire builder for it; its questions go in through the usual
four-eyes draft, and it is switched on from Profiles. The builder opens an empty profile from the admin list without
reading the bank export. On a long answer list (more than 2,000 answers, e.g. city) the question page now has Add an
answer, Edit and Retire per row, each with a reason (audit `qb.option.add`, `qb.option.update`, `qb.option.retire`);
the value of an answer never changes and a retired answer is hidden, not deleted. A panel build without 1.10.0 shows
a plain message and nothing is sent. Tested with a stand-in panel for all three brands
(`apps/api/test/profile-create-one-answer.test.ts`) and in each panel's own tests. Not deployed.

## Social follows in MADP (2026-12-08)

Kunal asked where members' "follow us on social media / verify" requests go, and to bring them into MADP for all
three panels. Audit: no panel sent them anywhere external; each kept them on its own backend. T2O saved them as
pending but nothing could decide them (its /admin/socials page called a PUT that did not exist), so no points were
ever paid; it also listed every member's requests to any signed-in member and stored screenshots under a guessable
public name. MFR had no routes at all, so its admin page was empty and its member site had no form. MHO had a full
flow but MADP only saw a "+50 other" reward line.

Contract 1.11.0 adds `admin.social_follows` (panel routes in turn2opinion, MFR and MHO, code only; MFR also gets the
member routes and a "Follow us and earn" card on Referrals). New console screen Panel → Social follows: per brand,
Waiting / Approved / Rejected / All and per platform, one page of 50 at a time, the screenshot, approve or reject
with a reason (`points.adjust`; audit `social_follow.view`, `social_follow.approve`, `social_follow.reject`).
Approving credits the points once on the panel; at or above the brand's four-eyes amount it waits for a second admin
(`social_follow.approve.requested`). MADP keeps a small copy (table `social_follow`, migration 0043: member, platform,
status, points; never the handle or screenshot), refreshed on every read and by Refresh from the panel, so Panellists
has a "Social follow verified" filter. The member page shows the member's follows. A panel build without 1.11.0 shows
a plain "needs an update" message and nothing is sent. Tested with a stand-in panel for all three brands
(`apps/api/test/social-follows.test.ts`) and in each panel's own tests. Not deployed.


## Member ratings in MADP (2026-12-08)

Kunal: members rate each panel from the About section of its site and an admin must approve the ratings, but MADP
had no screen for it. Audit: all three public sites send the rating to `/api/v1/testimonial` and read the approved
ones back for the testimonials wall (MFR and MHO send `PUT {rate, message}`, T2O sends `POST {rating, text}`). The
T2O backend had a Testimonial model but only admins could add one (members got 403), it had no status and its list
showed everything. The MFR and MHO backends had no route at all, so members' ratings were lost.

Contract 1.12.0 adds `admin.ratings` (panel routes in turn2opinion, MFR and MHO, code only, approved by Kunal on a
decision card: members can now save a rating, it starts as waiting, and the public list shows approved ones only).
New console screen Panel → Ratings: per brand, Waiting / Approved / Rejected / All and per star count, newest first,
one page of 50, the stars and words, average of the approved ones, approve or reject with a reason
(`content.manage`, because approving publishes the member's words on the site; audit `ratings.queue.view`,
`rating.view`, `rating.approve`, `rating.reject`). An approved rating can be taken down later. No points move and
MADP keeps no copy. The member page shows the member's ratings. A panel build without 1.12.0 shows a plain "needs an
update" message and nothing is sent. Tested with a stand-in panel for all three brands (`apps/api/test/ratings.test.ts`)
and in each panel's own tests. Not deployed.

## Points holds on all three panels (2026-12-09)

Kunal: the Holds part of Points approvals & holds worked only on MFR; T2O and MHO answered an empty list and refused a
new hold. Panel code only (turn2opinion and MHO, base `Main`), approved by Kunal in the project thread: the same
`admin.points` hold routes and answers as MFR (`GET/POST /api/v1/admin/points/holds`,
`POST /api/v1/admin/points/holds/{id}/release`), so no contract change. A hold names one survey or reward entry; the
entry is never changed. While it is open its points are out of the available balance (MADP's ledger shows it
`on_hold`, a deduction can't take them, the member's own points total leaves them out) and the member sees only the
member note, never the reason. Release gives them back; there is no automatic expiry (as on MFR). On MHO a survey
hold holds the Reward row that credits that response. Data requests count open holds as a blocker on all three.

MADP had the hold API but no button to make one: the member page's Points ledger now shows each line's status and a
**Hold** button (reason, what the member sees, expected date; `points.adjust`, audited `points.hold`) on survey and
reward lines; held lines say what the member sees and link to Points approvals & holds to release. Tested in each
panel's own tests (T2O `test/madpAdminSections.test.js`, MHO `test/madpAdminSections.test.mjs`) and with a stand-in
panel (`apps/api/test/panel-admin-step3.test.ts`). Not deployed.

## Quality & trust menu group (2026-12-28)

Kunal asked for Points approvals, Quality & referrals, Quality thresholds and Expert verification to sit together. They
moved from the Panel menu group to their own **Quality & trust** group, right after Panel. Addresses, permissions,
screens and data are unchanged. Not deployed.

## Questions menu group (2026-12-28)

Question registry, Question bank and Questionnaire builder now sit together in their own **Questions** menu group, after
Panel. Each of the three screens has one line on how they fit together: registry to see all, bank to edit live
questions, builder to draft and approve. Profiles and Segments & audiences stay under Panel. Addresses, permissions and
data are unchanged. Not deployed.

## Member mail on every delete, hold and restore (2026-12-28)

The account mails used to go only from Data requests and a merge. A delete, restore, permanent delete, hold (suspend) or
reactivate on the member page, a delete in the Members bulk bar or on Duplicates, and the Archive's restore and permanent
delete now queue the same branded mail on T2O, MFR and MHO (`AccountActions.notifyStep`). It waits for Sending control
like the others, a mail that can't be queued never undoes the step, and the console says whether it was queued. Ban,
archive and un-archive send nothing: no text was approved for them. MADP only. Not deployed.

## Opening a team chat (2026-12-28)

Opening any chat on Support, Team chat showed "This screen could not load": the server page called `assigneeLabel()` from
a client file. The helper now sits in `tickets/assignee.ts`, and `client-boundary.test.ts` fails if a server file imports
a plain function from a client file again. MADP only; T2O and MHO still have no team chat. Not deployed.

## SampConnect in every dashboard, run from MADP (2026-12-28)

Contract 1.20.0, capability `admin.connect`. Panel members are in SampConnect's one Network with everybody else
(owner, 2026-12-29); MADP is their only identity and their only admin, and their protection holds against everybody.

- **MADP** (`apps/api/src/connect`, migration `0058_connect`, screens under Panel, Connect): address and key, the three
  panels, accounts with a dry run first, people, sections, messaging and files, publishing, communities, reports,
  numbers, log. Permissions `connect.*`; staff open Connect from MADP (`/connect/open`) without a second account.
- **One person, one account**: MADP sends its master person id, so somebody on several panels has one Connect account.
- **The profile starts as it is on the panel** (owner, 2026-12-29: only the common details): name, photo, city and
  country. The photo's path comes with the members feed (`profilePicture`), and SampConnect
  copies the picture itself. Never sent: e-mail, phone, date of birth, state, address, health, survey answers. A teen
  has only a first name. A change on the panel is carried over until the member changes that part in SampConnect. Members
  imported before this need one full sync of the panel to get their photo.
- **T2O and MFR** adults are listed after a notice with an opt-out; **MHO** members press Join. Teens need the parent's
  yes and get games and official posts only. Nobody sees which panel somebody comes from.
- **Support chat** (owner, 2026-12-29): every member has "T2O / MFR / MHO Support Team" in SampConnect's Messages, files up
  to 1 MB. MADP answers all three in one screen, SampConnect → Messages & support (`/connect-support`, API `/connect/support`,
  permissions `support.read` and `support.reply`, limited to the admin's brands, audited without the words). The chats are
  stored in SampConnect, not in MADP.
- **Support inbox and a message to everybody** (owner, 2026-12-30): a chat can be taken or given to an admin who may answer
  on its panel; filters for my chats, nobody's and late (more than 24 hours); files up to 1 MB from the team too; reactions
  and answers to a member's poll; "Resolved" in place of "Closed", also for the member; the number of waiting members in the
  menu. **Message to everybody** (`/connect-support/everybody`, API `/connect/broadcasts`, section `connect_broadcast`,
  permission `connect.manage`, so only Super Admins until somebody ticks it for others) sends one message with an optional
  file and link to all members of the chosen panels, shows the number of members first, and can be taken back. Who works on
  one panel can't take back a message that also went to another. Audited without the words. No calls. Needs the SampConnect
  build with migration `198-support-broadcasts`. Tested with DEMO data against a local SampConnect. Not deployed; the first
  real message needs the owner's yes.
- **In the dashboards**: an announcement that closes by itself, an opening animation, the full screen, a round button beside
  WhatsApp, what is waiting in the dashboard's bell (numbers only), suggestions, a tour and an "i" on every section.
- **Tested with DEMO data**: `apps/api/test/connect.test.ts`; against a real local SampConnect 1,479 DEMO accounts were made
  and none failed; in a browser with local copies of all three panels: open, notice, opt-out, join, parent's yes, connect,
  message, unread badge, a support question from each panel answered with MADP's key, switching one panel off.
- **Not done**: not deployed, no real account made, every switch is off. Before switching on: the web
  address, updated privacy pages on T2O, MFR and MHO, names of the people handling reports, and the owner's yes.
- **Connected with one code** (owner, 2026-12-29: no server steps): SampConnect's Console, Connected apps, MADP gives a code
  (`scc1_…`, address and key). Pasted in SampConnect → Settings & log, MADP saves both, sets up the three panels in
  SampConnect, gives each its key and tells its backend; all stay switched off. A panel whose build was updated is asked for
  its contract again by itself (`connectors/contract-check.ts`), so Check contract is not a separate step.
- **Images are built by GitHub** (`.github/workflows/images.yml`): every merge stores `api`, `migrate`, `admin` and `gateway` in
  `ghcr.io/kunalsharma-ai/madp/…` as `build-<number>`; set `MADP_REGISTRY` and the version in the stack. Nothing is deployed.
- **Nobody waits for the next round** (owner, 2026-12-29: “fix all errors”): a member who opens SampConnect without an
  account stands in SampConnect's `admin/knocks`. MADP looks every 10 seconds, reads that panel's newest answers and
  members, makes that one account, or answers why not (`held`, `left_out`), which the member then reads. Batches are 100
  people with 90 seconds each, and one that fails no longer stops the rest. “Open SampConnect” explains a problem on its own
  page (closed, not connected, wrong key, busy) instead of a bare line of text.
- **Known limit**: erasing a person in MADP closes their Connect account but does not yet erase what SampConnect stores,
  support chats included.

## SampConnect: Community Posts (2026-12-30)

Owner: news and launches reach members from MADP only, in communities (Consumer, Business Professional, Healthcare
Professional, Caregiver, Patient, and any new one), as text, pictures, video, reels and links; old posts can be deleted.

- **Where**: SampConnect → Community Posts. API `/connect/community-posts` (`connect-posts.controller.ts`), `connect.read` to look,
  `connect.manage` to change. Everything is kept in SampConnect; MADP has no table for it.
- **Posts**: write with a preview, publish, save as a draft or schedule; change, hide, pin to the top, close comments, delete
  one or a page of them. Before publishing, the number of members who would hear of it is shown.
- **Files** go through MADP in parts of 900 KB, so the gateway's time and size limits don't matter. Limits are in the settings.
- **Communities**: name, words, icon, colour, order, on or off. Member types can be told without following, sent as neutral
  codes. A community about health or care never has member types: only members who follow it themselves are told.
- **Members** like, react, comment in words, share inside SampConnect, save and pin. All adults read all posts, no teens.
  MADP sees numbers, and comments with names only on asking, which is audited. It never sees who follows what.
- **Tested with DEMO data**: `apps/api/test/connect.test.ts` and a browser against a real local SampConnect and local copies of the
  panels. **Not done**: not merged into live sites, not deployed, no post to a real member.

## SampConnect: Daily News (2026-12-30)

Asked for and approved by Kunal on 30 Dec 2026: write our own news from MADP and run the free sources from here. Not deployed.

- **Where**: SampConnect → Daily News, with the tabs Our news, Sources and Stories. API `/connect/news`
  (`connect-news.controller.ts`), `connect.read` to look, `connect.manage` to change. A section of its own in Users,
  "SampConnect Daily News": only a Super Admin has it until it is ticked for others.
- **Our news**: headline, text, picture, link, category, language and countries; draft, now or later; hide, pin, delete, send
  again. Members see it as "From our team" for 7 days, in the app and in every panel. Nobody gets a notification.
- **Sources**: on or off, read now, add one after trying its feed and confirming its terms, remove one we added.
- **Stories**: hide or pin a publisher's story. These are never saved, in MADP or in SampConnect; the log keeps only their id.
- The picture is made small in the browser (JPEG, 900 KB at most), which also drops the place a camera wrote into it.
- Needs the SampConnect build with `v1/panel-network/admin/news`; an older one makes the screen say so.
- Test: `apps/api/test/connect.test.ts`.

## Primary Super Admin (2026-12-29)

Kunal asked for the existing login to be the Primary Super Admin. Migration 0057 marks the oldest active Super Admin of
every brand (`admin_user.is_primary`, one at most by a unique index); on a new database the first one made is it. No
other admin can rename, re-role, disable, reset or sign out that account: the API refuses it whatever they hold and
audits changes and resets that were tried. The owner keeps full control over everyone else. The console shows a
**Primary Super Admin** badge on Admins & roles and in the menu. No API route sets it; the server's
`reset-admin-password` command still works if the owner loses access. MADP only. Not deployed.

## One table for every screen (2027-01-01)

Asked for and approved by Kunal on 1 Jan 2027. MADP only, no panel change. Not deployed.

- **One table**: `apps/admin/src/components/data-table.tsx` (used through `Table` in `ui.tsx`). Search, calendar, a filter
  and sorting per column, number cards that filter, column choice, compact rows, saved views (this browser only), a side
  panel with the whole row, a heading and name that stay in sight, and cards on a phone. Hand-made tables (forms, previews)
  use the same look through the `dt dt-mini` classes.
- **Graphs** are drawn with CSS and SVG from the rows the browser already has: no request, no chart library, no loop. They
  stand still under "reduce motion".
- **Lists the API pages** (`remote`): members, tickets, survey participation, Support inbox, mail queue and the audit log
  sort and filter the whole list. Other paged lists say that search and sort work on this page only.
- Up to 1,000 rows are handed to one table (`wholeList` in `lib/paging.ts`); a longer list stays in pages.
- "Tick all" ticks only the rows in sight, and Download takes the rows and order on screen (still with a second admin).
- New API filters: mail queue `q, from, to, sort, dir`; participation `from, to, sort, dir`; Support inbox `sort, dir`. A
  day without a time in the audit log's `to` now means the whole day.
