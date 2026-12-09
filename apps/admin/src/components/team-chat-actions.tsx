'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { chatAssignAction, chatReadAction, chatReplyAction, chatStatusAction } from '@/app/chat-actions';
import { AssignSelect, type Assignee } from '@/app/(app)/tickets/assign-picker';
import { PlaceholderWarning, unfilled } from '@/components/placeholder-warning';
import { btn, input } from '@/components/ui';

const newClientId = () => `madp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Opening a conversation with unread member messages marks them read once (audited by MADP's API). */
export function MarkChatRead({ id, unread }: { id: string; unread: number }) {
  const done = useRef<string | null>(null);
  useEffect(() => {
    if (!unread || done.current === id) return;
    done.current = id;
    void chatReadAction(id);
  }, [id, unread]);
  return null;
}

/**
 * The answer box under a conversation: Send, Send and close, plus close / reopen and assign. A clientId per message
 * keeps a double click to one message. Send stays off while the text has {placeholders}.
 */
export function TeamChatReply({
  id,
  status,
  assignedTo,
  assignees,
  me,
}: {
  id: string;
  status: 'open' | 'waiting' | 'closed';
  assignedTo: string;
  assignees: Assignee[];
  me: string;
}) {
  const [text, setText] = useState('');
  const [clientId, setClientId] = useState(newClientId);
  const [pending, start] = useTransition();
  const left = unfilled(text);
  const ready = text.trim().length > 0 && text.length <= 2000 && left.length === 0;
  const send = (close: boolean) =>
    start(async () => {
      const r = await chatReplyAction(id, text.trim(), close, clientId);
      if (!r.ok) return void toast.error(r.error);
      toast.success(
        `${close ? 'Sent and closed' : 'Sent'}: the member sees it on their Messages page${r.emailSent ? ' and got an e-mail' : ''}`,
      );
      setText('');
      setClientId(newClientId());
    });
  const setStatus = (to: 'open' | 'waiting' | 'closed', msg: string) =>
    start(async () => {
      const r = await chatStatusAction(id, to);
      if (!r.ok) return void toast.error(r.error);
      toast.success(msg);
    });
  return (
    <div className="flex flex-col gap-2 border-t border-border px-5 py-4">
      <textarea
        className={`${input} min-h-24`}
        value={text}
        maxLength={2000}
        onChange={(e) => setText(e.target.value)}
        placeholder="Write to the member. Plain text, up to 2,000 characters."
        aria-label="Answer to the member"
      />
      <PlaceholderWarning left={left} />
      <div className="flex flex-wrap items-center gap-2">
        <button className={btn.primary} disabled={pending || !ready} onClick={() => send(false)}>
          Send
        </button>
        <button className={btn.secondary} disabled={pending || !ready} onClick={() => send(true)}>
          Send and close
        </button>
        {status === 'closed' ? (
          <button className={btn.ghost} disabled={pending} onClick={() => setStatus('open', 'Reopened')}>
            Reopen
          </button>
        ) : (
          <button className={btn.ghost} disabled={pending} onClick={() => setStatus('closed', 'Closed')}>
            Close without answering
          </button>
        )}
        <span className="ml-auto" />
        <AssignSelect
          value={assignedTo || null}
          assignees={assignees}
          me={me}
          disabled={pending}
          onAssign={(email, label) =>
            start(async () => {
              const r = await chatAssignAction(id, email);
              if (!r.ok) return void toast.error(r.error);
              toast.success(`Assigned to ${label}`);
            })
          }
        />
        <span className="text-[11px] text-fg-3">{text.length}/2000</span>
      </div>
    </div>
  );
}
