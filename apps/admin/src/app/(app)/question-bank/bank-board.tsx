'use client';

import { useEffect, useMemo, useState, useTransition, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import type { BankIssue, BankOverview, BankQuestion } from '@madp/contracts';
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CornerDownRight,
  FolderTree,
  GitBranch,
  Languages,
  Layers,
  ListTree,
  Pencil,
  Plus,
  Rows3,
  Search,
  Smile,
  Sparkles,
  X,
  type LucideIcon,
} from 'lucide-react';
import { CountUp, TiltCard } from '@/components/dashboard/fx';
import { DownloadMenu } from '@/components/files';
import { btn, fmt, pill } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { QuestionData } from './[name]/question-editor';
import { questionPreviewAction } from './actions';
import {
  KINDS,
  folderIcon,
  folderName,
  folderTone,
  hasChoices,
  isTeen,
  kindOf,
  languageName,
  natural,
  segmentName,
  segmentTone,
  typeMeta,
  type TypeMeta,
} from './bank-meta';
import { mixIn } from '@/lib/look';
import { MadpSpin } from '@/components/madp-logo';

const PAGE = 30;
const ISSUE: Record<BankIssue, { label: string; why: string }> = {
  no_key: {
    label: 'No key',
    why: 'Saved without a key, so no answer can be stored against it. Fix it in Import & export.',
  },
  no_wording: { label: 'No wording', why: 'Members would see an empty question.' },
  no_options: {
    label: 'No options',
    why: 'A choice question with nothing to pick, so members cannot answer it.',
  },
  missing_parent: {
    label: 'Parent missing',
    why: 'It is shown under a question that does not exist, so it never shows.',
  },
  not_in_profile: { label: 'Not in a profile', why: 'No profile page uses it, so members never see it.' },
};
/** Problems that stop a question working. "Not in a profile" is often on purpose, so it is not counted here. */
const BROKEN: BankIssue[] = ['no_key', 'no_wording', 'no_options', 'missing_parent'];
const broken = (q: BankQuestion) => q.issues.some((i) => BROKEN.includes(i));

type Tile = 'all' | TypeMeta['kind'] | 'teen' | 'attention';
interface Filters {
  text: string;
  tile: Tile;
  segment: string | null;
  folder: string | null;
  issue: BankIssue | null;
  required: boolean;
}

function Portal({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? createPortal(children, document.body) : null;
}

function matches(q: BankQuestion, f: Filters, words: string[]) {
  if (f.folder && q.group !== f.folder) return false;
  if (f.segment && !q.category.includes(f.segment)) return false;
  if (f.issue && !q.issues.includes(f.issue)) return false;
  if (f.required && !q.required) return false;
  if (f.tile === 'teen' && !q.category.some(isTeen)) return false;
  if (f.tile === 'attention' && !broken(q)) return false;
  if (f.tile !== 'all' && f.tile !== 'teen' && f.tile !== 'attention' && kindOf(q.type) !== f.tile)
    return false;
  if (words.length) {
    const hay = `${q.name} ${q.label} ${q.parentLabel ?? ''} ${q.group}`.toLowerCase();
    if (!words.every((w) => hay.includes(w))) return false;
  }
  return true;
}

export function BankBoard({
  overview,
  initialText,
  initialSegment,
}: {
  overview: BankOverview;
  initialText?: string;
  initialSegment?: string;
}) {
  const all = useMemo(
    () => [...overview.questions].sort((a, b) => natural(a.name, b.name)),
    [overview.questions],
  );
  const [f, setF] = useState<Filters>({
    text: initialText ?? '',
    tile: 'all',
    segment: initialSegment && overview.counts.byCategory[initialSegment] ? initialSegment : null,
    folder: null,
    issue: null,
    required: false,
  });
  const [view, setView] = useState<'list' | 'tree'>('list');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<BankQuestion | null>(null);
  const [allFolders, setAllFolders] = useState(false);
  const set = (patch: Partial<Filters>) => {
    setF((x) => ({ ...x, ...patch }));
    setPage(1);
  };

  const words = useMemo(() => f.text.toLowerCase().split(/\s+/).filter(Boolean), [f.text]);
  const shown = useMemo(() => all.filter((q) => matches(q, f, words)), [all, f, words]);
  const byName = useMemo(() => new Map(all.map((q) => [q.name, q])), [all]);
  const children = useMemo(() => {
    const m = new Map<string, BankQuestion[]>();
    for (const q of all) if (q.parent) m.set(q.parent, [...(m.get(q.parent) ?? []), q]);
    return m;
  }, [all]);

  const folders = useMemo(() => {
    const m = new Map<string, { group: string; count: number; broken: number; kinds: Map<string, number> }>();
    for (const q of all) {
      const x = m.get(q.group) ?? { group: q.group, count: 0, broken: 0, kinds: new Map() };
      x.count++;
      if (broken(q)) x.broken++;
      const k = kindOf(q.type);
      x.kinds.set(k, (x.kinds.get(k) ?? 0) + 1);
      m.set(q.group, x);
    }
    return [...m.values()].sort((a, b) => b.count - a.count || natural(a.group, b.group));
  }, [all]);

  const tiles: { key: Tile; label: string; value: number; icon: LucideIcon; from: string; to: string }[] = [
    { key: 'all', label: 'All questions', value: all.length, icon: Layers, from: 'var(--v1-soft)', to: 'var(--v2-ink)' },
    ...(['single', 'multi', 'text'] as const).map((k) => {
      const m = KINDS.find((x) => x.kind === k)!;
      return {
        key: k,
        label: m.label,
        value: all.filter((q) => kindOf(q.type) === k).length,
        icon: m.icon,
        from: m.from,
        to: m.to,
      };
    }),
    {
      key: 'teen',
      label: 'Teens see',
      value: all.filter((q) => q.category.some(isTeen)).length,
      icon: Smile,
      from: 'var(--v3-soft)',
      to: 'var(--v3-ink)',
    },
    {
      key: 'attention',
      label: 'Need a fix',
      value: all.filter(broken).length,
      icon: AlertTriangle,
      from: '#fb7185',
      to: '#e11d48',
    },
  ];

  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const current = Math.min(page, pages);
  const slice = shown.slice((current - 1) * PAGE, current * PAGE);
  const segments = Object.entries(overview.counts.byCategory).sort((a, b) => b[1] - a[1]);
  const issues = (Object.entries(overview.counts.byIssue) as [BankIssue, number][]).filter(([, n]) => n > 0);
  const filtered = f.text || f.tile !== 'all' || f.segment || f.folder || f.issue || f.required;
  const folderList = allFolders ? folders : folders.slice(0, 12);

  return (
    <div className="grid gap-5">
      {/* 1. Tiles: one click filters the list */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t, i) => {
          const on = f.tile === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => set({ tile: on && t.key !== 'all' ? 'all' : t.key })}
              aria-pressed={on}
              className="text-left"
              style={{ animationDelay: `${i * 50}ms` }}
            >
              <TiltCard
                className={cn(
                  'rise h-full rounded-2xl border bg-surface p-4 shadow-soft transition',
                  on ? 'border-accent ring-2 ring-accent/40' : 'border-border/80 hover:border-accent/40',
                )}
              >
                <span
                  className="pop mb-2 grid size-10 place-items-center rounded-xl text-white shadow-lift"
                  style={{ backgroundImage: `linear-gradient(135deg, ${t.from}, ${t.to})` }}
                >
                  <t.icon className="size-5" aria-hidden />
                </span>
                <p className="truncate text-[12px] text-fg-3">{t.label}</p>
                <p className="text-[24px] font-bold leading-tight text-fg">
                  <CountUp value={t.value} />
                </p>
              </TiltCard>
            </button>
          );
        })}
      </div>

      {/* 2. Topic folders */}
      <section className="rise rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <FolderTree className="size-4 text-accent" aria-hidden />
          <h2 className="text-[14px] font-semibold text-fg">Topics</h2>
          <span className="text-[12px] text-fg-3">
            {fmt(folders.length)} folders. Pick one to see only its questions.
          </span>
          {f.folder ? (
            <button
              type="button"
              className={cn(pill(false), 'ml-auto')}
              onClick={() => set({ folder: null })}
            >
              <X className="size-3.5" aria-hidden /> Show every topic
            </button>
          ) : null}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
          {folderList.map((x, i) => {
            const Icon = folderIcon(x.group);
            const [from, to] = folderTone(x.group);
            const on = f.folder === x.group;
            return (
              <button
                key={x.group}
                type="button"
                onClick={() => set({ folder: on ? null : x.group })}
                aria-pressed={on}
                className={cn(
                  'rise group relative overflow-hidden rounded-2xl border p-3 text-left transition hover:-translate-y-0.5 hover:shadow-lift',
                  on ? 'border-transparent ring-2 ring-accent/50' : 'border-border/70',
                )}
                style={{
                  animationDelay: `${Math.min(i, 12) * 30}ms`,
                  backgroundImage: `linear-gradient(135deg, ${mixIn(from, 12)}, ${mixIn(to, 5)})`,
                }}
              >
                <span
                  className="absolute -right-4 -top-4 size-16 rounded-full opacity-20 transition group-hover:scale-125"
                  style={{ backgroundImage: `linear-gradient(135deg, ${from}, ${to})` }}
                  aria-hidden
                />
                <span
                  className="relative mb-2 grid size-9 place-items-center rounded-xl text-white shadow-lift transition group-hover:rotate-[-6deg]"
                  style={{ backgroundImage: `linear-gradient(135deg, ${from}, ${to})` }}
                >
                  <Icon className="size-[18px]" aria-hidden />
                </span>
                <p className="relative truncate text-[13px] font-semibold text-fg">{folderName(x.group)}</p>
                <p className="relative text-[11.5px] text-fg-3">
                  {fmt(x.count)} question{x.count === 1 ? '' : 's'}
                  {x.broken ? (
                    <span className="ml-1 font-semibold text-danger">· {x.broken} to fix</span>
                  ) : null}
                </p>
                <KindBar kinds={x.kinds} total={x.count} />
              </button>
            );
          })}
        </div>
        {folders.length > 12 ? (
          <button type="button" className={cn(btn.ghost, 'mt-3')} onClick={() => setAllFolders((v) => !v)}>
            <ChevronDown className={cn('size-4 transition', allFolders && 'rotate-180')} aria-hidden />
            {allFolders ? 'Show fewer topics' : `Show all ${fmt(folders.length)} topics`}
          </button>
        ) : null}
      </section>

      {/* 3. Search and filters */}
      <section className="rise rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-64 flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-fg-3"
              aria-hidden
            />
            <input
              value={f.text}
              onChange={(e) => set({ text: e.target.value })}
              placeholder="Type to search the wording, key or topic"
              aria-label="Search questions"
              className="h-11 w-full rounded-xl border border-border bg-surface-2/60 pl-10 pr-10 text-[14px] text-fg outline-none transition focus:border-accent focus:bg-surface focus:ring-4 focus:ring-accent/15"
            />
            {f.text ? (
              <button
                type="button"
                onClick={() => set({ text: '' })}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-fg-3 hover:bg-surface-2"
              >
                <X className="size-4" />
              </button>
            ) : null}
          </div>
          <div
            className="flex rounded-xl border border-border bg-surface-2/60 p-1"
            role="group"
            aria-label="View"
          >
            {(
              [
                ['list', 'List', Rows3],
                ['tree', 'Family tree', ListTree],
              ] as const
            ).map(([k, label, Icon]) => (
              <button
                key={k}
                type="button"
                onClick={() => setView(k)}
                aria-pressed={view === k}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition',
                  view === k ? 'bg-surface text-fg shadow-soft' : 'text-fg-3 hover:text-fg',
                )}
              >
                <Icon className="size-4" aria-hidden /> {label}
              </button>
            ))}
          </div>
          <Link href="/question-bank/new" className={btn.primary}>
            <Plus className="size-4" aria-hidden /> New question
          </Link>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11.5px] font-semibold uppercase tracking-wide text-fg-3">Segment</span>
          <button type="button" className={pill(!f.segment)} onClick={() => set({ segment: null })}>
            Any
          </button>
          {segments.map(([c, n]) => (
            <button
              key={c}
              type="button"
              className={pill(f.segment === c)}
              onClick={() => set({ segment: f.segment === c ? null : c })}
            >
              {segmentName(c)} <span className="opacity-70">{fmt(n)}</span>
            </button>
          ))}
          <span className="mx-1 h-5 w-px bg-border" aria-hidden />
          <button type="button" className={pill(f.required)} onClick={() => set({ required: !f.required })}>
            Required only
          </button>
          {issues.map(([i, n]) => (
            <button
              key={i}
              type="button"
              title={ISSUE[i].why}
              className={pill(f.issue === i)}
              onClick={() => set({ issue: f.issue === i ? null : i })}
            >
              <AlertTriangle className="size-3.5 text-danger" aria-hidden /> {ISSUE[i].label}{' '}
              <span className="opacity-70">{fmt(n)}</span>
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3 text-[12.5px] text-fg-2">
          <Sparkles className="size-4 text-accent" aria-hidden />
          <span>
            <b className="text-fg">{fmt(shown.length)}</b> of {fmt(all.length)} questions
            {f.folder ? ` in ${folderName(f.folder)}` : ''}
          </span>
          {filtered ? (
            <button
              type="button"
              className={btn.ghost}
              onClick={() =>
                set({ text: '', tile: 'all', segment: null, folder: null, issue: null, required: false })
              }
            >
              Clear filters
            </button>
          ) : null}
          <div className="ml-auto">
            <DownloadMenu
              screen="question_bank"
              title="Question bank"
              subtitle={filtered ? 'Filtered list' : 'Every question'}
              columns={[
                { key: 'name', label: 'Key' },
                { key: 'label', label: 'Wording' },
                { key: 'type', label: 'Type' },
                { key: 'segments', label: 'Segments' },
                { key: 'parent', label: 'Shown under' },
                { key: 'options', label: 'Options' },
                { key: 'required', label: 'Required' },
                { key: 'topic', label: 'Topic' },
              ]}
              rows={shown.map((q) => ({
                name: q.name,
                label: q.label,
                type: q.type,
                segments: q.category.join(', '),
                parent: q.parent ?? '',
                options: q.options,
                required: q.required,
                topic: folderName(q.group),
              }))}
            />
          </div>
        </div>
      </section>

      {/* 4. The questions */}
      {shown.length === 0 ? (
        <div className="rise grid place-items-center rounded-2xl border border-dashed border-border bg-surface px-6 py-14 text-center">
          <Search className="mb-2 size-8 text-fg-3" aria-hidden />
          <p className="text-[14px] font-semibold text-fg">No question matches</p>
          <p className="text-[12.5px] text-fg-3">Try fewer words or clear a filter.</p>
        </div>
      ) : view === 'list' ? (
        <section className="grid gap-2">
          {slice.map((q, i) => (
            <QuestionRow key={`${q.name}-${i}`} q={q} index={i} onOpen={() => setOpen(q)} />
          ))}
          {pages > 1 ? <Pager page={current} pages={pages} onPage={setPage} /> : null}
        </section>
      ) : (
        <Tree shown={shown} byName={byName} kids={children} onOpen={setOpen} />
      )}

      {open ? (
        <Preview
          q={open}
          kids={children.get(open.name) ?? []}
          parent={open.parent ? (byName.get(open.parent) ?? null) : null}
          onOpen={setOpen}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </div>
  );
}

/** A thin bar of the folder's answer types, in their colours. */
function KindBar({ kinds, total }: { kinds: Map<string, number>; total: number }) {
  return (
    <div className="relative mt-2 flex h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
      {[...kinds.entries()].map(([k, n]) => {
        const m = KINDS.find((x) => x.kind === k)!;
        return (
          <span
            key={k}
            className="grow-x h-full"
            style={{
              width: `${(n / total) * 100}%`,
              backgroundImage: `linear-gradient(90deg, ${m.from}, ${m.to})`,
            }}
          />
        );
      })}
    </div>
  );
}

function TypeBadge({ type, size = 'md' }: { type: string; size?: 'md' | 'lg' }) {
  const m = typeMeta(type);
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center rounded-xl text-white shadow-lift',
        size === 'lg' ? 'size-12' : 'size-10',
      )}
      style={{ backgroundImage: `linear-gradient(135deg, ${m.from}, ${m.to})` }}
      title={m.label}
    >
      <m.icon className={size === 'lg' ? 'size-6' : 'size-5'} aria-hidden />
    </span>
  );
}

function Segments({ list }: { list: string[] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {list.map((c) => (
        <span
          key={c}
          className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1', segmentTone(c))}
        >
          {segmentName(c)}
        </span>
      ))}
    </span>
  );
}

function QuestionRow({ q, index, onOpen }: { q: BankQuestion; index: number; onOpen: () => void }) {
  const m = typeMeta(q.type);
  const bad = q.issues.filter((i) => BROKEN.includes(i));
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'rise group flex w-full items-center gap-3 rounded-2xl border bg-surface px-4 py-3 text-left shadow-soft transition hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-lift',
        bad.length ? 'border-danger/40' : 'border-border/80',
      )}
      style={{ animationDelay: `${Math.min(index, 15) * 20}ms` }}
    >
      <TypeBadge type={q.type} />
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold leading-snug text-fg">
          {q.label || <i className="font-normal text-fg-3">No wording yet</i>}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-fg-3">
          <span className="font-mono">{q.name || 'no key'}</span>
          <span>{m.label}</span>
          {hasChoices(q.type) ? <span>{fmt(q.options)} options</span> : null}
          {q.parent ? (
            <span className="inline-flex min-w-0 items-center gap-1">
              <CornerDownRight className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">Under “{q.parentLabel ?? q.parent}”</span>
            </span>
          ) : null}
          {q.langs.length ? (
            <span className="inline-flex items-center gap-1">
              <Languages className="size-3.5" aria-hidden />
              {q.langs.map((l) => languageName(l)).join(', ')}
            </span>
          ) : null}
        </span>
      </span>
      <span className="hidden shrink-0 flex-col items-end gap-1 sm:flex">
        <Segments list={q.category} />
        <span className="flex gap-1">
          {bad.map((i) => (
            <span
              key={i}
              title={ISSUE[i].why}
              className="rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-semibold text-danger"
            >
              {ISSUE[i].label}
            </span>
          ))}
          {q.required ? (
            <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
              Required
            </span>
          ) : (
            <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-fg-3">
              Optional
            </span>
          )}
        </span>
      </span>
      <ChevronRight
        className="size-5 shrink-0 text-fg-3 transition group-hover:translate-x-0.5 group-hover:text-accent"
        aria-hidden
      />
    </button>
  );
}

function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (n: number) => void }) {
  const near = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages);
  const go = (n: number) => {
    onPage(n);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  return (
    <nav className="mt-2 flex flex-wrap items-center justify-center gap-1" aria-label="Pages">
      <button type="button" className={btn.secondary} disabled={page === 1} onClick={() => go(page - 1)}>
        <ChevronLeft className="size-4" aria-hidden /> Back
      </button>
      {near.map((n, i) => (
        <span key={n} className="flex items-center gap-1">
          {i > 0 && n - near[i - 1]! > 1 ? <span className="px-1 text-fg-3">…</span> : null}
          <button
            type="button"
            onClick={() => go(n)}
            aria-current={n === page ? 'page' : undefined}
            className={cn(
              'grid size-9 place-items-center rounded-xl text-[13px] font-semibold transition',
              n === page
                ? 'bg-gradient-to-br from-[var(--v1)] to-[var(--v2)] text-white shadow-lift'
                : 'text-fg-2 hover:bg-surface-2',
            )}
          >
            {n}
          </button>
        </span>
      ))}
      <button type="button" className={btn.secondary} disabled={page === pages} onClick={() => go(page + 1)}>
        Next <ChevronRight className="size-4" aria-hidden />
      </button>
    </nav>
  );
}

/** Parent and child questions as a tree: a question shows under the one that decides whether it appears. */
function Tree({
  shown,
  byName,
  kids,
  onOpen,
}: {
  shown: BankQuestion[];
  byName: Map<string, BankQuestion>;
  kids: Map<string, BankQuestion[]>;
  onOpen: (q: BankQuestion) => void;
}) {
  const [limit, setLimit] = useState(40);
  const inSet = new Set(shown.map((q) => q.name));
  // A root is a shown question whose parent is not shown (or that has no parent).
  const roots = shown.filter((q) => !q.parent || !inSet.has(q.parent));
  return (
    <section className="rise rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
      <p className="mb-3 flex items-center gap-2 text-[12.5px] text-fg-2">
        <GitBranch className="size-4 text-accent" aria-hidden />A question sits under the one that decides if
        it shows. Click any question to preview it.
      </p>
      <ul className="grid gap-1">
        {roots.slice(0, limit).map((q) => (
          <Branch key={q.name} q={q} kids={kids} inSet={inSet} byName={byName} onOpen={onOpen} depth={0} />
        ))}
      </ul>
      {roots.length > limit ? (
        <button type="button" className={cn(btn.secondary, 'mt-3')} onClick={() => setLimit((n) => n + 40)}>
          Show more ({fmt(roots.length - limit)} left)
        </button>
      ) : null}
    </section>
  );
}

function Branch({
  q,
  kids,
  inSet,
  byName,
  onOpen,
  depth,
}: {
  q: BankQuestion;
  kids: Map<string, BankQuestion[]>;
  inSet: Set<string>;
  byName: Map<string, BankQuestion>;
  onOpen: (q: BankQuestion) => void;
  depth: number;
}) {
  const list = (kids.get(q.name) ?? [])
    .filter((k) => inSet.has(k.name))
    .sort((a, b) => natural(a.name, b.name));
  const [open, setOpen] = useState(depth < 1);
  const m = typeMeta(q.type);
  return (
    <li>
      <div className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-surface-2">
        {list.length && depth < 6 ? (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={open ? 'Hide follow-up questions' : 'Show follow-up questions'}
            className="grid size-6 place-items-center rounded-md text-fg-3 hover:bg-surface hover:text-fg"
          >
            <ChevronRight className={cn('size-4 transition', open && 'rotate-90')} />
          </button>
        ) : (
          <span className="size-6" aria-hidden />
        )}
        <span
          className="grid size-7 shrink-0 place-items-center rounded-lg text-white"
          style={{ backgroundImage: `linear-gradient(135deg, ${m.from}, ${m.to})` }}
          title={m.label}
        >
          <m.icon className="size-3.5" aria-hidden />
        </span>
        <button type="button" onClick={() => onOpen(q)} className="min-w-0 flex-1 text-left">
          <span className="block truncate text-[13px] font-medium text-fg hover:text-accent">
            {q.label || q.name}
          </span>
          {depth === 0 && q.parent && !byName.has(q.parent) ? (
            <span className="text-[11px] font-semibold text-danger">Parent “{q.parent}” is missing</span>
          ) : null}
        </button>
        {list.length ? (
          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
            {list.length} follow-up{list.length === 1 ? '' : 's'}
          </span>
        ) : null}
      </div>
      {open && list.length && depth < 6 ? (
        <ul className="ml-5 grid gap-1 border-l-2 border-dashed border-accent/25 pl-3">
          {list.map((k) => (
            <Branch
              key={k.name}
              q={k}
              kids={kids}
              inSet={inSet}
              byName={byName}
              onOpen={onOpen}
              depth={depth + 1}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/** The side panel: the question as a member sees it on a phone, plus where it is used and what follows it. */
function Preview({
  q,
  kids,
  parent,
  onOpen,
  onClose,
}: {
  q: BankQuestion;
  kids: BankQuestion[];
  parent: BankQuestion | null;
  onOpen: (q: BankQuestion) => void;
  onClose: () => void;
}) {
  const [data, setData] = useState<QuestionData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, start] = useTransition();
  useEffect(() => {
    setData(null);
    setError(null);
    if (!q.name)
      return setError('This question has no key, so it cannot be opened. Fix it in Import & export.');
    start(async () => {
      const r = await questionPreviewAction(q.name);
      if (r.ok) setData(r.data);
      else setError(r.error);
    });
  }, [q.name]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const m = typeMeta(q.type);
  const multi = m.kind === 'multi';
  return (
    <Portal>
      <div className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[1px]" onClick={onClose} aria-hidden />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Question preview"
        className="slide-in fixed inset-y-0 right-0 z-50 flex w-full max-w-lg flex-col bg-surface shadow-lift"
      >
        <header className="relative overflow-hidden border-b border-border px-5 py-5">
          <div
            className="absolute inset-0 opacity-15"
            style={{ backgroundImage: `linear-gradient(135deg, ${m.from}, ${m.to})` }}
            aria-hidden
          />
          <div className="relative flex items-start gap-3">
            <TypeBadge type={q.type} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="text-[11.5px] font-semibold uppercase tracking-wide text-fg-3">
                {m.label} · {folderName(q.group)}
              </p>
              <p className="text-[16px] font-semibold leading-snug text-fg">{q.label || 'No wording yet'}</p>
              <p className="font-mono text-[11.5px] text-fg-3">{q.name || 'no key'}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-lg p-1.5 text-fg-3 hover:bg-surface-2 hover:text-fg"
            >
              <X className="size-5" />
            </button>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-5">
          {/* Phone preview */}
          <div className="mx-auto w-full max-w-[300px] rounded-[2rem] border-[6px] border-[#1f2937] bg-[#1f2937] shadow-2xl">
            <div className="mx-auto mb-1 h-1.5 w-16 rounded-full bg-[#4b5563]" aria-hidden />
            <div className="min-h-[300px] rounded-[1.5rem] bg-gradient-to-b from-[#f8fafc] to-white p-4">
              <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--v1)]">
                What the member sees
              </p>
              <p className="mb-3 text-[14px] font-semibold leading-snug text-[#111827]">
                {q.label || '…'}
                {q.required ? <span className="text-[#e11d48]"> *</span> : null}
              </p>
              {loading && !data ? (
                <p className="flex items-center gap-2 text-[12px] text-[#6b7280]">
                  <MadpSpin className="size-4" /> Loading the answers
                </p>
              ) : error ? (
                <p className="text-[12px] text-[#b91c1c]">{error}</p>
              ) : data && hasChoices(q.type) ? (
                data.options.length ? (
                  <ul className="grid gap-1.5">
                    {data.options.slice(0, 12).map((o) => (
                      <li
                        key={o.value}
                        className="flex items-center gap-2 rounded-xl border border-[#e5e7eb] bg-white px-3 py-2 text-[12.5px] text-[#111827] shadow-sm"
                      >
                        <span
                          className={cn(
                            'size-4 shrink-0 border-2 border-[var(--v1-pale)]',
                            multi ? 'rounded' : 'rounded-full',
                          )}
                          aria-hidden
                        />
                        <span className="min-w-0 flex-1 truncate">{o.label}</span>
                        {o.parentValue?.length ? (
                          <span className="shrink-0 rounded-full bg-[var(--p1)] px-1.5 text-[10px] font-semibold text-[var(--v1-ink)]">
                            if {o.parentValue.join(', ')}
                          </span>
                        ) : null}
                      </li>
                    ))}
                    {data.options.length > 12 ? (
                      <li className="text-center text-[11px] text-[#6b7280]">
                        and {data.options.length - 12} more
                      </li>
                    ) : null}
                  </ul>
                ) : (
                  <p className="rounded-xl bg-[#fff1f2] px-3 py-2 text-[12px] text-[#be123c]">
                    No options yet, so members cannot answer.
                  </p>
                )
              ) : data ? (
                <div className="rounded-xl border border-[#e5e7eb] bg-white px-3 py-6 text-[12px] text-[#9ca3af]">
                  {m.kind === 'date' ? 'DD / MM / YYYY' : m.kind === 'number' ? '0' : 'Type your answer'}
                </div>
              ) : null}
              <div className="mt-4 h-9 rounded-xl bg-gradient-to-r from-[var(--v1)] to-[var(--v2)] text-center text-[12.5px] font-semibold leading-9 text-white">
                Next
              </div>
            </div>
          </div>

          <dl className="mt-6 grid gap-4 text-[13px]">
            <Fact label="Who answers it">
              <Segments list={q.category} />
            </Fact>
            <Fact label="When it shows">
              {parent ? (
                <button
                  type="button"
                  onClick={() => onOpen(parent)}
                  className="text-left text-accent hover:underline"
                >
                  Only after “{parent.label || parent.name}”
                </button>
              ) : q.parent ? (
                <span className="font-semibold text-danger">
                  Under “{q.parent}”, which does not exist, so it never shows
                </span>
              ) : (
                'Always, it has no parent question'
              )}
            </Fact>
            {kids.length ? (
              <Fact label={`Follow-up questions (${kids.length})`}>
                <ul className="grid gap-1">
                  {[...kids]
                    .sort((a, b) => natural(a.name, b.name))
                    .slice(0, 10)
                    .map((k) => (
                      <li key={k.name}>
                        <button
                          type="button"
                          onClick={() => onOpen(k)}
                          className="inline-flex items-center gap-1 text-left text-accent hover:underline"
                        >
                          <CornerDownRight className="size-3.5" aria-hidden /> {k.label || k.name}
                        </button>
                      </li>
                    ))}
                  {kids.length > 10 ? <li className="text-fg-3">and {kids.length - 10} more</li> : null}
                </ul>
              </Fact>
            ) : null}
            <Fact label="Profiles that use it">
              {q.profiles.length ? q.profiles.join(', ') : <span className="text-fg-3">None yet</span>}
            </Fact>
            <Fact label="Translations">
              {q.langs.length ? (
                q.langs.map((l) => languageName(l)).join(', ')
              ) : (
                <span className="text-fg-3">English only</span>
              )}
            </Fact>
            {q.issues.length ? (
              <Fact label="Needs attention">
                <ul className="grid gap-1">
                  {q.issues.map((i) => (
                    <li key={i} className="text-fg-2">
                      <b className={BROKEN.includes(i) ? 'text-danger' : 'text-warn'}>{ISSUE[i].label}:</b>{' '}
                      {ISSUE[i].why}
                    </li>
                  ))}
                </ul>
              </Fact>
            ) : null}
          </dl>
        </div>
        <footer className="flex items-center gap-2 border-t border-border px-5 py-3">
          {q.name ? (
            <Link href={`/question-bank/${encodeURIComponent(q.name)}`} className={btn.primary}>
              <Pencil className="size-4" aria-hidden /> Edit question
            </Link>
          ) : null}
          <button type="button" className={btn.secondary} onClick={onClose}>
            Close
          </button>
        </footer>
      </aside>
    </Portal>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="mb-1 text-[11.5px] font-semibold uppercase tracking-wide text-fg-3">{label}</dt>
      <dd className="text-fg">{children}</dd>
    </div>
  );
}
