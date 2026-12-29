'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { PlaceholderWarning, unfilled } from '@/components/placeholder-warning';
import { btn, input } from '@/components/ui';
import { supportReplyAction, supportStateAction } from './actions';

const EVERY_MS = 20_000;

/** New questions and answers without a reload, only while somebody looks at the screen. */
export function KeepFresh() {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, EVERY_MS);
    return () => clearInterval(id);
  }, [router]);
  return null;
}

/** Keeps the newest message in sight, also when one arrives. */
export function Conversation({ newest, children }: { newest: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [newest]);
  return (
    <div
      ref={box}
      tabIndex={0}
      role="log"
      aria-label="Conversation"
      className="flex max-h-[32rem] flex-col gap-2 overflow-y-auto px-5 py-4"
    >
      {children}
    </div>
  );
}

export function SupportReply({ id, team, state }: { id: string; team: string; state: 'open' | 'closed' }) {
  const [text, setText] = useState('');
  const [clientId, setClientId] = useState(() => crypto.randomUUID());
  const [pending, start] = useTransition();
  const left = unfilled(text);
  const ready = text.trim().length > 0 && left.length === 0;
  const send = (close: boolean) =>
    start(async () => {
      const r = await supportReplyAction(id, text.trim(), close, clientId);
      if (!r.ok) return void toast.error(r.error);
      toast.success(`${close ? 'Sent and closed' : 'Sent'}: the member sees it from “${team}”`);
      setText('');
      setClientId(crypto.randomUUID());
    });
  const set = (to: 'open' | 'closed') =>
    start(async () => {
      const r = await supportStateAction(id, to);
      if (!r.ok) return void toast.error(r.error);
      toast.success(to === 'open' ? 'Reopened' : 'Closed');
    });
  return (
    <div className="flex flex-col gap-2 border-t border-border px-5 py-4">
      <textarea
        className={`${input} min-h-24`}
        value={text}
        maxLength={2000}
        onChange={(e) => setText(e.target.value)}
        placeholder={`Answer as ${team}. Plain text, up to 2,000 characters.`}
        aria-label="Answer to the member"
      />
      <PlaceholderWarning left={left} />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={btn.primary}
          disabled={pending || !ready}
          onClick={() => send(false)}
        >
          Send
        </button>
        <button
          type="button"
          className={btn.secondary}
          disabled={pending || !ready}
          onClick={() => send(true)}
        >
          Send and close
        </button>
        <button
          type="button"
          className={btn.ghost}
          disabled={pending}
          onClick={() => set(state === 'closed' ? 'open' : 'closed')}
        >
          {state === 'closed' ? 'Reopen' : 'Close without answering'}
        </button>
        <span className="ml-auto text-[11px] text-fg-3">{text.length}/2000</span>
      </div>
    </div>
  );
}
