'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { RefreshCw } from 'lucide-react';
import type { FamilyPanelState } from '@madp/contracts';
import { btn, fmtDate, input } from '@/components/ui';
import { refreshFamily, stopParent } from './actions';

/** When each panel's list was last read, and a button to read it now. */
export function FamilyStatus({ panels }: { panels: FamilyPanelState[] }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface px-4 py-3 text-[13px] shadow-soft">
      {panels.map((p) => (
        <span
          key={p.panel}
          className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-xl border border-border bg-surface-2/60 px-3 py-1"
        >
          <span
            className={`size-2 rounded-full ${errors[p.panel] || !p.supported ? 'bg-warn' : 'bg-teal'}`}
            aria-hidden
          />
          <b>{p.panel.toUpperCase()}</b>
          <span className="text-fg-3">
            {!p.supported ? (
              <>
                needs its new version, then Check contract on{' '}
                <Link className="text-accent hover:underline" href="/panel-connections">
                  Panel connections
                </Link>
              </>
            ) : errors[p.panel] ? (
              errors[p.panel]
            ) : p.lastRefreshAt ? (
              `read ${fmtDate(p.lastRefreshAt)}`
            ) : (
              'not read yet'
            )}
          </span>
        </span>
      ))}
      <button
        className={`${btn.secondary} ml-auto`}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await refreshFamily();
            if (!r.ok) return void toast.error(r.error);
            const bad = r.data.panels.filter((p) => p.error);
            setErrors(Object.fromEntries(bad.map((p) => [p.panel, p.error!])));
            if (bad.length)
              toast.error(`${bad.map((p) => p.panel.toUpperCase()).join(', ')}: could not be read`);
            else toast.success('The lists are up to date');
          })
        }
      >
        <RefreshCw className={`size-4 ${pending ? 'motion-safe:animate-spin' : ''}`} aria-hidden />
        Refresh now
      </button>
    </div>
  );
}

/** A parent told the team no. There is no "yes" here: only the parent can say it. */
export function StopParent({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button className={`${btn.ghost} whitespace-nowrap`} onClick={() => setOpen(true)}>
        Mark as no
      </button>
    );
  return (
    <div className="flex min-w-72 items-center gap-1.5">
      <input
        className={`${input} py-1 text-[12px]`}
        autoFocus
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={500}
        aria-label="Reason"
        placeholder="How did the parent tell you?"
      />
      <button
        className={btn.secondary}
        disabled={pending || reason.trim().length < 5}
        onClick={() =>
          start(async () => {
            const r = await stopParent(id, reason.trim());
            if (!r.ok) return void toast.error(r.error);
            toast.success('No more surveys for this parent');
            setOpen(false);
          })
        }
      >
        Save
      </button>
      <button className={btn.ghost} onClick={() => setOpen(false)}>
        Cancel
      </button>
    </div>
  );
}
