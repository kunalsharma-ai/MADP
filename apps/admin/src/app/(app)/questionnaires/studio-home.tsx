'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import type { BankQuestion } from '@madp/contracts';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FileStack,
  MousePointerClick,
  PencilRuler,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { startDraftAction } from '@/app/questionnaire-actions';
import { TopicInfo } from '@/components/screen-info';
import { DownloadMenu } from '@/components/files';
import { btn, fmtDate, pill } from '@/components/ui';
import { cn } from '@/lib/cn';
import {
  folderIcon,
  folderName,
  folderTone,
  isTeen,
  segmentName,
  segmentTone,
} from '../question-bank/bank-meta';
import { STATUS_LABEL, type DraftSummary } from './shared';
import { minutesFor } from './timing';
import { mixIn } from '@/lib/look';
import { MadpSpin } from '@/components/madp-logo';

export interface ProfileCard {
  id: string;
  slug: string;
  name: string;
  category: string;
  questions: number;
  isActive?: boolean;
  estimatedMinutes?: number | null;
}

/** The three steps every change goes through, so the screen always says where you are. */
export function StepGuide({ at }: { at: 0 | 1 | 2 | 3 }) {
  const steps = [
    {
      icon: MousePointerClick,
      title: 'Pick a profile',
      text: 'Start a draft from the one you want to change.',
    },
    { icon: PencilRuler, title: 'Make your changes', text: 'Pages, questions and when each one shows.' },
    {
      icon: ShieldCheck,
      title: 'Get it approved',
      text: 'A second admin checks it, then it goes to the panel.',
    },
  ];
  return (
    <ol className="grid gap-3 sm:grid-cols-3">
      {steps.map((s, i) => {
        const done = at > i + 1 || at === 3;
        const now = at === i + 1;
        return (
          <li
            key={s.title}
            className={cn(
              'rise relative flex items-start gap-3 overflow-hidden rounded-2xl border bg-surface p-4 shadow-soft',
              now ? 'border-transparent ring-2 ring-accent/50' : 'border-border/80',
            )}
            style={{ animationDelay: `${i * 70}ms` }}
          >
            <span
              className={cn(
                'grid size-10 shrink-0 place-items-center rounded-xl text-white shadow-lift',
                done
                  ? 'bg-gradient-to-br from-[#34d399] to-[#059669]'
                  : now
                    ? 'bg-gradient-to-br from-[var(--v1-soft)] to-[var(--v2-ink)]'
                    : 'bg-gradient-to-br from-[#cbd5e1] to-[#94a3b8]',
              )}
            >
              {done ? (
                <CheckCircle2 className="size-5" aria-hidden />
              ) : (
                <s.icon className="size-5" aria-hidden />
              )}
            </span>
            <span className="min-w-0">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-fg-3">
                Step {i + 1}
              </span>
              <span className="block text-[14px] font-semibold text-fg">{s.title}</span>
              <span className="block text-[12px] text-fg-3">{s.text}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const byWording = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare;
const COLUMNS: {
  key: string;
  title: string;
  statuses: DraftSummary['status'][];
  from: string;
  to: string;
}[] = [
  { key: 'draft', title: 'Being changed', statuses: ['draft', 'rejected'], from: 'var(--v1-soft)', to: 'var(--v1)' },
  { key: 'review', title: 'Waiting for approval', statuses: ['review'], from: '#fbbf24', to: '#f97316' },
  {
    key: 'approved',
    title: 'Approved, ready to send',
    statuses: ['approved'],
    from: '#38bdf8',
    to: '#0284c7',
  },
  { key: 'applied', title: 'Sent to the panel', statuses: ['applied'], from: '#34d399', to: '#059669' },
];

export function StudioHome({
  brand,
  profiles,
  drafts,
  bank,
  error,
  startAt,
}: {
  brand: string;
  profiles: ProfileCard[];
  drafts: DraftSummary[];
  bank: BankQuestion[];
  error?: string;
  /** Opened from an "Add to profile" link: this profile's start dialog opens at once, with the question to add. */
  startAt?: { category: string; slug: string; add?: string };
}) {
  const segments = useMemo(
    () => [...new Set(profiles.map((p) => p.category))].sort((a, b) => a.localeCompare(b)),
    [profiles],
  );
  const [segment, setSegment] = useState<string | null>(null);
  const [find, setFind] = useState('');
  const open = new Map(
    drafts
      .filter((d) => ['draft', 'review', 'approved'].includes(d.status))
      .map((d) => [`${d.category}|${d.slug}`, d]),
  );
  const target = startAt
    ? (profiles.find(
        (p) => p.slug.toLowerCase() === startAt.slug.toLowerCase() && p.category.toLowerCase() === startAt.category.toLowerCase(),
      ) ?? null)
    : null;
  const targetDraft = target ? open.get(`${target.category}|${target.slug}`) : undefined;
  const [picked, setPicked] = useState<ProfileCard | null>(target && !targetDraft ? target : null);
  const [adding, setAdding] = useState<string | undefined>(startAt?.add);
  const shownProfiles = profiles.filter((p) => !segment || p.category === segment);
  const nameOf = (tag: string) => {
    const [slug, cat] = [tag.replace(/ \(.*\)$/, ''), tag.match(/\((.*)\)$/)?.[1] ?? ''];
    return profiles.find((p) => p.slug === slug && p.category === cat) ?? null;
  };
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length
    ? bank
        .filter((q) => words.every((w) => `${q.name} ${q.label}`.toLowerCase().includes(w)))
        .sort((a, b) => byWording(a.label || a.name, b.label || b.name))
        .slice(0, 8)
    : [];
  const done = drafts.filter((d) => d.status === 'discarded');

  return (
    <div className="grid gap-5">
      {error ? (
        <p className="rounded-2xl bg-danger-soft px-4 py-3 text-[13px] font-medium text-danger" role="alert">
          {error}
        </p>
      ) : null}
      {startAt && targetDraft ? (
        <p className="rounded-2xl bg-accent-soft px-4 py-3 text-[13px] text-accent" role="status">
          {cap(targetDraft.name)} already has an open draft. Open it and press <b>Add a question</b> on the page you want
          {startAt.add ? (
            <>
              {' '}(search for <b>{startAt.add}</b>)
            </>
          ) : null}
          .{' '}
          <Link href={`/questionnaires/${targetDraft.id}`} className="font-semibold underline">
            Open the draft
          </Link>
        </p>
      ) : startAt && !target ? (
        <p className="rounded-2xl bg-warn-soft px-4 py-3 text-[13px] text-warn" role="status">
          {brand.toUpperCase()} has no {startAt.slug} profile in {startAt.category}. Check the brand picked at the top.
        </p>
      ) : null}
      <StepGuide at={1} />

      {/* 17. Find any question */}
      <section className="rise relative rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-fg-3"
            aria-hidden
          />
          <input
            value={find}
            onChange={(e) => setFind(e.target.value)}
            placeholder="Where is a question asked? Type its wording or key"
            aria-label="Find a question"
            className="h-11 w-full rounded-xl border border-border bg-surface-2/60 pl-10 pr-10 text-[14px] text-fg outline-none transition focus:border-accent focus:bg-surface focus:ring-4 focus:ring-accent/15"
          />
          {find ? (
            <button
              type="button"
              onClick={() => setFind('')}
              aria-label="Clear"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-fg-3 hover:bg-surface-2"
            >
              <X className="size-4" />
            </button>
          ) : null}
        </div>
        {words.length ? (
          <ul className="pop-in mt-3 grid gap-1.5">
            {hits.length === 0 ? <li className="text-[13px] text-fg-3">No question matches.</li> : null}
            {hits.map((q) => (
              <li
                key={q.name}
                className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-2/60 px-3 py-2 text-[13px]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-fg">{q.label || q.name}</span>
                  <span className="font-mono text-[11px] text-fg-3">{q.name}</span>
                </span>
                {q.profiles.length ? (
                  q.profiles.map((t) => {
                    const p = nameOf(t);
                    return p ? (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setPicked(p)}
                        className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[12px] font-semibold text-accent hover:underline"
                      >
                        {cap(p.name)} · {segmentName(p.category)}
                      </button>
                    ) : (
                      <span key={t} className="rounded-full bg-surface px-2.5 py-0.5 text-[12px] text-fg-2">
                        {t}
                      </span>
                    );
                  })
                ) : (
                  <span className="rounded-full bg-warn-soft px-2.5 py-0.5 text-[12px] font-semibold text-warn">
                    Not on any profile
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {/* 2 + 10. Profiles as cards: each one is a ready starting point */}
      <section className="rise rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <FileStack className="size-4 text-accent" aria-hidden />
          <h2 className="text-[14px] font-semibold text-fg">Profiles on {brand.toUpperCase()}</h2>
          <TopicInfo
            title="Profiles"
            help={{
              why: 'A profile is a set of pages of questions members fill in, like “Automobile” or “Lifestyle and food”.',
              where: 'These are the profiles the panel has right now, for the brand picked at the top.',
              how: [
                'Click a card to start a draft from it. The panel does not change until the draft is approved.',
                'Use any card as a template: start from it and change what you need.',
              ],
            }}
          />
          <span className="ml-auto flex flex-wrap gap-1.5">
            <button type="button" className={pill(!segment)} onClick={() => setSegment(null)}>
              All {profiles.length}
            </button>
            {segments.map((s) => (
              <button
                key={s}
                type="button"
                className={pill(segment === s)}
                onClick={() => setSegment(segment === s ? null : s)}
              >
                {segmentName(s)} {profiles.filter((p) => p.category === s).length}
              </button>
            ))}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {shownProfiles.map((p, i) => {
            const Icon = folderIcon(p.slug);
            const [from, to] = folderTone(p.slug);
            const d = open.get(`${p.category}|${p.slug}`);
            const mins = p.estimatedMinutes ?? minutesFor(p.questions);
            return (
              <div
                key={p.id}
                className="rise group relative overflow-hidden rounded-2xl border border-border/70 p-4 transition hover:-translate-y-0.5 hover:shadow-lift"
                style={{
                  animationDelay: `${Math.min(i, 12) * 30}ms`,
                  backgroundImage: `linear-gradient(135deg, ${mixIn(from, 12)}, ${mixIn(to, 4)})`,
                }}
              >
                <span
                  className="absolute -right-5 -top-5 size-20 rounded-full opacity-20 transition group-hover:scale-125"
                  style={{ backgroundImage: `linear-gradient(135deg, ${from}, ${to})` }}
                  aria-hidden
                />
                <div className="relative flex items-start gap-3">
                  <span
                    className="grid size-11 shrink-0 place-items-center rounded-xl text-white shadow-lift transition group-hover:rotate-[-6deg]"
                    style={{ backgroundImage: `linear-gradient(135deg, ${from}, ${to})` }}
                  >
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-semibold text-fg">{cap(p.name)}</span>
                    <span
                      className={cn(
                        'mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1',
                        segmentTone(p.category),
                      )}
                    >
                      {segmentName(p.category)}
                    </span>
                  </span>
                </div>
                <p className="relative mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-fg-2">
                  <span>
                    <b className="text-fg">{p.questions}</b> questions
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="size-3.5" aria-hidden /> about {mins} min
                  </span>
                  {p.isActive === false ? (
                    <span className="font-semibold text-warn">Hidden on the panel</span>
                  ) : null}
                </p>
                <div className="relative mt-3">
                  {d ? (
                    <Link
                      href={`/questionnaires/${d.id}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-surface px-3 py-1.5 text-[12.5px] font-semibold text-accent shadow-soft hover:-translate-y-px"
                    >
                      Open its draft ({STATUS_LABEL[d.status].toLowerCase()}){' '}
                      <ArrowRight className="size-4" />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPicked(p)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[var(--v1)] to-[var(--v2)] px-3 py-1.5 text-[12.5px] font-semibold text-white shadow-lift transition hover:-translate-y-px"
                    >
                      <Sparkles className="size-4" aria-hidden /> Change this profile
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 8. Drafts board */}
      <section className="rise rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Send className="size-4 text-accent" aria-hidden />
          <h2 className="text-[14px] font-semibold text-fg">Drafts</h2>
          <span className="text-[12px] text-fg-3">Every change, from first edit to the panel.</span>
          <div className="ml-auto">
            <DownloadMenu
              screen="questionnaires"
              title="Questionnaire drafts"
              columns={[
                { key: 'name', label: 'Profile' },
                { key: 'segment', label: 'Segment' },
                { key: 'status', label: 'Status' },
                { key: 'changes', label: 'Changes', type: 'number' },
                { key: 'errors', label: 'To fix', type: 'number' },
                { key: 'note', label: 'Note' },
                { key: 'updated', label: 'Updated', type: 'date' },
              ]}
              rows={drafts.map((d) => ({
                name: d.name,
                segment: d.category,
                status: STATUS_LABEL[d.status],
                changes: d.changes,
                errors: d.errors,
                note: d.note,
                updated: d.updatedAt,
              }))}
            />
          </div>
        </div>
        {drafts.length === 0 ? (
          <EmptyGuide />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {COLUMNS.map((c) => {
              const list = drafts.filter((d) => c.statuses.includes(d.status));
              return (
                <div key={c.key} className="rounded-2xl bg-surface-2/60 p-3">
                  <p className="mb-2 flex items-center gap-2 text-[12.5px] font-semibold text-fg">
                    <span
                      className="size-2.5 rounded-full"
                      style={{ backgroundImage: `linear-gradient(135deg, ${c.from}, ${c.to})` }}
                      aria-hidden
                    />
                    {c.title}
                    <span className="ml-auto rounded-full bg-surface px-2 text-[11px] text-fg-3">
                      {list.length}
                    </span>
                  </p>
                  <ul className="grid gap-2">
                    {list.length === 0 ? <li className="px-1 text-[12px] text-fg-3">Nothing here</li> : null}
                    {list.map((d) => (
                      <li key={d.id}>
                        <DraftCard d={d} />
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
        {done.length ? (
          <details className="mt-3 text-[12.5px] text-fg-3">
            <summary className="cursor-pointer">{done.length} discarded drafts</summary>
            <ul className="mt-2 grid gap-1">
              {done.map((d) => (
                <li key={d.id}>
                  <Link href={`/questionnaires/${d.id}`} className="hover:text-accent">
                    {cap(d.name)} · {segmentName(d.category)} · {fmtDate(d.updatedAt)}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      {picked ? (
        <StartDraft
          p={picked}
          add={adding}
          onClose={() => {
            setPicked(null);
            setAdding(undefined);
          }}
        />
      ) : null}
    </div>
  );
}

function DraftCard({ d }: { d: DraftSummary }) {
  return (
    <Link
      href={`/questionnaires/${d.id}`}
      className="block rounded-xl border border-border/80 bg-surface p-3 shadow-soft transition hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-lift"
    >
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-fg">{cap(d.name)}</span>
        <span
          className={cn(
            'rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1',
            segmentTone(d.category),
          )}
        >
          {segmentName(d.category)}
        </span>
      </span>
      {d.note ? <span className="mt-1 line-clamp-2 block text-[12px] text-fg-2">{d.note}</span> : null}
      <span className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
        {d.status === 'rejected' ? (
          <span className="rounded-full bg-danger-soft px-2 py-0.5 font-semibold text-danger">Sent back</span>
        ) : null}
        <span className="rounded-full bg-surface-2 px-2 py-0.5 font-semibold text-fg-2">
          {d.changes} change{d.changes === 1 ? '' : 's'}
        </span>
        {d.errors ? (
          <span className="rounded-full bg-danger-soft px-2 py-0.5 font-semibold text-danger">
            {d.errors} to fix
          </span>
        ) : d.warnings ? (
          <span className="rounded-full bg-warn-soft px-2 py-0.5 font-semibold text-warn">
            {d.warnings} notes
          </span>
        ) : (
          <span className="rounded-full bg-teal-soft px-2 py-0.5 font-semibold text-teal">Checks OK</span>
        )}
        <span className="ml-auto text-fg-3">{fmtDate(d.updatedAt)}</span>
      </span>
    </Link>
  );
}

/** 15. The first-time guide: what a draft is, in three moving pictures. */
function EmptyGuide() {
  const steps = [
    ['1', 'Click “Change this profile” on any card above.'],
    ['2', 'Move questions, add pages, set when each question shows. It saves by itself.'],
    ['3', 'Send it for approval. Once a second admin approves, it goes to the panel.'],
  ];
  return (
    <div className="grid place-items-center gap-4 px-4 py-8 text-center">
      <span className="float-icon grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-[var(--v1-soft)] to-[var(--v2-ink)] text-white shadow-lift">
        <Sparkles className="size-7" aria-hidden />
      </span>
      <div>
        <p className="text-[15px] font-semibold text-fg">No drafts yet. Here is how the first one goes:</p>
        <p className="text-[12.5px] text-fg-3">Nothing reaches members until a second admin says yes.</p>
      </div>
      <ol className="grid w-full max-w-3xl gap-3 sm:grid-cols-3">
        {steps.map(([n, t], i) => (
          <li
            key={n}
            className="rise rounded-2xl border border-border/80 bg-surface-2/50 p-4 text-left text-[13px] text-fg-2"
            style={{ animationDelay: `${300 + i * 400}ms` }}
          >
            <span className="mb-2 grid size-8 place-items-center rounded-full bg-gradient-to-br from-[var(--v1)] to-[var(--v2)] text-[13px] font-bold text-white">
              {n}
            </span>
            {t}
          </li>
        ))}
      </ol>
    </div>
  );
}

function StartDraft({ p, add, onClose }: { p: ProfileCard; add?: string; onClose: () => void }) {
  const [pending, start] = useTransition();
  const ideas = [
    'Ask car questions only of car owners',
    'Shorter profile: fewer questions on page 1',
    'Add new questions from the bank',
    'Fix the order of the pages',
  ];
  const [note, setNote] = useState(add ? `Add the question “${add}”` : '');
  const [failed, setFailed] = useState<string | null>(null);
  // Starting reads the profile and the panel's whole question bank, which can take a while on a big bank: say so.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!pending) return setSlow(false);
    const t = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(t);
  }, [pending]);
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Start a draft"
        onClick={(e) => e.stopPropagation()}
        action={(f) => {
          setFailed(null);
          start(async () => {
            const r = await startDraftAction(f);
            if (r && !r.ok) setFailed(r.error);
          });
        }}
        className="pop-in w-full max-w-lg overflow-hidden rounded-2xl bg-surface shadow-2xl"
      >
        <header className="bg-gradient-to-r from-[var(--v1)] to-[var(--v2)] px-5 py-4 text-white">
          <p className="text-[12px] font-semibold uppercase tracking-wide opacity-80">Start a draft</p>
          <p className="text-[17px] font-semibold">
            {cap(p.name)} · {segmentName(p.category)}
          </p>
          <p className="text-[12.5px] opacity-90">
            {p.questions} questions. The panel stays as it is until a second admin approves your changes.
          </p>
        </header>
        <div className="grid gap-3 px-5 py-4 text-[13px]">
          <input type="hidden" name="category" value={p.category} />
          <input type="hidden" name="slug" value={p.slug} />
          {add ? (
            <>
              <input type="hidden" name="add" value={add} />
              <p className="rounded-xl bg-accent-soft px-3 py-2 text-[12.5px] text-accent">
                <b>{add}</b> goes at the end of the last page. You can move it to any page in the draft.
              </p>
            </>
          ) : null}
          <label className="grid gap-1.5">
            <span className="font-semibold text-fg">What do you want to change? (optional)</span>
            <input
              name="note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              placeholder="e.g. Ask car questions only of car owners"
              className="rounded-xl border border-border bg-surface px-3 py-2"
            />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {ideas.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setNote(t)}
                className="rounded-full bg-surface-2 px-2.5 py-1 text-[12px] text-fg-2 hover:bg-accent-soft hover:text-accent"
              >
                {t}
              </button>
            ))}
          </div>
          {p.category && isTeen(p.category) ? (
            <p className="rounded-xl bg-[var(--p3)] px-3 py-2 text-[12px] text-[#9d174d]">
              Teen profile: tobacco, nicotine, alcohol, health, cosmetic and vehicle questions are refused.
            </p>
          ) : null}
        </div>
        {failed ? (
          <p className="mx-5 mb-3 rounded-xl bg-danger-soft px-3 py-2 text-[12.5px] font-medium text-danger" role="alert">
            The draft could not start: {failed}
          </p>
        ) : pending && slow ? (
          <p className="mx-5 mb-3 rounded-xl bg-accent-soft px-3 py-2 text-[12.5px] text-accent" role="status">
            Reading this profile and the panel’s whole question bank. On a big bank this can take up to a minute; please
            keep this window open.
          </p>
        ) : null}
        <footer className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <button type="button" className={btn.secondary} onClick={onClose}>
            Cancel
          </button>
          <button className={btn.primary} disabled={pending}>
            {pending ? (
              <MadpSpin className="size-4" />
            ) : (
              <Sparkles className="size-4" aria-hidden />
            )}
            Start the draft
          </button>
        </footer>
      </form>
    </div>
  );
}

export const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
export { folderName };
