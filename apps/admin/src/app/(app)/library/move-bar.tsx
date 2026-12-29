'use client';

import { useState } from 'react';
import { LIBRARY_FROM, LIBRARY_MOVES, stepOf, type LibraryMove, type LibraryState } from '@madp/contracts';
import { moveBooksAction } from '@/app/library-actions';
import { SmallModal } from '@/components/small-modal';
import { btn, input } from '@/components/ui';
import { cn } from '@/lib/cn';
import { soon } from './finish';
import { Field, sayMoved, useDo, type Can } from './lib';

const SAID: Record<LibraryMove, string> = {
  published: 'published',
  scheduled: 'scheduled',
  review: 'sent for approval',
  draft: 'back to draft',
  hidden: 'unpublished',
  archived: 'archived',
  removed: 'removed',
};
const WHAT: Partial<Record<LibraryMove, string>> = {
  hidden:
    'Members no longer see it. Their notes, bookmarks and places stay for the day it is published again.',
  archived: 'It leaves the library and the lists here, and can be published again later.',
  removed: 'Members no longer see it, and it is taken off the library. It can be brought back as a draft.',
  scheduled: 'It appears by itself at this day and time.',
};

/** The steps that fit one book or many. `states`: where the books stand now; steps nobody can take are left out. */
export function MoveBar({
  ids,
  states,
  can,
  onDone,
}: {
  ids: string[];
  states: LibraryState[];
  can: Can;
  onDone?: () => void;
}) {
  const [ask, setAsk] = useState<LibraryMove | null>(null);
  const [note, setNote] = useState('');
  const [at, setAt] = useState('');
  const { pending, run } = useDo();
  const mayDo = (m: LibraryMove) =>
    ({ submit: can.create || can.edit, publish: can.manage, remove: can.delete })[stepOf(m)];
  const steps = (Object.keys(LIBRARY_MOVES) as LibraryMove[]).filter(
    (m) => mayDo(m) && states.some((s) => LIBRARY_FROM[m].includes(s)),
  );
  const go = (to: LibraryMove) =>
    run(
      () =>
        moveBooksAction({
          ids,
          to,
          note: note.trim(),
          ...(to === 'scheduled' ? { at: new Date(at).toISOString() } : {}),
        }),
      sayMoved(SAID[to]),
      () => {
        setAsk(null);
        setNote('');
        onDone?.();
      },
    );
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {steps.map((m) => (
          <button
            key={m}
            type="button"
            disabled={pending || !ids.length}
            className={cn(m === 'published' ? btn.primary : btn.secondary, m === 'removed' && 'text-danger')}
            onClick={() => (m === 'published' || m === 'review' || m === 'draft' ? go(m) : setAsk(m))}
          >
            {LIBRARY_MOVES[m]}
          </button>
        ))}
      </div>
      {ask ? (
        <SmallModal
          title={`${LIBRARY_MOVES[ask]}: ${ids.length} ${ids.length === 1 ? 'book' : 'books'}`}
          onClose={() => setAsk(null)}
        >
          <p className="mb-4 text-[13px] text-fg-2">{WHAT[ask]}</p>
          <div className="grid gap-3">
            {ask === 'scheduled' ? (
              <Field label="Day and time" must hint="In your own time zone">
                <input
                  type="datetime-local"
                  className={input}
                  min={soon()}
                  value={at}
                  onChange={(e) => setAt(e.target.value)}
                />
              </Field>
            ) : (
              <Field
                label="Reason"
                must={ask === 'removed'}
                optional={ask !== 'removed'}
                hint="Kept in the library’s history; readers don’t see it."
              >
                <input
                  className={input}
                  value={note}
                  maxLength={300}
                  onChange={(e) => setNote(e.target.value)}
                />
              </Field>
            )}
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={btn.secondary} onClick={() => setAsk(null)}>
              Not now
            </button>
            <button
              type="button"
              className={btn.primary}
              disabled={
                pending ||
                (ask === 'removed' && note.trim().length < 5) ||
                (ask === 'scheduled' && !(at && new Date(at).getTime() > Date.now()))
              }
              onClick={() => go(ask)}
            >
              {pending ? 'Working…' : LIBRARY_MOVES[ask]}
            </button>
          </div>
        </SmallModal>
      ) : null}
    </>
  );
}
