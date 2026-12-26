'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { releaseMailsAction } from '@/app/survey-card-actions';
import { btn, input } from '@/components/ui';

/** Only for projects once limited to chosen members in MADP: Supply360 decides now, so nothing else can release them. */
export function HeldMails({ client, project, count }: { client: string; project: string; count: number }) {
  const [reason, setReason] = useState('');
  const [pending, start] = useTransition();
  return (
    <form
      className="mx-5 my-4 grid gap-2 rounded-xl border border-warn/40 bg-warn/5 px-3 py-3 text-[13px] text-fg-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await releaseMailsAction({ client, project, reason: reason.trim() });
          if (!r.ok) return void toast.error(r.error);
          toast.success(`${r.data.mailsReleased} can go now.${r.data.mailsDropped ? ` ${r.data.mailsDropped} dropped: the survey closes first.` : ''}`);
        });
      }}
    >
      <p>
        <b>{count}</b> {count === 1 ? 'mail waits' : 'mails wait'} because this project was once set to chosen members only. New sends from Supply360 are not
        held.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          className={`${input} min-w-0 flex-1 basis-60`}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason (kept in the audit log)"
          aria-label="Reason"
          maxLength={500}
        />
        <button className={btn.secondary} disabled={pending || reason.trim().length < 5}>
          Let these mails go
        </button>
      </div>
    </form>
  );
}
