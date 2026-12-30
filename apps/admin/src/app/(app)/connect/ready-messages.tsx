'use client';

import { useState } from 'react';
import { Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  CR_LINE_MAX,
  CR_PLACES,
  type CrGroup,
  type CrLibrary,
  type CrLine,
  type CrPlace,
} from '@madp/contracts';
import { removeReadyAction, saveReadyAction, switchReadyAction } from '@/app/connect-actions';
import { SmallModal } from '@/components/small-modal';
import { Toggle } from '@/components/toggle';
import { Badge, Card, CardHeader, EmptyState, btn, fmt, input, pill } from '@/components/ui';
import { useChange } from './parts';

const label = 'mb-1 block text-[12.5px] font-medium text-fg-2';
const PLACES = Object.keys(CR_PLACES) as CrPlace[];
/** Two groups are called "Friendly": the place tells them apart. */
const nameOf = (g: CrGroup) =>
  `${g.emoji} ${g.en} (${g.places.map((p) => CR_PLACES[p].toLowerCase()).join('; ')})`;

export function ReadyMessages({ library, ro }: { library: CrLibrary; ro: boolean }) {
  const { pending, run } = useChange();
  const [place, setPlace] = useState<CrPlace | 'all'>('all');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<{ line: CrLine | null; group: string } | null>(null);
  const [gone, setGone] = useState<CrLine | null>(null);
  const words = q.trim().toLowerCase();
  const hit = (l: CrLine) => !words || `${l.en}\n${l.hi}`.toLowerCase().includes(words);
  const inPlace = (p: CrPlace | 'all') => library.groups.filter((g) => p === 'all' || g.places.includes(p));
  const count = (p: CrPlace | 'all') => {
    const ids = new Set(inPlace(p).map((g) => g.id));
    return library.lines.filter((l) => ids.has(l.group)).length;
  };
  const groups = inPlace(place)
    .map((g) => ({ g, lines: library.lines.filter((l) => l.group === g.id && hit(l)) }))
    .filter((x) => x.lines.length || !words);
  const off = library.lines.filter((l) => !l.on).length;
  return (
    <Card>
      <CardHeader
        title="Messages"
        hint={`${fmt(library.lines.length)} messages${off ? `, ${fmt(off)} switched off` : ''}. A change reaches people within 5 minutes.`}
        action={
          ro ? undefined : (
            <button
              type="button"
              className={btn.primary}
              onClick={() => setEditing({ line: null, group: inPlace(place)[0]?.id ?? '' })}
            >
              <Plus className="size-4" aria-hidden /> Add a message
            </button>
          )
        }
      />
      <div className="flex flex-wrap items-center gap-2 px-5 py-4">
        {(['all', ...PLACES] as const).map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={p === place}
            className={pill(p === place)}
            onClick={() => setPlace(p)}
          >
            {p === 'all' ? 'All' : CR_PLACES[p]} <span className="ml-1 opacity-70">{fmt(count(p))}</span>
          </button>
        ))}
        <input
          className={`${input} py-1.5 sm:ml-auto sm:max-w-64`}
          value={q}
          placeholder="Words in English or Hindi"
          aria-label="Search messages"
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {groups.length ? (
        <ul className="divide-y divide-border border-t border-border">
          {groups.map(({ g, lines }) => (
            <li key={g.id} className="px-5 py-4" data-testid="ready-group">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h3 className="text-[14px] font-semibold">
                  <span aria-hidden>{g.emoji}</span> {g.en}{' '}
                  <span lang="hi" className="font-normal text-fg-3">
                    {g.hi}
                  </span>
                </h3>
                {g.places.map((p) => (
                  <Badge key={p}>{CR_PLACES[p]}</Badge>
                ))}
                {g.work ? <Badge tone="accent">Work: not for panel members</Badge> : null}
                {ro ? null : (
                  <button
                    type="button"
                    className={`${btn.ghost} ml-auto`}
                    onClick={() => setEditing({ line: null, group: g.id })}
                  >
                    <Plus className="size-4" aria-hidden /> Add here
                  </button>
                )}
              </div>
              <ul className="mt-2 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                {lines.map((l) => (
                  <li
                    key={l.id}
                    className="flex items-start gap-3 rounded-xl bg-surface-2 px-3 py-2.5"
                    data-testid="ready-line"
                  >
                    <span className={`min-w-0 flex-1 ${l.on ? '' : 'opacity-55'}`}>
                      <span className="block break-words text-[13px] font-medium">{l.en}</span>
                      <span lang="hi" className="block break-words text-[12.5px] text-fg-2">
                        {l.hi}
                      </span>
                      {!l.builtIn || l.changed ? (
                        <span className="mt-1 flex gap-1.5">
                          <Badge tone="accent">{l.builtIn ? 'Changed' : 'Added by us'}</Badge>
                        </span>
                      ) : null}
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <Toggle
                        on={l.on}
                        label={l.en}
                        readOnly={ro}
                        disabled={pending}
                        onClick={() =>
                          run(
                            () => switchReadyAction(l.id, !l.on),
                            l.on ? 'Off. People stop seeing it within 5 minutes.' : 'On again.',
                          )
                        }
                      />
                      {ro ? null : (
                        <span className="flex">
                          <button
                            type="button"
                            className={`${btn.ghost} px-2`}
                            aria-label={`Change “${l.en}”`}
                            title="Change"
                            onClick={() => setEditing({ line: l, group: l.group })}
                          >
                            <Pencil className="size-4" aria-hidden />
                          </button>
                          {!l.builtIn || l.changed ? (
                            <button
                              type="button"
                              className={`${btn.ghost} px-2`}
                              aria-label={`${l.builtIn ? 'Put back' : 'Delete'} “${l.en}”`}
                              title={l.builtIn ? 'Put it back as it was' : 'Delete'}
                              onClick={() => setGone(l)}
                            >
                              {l.builtIn ? (
                                <RotateCcw className="size-4" aria-hidden />
                              ) : (
                                <Trash2 className="size-4 text-danger" aria-hidden />
                              )}
                            </button>
                          ) : null}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No message found" />
      )}
      {editing ? (
        <EditMessage
          groups={library.groups}
          line={editing.line}
          group={editing.group}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {gone ? (
        <SmallModal
          title={gone.builtIn ? 'Put this message back as it was?' : 'Delete this message?'}
          onClose={() => setGone(null)}
        >
          <p className="text-[13.5px] text-fg-2">
            “{gone.en}”{' '}
            {gone.builtIn
              ? 'gets the words it came with, and is switched on.'
              : 'is gone for good. To stop it for a while, switch it off instead.'}
          </p>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              className={`${btn.secondary} ${gone.builtIn ? '' : 'text-danger'}`}
              disabled={pending}
              onClick={() =>
                run(
                  () => removeReadyAction(gone.id),
                  gone.builtIn ? 'Put back' : 'Deleted',
                  () => setGone(null),
                )
              }
            >
              {pending ? 'Working…' : gone.builtIn ? 'Yes, put it back' : 'Yes, delete'}
            </button>
            <button type="button" className={btn.ghost} onClick={() => setGone(null)}>
              Keep
            </button>
          </div>
        </SmallModal>
      ) : null}
    </Card>
  );
}

function EditMessage({
  groups,
  line,
  group: first,
  onClose,
}: {
  groups: CrGroup[];
  line: CrLine | null;
  group: string;
  onClose: () => void;
}) {
  const { pending, run } = useChange();
  const [group, setGroup] = useState(first);
  const [en, setEn] = useState(line?.en ?? '');
  const [hi, setHi] = useState(line?.hi ?? '');
  const ready = en.trim().length > 1 && hi.trim().length > 1;
  const same = line && en.trim() === line.en && hi.trim() === line.hi && group === line.group;
  const field = (name: string, lang: string, v: string, set: (s: string) => void) => (
    <label className="block">
      <span className={label}>{name}</span>
      <textarea
        className={`${input} min-h-20`}
        lang={lang}
        value={v}
        maxLength={CR_LINE_MAX}
        onChange={(e) => set(e.target.value)}
      />
      <span className="num mt-0.5 block text-right text-[11.5px] text-fg-3">
        {v.length}/{CR_LINE_MAX}
      </span>
    </label>
  );
  return (
    <SmallModal title={line ? 'Change this message' : 'Add a message'} onClose={onClose}>
      <div className="grid gap-3">
        <label className="block">
          <span className={label}>Group</span>
          <select
            className={input}
            value={group}
            // A message that came with SampConnect stays in its group.
            disabled={line?.builtIn}
            onChange={(e) => setGroup(e.target.value)}
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {nameOf(g)}
              </option>
            ))}
          </select>
        </label>
        {field('English', 'en', en, setEn)}
        {field('Hindi', 'hi', hi, setHi)}
        <p className="text-[12.5px] text-fg-3">
          It goes between people who may not know each other: no links, numbers or names.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            className={btn.primary}
            disabled={pending || !ready || Boolean(same)}
            onClick={() =>
              run(
                () => saveReadyAction(line?.id ?? null, { group, en: en.trim(), hi: hi.trim() }),
                line ? 'Changed' : 'Added',
                onClose,
              )
            }
          >
            {pending ? 'Saving…' : line ? 'Save' : 'Add the message'}
          </button>
          <button type="button" className={btn.ghost} onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </SmallModal>
  );
}
