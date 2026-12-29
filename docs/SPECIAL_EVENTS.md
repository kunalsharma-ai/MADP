# Special-day themes

Every dashboard (the MADP console and the member dashboards of T2O, MFR and MHO) dresses itself for special days, in every
section: a full-page animated background, the top bar, the menu, icons, cards, buttons, inputs, tables and loading and
empty states, with one greeting line on the dashboard. Nobody switches anything on or off.

## How it runs

1. `packages/event-themes` holds the days. A day is a rule, not a list of dates: a fixed date, "third Sunday of June",
   Easter, or a day of the Hindu, Islamic, Chinese or Jewish calendar. The rules work for every year.
2. The API job (`apps/api/src/special-events`) runs every 5 minutes. Once a day it reads five public Google holiday
   calendars (India, UAE, Singapore, South Korea, US), which correct days that depend on a moon sighting or a government
   notice. A calendar that can't be read is tried again after 30 minutes; the computed dates stay in use.
3. When the calendar of the next 150 days changed, MADP sends it to each panel that declares `admin.event_themes`.
4. The panel gives each member the days of their own country. The site picks the day by the member's own clock, reads the
   calendar again every 10 minutes and changes at midnight without a refresh. The member's own colours come back after.

A panel keeps the last calendar it received, so themes go on for months if MADP is down.

## What changes on a page

Each event has a world of its own (`src/worlds.ts`): a background pattern, an icon shape, a palette, a landscape,
drawings and, for a day about the night (Diwali, New Year's Eve, Ramadan), an evening look. Three pieces draw it:

| Piece | What it does |
|---|---|
| `src/runtime/scene.ts` | The background, always behind the page and never in the way of a click. Four layers: base (sky, pattern, landscape), art (large drawings), air (snow, petals, lamps, fireworks) and accents (lights or garlands under the top bar). Each can be left out with `layers`. |
| `src/runtime/skin.ts` | One style sheet for the parts of the page. It is added for the day and removed after it, so the normal look comes back exactly. |
| `src/runtime/tiles.ts` | The icon shapes. The site's own icon stays inside the shape, so its meaning and label don't change. |

A site only says where its parts are, as CSS selectors: `theme/event-parts.js` (T2O), `v14/eventParts.js` (MFR),
`eventParts.js` (MHO) and `components/event-parts.ts` (console). **A new kind of card, button or header needs a line there;
a new event needs nothing.** Every section gets its own drawing beside its headings (`section`).

## Which day wins

| Level | Examples | Shown |
|---|---|---|
| 1 | New Year, Diwali, Eid, Christmas, national days | from 7 days before |
| 2 and 3 | UN days, professional and health days | on the day |
| Month | Breast Cancer Awareness Month | through the month, when nothing else is on |

The highest score wins and up to two others are named under the greeting; there is never a second animation. The day itself beats
the days before another event, a day of the member's country gets a little more, and so do professional days for
professionals and health days on MHO. Nothing festive stands beside a day of mourning. The scores are in `src/pick.ts`.

An admin can force a day, pause everything, switch a day or a panel off, or change a day's words on
**Panel → Special events**. A member can choose All days, No religious days or Off, and can hide one day from its
greeting. **Keep special days still** (Settings, and Special events on the console) stops everything that moves on that device;
the background, colours and icons stay.

## Adding a day

- For one company: **Special events → Add an event**. Name and date are enough; the look is made from the name and the
  category, and every dashboard gets it with the next run.
- For everybody: add a line in `src/catalog/`. The tests fail if the design uses a picture that doesn't exist or if the
  colours don't read.

MHO rule: a health day speaks to everybody. Never write words that say something about the member's own health.

## The copies in the panels

The panels don't build MADP packages, so each site keeps a copy of the browser part. After a change to `src/runtime`,
`src/pick.ts` or `site/`:

```
pnpm --filter @madp/event-themes build
node packages/event-themes/bin/export-runtime.mjs \
  <turn2opinion>/Project/frontend-1/src/member/events \
  "<MFR>/Project/web/src/app/(memberpages)/member/hub/events" \
  <MHO>/Project/web/src/app/member/mx/events
```

With `--check` it only says whether a copy is out of date. A new event needs no new copy.

## Speed and access

The server only sends the list of days; everything is drawn in the browser from code, with no picture files. The engine
loads only on a day with an event. The sky and landscape are drawn once; the moving layer is one canvas at about 30 frames
a second that stops when the tab is hidden and gets simpler on slow devices. Reduced motion, data saver and the "still"
choice show the same picture without movement. The tests check, for every event and both modes, that text reads on the
background and that white reads on every bar and button.
