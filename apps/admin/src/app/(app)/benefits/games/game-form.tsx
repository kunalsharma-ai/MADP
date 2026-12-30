'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  BENEFIT_TURNS,
  benefitChances,
  type BenefitAdminGame,
  type BenefitDesk,
  type BenefitGameKind,
  type BenefitPart,
  type SaveBenefitGame,
} from '@madp/contracts';
import { saveBenefitGameAction } from '@/app/benefit-actions';
import { SmallModal } from '@/components/small-modal';
import { Toggle } from '@/components/toggle';
import { btn, input } from '@/components/ui';
import { cn } from '@/lib/cn';
import {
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
import { Wheel } from './wheel';

const TINTS = ['#7C3AED', '#0E7490', '#C2410C', '#047857', '#BE123C', '#1D4ED8', '#A16207', '#9D174D'];
const TURN = {
  milestone: ['Opens by itself at a number of points', 'No points are taken'],
  points: ['Costs points', 'Points are taken for every turn'],
} as const;
const newId = () => Math.random().toString(36).slice(2, 10).padEnd(8, 'x');
const part = (i: number, over: Partial<BenefitPart> = {}): BenefitPart => ({
  id: newId(),
  label: '',
  emoji: '🎁',
  color: TINTS[i % TINTS.length]!,
  pictureId: null,
  rewardId: null,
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
  again: g.again,
  perDay: g.perDay,
  perWeek: g.perWeek,
  perMonth: g.perMonth,
  countries: g.countries,
  from: g.from,
  to: g.to,
  on: g.on,
  parts: g.parts.map(({ id, label, emoji, color, pictureId, rewardId, weight, most, on }) => ({
    id,
    label,
    emoji,
    color,
    pictureId,
    rewardId,
    weight,
    most,
    on,
  })),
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
      : [part(0), part(1), part(2, { label: 'Better luck next time', emoji: '🍀', weight: 80 })],
  );
  const set = (x: Partial<SaveBenefitGame>) => setV((o) => ({ ...o, ...x }));
  const change = (id: string, x: Partial<BenefitPart>) =>
    setParts((l) => l.map((p) => (p.id === id ? { ...p, ...x } : p)));
  const share = new Map(
    benefitChances(parts.filter((p) => p.on && p.weight > 0)).map((c) => [c.part.id, c.percent]),
  );
  const rewards = desk.rewards.filter((r) => !r.archivedAt);
  const win = parts.filter((p) => p.rewardId).reduce((n, p) => n + (share.get(p.id) ?? 0), 0);
  return (
    <SmallModal
      wide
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
              Paying points for a chance to win is treated like a stake in some countries. Ask your lawyer
              about this one by itself.
            </p>
          ) : null}
        </fieldset>
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
          <Field label={v.turn === 'points' ? 'Points for a turn' : 'Points to earn'} must>
            <Num value={v.points} min={1} onChange={(n) => set({ points: n || 1 })} />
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
            label={`Again after every ${v.points.toLocaleString('en-IN')} points`}
            hint="Off: one turn for each member, ever"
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
            {wheel ? <Wheel parts={parts.filter((p) => p.on)} size={96} /> : null}
          </div>
          <ul className="grid gap-2">
            {parts.map((p, i) => (
              <li key={p.id} className="rounded-xl border border-border p-3">
                <div className="grid grid-cols-[auto_1fr] items-center gap-2 sm:grid-cols-[auto_4rem_1fr_1fr_5.5rem_5.5rem_4rem_auto]">
                  <input
                    type="color"
                    aria-label={`Colour of result ${i + 1}`}
                    className="h-9 w-10 cursor-pointer rounded-lg border border-border bg-surface p-0.5"
                    value={p.color}
                    onChange={(e) => change(p.id, { color: e.target.value })}
                  />
                  <input
                    className={`${input} text-center`}
                    aria-label={`Emoji of result ${i + 1}`}
                    maxLength={12}
                    value={p.emoji}
                    onChange={(e) => change(p.id, { emoji: e.target.value })}
                  />
                  <input
                    className={`${input} col-span-2 sm:col-span-1`}
                    aria-label={`Words of result ${i + 1}`}
                    placeholder="₹50 voucher"
                    maxLength={40}
                    value={p.label}
                    onChange={(e) => change(p.id, { label: e.target.value })}
                  />
                  <Choose
                    className="col-span-2 sm:col-span-1"
                    aria-label={`Prize of result ${i + 1}`}
                    value={p.rewardId ?? ''}
                    onChange={(id) =>
                      change(p.id, {
                        rewardId: id || null,
                        ...(p.label.trim() || !id
                          ? {}
                          : { label: rewards.find((r) => r.rewardId === id)!.title.slice(0, 40) }),
                      })
                    }
                  >
                    <option value="">Nothing won</option>
                    {rewards.map((r) => (
                      <option key={r.rewardId} value={r.rewardId}>
                        {r.title}
                        {r.state === 'live' || r.state === 'out'
                          ? r.stockNow.left === null
                            ? ''
                            : ` (${r.stockNow.left} left)`
                          : ` (${STATE_LABEL[r.state].toLowerCase()})`}
                      </option>
                    ))}
                  </Choose>
                  <Num
                    aria-label={`Weight of result ${i + 1}`}
                    title="Weight"
                    value={p.weight}
                    onChange={(n) => change(p.id, { weight: Math.max(0, Math.round(n ?? 0)) })}
                  />
                  <Num
                    aria-label={`Result ${i + 1} at most so many times`}
                    title="At most so many times"
                    placeholder="No limit"
                    none={null}
                    min={1}
                    value={p.most}
                    onChange={(most) => change(p.id, { most })}
                  />
                  <span className="num text-right text-[13px] font-semibold">{share.get(p.id) ?? 0}%</span>
                  <span className="flex items-center justify-end gap-1">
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
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-[12px] text-fg-3">
            In each line: colour, emoji, words, prize, weight, how often at most, chance.
          </p>
          <button
            type="button"
            className={`${btn.secondary} mt-2`}
            disabled={parts.length >= 16}
            onClick={() => setParts((l) => [...l, part(l.length)])}
          >
            <Plus className="size-4" aria-hidden /> Add a result
          </button>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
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
        ready={v.title.trim().length >= 2 && parts.every((p) => p.label.trim())}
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
