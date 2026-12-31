# Language Universe

The language courses of SampConnect's My Library, run from MADP → SampConnect → **Language Universe**. SampConnect keeps
the courses, the voices and what members learned, and checks every value (its `docs/language-universe.md`). MADP is the
screen for it: it calls `v1/panel-network/admin/languages/*` with the key of SampConnect → Settings, so nothing has to be
set up on a server. MADP saves no course and doesn't see who learns what.

## The way to members

Draft → waiting for a check → approved → published. The admin who approved an entry can't publish it; SampConnect refuses
it. A published entry that is changed is a draft again, and members keep the earlier version until the change is published.
Publishing a lesson takes along the approved entries it teaches; the course is published last.

**Beta** (a switch for each language on the first screen) shows a course before it is checked. SampConnect writes "Beta" on
it and says that no teacher has checked it; nothing counts as checked by it. Kunal decided on 31 Dec 2026 that English,
Hindi, French and Spanish start with it on.

"Send all", "Approve all" and "Publish all" take a whole language one step further, on the first screen and wherever a
language is chosen. The rules stay the same: the admin who approved it can't publish it.

## Screens and rights

| Screen | Address | Section in Users |
| --- | --- | --- |
| Courses: numbers, prepared drafts, switches | `/languages` | Language Universe courses |
| Languages | `/languages/list` | Language Universe courses |
| Lessons & words | `/languages/content` | Language Universe courses |
| Checking, with voices | `/languages/review` | Language Universe checking |
| Import & export | `/languages/files` | Language Universe import & export |
| Reports | `/languages/reports` | Language Universe reports |
| History | `/languages/history` | Language Universe history |

| Step | Route | Right |
| --- | --- | --- |
| Write, change, send to the check | `POST` or `PUT /languages/entries`, `POST /languages/submit` | courses → create, edit |
| Approve, send back | `POST /languages/check` | checking → manage |
| Publish, take off, load a prepared course, Beta, switches | `/publish`, `/take-off`, `/list/:code/prepared`, `/list/:code/beta`, `/policy` | courses → manage |
| The same for a whole language | `POST /languages/list/:code/submit`, `/check`, `/publish` | as for one entry |
| Add a voice | `POST /languages/audio` | courses → create or edit, or checking → manage |
| Approve a voice | `PATCH /languages/audio/:id` | checking → manage |
| Import | `POST /languages/import` | import & export → create |
| Export | `POST /languages/export` | import & export → export |

A teacher needs only "Language Universe checking" (view and manage): the menu then has one entry, and nothing else of MADP
opens. Super Admins hold every right, brand admins may look, and the other ready-made roles see nothing until someone
ticks it. Every change is in the audit log (`languages.*`).

## Files

- **Import**: a course (JSON, `language-universe/1`) or a sheet of words and sentences (CSV; the columns are on the screen).
  The browser reads it and sends pieces of at most 200 entries and 200 KB. First it only looks and says what is new, changed,
  the same or refused, with the row and the reason. Everything comes in as drafts.
- **Export** waits for a second admin like every download (`exports/download-approvals.ts`). Recordings are not in it.
- **Voices**: MP3, M4A, OGG, WebM or WAV under 900 KB. Whoever adds one says whether it is a native speaker or a computer
  voice, who speaks, the licence and the source. Members hear it after somebody approved it.

## Tests

`apps/api/test/languages.test.ts`, `apps/admin/src/lib/language-files.test.ts`,
`apps/admin/src/app/(app)/languages/shape.test.ts`.
