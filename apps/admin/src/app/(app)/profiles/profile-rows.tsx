'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Baby,
  Banknote,
  Beer,
  BookOpen,
  Briefcase,
  Building2,
  Camera,
  Car,
  ClipboardList,
  Cpu,
  Dog,
  Dumbbell,
  Film,
  Gamepad2,
  Gem,
  GraduationCap,
  GripVertical,
  HeartPulse,
  Home,
  IdCard,
  Laptop,
  type LucideIcon,
  Pill,
  Plane,
  Plus,
  Search,
  Shirt,
  ShoppingCart,
  Sparkles,
  SprayCan,
  Trophy,
  Users,
  UtensilsCrossed,
  Wine,
  X,
} from 'lucide-react';
import { profileSaveAction } from '@/app/panel-actions';
import { Badge, btn, fmt, input } from '@/components/ui';
import {
  FILTER_OPTIONS,
  NO_FILTERS,
  matchesFilters,
  rate,
  sortProfiles,
  stopNotes,
  type CompletionRow,
  type FilterKey,
  type ProfileRow,
  type Sort,
  type SortKey,
  type StopInfo,
} from './profile-list';

type Patch = Partial<Pick<ProfileRow, 'sortOrder' | 'isActive' | 'points' | 'estimatedMinutes'>>;

/** The panels store Font Awesome class names ("fa-house-chimney"); the console shows a matching icon instead. */
const ICONS: [RegExp, LucideIcon][] = [
  [/id-card|address|user-circle/, IdCard],
  [/(^|[^a-z])car([^a-z]|$)|car-side|auto/, Car],
  [/house|home/, Home],
  [/utensil|food|burger|pizza/, UtensilsCrossed],
  [/plane|travel|luggage|suitcase/, Plane],
  [/heart|health|pulse|stethoscope/, HeartPulse],
  [/pill|medic/, Pill],
  [/hand|beauty|sparkle|wand/, Sparkles],
  [/microchip|chip|cpu|robot/, Cpu],
  [/laptop|computer|desktop/, Laptop],
  [/basketball|football|running|sport|dumbbell/, Dumbbell],
  [/gamepad|game|console/, Gamepad2],
  [/graduation|school|book|educat/, GraduationCap],
  [/user-tie|briefcase|profession/, Briefcase],
  [/dollar|money|coin|bank|financ|wallet/, Banknote],
  [/people|users|family|parent/, Users],
  [/cart|shopping|bag/, ShoppingCart],
  [/building|column/, Building2],
  [/shirt|fashion/, Shirt],
  [/martini|wine|glass/, Wine],
  [/beer|tobacco|smok/, Beer],
  [/camera|photo/, Camera],
  [/film|movie|video|tv/, Film],
  [/broom|clean|spray/, SprayCan],
  [/paw|pet|dog|cat/, Dog],
  [/gem|luxury|diamond/, Gem],
  [/clipboard|survey|list/, ClipboardList],
  [/baby|child|teen/, Baby],
  [/trophy|award/, Trophy],
  [/read|news/, BookOpen],
];
const HUES = [
  'var(--v1)',
  '#0ea5e9',
  '#14b8a6',
  '#f59e0b',
  'var(--v3)',
  'var(--v2)',
  '#ef4444',
  '#22c55e',
  '#f97316',
];
function ProfileIcon({ p }: { p: ProfileRow }) {
  const key = `${p.icon ?? ''} ${p.slug}`.toLowerCase();
  const Icon = ICONS.find(([re]) => re.test(key))?.[1] ?? ClipboardList;
  const hue = HUES[[...p.slug].reduce((s, ch) => s + ch.charCodeAt(0), 0) % HUES.length];
  return (
    <span
      className="grid size-9 shrink-0 place-items-center rounded-xl"
      style={{ background: `color-mix(in oklab, ${hue} 14%, transparent)`, color: hue }}
      aria-hidden
    >
      <Icon className="size-[18px]" />
    </span>
  );
}

/** About 15 seconds a question, rounded up to whole minutes. */
const guessMinutes = (questions: number) => Math.max(1, Math.ceil(questions / 4));
type Flag = 'off' | 'minutes' | 'low' | 'unstarted' | 'empty';
const FLAG: Record<Flag, string> = {
  off: 'Switched off',
  minutes: 'No minutes set',
  low: 'Low finish rate',
  unstarted: 'Nobody started',
  empty: 'No questions',
};
function flags(p: ProfileRow, c?: CompletionRow): Flag[] {
  const f: Flag[] = [];
  if (!p.isActive) f.push('off');
  if (!p.questions) f.push('empty');
  if (p.questions && !p.estimatedMinutes) f.push('minutes');
  const r = rate(c);
  if (c && c.started >= 5 && r !== null && r < 40) f.push('low');
  if (c && p.isActive && p.questions && c.members > 0 && c.started === 0) f.push('unstarted');
  return f;
}
const toneFor = (r: number | null) =>
  r === null ? 'bg-fg-3/30' : r >= 70 ? 'bg-teal' : r >= 40 ? 'bg-warn' : 'bg-danger';

const COLUMNS: { key: SortKey; label: string; className?: string; title?: string }[] = [
  { key: 'name', label: 'Profile' },
  { key: 'questions', label: 'Questions', className: 'text-right' },
  { key: 'points', label: 'Points' },
  { key: 'minutes', label: 'Minutes' },
  { key: 'rate', label: 'Finish rate', className: 'w-56' },
  {
    key: 'stop',
    label: 'First unanswered question',
    title:
      'For members who started but did not finish: the first question, in list order, without a saved answer. A follow-up or optional question here can mean it was never shown or was skipped, not that members left there.',
  },
  { key: 'status', label: 'Status' },
];
const FILTER_LABEL: Record<FilterKey, string> = {
  status: 'Status',
  rate: 'Finish rate',
  points: 'Points',
  minutes: 'Minutes',
};

/** What the question bank says about an unanswered question: follow-up, optional, no answer options. */
function StopNotes({ q }: { q?: StopInfo }) {
  const notes = stopNotes(q);
  if (!notes.length) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {notes.map((n) => (
        <span
          key={n.text}
          title={
            q?.parentLabel && n.text.startsWith('Follow-up') ? `Depends on: ${q.parentLabel}` : undefined
          }
          className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium ${n.tone === 'warn' ? 'bg-warn-soft text-warn' : 'bg-surface-2 text-fg-2'}`}
        >
          {n.text}
        </span>
      ))}
    </span>
  );
}

/**
 * Profiles of one segment in one list (Kunal, 30 Nov 2026): icon, name, questions, points, minutes, finish rate, the
 * first unanswered question, problem flags with quick fixes, and On/Off. Drag rows (or use the arrows) to reorder.
 * Every column sorts and four filters narrow the list (28 Dec 2026); neither changes the order members see.
 * Changes collect in a Save bar and go to the panel together, with one reason for the audit log.
 */
export function ProfileRows({
  rows,
  completion,
  canEdit,
  filter,
  stops,
}: {
  rows: ProfileRow[];
  completion: CompletionRow[];
  /** Question bank facts by question key; empty while the panel's bank is still being read. */
  stops: Record<string, StopInfo>;
  canEdit: boolean;
  filter: 'all' | 'attention' | 'off' | 'low';
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [order, setOrder] = useState<string[]>(() =>
    [...rows].sort((a, b) => a.sortOrder - b.sortOrder).map((r) => r.id),
  );
  const [edits, setEdits] = useState<Record<string, Patch>>({});
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort | null>(null);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [ticked, setTicked] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [drag, setDrag] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const bySlug = useMemo(() => new Map(completion.map((c) => [c.slug, c])), [completion]);
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);

  useEffect(() => {
    setOrder([...rows].sort((a, b) => a.sortOrder - b.sortOrder).map((r) => r.id));
    setEdits({});
  }, [rows]);

  const cur = (id: string): ProfileRow => ({ ...byId.get(id)!, ...edits[id] });
  const set = (id: string, patch: Patch) => setEdits((e) => ({ ...e, [id]: { ...e[id], ...patch } }));
  const move = (from: number, to: number) =>
    setOrder((o) => {
      if (to < 0 || to >= o.length) return o;
      const n = [...o];
      const [x] = n.splice(from, 1);
      n.splice(to, 0, x);
      return n;
    });
  // the order on screen becomes sortOrder 1..n for every row whose place changed
  const orderChanges = order
    .map((id, i) => ({ id, sortOrder: i + 1 }))
    .filter(({ id, sortOrder }) => {
      const orig = [...rows].sort((a, b) => a.sortOrder - b.sortOrder).findIndex((r) => r.id === id) + 1;
      return orig !== sortOrder;
    });
  const changed = new Set([
    ...Object.keys(edits).filter((id) => Object.keys(edits[id]).length),
    ...orderChanges.map((o) => o.id),
  ]);

  const saveAll = () =>
    start(async () => {
      let done = 0;
      const failed: string[] = [];
      for (const id of changed) {
        const patch: Record<string, unknown> = { ...edits[id] };
        const o = orderChanges.find((x) => x.id === id);
        if (o) patch.sortOrder = o.sortOrder;
        patch.reason = reason.trim();
        const r = await profileSaveAction(id, patch);
        if (r.ok) done++;
        else failed.push(`${byId.get(id)?.name}: ${r.error}`);
      }
      if (done) toast.success(`Saved ${done} profile${done === 1 ? '' : 's'}`);
      if (failed.length) toast.error(`${failed.length} not saved. ${failed[0]}`);
      if (!failed.length) setReason('');
      router.refresh();
    });

  const visible = order.map(cur).filter((p) => {
    // the saved values decide, so a row being edited does not jump out of the list
    if (!matchesFilters(byId.get(p.id)!, bySlug.get(p.slug), filters)) return false;
    const f = flags(p, bySlug.get(p.slug));
    if (q && !`${p.name} ${p.slug}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (filter === 'attention') return f.some((x) => x !== 'off');
    if (filter === 'off') return !p.isActive;
    if (filter === 'low') return f.includes('low') || f.includes('unstarted');
    return true;
  });
  const shown = sortProfiles(
    visible.map((p) => byId.get(p.id)!),
    bySlug,
    sort,
  ).map((p) => p.id);
  const filtered = Object.values(filters).some(Boolean);
  const reorderable = canEdit && !q && filter === 'all' && !sort && !filtered;
  // first press ascending for names and descending for numbers, second press the other way, third press off
  const press = (key: SortKey) =>
    setSort((s) => {
      const first = key === 'name' ? 'asc' : 'desc';
      if (s?.key !== key) return { key, dir: first };
      return s.dir === first ? { key, dir: first === 'asc' ? 'desc' : 'asc' } : null;
    });
  const open = openId ? cur(openId) : null;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
        <label className="relative min-w-56 grow">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-3"
            aria-hidden
          />
          <input
            className={`${input} w-full pl-9`}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find a profile"
            aria-label="Find a profile"
          />
        </label>
        {(Object.keys(FILTER_OPTIONS) as FilterKey[]).map((k) => (
          <span key={k} className="w-44">
            <select
              aria-label={FILTER_LABEL[k]}
              className={`${input} ${filters[k] ? 'border-accent' : ''}`}
              value={filters[k]}
              onChange={(e) => setFilters((f) => ({ ...f, [k]: e.target.value }))}
            >
              {FILTER_OPTIONS[k].map(([v, label]) => (
                <option key={v} value={v}>
                  {v && k !== 'status' ? `${FILTER_LABEL[k]}: ${label}` : label}
                </option>
              ))}
            </select>
          </span>
        ))}
        {sort || filtered ? (
          <button
            className={btn.ghost}
            onClick={() => {
              setSort(null);
              setFilters(NO_FILTERS);
            }}
          >
            Back to member order
          </button>
        ) : null}
        {ticked.length && canEdit ? (
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="font-semibold">{ticked.length} ticked</span>
            <button
              className={btn.secondary}
              onClick={() => (ticked.forEach((id) => set(id, { isActive: true })), setTicked([]))}
            >
              Switch on
            </button>
            <button
              className={btn.secondary}
              onClick={() => (ticked.forEach((id) => set(id, { isActive: false })), setTicked([]))}
            >
              Switch off
            </button>
            <button className={btn.ghost} onClick={() => setTicked([])} aria-label="Clear ticks">
              <X className="size-4" aria-hidden />
            </button>
          </div>
        ) : null}
      </div>
      <div className="dt-wrap" data-cards="">
        <table className="dt md:min-w-[980px]" data-cards="">
          <thead>
            <tr>
              <th className="w-16 px-4 py-2.5">
                {canEdit ? (
                  <input
                    type="checkbox"
                    aria-label="Tick all shown"
                    checked={shown.length > 0 && shown.every((id) => ticked.includes(id))}
                    onChange={(e) => setTicked(e.target.checked ? shown : [])}
                  />
                ) : null}
              </th>
              {COLUMNS.map((col) => {
                const on = sort?.key === col.key;
                const Arrow = on ? (sort.dir === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                    className={`px-3 py-2.5 font-semibold ${col.className ?? ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => press(col.key)}
                      title={col.title}
                      className={`inline-flex items-center gap-1 text-left font-semibold uppercase tracking-wide hover:text-fg ${on ? 'text-accent' : ''}`}
                    >
                      {col.label}
                      <Arrow className={`size-3 shrink-0 ${on ? '' : 'opacity-40'}`} aria-hidden />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((id) => {
              const p = cur(id);
              const c = bySlug.get(p.slug);
              const r = rate(c);
              const f = flags(p, c);
              const idx = order.indexOf(id);
              return (
                <tr
                  key={id}
                  draggable={reorderable}
                  onDragStart={() => setDrag(id)}
                  onDragOver={(e) => reorderable && e.preventDefault()}
                  onDrop={() => drag && drag !== id && move(order.indexOf(drag), idx)}
                  onDragEnd={() => setDrag(null)}
                  className={`border-b border-border/70 align-middle transition hover:bg-surface-2/60 ${changed.has(id) ? 'bg-[color-mix(in_oklab,var(--accent)_5%,transparent)]' : ''} ${drag === id ? 'opacity-50' : ''}`}
                >
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-1.5">
                      {canEdit ? (
                        <input
                          type="checkbox"
                          aria-label={`Tick ${p.name}`}
                          checked={ticked.includes(id)}
                          onChange={(e) =>
                            setTicked((t) => (e.target.checked ? [...t, id] : t.filter((x) => x !== id)))
                          }
                        />
                      ) : null}
                      {reorderable ? (
                        <span className="flex flex-col text-fg-3">
                          <button
                            className="hover:text-fg"
                            onClick={() => move(idx, idx - 1)}
                            aria-label={`Move ${p.name} up`}
                          >
                            <ArrowUp className="size-3" aria-hidden />
                          </button>
                          <GripVertical className="size-3.5 cursor-grab" aria-hidden />
                          <button
                            className="hover:text-fg"
                            onClick={() => move(idx, idx + 1)}
                            aria-label={`Move ${p.name} down`}
                          >
                            <ArrowDown className="size-3" aria-hidden />
                          </button>
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-3">
                      <span className="num w-5 text-right text-[11px] text-fg-3">{idx + 1}</span>
                      <ProfileIcon p={p} />
                      <div className="min-w-0">
                        <button
                          className="text-left font-medium capitalize text-fg hover:text-accent hover:underline"
                          onClick={() => setOpenId(id)}
                        >
                          {p.name}
                        </button>
                        <div className="font-mono text-[10.5px] text-fg-3">{p.slug}</div>
                        {f.filter((x) => x !== 'off').length ? (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {f
                              .filter((x) => x !== 'off')
                              .map((x) => (
                                <span
                                  key={x}
                                  className="inline-flex items-center gap-1 rounded-full bg-warn-soft px-2 py-0.5 text-[10.5px] font-medium text-warn"
                                >
                                  <AlertTriangle className="size-3" aria-hidden />
                                  {FLAG[x]}
                                  {x === 'minutes' && canEdit ? (
                                    <button
                                      className="ml-0.5 underline"
                                      onClick={() => set(id, { estimatedMinutes: guessMinutes(p.questions) })}
                                    >
                                      set ~{guessMinutes(p.questions)} min
                                    </button>
                                  ) : null}
                                </span>
                              ))}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td data-l="Questions" data-k="num" className="num px-3 py-2.5 text-right">
                    {fmt(p.questions)}
                    <Link
                      href={`/questionnaires?${new URLSearchParams({ category: p.category, slug: p.slug })}`}
                      className="ml-2 inline-flex items-center gap-0.5 whitespace-nowrap rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent hover:underline"
                      title="Add or move questions in this profile (Questionnaire builder, a second admin approves)"
                    >
                      <Plus className="size-3" aria-hidden /> Add question
                    </Link>
                  </td>
                  <td data-l="Points" className="px-3 py-2.5">
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      placeholder="50"
                      disabled={!canEdit}
                      value={p.points ?? ''}
                      onChange={(e) =>
                        set(id, { points: e.target.value === '' ? null : Number(e.target.value) })
                      }
                      className={`${input} w-20 py-1`}
                      aria-label={`Points for ${p.name}`}
                    />
                  </td>
                  <td data-l="Minutes" className="px-3 py-2.5">
                    <input
                      type="number"
                      min={1}
                      max={120}
                      disabled={!canEdit}
                      value={p.estimatedMinutes ?? ''}
                      onChange={(e) =>
                        set(id, { estimatedMinutes: e.target.value === '' ? null : Number(e.target.value) })
                      }
                      className={`${input} w-16 py-1`}
                      aria-label={`Minutes for ${p.name}`}
                    />
                  </td>
                  <td data-l="Finish rate" className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-24 overflow-hidden rounded-full bg-surface-2">
                        <span
                          className={`block h-full rounded-full ${toneFor(r)}`}
                          style={{ width: `${r ?? 0}%` }}
                        />
                      </span>
                      <span className="num w-10 text-[12px] font-semibold">{r === null ? '—' : `${r}%`}</span>
                    </div>
                    <div className="text-[10.5px] text-fg-3">
                      {c ? `${fmt(c.finished)} of ${fmt(c.started)} who started` : 'no data'}
                    </div>
                  </td>
                  <td data-l="First unanswered question" className="px-3 py-2.5">
                    {c?.dropOff ? (
                      <div className="max-w-64">
                        <Link
                          href={`/question-bank/${encodeURIComponent(c.dropOff.question)}`}
                          className="inline-flex max-w-44 items-center gap-1 truncate rounded-full border border-border px-2 py-0.5 font-mono text-[11px] text-fg-2 hover:border-accent/50 hover:text-accent"
                          title="Open this question in the Question bank"
                        >
                          {c.dropOff.question}{' '}
                          <span className="num text-fg-3">({fmt(c.dropOff.members)})</span>
                        </Link>
                        {stops[c.dropOff.question]?.label ? (
                          <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-snug text-fg-2">
                            {stops[c.dropOff.question]!.label}
                          </span>
                        ) : null}
                        <StopNotes q={stops[c.dropOff.question]} />
                      </div>
                    ) : (
                      <span className="text-fg-3">—</span>
                    )}
                  </td>
                  <td data-l="Status" className="px-3 py-2.5">
                    <button
                      role="switch"
                      aria-checked={p.isActive}
                      disabled={!canEdit}
                      onClick={() => set(id, { isActive: !p.isActive })}
                      className={`relative h-6 w-11 rounded-full transition ${p.isActive ? 'bg-teal' : 'bg-fg-3/30'}`}
                      aria-label={`${p.name} is ${p.isActive ? 'on' : 'off'}`}
                    >
                      <span
                        className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition ${p.isActive ? 'left-[22px]' : 'left-0.5'}`}
                      />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {shown.length === 0 ? <p className="px-5 py-8 text-center text-fg-3">No profile matches.</p> : null}
      </div>

      {changed.size > 0 && canEdit ? (
        <div className="sticky bottom-4 z-30 mx-5 my-3 flex flex-wrap items-center gap-3 rounded-2xl border border-accent/40 bg-surface/95 px-4 py-3 shadow-lift backdrop-blur">
          <span className="font-semibold">
            {changed.size} change{changed.size === 1 ? '' : 's'} not saved
          </span>
          <div className="min-w-56 grow">
            <input
              className={input}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason (goes into the audit log), e.g. New order for the winter campaign"
              aria-label="Reason"
            />
          </div>
          <button className={btn.primary} disabled={pending || reason.trim().length < 5} onClick={saveAll}>
            Save changes ({changed.size})
          </button>
          <button
            className={btn.ghost}
            onClick={() => {
              setEdits({});
              setOrder([...rows].sort((a, b) => a.sortOrder - b.sortOrder).map((r) => r.id));
            }}
          >
            Undo all
          </button>
        </div>
      ) : null}

      {open ? (
        <ProfilePanel
          p={open}
          c={bySlug.get(open.slug)}
          canEdit={canEdit}
          info={stops}
          set={(patch) => set(open.id, patch)}
          onClose={() => setOpenId(null)}
        />
      ) : null}
    </>
  );
}

/** Side panel: the profile's funnel, where members stop, and its settings (changes join the Save bar). */
function ProfilePanel({
  p,
  c,
  canEdit,
  info,
  set,
  onClose,
}: {
  p: ProfileRow;
  c?: CompletionRow;
  canEdit: boolean;
  info: Record<string, StopInfo>;
  set: (patch: Patch) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const r = rate(c);
  const steps = c
    ? [
        { label: 'Members in the segment', n: c.members },
        { label: 'Started (answered one or more)', n: c.started },
        { label: 'Finished', n: c.finished },
      ]
    : [];
  const max = Math.max(1, ...steps.map((s) => s.n));
  const stops = c?.stops ?? (c?.dropOff ? [c.dropOff] : []);
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={p.name}>
      <button
        className="absolute inset-0 bg-black/20 backdrop-blur-[1px]"
        onClick={onClose}
        aria-label="Close"
      />
      <aside className="rise relative flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-border bg-surface shadow-lift">
        <div className="flex items-start gap-3 border-b border-border px-5 py-4">
          <ProfileIcon p={p} />
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-semibold capitalize">{p.name}</h2>
            <p className="font-mono text-[11px] text-fg-3">
              {p.slug} · {p.category}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <Badge tone={p.isActive ? 'teal' : 'neutral'}>{p.isActive ? 'On' : 'Off'}</Badge>
              <Badge>{fmt(p.questions)} questions</Badge>
              {r !== null ? (
                <Badge tone={r >= 70 ? 'teal' : r >= 40 ? 'warn' : 'danger'}>{r}% finish</Badge>
              ) : null}
            </div>
          </div>
          <button className={btn.ghost} onClick={onClose} aria-label="Close">
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="grid gap-3 border-b border-border px-5 py-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-fg-3">Funnel</p>
          {steps.length ? (
            steps.map((s) => (
              <div key={s.label}>
                <div className="flex justify-between text-[12px]">
                  <span>{s.label}</span>
                  <span className="num font-semibold">{fmt(s.n)}</span>
                </div>
                <span className="mt-1 block h-2.5 overflow-hidden rounded-full bg-surface-2">
                  <span
                    className="block h-full rounded-full bg-accent"
                    style={{ width: `${(s.n / max) * 100}%` }}
                  />
                </span>
              </div>
            ))
          ) : (
            <p className="text-[13px] text-fg-3">No completion data from the panel.</p>
          )}
        </div>
        <div className="grid gap-2 border-b border-border px-5 py-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-fg-3">
            First unanswered question
          </p>
          <p className="text-[12px] text-fg-3">
            Of members who started and did not finish. A follow-up or optional question may never have been
            shown to them, or was skipped.
          </p>
          {stops.length ? (
            stops.map((s) => (
              <Link
                key={s.question}
                href={`/question-bank/${encodeURIComponent(s.question)}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2 text-[12.5px] hover:border-accent/50"
              >
                <span className="min-w-0">
                  <span className="font-mono">{s.question}</span>
                  {info[s.question]?.label ? (
                    <span className="block text-[12px] text-fg-2">{info[s.question]!.label}</span>
                  ) : null}
                  <StopNotes q={info[s.question]} />
                </span>
                <span className="shrink-0 text-fg-3">
                  {fmt(s.members)} members · <span className="text-accent">open question</span>
                </span>
              </Link>
            ))
          ) : (
            <p className="text-[13px] text-fg-3">Nobody stopped part-way.</p>
          )}
        </div>
        <div className="grid gap-3 px-5 py-4 text-[13px]">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-fg-3">Settings</p>
          <label className="flex items-center justify-between gap-3">
            Points on finishing (empty = 50)
            <input
              type="number"
              min={0}
              max={10000}
              disabled={!canEdit}
              value={p.points ?? ''}
              placeholder="50"
              onChange={(e) => set({ points: e.target.value === '' ? null : Number(e.target.value) })}
              className={`${input} w-24`}
            />
          </label>
          <label className="flex items-center justify-between gap-3">
            Minutes it takes
            <span className="flex items-center gap-2">
              {canEdit ? (
                <button
                  className="text-[12px] text-accent"
                  onClick={() => set({ estimatedMinutes: guessMinutes(p.questions) })}
                >
                  estimate ~{guessMinutes(p.questions)}
                </button>
              ) : null}
              <input
                type="number"
                min={1}
                max={120}
                disabled={!canEdit}
                value={p.estimatedMinutes ?? ''}
                onChange={(e) =>
                  set({ estimatedMinutes: e.target.value === '' ? null : Number(e.target.value) })
                }
                className={`${input} w-24`}
              />
            </span>
          </label>
          <label className="flex items-center justify-between gap-3">
            Shown to members
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={p.isActive}
              onChange={(e) => set({ isActive: e.target.checked })}
            />
          </label>
          <p className="text-[12px] text-fg-3">Changes join the Save bar under the list.</p>
          <Link className={`${btn.secondary} w-fit`} href="/questions">
            Edit its questions
          </Link>
        </div>
      </aside>
    </div>,
    document.body,
  );
}
