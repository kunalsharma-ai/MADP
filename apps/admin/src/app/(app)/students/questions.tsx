'use client';

import { useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { CornerDownRight, Globe2, Pencil, Search } from 'lucide-react';
import type { PanelCode, StudentPanelQuestion, StudentPanelState } from '@madp/contracts';
import { SmallModal } from '@/components/small-modal';
import { Toggle } from '@/components/toggle';
import { Badge, Card, CardHeader, EmptyState, btn, fmt, input } from '@/components/ui';
import { FEATURE_HELP } from '@/lib/feature-help';
import { changeStudentQuestion } from './actions';

type Ready = Extract<StudentPanelState, { state: 'ready' }>;
interface Q extends StudentPanelQuestion {
  /** The panels where it is on, and the wording where it differs. */
  onAt: PanelCode[];
  labels: { panel: PanelCode; label: string }[];
}

/** Every student question, page by page as members see them: on or off, and the wording. */
export function StudentQuestions({
  panels,
  names,
  canEdit,
}: {
  panels: StudentPanelState[];
  names: Record<string, string>;
  canEdit: boolean;
}) {
  const ready = useMemo(() => panels.filter((p): p is Ready => p.state === 'ready'), [panels]);
  const [find, setFind] = useState('');
  const [edit, setEdit] = useState<{ q: Q; on?: boolean } | null>(null);
  const all = useMemo<Q[]>(
    () =>
      (ready[0]?.questions ?? []).map((q) => {
        const same = ready.map((p) => ({ panel: p.panel, q: p.questions.find((x) => x.name === q.name) }));
        return {
          ...q,
          onAt: same.filter((x) => x.q?.on).map((x) => x.panel),
          labels: same.flatMap((x) => (x.q ? [{ panel: x.panel, label: x.q.label }] : [])),
        };
      }),
    [ready],
  );
  if (!ready.length)
    return (
      <Card>
        <EmptyState title="No panel is ready yet">
          The student questions show here once a panel runs its new build and Check contract was pressed on
          Panel connections.
        </EmptyState>
      </Card>
    );
  const term = find.trim().toLowerCase();
  const shown = all.filter(
    (q) => !term || q.label.toLowerCase().includes(term) || q.page.toLowerCase().includes(term),
  );
  const pages = [...new Set(shown.map((q) => q.page))];
  const byName = new Map(all.map((q) => [q.name, q]));
  return (
    <Card>
      <CardHeader
        title={`Questions · ${fmt(all.length)}`}
        info={FEATURE_HELP.studentQuestions}
        hint="They are asked inside the Education profile, in this order. A change goes to every panel you tick."
        action={
          <label className="relative block w-full sm:w-64">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-3" aria-hidden />
            <input
              className={`${input} pl-9`}
              value={find}
              onChange={(e) => setFind(e.target.value)}
              placeholder="Find a question"
              aria-label="Find a question"
            />
          </label>
        }
      />
      <div className="grid gap-6 px-5 pt-2 pb-5">
        {pages.map((page) => (
          <section key={page} className="grid gap-2">
            <h3 className="text-[13px] font-bold text-fg">{page}</h3>
            <ul className="grid gap-2 lg:grid-cols-2">
              {shown
                .filter((q) => q.page === page)
                .map((q) => {
                  const on = q.onAt.length > 0;
                  const mixed = on && q.onAt.length < ready.length;
                  const above = q.needs ? byName.get(q.needs) : undefined;
                  return (
                    <li
                      key={q.name}
                      className={`flex min-w-0 items-start gap-3 rounded-2xl border border-border p-3 transition ${on ? 'bg-surface' : 'bg-surface-2/60'}`}
                    >
                      <span
                        className={`grid size-10 shrink-0 place-items-center rounded-xl bg-accent/10 text-[20px] ${on ? '' : 'opacity-50 grayscale'}`}
                        aria-hidden
                      >
                        {q.emoji}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className={`text-[13.5px] font-semibold ${on ? 'text-fg' : 'text-fg-3'}`}>
                          {q.label}
                        </p>
                        <div className="mt-1 flex flex-wrap gap-1.5 text-[11.5px] text-fg-3">
                          <Badge>
                            {q.type === 'multiselect' ? `Up to ${q.max || 'any'} answers` : 'One answer'}
                          </Badge>
                          {q.required ? null : <Badge>Optional</Badge>}
                          {q.other ? <Badge tone="teal">Other, please specify</Badge> : null}
                          {q.perCountry ? (
                            <Badge>
                              <Globe2 className="size-3" aria-hidden /> Own list per country
                            </Badge>
                          ) : null}
                          {mixed ? (
                            <Badge tone="warn">Only on {q.onAt.map((p) => p.toUpperCase()).join(', ')}</Badge>
                          ) : null}
                          {q.label !== q.defaultLabel ? <Badge tone="warn">Wording changed</Badge> : null}
                        </div>
                        {above ? (
                          <p className="mt-1.5 flex items-start gap-1 text-[12px] text-fg-3">
                            <CornerDownRight className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                            <span className="min-w-0">After “{above.label}”</span>
                          </p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-2">
                        <Toggle
                          size="sm"
                          on={on}
                          label={q.label}
                          readOnly={!canEdit}
                          pending={mixed}
                          onClick={() => setEdit({ q, on: !on })}
                        />
                        {canEdit ? (
                          <button
                            className={btn.ghost}
                            onClick={() => setEdit({ q })}
                            aria-label={`Change the wording of ${q.label}`}
                          >
                            <Pencil className="size-3.5" aria-hidden />
                          </button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
            </ul>
          </section>
        ))}
        {pages.length ? null : (
          <p className="py-8 text-center text-[13px] text-fg-3">No question matches “{find}”.</p>
        )}
      </div>
      {edit ? (
        <EditQuestion
          key={`${edit.q.name}${edit.on}`}
          q={edit.q}
          on={edit.on}
          ready={ready}
          names={names}
          onClose={() => setEdit(null)}
          after={all.filter((x) => x.needs === edit.q.name)}
        />
      ) : null}
    </Card>
  );
}

function EditQuestion({
  q,
  on,
  ready,
  names,
  after,
  onClose,
}: {
  q: Q;
  /** Set when the switch was pressed; otherwise the wording is changed. */
  on?: boolean;
  ready: Ready[];
  names: Record<string, string>;
  after: Q[];
  onClose: () => void;
}) {
  const [label, setLabel] = useState(q.label);
  const [to, setTo] = useState<PanelCode[]>(ready.map((p) => p.panel));
  const [reason, setReason] = useState('');
  const [pending, start] = useTransition();
  const wording = on === undefined;
  return (
    <SmallModal
      title={wording ? 'Change the wording' : `Switch this question ${on ? 'on' : 'off'}?`}
      onClose={onClose}
    >
      <div className="grid gap-3 text-[13px] text-fg-2">
        {wording ? (
          <label className="grid gap-1 font-medium">
            Question
            <textarea
              className={`${input} min-h-20`}
              value={label}
              maxLength={200}
              onChange={(e) => setLabel(e.target.value)}
            />
            <span className="text-[12px] font-normal text-fg-3">
              First wording: {q.defaultLabel}{' '}
              {label !== q.defaultLabel ? (
                <button
                  className="font-semibold text-accent hover:underline"
                  onClick={() => setLabel(q.defaultLabel)}
                >
                  Use it again
                </button>
              ) : null}
            </span>
          </label>
        ) : (
          <p>
            <b className="text-fg">
              {q.emoji} {q.label}
            </b>
            <br />
            {on
              ? 'Students are asked this question again.'
              : after.length
                ? `Students are not asked this question any more, nor what follows from it: ${after.map((x) => `“${x.label}”`).join(', ')}.`
                : 'Students are not asked this question any more. Answers already given stay saved.'}
          </p>
        )}
        <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
          <legend className="mb-1 font-medium">On which panels</legend>
          {ready.map((p) => (
            <label key={p.panel} className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-[var(--accent)]"
                checked={to.includes(p.panel)}
                onChange={(e) =>
                  setTo((v) => (e.target.checked ? [...v, p.panel] : v.filter((x) => x !== p.panel)))
                }
              />
              {names[p.panel] ?? p.panel.toUpperCase()}
            </label>
          ))}
        </fieldset>
        <input
          className={input}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          aria-label="Reason"
          placeholder="Reason (kept in the audit log)"
        />
        <div className="flex justify-end gap-2">
          <button className={btn.secondary} onClick={onClose}>
            Cancel
          </button>
          <button
            className={btn.primary}
            disabled={pending || !to.length || reason.trim().length < 5 || (wording && !label.trim())}
            onClick={() =>
              start(async () => {
                const r = await changeStudentQuestion({
                  panels: to,
                  question: q.name,
                  reason: reason.trim(),
                  ...(wording ? { label: label.trim() === q.defaultLabel ? '' : label.trim() } : { on }),
                });
                if (!r.ok) return void toast.error(r.error);
                for (const x of r.data.panels.filter((y) => !y.ok))
                  toast.error(`${names[x.panel] ?? x.panel}: ${x.message ?? 'not saved'}`);
                if (r.data.panels.some((x) => x.ok)) {
                  toast.success('Saved. Members see it on their next visit.');
                  onClose();
                }
              })
            }
          >
            {pending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </SmallModal>
  );
}
