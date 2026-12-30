# Rewards & Benefits

> Since 30 December 2026 the points of SampConnect are called **SampCoin (SC)**. Only the name changed: 1 point = 1 SC,
> and the fields in the code and the API are still called `points`. The survey points of the panels keep their name.

What members can use their **SampConnect** points for: vouchers, coupons, partner offers, scratch cards and wheels. It is
not the panels' reward catalogue: survey points of T2O, MFR and MHO are never read, moved or mixed in.

## Who does what

SampConnect keeps the points, the stock, the codes and the draws. MADP is the only place where any of it is set. MADP
calls `/v1/panel-network/admin/benefits` with the key of the SampConnect connection, so nothing is set on a server. The
rules (price, limits, stock, refunds, chances) are described in SampConnect's `docs/rewards-benefits.md`.

In the menu it is one entry, **SampConnect → Rewards & benefits**, with these screens as its tabs.

| Screen | Path | Section in Users |
| --- | --- | --- |
| Rewards dashboard | `/benefits` | `benefits` |
| Vouchers & offers (also brands, categories) | `/benefits/rewards` | `benefits_rewards` |
| Scratch cards & wheels | `/benefits/games` | `benefits_games` |
| Requests & history | `/benefits/orders` | `benefits_orders` |
| SampCoin rules (what brings SampCoins, limits, simulator) | `/benefits/rules` | `benefits_rules` |
| Ranks & achievements (Games and Brain Arena ranks, streak titles, rules of gaming names) | `/benefits/ranks` | `benefits_ranks` |
| Reward settings | `/benefits/settings` | `benefits_settings` |

`apps/api/src/connect/benefits.{service,controller}.ts` checks the right, validates with
`packages/contracts/src/benefits.ts` `coin-rules.ts` and `rank-settings.ts` and writes the audit log. These files mirror SampConnect's: change both.

## Opening it

1. Add a brand you have an agreement with. Show its logo only with permission (a switch on the brand).
2. Add the voucher: price in points, worth, countries, dates, limits. Upload its codes (`code,pin,expires`); the check
   says what is double or wrong before anything is added.
3. Reward settings: open the section, then “Points can be used”.
4. Scratch cards and wheels: add “Prize only” rewards, make the card or wheel, then switch them on in the settings. The
   switch asks who said yes and when, and for the countries. States that stay closed are listed with their cities,
   because the panels only send a city.

## Making an offer

**Vouchers & offers → New gift card or voucher** shows on the right what members will see. An offer is a gift card, percent off, a fixed
amount off, buy one get one, cashback or a partner deal, with a drawing and colours or a picture of your own.

- **Draft**, **Publish**, **Schedule** (dates), **Pause**, **Archive**. Pausing never takes back what somebody has.
- **Who gets it**: everybody, segments of the panels, or chosen members. Patients, caregivers and teens can't be chosen:
  an offer must not say anything about somebody's health. If a segment is removed later, the offer says so and has to be
  saved again before it opens; it never opens to everybody by itself.
- **Coming soon** shows it before it opens.
- **Tell the members** sends one notice when it opens, only to the people it is for. It needs the right “manage”.
- **Campaigns** (New Year, a festival, a weekend) hold offers and wheels together, with a banner. Switching one off closes
  everything in it.

## Issued, viewed, used

Three things, counted separately on the dashboard and in **Requests & history**. “Used” is proof only when the shop or the
partner confirmed it: paste or upload the references (`RB-7K3M-9QTX`) under **Add what shops confirmed**, or let the partner call its
address. A member's own “I used it” is shown as that.

Questions of members (**Get help**) are answered in the same list.

## Codes

Codes come from a CSV or Excel file. Each one is available, reserved, issued, redeemed, expired or cancelled; one nobody
got can be removed. A code is stored encrypted in SampConnect and shown only to the person who got it. MADP shows the last characters.
The download of requests has no codes.

## Partner offers

A click opens the partner's page with a number of its own. The partner reports a purchase to the address in the
settings, or an admin pastes the partner's report. Each click counts once. Members get no points for a purchase.
