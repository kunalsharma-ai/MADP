'use client';

import { useState } from 'react';
import { Bot, Hand, Lightbulb, Send, StickyNote } from 'lucide-react';
import { Card, CardHeader, btn, input } from '@/components/ui';
import { PlaceholderWarning, unfilled } from '@/components/placeholder-warning';
import { useSupportCall } from '../use-call';

/**
 * What an agent does on one ticket: take over (automation stops at once), reply (placeholders such as
 * {{member_first_name}} are filled in), add a note, mark solved, hand back to automation with a reason, and suggest
 * keywords and a reply for the bank ("Turn into rule").
 */
export function DeskActions({
  id,
  mode,
  solved,
  readyReplies,
  intents,
  anonymised,
}: {
  id: number;
  mode: 'AUTO' | 'HUMAN';
  solved: boolean;
  readyReplies: { id: string; title: string; body: string }[];
  intents: { code: string; name: string }[];
  anonymised: boolean;
}) {
  const { pending, run } = useSupportCall();
  const [text, setText] = useState('');
  const left = unfilled(text, true);
  const [ready, setReady] = useState('');
  const [reason, setReason] = useState('');
  const [showSuggest, setShowSuggest] = useState(false);
  const [sIntent, setSIntent] = useState(intents[0]?.code ?? '');
  const [sWords, setSWords] = useState('');
  const base = `/support/desk/tickets/${id}`;
  if (anonymised)
    return (
      <Card>
        <CardHeader
          title="Anonymised"
          hint="This ticket is older than 24 months; its personal details were removed."
        />
      </Card>
    );
  return (
    <Card>
      <CardHeader
        title="Act on this ticket"
        hint={
          mode === 'AUTO'
            ? 'Automation is answering this ticket. Take it over to stop it at once.'
            : 'A person has this ticket. Automation will not post to it until handed back.'
        }
      />
      <div className="grid gap-3 px-5 py-4 text-[13px]">
        {mode === 'AUTO' ? (
          <button
            className={btn.primary}
            disabled={pending}
            onClick={() =>
              run('POST', `${base}/take-over`, {}, { ok: 'You have the ticket now. Automation stopped.' })
            }
          >
            <Hand className="size-4" aria-hidden /> Take over
          </button>
        ) : null}
        {readyReplies.length ? (
          <label className="text-[12px] text-fg-3">
            Ready reply
            <select
              className={input}
              value={ready}
              onChange={(e) => {
                setReady(e.target.value);
                const r = readyReplies.find((x) => x.id === e.target.value);
                if (r) setText(r.body);
              }}
            >
              <option value="">Write my own</option>
              {readyReplies.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="text-[12px] text-fg-3">
          Reply or note
          <textarea
            className={`${input} min-h-32`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Hi {{member_first_name}}, …"
            maxLength={5000}
          />
        </label>
        <PlaceholderWarning left={left} />
        <div className="flex flex-wrap gap-2">
          <button
            className={btn.primary}
            disabled={pending || text.trim().length < 2 || left.length > 0}
            onClick={() =>
              run(
                'POST',
                `${base}/reply`,
                { body: text, ...(ready ? { readyReplyId: ready } : {}) },
                { ok: 'Reply sent to the member', then: () => setText('') },
              )
            }
          >
            <Send className="size-4" aria-hidden /> Reply
          </button>
          <button
            className={btn.secondary}
            disabled={pending || text.trim().length < 2 || left.length > 0}
            onClick={() =>
              run(
                'POST',
                `${base}/reply`,
                { body: text, resolve: true, ...(ready ? { readyReplyId: ready } : {}) },
                { ok: 'Replied and marked solved', then: () => setText('') },
              )
            }
          >
            Reply and solve
          </button>
          <button
            className={btn.secondary}
            disabled={pending || text.trim().length < 1}
            onClick={() =>
              run('POST', `${base}/note`, { body: text }, { ok: 'Note added', then: () => setText('') })
            }
          >
            <StickyNote className="size-4" aria-hidden /> Note
          </button>
        </div>
        {!solved ? (
          <button
            className={btn.ghost}
            disabled={pending}
            onClick={() => run('POST', `${base}/resolve`, {}, { ok: 'Marked solved' })}
          >
            Mark solved without a reply
          </button>
        ) : null}
        {mode === 'HUMAN' ? (
          <div className="grid gap-2 border-t border-border pt-3">
            <label className="text-[12px] text-fg-3">
              Hand back to automation (reason)
              <input
                className={input}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Answered the side question; the rules can take it from here"
              />
            </label>
            <button
              className={btn.secondary}
              disabled={pending || reason.trim().length < 3}
              onClick={() =>
                run(
                  'POST',
                  `${base}/hand-back`,
                  { reason },
                  { ok: 'Handed back to automation', then: () => setReason('') },
                )
              }
            >
              <Bot className="size-4" aria-hidden /> Hand back
            </button>
          </div>
        ) : null}
        <div className="border-t border-border pt-3">
          <button className={btn.ghost} onClick={() => setShowSuggest((v) => !v)}>
            <Lightbulb className="size-4" aria-hidden /> Turn into rule
          </button>
          {showSuggest ? (
            <div className="mt-2 grid gap-2">
              <p className="text-[12px] text-fg-3">
                Suggest the words that should have matched, and (from the reply box) the reply. A lead
                approves it before it changes anything.
              </p>
              <select
                className={input}
                value={sIntent}
                onChange={(e) => setSIntent(e.target.value)}
                aria-label="Intent"
              >
                {intents.map((i) => (
                  <option key={i.code} value={i.code}>
                    {i.code} · {i.name}
                  </option>
                ))}
              </select>
              <input
                className={input}
                value={sWords}
                onChange={(e) => setSWords(e.target.value)}
                placeholder="Keywords, comma separated: parcel not came, gift not reached"
              />
              <button
                className={btn.secondary}
                disabled={pending || (!sWords.trim() && !text.trim())}
                onClick={() =>
                  run(
                    'POST',
                    `${base}/suggest`,
                    {
                      intentCode: sIntent,
                      keywords: sWords
                        .split(',')
                        .map((w) => w.trim().toLowerCase())
                        .filter((w) => w.length >= 2),
                      subject: '',
                      body: text,
                      note: '',
                    },
                    { ok: 'Suggestion sent to the support lead', then: () => setShowSuggest(false) },
                  )
                }
              >
                Send suggestion
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

/** Approval mode: the engine's prepared reply. Send it, edit and send, or discard (a person answers instead). */
export function DraftCard({
  draft,
}: {
  draft: { id: string; subject: string; body: string; ruleId: string | null; templateKey: string | null };
}) {
  const { pending, run } = useSupportCall();
  const [body, setBody] = useState(draft.body);
  const edited = body.trim() !== draft.body.trim();
  const bodyLeft = unfilled(body, true);
  return (
    <Card className="border-warn/40">
      <CardHeader
        title="Draft reply waiting for approval"
        hint={`Prepared by rule ${draft.ruleId ?? '—'} with ${draft.templateKey ?? 'a template'}. Nothing is sent until you approve.`}
      />
      <div className="grid gap-2 px-5 py-4 text-[13px]">
        <p className="font-semibold">{draft.subject}</p>
        <textarea
          className={`${input} min-h-40`}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={5000}
        />
        <PlaceholderWarning left={bodyLeft} />
        <div className="flex flex-wrap gap-2">
          <button
            className={btn.primary}
            disabled={pending || bodyLeft.length > 0}
            onClick={() =>
              run('POST', `/support/desk/drafts/${draft.id}/send`, edited ? { body } : {}, {
                ok: edited ? 'Edited reply sent' : 'Draft sent',
              })
            }
          >
            {edited ? 'Send edited reply' : 'Approve and send'}
          </button>
          <button
            className={btn.secondary}
            disabled={pending}
            onClick={() =>
              run(
                'POST',
                `/support/desk/drafts/${draft.id}/discard`,
                {},
                { ok: 'Draft discarded; the ticket waits for a person' },
              )
            }
          >
            Discard
          </button>
        </div>
      </div>
    </Card>
  );
}
