'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { btn, input } from '@/components/ui';
import { unwrap } from '@/lib/result';
import { newPushKeyAction, revokePushKeyAction } from './actions';

/** Make, replace or remove the key the network signs its pushes with. Shown once. */
export function PushKey({ panel, set, hint }: { panel: string; set: boolean; hint: string | null }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState<null | 'new' | 'revoke'>(null);
  const [shown, setShown] = useState<string | null>(null);
  if (shown)
    return (
      <div className="grid gap-2 rounded-lg border border-warn bg-warn-soft p-3 text-[13px]">
        <p className="font-medium">Copy this key now. It won&apos;t be shown again.</p>
        <code data-copyable className="break-all font-mono text-[12px]">{shown}</code>
        <p className="text-[12px] text-fg-2">Give it to the network&apos;s developer through a safe channel, not e-mail.</p>
        <button className={btn.secondary} onClick={() => setShown(null)}>
          I have copied it
        </button>
      </div>
    );
  if (!open)
    return (
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <span>{set ? <>Push key set ({hint})</> : 'No push key: pushes are off'}</span>
        <button className={btn.secondary} onClick={() => setOpen('new')}>
          {set ? 'Replace key' : 'Make a push key'}
        </button>
        {set ? (
          <button className={btn.ghost + ' text-danger'} onClick={() => setOpen('revoke')}>
            Remove key
          </button>
        ) : null}
      </div>
    );
  return (
    <form
      className="grid gap-2 text-[13px] sm:grid-cols-[1fr_10rem_auto]"
      action={(f) =>
        start(async () => {
          const body = { reason: String(f.get('reason') ?? '').trim(), code: String(f.get('code') ?? '').trim() };
          try {
            if (open === 'new') setShown((await unwrap(newPushKeyAction(panel, body))).key);
            else {
              await unwrap(revokePushKeyAction(panel, body));
              toast.success('Push key removed. Pushes are off.');
            }
            setOpen(null);
          } catch (e) {
            toast.error((e as Error).message);
          }
        })
      }
    >
      <input name="reason" required minLength={5} maxLength={500} placeholder="Reason (kept in the audit log)" className={input} />
      <input
        name="code"
        required
        inputMode="numeric"
        pattern="\d{6}"
        maxLength={6}
        placeholder="Authenticator code"
        className={input}
      />
      <div className="flex gap-2">
        <button className={open === 'new' ? btn.primary : btn.secondary + ' text-danger'} disabled={pending}>
          {open === 'new' ? (set ? 'Replace' : 'Make key') : 'Remove'}
        </button>
        <button type="button" className={btn.ghost} onClick={() => setOpen(null)}>
          Cancel
        </button>
      </div>
      {open === 'new' && set ? (
        <p className="text-[12px] text-warn sm:col-span-3">The current key stops working as soon as the new one is made.</p>
      ) : null}
    </form>
  );
}
