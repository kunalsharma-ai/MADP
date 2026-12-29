'use client';

import { useMemo, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import {
  CheckCheck,
  Columns3,
  History,
  LayoutGrid,
  Link2,
  Search,
  Sparkles,
  Target,
  Undo2,
  UserRound,
  X,
} from 'lucide-react';
import { unwrap } from '@/lib/result';
import { btn, fmt, pill } from '@/components/ui';
import { CountUp, Ring } from '@/components/dashboard/fx';
import { TopicInfo } from '@/components/screen-info';
import { folderIcon, folderName, folderTone } from '../question-bank/bank-meta';
import { assignTopic, decide, decideMany } from './actions';
import { FocusMode } from './focus-mode';
import {
  autoMap,
  byKey,
  byPriority,
  isOpen,
  isToday,
  STATUS_LABEL,
  type Status,
  type WbItem,
  type Workbench as Data,
} from './model';
import { NewCommonDialog } from './new-common';
import { ParallelView } from './parallel-view';
import { QuestionCard } from './question-card';

const STATUSES: Status[] = ['pending', 'needs_info', 'approved', 'rejected'];
const STATUS_TONE: Record<Status, [string, string]> = {
  pending: ['var(--v1-soft)', 'var(--v1)'],
  needs_info: ['#fbbf24', '#f97316'],
  approved: ['#34d399', '#059669'],
  rejected: ['#94a3b8', '#64748b'],
};
const PAGE = 20;

export function Workbench({
  data,
  panels,
  meId,
}: {
  data: Data;
  panels: { code: string; name: string }[];
  meId: string | null;
}) {
  const panelName = (c: string) => panels.find((p) => p.code === c)?.name ?? c.toUpperCase();
  const [view, setView] = useState<'cards' | 'parallel'>('cards');
  const [status, setStatus] = useState<Status>('pending');
  const [panel, setPanel] = useState('');
  const [topic, setTopic] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'priority' | 'key'>('priority');
  const [mine, setMine] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [focus, setFocus] = useState(false);
  const [history, setHistory] = useState(false);
  const [drawer, setDrawer] = useState<{ id: string; preset?: string } | null>(null);
  const [linkFor, setLinkFor] = useState<{ attr: string; panel: string } | null>(null);
  const [newFrom, setNewFrom] = useState<WbItem | null | undefined>(undefined);
  const [pending, start] = useTransition();

  const owners = useMemo(() => new Map(data.assignments.map((a) => [a.topic, a])), [data.assignments]);
  const all = data.items;
  const total = all.length;
  const decided = all.filter((i) => !isOpen(i.status)).length;
  const today = all.filter((i) => !isOpen(i.status) && isToday(i.decidedAt)).length;
  const counts = Object.fromEntries(
    STATUSES.map((s) => [s, all.filter((i) => i.status === s).length]),
  ) as Record<Status, number>;

  // Panel and search apply everywhere; status and folder only to the card list.
  const base = useMemo(() => {
    const t = q.trim().toLowerCase();
    return all.filter(
      (i) =>
        (!panel || i.panel === panel) &&
        (!mine || owners.get(i.topic)?.adminId === meId) &&
        (!t || (i.label ?? '').toLowerCase().includes(t) || i.sourceQuestionId.toLowerCase().includes(t)),
    );
  }, [all, panel, q, mine, owners, meId]);

  const folders = useMemo(() => {
    const m = new Map<string, { open: number; total: number; answers: number }>();
    for (const i of base) {
      const f = m.get(i.topic) ?? { open: 0, total: 0, answers: 0 };
      f.total++;
      if (isOpen(i.status)) f.open++;
      f.answers += i.answers;
      m.set(i.topic, f);
    }
    return [...m.entries()].sort(
      (a, b) => b[1].open - a[1].open || b[1].answers - a[1].answers || a[0].localeCompare(b[0]),
    );
  }, [base]);

  const list = useMemo(
    () =>
      base
        .filter((i) => i.status === status && (!topic || i.topic === topic))
        .sort(sort === 'priority' ? byPriority : byKey),
    [base, status, topic, sort],
  );
  const sure = list.filter((i) => isOpen(i.status) && (i.suggestions[0]?.score ?? 0) >= 95);
  const attrOf = (k: string) => data.attributes.find((a) => a.key === k);

  const bulk = (ids: string[], decision: 'approve' | 'reject' | 'needs_info') =>
    start(async () => {
      const items = ids
        .map((id) => all.find((i) => i.id === id))
        .filter((i): i is WbItem => !!i && isOpen(i.status))
        .map((i) => {
          const key = i.suggestions[0]?.key;
          if (decision !== 'approve') return { id: i.id, decision };
          if (!key) return null;
          return {
            id: i.id,
            decision,
            attributeKey: key,
            valueMap: i.options.length ? autoMap(i.options, attrOf(key)?.knownValues ?? []).map : undefined,
          };
        })
        .filter((x): x is NonNullable<typeof x> => !!x);
      if (!items.length) return void toast.error('None of these has a suggestion to approve with');
      try {
        const r = await unwrap(decideMany(items));
        setSelected(new Set());
        if (r.failed.length) toast.error(`${r.done} done, ${r.failed.length} failed: ${r.failed[0]!.error}`);
        else
          toast.success(
            `${r.done} question${r.done === 1 ? '' : 's'} ${decision === 'approve' ? 'linked' : decision === 'reject' ? 'marked not mappable' : 'parked'}`,
            {
              action: {
                label: 'Undo all',
                onClick: () =>
                  void unwrap(decideMany(items.map((x) => ({ id: x.id, decision: 'reopen' as const })))).then(
                    () => toast.success('Put back in the queue'),
                  ),
              },
            },
          );
      } catch (e) {
        toast.error((e as Error).message);
      }
    });

  const assign = (t: string, adminId: string) =>
    start(async () => {
      try {
        await unwrap(assignTopic(t, adminId || null));
        toast.success(
          adminId
            ? `${folderName(t)} given to ${data.admins.find((a) => a.id === adminId)?.name}`
            : 'Folder owner removed',
        );
      } catch (e) {
        toast.error((e as Error).message);
      }
    });

  const drawerItem = drawer ? all.find((i) => i.id === drawer.id) : null;
  const card = (i: WbItem, extra?: { preset?: string }) => (
    <QuestionCard
      key={`${i.id}-${i.status}-${extra?.preset ?? ''}`}
      item={i}
      preset={extra?.preset}
      attributes={data.attributes}
      panelName={panelName}
      onNew={(it) => setNewFrom(it)}
      owner={owners.get(i.topic)?.name}
      selected={selected.has(i.id)}
      onSelect={(on) =>
        setSelected((s) => {
          const n = new Set(s);
          if (on) n.add(i.id);
          else n.delete(i.id);
          return n;
        })
      }
    />
  );

  return (
    <div className="space-y-5">
      {/* Hero: progress, counts and the two big actions. */}
      <section className="rise relative overflow-hidden rounded-3xl border border-border bg-[linear-gradient(135deg,var(--p1),#fdf2f8_55%,#ecfeff)] p-5 shadow-soft">
        <div className="flex flex-wrap items-center justify-center gap-6 sm:justify-start">
          <Ring
            value={decided}
            max={total}
            from="var(--v1)"
            to="var(--v3)"
            size={124}
            label={`${decided} of ${total} decided`}
          >
            <div className="text-center">
              <p className="text-2xl font-bold text-fg">{total ? Math.round((decided / total) * 100) : 0}%</p>
              <p className="text-[10.5px] text-fg-3">decided</p>
            </div>
          </Ring>
          <div className="grid w-full grid-cols-2 gap-2.5 sm:w-auto sm:flex-1 sm:grid-cols-5">
            {STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setStatus(s);
                  setView('cards');
                  setShown(PAGE);
                }}
                className={`rounded-2xl border bg-surface/80 p-3 text-left backdrop-blur transition hover:-translate-y-0.5 hover:shadow-md ${status === s && view === 'cards' ? 'border-accent ring-2 ring-accent/25' : 'border-border'}`}
              >
                <span
                  className="mb-1 block h-1.5 w-8 rounded-full"
                  style={{ background: `linear-gradient(90deg, ${STATUS_TONE[s][0]}, ${STATUS_TONE[s][1]})` }}
                />
                <span className="block text-[11.5px] font-medium text-fg-3">{STATUS_LABEL[s]}</span>
                <CountUp value={counts[s]} className="text-xl font-bold text-fg" />
              </button>
            ))}
            <div className="rounded-2xl border border-border bg-surface/80 p-3">
              <span className="mb-1 block h-1.5 w-8 rounded-full bg-gradient-to-r from-[#f59e0b] to-[var(--v3)]" />
              <span className="block text-[11.5px] font-medium text-fg-3">Done today</span>
              <CountUp value={today} className="text-xl font-bold text-fg" />
            </div>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-col">
            <button
              className={btn.primary}
              onClick={() => setFocus(true)}
              disabled={!list.some((i) => isOpen(i.status))}
            >
              <Target className="size-4" aria-hidden /> Start today&apos;s work
            </button>
            <button className={btn.secondary} onClick={() => setHistory(true)}>
              <History className="size-4" aria-hidden /> History and undo
            </button>
          </div>
        </div>
      </section>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="inline-flex rounded-xl border border-border bg-surface p-1 shadow-soft"
          role="tablist"
          aria-label="View"
        >
          {(
            [
              ['cards', 'Card view', LayoutGrid],
              ['parallel', 'Parallel view', Columns3],
            ] as const
          ).map(([k, l, I]) => (
            <button
              key={k}
              role="tab"
              aria-selected={view === k}
              onClick={() => setView(k)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-semibold transition ${view === k ? 'bg-gradient-to-r from-[var(--v1-ink)] to-[var(--v2)] text-white shadow' : 'text-fg-2 hover:bg-surface-2'}`}
            >
              <I className="size-4" aria-hidden /> {l}
            </button>
          ))}
        </div>
        <button className={pill(!panel)} onClick={() => setPanel('')}>
          All panels
        </button>
        {panels.map((p) => (
          <button key={p.code} className={pill(panel === p.code)} onClick={() => setPanel(p.code)}>
            <span
              className="size-1.5 rounded-full"
              style={{ background: `var(--panel-${p.code}, currentColor)` }}
              aria-hidden
            />
            {p.name}
          </button>
        ))}
        <label className="relative ml-auto">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-fg-3"
            aria-hidden
          />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setShown(PAGE);
            }}
            placeholder="Search panel questions"
            className="w-56 rounded-xl border border-border bg-surface py-1.5 pr-2 pl-8 text-[13px] shadow-soft"
          />
        </label>
        <TopicInfo
          title="Mapping workbench"
          align="right"
          help={{
            why: 'The same question is asked differently on T2O, MFR and MHO. Linking each one to one common question lets audience counts use answers from every panel together.',
            where:
              'Linked questions feed the Audience explorer, counts and exports. Nothing is linked until a person presses Approve.',
            how: [
              'Pick a folder on the left, or press “Start today’s work” to go one question at a time.',
              'Check the suggested common question (the % says how many words match). Change it if needed.',
              'Check the answer options side by side: a green tick means it matches other panels.',
              'Press Approve (A), Needs info (N) or Can’t map (X). Every decision has Undo.',
              'Use Parallel view to see T2O, MFR and MHO in one row and fill the empty cells.',
            ],
          }}
        />
      </div>

      {view === 'parallel' ? (
        <ParallelView
          items={base}
          attributes={data.attributes}
          panels={panel ? [panel] : panels.map((p) => p.code)}
          panelName={panelName}
          onOpen={(i, preset) => setDrawer({ id: i.id, preset })}
          onLink={(attr, p) => setLinkFor({ attr, panel: p })}
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
          {/* Topic folders */}
          <aside className="max-h-72 space-y-1.5 overflow-y-auto rounded-2xl border border-border bg-surface/60 p-2 lg:sticky lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:pr-1">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-[12px] font-semibold tracking-wide text-fg-3 uppercase">Folders</h3>
              <label className="inline-flex items-center gap-1.5 text-[11.5px] text-fg-2">
                <input
                  type="checkbox"
                  checked={mine}
                  onChange={(e) => setMine(e.target.checked)}
                  className="accent-[var(--v1)]"
                />
                Only mine
              </label>
            </div>
            <button
              onClick={() => setTopic('')}
              className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[13px] transition ${!topic ? 'bg-accent-soft font-semibold text-accent' : 'text-fg-2 hover:bg-surface-2'}`}
            >
              All folders{' '}
              <span className="ml-auto text-[11.5px]">
                {fmt(base.filter((i) => isOpen(i.status)).length)} open
              </span>
            </button>
            {folders.map(([t, f]) => {
              const I = folderIcon(t);
              const [a, b] = folderTone(t);
              const pct = f.total ? ((f.total - f.open) / f.total) * 100 : 0;
              const own = owners.get(t);
              return (
                <div
                  key={t}
                  className={`rounded-xl border transition ${topic === t ? 'border-accent bg-accent-soft/50' : 'border-transparent hover:bg-surface-2'}`}
                >
                  <button
                    onClick={() => {
                      setTopic(t);
                      setShown(PAGE);
                    }}
                    className="flex w-full items-center gap-2 px-2.5 py-2 text-left"
                  >
                    <span
                      className="grid size-7 shrink-0 place-items-center rounded-lg text-white"
                      style={{ background: `linear-gradient(135deg, ${a}, ${b})` }}
                    >
                      <I className="size-3.5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium text-fg">
                        {folderName(t)}
                      </span>
                      <span className="mt-1 block h-1 overflow-hidden rounded-full bg-surface-2">
                        <span
                          className="block h-full rounded-full"
                          style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${a}, ${b})` }}
                        />
                      </span>
                    </span>
                    <span className="text-[11px] font-semibold text-fg-3">{f.open || '✓'}</span>
                  </button>
                  {topic === t || own ? (
                    <label className="flex items-center gap-1.5 px-2.5 pb-2 text-[11px] text-fg-3">
                      <UserRound className="size-3" aria-hidden />
                      <select
                        value={own?.adminId ?? ''}
                        onChange={(e) => assign(t, e.target.value)}
                        disabled={pending}
                        className="min-w-0 flex-1 rounded-md border border-border bg-surface px-1 py-0.5 text-[11px]"
                        aria-label={`Who looks after ${folderName(t)}`}
                      >
                        <option value="">No owner</option>
                        {data.admins.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                </div>
              );
            })}
          </aside>

          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[13px] text-fg-2">
                <b className="text-fg">{fmt(list.length)}</b> {STATUS_LABEL[status].toLowerCase()}
                {topic ? ` in ${folderName(topic)}` : ''}
              </p>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as 'priority' | 'key')}
                className="rounded-lg border border-border bg-surface px-2 py-1 text-[12px]"
                aria-label="Order"
              >
                <option value="priority">Most answers first</option>
                <option value="key">By question key</option>
              </select>
              {isOpen(status) ? (
                <>
                  <button
                    className={btn.secondary}
                    onClick={() => setSelected(new Set(list.slice(0, shown).map((i) => i.id)))}
                  >
                    Select shown
                  </button>
                  <button
                    className={btn.primary}
                    disabled={!sure.length || pending}
                    onClick={() =>
                      bulk(
                        sure.map((i) => i.id),
                        'approve',
                      )
                    }
                  >
                    <Sparkles className="size-4" aria-hidden /> Approve all 95%+ ({sure.length})
                  </button>
                </>
              ) : null}
            </div>
            {list.length ? (
              <>
                {list.slice(0, shown).map((i) => card(i))}
                {shown < list.length ? (
                  <button
                    className={`${btn.secondary} w-full justify-center`}
                    onClick={() => setShown((n) => n + PAGE)}
                  >
                    Show {Math.min(PAGE, list.length - shown)} more of {fmt(list.length - shown)}
                  </button>
                ) : null}
              </>
            ) : (
              <div className="rounded-3xl border border-dashed border-border bg-surface p-10 text-center">
                <CheckCheck className="mx-auto size-10 text-[#10b981]" aria-hidden />
                <p className="mt-2 font-semibold text-fg">Nothing here</p>
                <p className="text-[12.5px] text-fg-3">
                  No {STATUS_LABEL[status].toLowerCase()} questions for this filter.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bulk bar */}
      {selected.size
        ? createPortal(
            <div className="slide-in fixed inset-x-0 bottom-4 z-40 mx-auto flex w-[min(680px,calc(100%-2rem))] flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface/95 px-4 py-3 shadow-2xl backdrop-blur">
              <span className="text-[13px] font-semibold text-fg">{selected.size} selected</span>
              <button
                className={btn.primary}
                disabled={pending}
                onClick={() => bulk([...selected], 'approve')}
              >
                Approve with the top suggestion
              </button>
              <button
                className={btn.secondary}
                disabled={pending}
                onClick={() => bulk([...selected], 'needs_info')}
              >
                Needs info
              </button>
              <button
                className={btn.secondary}
                disabled={pending}
                onClick={() => bulk([...selected], 'reject')}
              >
                Can&apos;t map
              </button>
              <button className={`${btn.ghost} ml-auto`} onClick={() => setSelected(new Set())}>
                <X className="size-4" aria-hidden /> Clear
              </button>
            </div>,
            document.body,
          )
        : null}

      {focus ? (
        <FocusMode
          items={list}
          attributes={data.attributes}
          panelName={panelName}
          onNew={(it) => setNewFrom(it)}
          onClose={() => setFocus(false)}
          goal={20}
        />
      ) : null}

      {drawerItem ? (
        <Drawer title="Panel question" onClose={() => setDrawer(null)}>
          {card(drawerItem, { preset: drawer?.preset })}
        </Drawer>
      ) : null}

      {linkFor ? (
        <LinkPicker
          items={all.filter((i) => i.panel === linkFor.panel && isOpen(i.status))}
          attr={linkFor.attr}
          title={`Link a ${panelName(linkFor.panel)} question to “${attrOf(linkFor.attr)?.label ?? linkFor.attr}”`}
          onClose={() => setLinkFor(null)}
          onPick={(i) => {
            setDrawer({ id: i.id, preset: linkFor.attr });
            setLinkFor(null);
          }}
        />
      ) : null}

      {history ? (
        <Drawer title="History and undo" onClose={() => setHistory(false)}>
          <HistoryList data={data} panelName={panelName} />
        </Drawer>
      ) : null}

      {newFrom !== undefined ? (
        <NewCommonDialog
          from={newFrom}
          categories={data.categories}
          onClose={() => setNewFrom(undefined)}
          onMade={() => setNewFrom(undefined)}
        />
      ) : null}
    </div>
  );
}

function Drawer({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return createPortal(
    <div className="fixed inset-0 z-[65] flex justify-end bg-black/30 backdrop-blur-[2px]" onClick={onClose}>
      <div
        className="slide-in h-full w-full max-w-2xl overflow-y-auto border-l border-border bg-bg p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal
        aria-label={title}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-fg">{title}</h2>
          <button className={btn.ghost} onClick={onClose} aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Open questions of one panel, the ones most like the common question first. */
function LinkPicker({
  items,
  attr,
  title,
  onClose,
  onPick,
}: {
  items: WbItem[];
  attr: string;
  title: string;
  onClose: () => void;
  onPick: (i: WbItem) => void;
}) {
  const [q, setQ] = useState('');
  const t = q.trim().toLowerCase();
  const scored = items
    .map((i) => ({ i, s: i.suggestions.find((x) => x.key === attr)?.score ?? 0 }))
    .filter(
      ({ i }) =>
        !t || (i.label ?? '').toLowerCase().includes(t) || i.sourceQuestionId.toLowerCase().includes(t),
    )
    .sort((a, b) => b.s - a.s || b.i.answers - a.i.answers)
    .slice(0, 60);
  return (
    <Drawer title={title} onClose={onClose}>
      <input
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search this panel’s open questions"
        className="mb-3 w-full rounded-xl border border-border bg-surface px-3 py-2 text-[13px]"
      />
      <ul className="space-y-1.5">
        {scored.map(({ i, s }) => (
          <li key={i.id}>
            <button
              onClick={() => onPick(i)}
              className="flex w-full items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2 text-left transition hover:-translate-y-px hover:border-accent hover:shadow-md"
            >
              <Link2 className="size-4 shrink-0 text-accent" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium text-fg">
                  {i.label ?? i.sourceQuestionId}
                </span>
                <span className="font-mono text-[10.5px] text-fg-3">
                  {i.sourceQuestionId} · {fmt(i.answers)} answers
                </span>
              </span>
              {s ? (
                <span className="rounded-full bg-[#f5f3ff] px-2 py-0.5 text-[11px] font-bold text-[var(--v2-ink)]">
                  {s}%
                </span>
              ) : null}
            </button>
          </li>
        ))}
        {!scored.length ? (
          <li className="py-6 text-center text-[12.5px] text-fg-3">No open questions on this panel match.</li>
        ) : null}
      </ul>
    </Drawer>
  );
}

const RESULT: Record<string, Status> = { approve: 'approved', reject: 'rejected', needs_info: 'needs_info' };
const VERB: Record<string, string> = {
  approve: 'linked',
  reject: 'marked not mappable',
  needs_info: 'parked',
  reopen: 'put back',
};

function HistoryList({ data, panelName }: { data: Data; panelName: (c: string) => string }) {
  const [pending, start] = useTransition();
  const byId = new Map(data.items.map((i) => [i.id, i]));
  if (!data.history.length) return <p className="text-[13px] text-fg-3">No decisions yet.</p>;
  return (
    <ol className="relative space-y-2 border-l-2 border-border pl-4">
      {data.history.map((h, n) => {
        const item = h.mappingId ? byId.get(h.mappingId) : undefined;
        // Undo only the latest state of a question: its status still matches what this entry did.
        const canUndo =
          item &&
          RESULT[h.action] === item.status &&
          data.history.findIndex((x) => x.mappingId === h.mappingId) === n;
        return (
          <li key={`${h.at}-${n}`} className="relative">
            <span
              className="absolute top-2 -left-[23px] size-3 rounded-full border-2 border-surface bg-accent"
              aria-hidden
            />
            <div className="flex items-start gap-2 rounded-xl border border-border bg-surface px-3 py-2">
              <div className="min-w-0 flex-1 text-[12.5px]">
                <p className="text-fg">
                  <b>{h.by}</b> {VERB[h.action] ?? h.action}{' '}
                  <span className="font-medium">{item?.label ?? h.sourceQuestionId}</span>
                  {h.attributeKey && h.action === 'approve' ? (
                    <> → {data.attributes.find((a) => a.key === h.attributeKey)?.label ?? h.attributeKey}</>
                  ) : null}
                </p>
                <p className="text-[11px] text-fg-3">
                  {h.panel ? `${panelName(h.panel)} · ` : ''}
                  {new Date(h.at).toLocaleString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </p>
              </div>
              {canUndo ? (
                <button
                  className={btn.ghost}
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      try {
                        await unwrap(decide(item.id, 'reopen'));
                        toast.success('Put back in the queue');
                      } catch (e) {
                        toast.error((e as Error).message);
                      }
                    })
                  }
                >
                  <Undo2 className="size-3.5" aria-hidden /> Undo
                </button>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
