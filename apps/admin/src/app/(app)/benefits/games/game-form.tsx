'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  BENEFIT_TURNS,
  benefitChances,
  partArt,
  partWins,
  BENEFIT_ARTS,
  type BenefitAdminGame,
  type BenefitDesk,
  type BenefitGameKind,
  type BenefitPart,
  type BenefitTurn,
  type SaveBenefitGame,
} from '@madp/contracts';
import { saveBenefitGameAction } from '@/app/benefit-actions';
import { SmallModal } from '@/components/small-modal';
import { Toggle } from '@/components/toggle';
import { btn, input } from '@/components/ui';
import { cn } from '@/lib/cn';
import {
  ArtPick,
  AudienceField,
  Choose,
  Colours,
  CountryPick,
  Field,
  FormEnd,
  Num,
  PictureField,
  STATE_LABEL,
  Switch,
  fromBox,
  toBox,
  useDo,
} from '../lib';
import { Wheel } from '../look';

const TINTS = ['#7C3AED', '#0E7490', '#C2410C', '#047857', '#BE123C', '#1D4ED8', '#A16207', '#9D174D'];
const TURN: Record<BenefitTurn, [string, string]> = {
  milestone: ['At a number of SampCoins', 'Opens by itself; no SampCoins are taken'],
  free: ['Free, again and again', 'One turn every day, week or month'],
  activity: ['For being active', 'One turn on a day with enough finished activities'],
  campaign: ['Free turns, once', 'Everybody gets this many, for a campaign'],
  points: ['Costs SampCoins', 'SampCoins are taken for every turn'],
};
const PRIZES = BENEFIT_ARTS;
const newId = () => Math.random().toString(36).slice(2, 10).padEnd(8, 'x');
const part = (i: number, over: Partial<BenefitPart> = {}): BenefitPart => ({
  id: newId(),
  label: '',
  emoji: '🎁',
  color: TINTS[i % TINTS.length]!,
  pictureId: null,
  rewardId: null,
  points: 0,
  art: null,
  from: null,
  to: null,
  weight: 10,
  most: null,
  on: true,
  ...over,
});

/** What of a campaign is saved again; the counts beside it are the server's. */
export const gameValues = (g: BenefitAdminGame): SaveBenefitGame => ({
  kind: g.kind,
  title: g.title,
  description: g.description,
  terms: g.terms,
  colors: g.colors,
  emoji: g.emoji,
  pictureId: g.pictureId,
  turn: g.turn,
  points: g.points,
  every: g.every,
  needs: g.needs,
  bonus: g.bonus,
  teaser: g.teaser,
  audience: g.audience,
  campaignId: g.campaignId,
  again: g.again,
  perDay: g.perDay,
  perWeek: g.perWeek,
  perMonth: g.perMonth,
  countries: g.countries,
  from: g.from,
  to: g.to,
  on: g.on,
  parts: g.parts.map(
    ({ id, label, emoji, color, pictureId, rewardId, points, art, from, to, weight, most, on }) => ({
      id,
      label,
      emoji,
      color,
      pictureId,
      rewardId,
      points: points ?? 0,
      art: art ?? null,
      from: from ?? null,
      to: to ?? null,
      weight,
      most,
      on,
    }),
  ),
});

export function GameForm({
  game,
  kind,
  desk,
  onClose,
}: {
  game: BenefitAdminGame | null;
  kind: BenefitGameKind;
  desk: BenefitDesk;
  onClose: () => void;
}) {
  const wheel = kind === 'wheel';
  const { pending, run } = useDo();
  const [v, setV] = useState<Omit<SaveBenefitGame, 'parts'>>(() =>
    game
      ? gameValues(game)
      : {
          kind,
          title: '',
          colors: ['#7C3AED', '#DB2777'],
          emoji: wheel ? '🎡' : '✨',
          turn: 'milestone',
          points: 10_000,
          every: 'day',
          needs: 3,
          bonus: 0,
          again: true,
          perDay: 1,
          perWeek: 0,
          perMonth: 0,
          countries: [],
          on: false,
        },
  );
  const [parts, setParts] = useState<BenefitPart[]>(() =>
    game
      ? (gameValues(game).parts as BenefitPart[])
      : [
          part(0, { label: '50 SC', points: 50, weight: 30 }),
          part(1),
          part(2, { label: 'Try again', art: 'again', weight: 30 }),
          part(3, { label: '10 SC', points: 10, weight: 30 }),
          part(4),
          part(5, { label: 'Better luck next time', art: 'luck', weight: 30 }),
        ],
  );
  const set = (x: Partial<SaveBenefitGame>) => setV((o) => ({ ...o, ...x }));
  const change = (id: string, x: Partial<BenefitPart>) =>
    setParts((l) => l.map((p) => (p.id === id ? { ...p, ...x } : p)));
  const share = new Map(
    benefitChances(parts.filter((p) => p.on && p.weight > 0)).map((c) => [c.part.id, c.percent]),
  );
  const rewards = desk.rewards.filter((r) => !r.archivedAt);
  const win = parts.filter(partWins).reduce((n, p) => n + (share.get(p.id) ?? 0), 0);
  return (
    <SmallModal
      wide="xl"
      title={game ? `Change ${game.title}` : wheel ? 'Add a wheel' : 'Add a scratch card'}
      onClose={onClose}
    >
      <div className="grid gap-5">
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Title" must>
            <input
              className={input}
              maxLength={60}
              placeholder={wheel ? 'Weekend wheel' : 'Lucky scratch card'}
              value={v.title}
              onChange={(e) => set({ title: e.target.value })}
            />
          </Field>
          <Field label="Emoji">
            <input
              className={input}
              maxLength={12}
              value={v.emoji}
              onChange={(e) => set({ emoji: e.target.value })}
            />
          </Field>
          <Field label="Description" optional wide>
            <input
              className={input}
              maxLength={400}
              value={v.description ?? ''}
              onChange={(e) => set({ description: e.target.value })}
            />
          </Field>
          <div className="grid content-start gap-1 text-[13px]">
            <span className="font-medium">Colours</span>
            <Colours value={v.colors ?? ['#7C3AED', '#DB2777']} onChange={(colors) => set({ colors })} />
          </div>
          <PictureField
            label="Picture"
            value={v.pictureId ?? null}
            onChange={(pictureId) => set({ pictureId })}
          />
        </div>

        <fieldset className="grid gap-2">
          <legend className="mb-1 text-[13px] font-medium">When does a member get a turn?</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {BENEFIT_TURNS.map((t) => (
              <label
                key={t}
                className={cn(
                  'cursor-pointer rounded-xl border px-3 py-2.5 text-[13px] transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent',
                  v.turn === t ? 'border-accent bg-accent-soft' : 'border-border hover:border-accent/50',
                )}
              >
                <input
                  type="radio"
                  name="turn"
                  className="sr-only"
                  checked={v.turn === t}
                  onChange={() => set({ turn: t })}
                />
                <span className="block font-semibold">{TURN[t][0]}</span>
                <span className="text-[12px] text-fg-3">{TURN[t][1]}</span>
              </label>
            ))}
          </div>
          {v.turn === 'points' ? (
            <p role="note" className="text-[12.5px] text-warn">
              Paying SampCoins for a chance to win is treated like a stake in some countries. Ask your lawyer
              about this one by itself.
            </p>
          ) : null}
        </fieldset>
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-5">
          {v.turn === 'milestone' || v.turn === 'points' ? (
            <Field label={v.turn === 'points' ? 'SampCoins for a turn' : 'SampCoins to earn'} must>
              <Num value={v.points ?? 10_000} min={1} onChange={(n) => set({ points: n || 1 })} />
            </Field>
          ) : null}
          {v.turn === 'free' ? (
            <Field label="How often" must>
              <Choose value={v.every ?? 'day'} onChange={(e) => set({ every: e as typeof v.every })}>
                <option value="day">Every day</option>
                <option value="week">Every week</option>
                <option value="month">Every month</option>
              </Choose>
            </Field>
          ) : null}
          {v.turn === 'activity' ? (
            <Field label="Activities on a day" must hint="Finished ones, as in Streaks">
              <Num value={v.needs ?? 3} min={1} max={20} onChange={(n) => set({ needs: n || 1 })} />
            </Field>
          ) : null}
          <Field
            label={v.turn === 'campaign' ? 'Turns for everybody' : 'Bonus turns'}
            must={v.turn === 'campaign'}
            hint={v.turn === 'campaign' ? undefined : 'Once for everybody, on top'}
          >
            <Num value={v.bonus ?? 0} max={100} onChange={(n) => set({ bonus: n ?? 0 })} />
          </Field>
          <Field label="Turns a day" hint="0: no limit">
            <Num value={v.perDay ?? 0} onChange={(n) => set({ perDay: n ?? 0 })} />
          </Field>
          <Field label="Turns a week" hint="0: no limit">
            <Num value={v.perWeek ?? 0} onChange={(n) => set({ perWeek: n ?? 0 })} />
          </Field>
          <Field label="Turns a month" hint="0: no limit">
            <Num value={v.perMonth ?? 0} onChange={(n) => set({ perMonth: n ?? 0 })} />
          </Field>
        </div>
        {v.turn === 'milestone' ? (
          <Switch
            on={!!v.again}
            onChange={(again) => set({ again })}
            label={`Again after every ${(v.points ?? 10_000).toLocaleString('en-IN')} SC`}
            hint="Off: one turn for each member, ever. SampCoins won on a wheel don’t count towards the next turn."
          />
        ) : null}

        <div>
          <div className="mb-2 flex flex-wrap items-end gap-3">
            <div className="flex-1">
              <p className="text-[13px] font-medium">Results</p>
              <p className="text-[12px] text-fg-3">
                The weights decide the chances: twice the weight, twice the chance. Members see the percent.{' '}
                <strong className="text-fg">
                  {Math.round(win * 100) / 100}% of the turns win something.
                </strong>
              </p>
            </div>
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
            <div>
              <ul className="grid gap-2">
                {parts.map((p, i) => {
                  const reward = rewards.find((x) => x.rewardId === p.rewardId);
                  return (
                    <li key={p.id} className="rounded-2xl border border-border bg-surface p-3">
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          aria-label={`Colour of result ${i + 1}`}
                          className="h-9 w-10 shrink-0 cursor-pointer rounded-lg border border-border bg-surface p-0.5"
                          value={p.color}
                          onChange={(e) => change(p.id, { color: e.target.value })}
                        />
                        <input
                          className={input}
                          aria-label={`Words of result ${i + 1}`}
                          placeholder="₹50 voucher"
                          maxLength={40}
                          value={p.label}
                          onChange={(e) => change(p.id, { label: e.target.value })}
                        />
                        <span className="num w-16 shrink-0 text-right text-[14px] font-bold">
                          {share.get(p.id) ?? 0}%
                        </span>
                        <Toggle
                          size="sm"
                          on={p.on}
                          label={`Result ${i + 1} is on`}
                          onClick={() => change(p.id, { on: !p.on })}
                        />
                        <button
                          type="button"
                          className={btn.ghost}
                          disabled={parts.length <= 2}
                          aria-label={`Remove result ${i + 1}`}
                          onClick={() => setParts((l) => l.filter((x) => x.id !== p.id))}
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <Field label="Prize">
                          <Choose
                            value={p.rewardId ?? (p.points ? 'points' : '')}
                            onChange={(id) =>
                              change(
                                p.id,
                                id === 'points'
                                  ? {
                                      rewardId: null,
                                      points: 50,
                                      ...(p.label.trim() ? {} : { label: '50 SC' }),
                                    }
                                  : {
                                      rewardId: id || null,
                                      points: 0,
                                      ...(p.label.trim() || !id
                                        ? {}
                                        : {
                                            label: rewards.find((x) => x.rewardId === id)!.title.slice(0, 40),
                                          }),
                                    },
                              )
                            }
                          >
                            <option value="">Nothing won</option>
                            <option value="points">SampCoins</option>
                            {rewards.map((x) => (
                              <option key={x.rewardId} value={x.rewardId}>
                                {x.title}
                                {x.state === 'live' || x.state === 'out'
                                  ? x.stockNow.left === null
                                    ? ''
                                    : ` (${x.stockNow.left} left)`
                                  : ` (${STATE_LABEL[x.state].toLowerCase()})`}
                              </option>
                            ))}
                          </Choose>
                        </Field>
                        {p.points ? (
                          <Field label="SampCoins won">
                            <Num
                              value={p.points}
                              min={1}
                              onChange={(n) => {
                                const points = Math.max(1, Math.round(n ?? 1));
                                change(p.id, {
                                  points,
                                  ...(p.label === `${p.points} SC` ? { label: `${points} SC` } : {}),
                                });
                              }}
                            />
                          </Field>
                        ) : null}
                        <Field label="Weight">
                          <Num
                            value={p.weight}
                            onChange={(n) => change(p.id, { weight: Math.max(0, Math.round(n ?? 0)) })}
                          />
                        </Field>
                        <Field label="At most, in all">
                          <Num
                            placeholder="No limit"
                            none={null}
                            min={1}
                            value={p.most}
                            onChange={(most) => change(p.id, { most })}
                          />
                        </Field>
                      </div>
                      <details className="mt-2 text-[12.5px]">
                        <summary className="cursor-pointer text-fg-3">
                          Drawing, picture and dates
                          {p.from || p.to ? ' · has dates' : ''}
                          {p.art || p.pictureId ? ' · own look' : ''}
                        </summary>
                        <div className="mt-2 grid gap-2.5">
                          <ArtPick
                            only={PRIZES}
                            value={p.art}
                            none="By itself"
                            onChange={(art) => change(p.id, { art })}
                          />
                          <div className="grid gap-2.5 sm:grid-cols-3">
                            <PictureField
                              label="Picture"
                              value={p.pictureId}
                              onChange={(pictureId) => change(p.id, { pictureId })}
                            />
                            <Field label="Can come up from" optional>
                              <input
                                className={input}
                                type="datetime-local"
                                value={toBox(p.from)}
                                onChange={(e) => change(p.id, { from: fromBox(e.target.value) })}
                              />
                            </Field>
                            <Field label="Until" optional>
                              <input
                                className={input}
                                type="datetime-local"
                                value={toBox(p.to)}
                                onChange={(e) => change(p.id, { to: fromBox(e.target.value) })}
                              />
                            </Field>
                          </div>
                          {reward && reward.state !== 'live' ? (
                            <p className="text-danger">
                              This prize can’t come up now: {STATE_LABEL[reward.state].toLowerCase()}.
                            </p>
                          ) : null}
                        </div>
                      </details>
                    </li>
                  );
                })}
              </ul>
              <button
                type="button"
                className={`${btn.secondary} mt-2`}
                disabled={parts.length >= 16}
                onClick={() => setParts((l) => [...l, part(l.length)])}
              >
                <Plus className="size-4" aria-hidden /> Add a result
              </button>
            </div>
            {wheel ? (
              <div className="grid place-items-center gap-2 rounded-3xl bg-[radial-gradient(circle_at_50%_42%,#b52ad6,#5b1ab0_48%,#1d0a47)] p-4 lg:sticky lg:top-0">
                <Wheel
                  size={226}
                  parts={parts
                    .filter((p) => p.on)
                    .map((p) => ({
                      label: p.label || '…',
                      color: p.color,
                      art: partArt({ art: p.art, points: p.points, prize: partWins(p) }),
                      picture: p.pictureId ? `/benefits/picture/${p.pictureId}` : null,
                    }))}
                />
                <span className="text-[12px] text-white">Members see this wheel</span>
              </div>
            ) : null}
          </div>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Campaign" optional hint="Pausing a campaign pauses everything in it">
            <Choose value={v.campaignId ?? ''} onChange={(c) => set({ campaignId: c || null })}>
              <option value="">No campaign</option>
              {desk.campaigns.map((c) => (
                <option key={c.campaignId} value={c.campaignId}>
                  {c.title}
                </option>
              ))}
            </Choose>
          </Field>
          <Switch
            on={!!v.teaser}
            onChange={(teaser) => set({ teaser })}
            label="Show as “Coming soon”"
            hint="Members see it before it opens"
          />
          <Field label="Opens" optional hint="In your own time zone">
            <input
              className={input}
              type="datetime-local"
              value={toBox(v.from)}
              onChange={(e) => set({ from: fromBox(e.target.value) })}
            />
          </Field>
          <Field label="Closes" optional>
            <input
              className={input}
              type="datetime-local"
              value={toBox(v.to)}
              onChange={(e) => set({ to: fromBox(e.target.value) })}
            />
          </Field>
          <Field label="Terms" optional>
            <textarea
              className={input}
              rows={3}
              maxLength={3000}
              value={v.terms ?? ''}
              onChange={(e) => set({ terms: e.target.value })}
            />
          </Field>
          <div className="grid content-start gap-1 text-[13px]">
            <span className="font-medium">Countries</span>
            <CountryPick
              label="Add a country for this campaign"
              none="Every country that is open for draws in Reward settings"
              value={v.countries ?? []}
              onChange={(countries) => set({ countries })}
            />
          </div>
        </div>
        <div className="grid gap-2">
          <p className="text-[13px] font-medium">Who gets it</p>
          <AudienceField value={v.audience} onChange={(audience) => set({ audience })} desk={desk} />
        </div>
        <Switch
          on={!!v.on}
          onChange={(on) => set({ on })}
          label="On"
          hint="Members see it once draws are open in Reward settings"
        />
      </div>
      <FormEnd
        onClose={onClose}
        pending={pending}
        ready={
          v.title.trim().length >= 2 &&
          (v.turn !== 'campaign' || !!v.bonus) &&
          parts.every((p) => p.label.trim())
        }
        onSave={() =>
          run(
            () =>
              saveBenefitGameAction(game?.gameId ?? null, {
                ...v,
                title: v.title.trim(),
                parts: parts.map((p) => ({ ...p, label: p.label.trim(), emoji: p.emoji.trim() || '🎁' })),
              }),
            'Saved',
            onClose,
          )
        }
      />
    </SmallModal>
  );
}
