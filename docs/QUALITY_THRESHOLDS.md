# Quality thresholds (2026-12-04)

Kunal asked to manage every quality-score number of all three panels (T2O, MFR, MHO) from MADP. Console:
**Quality & trust → Quality thresholds** (permission `quality.manage`; viewing needs `members.read`), one brand at a time.

## Where the quality score comes from today

Read from the panels' code on 2026-12-04 (turn2opinion `Main` f129bbe, MFR `main` bb0a819, MHO `Main` 320e4c8). The
same table is on the screen (`apps/admin/src/app/(app)/quality-thresholds/sources.ts`).

| Source | T2O | MFR | MHO | From MADP |
| --- | --- | --- | --- | --- |
| Admin score change (rule + number + note) | QualityEvent | QualityEvent | QualityEvent | Yes, member page; the number each rule suggests is set here |
| Finished profile | +1, server constant | +1, server constant | +1 from the browser (+5 in the HCP section) | Saved in MADP, panel must accept (1.7.0) |
| Completed survey | nothing | +1, server constant | nothing | Saved in MADP, panel must accept |
| Scale / starting score | 0-200 / 100 (segment `qualityScoreScale` in DB, no admin route) | 0-200 / 100, constant | 0-200 / 100, constant | Saved in MADP, panel must accept |
| Tiers | 0/90/120/160, constant | 0/90/120/160, server config file (`ENGAGEMENT_CONFIG`) | 0/90/120/160, constant | Saved in MADP, panel must accept; MADP reads the live tiers |
| Survey minimum score | per survey, admin route | per survey, admin route | per survey, admin route | Yes (each survey); a new survey's starting value is set here |
| Flag limit for review | MADP asks `below=` | same | same | Yes (was 60 in MADP code) |
| Data checks (trust score) | MADP only | MADP only | MADP only | Yes, Verification & quality → Rules |
| Referrals | no quality effect | no quality effect (tier bonuses pay points) | no quality effect (100 points per friend) | Nothing to set |
| Automatic penalties (speeding, straightlining, rejection) | none | none | none | Not automatic anywhere; applied by an admin |

## How a change works

1. An admin edits the numbers and writes why (at least 10 characters). Only one open draft per panel.
2. A second admin approves or rejects (four eyes; the drafter gets 403). Every step goes to the audit log with the
   old and new values (`quality.thresholds.draft|approve|reject|resend`).
3. On approval MADP's own numbers apply at once: the Quality page's default flag limit, the quality report's flagged
   count (MADP-copy fallback), the points each rule pre-fills on the member page and a new survey's minimum score.
4. The panel numbers (scale, starting score, tiers, per profile, per survey) are sent with
   `PUT /api/v1/admin/quality/settings` when the panel declares `admin.quality_settings`. Until then the change is
   stored with `push_state = not_supported` and the screen says "Saved in MADP, waiting for the panel". "Send again"
   re-sends the last approved numbers once the panel supports it.

Table `quality_threshold` (migration 0042). Code: `apps/api/src/verification/quality-thresholds.*`,
`packages/contracts/src/quality-thresholds.ts`. Tests: `apps/api/src/verification/quality-thresholds.test.ts`,
`apps/api/test/quality-thresholds.test.ts` (all three panels, DEMO).

## Panel side (Kunal approved code changes, 2026-12-04)

Each panel backend serves `admin.quality_settings` in its own PR (code only, not deployed): turn2opinion, MFR and MHO
branch `claude/quality-settings`. One `QualitySetting` document per brand; without one the panel behaves exactly as
before. Once MADP sends settings, the panel uses them for tiers, the review limit, the score cap, a new member's
starting score and the points per finished profile and per completed survey (T2O `utils/qualitySettings.js`, MFR
`engagement/qualitySettings.js` + `member/profileCredit.js`, MHO `lib/qualityCredit.js`, where the credit moves from
the browser to the server). Scores already earned are never recomputed. After deploying a panel, press Check contract on
Panel connections, then "Send again" on Quality thresholds.
