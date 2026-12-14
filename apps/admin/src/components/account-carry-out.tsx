'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { carryOutAction } from '@/app/step4-actions';
import { btn, input } from '@/components/ui';

type Action = 'hold' | 'deactivate' | 'delete' | 'reactivate';

const ACTIONS: { key: Action; label: string; hint: string }[] = [
  {
    key: 'hold',
    label: 'Hold',
    hint: 'Account on hold, no end date. The member is signed out and cannot sign in.',
  },
  {
    key: 'deactivate',
    label: 'Deactivate',
    hint: 'Signed out and blocked for the days you pick. MADP switches the account back on when they are over.',
  },
  {
    key: 'delete',
    label: 'Delete',
    hint: 'Signed out at once and the account is gone for the member. A second admin deletes it for good after the window.',
  },
  { key: 'reactivate', label: 'Reactivate', hint: 'Take a held or deactivated account back.' },
];
const DAYS: Record<Action, number[]> = {
  hold: [],
  deactivate: [30, 60, 90],
  delete: [30, 60],
  reactivate: [],
};

/** What the member asked for, as the action to start with. */
function startWith(kind: string): Action {
  return (['hold', 'deactivate', 'delete', 'reactivate'] as const).find((k) => k === kind) ?? 'delete';
}

/**
 * Carry out a data request on the panel: the admin picks Hold, Deactivate (30/60/90 days), Delete (30/60-day window
 * before the permanent delete) or Reactivate, gives a reason, and may write a note for the member.
 */
export function AccountCarryOut({ id, kind, days }: { id: string; kind: string; days: number | null }) {
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<Action>(startWith(kind));
  const [pick, setPick] = useState<number>(days && DAYS.deactivate.includes(days) ? days : 30);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button className={btn.secondary} onClick={() => setOpen(true)}>
        Carry out
      </button>
    );
  const choices = DAYS[action];
  const chosenDays = choices.length ? (choices.includes(pick) ? pick : choices[0]!) : undefined;
  const hint = ACTIONS.find((a) => a.key === action)!.hint;
  return (
    <div className="grid w-80 gap-2 rounded-xl border border-border bg-surface-2 p-3">
      <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="What to do">
        {ACTIONS.map((a) => (
          <button
            key={a.key}
            role="radio"
            aria-checked={action === a.key}
            className={
              action === a.key
                ? `${btn.secondary} border-accent text-accent ${a.key === 'delete' ? 'text-danger' : ''}`
                : btn.ghost
            }
            onClick={() => setAction(a.key)}
          >
            {a.label}
          </button>
        ))}
      </div>
      {choices.length ? (
        <label className="flex items-center gap-2 text-[12px] text-fg-2">
          {action === 'delete' ? 'Delete for good after' : 'For'}
          <select
            className={`${input} w-28 py-1 text-[12px]`}
            value={chosenDays}
            onChange={(ev) => setPick(Number(ev.target.value))}
          >
            {choices.map((d) => (
              <option key={d} value={d}>
                {d} days
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <p className="text-[11px] text-fg-3">{hint}</p>
      <input
        className={`${input} py-1 text-[12px]`}
        value={reason}
        onChange={(ev) => setReason(ev.target.value)}
        placeholder="Reason (kept in the audit log)"
        maxLength={500}
      />
      <input
        className={`${input} py-1 text-[12px]`}
        value={note}
        onChange={(ev) => setNote(ev.target.value)}
        placeholder="Note for the member (optional, also in their e-mail)"
        maxLength={300}
      />
      <div className="flex gap-1.5">
        <button
          className={btn.primary}
          disabled={pending || reason.trim().length < 5}
          onClick={() =>
            start(async () => {
              const r = await carryOutAction(id, {
                action,
                ...(chosenDays ? { days: chosenDays } : {}),
                reason: reason.trim(),
                ...(note.trim() ? { note: note.trim() } : {}),
              });
              if (!r.ok) return void toast.error(r.error);
              const label = ACTIONS.find((a) => a.key === action)!.label;
              // The member's e-mail waits in Sending control's queue until the master and brand switches are on.
              const mail = r.data.mail?.queued
                ? ` The member's e-mail${r.data.mail.to ? ` to ${r.data.mail.to}` : ''} is queued in Sending control.`
                : r.data.mail?.skipped === 'no_email'
                  ? ' No e-mail sent: the panel has no usable address for this member.'
                  : r.data.mail
                    ? ' The member could not be e-mailed.'
                    : '';
              toast.success(
                r.data.dueAt
                  ? `${label}: done. Ends ${new Date(r.data.dueAt).toLocaleDateString('en-GB')}.${mail}`
                  : `${label}: done.${mail}`,
              );
              setOpen(false);
            })
          }
        >
          {pending ? 'Working…' : ACTIONS.find((a) => a.key === action)!.label}
        </button>
        <button className={btn.ghost} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}
