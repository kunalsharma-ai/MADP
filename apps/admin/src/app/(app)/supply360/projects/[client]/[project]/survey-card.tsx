'use client';

import { createContext, useContext, useMemo, useState, useTransition, type ReactNode } from 'react';
import { toast } from 'sonner';
import type { Supply360PanelView } from '@madp/contracts';
import { chooseMembersAction, decidePointsAction, saveSurveyCardAction } from '@/app/survey-card-actions';
import { Toggle } from '@/components/toggle';
import { btn, input } from '@/components/ui';
import type { Result } from '@/lib/result';

interface Target {
  client: string;
  project: string;
}
const n = (x: number, one: string, many = `${one}s`) => `${x} ${x === 1 ? one : many}`;

function useRun() {
  const [pending, start] = useTransition();
  const run = <T,>(fn: () => Promise<Result<T>>, ok: (d: T) => string, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error);
      toast.success(ok(r.data));
      after?.();
    });
  return { pending, run };
}

/** Name, minutes, points, who gets it, and the switch. Nothing shows on a panel until the switch is on. */
export function SurveyCardForm({ target, view }: { target: Target; view: Supply360PanelView | null }) {
  const [name, setName] = useState(view?.name ?? '');
  const [minutes, setMinutes] = useState(view?.minutes ? String(view.minutes) : '');
  const [points, setPoints] = useState(view ? String(view.points) : '');
  const [audience, setAudience] = useState<'all' | 'chosen'>(view?.audience ?? 'chosen');
  const [live, setLive] = useState(view?.live ?? false);
  const [reason, setReason] = useState('');
  const { pending, run } = useRun();
  const whole = (v: string, min: number, max: number) => /^\d+$/.test(v) && Number(v) >= min && Number(v) <= max;
  const problem =
    name.trim().length < 2
      ? 'Give the survey a name members will understand.'
      : minutes && !whole(minutes, 1, 600)
        ? 'Minutes: a whole number from 1 to 600, or leave it empty.'
        : !whole(points, 0, 100_000)
          ? 'Points: a whole number from 0 to 100,000.'
          : null;
  return (
    <form
      className="grid gap-4 px-5 py-4 text-[13px]"
      onSubmit={(e) => {
        e.preventDefault();
        if (problem) return;
        run(
          () =>
            saveSurveyCardAction({
              ...target,
              name: name.trim(),
              minutes: minutes ? Number(minutes) : null,
              points: Number(points),
              audience,
              live,
              reason: reason.trim(),
            }),
          (d) =>
            `Saved. ${live ? 'The survey shows on the panels within a minute or two.' : 'It does not show on the panels.'}${
              d.mailsHeld ? ` ${n(d.mailsHeld, 'mail')} now wait for your choice.` : ''
            }${d.mailsReleased ? ` ${n(d.mailsReleased, 'waiting mail')} can go now.` : ''}`,
          () => setReason(''),
        );
      }}
    >
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem_8rem]">
        <label className="grid gap-1">
          <span className="font-medium text-fg-2">Survey name members see</span>
          <input className={input} value={name} onChange={(e) => setName(e.target.value)} maxLength={160} placeholder="Your morning coffee" />
        </label>
        <label className="grid gap-1">
          <span className="font-medium text-fg-2">Minutes</span>
          <input className={input} value={minutes} onChange={(e) => setMinutes(e.target.value)} inputMode="numeric" placeholder="Auto" title="Left empty, the minutes Supply360 sends are used" />
        </label>
        <label className="grid gap-1">
          <span className="font-medium text-fg-2">Points</span>
          <input className={input} value={points} onChange={(e) => setPoints(e.target.value)} inputMode="numeric" placeholder="150" />
        </label>
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-1 font-medium text-fg-2">Who gets it</legend>
        <label className="flex items-start gap-2">
          <input type="radio" name="audience" className="mt-0.5" checked={audience === 'chosen'} onChange={() => setAudience('chosen')} />
          <span>
            <b>Only members I choose.</b> <span className="text-fg-3">The survey and its mail go only to the members you choose in the list below. The other mails wait.</span>
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input type="radio" name="audience" className="mt-0.5" checked={audience === 'all'} onChange={() => setAudience('all')} />
          <span>
            <b>Everyone Supply360 sends it to.</b> <span className="text-fg-3">Mails that were waiting for your choice go too.</span>
          </span>
        </label>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Toggle on={live} label="Show on the Surveys page" onClick={() => setLive(!live)} />
        <span className={`font-medium ${live ? 'text-teal' : 'text-fg-3'}`}>{live ? 'Shows on the Surveys page' : 'Does not show on the Surveys page'}</span>
        {live !== (view?.live ?? false) ? <span className="text-warn">Not saved yet</span> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          className={`${input} min-w-0 flex-1 basis-60`}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason (kept in the audit log)"
          aria-label="Reason"
          maxLength={500}
        />
        <button className={btn.primary} disabled={pending || !!problem || reason.trim().length < 5}>
          Save
        </button>
      </div>
      {problem && (name || points) ? <p className="text-[12px] text-warn">{problem}</p> : null}
    </form>
  );
}

const Picks = createContext<{ picked: Set<string>; set: (ids: string[], on: boolean) => void } | null>(null);

/** Holds which rows are ticked, for the bar above the table and the boxes in it. */
export function PickProvider({ children }: { children: ReactNode }) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const value = useMemo(
    () => ({
      picked,
      set: (ids: string[], on: boolean) =>
        setPicked((old) => {
          const next = new Set(old);
          for (const id of ids) if (on) next.add(id);
          else next.delete(id);
          return next;
        }),
    }),
    [picked],
  );
  return <Picks.Provider value={value}>{children}</Picks.Provider>;
}

export function PickBox({ ids, label }: { ids: string[]; label: string }) {
  const c = useContext(Picks);
  if (!c) return null;
  const on = ids.length > 0 && ids.every((x) => c.picked.has(x));
  return <input type="checkbox" className="size-4 align-middle" aria-label={label} checked={on} onChange={() => c.set(ids, !on)} />;
}

/** Choose members (one by one or the next N), and approve or reject points for those who finished. */
export function PickBar({
  target,
  panel,
  rows,
  audience,
  canPoints,
}: {
  target: Target;
  /** The panel the list is filtered to: "choose the next N" stays inside it. */
  panel?: string;
  rows: { id: string; pointsWaiting: boolean; points: number | null }[];
  audience: 'all' | 'chosen';
  canPoints: boolean;
}) {
  const c = useContext(Picks);
  const [count, setCount] = useState('');
  const [reason, setReason] = useState('');
  const { pending, run } = useRun();
  if (!c) return null;
  // Only rows on this page count: a tick on a row that is no longer shown must not act on it.
  const sel = rows.filter((r) => c.picked.has(r.id));
  const ids = sel.map((r) => r.id);
  const waiting = sel.filter((r) => r.pointsWaiting);
  const total = waiting.reduce((a, r) => a + (r.points ?? 0), 0);
  const clear = () => c.set(ids, false);
  const choose = (chosen: boolean) =>
    run(
      () => chooseMembersAction({ ...target, chosen, members: ids }),
      (d) => `${n(d.changed, 'member')} ${chosen ? 'chosen' : 'taken back'}.${d.mailsReleased ? ` ${n(d.mailsReleased, 'mail')} can go now.` : ''}`,
      clear,
    );
  const decide = (decision: 'approve' | 'reject') =>
    run(
      () => decidePointsAction({ ...target, members: waiting.map((r) => r.id), decision, reason: reason.trim() }),
      (d) =>
        `${decision === 'approve' ? 'Approved' : 'Rejected'} for ${n(d.decided, 'member')}${decision === 'approve' ? `, ${d.points} points in all` : ''}.${
          d.skipped ? ` ${d.skipped} skipped.` : ''
        }`,
      () => {
        clear();
        setReason('');
      },
    );
  return (
    <div className="mx-5 mb-3 grid gap-3 rounded-xl border border-border bg-surface-2 p-3 text-[13px]">
      {audience === 'chosen' ? (
        <div className="flex flex-wrap items-center gap-2">
          <button className={btn.primary} disabled={pending || !ids.length} onClick={() => choose(true)}>
            Send to ticked ({ids.length})
          </button>
          <button className={btn.secondary} disabled={pending || !ids.length} onClick={() => choose(false)}>
            Take back ticked
          </button>
          <span className="ml-2 text-fg-3">or the next</span>
          <input
            className={input}
            style={{ width: '5rem' }}
            value={count}
            onChange={(e) => setCount(e.target.value)}
            inputMode="numeric"
            aria-label="How many members"
            placeholder="10"
          />
          <button
            className={btn.secondary}
            disabled={pending || !/^\d+$/.test(count) || Number(count) < 1 || Number(count) > 5000}
            onClick={() =>
              run(
                () => chooseMembersAction({ ...target, chosen: true, count: Number(count), ...(panel ? { panel } : {}) }),
                (d) => `${n(d.changed, 'member')} chosen.`,
                () => setCount(''),
              )
            }
          >
            Send to next members{panel ? ` on ${panel.toUpperCase()}` : ''}
          </button>
        </div>
      ) : null}
      {canPoints ? (
        waiting.length ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">
              {n(waiting.length, 'member')} finished, {total} points in all
            </span>
            <input
              className={`${input} min-w-0 flex-1 basis-52`}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason (kept in the audit log)"
              aria-label="Reason"
              maxLength={500}
            />
            <button className={btn.primary} disabled={pending || reason.trim().length < 5} onClick={() => decide('approve')}>
              Approve points
            </button>
            <button className={`${btn.secondary} text-danger`} disabled={pending || reason.trim().length < 5} onClick={() => decide('reject')}>
              Reject
            </button>
          </div>
        ) : (
          <p className="text-fg-3">To approve points, tick members whose card says “Points waiting”.</p>
        )
      ) : null}
    </div>
  );
}
