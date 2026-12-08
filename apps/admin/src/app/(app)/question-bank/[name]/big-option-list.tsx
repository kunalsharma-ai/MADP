'use client';

import { useEffect, useState, useTransition } from 'react';
import { ChevronLeft, ChevronRight, Loader2, PenLine, Plus, Search, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { btn, fmt, input } from '@/components/ui';
import { SmallModal } from '@/components/small-modal';
import { optionAddAction, optionChangeAction, optionRetireAction } from '@/app/panel-actions';
import { optionsPageAction, type OptionsPage } from '../actions';

type Item = OptionsPage['items'][number];
type Editing = { kind: 'add' } | { kind: 'change'; item: Item } | { kind: 'retire'; item: Item } | null;
const list = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

/**
 * A very long answer list (a city question has about 129k answers) shown page by page and searched on the server, so
 * the browser never holds the whole list. When the panel's build takes one answer at a time (contract 1.10.0), an
 * admin with question bank edit rights adds, changes or retires one answer here, with a reason, and only that one
 * answer is sent. The value of an answer never changes (members' answers are saved under it), and a retired answer is
 * hidden from members, never deleted.
 */
export function BigOptionList({ name, total }: { name: string; total: number }) {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<OptionsPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<Editing>(null);

  // Search after a short pause in typing, not on every key.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(text);
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [text]);

  useEffect(() => {
    let live = true;
    setLoading(true);
    void optionsPageAction(name, q, page).then((r) => {
      if (!live) return;
      setLoading(false);
      if (r.ok) {
        setData(r.data);
        setError(null);
      } else setError(r.error);
    });
    return () => {
      live = false;
    };
  }, [name, q, page, reload]);
  const canChange = Boolean(data?.oneAnswer && data?.canEdit);

  return (
    <div className="grid gap-3">
      <p className="rounded-xl bg-accent-soft px-4 py-3 text-[13px] text-fg">
        This question has {fmt(total)} answers, so they are shown 50 at a time. Search to find one.{' '}
        {!data
          ? null
          : canChange
            ? 'Add, change or retire one answer at a time here: only that answer is sent to the panel. Each change needs a reason and goes into the audit log.'
            : data.canEdit
              ? 'This panel can’t change one answer at a time yet: its panel build needs the update with contract 1.10.0. Nothing is changed until then.'
              : 'You can look at the answers here; changing them needs question bank edit rights.'}
      </p>
      {canChange ? (
        <div>
          <button type="button" className={btn.secondary} onClick={() => setEditing({ kind: 'add' })}>
            <Plus className="size-4" aria-hidden /> Add an answer
          </button>
        </div>
      ) : null}
      <label className="relative block">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-3"
          aria-hidden
        />
        <input
          className={`${input} pl-9`}
          placeholder="Search answers by value or wording"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Search answers"
        />
      </label>
      {error ? <p className="text-[13px] text-danger">{error}</p> : null}
      <div className="overflow-hidden rounded-xl border border-border">
        <table className="w-full text-[13px]">
          <thead className="bg-surface-2 text-left text-fg-3">
            <tr>
              <th className="px-3 py-2 font-medium">Value</th>
              <th className="px-3 py-2 font-medium">Wording</th>
              <th className="px-3 py-2 font-medium">Shown for</th>
              {canChange ? <th className="px-3 py-2 text-right font-medium">Change</th> : null}
            </tr>
          </thead>
          <tbody>
            {(data?.items ?? []).map((o, i) => (
              <tr key={`${o.value}-${i}`} className="border-t border-border/70">
                <td className="px-3 py-1.5 font-mono text-[12px] text-fg-2">{o.value}</td>
                <td className="px-3 py-1.5 text-fg">{o.label}</td>
                <td className="px-3 py-1.5 text-fg-3">{o.parentValue.join(', ') || 'everyone'}</td>
                {canChange ? (
                  <td className="whitespace-nowrap px-3 py-1 text-right">
                    {o.id ? (
                      <>
                        <button
                          type="button"
                          className={btn.ghost}
                          onClick={() => setEditing({ kind: 'change', item: o })}
                        >
                          <PenLine className="size-3.5" aria-hidden /> Edit
                        </button>
                        <button
                          type="button"
                          className={btn.ghost}
                          onClick={() => setEditing({ kind: 'retire', item: o })}
                        >
                          <Undo2 className="size-3.5" aria-hidden /> Retire
                        </button>
                      </>
                    ) : null}
                  </td>
                ) : null}
              </tr>
            ))}
            {!loading && data && !data.items.length ? (
              <tr>
                <td colSpan={canChange ? 4 : 3} className="px-3 py-4 text-center text-fg-3">
                  No answer matches “{q}”.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between gap-2 text-[13px] text-fg-2">
        <span className="inline-flex items-center gap-2">
          {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {data
            ? `${fmt(data.matched)} ${q ? 'matching' : 'answers'} · page ${fmt(data.page)} of ${fmt(data.pages)}`
            : 'Loading…'}
        </span>
        <span className="inline-flex gap-2">
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 disabled:opacity-40"
            disabled={loading || !data || data.page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <ChevronLeft className="size-4" aria-hidden /> Previous
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 disabled:opacity-40"
            disabled={loading || !data || data.page >= data.pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next <ChevronRight className="size-4" aria-hidden />
          </button>
        </span>
      </div>
      {editing ? (
        <AnswerForm
          name={name}
          editing={editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            setReload((n) => n + 1);
          }}
        />
      ) : null}
    </div>
  );
}

function AnswerForm({
  name,
  editing,
  onClose,
  onDone,
}: {
  name: string;
  editing: NonNullable<Editing>;
  onClose: () => void;
  onDone: () => void;
}) {
  const item = editing.kind === 'add' ? null : editing.item;
  const [value, setValue] = useState('');
  const [label, setLabel] = useState(item?.label ?? '');
  const [shownFor, setShownFor] = useState((item?.parentValue ?? []).join(', '));
  const [reason, setReason] = useState('');
  const [pending, start] = useTransition();
  const ok =
    reason.trim().length >= 5 &&
    (editing.kind === 'retire' || label.trim().length > 0) &&
    (editing.kind !== 'add' || value.trim().length > 0);
  const title =
    editing.kind === 'add'
      ? 'Add an answer'
      : editing.kind === 'change'
        ? `Change the answer ${item!.value}`
        : `Retire the answer ${item!.value}`;

  const save = () =>
    start(async () => {
      let r;
      if (editing.kind === 'add')
        r = await optionAddAction(
          name,
          {
            value: value.trim(),
            label: label.trim(),
            ...(list(shownFor).length ? { parentValue: list(shownFor) } : {}),
          },
          reason.trim(),
        );
      else if (editing.kind === 'change') {
        const patch: { label?: string; parentValue?: string[] } = {};
        if (label.trim() !== item!.label) patch.label = label.trim();
        if (list(shownFor).join('|') !== item!.parentValue.join('|')) patch.parentValue = list(shownFor);
        if (!Object.keys(patch).length) return void toast.message('Nothing changed');
        r = await optionChangeAction(name, item!.id!, patch, reason.trim());
      } else r = await optionRetireAction(name, item!.id!, reason.trim());
      if (!r.ok) return void toast.error(r.error);
      toast.success(
        editing.kind === 'add'
          ? 'Answer added'
          : editing.kind === 'change'
            ? 'Answer changed'
            : 'Answer retired',
      );
      onDone();
    });

  return (
    <SmallModal title={title} onClose={onClose}>
      <div className="grid gap-3 text-[13px]">
        {editing.kind === 'retire' ? (
          <p className="text-fg-2">
            Members won’t see “{item!.label}” any more. It is not deleted: members who already picked it keep
            their answer, and adding the same answer again brings it back.
          </p>
        ) : (
          <>
            {editing.kind === 'add' ? (
              <label className="grid gap-1">
                <span className="font-medium text-fg-2">
                  Value (saved with members’ answers, can’t change later)
                </span>
                <input
                  className={input}
                  value={value}
                  maxLength={200}
                  onChange={(e) => setValue(e.target.value)}
                />
              </label>
            ) : (
              <p className="text-fg-3">
                Value <span className="font-mono text-fg-2">{item!.value}</span> stays the same: members’
                answers are saved under it.
              </p>
            )}
            <label className="grid gap-1">
              <span className="font-medium text-fg-2">Wording members see</span>
              <input
                className={input}
                value={label}
                maxLength={500}
                onChange={(e) => setLabel(e.target.value)}
              />
            </label>
            <label className="grid gap-1">
              <span className="font-medium text-fg-2">
                Shown only for these answers of the parent question (optional)
              </span>
              <input
                className={input}
                value={shownFor}
                placeholder="Values, separated by commas. Empty shows it to everyone."
                onChange={(e) => setShownFor(e.target.value)}
              />
            </label>
          </>
        )}
        <label className="grid gap-1">
          <span className="font-medium text-fg-2">Reason (for the audit log)</span>
          <input
            className={input}
            value={reason}
            maxLength={500}
            placeholder="At least 5 characters"
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className={btn.secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={btn.primary} disabled={!ok || pending} onClick={save}>
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {editing.kind === 'add'
              ? 'Add answer'
              : editing.kind === 'change'
                ? 'Save change'
                : 'Retire answer'}
          </button>
        </div>
      </div>
    </SmallModal>
  );
}
