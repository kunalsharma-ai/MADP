'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { holdCreateAction } from '@/app/panel-actions';
import { btn, input } from '@/components/ui';

/**
 * "Hold" on one ledger line (a survey or reward entry): its points leave the member's available balance until the hold
 * is released on Points approvals & holds. The member sees the note, never the reason. Needs points.adjust; the API
 * refuses it otherwise. Works on every panel that serves the contract's hold routes (MFR, T2O, MHO).
 */
export function HoldEntry({
  member,
  source,
  entry,
}: {
  member: string;
  source: 'survey' | 'reward';
  entry: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [by, setBy] = useState('');
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button
        className={btn.ghost}
        onClick={() => setOpen(true)}
        title="Hold these points while they are checked"
      >
        Hold
      </button>
    );
  return (
    <form
      className="flex min-w-[260px] flex-col gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await holdCreateAction(member, {
            source,
            entry,
            reason: reason.trim(),
            memberNote: note.trim() || undefined,
            expectedBy: by || undefined,
          });
          if (!r.ok) return void toast.error(r.error);
          toast.success(r.data.existing ? 'Already on hold' : 'On hold: the points are out of the balance');
          setOpen(false);
        });
      }}
    >
      <input
        className={input}
        required
        minLength={5}
        maxLength={500}
        placeholder="Reason (only admins see it)"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <input
        className={input}
        maxLength={200}
        placeholder="Member sees (default: Being checked by our quality team)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <label className="flex items-center gap-2 text-[12px] text-fg-2">
        Expected by
        <input className={input} type="date" value={by} onChange={(e) => setBy(e.target.value)} />
      </label>
      <div className="flex gap-1">
        <button className={btn.secondary} disabled={pending || reason.trim().length < 5}>
          Hold points
        </button>
        <button type="button" className={btn.ghost} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
