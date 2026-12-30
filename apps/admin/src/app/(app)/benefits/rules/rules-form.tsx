'use client';

import { useState } from 'react';
import { FlaskConical } from 'lucide-react';
import {
  COIN_LEVELS,
  COIN_LEVEL_LABELS,
  type CoinRules,
  type CoinRulesView,
  type CoinSimPair,
} from '@madp/contracts';
import { saveCoinRulesAction, simulateCoinsAction } from '@/app/benefit-actions';
import { Badge, Card, CardHeader, Table, btn, fmt, fmtDate, input } from '@/components/ui';
import { Field, Num, useDo } from '../lib';

const grid = 'grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3';
const MEMBERS = [100, 1000, 10_000];
type NumberKey = { [K in keyof CoinRules]: CoinRules[K] extends number ? K : never }[keyof CoinRules];
type GameKey = {
  [K in keyof CoinRules['game']]: CoinRules['game'][K] extends number ? K : never;
}[keyof CoinRules['game']];

const PLAY: [GameKey, string, string?][] = [
  ['minAccuracyPct', 'Pass mark, % right', 'Fewer right answers pay nothing'],
  ['minPct', 'A win that only just passed pays, %', 'Of the level'],
  ['timeSharePct', 'Part that comes from time, %', 'The rest comes from right answers'],
  ['winBonusPct', 'Extra for beating another player, %'],
  ['partialPct', 'A draw pays, %'],
];
const AGAIN: [NumberKey, string, string?][] = [
  ['fullWins', 'Same level in 24 hours: paid in full', 'So many times'],
  ['halfWins', 'After that: paid by half', 'So many times, then nothing'],
  ['groupMatches', 'Same players in 24 hours: paid matches'],
];
const LIMITS: [NumberKey, string, string?][] = [
  ['gamesDay', 'Games and Brain Arena, a day'],
  ['gamesWeek', 'Games and Brain Arena, a week', 'From Monday'],
  ['activitiesDay', 'Posts, messages, meetings and the like, a day'],
  ['allWeek', 'Everything together, a week', 'With streaks, missions, badges, cups and invites'],
  ['allMonth', 'Everything together, a month'],
];
const STREAKS: [NumberKey, string, string?][] = [
  ['streakDay', 'Each day of the SampConnect streak'],
  ['otherStreakDay', 'Each day of one activity’s streak'],
  ['weeklyBonus', 'Bonus for an active week'],
  ['monthlyBonus', 'Bonus for an active month'],
];

export function RulesForm({ view, canEdit }: { view: CoinRulesView; canEdit: boolean }) {
  const [r, setR] = useState(view.rules);
  const [note, setNote] = useState('');
  const [members, setMembers] = useState(1000);
  const [sim, setSim] = useState<{ of: string; pair: CoinSimPair } | null>(null);
  const [find, setFind] = useState('');
  const save = useDo();
  const test = useDo();
  const now = JSON.stringify(r);
  const changed = now !== JSON.stringify(view.rules);
  const put = (x: Partial<CoinRules>) => setR((o) => ({ ...o, ...x }));
  const game = (x: Partial<CoinRules['game']>) => put({ game: { ...r.game, ...x } });
  const list = (rows: [NumberKey, string, string?][]) =>
    rows.map(([k, label, hint]) => (
      <Field key={k} label={label} hint={hint}>
        <Num value={r[k]} onChange={(n) => put({ [k]: n ?? 0 })} />
      </Field>
    ));
  const title = (id: string) => view.games.find((g) => g.id === id)?.title ?? id;
  const hits = find.trim()
    ? view.games
        .filter(
          (g) => !r.gamesOff.includes(g.id) && g.title.toLowerCase().includes(find.trim().toLowerCase()),
        )
        .slice(0, 8)
    : [];
  return (
    <div className="grid gap-5 pb-24">
      <fieldset disabled={!canEdit} className="grid gap-5">
        <legend className="sr-only">How SampCoins are earned</legend>
        <Card id="levels">
          <CardHeader
            title="A win pays: the level × how well it was played"
            hint="Losing, leaving and skipping never pay"
          />
          <div className="overflow-x-auto px-5 py-4">
            <table className="w-full min-w-[640px] text-[13px]">
              <thead>
                <tr className="text-left text-fg-3">
                  <th className="pb-2 pr-3 font-medium">SampCoins</th>
                  {COIN_LEVELS.map((l) => (
                    <th key={l} className="px-1.5 pb-2 font-medium">
                      {COIN_LEVEL_LABELS[l]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th className="pr-3 text-left font-medium">For the level</th>
                  {COIN_LEVELS.map((l) => (
                    <td key={l} className="p-1.5">
                      <Num
                        aria-label={`SampCoins for ${COIN_LEVEL_LABELS[l]}`}
                        max={1000}
                        value={r.game.base[l]}
                        onChange={(n) => game({ base: { ...r.game.base, [l]: n ?? 0 } })}
                      />
                    </td>
                  ))}
                </tr>
                <tr>
                  <th className="pr-3 text-left font-medium">A perfect win, %</th>
                  {COIN_LEVELS.map((l) => (
                    <td key={l} className="p-1.5">
                      <Num
                        aria-label={`A perfect win on ${COIN_LEVEL_LABELS[l]}, percent`}
                        min={100}
                        max={300}
                        value={r.game.maxPct[l]}
                        onChange={(n) => game({ maxPct: { ...r.game.maxPct, [l]: n ?? 100 } })}
                      />
                    </td>
                  ))}
                </tr>
                <tr className="text-fg-2">
                  <th className="pr-3 pt-1 text-left font-medium">A win then pays</th>
                  {COIN_LEVELS.map((l) => (
                    <td key={l} className="px-1.5 pt-1 font-semibold tabular-nums">
                      {Math.round((r.game.base[l] * r.game.minPct) / 100)} to{' '}
                      {Math.round((r.game.base[l] * r.game.maxPct[l]) / 100)}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <div className={`${grid} border-t border-border px-5 py-4`}>
            {PLAY.map(([k, label, hint]) => (
              <Field key={k} label={label} hint={hint}>
                <Num
                  value={r.game[k]}
                  max={k === 'winBonusPct' ? 200 : 100}
                  onChange={(n) => game({ [k]: n ?? 0 })}
                />
              </Field>
            ))}
          </div>
        </Card>
        <Card id="limits">
          <CardHeader
            title="Limits for one person"
            hint="Playing on is never blocked; what is over a limit is shown in the wallet as not credited"
          />
          <div className={`${grid} px-5 py-4`}>{list(LIMITS)}</div>
          <div className={`${grid} border-t border-border px-5 py-4`}>{list(AGAIN)}</div>
        </Card>
        <Card id="streaks">
          <CardHeader title="Streaks" hint="Opening the app never pays" />
          <div className={`${grid} px-5 py-4`}>{list(STREAKS)}</div>
          <div className="border-t border-border px-5 py-4">
            <p className="mb-2 text-[13px] font-medium">So many days in a row of one activity</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {r.milestones.map((m, i) => (
                <Field key={m.days} label={`${m.days} days`}>
                  <Num
                    value={m.points}
                    onChange={(n) =>
                      put({
                        milestones: r.milestones.map((x, j) => (j === i ? { ...x, points: n ?? 0 } : x)),
                      })
                    }
                  />
                </Field>
              ))}
            </div>
          </div>
        </Card>
        <Card id="off">
          <CardHeader title="Games that pay nothing" hint="They can still be played" />
          <div className="grid gap-3 px-5 py-4 text-[13px]">
            <div className="flex flex-wrap gap-1.5">
              {r.gamesOff.length ? null : <span className="text-fg-3">None: every game pays</span>}
              {r.gamesOff.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={btn.secondary}
                  aria-label={`${title(id)} pays again`}
                  onClick={() => put({ gamesOff: r.gamesOff.filter((x) => x !== id) })}
                >
                  {title(id)} ×
                </button>
              ))}
            </div>
            <Field label="Find a game to switch off">
              <input className={input} value={find} onChange={(e) => setFind(e.target.value)} />
            </Field>
            {hits.length ? (
              <div className="flex flex-wrap gap-1.5">
                {hits.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    className={btn.ghost}
                    onClick={() => {
                      put({ gamesOff: [...r.gamesOff, g.id] });
                      setFind('');
                    }}
                  >
                    {g.title}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </Card>
      </fieldset>

      <Card id="try">
        <CardHeader
          title="Try it out"
          hint="Made-up members play for 30 days. A comparison of rules, not a forecast. Nothing is saved."
        />
        <div className="flex flex-wrap items-end gap-3 px-5 py-4">
          <Field label="Members">
            <select className={input} value={members} onChange={(e) => setMembers(Number(e.target.value))}>
              {MEMBERS.map((n) => (
                <option key={n} value={n}>
                  {fmt(n)}
                </option>
              ))}
            </select>
          </Field>
          <button
            type="button"
            className={btn.secondary}
            disabled={test.pending}
            onClick={() =>
              test.run(
                () => simulateCoinsAction(r, members),
                (pair) => setSim({ of: now, pair }),
              )
            }
          >
            <FlaskConical className="size-4" aria-hidden /> Try it out
          </button>
          {sim && sim.of !== now ? <Badge tone="warn">You changed the rules since. Try again.</Badge> : null}
        </div>
        {sim ? <Outcome pair={sim.pair} /> : null}
      </Card>

      <Card id="history">
        <CardHeader title="Changes" hint="Also in the audit log, with the numbers before and after" />
        <ul className="divide-y divide-border text-[13px]">
          {view.history.length ? null : (
            <li className="px-5 py-4 text-fg-3">Nothing changed yet: these are the starting rules.</li>
          )}
          {view.history.map((h) => (
            <li key={h.id} className="flex flex-wrap items-baseline justify-between gap-x-4 px-5 py-3">
              <span className="min-w-0 break-words">{h.note ?? 'No reason given'}</span>
              <span className="text-[12px] text-fg-3">
                {h.by} · {fmtDate(h.at)}
              </span>
            </li>
          ))}
        </ul>
      </Card>

      {canEdit && changed ? (
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface p-3 shadow-soft">
          <input
            className={`${input} min-w-0 flex-1 basis-56`}
            aria-label="Why do you change the rules?"
            placeholder="Why? Kept in the history"
            maxLength={200}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <button type="button" className={btn.ghost} onClick={() => setR(view.rules)}>
            Undo
          </button>
          <button
            type="button"
            className={btn.primary}
            disabled={save.pending || note.trim().length < 3}
            onClick={() =>
              save.run(() => saveCoinRulesAction(r, note.trim()), 'Saved. The new rules work from now on.')
            }
          >
            Save
          </button>
        </div>
      ) : null}
    </div>
  );
}

function Outcome({ pair: { now, next } }: { pair: CoinSimPair }) {
  const diff = now.total ? Math.round(((next.total - now.total) / now.total) * 100) : 0;
  return (
    <div className="border-t border-border">
      <div className="grid gap-3 px-5 py-4 text-[13px] sm:grid-cols-3">
        <p>
          <span className="block text-fg-3">All members, 30 days</span>
          <b className="text-[17px] tabular-nums">{fmt(next.total)} SC</b>
          <span className="block text-[12px] text-fg-3">today’s rules: {fmt(now.total)} SC</span>
        </p>
        <p>
          <span className="block text-fg-3">One member on average</span>
          <b className="text-[17px] tabular-nums">{fmt(next.average)} SC</b>
          <span className="block text-[12px] text-fg-3">today’s rules: {fmt(now.average)} SC</span>
        </p>
        <p>
          <span className="block text-fg-3">Difference</span>
          <b className="text-[17px] tabular-nums">{diff > 0 ? `+${diff}` : diff}%</b>
        </p>
      </div>
      <Table
        head={[
          'Kind of member',
          'Members',
          'A day',
          'A week',
          '30 days',
          'Today’s rules, 30 days',
          'Stopped by limits',
        ]}
      >
        {next.rows.map((x, i) => (
          <tr key={x.id} className="border-t border-border">
            <td className="px-4 py-2.5">
              <b className="block font-medium">{x.title}</b>
              <span className="text-[12px] text-fg-3">{x.about}</span>
            </td>
            {[x.members, x.day, x.week, x.month, now.rows[i]?.month, x.stopped].map((n, j) => (
              <td key={j} className="px-4 py-2.5 tabular-nums">
                {fmt(n)}
              </td>
            ))}
          </tr>
        ))}
      </Table>
      <p className="px-5 py-3 text-[12px] text-fg-3">
        Missions, badges, cups and invites are not in it. They count towards the limits for a week and a
        month.
      </p>
    </div>
  );
}
