'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { PlaceholderWarning, unfilled } from '@/components/placeholder-warning';
import { btn, input } from '@/components/ui';
import { answerGrievanceAction } from './actions';

export function GrievanceAnswer({ ticket, solved }: { ticket: string; solved: boolean }) {
  const [text, setText] = useState('');
  const [clientId, setClientId] = useState(() => crypto.randomUUID());
  const [pending, start] = useTransition();
  const left = unfilled(text);
  const ready = text.trim().length > 0 && !left.length && !pending;
  const send = (resolve: boolean) =>
    start(async () => {
      const r = await answerGrievanceAction(ticket, text.trim(), resolve, clientId);
      if (!r.ok) return void toast.error(r.error);
      toast.success(resolve ? 'Sent and marked as solved' : 'Sent. The member sees it in SampConnect.');
      setText('');
      setClientId(crypto.randomUUID());
    });
  return (
    <div className="flex flex-col gap-2 border-t border-border px-5 py-4">
      <textarea
        className={`${input} min-h-28`}
        value={text}
        maxLength={3000}
        onChange={(e) => setText(e.target.value)}
        placeholder="Answer as the Grievance Officer. Plain text, up to 3,000 characters."
        aria-label="Answer to the complaint"
      />
      <PlaceholderWarning left={left} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn.primary} disabled={!ready} onClick={() => send(false)}>
          Send
        </button>
        {solved ? null : (
          <button type="button" className={btn.secondary} disabled={!ready} onClick={() => send(true)}>
            Send and mark as solved
          </button>
        )}
        <span className="ml-auto text-[11px] text-fg-3">{text.length}/3000</span>
      </div>
    </div>
  );
}
