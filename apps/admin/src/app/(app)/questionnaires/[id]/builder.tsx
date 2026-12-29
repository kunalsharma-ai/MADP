'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudCheck,
  CornerDownRight,
  GripVertical,
  Plus,
  Redo2,
  RotateCcw,
  Search,
  Smartphone,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  checkDraft,
  isChoiceType,
  liveRule,
  planWrites,
  simulate,
  type DraftProblem,
  type DraftSpec,
  type ShowRule,
} from '@madp/contracts';
import { saveDraftAction } from '@/app/questionnaire-actions';
import { TopicInfo } from '@/components/screen-info';
import { cn } from '@/lib/cn';
import { typeMeta } from '../../question-bank/bank-meta';
import { fmtMinutes, secondsFor } from '../timing';
import type { DraftDetail } from '../shared';
import { mixIn } from '@/lib/look';
import { MadpSpin } from '@/components/madp-logo';

const REASON: Record<string, string> = {
  always: 'Always shown',
  parent_answered: 'Shown: its condition holds',
  parent_unanswered: 'Hidden until its parent is answered',
  value_not_matched: 'Hidden: the answer does not match',
  no_options: 'Hidden: no answers to pick',
  unknown: 'New here: save to load it',
};
const PAGE_TONES: [string, string][] = [
  ['var(--v1-soft)', 'var(--v1)'],
  ['#34d399', '#059669'],
  ['#fbbf24', '#f97316'],
  ['var(--v3-soft)', 'var(--v3-ink)'],
  ['#38bdf8', '#0284c7'],
  ['var(--v2-soft)', 'var(--v2-ink)'],
];
const AUTOSAVE_MS = 1500;

/** Problem messages name questions by key; show their wording instead, which is what people recognise. */
export function humanize(message: string, questions: Record<string, { label: string } | undefined>) {
  return message.replace(/[a-z0-9][a-z0-9_.-]{0,79}/g, (w) =>
    questions[w]?.label ? `“${questions[w]!.label}”` : w,
  );
}

const move = <T,>(list: T[], i: number, by: number) => {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
};

/**
 * Screen 11: pages as cards, questions you drag between them, show rules as a sentence, a live problem checker, undo,
 * auto-save, the change against the panel's profile, and a phone you can answer as a member.
 */
export function Builder({ draft }: { draft: DraftDetail }) {
  const src = draft.base;
  const [spec, setSpecRaw] = useState<DraftSpec>(draft.spec);
  const [past, setPast] = useState<DraftSpec[]>([]);
  const [future, setFuture] = useState<DraftSpec[]>([]);
  const [note, setNote] = useState(draft.note ?? '');
  const [saved, setSaved] = useState(JSON.stringify({ spec: draft.spec, note: draft.note ?? '' }));
  const [saving, setSaving] = useState(false);
  const [drag, setDrag] = useState<{ from: number; name: string } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const setSpec = useCallback((next: DraftSpec | ((s: DraftSpec) => DraftSpec)) => {
    setSpecRaw((s) => {
      const value = typeof next === 'function' ? next(s) : next;
      if (JSON.stringify(value) === JSON.stringify(s)) return s;
      setPast((p) => [...p.slice(-49), s]);
      setFuture([]);
      return value;
    });
  }, []);
  const undo = () =>
    setPast((p) => {
      if (!p.length) return p;
      const prev = p[p.length - 1]!;
      setFuture((f) => [spec, ...f]);
      setSpecRaw(prev);
      return p.slice(0, -1);
    });
  const redo = () =>
    setFuture((f) => {
      if (!f.length) return f;
      setPast((p) => [...p, spec]);
      setSpecRaw(f[0]!);
      return f.slice(1);
    });

  // 11. Auto-save shortly after each change.
  const current = JSON.stringify({ spec, note });
  const dirty = current !== saved;
  const latest = useRef(current);
  latest.current = current;
  useEffect(() => {
    if (!dirty) return;
    const t = window.setTimeout(async () => {
      const body = latest.current;
      setSaving(true);
      const r = await saveDraftAction(draft.id, spec, note || undefined);
      setSaving(false);
      if (!r.ok) return void toast.error(`Not saved: ${r.error}`);
      setSaved(body);
    }, AUTOSAVE_MS);
    return () => window.clearTimeout(t);
  }, [current, dirty, draft.id, spec, note]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const problems = useMemo(() => checkDraft(src, spec), [src, spec]);
  const writes = useMemo(() => planWrites(src, spec), [src, spec]);
  const order = spec.pages.flatMap((p) => p.questions);
  const used = new Set(order);
  const before = new Set(src.pages.flatMap((p) => p.questions));
  const errors = problems.filter((p) => p.level === 'error');
  const totalSeconds = order.reduce((n, q) => n + secondsFor(src.questions[q]?.type), 0);

  const setPages = (pages: DraftSpec['pages']) => setSpec((s) => ({ ...s, pages }));
  const setRule = (name: string, rule: ShowRule | null) =>
    setSpec((s) => {
      const rules = { ...s.rules };
      if (rule) rules[name] = rule;
      else delete rules[name];
      return { ...s, rules };
    });
  const setRequired = (name: string, value: boolean) =>
    setSpec((s) => {
      const required = { ...s.required };
      if (src.questions[name]?.isRequired === value) delete required[name];
      else required[name] = value;
      return { ...s, required };
    });
  const removeQ = (pi: number, name: string) => {
    setSpec((s) => {
      const rules = { ...s.rules };
      delete rules[name];
      return {
        ...s,
        rules,
        pages: s.pages.map((p, i) =>
          i === pi ? { ...p, questions: p.questions.filter((x) => x !== name) } : p,
        ),
      };
    });
  };
  const addQ = (pi: number, name: string) =>
    setPages(spec.pages.map((p, i) => (i === pi ? { ...p, questions: [...p.questions, name] } : p)));
  const moveTo = (name: string, from: number, to: number, beforeName?: string) =>
    setPages(
      spec.pages.map((p, i) => {
        let qs = i === from ? p.questions.filter((x) => x !== name) : p.questions;
        if (i === to) {
          qs = qs.filter((x) => x !== name);
          const at = beforeName ? qs.indexOf(beforeName) : -1;
          qs = at >= 0 ? [...qs.slice(0, at), name, ...qs.slice(at)] : [...qs, name];
        }
        return { ...p, questions: qs };
      }),
    );
  const goTo = (q: string | null) => {
    if (!q) return;
    document.getElementById(`q-${q}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setFlash(q);
    window.setTimeout(() => setFlash(null), 1600);
  };

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="grid min-w-0 gap-4">
        {/* Toolbar: undo, redo, auto-save, the numbers */}
        <div className="sticky top-2 z-20 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface/95 p-2.5 shadow-lift backdrop-blur">
          <ToolBtn label="Undo (Ctrl+Z)" onClick={undo} disabled={!past.length} icon={Undo2} />
          <ToolBtn label="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={!future.length} icon={Redo2} />
          <span className="mx-1 h-6 w-px bg-border" aria-hidden />
          <span
            className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-fg-2"
            aria-live="polite"
          >
            {saving ? (
              <>
                <MadpSpin className="size-4" /> Saving…
              </>
            ) : dirty ? (
              <>
                <Clock className="size-4" aria-hidden /> Unsaved
              </>
            ) : (
              <>
                <CloudCheck className="size-4 text-teal" aria-hidden /> All changes saved
              </>
            )}
          </span>
          <span className="ml-auto flex flex-wrap items-center gap-1.5 text-[11.5px] font-semibold">
            <Stat>
              {spec.pages.length} page{spec.pages.length === 1 ? '' : 's'}
            </Stat>
            <Stat>{order.length} questions</Stat>
            <Stat>
              <Clock className="size-3.5" aria-hidden /> {fmtMinutes(totalSeconds)}
            </Stat>
            <Stat tone="accent">
              {writes.length} change{writes.length === 1 ? '' : 's'}
            </Stat>
            {errors.length ? (
              <Stat tone="danger">{errors.length} to fix</Stat>
            ) : (
              <Stat tone="teal">
                <CheckCircle2 className="size-3.5" aria-hidden /> Ready
              </Stat>
            )}
          </span>
        </div>

        <label className="grid gap-1.5 rounded-2xl border border-border/80 bg-surface p-4 text-[13px] shadow-soft">
          <span className="font-semibold text-fg">What is this change for?</span>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            placeholder="e.g. Ask car questions only of car owners"
            className="rounded-xl border border-border bg-surface px-3 py-2"
          />
        </label>

        {spec.pages.map((page, pi) => {
          const [from, to] = PAGE_TONES[pi % PAGE_TONES.length]!;
          const original = src.pages.find((p) => p.title === page.title) ?? src.pages[pi];
          const removed = (original?.questions ?? []).filter((q) => !used.has(q));
          const secs = page.questions.reduce((n, q) => n + secondsFor(src.questions[q]?.type), 0);
          return (
            <section
              key={pi}
              className={cn(
                'rise overflow-hidden rounded-2xl border bg-surface shadow-soft transition',
                drag && drag.from !== pi ? 'border-dashed border-accent/60' : 'border-border/80',
              )}
              onDragOver={(e) => drag && e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (drag) moveTo(drag.name, drag.from, pi);
                setDrag(null);
              }}
            >
              <header
                className="flex flex-wrap items-center gap-2 px-4 py-3"
                style={{ backgroundImage: `linear-gradient(90deg, ${mixIn(from, 15)}, ${mixIn(to, 3)})` }}
              >
                <span
                  className="grid size-9 place-items-center rounded-xl text-[14px] font-bold text-white shadow-lift"
                  style={{ backgroundImage: `linear-gradient(135deg, ${from}, ${to})` }}
                >
                  {pi + 1}
                </span>
                <input
                  aria-label={`Page ${pi + 1} title`}
                  value={page.title}
                  onChange={(e) =>
                    setPages(spec.pages.map((p, i) => (i === pi ? { ...p, title: e.target.value } : p)))
                  }
                  className="min-w-40 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-[15px] font-semibold text-fg hover:border-border focus:border-accent focus:bg-surface"
                />
                <span className="text-[11.5px] text-fg-3">
                  {page.questions.length} questions · {fmtMinutes(secs)}
                </span>
                <ToolBtn
                  label="Move page up"
                  onClick={() => setPages(move(spec.pages, pi, -1))}
                  icon={ArrowUp}
                  disabled={pi === 0}
                />
                <ToolBtn
                  label="Move page down"
                  onClick={() => setPages(move(spec.pages, pi, 1))}
                  icon={ArrowDown}
                  disabled={pi === spec.pages.length - 1}
                />
                <ToolBtn
                  label="Remove page"
                  onClick={() => setPages(spec.pages.filter((_, i) => i !== pi))}
                  icon={Trash2}
                  disabled={spec.pages.length === 1}
                  danger
                />
              </header>
              <ol className="grid gap-2 p-3">
                {page.questions.map((name, qi) => (
                  <QuestionCard
                    key={name}
                    name={name}
                    draft={draft}
                    spec={spec}
                    order={order}
                    isNew={!before.has(name)}
                    flash={flash === name}
                    problems={problems.filter((p) => p.question === name)}
                    onRule={(r) => setRule(name, r)}
                    onRequired={(v) => setRequired(name, v)}
                    onRemove={() => removeQ(pi, name)}
                    onUp={() =>
                      setPages(
                        spec.pages.map((p, i) =>
                          i === pi ? { ...p, questions: move(p.questions, qi, -1) } : p,
                        ),
                      )
                    }
                    onDown={() =>
                      setPages(
                        spec.pages.map((p, i) =>
                          i === pi ? { ...p, questions: move(p.questions, qi, 1) } : p,
                        ),
                      )
                    }
                    onDragStart={() => setDrag({ from: pi, name })}
                    onDragEnd={() => setDrag(null)}
                    onDropBefore={() => {
                      if (drag && drag.name !== name) moveTo(drag.name, drag.from, pi, name);
                      setDrag(null);
                    }}
                  />
                ))}
                {page.questions.length === 0 ? (
                  <li className="rounded-xl border-2 border-dashed border-border px-4 py-6 text-center text-[13px] text-fg-3">
                    Empty page. Drag a question here or add one below.
                  </li>
                ) : null}
                {removed.length ? (
                  <li className="flex flex-wrap items-center gap-1.5 rounded-xl bg-danger-soft/60 px-3 py-2 text-[12px]">
                    <span className="font-semibold text-danger">Removed from this page:</span>
                    {removed.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => addQ(pi, q)}
                        title="Put it back"
                        className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-danger line-through decoration-danger/60 hover:no-underline"
                      >
                        {src.questions[q]?.label ?? q} <RotateCcw className="size-3" aria-hidden />
                      </button>
                    ))}
                  </li>
                ) : null}
                <li>
                  <AddQuestion bank={src.bank.filter((b) => !used.has(b.name))} onAdd={(n) => addQ(pi, n)} />
                </li>
              </ol>
            </section>
          );
        })}
        <button
          type="button"
          onClick={() => setPages([...spec.pages, { title: `Page ${spec.pages.length + 1}`, questions: [] }])}
          className="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-accent/40 bg-surface px-4 py-4 text-[14px] font-semibold text-accent transition hover:-translate-y-0.5 hover:bg-accent-soft"
        >
          <Plus className="size-5" aria-hidden /> Add a page
        </button>
      </div>

      <aside className="grid gap-4 xl:sticky xl:top-4">
        <Checker problems={problems} onGo={goTo} questions={src.questions} />
        <TryAsMember draft={draft} spec={spec} />
      </aside>
    </div>
  );
}

function QuestionCard({
  name,
  draft,
  spec,
  order,
  isNew,
  flash,
  problems,
  onRule,
  onRequired,
  onRemove,
  onUp,
  onDown,
  onDragStart,
  onDragEnd,
  onDropBefore,
}: {
  name: string;
  draft: DraftDetail;
  spec: DraftSpec;
  order: string[];
  isNew: boolean;
  flash: boolean;
  problems: DraftProblem[];
  onRule: (r: ShowRule | null) => void;
  onRequired: (v: boolean) => void;
  onRemove: () => void;
  onUp: () => void;
  onDown: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDropBefore: () => void;
}) {
  const src = draft.base;
  const q = src.questions[name];
  const m = typeMeta(q?.type ?? 'text');
  const draftRule = spec.rules[name];
  const live = q ? liveRule(q) : null;
  const rule = draftRule ?? (live === 'dependent' ? null : live);
  const earlier = order.slice(0, order.indexOf(name)).filter((n) => src.questions[n]);
  const parents = [
    ...new Set([...earlier, ...(rule?.parent && !earlier.includes(rule.parent) ? [rule.parent] : [])]),
  ];
  const parentQ = rule?.parent ? src.questions[rule.parent] : undefined;
  const required = spec.required[name] ?? q?.isRequired ?? true;
  const changed = !!draftRule || name in spec.required;
  const [pickValues, setPickValues] = useState(false);
  const bad = problems.some((p) => p.level === 'error');
  return (
    <li
      id={`q-${name}`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onDropBefore();
      }}
      className={cn(
        'group grid gap-2 rounded-xl border bg-surface p-3 transition hover:shadow-soft',
        bad ? 'border-danger/50' : isNew ? 'border-[#34d399]/60 bg-[#ecfdf5]/40' : 'border-border',
        flash && 'ring-4 ring-accent/40',
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <GripVertical
          className="size-4 cursor-grab text-fg-3 opacity-60 group-hover:opacity-100"
          aria-hidden
        />
        <span
          className="grid size-8 shrink-0 place-items-center rounded-lg text-white"
          style={{ backgroundImage: `linear-gradient(135deg, ${m.from}, ${m.to})` }}
          title={m.label}
        >
          <m.icon className="size-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-semibold leading-snug text-fg">
            {q?.label ?? 'Loads when the draft saves'}
          </span>
          <span className="font-mono text-[11px] text-fg-3">{name}</span>
        </span>
        {isNew ? <Tag tone="teal">New</Tag> : changed ? <Tag tone="accent">Changed</Tag> : null}
        <button
          type="button"
          role="switch"
          aria-checked={required}
          disabled={!q}
          onClick={() => onRequired(!required)}
          className={cn(
            'rounded-full px-2.5 py-1 text-[11.5px] font-semibold ring-1 transition',
            required ? 'bg-accent-soft text-accent ring-accent/30' : 'bg-surface text-fg-3 ring-border',
          )}
        >
          {required ? 'Required' : 'Optional'}
        </button>
        <span className="flex">
          <ToolBtn label="Move up" onClick={onUp} icon={ArrowUp} />
          <ToolBtn label="Move down" onClick={onDown} icon={ArrowDown} />
          <ToolBtn label="Remove from the profile" onClick={onRemove} icon={Trash2} danger />
        </span>
      </div>
      {q ? (
        <div className="flex flex-wrap items-center gap-1.5 pl-6 text-[12.5px] text-fg-2">
          <CornerDownRight className="size-3.5 text-fg-3" aria-hidden />
          {live === 'dependent' && !draftRule ? (
            <>
              <span>
                Its answers follow “{src.questions[q.parent ?? '']?.label ?? q.parent}”, answer by answer
                (kept as it is).
              </span>
              <button
                type="button"
                className="font-semibold text-accent hover:underline"
                onClick={() => onRule({ parent: null, values: [] })}
              >
                Always show all answers instead
              </button>
            </>
          ) : (
            <>
              <span>Show</span>
              <select
                aria-label={`When ${name} shows`}
                value={rule?.parent ?? ''}
                onChange={(e) => onRule({ parent: e.target.value || null, values: [] })}
                className="max-w-[18rem] rounded-lg border border-border bg-surface px-2 py-1 text-[12.5px] font-medium text-fg"
              >
                <option value="">always</option>
                {parents.map((p) => (
                  <option key={p} value={p}>
                    only after “{src.questions[p]?.label ?? p}”
                  </option>
                ))}
              </select>
              {rule?.parent && parentQ && isChoiceType(q.type) && isChoiceType(parentQ.type) ? (
                <>
                  <span>{rule.values.length ? 'is' : 'is answered'}</span>
                  {rule.values.map((v) => (
                    <Tag key={v} tone="accent">
                      {parentQ.options.find((o) => o.value === v)?.label ?? v}
                    </Tag>
                  ))}
                  <button
                    type="button"
                    onClick={() => setPickValues((x) => !x)}
                    className="rounded-full px-2 py-0.5 text-[11.5px] font-semibold text-accent ring-1 ring-accent/40 hover:bg-accent-soft"
                  >
                    {pickValues ? 'Done' : rule.values.length ? 'Change answers' : 'Only some answers'}
                  </button>
                  {pickValues ? (
                    <span className="pop-in flex w-full flex-wrap gap-1 rounded-xl bg-surface-2 p-2">
                      {parentQ.options
                        .filter((o, i, all) => all.findIndex((x) => x.value === o.value) === i)
                        .map((o) => {
                          const on = rule.values.includes(o.value);
                          return (
                            <button
                              key={o.value}
                              type="button"
                              aria-pressed={on}
                              onClick={() =>
                                onRule({
                                  parent: rule.parent,
                                  values: on
                                    ? rule.values.filter((v) => v !== o.value)
                                    : [...rule.values, o.value],
                                })
                              }
                              className={cn(
                                'rounded-full px-2 py-0.5 text-[11.5px] font-semibold ring-1',
                                on ? 'bg-accent text-white ring-accent' : 'bg-surface text-fg-2 ring-border',
                              )}
                            >
                              {o.label}
                            </button>
                          );
                        })}
                    </span>
                  ) : null}
                </>
              ) : rule?.parent ? (
                <span className="text-fg-3">is answered</span>
              ) : null}
            </>
          )}
        </div>
      ) : null}
      {problems.length ? (
        <ul className="grid gap-1 pl-6">
          {problems.map((p, i) => (
            <li
              key={i}
              className={cn(
                'flex items-start gap-1.5 text-[12px]',
                p.level === 'error' ? 'text-danger' : 'text-warn',
              )}
            >
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />{' '}
              {humanize(p.message, src.questions)}
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/** Search the bank and add a question to this page. */
function AddQuestion({
  bank,
  onAdd,
}: {
  bank: { name: string; label: string; type: string }[];
  onAdd: (n: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  // the whole list, A to Z by wording as the API sends it
  const hits = bank.filter((b) => words.every((w) => `${b.name} ${b.label}`.toLowerCase().includes(w)));
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[13px] font-semibold text-accent hover:bg-accent-soft"
      >
        <Plus className="size-4" aria-hidden /> Add a question
      </button>
    );
  return (
    <div className="pop-in rounded-xl border border-accent/30 bg-accent-soft/40 p-2">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-3"
          aria-hidden
        />
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={`Search ${bank.length} questions not in this profile`}
          aria-label="Search the question bank"
          className="w-full rounded-lg border border-border bg-surface py-2 pl-9 pr-9 text-[13px]"
        />
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close"
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-fg-3 hover:bg-surface-2"
        >
          <X className="size-4" />
        </button>
      </div>
      <p className="px-2 pt-1.5 text-[11.5px] text-fg-3">
        {hits.length} question{hits.length === 1 ? '' : 's'}, A to Z
      </p>
      <ul className="mt-1 max-h-96 overflow-y-auto">
        {hits.map((b) => {
          const m = typeMeta(b.type);
          return (
            <li key={b.name} className="[contain-intrinsic-size:auto_36px] [content-visibility:auto]">
              <button
                type="button"
                onClick={() => {
                  onAdd(b.name);
                  setText('');
                  toast.success('Added. Its answers load when the draft saves.');
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-surface"
              >
                <span
                  className="grid size-6 shrink-0 place-items-center rounded-md text-white"
                  style={{ backgroundImage: `linear-gradient(135deg, ${m.from}, ${m.to})` }}
                >
                  <m.icon className="size-3.5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1 truncate text-fg">{b.label || b.name}</span>
                <span className="font-mono text-[11px] text-fg-3">{b.name}</span>
                <Plus className="size-4 text-accent" aria-hidden />
              </button>
            </li>
          );
        })}
        {hits.length === 0 ? (
          <li className="px-2 py-1.5 text-[12.5px] text-fg-3">No question matches.</li>
        ) : null}
      </ul>
    </div>
  );
}

/** 12. The live problem checker: every problem with a button that jumps to the question. */
function Checker({
  problems,
  onGo,
  questions,
}: {
  problems: DraftProblem[];
  onGo: (q: string | null) => void;
  questions: Record<string, { label: string } | undefined>;
}) {
  const src = { questions };
  const errors = problems.filter((p) => p.level === 'error');
  const notes = problems.filter((p) => p.level === 'warning');
  return (
    <section className="rise rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
      <div className="mb-2 flex items-center gap-2">
        <span
          className={cn(
            'grid size-8 place-items-center rounded-lg text-white',
            errors.length
              ? 'bg-gradient-to-br from-[#fb7185] to-[#e11d48]'
              : 'bg-gradient-to-br from-[#34d399] to-[#059669]',
          )}
        >
          {errors.length ? (
            <AlertTriangle className="size-4" aria-hidden />
          ) : (
            <CheckCircle2 className="size-4" aria-hidden />
          )}
        </span>
        <p className="text-[14px] font-semibold text-fg">
          {errors.length ? `${errors.length} to fix` : 'No problems'}
          {notes.length ? <span className="font-normal text-fg-3"> · {notes.length} notes</span> : null}
        </p>
        <TopicInfo
          title="Problem checker"
          align="right"
          help={{
            why: 'A draft with problems could hide questions from members or break the profile.',
            where: 'Checked again on every change, with the same rules the panel uses.',
            how: [
              'Red must be fixed before you can send it for approval.',
              'Yellow is a note for the approver.',
            ],
          }}
        />
      </div>
      {problems.length ? (
        <ul className="grid max-h-64 gap-1.5 overflow-y-auto">
          {[...errors, ...notes].map((p, i) => (
            <li key={i} className="flex items-start gap-2 rounded-lg bg-surface-2/60 px-2.5 py-2 text-[12px]">
              <span
                className={cn(
                  'mt-0.5 rounded-full px-1.5 text-[10.5px] font-bold',
                  p.level === 'error' ? 'bg-danger-soft text-danger' : 'bg-warn-soft text-warn',
                )}
              >
                {p.level === 'error' ? 'Fix' : 'Note'}
              </span>
              <span className="min-w-0 flex-1 text-fg-2">{humanize(p.message, src.questions)}</span>
              {p.question ? (
                <button
                  type="button"
                  onClick={() => onGo(p.question)}
                  className="shrink-0 font-semibold text-accent hover:underline"
                >
                  Show me
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[12.5px] text-fg-3">
          Every rule points at a real question, and teens are asked nothing they shouldn’t be.
        </p>
      )}
    </section>
  );
}

/** 5 + 14. The draft on a phone, page by page: answer as a member and watch questions show and hide. */
export function TryAsMember({ draft, spec }: { draft: DraftDetail; spec: DraftSpec }) {
  const src = draft.base;
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [page, setPage] = useState(0);
  const sim = useMemo(() => simulate(src, spec, answers), [src, spec, answers]);
  const pages = spec.pages;
  const at = Math.min(page, pages.length - 1);
  const onPage = new Set(pages[at]?.questions ?? []);
  const steps = sim.filter((s) => onPage.has(s.question));
  const hidden = steps.filter((s) => !s.shown).length;
  return (
    <section className="rise rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
      <div className="mb-3 flex items-center gap-2">
        <Smartphone className="size-4 text-accent" aria-hidden />
        <p className="text-[14px] font-semibold text-fg">Try it as a member</p>
        <button
          type="button"
          onClick={() => {
            setAnswers({});
            setPage(0);
          }}
          className="ml-auto text-[12px] font-semibold text-accent hover:underline"
        >
          Start again
        </button>
      </div>
      <div className="mx-auto w-full max-w-[300px] rounded-[2rem] border-[6px] border-[#1f2937] bg-[#1f2937] shadow-2xl">
        <div className="mx-auto mb-1 h-1.5 w-16 rounded-full bg-[#4b5563]" aria-hidden />
        <div className="flex max-h-[520px] min-h-[380px] flex-col rounded-[1.5rem] bg-gradient-to-b from-[#f8fafc] to-white">
          <div className="px-4 pt-3">
            <div className="flex items-center justify-between text-[10.5px] font-semibold text-[var(--v1)]">
              <span>
                Page {at + 1} of {pages.length}
              </span>
              {hidden ? <span className="text-[#9ca3af]">{hidden} hidden by rules</span> : null}
            </div>
            <div className="mt-1 h-1 overflow-hidden rounded-full bg-[#e5e7eb]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[var(--v1)] to-[var(--v2)] transition-all"
                style={{ width: `${((at + 1) / pages.length) * 100}%` }}
              />
            </div>
            <p className="mt-2 text-[14px] font-bold text-[#111827]">{pages[at]?.title}</p>
          </div>
          <ol className="grid flex-1 content-start gap-3 overflow-y-auto px-4 py-3">
            {steps.filter((s) => s.shown).length === 0 ? (
              <li className="text-[12px] text-[#6b7280]">Nothing shows on this page with these answers.</li>
            ) : null}
            {steps
              .filter((s) => s.shown)
              .map((s) => {
                const q = src.questions[s.question];
                const multi = q?.type === 'checkbox' || q?.type === 'multiselect';
                const picked = answers[s.question] ?? [];
                return (
                  <li key={s.question} className="pop-in">
                    <p className="mb-1.5 text-[12.5px] font-semibold text-[#111827]">
                      {q?.label ?? s.question}
                    </p>
                    {q && isChoiceType(q.type) ? (
                      <div className="grid gap-1">
                        {q.options
                          .filter((o) => s.options.includes(o.value))
                          .filter((o, i, all) => all.findIndex((x) => x.value === o.value) === i)
                          .slice(0, 8)
                          .map((o) => {
                            const on = picked.includes(o.value);
                            return (
                              <button
                                key={o.value}
                                type="button"
                                onClick={() =>
                                  setAnswers((a) => ({
                                    ...a,
                                    [s.question]: multi
                                      ? on
                                        ? picked.filter((v) => v !== o.value)
                                        : [...picked, o.value]
                                      : [o.value],
                                  }))
                                }
                                className={cn(
                                  'flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[12px] transition',
                                  on
                                    ? 'border-[var(--v1)] bg-[var(--p1)] text-[#3730a3]'
                                    : 'border-[#e5e7eb] bg-white text-[#111827]',
                                )}
                              >
                                <span
                                  className={cn(
                                    'size-3.5 shrink-0 border-2',
                                    multi ? 'rounded' : 'rounded-full',
                                    on ? 'border-[var(--v1)] bg-[var(--v1)]' : 'border-[var(--v1-pale)]',
                                  )}
                                  aria-hidden
                                />
                                {o.label}
                              </button>
                            );
                          })}
                      </div>
                    ) : (
                      <input
                        value={picked[0] ?? ''}
                        onChange={(e) =>
                          setAnswers((a) => ({ ...a, [s.question]: e.target.value ? [e.target.value] : [] }))
                        }
                        placeholder="Type an answer"
                        className="w-full rounded-lg border border-[#e5e7eb] bg-white px-2.5 py-1.5 text-[12px]"
                      />
                    )}
                  </li>
                );
              })}
          </ol>
          <div className="flex gap-2 px-4 pb-4">
            <button
              type="button"
              disabled={at === 0}
              onClick={() => setPage(at - 1)}
              className="grid h-9 w-10 place-items-center rounded-xl border border-[#e5e7eb] bg-white text-[#374151] disabled:opacity-40"
              aria-label="Back"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              disabled={at >= pages.length - 1}
              onClick={() => setPage(at + 1)}
              className="flex h-9 flex-1 items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-[var(--v1)] to-[var(--v2)] text-[12.5px] font-semibold text-white disabled:opacity-60"
            >
              {at >= pages.length - 1 ? 'Last page' : 'Next'} <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      </div>
      <details className="mt-3 text-[12px] text-fg-3">
        <summary className="cursor-pointer">Why each question shows or hides</summary>
        <ul className="mt-1 grid gap-0.5">
          {steps.map((s) => (
            <li key={s.question}>
              <span className="font-mono">{s.question}</span>: {REASON[s.reason]}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

function ToolBtn({
  label,
  onClick,
  icon: Icon,
  disabled,
  danger,
}: {
  label: string;
  onClick: () => void;
  icon: typeof ArrowUp;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'grid size-8 place-items-center rounded-lg text-fg-3 transition hover:bg-surface-2 disabled:opacity-30',
        danger ? 'hover:text-danger' : 'hover:text-fg',
      )}
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
}

function Stat({ children, tone }: { children: React.ReactNode; tone?: 'accent' | 'danger' | 'teal' }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5',
        tone === 'accent'
          ? 'bg-accent-soft text-accent'
          : tone === 'danger'
            ? 'bg-danger-soft text-danger'
            : tone === 'teal'
              ? 'bg-teal-soft text-teal'
              : 'bg-surface-2 text-fg-2',
      )}
    >
      {children}
    </span>
  );
}

function Tag({ children, tone }: { children: React.ReactNode; tone: 'accent' | 'teal' }) {
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-[11px] font-semibold',
        tone === 'accent' ? 'bg-accent-soft text-accent' : 'bg-teal-soft text-teal',
      )}
    >
      {children}
    </span>
  );
}
