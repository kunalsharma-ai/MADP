'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { ticketReplyAction, ticketStatusAction, ticketUpdateAction } from '@/app/panel-actions';
import { PlaceholderWarning, unfilled } from '@/components/placeholder-warning';
import { Card, CardHeader, btn, input } from '@/components/ui';
import { AssignSelect, type Assignee } from '../assign-picker';

/** What happened to the member's e-mail, in a few words for the toast. */
function mailNote(m: string | undefined) {
  if (m === 'queued') return ' · e-mail queued (goes while Sending control is on)';
  if (m === 'teen') return ' · no e-mail (teen)';
  if (m === 'no_address') return ' · no e-mail (no address on the ticket)';
  if (m === 'error') return ' · e-mail not queued, the portal reply is saved';
  return '';
}

export function TicketActions({
  id,
  status,
  priority,
  assignedTo,
  assignees,
  me,
}: {
  id: string;
  status: string;
  priority: string;
  assignedTo: string;
  assignees: Assignee[];
  me: string;
}) {
  const [pending, start] = useTransition();
  const [text, setText] = useState('');
  const left = unfilled(text);
  const act = (
    fn: () => Promise<{ ok: boolean; error?: string; data?: unknown }>,
    msg: string,
    after?: () => void,
  ) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error);
      toast.success(`${msg}${mailNote((r.data as { memberMail?: string } | undefined)?.memberMail)}`);
      after?.();
    });
  return (
    <Card>
      <CardHeader
        title="Reply"
        hint="The member sees a reply in their portal. A reply, and marking the ticket resolved, also queue the panel's branded e-mail from its own mailbox: it goes only while Engagement → Sending control is on for this panel (never to teens)."
      />
      <div className="grid gap-3 px-5 py-4 text-[13px]">
        <textarea
          className={`${input} min-h-28`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Write to the member, or a note for the team"
        />
        <PlaceholderWarning left={left} />
        <div className="flex flex-wrap gap-2">
          <button
            className={btn.primary}
            disabled={pending || text.trim().length < 2 || left.length > 0}
            onClick={() =>
              act(
                () => ticketReplyAction(id, text, false),
                'Reply posted to the member portal',
                () => setText(''),
              )
            }
          >
            Reply to member
          </button>
          <button
            className={btn.secondary}
            disabled={pending || text.trim().length < 2}
            onClick={() =>
              act(
                () => ticketReplyAction(id, text, true),
                'Internal note added',
                () => setText(''),
              )
            }
          >
            Internal note
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2 border-t border-border pt-3">
          <label>
            Status
            <select
              className={input}
              defaultValue={status}
              onChange={(e) => act(() => ticketStatusAction(id, e.target.value), `Status: ${e.target.value}`)}
            >
              {['new', 'open', 'pending', 'resolved', 'closed'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Priority
            <select
              className={input}
              defaultValue={priority}
              onChange={(e) =>
                act(() => ticketUpdateAction(id, { priority: e.target.value }), `Priority: ${e.target.value}`)
              }
            >
              {['low', 'normal', 'high', 'urgent'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="col-span-2">
            Assigned to
            <div className="flex gap-2">
              <AssignSelect
                value={assignedTo}
                assignees={assignees}
                me={me}
                disabled={pending}
                className={input}
                onAssign={(to, name) =>
                  act(
                    () => ticketUpdateAction(id, { assignedTo: to }),
                    to ? `Assigned to ${name}` : 'Unassigned',
                  )
                }
              />
              {me && assignedTo.toLowerCase() !== me ? (
                <button
                  className={btn.secondary}
                  disabled={pending}
                  onClick={() => act(() => ticketUpdateAction(id, { assignedTo: me }), 'Assigned to you')}
                >
                  Take
                </button>
              ) : null}
            </div>
          </label>
        </div>
      </div>
    </Card>
  );
}
