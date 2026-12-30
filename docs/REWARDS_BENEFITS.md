# Rewards & Benefits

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
| Reward settings | `/benefits/settings` | `benefits_settings` |

`apps/api/src/connect/benefits.{service,controller}.ts` checks the right, validates with
`packages/contracts/src/benefits.ts` and writes the audit log. That file mirrors SampConnect's: change both.

## Opening it

1. Add a brand you have an agreement with. Show its logo only with permission (a switch on the brand).
2. Add the voucher: price in points, worth, countries, dates, limits. Upload its codes (`code,pin,expires`); the check
   says what is double or wrong before anything is added.
3. Reward settings: open the section, then “Points can be used”.
4. Scratch cards and wheels: add “Prize only” rewards, make the card or wheel, then switch them on in the settings. The
   switch asks who said yes and when, and for the countries. States that stay closed are listed with their cities,
   because the panels only send a city.

## Codes

A code is stored encrypted in SampConnect and shown only to the person who got it. MADP shows the last characters.
The download of requests has no codes.

## Partner offers

A click opens the partner's page with a number of its own. The partner reports a purchase to the address in the
settings, or an admin pastes the partner's report. Each click counts once. Members get no points for a purchase.
