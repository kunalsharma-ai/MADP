'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  HelpCircle,
  Plus,
  Search,
  SkipForward,
  Sparkles,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import { unwrap } from '@/lib/result';
import { Badge, PanelChip, btn, fmt } from '@/components/ui';
import type { PanelCode } from '@madp/contracts';
import { typeMeta } from '../question-bank/bank-meta';
import { decide } from './actions';
import { autoMap, isOpen, mismatches, scoreTone, STATUS_LABEL, type WbAttribute, type WbItem } from './model';

export function undoToast(item: WbItem, text: string) {
  toast.success(text, {
    action: {
      label: 'Undo',
      onClick: () =>
        void unwrap(decide(item.id, 'reopen'))
          .then(() => toast.success('Put back in the queue'))
          .catch((e: Error) => toast.error(e.message)),
    },
  });
}

/** Search box over the common questions, with "make a new one" at the end. */
export function CommonPicker({
  attributes,
  value,
  onPick,
  onNew,
  disabled,
}: {
  attributes: WbAttribute[];
  value: string;
  onPick: (key: string) => void;
  onNew?: () => void;
  disabled?: boolean;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const cur = attributes.find((a) => a.key === value);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return attributes
      .filter(
        (a) =>
          !t ||
          a.label.toLowerCase().includes(t) ||
          a.key.includes(t) ||
          a.description.toLowerCase().includes(t),
      )
      .slice(0, 40);
  }, [attributes, q]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-left text-[13px] shadow-soft transition hover:border-accent/50 disabled:opacity-60"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <Search className="size-3.5 shrink-0 text-fg-3" aria-hidden />
        {cur ? (
          <span className="min-w-0 flex-1 truncate">
            <span className="font-semibold text-fg">{cur.label}</span>{' '}
            <span className="font-mono text-[11px] text-fg-3">{cur.key}</span>
          </span>
        ) : (
          <span className="flex-1 text-fg-3">Choose the common question…</span>
        )}
      </button>
      {open ? (
        <div className="pop-in absolute z-30 mt-1 w-full min-w-[260px] rounded-xl border border-border bg-surface p-1.5 shadow-xl">
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Type to search, e.g. car, income, gender"
            className="mb-1 w-full rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-[13px]"
          />
          <ul role="listbox" className="max-h-64 overflow-y-auto">
            {list.map((a) => (
              <li key={a.key}>
                <button
                  type="button"
                  role="option"
                  aria-selected={a.key === value}
                  onClick={() => {
                    onPick(a.key);
                    setOpen(false);
                  }}
                  className={`flex w-full flex-col rounded-lg px-2.5 py-1.5 text-left hover:bg-surface-2 ${a.key === value ? 'bg-accent-soft' : ''}`}
                >
                  <span className="text-[13px] font-medium text-fg">{a.label}</span>
                  <span className="font-mono text-[10.5px] text-fg-3">
                    {a.key}
                    {Object.keys(a.linked).length
                      ? ` · linked in ${Object.keys(a.linked).join(', ').toUpperCase()}`
                      : ''}
                  </span>
                </button>
              </li>
            ))}
            {!list.length ? (
              <li className="px-2.5 py-2 text-[12px] text-fg-3">No common question matches.</li>
            ) : null}
          </ul>
          {onNew ? (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onNew();
              }}
              className="mt-1 flex w-full items-center gap-2 rounded-lg border border-dashed border-accent/50 px-2.5 py-1.5 text-[12.5px] font-semibold text-accent hover:bg-accent-soft"
            >
              <Plus className="size-3.5" aria-hidden /> Make a new common question
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * One panel question: its options beside the common question's values, the rule-based suggestions, and the decision
 * buttons. With `keys` on (focus mode) A approves, N parks it, X marks it not mappable and S skips.
 */
export function QuestionCard({
  item,
  attributes,
  panelName,
  onNew,
  selected,
  onSelect,
  keys,
  onSkip,
  onDecided,
  owner,
  preset,
}: {
  item: WbItem;
  /** Start with this common question picked (the parallel view's "Link" button). */
  preset?: string;
  attributes: WbAttribute[];
  panelName: (code: string) => string;
  onNew: (item: WbItem) => void;
  selected?: boolean;
  onSelect?: (on: boolean) => void;
  keys?: boolean;
  onSkip?: () => void;
  onDecided?: () => void;
  owner?: string | null;
}) {
  const open = isOpen(item.status);
  const [attr, setAttr] = useState(preset ?? item.attributeKey ?? item.suggestions[0]?.key ?? '');
  const a = attributes.find((x) => x.key === attr) ?? null;
  const known = a?.knownValues ?? [];
  const [map, setMap] = useState<Record<string, string>>(item.valueMap ?? {});
  const [touched, setTouched] = useState(Boolean(item.valueMap));
  const [pending, start] = useTransition();
  const tm = typeMeta(item.type ?? '');

  // A new common question picked: match the options again unless the person already edited them.
  useEffect(() => {
    if (!open || touched || !item.options.length) return;
    setMap(autoMap(item.options, a?.knownValues ?? []).map);
  }, [attr]); // eslint-disable-line react-hooks/exhaustive-deps

  const knownSet = new Set(known);
  const bad = open ? mismatches(map, known) : [];
  const mostlyNew = known.length > 0 && item.options.length > 0 && bad.length / item.options.length > 0.5;

  const act = (decision: 'approve' | 'reject' | 'needs_info') =>
    start(async () => {
      try {
        const clean = Object.fromEntries(Object.entries(map).filter(([, v]) => v.trim() !== ''));
        await unwrap(
          decide(
            item.id,
            decision,
            decision === 'approve' ? attr : undefined,
            decision === 'approve' && item.options.length ? clean : undefined,
          ),
        );
        undoToast(
          item,
          decision === 'approve'
            ? `Linked to ${a?.label ?? attr}`
            : decision === 'reject'
              ? 'Marked as not mappable'
              : 'Parked as needs info',
        );
        onDecided?.();
      } catch (e) {
        toast.error((e as Error).message);
      }
    });

  useEffect(() => {
    if (!keys || !open) return;
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t?.closest?.('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey)
        return;
      const k = e.key.toLowerCase();
      if (k === 'a' && attr) act('approve');
      else if (k === 'n') act('needs_info');
      else if (k === 'x') act('reject');
      else if (k === 's' || e.key === 'ArrowRight') onSkip?.();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }); // re-bound each render so the handler sees the current choice

  const undo = () =>
    start(async () => {
      try {
        await unwrap(decide(item.id, 'reopen'));
        toast.success('Put back in the queue');
      } catch (e) {
        toast.error((e as Error).message);
      }
    });

  const special = item.sensitivity === 'special_category';
  return (
    <article
      className={`rise relative overflow-hidden rounded-2xl border bg-surface shadow-soft transition ${selected ? 'border-accent ring-2 ring-accent/30' : 'border-border'}`}
    >
      <span
        className="absolute inset-y-0 left-0 w-1.5"
        style={{ background: `linear-gradient(${tm.from}, ${tm.to})` }}
        aria-hidden
      />
      <div className="flex flex-wrap items-start gap-3 p-4 pl-5">
        {onSelect && open ? (
          <input
            type="checkbox"
            checked={!!selected}
            onChange={(e) => onSelect(e.target.checked)}
            className="mt-1 size-4 accent-[var(--v1)]"
            aria-label={`Select ${item.label ?? item.sourceQuestionId}`}
          />
        ) : null}
        <span
          className="grid size-10 shrink-0 place-items-center rounded-xl text-white shadow-md"
          style={{ background: `linear-gradient(135deg, ${tm.from}, ${tm.to})` }}
          title={tm.label}
        >
          <tm.icon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] leading-snug font-semibold text-fg">
            {item.label ?? item.sourceQuestionId}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <PanelChip panel={item.panel as PanelCode} label={panelName(item.panel)} />
            <span className="font-mono text-[11px] text-fg-3">
              {item.sourceQuestionId} · v{item.version}
            </span>
            <Badge tone="neutral">{tm.label}</Badge>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${item.answers ? 'bg-[#ecfeff] text-[#0e7490]' : 'bg-surface-2 text-fg-3'}`}
              title="Answers MADP holds for this question version"
            >
              <Users className="size-3" aria-hidden /> {fmt(item.answers)} answers
            </span>
            {special ? (
              <Badge tone="danger">{item.panel === 'mho' ? 'Health, sensitive' : 'Sensitive'}</Badge>
            ) : null}
            {owner ? <Badge tone="accent">Owner: {owner}</Badge> : null}
          </div>
        </div>
        {!open ? (
          <div className="flex flex-col items-end gap-1 text-right">
            <Badge
              tone={item.status === 'approved' ? 'teal' : item.status === 'rejected' ? 'neutral' : 'warn'}
            >
              {STATUS_LABEL[item.status]}
            </Badge>
            {item.decidedBy ? (
              <span className="text-[11px] text-fg-3">
                by {item.decidedBy.name}
                {item.decidedAt
                  ? `, ${new Date(item.decidedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`
                  : ''}
              </span>
            ) : null}
            <button className={btn.ghost} onClick={undo} disabled={pending}>
              <Undo2 className="size-3.5" aria-hidden /> Undo
            </button>
          </div>
        ) : null}
      </div>

      {open ? (
        <div className="space-y-3 border-t border-border px-4 py-3 pl-5">
          {item.suggestions.length ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--v2-ink)]">
                <Sparkles className="size-3.5" aria-hidden /> Suggested
              </span>
              {item.suggestions.map((s) => {
                const sa = attributes.find((x) => x.key === s.key);
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setAttr(s.key)}
                    title={`Why: ${s.why}`}
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium ring-1 transition hover:-translate-y-px ${scoreTone(s.score)} ${attr === s.key ? 'outline-2 outline-offset-1 outline-accent' : ''}`}
                  >
                    <span className="font-bold">{s.score}%</span> {sa?.label ?? s.key}
                  </button>
                );
              })}
              <span className="text-[11px] text-fg-3">from shared words, never automatic</span>
            </div>
          ) : (
            <p className="text-[12px] text-fg-3">
              No close match among the common questions. Pick one, or make a new common question.
            </p>
          )}

          <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-center">
            <CommonPicker
              attributes={attributes}
              value={attr}
              onPick={setAttr}
              onNew={() => onNew(item)}
              disabled={pending}
            />
            {a ? (
              <span className="text-[11.5px] text-fg-3">
                Already linked:{' '}
                {Object.keys(a.linked).length
                  ? Object.entries(a.linked)
                      .map(([p, n]) => `${panelName(p)} ${n}`)
                      .join(' · ')
                  : 'none yet'}
              </span>
            ) : null}
          </div>

          {a && item.options.length ? (
            <div className="rounded-xl border border-border bg-surface-2/50 p-2.5">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px] font-semibold text-fg-2">
                <span>
                  Answer options side by side: {panelName(item.panel)} option{' '}
                  <ArrowRight className="inline size-3" aria-hidden /> shared value
                </span>
                <button
                  type="button"
                  className="text-accent hover:underline"
                  onClick={() => {
                    setTouched(false);
                    setMap(autoMap(item.options, known).map);
                  }}
                >
                  Match again
                </button>
              </div>
              <ul className="grid max-h-72 gap-1 overflow-y-auto pr-1 sm:grid-cols-2">
                {item.options.map((o) => {
                  const v = map[o.value] ?? '';
                  const ok = v && knownSet.has(v);
                  return (
                    <li
                      key={o.value}
                      className="flex min-w-0 items-center gap-1.5 rounded-lg bg-surface px-2 py-1 text-[12px]"
                    >
                      <span className="w-1/2 min-w-0 truncate text-fg" title={`${o.label} (${o.value})`}>
                        {o.label}
                      </span>
                      <ArrowRight className="size-3 shrink-0 text-fg-3" aria-hidden />
                      <input
                        list={`known-${item.id}`}
                        value={v}
                        maxLength={200}
                        onChange={(e) => {
                          setTouched(true);
                          setMap((m) => ({ ...m, [o.value]: e.target.value }));
                        }}
                        aria-label={`Shared value for ${o.label}`}
                        className="w-1/2 min-w-0 rounded-md border border-border bg-surface px-1.5 py-0.5 font-mono text-[11.5px]"
                      />
                      {ok ? (
                        <CheckCircle2
                          className="size-3.5 shrink-0 text-[#059669]"
                          aria-label="Matches a value already used"
                        />
                      ) : v ? (
                        <span
                          className="size-2 shrink-0 rounded-full bg-[#f59e0b]"
                          title="A new value for this common question"
                        />
                      ) : (
                        <span
                          className="size-2 shrink-0 rounded-full bg-[#cbd5e1]"
                          title="Left out of counts"
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
              <datalist id={`known-${item.id}`}>
                {known.map((k) => (
                  <option key={k} value={k} />
                ))}
              </datalist>
              {item.optionCount > item.options.length ? (
                <p className="mt-1 text-[11px] text-fg-3">
                  Showing {item.options.length} of {fmt(item.optionCount)} options; the rest keep their own
                  values.
                </p>
              ) : null}
              <p className="mt-1 text-[11px] text-fg-3">
                Green tick: same value as other panels. Amber dot: a new value. Leave a box empty to leave
                that option out of counts.
              </p>
            </div>
          ) : null}

          {mostlyNew ? (
            <p className="flex items-start gap-2 rounded-xl bg-warn-soft px-3 py-2 text-[12.5px] text-[#b45309]">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              {bad.length} of {item.options.length} options do not match any value of “{a?.label}”. These may
              be different questions. Check before approving.
            </p>
          ) : null}

          {a ? (
            <p className="rounded-xl bg-teal-soft px-3 py-2 text-[12.5px] text-[#0f766e]">
              Approving adds <b>{fmt(item.answers)}</b> {panelName(item.panel)} answers to “{a.label}” in
              audience counts.
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-1.5">
            <button className={btn.primary} disabled={!attr || pending} onClick={() => act('approve')}>
              <Check className="size-4" aria-hidden /> Approve{' '}
              {keys ? <kbd className="ml-1 rounded bg-white/25 px-1 text-[10px]">A</kbd> : null}
            </button>
            <button
              className={btn.secondary}
              disabled={pending}
              onClick={() => act('needs_info')}
              title="Park it until someone can check"
            >
              <HelpCircle className="size-4" aria-hidden /> Needs info {keys ? <Kbd k="N" /> : null}
            </button>
            <button
              className={btn.secondary}
              disabled={pending}
              onClick={() => act('reject')}
              title="No common question fits"
            >
              <X className="size-4" aria-hidden /> Can&apos;t map {keys ? <Kbd k="X" /> : null}
            </button>
            {onSkip ? (
              <button className={btn.ghost} disabled={pending} onClick={onSkip}>
                <SkipForward className="size-4" aria-hidden /> Skip {keys ? <Kbd k="S" /> : null}
              </button>
            ) : null}
          </div>
        </div>
      ) : item.status === 'approved' && item.attributeKey ? (
        <div className="border-t border-border px-4 py-2.5 pl-5 text-[12.5px] text-fg-2">
          Linked to <b>{attributes.find((x) => x.key === item.attributeKey)?.label ?? item.attributeKey}</b>
          {item.valueMap && Object.keys(item.valueMap).length ? (
            <span className="text-fg-3">
              {' '}
              ·{' '}
              {Object.entries(item.valueMap)
                .slice(0, 6)
                .map(([k, v]) => `${k} → ${v}`)
                .join(' · ')}
              {Object.keys(item.valueMap).length > 6 ? ' …' : ''}
            </span>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

const Kbd = ({ k }: { k: string }) => (
  <kbd className="ml-1 rounded border border-border bg-surface-2 px-1 text-[10px] text-fg-3">{k}</kbd>
);
