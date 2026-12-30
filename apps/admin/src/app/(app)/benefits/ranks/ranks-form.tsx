'use client';

import { useId, useState } from 'react';
import {
  RANK_COUNT,
  RankSettingsSchema,
  rankEmblem,
  type RankSettings,
  type RankSettingsView,
  type RankStep,
} from '@madp/contracts';
import { toast } from 'sonner';
import { saveRankSettingsAction } from '@/app/benefit-actions';
import { Card, CardHeader, btn, input } from '@/components/ui';
import { Toggle } from '@/components/toggle';
import { Field, Num, useDo } from '../lib';

type System = 'games' | 'brain';
type NameRules = NonNullable<RankSettings['names']>;

/** Drawn from two numbers by our own code: nothing a person typed is in it. */
function Emblem({ system, art, size = 56 }: { system: System | 'streak'; art: number; size?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <span
      aria-hidden
      className="block shrink-0 [&>svg]:size-full"
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: rankEmblem(system, art, `em${id}`) }}
    />
  );
}

const LADDERS: { id: System; title: string; hint: string }[] = [
  {
    id: 'games',
    title: 'Games ranks',
    hint: 'From rated matches against people. Everybody starts at 1,000; a win moves the rating up, a loss down.',
  },
  {
    id: 'brain',
    title: 'Brain Arena ranks',
    hint: 'From checked rounds, 0 to 1,000. Easy rounds reach 300, Medium 500, Hard 750, Expert 900.',
  },
];

/** The rules of the gaming name members pick on My Gaming Profile. */
function Names({ value, onChange }: { value: NameRules; onChange: (x: Partial<NameRules>) => void }) {
  const [words, setWords] = useState(value.blocked.join('\n'));
  return (
    <Card id="names">
      <CardHeader
        title="Gaming names"
        hint="Each name exists once in all of SampConnect, capital letters or not. The Player ID never changes."
      />
      <div className="grid gap-3.5 px-5 py-4 sm:grid-cols-3">
        <Field label="Changes allowed" hint="The first name is always free">
          <Num max={50} value={value.changes} onChange={(n) => onChange({ changes: n ?? 0 })} />
        </Field>
        <Field label="In so many days">
          <Num min={1} max={365} value={value.days} onChange={(n) => onChange({ days: n ?? 1 })} />
        </Field>
        <Field label="Days an old name stays locked" hint="So nobody can pose as its last owner">
          <Num max={365} value={value.holdDays} onChange={(n) => onChange({ holdDays: n ?? 0 })} />
        </Field>
        <div className="sm:col-span-3">
          <Field
            label="Blocked words"
            hint="One per line. No gaming name may contain them. SampConnect already blocks abuse and names like Admin or Support."
          >
            <textarea
              className={`${input} h-auto min-h-24 py-2`}
              value={words}
              onChange={(e) => {
                setWords(e.target.value);
                onChange({
                  blocked: [
                    ...new Set(
                      e.target.value
                        .split(/[\n,]/)
                        .map((w) => w.trim())
                        .filter(Boolean),
                    ),
                  ],
                });
              }}
            />
          </Field>
        </div>
      </div>
    </Card>
  );
}

export function RanksForm({ view, canEdit }: { view: RankSettingsView; canEdit: boolean }) {
  const [s, setS] = useState<RankSettings>(view.settings);
  const [note, setNote] = useState('');
  const [undo, setUndo] = useState(0);
  const save = useDo();
  const changed = JSON.stringify(s) !== JSON.stringify(view.settings);
  const step = (k: System, i: number, x: Partial<RankStep>) =>
    setS((o) => ({
      ...o,
      ranks: { ...o.ranks, [k]: o.ranks[k].map((r, j) => (i === j ? { ...r, ...x } : r)) },
    }));
  const title = (i: number, x: Partial<RankSettings['streak'][number]>) =>
    setS((o) => ({ ...o, streak: o.streak.map((r, j) => (i === j ? { ...r, ...x } : r)) }));
  const prize = (id: string, x: Partial<RankSettings['achievements'][string]>) =>
    setS((o) => ({ ...o, achievements: { ...o.achievements, [id]: { ...o.achievements[id]!, ...x } } }));
  return (
    <div className="grid gap-5 pb-24">
      <fieldset disabled={!canEdit} className="grid gap-5">
        <legend className="sr-only">Ranks, streak titles, achievements and gaming names</legend>
        {LADDERS.map((l) => (
          <Card id={l.id} key={l.id}>
            <CardHeader title={l.title} hint={l.hint} />
            <ol className="grid gap-3 px-5 py-4 lg:grid-cols-2">
              {s.ranks[l.id].map((r, i) => (
                <li key={i} className="flex items-center gap-3 rounded-xl border border-border p-3">
                  <Emblem system={l.id} art={r.art} />
                  <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 sm:grid-cols-[1fr_96px_84px]">
                    <div className="col-span-2 sm:col-span-1">
                      <Field label={`Rank ${i + 1}`}>
                        <input
                          className={input}
                          maxLength={30}
                          value={r.title}
                          onChange={(e) => step(l.id, i, { title: e.target.value })}
                        />
                      </Field>
                    </div>
                    <Field label="From rating">
                      <Num
                        value={r.from}
                        disabled={i === 0}
                        max={l.id === 'brain' ? 1000 : 5000}
                        onChange={(n) => step(l.id, i, { from: n ?? 0 })}
                      />
                    </Field>
                    <Field label="Emblem">
                      <select
                        className={input}
                        value={r.art}
                        onChange={(e) => step(l.id, i, { art: Number(e.target.value) })}
                      >
                        {Array.from({ length: RANK_COUNT }, (_, n) => (
                          <option key={n} value={n + 1}>
                            {n + 1}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                </li>
              ))}
            </ol>
            {l.id === 'games' ? (
              <div className="grid gap-3.5 border-t border-border px-5 py-4 sm:grid-cols-2 xl:grid-cols-3">
                <Field
                  label="Rated matches in one game before it counts"
                  hint="Higher ranks also need different opponents: rank 5 needs 3, rank 10 needs 8"
                >
                  <Num
                    min={1}
                    max={20}
                    value={s.ranks.placement}
                    onChange={(n) => setS((o) => ({ ...o, ranks: { ...o.ranks, placement: n ?? 1 } }))}
                  />
                </Field>
              </div>
            ) : null}
          </Card>
        ))}

        <Card id="streak">
          <CardHeader
            title="Streak titles"
            hint="Days in a row on SampConnect. Kept for good once reached; the SampCoins come once."
          />
          <ol className="grid gap-3 px-5 py-4 lg:grid-cols-2">
            {s.streak.map((r, i) => (
              <li key={i} className="flex items-center gap-3 rounded-xl border border-border p-3">
                <Emblem system="streak" art={i + 1} />
                <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 sm:grid-cols-[1fr_84px_96px]">
                  <div className="col-span-2 sm:col-span-1">
                    <Field label={`Title ${i + 1}`}>
                      <input
                        className={input}
                        maxLength={60}
                        value={r.title}
                        onChange={(e) => title(i, { title: e.target.value })}
                      />
                    </Field>
                  </div>
                  <Field label="Days">
                    <Num min={1} max={3650} value={r.days} onChange={(n) => title(i, { days: n ?? 1 })} />
                  </Field>
                  <Field label="SampCoins">
                    <Num max={10_000} value={r.points} onChange={(n) => title(i, { points: n ?? 0 })} />
                  </Field>
                </div>
              </li>
            ))}
          </ol>
        </Card>

        <Card id="achievements">
          <CardHeader title="Achievements" hint="Each comes once, after SampConnect checked the results" />
          <ul className="grid gap-3 px-5 py-4 lg:grid-cols-2">
            {view.achievements.map((a) => {
              const r = s.achievements[a.id];
              if (!r) return null;
              return (
                <li key={a.id} className="grid gap-2 rounded-xl border border-border p-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 text-[13px] text-fg-2">
                      <span aria-hidden>{a.emoji}</span> {a.about}
                    </p>
                    <Toggle
                      label={`${r.title} is on`}
                      on={r.on}
                      disabled={!canEdit}
                      onClick={() => prize(a.id, { on: !r.on })}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_84px_96px]">
                    <div className="col-span-2 sm:col-span-1">
                      <Field label="Name">
                        <input
                          className={input}
                          maxLength={40}
                          value={r.title}
                          onChange={(e) => prize(a.id, { title: e.target.value })}
                        />
                      </Field>
                    </div>
                    <Field label={a.max === RANK_COUNT ? 'Rank' : 'N'}>
                      <Num
                        min={1}
                        max={a.max}
                        value={r.target}
                        onChange={(n) => prize(a.id, { target: n ?? 1 })}
                      />
                    </Field>
                    <Field label="SampCoins">
                      <Num max={1000} value={r.coins} onChange={(n) => prize(a.id, { coins: n ?? 0 })} />
                    </Field>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>

        {s.names ? (
          <Names
            key={undo}
            value={s.names}
            onChange={(x) => setS((o) => ({ ...o, names: { ...o.names!, ...x } }))}
          />
        ) : null}
      </fieldset>

      {canEdit && changed ? (
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface p-3 shadow-soft">
          <input
            className={`${input} min-w-0 flex-1 basis-56`}
            aria-label="Why do you change this?"
            placeholder="Why? Kept in the history"
            maxLength={200}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <button
            type="button"
            className={btn.ghost}
            onClick={() => {
              setS(view.settings);
              setUndo((n) => n + 1);
            }}
          >
            Undo
          </button>
          <button
            type="button"
            className={btn.primary}
            disabled={save.pending || note.trim().length < 3}
            onClick={() => {
              const wrong = RankSettingsSchema.safeParse(s).error?.issues[0];
              if (wrong) return void toast.error(wrong.message);
              save.run(() => saveRankSettingsAction(s, note.trim()), 'Saved. Members see it from now on.');
            }}
          >
            Save
          </button>
        </div>
      ) : null}
    </div>
  );
}
