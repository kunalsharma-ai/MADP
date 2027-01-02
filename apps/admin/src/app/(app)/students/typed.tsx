'use client';

import { useEffect, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Check, GitMerge, Undo2, X } from 'lucide-react';
import type { PanelCode, StudentAdded, StudentTyped } from '@madp/contracts';
import { SmallModal } from '@/components/small-modal';
import { btn, input } from '@/components/ui';
import { decideTyped, listedAnswers } from './actions';
import { scopeName } from './links';

/** Add it to the list, merge it with a listed answer, or leave it out. */
export function DecideTyped({ x, others }: { x: StudentTyped; others: string[] }) {
  const [open, setOpen] = useState<'add' | 'merge' | 'remove' | null>(null);
  return (
    <>
      <div className="flex flex-wrap gap-1.5 lg:flex-nowrap">
        <button className={btn.primary} onClick={() => setOpen('add')}>
          <Check className="size-4" aria-hidden /> Add
        </button>
        <button className={btn.secondary} onClick={() => setOpen('merge')}>
          <GitMerge className="size-4" aria-hidden /> Merge
        </button>
        <button className={btn.ghost} onClick={() => setOpen('remove')}>
          <X className="size-4" aria-hidden /> Remove
        </button>
      </div>
      {open ? <Decide x={x} action={open} others={others} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

const TITLE = {
  add: 'Add to the list',
  merge: 'Merge with an answer in the list',
  remove: 'Leave it out of the list',
};

function Decide({
  x,
  action,
  others,
  onClose,
}: {
  x: StudentTyped;
  action: 'add' | 'merge' | 'remove';
  others: string[];
  onClose: () => void;
}) {
  const [label, setLabel] = useState(x.text);
  const [everywhere, setEverywhere] = useState(true);
  const [to, setTo] = useState('');
  const [find, setFind] = useState('');
  const [found, setFound] = useState<string[] | null>(null);
  const [pending, start] = useTransition();
  const people = `${x.members} ${x.members === 1 ? 'member' : 'members'}`;
  useEffect(() => {
    if (action !== 'merge') return;
    let old = false;
    const t = setTimeout(async () => {
      const r = await listedAnswers({ panel: x.panel, question: x.question, scope: x.scope, q: find.trim() });
      if (old) return;
      if (r.ok) setFound(r.data.items);
      else toast.error(r.error);
    }, 250);
    return () => {
      old = true;
      clearTimeout(t);
    };
  }, [action, find, x]);
  return (
    <SmallModal title={TITLE[action]} onClose={onClose}>
      <div className="grid gap-3 text-[13px] text-fg-2">
        <p>
          <b className="text-fg">“{x.text}”</b>, written by {people} for “{x.label}” ({scopeName(x.scope)}).
        </p>
        {action === 'add' ? (
          <>
            <label className="grid gap-1 font-medium">
              How it shows in the list
              <input
                className={input}
                value={label}
                maxLength={80}
                onChange={(e) => setLabel(e.target.value)}
              />
            </label>
            {others.length ? (
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]"
                  checked={everywhere}
                  onChange={(e) => setEverywhere(e.target.checked)}
                />
                Also add it on {others.join(' and ')}
              </label>
            ) : null}
            <p className="text-fg-3">
              It joins only the list of{' '}
              {scopeName(x.scope) === 'Everybody' ? 'this question' : scopeName(x.scope)}, and the {people}{' '}
              who wrote it get it as their answer.
            </p>
          </>
        ) : action === 'merge' ? (
          <>
            <input
              className={input}
              value={find}
              onChange={(e) => setFind(e.target.value)}
              placeholder="Search the list"
              aria-label="Search the list"
            />
            <ul className="grid max-h-60 gap-1 overflow-y-auto rounded-xl border border-border p-1.5">
              {found === null ? (
                <li className="p-3 text-center text-fg-3">Loading…</li>
              ) : found.length ? (
                found.map((o) => (
                  <li key={o}>
                    <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-surface-2">
                      <input
                        type="radio"
                        name="to"
                        className="accent-[var(--accent)]"
                        checked={to === o}
                        onChange={() => setTo(o)}
                      />
                      <span className="min-w-0 break-words">{o}</span>
                    </label>
                  </li>
                ))
              ) : (
                <li className="p-3 text-center text-fg-3">Nothing in the list matches</li>
              )}
            </ul>
            <p className="text-fg-3">
              The {people} get the answer you pick. Use this for spelling mistakes and short forms.
            </p>
          </>
        ) : (
          <p>
            It leaves this queue and never shows in the list. The {people} keep “Other” with their own text.
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button className={btn.secondary} onClick={onClose}>
            Cancel
          </button>
          <button
            className={btn.primary}
            disabled={pending || (action === 'add' && label.trim().length < 2) || (action === 'merge' && !to)}
            onClick={() =>
              start(async () => {
                const r = await decideTyped({
                  panel: x.panel,
                  question: x.question,
                  scope: x.scope,
                  text: x.text,
                  action,
                  ...(action === 'add' && label.trim() !== x.text ? { label: label.trim() } : {}),
                  ...(action === 'merge' ? { to } : {}),
                  everywhere: action === 'add' && others.length > 0 && everywhere,
                });
                if (!r.ok) return void toast.error(r.error);
                for (const p of r.data.also.filter((y) => !y.ok))
                  toast.error(`${p.panel.toUpperCase()}: ${p.message ?? 'not added'}`);
                toast.success(
                  action === 'remove'
                    ? 'Left out of the list'
                    : `${r.data.answer}: ${r.data.members} ${r.data.members === 1 ? 'member has' : 'members have'} it as their answer now`,
                );
                onClose();
              })
            }
          >
            {pending ? 'Saving…' : TITLE[action]}
          </button>
        </div>
      </div>
    </SmallModal>
  );
}

/** Takes an added answer out of the list again. */
export function TakeBack({ x, panel }: { x: StudentAdded; panel: PanelCode }) {
  const [sure, setSure] = useState(false);
  const [pending, start] = useTransition();
  if (!sure)
    return (
      <button className={btn.ghost} onClick={() => setSure(true)}>
        <Undo2 className="size-4" aria-hidden /> Take back
      </button>
    );
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <button
        className={btn.secondary}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await decideTyped({
              panel,
              question: x.question,
              scope: x.scope,
              text: x.label,
              action: 'drop',
              everywhere: false,
            });
            if (!r.ok) return void toast.error(r.error);
            toast.success(`${x.label} is out of the list again`);
            setSure(false);
          })
        }
      >
        {pending ? 'Saving…' : 'Yes, take it out'}
      </button>
      <button className={btn.ghost} onClick={() => setSure(false)}>
        Keep
      </button>
    </span>
  );
}
