# Users and rights

## Who can do what
- **Primary Super Admin**: one account, always every right. Nobody can edit, limit, suspend or delete it.
- **Super Admin**: every right, unless the Primary chooses sections for them. Only the Primary makes or changes one.
- **Everyone else**: what their role gives on their panels, or the rights chosen for that one user.
- An admin can only give rights they hold.

## The model
`AccessMatrix` (`packages/contracts/src/sections.ts`): `sections` (section → actions), `locked` (sections that open
nothing but keep their ticks) and `special` (rights such as seeing contact details). A section that is not listed is
hidden. Every action needs `view`.

It is saved on a role (`admin_role.access`) or on a user (`admin_user.access`), where it replaces the role's. A role
without one is an earlier role made from a list of permissions; it works as it always did.

## How it is enforced
The guard looks up the route in `apps/api/src/auth/section-routes.ts`, finds a section and action that open it, and keeps
only that section's permissions for the request. So a right in one section is never lent to another section that happens
to use the same permission. The console hides menus and buttons from the same data, but the API decides.

## SampConnect
"SampConnect control" was one section. Each of its screens now has rights of its own (`connect`, `connect_people`,
`connect_panels`, `connect_posts`, `connect_profiles`, `connect_jobs`, `connect_games`, `connect_reports`,
`connect_settings`, `connect_log`). Migration 0066 gave whoever had the old section the same rights on every part.
`connect_news` (Daily News), `connect_ready` (ready-made messages) and `connect_legal` (terms and privacy) came later: only a
Super Admin has them until they are ticked for others.

Every SampConnect screen is in the one menu section SampConnect (`nav.ts`) and in the group `SampConnect` of
`sections.ts`; `nav.test.ts` fails for one that is anywhere else.

## Adding a section or route
1. Add the section to `SECTIONS` with its screens and the permissions of each action.
2. Add every route to `section-routes.ts`. The unit test names the ones that are missing.
3. A new section is hidden for section-by-section roles until someone ticks it in Users → Roles.

## Invitations
`POST /admins` with `invite: true` saves a hash of a random token for 48 hours and e-mails the link through the mail
server of Support settings. The token is after `#` in the address, so no server log holds it. Setting the password uses
it up; two-factor set-up follows as for any sign-in. A new invitation cancels the older one.
