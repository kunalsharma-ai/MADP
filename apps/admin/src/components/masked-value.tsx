'use client';

import { useEffect, useState, useTransition } from 'react';
import { Copy, Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import type { RevealVia } from '@madp/contracts';
import { revealAction, type RevealTarget } from '@/app/reveal-actions';
import { cn } from '@/lib/cn';
import { SmallModal } from './small-modal';
import { btn, input } from './ui';

/** A value opened on screen hides itself again after this long. */
const SHOWN_FOR_MS = 60_000;

/**
 * A masked e-mail, phone or date of birth with Show and Copy beside it (Kunal, 28 Dec 2026). Both ask for a reason;
 * the API returns the one value and the audit log keeps who, whose, when and why. Copy puts the value on the clipboard
 * without showing it. Without the permission only the masked value shows.
 */
export function MaskedValue({
  value,
  label,
  target,
  canReveal,
  className,
}: {
  /** The masked value, as the API sent it. */
  value: string | null | undefined;
  /** What it is, in the dialog: "e-mail", "phone number". */
  label: string;
  target: RevealTarget;
  canReveal: boolean;
  className?: string;
}) {
  const [ask, setAsk] = useState<RevealVia | null>(null);
  const [reason, setReason] = useState('');
  const [shown, setShown] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(null), SHOWN_FOR_MS);
    return () => clearTimeout(t);
  }, [shown]);
  if (!value) return <span className={className}>—</span>;

  const close = () => {
    setAsk(null);
    setReason('');
  };
  const go = (via: RevealVia) =>
    start(async () => {
      const r = await revealAction(target, reason.trim(), via);
      if (!r.ok) return void toast.error(r.error);
      close();
      const full = r.data.value;
      if (!full) return void toast.error(`The panel has no ${label} for this person`);
      if (via === 'show') return setShown(full);
      try {
        await navigator.clipboard.writeText(full);
        toast.success(`Copied the ${label}`);
      } catch {
        // some browsers refuse the clipboard after a wait: show the value, so the reason given is not wasted
        setShown(full);
        toast.error('The browser did not allow copying, so the value is shown instead');
      }
    });
  const icon =
    'grid size-6 shrink-0 place-items-center rounded-md text-fg-3 transition hover:bg-surface-2 hover:text-accent';
  return (
    // the dialog is a portal: its clicks must not reach the row or link this sits in
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <span
      className={cn('inline-flex items-center gap-0.5 whitespace-nowrap', className)}
      onClick={(ev) => ev.stopPropagation()}
    >
      <span className="mr-0.5">{shown ?? value}</span>
      {canReveal ? (
        <>
          <button
            type="button"
            className={icon}
            onClick={() => (shown ? setShown(null) : setAsk('show'))}
            aria-label={shown ? `Hide the ${label}` : `Show the full ${label}`}
            title={shown ? 'Hide' : 'Show (asks for a reason)'}
          >
            {shown ? <EyeOff className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
          </button>
          <button
            type="button"
            className={icon}
            onClick={() => setAsk('copy')}
            aria-label={`Copy the full ${label}`}
            title="Copy (asks for a reason)"
          >
            <Copy className="size-3.5" aria-hidden />
          </button>
        </>
      ) : null}
      {ask ? (
        <SmallModal title={ask === 'copy' ? `Copy the ${label}` : `Show the ${label}`} onClose={close}>
          <form
            className="grid gap-3 whitespace-normal font-sans text-[13px]"
            onSubmit={(ev) => {
              ev.preventDefault();
              if (!pending && reason.trim().length >= 5) go(ask);
            }}
          >
            <p className="text-fg-2">
              {ask === 'copy'
                ? 'The full value goes to your clipboard; it is not shown on the page.'
                : 'The full value shows for one minute, then hides again.'}{' '}
              Your name, the time and this reason go into the audit log.
            </p>
            <label>
              Reason
              <input
                autoFocus
                className={input}
                value={reason}
                maxLength={500}
                onChange={(ev) => setReason(ev.target.value)}
                placeholder="For example: calling the member about their ticket"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className={btn.ghost} onClick={close}>
                Cancel
              </button>
              <button type="submit" className={btn.primary} disabled={pending || reason.trim().length < 5}>
                {pending ? 'Opening…' : ask === 'copy' ? 'Copy' : 'Show'}
              </button>
            </div>
          </form>
        </SmallModal>
      ) : null}
    </span>
  );
}
