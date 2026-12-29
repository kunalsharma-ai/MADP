'use client';

import { useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import type { ConnectResult } from '@/app/connect-actions';
import { btn, input } from '@/components/ui';

export const flip = <T,>(list: readonly T[], v: T): T[] =>
  list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

/** Runs one change, says how it went and shows the fresh values. */
export function useChange() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (work: () => Promise<ConnectResult>, done: string, after?: () => void) =>
    start(async () => {
      const r = await work();
      if (!r.ok) return void toast.error(r.error);
      const problem = 'problem' in r && typeof r.problem === 'string' ? r.problem : null;
      if (problem) toast.warning(`Saved in MADP. The panel does not have it yet: ${problem}`);
      else toast.success(done);
      after?.();
      router.refresh();
    });
  return { pending, run };
}

/** The reason and the Save button under a form. */
export function SaveBar({
  label = 'Save',
  changed = true,
  problem,
  pending,
  onSave,
}: {
  label?: string;
  changed?: boolean;
  problem?: string | null;
  pending: boolean;
  onSave: (reason: string, clear: () => void) => void;
}) {
  const [reason, setReason] = useState('');
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-4">
      <input
        className={`${input} max-w-md`}
        value={reason}
        maxLength={500}
        aria-label="Reason"
        placeholder="Reason (kept in the audit log)"
        onChange={(e) => setReason(e.target.value)}
      />
      <button
        type="button"
        className={btn.primary}
        disabled={pending || !changed || Boolean(problem) || reason.trim().length < 5}
        onClick={() => onSave(reason.trim(), () => setReason(''))}
      >
        {pending ? 'Working…' : label}
      </button>
      {problem ? <p className="text-[12.5px] text-danger">{problem}</p> : null}
    </div>
  );
}

/** A button that asks for a reason before it runs one change. */
export function AskReason({
  label,
  done,
  danger,
  primary,
  disabled,
  minLength = 5,
  work,
}: {
  label: string;
  done: string;
  danger?: boolean;
  primary?: boolean;
  disabled?: boolean;
  minLength?: number;
  work: (reason: string) => Promise<ConnectResult>;
}) {
  const { pending, run } = useChange();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!open)
    return (
      <button
        type="button"
        disabled={disabled}
        className={`${primary ? btn.primary : btn.secondary} ${danger ? 'text-danger' : ''}`}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
    );
  return (
    <span className="flex min-w-64 flex-wrap items-center gap-1.5">
      <input
        className={`${input} w-64 py-1 text-[12.5px]`}
        autoFocus
        value={reason}
        maxLength={500}
        aria-label={`Reason: ${label}`}
        placeholder="Reason (kept in the audit log)"
        onChange={(e) => setReason(e.target.value)}
      />
      <button
        type="button"
        className={btn.secondary}
        disabled={pending || reason.trim().length < minLength}
        onClick={() =>
          run(
            () => work(reason.trim()),
            done,
            () => {
              setOpen(false);
              setReason('');
            },
          )
        }
      >
        {label}
      </button>
      <button type="button" className={btn.ghost} onClick={() => setOpen(false)}>
        Cancel
      </button>
    </span>
  );
}

/** A choice drawn as a pill that lights up when it is on. */
export function Chip({
  on,
  disabled,
  onClick,
  children,
}: {
  on: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-[12.5px] font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default ${
        on
          ? 'border-transparent bg-gradient-to-r from-[#4f5bd5] to-[#8b5cf6] text-white shadow-soft'
          : 'border-border bg-surface text-fg-3 hover:border-accent/50'
      }`}
    >
      {children}
    </button>
  );
}
