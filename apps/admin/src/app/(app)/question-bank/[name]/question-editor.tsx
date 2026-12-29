'use client';

import { useEffect, useMemo, useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ClipboardPaste,
  GitBranch,
  Languages,
  ListChecks,
  PenLine,
  Plus,
  Save,
  Settings2,
  ShieldCheck,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { optionsSaveAction, questionSaveAction } from '@/app/panel-actions';
import { fmt as fmtCount, input } from '@/components/ui';
import { cn } from '@/lib/cn';
import { questionPreviewAction } from '../actions';
import { KINDS, hasChoices, isTeen, kindOf, natural, segmentName, segmentTone, typeMeta } from '../bank-meta';
import { TranslationEditor } from './translation-editor';
import { BigOptionList } from './big-option-list';
import { MadpSpin } from '@/components/madp-logo';

export interface QuestionData {
  name: string;
  label: string;
  type: string;
  category: string[];
  parent?: string;
  description?: string;
  adminLabel?: string;
  topic?: string;
  answeredBy?: 'teen' | 'parent' | 'both';
  isRequired?: boolean;
  isEditable?: boolean;
  hasOthers?: boolean;
  hasNone?: boolean;
  hasSkip?: boolean;
  isMoney?: boolean;
  translations?: Record<string, { label?: string; description?: string }>;
  options: {
    value: string;
    label: string;
    translations?: Record<string, string>;
    isExclusive?: boolean;
    parentValue?: string[];
    countries?: string[];
  }[];
  profiles: { slug: string; category: string }[];
  /** Set when the list is too long to send whole (a city list); `options` then holds only the first few. */
  optionsTotal?: number;
}

type Opt = {
  key: number;
  value: string;
  label: string;
  isExclusive: boolean;
  parentValue: string[];
  countries: string;
};
type Flag = 'isRequired' | 'isEditable' | 'hasOthers' | 'hasNone' | 'hasSkip' | 'isMoney';

const FLAGS: [Flag, string, string][] = [
  ['isRequired', 'Required', 'Members must answer before moving on.'],
  ['isEditable', 'Member can change it later', 'The answer can be edited in the member’s profile.'],
  ['hasOthers', 'Add “Other”', 'Adds an “Other” choice with a text box.'],
  ['hasNone', 'Add “None of these”', 'Adds a choice that clears the others.'],
  ['hasSkip', 'Allow skip', 'Shows a “Skip” link.'],
  ['isMoney', 'Money question', 'Answers are amounts and are shown with currency.'],
];
/** The answer types offered, grouped under the friendly names. The panel's own words stay the saved value. */
const TYPE_CHOICES: [string, string][] = [
  ['radio', 'Pick one (buttons)'],
  ['select', 'Pick one (dropdown)'],
  ['checkbox', 'Pick many (tick boxes)'],
  ['multiselect', 'Pick many (dropdown)'],
  ['text', 'Short written answer'],
  ['textarea', 'Long written answer'],
  ['number', 'Number'],
  ['slider', 'Slider'],
  ['date', 'Date'],
  ['grid', 'Grid'],
];
const BASE_SEGMENTS = ['b2c', 'b2b', 'minor', 'b2c-minor'];
const SUBJECTS = ['tobacco', 'nicotine', 'alcohol', 'health', 'cosmetic', 'vehicle'];
const STEPS: [string, string, LucideIcon, string, string][] = [
  ['wording', 'Wording', PenLine, 'var(--v1-soft)', 'var(--v1)'],
  ['answers', 'Answers', ListChecks, '#34d399', '#059669'],
  ['rules', 'Who & when', GitBranch, '#fbbf24', '#f97316'],
  ['translations', 'Translations', Languages, 'var(--v3-soft)', 'var(--v3-ink)'],
];

let nextKey = 1;
const toOpts = (o: QuestionData['options']): Opt[] =>
  o.map((x) => ({
    key: nextKey++,
    value: x.value,
    label: x.label,
    isExclusive: Boolean(x.isExclusive),
    parentValue: x.parentValue ?? [],
    countries: (x.countries ?? []).join(', '),
  }));
const fromOpts = (o: Opt[]) =>
  o
    .filter((x) => x.value.trim())
    .map((x) => {
      const countries = x.countries
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
      return {
        value: x.value.trim(),
        label: x.label.trim() || x.value.trim(),
        isExclusive: x.isExclusive,
        parentValue: x.parentValue,
        ...(countries.length ? { countries } : {}),
      };
    });
/** The old one-line-per-option format, kept for pasting many at once: value | label | exclusive | parents | countries */
const toLines = (o: Opt[]) =>
  o
    .map((x) =>
      [x.value, x.label, x.isExclusive ? 'exclusive' : '', x.parentValue.join(','), x.countries]
        .join(' | ')
        .replace(/( \| )+$/, ''),
    )
    .join('\n');
const fromLines = (s: string): Opt[] =>
  s
    .split('\n')
    .map((l) => l.split('|').map((x) => x.trim()))
    .filter((p) => p[0])
    .map(([value, label, ex, parents, countries]) => ({
      key: nextKey++,
      value: value!,
      label: label || value!,
      isExclusive: ex === 'exclusive',
      parentValue: parents
        ? parents
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean)
        : [],
      countries: countries ?? '',
    }));

export function QuestionEditor({
  question,
  others,
}: {
  question: QuestionData | null;
  /** Every other question on the brand (key and wording), for the parent picker. */
  others: { name: string; label: string }[];
}) {
  const router = useRouter();
  const isNew = !question;
  const [pending, start] = useTransition();
  const [step, setStep] = useState('wording');
  const [name, setName] = useState('');
  const [label, setLabel] = useState(question?.label ?? '');
  const [type, setType] = useState(question?.type ?? 'radio');
  const [category, setCategory] = useState<string[]>(question?.category ?? ['b2c']);
  const [parent, setParent] = useState(question?.parent ?? '');
  const [adminLabel, setAdminLabel] = useState(question?.adminLabel ?? '');
  const [description, setDescription] = useState(question?.description ?? '');
  const [topic, setTopic] = useState(question?.topic ?? '');
  const [answeredBy, setAnsweredBy] = useState<string>(question?.answeredBy ?? '');
  const [flags, setFlags] = useState<Record<Flag, boolean>>(
    () =>
      Object.fromEntries(
        FLAGS.map(([k]) => [
          k,
          question
            ? Boolean(question[k] ?? (k === 'isRequired' || k === 'isEditable'))
            : k === 'isRequired' || k === 'isEditable',
        ]),
      ) as Record<Flag, boolean>,
  );
  const [opts, setOpts] = useState<Opt[]>(() => toOpts(question?.options ?? []));
  const [savedOpts, setSavedOpts] = useState(() => JSON.stringify(fromOpts(toOpts(question?.options ?? []))));
  const [reason, setReason] = useState('');
  const [newSegment, setNewSegment] = useState('');
  const [parentOptions, setParentOptions] = useState<{ value: string; label: string }[] | null>(null);
  const [parentSearch, setParentSearch] = useState('');
  const [paste, setPaste] = useState<string | null>(null);

  const descriptionIsCode = /^\s*[{[]/.test(description);
  const parentLabel = others.find((o) => o.name === parent)?.label ?? null;
  const teen = category.some(isTeen);
  const choices = hasChoices(type);
  const optsChanged = JSON.stringify(fromOpts(opts)) !== savedOpts;

  // The parent's own answers, so an option can be tied to them ("show this option only if they picked …").
  useEffect(() => {
    setParentOptions(null);
    if (!parent || !parentLabel) return;
    let live = true;
    void questionPreviewAction(parent).then((r) => {
      if (live && r.ok) setParentOptions(r.data.options.map((o) => ({ value: o.value, label: o.label })));
    });
    return () => {
      live = false;
    };
  }, [parent, parentLabel]);

  const parentMatches = useMemo(() => {
    const w = parentSearch.toLowerCase().trim();
    if (!w) return [];
    return others
      .filter((o) => o.name !== question?.name && `${o.name} ${o.label}`.toLowerCase().includes(w))
      .sort((a, b) => natural(a.name, b.name))
      .slice(0, 8);
  }, [others, parentSearch, question?.name]);

  const segmentList = [...new Set([...BASE_SEGMENTS, ...category])];
  const toggleSegment = (c: string) =>
    setCategory((list) => (list.includes(c) ? list.filter((x) => x !== c) : [...list, c]));
  const patchOpt = (key: number, patch: Partial<Opt>) =>
    setOpts((list) => list.map((o) => (o.key === key ? { ...o, ...patch } : o)));
  const moveOpt = (i: number, d: -1 | 1) =>
    setOpts((list) => {
      const j = i + d;
      if (j < 0 || j >= list.length) return list;
      const copy = [...list];
      [copy[i], copy[j]] = [copy[j]!, copy[i]!];
      return copy;
    });

  const problems = [
    !label.trim() ? 'Write the question’s wording.' : null,
    !category.length ? 'Pick at least one segment.' : null,
    isNew && !/^[a-z0-9][a-z0-9_.-]{0,79}$/.test(name.trim().toLowerCase())
      ? 'Give it a key: lower-case letters, numbers, dot, dash or underscore.'
      : null,
    teen && SUBJECTS.includes(topic)
      ? `Teens can’t be asked ${topic} questions. Remove the teen segment or the subject.`
      : null,
  ].filter(Boolean) as string[];

  const save = () =>
    start(async () => {
      const key = isNew ? name.trim().toLowerCase() : question.name;
      const patch: Record<string, unknown> = {
        label: label.trim(),
        type,
        category,
        parent,
        adminLabel,
        description,
        ...(topic ? { topic } : {}),
        ...(answeredBy ? { answeredBy } : {}),
        ...flags,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      };
      const r = await questionSaveAction(key, patch, isNew);
      if (!r.ok) return void toast.error(r.error);
      if (!isNew && choices && optsChanged && !question.optionsTotal) {
        const o = await optionsSaveAction(key, fromOpts(opts), reason.trim() || undefined);
        if (!o.ok) return void toast.error(`Question saved, options not saved: ${o.error}`);
        setSavedOpts(JSON.stringify(fromOpts(opts)));
        toast.success(`Saved. Options: ${o.data.added} added, ${o.data.retired} retired.`);
      } else toast.success(isNew ? 'Question created. Now add its answers.' : 'Saved');
      setReason('');
      if (isNew) router.push(`/question-bank/${key}`);
      else router.refresh();
    });

  const visibleSteps = STEPS.filter(([k]) => !(isNew && k === 'translations'));

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="grid min-w-0 gap-4">
        {/* Steps */}
        <nav className="flex flex-wrap gap-2" aria-label="Edit steps">
          {visibleSteps.map(([k, text, Icon, from, to], i) => (
            <button
              key={k}
              type="button"
              onClick={() => setStep(k)}
              aria-current={step === k ? 'step' : undefined}
              className={cn(
                'inline-flex items-center gap-2 rounded-2xl border bg-surface px-3.5 py-2 text-[13px] font-semibold shadow-soft transition hover:-translate-y-0.5',
                step === k
                  ? 'border-transparent text-fg ring-2 ring-accent/40'
                  : 'border-border/80 text-fg-2',
              )}
            >
              <span
                className="grid size-7 place-items-center rounded-lg text-white"
                style={{ backgroundImage: `linear-gradient(135deg, ${from}, ${to})` }}
              >
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="text-fg-3">{i + 1}.</span> {text}
            </button>
          ))}
        </nav>

        {step === 'wording' ? (
          <Panel title="What do you want to ask?" hint="Write it the way a member would read it.">
            {isNew ? (
              <Field label="Key" hint="A short name, lower case. It never changes once members answer.">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. car-brand"
                  className={`${input} font-mono`}
                />
              </Field>
            ) : null}
            <Field label="Question">
              <textarea
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                rows={2}
                maxLength={500}
                placeholder="e.g. Which car brands do you own?"
                className={`${input} text-[15px]`}
              />
            </Field>
            <Field label="How do members answer?">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {[
                  ...new Map([
                    ...TYPE_CHOICES,
                    ...(TYPE_CHOICES.some(([t]) => t === type) ? [] : [[type, type] as [string, string]]),
                  ]),
                ].map(([t, text]) => {
                  const m = typeMeta(t);
                  const on = type === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setType(t)}
                      aria-pressed={on}
                      className={cn(
                        'flex flex-col items-start gap-1.5 rounded-xl border p-2.5 text-left text-[12px] font-medium transition hover:-translate-y-0.5',
                        on
                          ? 'border-transparent bg-accent-soft text-fg ring-2 ring-accent/50'
                          : 'border-border text-fg-2',
                      )}
                    >
                      <span
                        className="grid size-7 place-items-center rounded-lg text-white"
                        style={{ backgroundImage: `linear-gradient(135deg, ${m.from}, ${m.to})` }}
                      >
                        <m.icon className="size-4" aria-hidden />
                      </span>
                      {text}
                    </button>
                  );
                })}
              </div>
            </Field>
            <Field
              label="Short name for reports"
              hint="Optional. Shown to admins instead of the full wording."
            >
              <input value={adminLabel} onChange={(e) => setAdminLabel(e.target.value)} className={input} />
            </Field>
            <div className="grid gap-2 sm:grid-cols-2">
              {FLAGS.map(([k, text, why]) => (
                <Toggle
                  key={k}
                  on={flags[k]}
                  label={text}
                  hint={why}
                  onChange={(v) => setFlags((f) => ({ ...f, [k]: v }))}
                />
              ))}
            </div>
            <details className="group rounded-xl border border-border bg-surface-2/50 px-4 py-3">
              <summary className="flex cursor-pointer list-none items-center gap-2 text-[13px] font-semibold text-fg-2">
                <Settings2 className="size-4" aria-hidden /> Technical details
                <ChevronDown className="ml-auto size-4 transition group-open:rotate-180" aria-hidden />
              </summary>
              <p className="mt-2 text-[12px] text-fg-3">
                {descriptionIsCode
                  ? 'This holds settings the panel’s form reads. Change it only if a developer asked you to.'
                  : 'Help text shown under the question.'}
              </p>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={4}
                className={cn(input, 'mt-2', descriptionIsCode && 'font-mono text-[11.5px]')}
              />
            </details>
          </Panel>
        ) : null}

        {step === 'answers' ? (
          <Panel
            title={choices ? 'The answers members pick from' : 'Answers'}
            hint={
              choices
                ? 'Change the order with the arrows. Removed answers are retired, not deleted, so old answers keep their meaning.'
                : 'Members type their answer, so there is nothing to set up here.'
            }
          >
            {isNew ? (
              <p className="rounded-xl bg-accent-soft px-4 py-3 text-[13px] text-fg">
                Save the question first, then add its answers here.
              </p>
            ) : !choices ? (
              <p className="rounded-xl bg-surface-2 px-4 py-3 text-[13px] text-fg-2">
                {typeMeta(type).label}: no list of answers needed.
              </p>
            ) : question?.optionsTotal ? (
              <BigOptionList name={question.name} total={question.optionsTotal} />
            ) : paste !== null ? (
              <div className="grid gap-2">
                <p className="text-[12px] text-fg-3">
                  One answer per line: value | label | exclusive | parent answers | countries. Only value is
                  needed.
                </p>
                <textarea
                  value={paste}
                  onChange={(e) => setPaste(e.target.value)}
                  rows={12}
                  className={`${input} font-mono text-[12px]`}
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="btn-shine inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[var(--v1-ink)] to-[var(--v2)] px-3.5 py-2 text-sm font-medium text-white"
                    onClick={() => {
                      setOpts(fromLines(paste));
                      setPaste(null);
                    }}
                  >
                    <Check className="size-4" aria-hidden /> Use these answers
                  </button>
                  <button
                    type="button"
                    className="rounded-xl px-3 py-2 text-sm text-fg-2 hover:bg-surface-2"
                    onClick={() => setPaste(null)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid gap-2">
                {opts.length === 0 ? (
                  <p className="rounded-xl bg-danger-soft px-4 py-3 text-[13px] text-danger">
                    No answers yet, so members cannot answer this question.
                  </p>
                ) : null}
                {opts.map((o, i) => (
                  <div
                    key={o.key}
                    className="rise grid gap-2 rounded-xl border border-border bg-surface p-3 shadow-soft"
                    style={{ animationDelay: `${Math.min(i, 10) * 20}ms` }}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-2 text-[12px] font-bold text-fg-3">
                        {i + 1}
                      </span>
                      <input
                        value={o.label}
                        onChange={(e) =>
                          patchOpt(o.key, {
                            label: e.target.value,
                            // A new answer's value follows its label until it is saved once.
                            ...(o.value === '' || o.value === o.label ? { value: e.target.value } : {}),
                          })
                        }
                        placeholder="What the member sees"
                        aria-label={`Answer ${i + 1} label`}
                        className={cn(input, 'min-w-40 flex-1')}
                      />
                      <input
                        value={o.value}
                        onChange={(e) => patchOpt(o.key, { value: e.target.value })}
                        placeholder="Saved value"
                        aria-label={`Answer ${i + 1} saved value`}
                        className={cn(input, 'w-32 font-mono text-[12px]')}
                      />
                      <div className="flex">
                        <IconBtn
                          label="Move up"
                          onClick={() => moveOpt(i, -1)}
                          disabled={i === 0}
                          icon={ArrowUp}
                        />
                        <IconBtn
                          label="Move down"
                          onClick={() => moveOpt(i, 1)}
                          disabled={i === opts.length - 1}
                          icon={ArrowDown}
                        />
                        <IconBtn
                          label="Remove"
                          onClick={() => setOpts((l) => l.filter((x) => x.key !== o.key))}
                          icon={Trash2}
                          danger
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pl-9 text-[12px]">
                      <label className="inline-flex items-center gap-1.5 text-fg-2">
                        <input
                          type="checkbox"
                          checked={o.isExclusive}
                          onChange={(e) => patchOpt(o.key, { isExclusive: e.target.checked })}
                        />
                        Clears the others (like “None”)
                      </label>
                      {parentOptions?.length ? (
                        <ParentPicker
                          options={parentOptions}
                          picked={o.parentValue}
                          onChange={(parentValue) => patchOpt(o.key, { parentValue })}
                        />
                      ) : o.parentValue.length ? (
                        <span className="text-fg-3">
                          Shown if the parent answer is {o.parentValue.join(', ')}
                        </span>
                      ) : null}
                      <input
                        value={o.countries}
                        onChange={(e) => patchOpt(o.key, { countries: e.target.value })}
                        placeholder="Countries, e.g. IN, US (blank = all)"
                        aria-label={`Answer ${i + 1} countries`}
                        className="ml-auto w-56 rounded-lg border border-border bg-surface px-2 py-1 text-[12px]"
                      />
                    </div>
                  </div>
                ))}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setOpts((l) => [
                        ...l,
                        {
                          key: nextKey++,
                          value: '',
                          label: '',
                          isExclusive: false,
                          parentValue: [],
                          countries: '',
                        },
                      ])
                    }
                    className="inline-flex items-center gap-2 rounded-xl border-2 border-dashed border-accent/40 px-4 py-2 text-[13px] font-semibold text-accent transition hover:-translate-y-0.5 hover:bg-accent-soft"
                  >
                    <Plus className="size-4" aria-hidden /> Add answer
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaste(toLines(opts))}
                    className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-medium text-fg-2 hover:bg-surface-2"
                  >
                    <ClipboardPaste className="size-4" aria-hidden /> Paste many at once
                  </button>
                </div>
              </div>
            )}
          </Panel>
        ) : null}

        {step === 'rules' ? (
          <Panel title="Who gets it, and when" hint="Build the rule as a sentence.">
            <Field label="Who is asked">
              <div className="flex flex-wrap gap-1.5">
                {segmentList.map((c) => {
                  const on = category.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleSegment(c)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-semibold ring-1 transition hover:-translate-y-px',
                        on ? segmentTone(c) : 'bg-surface text-fg-3 ring-border',
                      )}
                    >
                      {on ? (
                        <Check className="size-3.5" aria-hidden />
                      ) : (
                        <Plus className="size-3.5" aria-hidden />
                      )}
                      {segmentName(c)}
                      <span className="font-mono text-[10.5px] opacity-60">{c}</span>
                    </button>
                  );
                })}
                <form
                  className="inline-flex"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const c = newSegment.trim().toLowerCase();
                    if (/^[a-z0-9_-]{1,40}$/.test(c) && !category.includes(c)) setCategory((l) => [...l, c]);
                    setNewSegment('');
                  }}
                >
                  <input
                    value={newSegment}
                    onChange={(e) => setNewSegment(e.target.value)}
                    placeholder="Other segment code"
                    aria-label="Add another segment"
                    className="w-40 rounded-full border border-dashed border-border bg-surface px-3 py-1 text-[12px]"
                  />
                </form>
              </div>
            </Field>

            <div className="rounded-2xl border border-border bg-gradient-to-br from-[#fffbeb] to-[#fff7ed] p-4 text-[14px] text-[#78350f]">
              <p className="flex flex-wrap items-center gap-2 font-medium">
                <GitBranch className="size-4" aria-hidden />
                {parent ? (
                  <>
                    Show this question only after
                    <span className="rounded-lg bg-white px-2 py-0.5 font-semibold text-[#92400e] shadow-sm">
                      {parentLabel ?? `${parent} (missing)`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setParent('')}
                      className="text-[12px] font-semibold underline underline-offset-2"
                    >
                      Always show instead
                    </button>
                  </>
                ) : (
                  'Show this question to everyone in the segments above.'
                )}
              </p>
              {parent && !parentLabel ? (
                <p className="mt-1 text-[12.5px] font-semibold text-danger">
                  “{parent}” is not a question on this brand, so this question never shows. Pick a real one.
                </p>
              ) : null}
              {parent && choices && parentOptions?.length ? (
                <p className="mt-1 text-[12.5px]">
                  Tie single answers to the parent’s answers on the Answers step.
                </p>
              ) : null}
              <div className="relative mt-3">
                <input
                  value={parentSearch}
                  onChange={(e) => setParentSearch(e.target.value)}
                  placeholder={
                    parent
                      ? 'Pick a different parent question'
                      : 'Only after another question? Search it here'
                  }
                  aria-label="Search a parent question"
                  className="w-full rounded-xl border border-[#fcd34d] bg-white px-3 py-2 text-[13px] text-fg outline-none focus:ring-4 focus:ring-[#fde68a]"
                />
                {parentMatches.length ? (
                  <ul className="pop-in absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-xl border border-border bg-surface shadow-2xl">
                    {parentMatches.map((o) => (
                      <li key={o.name}>
                        <button
                          type="button"
                          onClick={() => {
                            setParent(o.name);
                            setParentSearch('');
                          }}
                          className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-fg hover:bg-surface-2"
                        >
                          <span className="min-w-0 flex-1 truncate">{o.label || o.name}</span>
                          <span className="font-mono text-[11px] text-fg-3">{o.name}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Subject"
                hint="Teens are never asked tobacco, nicotine, alcohol, health, cosmetic or vehicle questions."
              >
                <select value={topic} onChange={(e) => setTopic(e.target.value)} className={input}>
                  <option value="">None of these</option>
                  {[...new Set([...SUBJECTS, ...(topic ? [topic] : [])])].map((t) => (
                    <option key={t} value={t}>
                      {t.charAt(0).toUpperCase() + t.slice(1)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="On the Teen panel, who answers?">
                <div className="flex flex-wrap items-start gap-1.5 self-start">
                  {[
                    ['', 'Not set'],
                    ['teen', 'Teen'],
                    ['parent', 'Parent'],
                    ['both', 'Both'],
                  ].map(([v, t]) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={answeredBy === v}
                      onClick={() => setAnsweredBy(v!)}
                      className={cn(
                        'rounded-full px-3 py-1.5 text-[12.5px] font-semibold ring-1 transition',
                        answeredBy === v
                          ? 'bg-accent text-white ring-accent'
                          : 'bg-surface text-fg-2 ring-border',
                      )}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </Field>
            </div>
            {teen ? (
              <p className="flex items-center gap-2 rounded-xl bg-[var(--p3)] px-4 py-2.5 text-[12.5px] text-[#9d174d]">
                <ShieldCheck className="size-4 shrink-0" aria-hidden /> Teens see this question. The server
                checks the teen safety rules again when you save.
              </p>
            ) : null}
          </Panel>
        ) : null}

        {step === 'translations' && question ? (
          <TranslationEditor key={question.name} question={question} />
        ) : null}

        {step !== 'translations' ? (
          <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface/95 p-3 shadow-lift backdrop-blur">
            {problems.length ? (
              <p className="min-w-0 flex-1 text-[12.5px] font-medium text-danger">{problems[0]}</p>
            ) : (
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Why the change? (optional, kept in the audit log)"
                aria-label="Reason"
                className="min-w-48 flex-1 rounded-xl border border-border bg-surface px-3 py-2 text-[13px]"
              />
            )}
            {optsChanged && !isNew ? (
              <span className="rounded-full bg-warn-soft px-2 py-0.5 text-[11.5px] font-semibold text-warn">
                Answers changed
              </span>
            ) : null}
            <button
              type="button"
              onClick={save}
              disabled={pending || problems.length > 0}
              className="btn-shine inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[var(--v1-ink)] to-[var(--v2)] px-4 py-2 text-sm font-semibold text-white shadow-[0_6px_16px_-8px_rgba(99,102,241,0.8)] transition hover:-translate-y-px disabled:opacity-50"
            >
              {pending ? (
                <MadpSpin className="size-4" />
              ) : (
                <Save className="size-4" aria-hidden />
              )}
              {isNew ? 'Create question' : 'Save changes'}
            </button>
          </div>
        ) : null}
      </div>

      {/* Live phone preview */}
      <aside className="xl:sticky xl:top-4 xl:self-start">
        <p className="mb-2 text-center text-[11.5px] font-semibold uppercase tracking-wide text-fg-3">
          Live preview
        </p>
        <div className="mx-auto w-full max-w-[300px] rounded-[2rem] border-[6px] border-[#1f2937] bg-[#1f2937] shadow-2xl">
          <div className="mx-auto mb-1 h-1.5 w-16 rounded-full bg-[#4b5563]" aria-hidden />
          <div className="min-h-[380px] rounded-[1.5rem] bg-gradient-to-b from-[#f8fafc] to-white p-4">
            {parent ? (
              <p className="mb-2 rounded-lg bg-[#fffbeb] px-2 py-1 text-[10.5px] text-[#92400e]">
                Shows after: {parentLabel ?? parent}
              </p>
            ) : null}
            <p className="mb-3 text-[14px] font-semibold leading-snug text-[#111827]">
              {label || 'Your question appears here'}
              {flags.isRequired ? <span className="text-[#e11d48]"> *</span> : null}
            </p>
            {choices ? (
              <ul className="grid gap-1.5">
                {[
                  ...opts
                    .filter((o) => o.label || o.value)
                    .slice(0, 10)
                    .map((o) => ({ k: o.key, t: o.label || o.value })),
                  ...(flags.hasOthers ? [{ k: -1, t: 'Other' }] : []),
                  ...(flags.hasNone ? [{ k: -2, t: 'None of these' }] : []),
                ].map((o) => (
                  <li
                    key={o.k}
                    className="flex items-center gap-2 rounded-xl border border-[#e5e7eb] bg-white px-3 py-2 text-[12.5px] text-[#111827] shadow-sm"
                  >
                    <span
                      className={cn(
                        'size-4 shrink-0 border-2 border-[var(--v1-pale)]',
                        kindOf(type) === 'multi' ? 'rounded' : 'rounded-full',
                      )}
                      aria-hidden
                    />
                    <span className="truncate">{o.t}</span>
                  </li>
                ))}
                {opts.length > 10 ? (
                  <li className="text-center text-[11px] text-[#6b7280]">and {fmtCount((question?.optionsTotal ?? opts.length) - 10)} more</li>
                ) : null}
                {!opts.length && !flags.hasOthers && !flags.hasNone ? (
                  <li className="rounded-xl bg-[#fff1f2] px-3 py-2 text-[12px] text-[#be123c]">
                    No answers yet
                  </li>
                ) : null}
              </ul>
            ) : (
              <div className="rounded-xl border border-[#e5e7eb] bg-white px-3 py-6 text-[12px] text-[#9ca3af]">
                {kindOf(type) === 'date'
                  ? 'DD / MM / YYYY'
                  : kindOf(type) === 'number'
                    ? '0'
                    : 'Type your answer'}
              </div>
            )}
            <div className="mt-4 flex items-center gap-2">
              {flags.hasSkip ? <span className="text-[12px] text-[#6b7280] underline">Skip</span> : null}
              <div className="h-9 flex-1 rounded-xl bg-gradient-to-r from-[var(--v1)] to-[var(--v2)] text-center text-[12.5px] font-semibold leading-9 text-white">
                Next
              </div>
            </div>
          </div>
        </div>
        <div className="mx-auto mt-3 flex max-w-[300px] flex-wrap justify-center gap-1">
          {category.map((c) => (
            <span
              key={c}
              className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1', segmentTone(c))}
            >
              {segmentName(c)}
            </span>
          ))}
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-fg-3">
            {KINDS.find((k) => k.kind === kindOf(type))?.label}
          </span>
        </div>
      </aside>
    </div>
  );
}

function Panel({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rise grid gap-4 rounded-2xl border border-border/80 bg-surface p-5 shadow-soft">
      <header>
        <h2 className="text-[16px] font-semibold text-fg">{title}</h2>
        {hint ? <p className="text-[12.5px] text-fg-3">{hint}</p> : null}
      </header>
      {children}
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5 text-[13px]">
      <span className="font-semibold text-fg">{label}</span>
      {hint ? <span className="-mt-1 text-[12px] text-fg-3">{hint}</span> : null}
      {children}
    </div>
  );
}

function Toggle({
  on,
  label,
  hint,
  onChange,
}: {
  on: boolean;
  label: string;
  hint: string;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={cn(
        'flex items-start gap-3 rounded-xl border p-3 text-left transition hover:-translate-y-0.5',
        on ? 'border-accent/40 bg-accent-soft' : 'border-border bg-surface',
      )}
    >
      <span
        className={cn(
          'mt-0.5 flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition',
          on ? 'bg-gradient-to-r from-[var(--v1)] to-[var(--v2)]' : 'bg-surface-2 ring-1 ring-border',
        )}
        aria-hidden
      >
        <span className={cn('size-4 rounded-full bg-white shadow transition', on && 'translate-x-4')} />
      </span>
      <span>
        <span className="block text-[13px] font-semibold text-fg">{label}</span>
        <span className="block text-[11.5px] text-fg-3">{hint}</span>
      </span>
    </button>
  );
}

function IconBtn({
  label,
  onClick,
  icon: Icon,
  disabled,
  danger,
}: {
  label: string;
  onClick: () => void;
  icon: LucideIcon;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={cn(
        'grid size-8 place-items-center rounded-lg text-fg-3 transition hover:bg-surface-2 disabled:opacity-30',
        danger ? 'hover:text-danger' : 'hover:text-fg',
      )}
    >
      <Icon className="size-4" />
    </button>
  );
}

/** The parent answers an option is tied to: the picked ones as chips, and the full list only when asked for. */
function ParentPicker({
  options,
  picked,
  onChange,
}: {
  options: { value: string; label: string }[];
  picked: string[];
  onChange: (v: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const label = (v: string) => options.find((o) => o.value === v)?.label ?? v;
  return (
    <span className="flex flex-wrap items-center gap-1">
      <span className="text-fg-3">
        {picked.length ? 'Shown only if they picked' : 'Shown whatever they picked before'}
      </span>
      {picked.map((v) => (
        <span key={v} className="rounded-full bg-accent px-2 py-0.5 font-semibold text-white">
          {label(v)}
        </span>
      ))}
      <button
        type="button"
        onClick={() => setOpen((x) => !x)}
        aria-expanded={open}
        className="rounded-full px-2 py-0.5 font-semibold text-accent ring-1 ring-accent/40 hover:bg-accent-soft"
      >
        {open ? 'Done' : picked.length ? 'Change' : 'Limit it'}
      </button>
      {open ? (
        <span className="pop-in mt-1 flex w-full flex-wrap gap-1 rounded-xl bg-surface-2 p-2">
          {options.map((p) => {
            const on = picked.includes(p.value);
            return (
              <button
                key={p.value}
                type="button"
                aria-pressed={on}
                onClick={() => onChange(on ? picked.filter((v) => v !== p.value) : [...picked, p.value])}
                className={cn(
                  'rounded-full px-2 py-0.5 font-semibold ring-1 transition',
                  on ? 'bg-accent text-white ring-accent' : 'bg-surface text-fg-2 ring-border',
                )}
              >
                {p.label}
              </button>
            );
          })}
        </span>
      ) : null}
    </span>
  );
}
