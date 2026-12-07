import { sql, type SQL } from 'drizzle-orm';

/**
 * The days a member was active on a panel, as far as MADP's synced copy can tell. Panels don't send log-ins, so a day
 * counts when the member did something the sync carries:
 * - joined the panel (the sign-up day, `source_identity.source_created_at`);
 * - took part in a survey (`survey_participation`);
 * - earned or spent points (`reward_ledger`, e.g. sign-up and profile bonuses or a redemption). A reward that changed
 *   status later (pending to approved) counts once, on its first panel time.
 * Only the panel's own times are used, never the time MADP synced a row, so an import doesn't make everyone active
 * on the day it ran. Days are calendar days in the member's own time zone (UTC when the panel has none or an unknown
 * one), so a log-in at 1 AM in India counts for that Indian day.
 *
 * Yields rows `(m, day, at, today)`: the panel membership id, the local `date`, the panel's time of that activity
 * (several rows per day: group or `distinct` them) and today's date in the same zone.
 * `where` narrows the members: a condition on `si` (source_identity) and `pm` (panel_membership).
 */
export function activityDaysSql(where: SQL, since?: SQL): SQL {
  const from = since ?? sql`'-infinity'::timestamptz`;
  return sql`
    select a.m, (a.at at time zone coalesce(tz.name, 'UTC'))::date as day, a.at,
      (now() at time zone coalesce(tz.name, 'UTC'))::date as today
    from (
      select pm.id as m, si.timezone as tz, si.source_created_at as at
      from panel_membership pm join source_identity si on si.id = pm.source_identity_id
      where ${where} and si.source_created_at is not null
      union all
      select pm.id, si.timezone, coalesce(sp.source_updated_at, sp.ended_at, sp.started_at)
      from survey_participation sp
        join panel_membership pm on pm.id = sp.panel_membership_id
        join source_identity si on si.id = pm.source_identity_id
      where ${where} and coalesce(sp.source_updated_at, sp.ended_at, sp.started_at) is not null
      union all
      select pm.id, si.timezone, min(rl.source_updated_at)
      from reward_ledger rl
        join loyalty_account la on la.id = rl.account_id
        join panel_membership pm on pm.id = la.panel_membership_id
        join source_identity si on si.id = pm.source_identity_id
      where ${where} and rl.entry_kind = 'mirror' and rl.source_updated_at is not null
      group by pm.id, si.timezone, rl.source_kind, rl.source_ref
    ) a
    left join pg_timezone_names tz on tz.name = a.tz
    where a.at >= ${from}`;
}
