'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { toast } from 'sonner';
import { AGE_BANDS, type AgeBand, type PanelInfo } from '@madp/contracts';
import {
  AlertTriangle,
  ArrowDownUp,
  BadgeCheck,
  Check,
  ExternalLink,
  LayoutGrid,
  Layers,
  MailWarning,
  MapPinOff,
  Rows3,
  Search,
  ShieldAlert,
  Sparkles,
  Telescope,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { CountUp, TiltCard } from '@/components/dashboard/fx';
import { AGE_LABEL } from '@/components/audience-charts';
import { Flag, countryName } from '@/components/country';
import { DownloadMenu } from '@/components/files';
import { Badge, btn, fmt, input } from '@/components/ui';
import { panelShort } from '@/lib/panel-names';
import { PANEL_TONES } from '@/lib/panel-tones';
import { cn } from '@/lib/cn';
import type { PanellistIssue, PanellistPage, PanellistRow, PanellistSummary } from '@/lib/types';
import { directoryAction, moreAction } from './actions';
import { ISSUES, clean, dirQuery, type DirFilters, type DirSort } from './filters';
import { MadpSpin } from '@/components/madp-logo';

const ISSUE: Record<
  PanellistIssue,
  { label: string; why: string; tone: 'danger' | 'warn' | 'neutral'; icon: LucideIcon }
> = {
  under18_not_teen: {
    label: 'Under 18, not in Teens',
    why: 'Their birth year makes them under 18, but no panel has put them in a minors segment. Check the panel rule or the birth year.',
    tone: 'danger',
    icon: ShieldAlert,
  },
  unverified_email: {
    label: 'E-mail not verified',
    why: 'No panel has a verified e-mail for this person, so messages may not reach them.',
    tone: 'warn',
    icon: MailWarning,
  },
  no_location: {
    label: 'No location',
    why: 'No country is known, so this person drops out of every country filter and map.',
    tone: 'neutral',
    icon: MapPinOff,
  },
  no_birth_year: {
    label: 'No birth year',
    why: 'Age is unknown, so age filters and teen checks cannot include this person.',
    tone: 'neutral',
    icon: AlertTriangle,
  },
};

const SORT_LABEL: Record<DirSort, string> = {
  id: 'Default order',
  newest: 'Newest first',
  oldest_born: 'Oldest first',
  youngest_born: 'Youngest first',
  country: 'Country A–Z',
};

const VIEW_KEY = 'madp.panellists.view';
const year = new Date().getFullYear();
const ageOf = (p: PanellistRow) => (p.birthYear ? year - p.birthYear : null);

function bandOf(age: number | null): AgeBand | null {
  if (age === null) return null;
  if (age < 18) return 'under-18';
  if (age < 25) return '18-24';
  if (age < 35) return '25-34';
  if (age < 45) return '35-44';
  if (age < 55) return '45-54';
  if (age < 65) return '55-64';
  return '65+';
}

const cap = (s: string) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());

/** "MFR member, 27 years, Dasuya, India" */
function describe(p: PanellistRow, panels: PanelInfo[]) {
  const who = p.panels.length
    ? `${p.panels.map((x) => panelShort(x, panels)).join(' + ')} member`
    : 'Not in a panel';
  const age = ageOf(p);
  const where = [p.city, p.state && p.state !== p.city ? p.state : null].filter(Boolean).map((x) => cap(x!));
  if (p.country) where.push(countryName(p.country));
  return [who, age !== null ? `${age} years` : null, where.join(', ') || null].filter(Boolean).join(', ');
}

function Portal({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? createPortal(children, document.body) : null;
}

export function PanellistBoard({
  panels,
  segments,
  initial,
  initialFilters,
}: {
  panels: PanelInfo[];
  segments: { key: string; label: string; minors: boolean }[];
  initial: { page: PanellistPage; summary: PanellistSummary };
  initialFilters: DirFilters;
}) {
  const [f, setF] = useState<DirFilters>(initialFilters);
  const [rows, setRows] = useState(initial.page.items);
  const [next, setNext] = useState({
    cursor: initial.page.nextCursor,
    offset: initial.page.nextOffset ?? null,
  });
  const [summary, setSummary] = useState(initial.summary);
  const [text, setText] = useState(initialFilters.q ?? '');
  const [view, setView] = useState<'cards' | 'table'>('cards');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<PanellistRow | null>(null);
  const [loading, start] = useTransition();
  const [loadingMore, startMore] = useTransition();
  const seq = useRef(0);
  const first = useRef(true);
  const segLabel = useMemo(() => Object.fromEntries(segments.map((s) => [s.key, s.label])), [segments]);

  useEffect(() => {
    try {
      const v = localStorage.getItem(VIEW_KEY);
      if (v === 'table' || v === 'cards') setView(v);
    } catch {
      /* private window */
    }
  }, []);
  const changeView = (v: 'cards' | 'table') => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* private window */
    }
  };

  // Every filter change reloads the list and the totals, and writes the address so the view can be shared.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const n = ++seq.current;
    const qs = dirQuery(f);
    window.history.replaceState(null, '', qs ? `/panellists?${qs}` : '/panellists');
    start(async () => {
      const r = await directoryAction(f);
      if (n !== seq.current) return;
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setRows(r.data.page.items);
      setNext({ cursor: r.data.page.nextCursor, offset: r.data.page.nextOffset ?? null });
      setSummary(r.data.summary);
      setPicked(new Set());
    });
  }, [f]);

  // The search box waits for a short pause in typing.
  useEffect(() => {
    const t = setTimeout(() => {
      const v = text.trim();
      setF((cur) => ((cur.q ?? '') === v ? cur : clean({ ...cur, q: v || undefined })));
    }, 350);
    return () => clearTimeout(t);
  }, [text]);

  const set = useCallback(
    <K extends keyof DirFilters>(k: K, v: DirFilters[K] | undefined) =>
      setF((cur) => clean({ ...cur, [k]: cur[k] === v ? undefined : v })),
    [],
  );
  const reset = () => {
    setText('');
    setF(clean({ sort: f.sort }));
  };

  const loadMore = () =>
    startMore(async () => {
      const r = await moreAction(
        f,
        next.cursor ? { after: next.cursor } : next.offset !== null ? { offset: next.offset } : {},
      );
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setRows((cur) => [...cur, ...r.data.items.filter((x) => !cur.some((c) => c.id === x.id))]);
      setNext({ cursor: r.data.nextCursor, offset: r.data.nextOffset ?? null });
    });

  const togglePick = (id: string) =>
    setPicked((cur) => {
      const s = new Set(cur);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return s;
    });
  const allPicked = rows.length > 0 && rows.every((r) => picked.has(r.id));
  const pickAll = () => setPicked(allPicked ? new Set() : new Set(rows.map((r) => r.id)));

  const active = Object.keys(clean({ ...f, sort: undefined })).length;
  const hasMore = Boolean(next.cursor) || next.offset !== null;
  const dlRows = (picked.size ? rows.filter((r) => picked.has(r.id)) : rows).map((p) => ({
    id: p.id,
    about: describe(p, panels),
    panels: (p.memberships.length ? p.memberships : p.panels.map((x) => ({ panel: x, status: 'active' })))
      .map((m) => `${panelShort(m.panel, panels)}${m.status !== 'active' ? ` (${m.status})` : ''}`)
      .join(', '),
    categories: p.categories.map((c) => segLabel[c] ?? c).join(', '),
    teen: p.minor,
    guardian: p.guardianConsent ?? '',
    country: p.country,
    state: p.state,
    city: p.city,
    born: p.birthYear,
    gender: p.gender,
    email: p.emailMasked,
    verified: p.emailVerified,
    needs: (p.issues ?? []).map((i) => ISSUE[i].label).join(', '),
  }));

  const tiles: {
    icon: LucideIcon;
    from: string;
    to: string;
    label: string;
    value: number;
    on: boolean;
    click: () => void;
    hint: string;
  }[] = [
    {
      icon: Users,
      from: 'var(--v1)',
      to: 'var(--v2)',
      label: 'People',
      value: summary.people,
      on: active === 0,
      click: reset,
      hint: 'Everyone in these filters, each person once. Click to clear the filters.',
    },
    {
      icon: BadgeCheck,
      from: '#10b981',
      to: '#0d9488',
      label: 'Verified e-mail',
      value: summary.verified,
      on: f.verified === 'true',
      click: () => set('verified', 'true'),
      hint: 'Show only people with a verified e-mail on at least one panel.',
    },
    {
      icon: Layers,
      from: '#0ea5e9',
      to: 'var(--v1)',
      label: 'In 2+ panels',
      value: summary.multiPanel,
      on: f.multi === 'true',
      click: () => set('multi', 'true'),
      hint: 'Show only people who are members of more than one panel.',
    },
    {
      icon: Sparkles,
      from: 'var(--v3-soft)',
      to: 'var(--v2)',
      label: 'Teens',
      value: summary.teens,
      on: f.minor === 'true',
      click: () => set('minor', 'true'),
      hint: `Show only members flagged as minors. ${fmt(summary.guardianWaiting)} still wait for a guardian.`,
    },
    {
      icon: ShieldAlert,
      from: '#f97316',
      to: '#ef4444',
      label: 'Under 18, not in Teens',
      value: summary.under18NotTeen,
      on: f.issue === 'under18_not_teen',
      click: () => set('issue', 'under18_not_teen'),
      hint: ISSUE.under18_not_teen.why,
    },
    {
      icon: MapPinOff,
      from: '#94a3b8',
      to: '#64748b',
      label: 'No location',
      value: summary.noLocation,
      on: f.issue === 'no_location',
      click: () => set('issue', 'no_location'),
      hint: ISSUE.no_location.why,
    },
  ];

  const countries =
    summary.countries.some((c) => c.code === f.country) || !f.country
      ? summary.countries
      : [{ code: f.country, people: summary.people }, ...summary.countries];

  return (
    <div className="grid gap-4">
      {/* 1. Tiles that act as filters */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t, i) => (
          <button
            key={t.label}
            type="button"
            onClick={t.click}
            title={t.hint}
            aria-pressed={t.on}
            className="text-left"
            style={{ animationDelay: `${i * 70}ms` }}
          >
            <TiltCard
              className={cn(
                'rise h-full rounded-2xl border bg-surface p-4 shadow-soft transition',
                t.on ? 'border-accent ring-2 ring-accent/40' : 'border-border/80 hover:border-accent/40',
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
        ))}
      </div>

      {/* 2 + 3. One search box and live chip filters */}
      <div className="rise rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
        <div className="relative mb-3">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-fg-3"
            aria-hidden
          />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Search a member ID, respondent ref, exact e-mail, city or state"
            aria-label="Search people"
            className={`${input} py-2.5 pl-10 pr-10 text-[14px]`}
          />
          {loading ? (
            <MadpSpin className="absolute right-3.5 top-1/2 size-4 -translate-y-1/2" />
          ) : text ? (
            <button
              type="button"
              onClick={() => setText('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-fg-3 hover:bg-surface-2"
              aria-label="Clear search"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </div>
        <p className="mb-3 text-[11.5px] text-fg-3">
          Names are stored encrypted, so they cannot be searched. E-mails match only in full.
        </p>
        <div className="grid gap-2.5">
          <ChipGroup label="Panel">
            {panels.map((p) => (
              <Pill
                key={p.code}
                on={f.panel === p.code}
                dot={PANEL_TONES[p.code]?.[1] ?? 'var(--v1)'}
                onClick={() => set('panel', p.code)}
              >
                {p.shortName}
              </Pill>
            ))}
          </ChipGroup>
          <ChipGroup label="Segment">
            {segments.map((s) => (
              <Pill key={s.key} on={f.category === s.key} onClick={() => set('category', s.key)}>
                {s.label}
              </Pill>
            ))}
          </ChipGroup>
          {countries.length ? (
            <ChipGroup label="Country">
              {countries.map((c) => (
                <Pill key={c.code} on={f.country === c.code} onClick={() => set('country', c.code)}>
                  <Flag code={c.code} /> {countryName(c.code)}
                  <span className="num text-[10.5px] opacity-70">{fmt(c.people)}</span>
                </Pill>
              ))}
            </ChipGroup>
          ) : null}
          <ChipGroup label="Age">
            {AGE_BANDS.filter((a) => a !== 'unknown').map((a) => (
              <Pill key={a} on={f.age === a} onClick={() => set('age', a)}>
                {AGE_LABEL[a]}
              </Pill>
            ))}
          </ChipGroup>
          <ChipGroup label="Show">
            <Pill on={f.verified === 'true'} onClick={() => set('verified', 'true')}>
              Verified e-mail
            </Pill>
            <Pill on={f.minor === 'true'} onClick={() => set('minor', 'true')}>
              Teens
            </Pill>
            <Pill on={f.multi === 'true'} onClick={() => set('multi', 'true')}>
              In 2+ panels
            </Pill>
            <Pill on={f.social === 'verified'} onClick={() => set('social', 'verified')}>
              Social follow verified{summary.socialVerified ? ` · ${fmt(summary.socialVerified)}` : ''}
            </Pill>
            <select
              value={f.business ?? ''}
              onChange={(e) =>
                setF((c) =>
                  clean({ ...c, business: (e.target.value || undefined) as DirFilters['business'] }),
                )
              }
              className="rounded-full border border-border bg-surface px-2.5 py-1 text-[12.5px]"
              aria-label="Business website and company check"
              title="T2O and MFR business professionals: the website & company check. Open a person to see the reasons and decide."
            >
              <option value="">Any business check</option>
              <option value="needs_review">
                Business check: needs review
                {summary.businessReview ? ` (${fmt(summary.businessReview)})` : ''}
              </option>
              <option value="verified">Business check: auto-verified</option>
              <option value="failed">Business check: failed</option>
              <option value="approved">Business: approved by admin</option>
              <option value="rejected">Business: rejected by admin</option>
              <option value="needs_info">Business: needs more info</option>
            </select>
            <select
              value={f.membership ?? ''}
              onChange={(e) =>
                setF((c) =>
                  clean({ ...c, membership: (e.target.value || undefined) as DirFilters['membership'] }),
                )
              }
              className="rounded-full border border-border bg-surface px-2.5 py-1 text-[12.5px]"
              aria-label="Membership"
            >
              <option value="">Any membership</option>
              <option value="active">Active</option>
              <option value="inactive">Deactivated on the panel</option>
              <option value="deleted">Removed by the panel</option>
            </select>
            <select
              value={f.guardian ?? ''}
              onChange={(e) =>
                setF((c) =>
                  clean({ ...c, guardian: (e.target.value || undefined) as DirFilters['guardian'] }),
                )
              }
              className="rounded-full border border-border bg-surface px-2.5 py-1 text-[12.5px]"
              aria-label="Guardian consent"
            >
              <option value="">Any guardian consent</option>
              <option value="granted">Guardian approved</option>
              <option value="unknown">Guardian not decided</option>
              <option value="denied">Guardian declined</option>
              <option value="withdrawn">Withdrawn</option>
            </select>
          </ChipGroup>
          {/* 6. Only the rows with a problem */}
          <ChipGroup label="Needs a look">
            {ISSUES.map((i) => {
              const I = ISSUE[i].icon;
              return (
                <Pill key={i} on={f.issue === i} onClick={() => set('issue', i)} title={ISSUE[i].why}>
                  <I className="size-3.5" aria-hidden /> {ISSUE[i].label}
                </Pill>
              );
            })}
          </ChipGroup>
        </div>
        {active ? (
          <button type="button" onClick={reset} className={`${btn.ghost} mt-3`}>
            <X className="size-3.5" aria-hidden /> Clear {active} filter{active === 1 ? '' : 's'}
          </button>
        ) : null}
      </div>

      {/* 7, 8, 9. View, sort, bulk download and the total */}
      <div className="rise rounded-2xl border border-border/80 bg-surface shadow-soft">
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          <label className="flex items-center gap-2 text-[13px] text-fg-2">
            <input
              type="checkbox"
              checked={allPicked}
              onChange={pickAll}
              className="size-4 accent-[var(--v1)]"
            />
            {picked.size ? `${fmt(picked.size)} ticked` : 'Tick all'}
          </label>
          <p className="mr-auto text-[13px] text-fg-3">
            Showing <b className="text-fg">{fmt(rows.length)}</b> of{' '}
            <b className="text-fg">{fmt(summary.people)}</b> people
          </p>
          <label className="flex items-center gap-1.5 text-[13px] text-fg-2">
            <ArrowDownUp className="size-3.5" aria-hidden />
            <select
              value={f.sort ?? 'id'}
              onChange={(e) => setF((c) => clean({ ...c, sort: e.target.value as DirSort }))}
              className="rounded-lg border border-border bg-surface px-2 py-1 text-[13px]"
              aria-label="Sort"
            >
              {(Object.keys(SORT_LABEL) as DirSort[]).map((s) => (
                <option key={s} value={s}>
                  {SORT_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <div className="flex rounded-xl border border-border p-0.5" role="group" aria-label="View">
            {(
              [
                ['cards', LayoutGrid, 'Cards'],
                ['table', Rows3, 'Table'],
              ] as const
            ).map(([v, Icon, label]) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => changeView(v)}
                className={cn(
                  'inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[12.5px] font-medium',
                  view === v ? 'bg-accent-soft text-accent' : 'text-fg-3 hover:text-fg',
                )}
              >
                <Icon className="size-3.5" aria-hidden /> {label}
              </button>
            ))}
          </div>
          <DownloadMenu
            screen="panellists"
            title="Panellist directory"
            subtitle={picked.size ? `${picked.size} ticked people` : describeFilters(f, panels, segLabel)}
            label={picked.size ? `Download ${picked.size}` : 'Download'}
            columns={[
              { key: 'id', label: 'Person id' },
              { key: 'about', label: 'About' },
              { key: 'panels', label: 'Panels' },
              { key: 'categories', label: 'Segments' },
              { key: 'teen', label: 'Teen' },
              { key: 'guardian', label: 'Guardian consent' },
              { key: 'country', label: 'Country' },
              { key: 'state', label: 'State' },
              { key: 'city', label: 'City' },
              { key: 'born', label: 'Born', type: 'number' },
              { key: 'gender', label: 'Gender' },
              { key: 'email', label: 'E-mail (masked)' },
              { key: 'verified', label: 'E-mail verified' },
              { key: 'needs', label: 'Needs a look' },
            ]}
            rows={dlRows}
          />
        </div>

        <div className={cn('transition-opacity', loading && 'opacity-50')}>
          {rows.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <span className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-[#e0e7ff] to-[#fce7f3] text-[var(--v2)]">
                <Search className="size-5" aria-hidden />
              </span>
              <p className="font-semibold text-fg">No people match</p>
              <p className="mt-1 text-[13px] text-fg-3">
                Try fewer filters. E-mails match only in full, and names cannot be searched.
              </p>
              {active ? (
                <button type="button" onClick={reset} className={`${btn.secondary} mt-3`}>
                  Clear filters
                </button>
              ) : null}
            </div>
          ) : view === 'cards' ? (
            <ul className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
              {rows.map((p, i) => (
                <li key={p.id} className="rise" style={{ animationDelay: `${Math.min(i, 12) * 40}ms` }}>
                  <PersonCard
                    p={p}
                    panels={panels}
                    segLabel={segLabel}
                    picked={picked.has(p.id)}
                    onPick={() => togglePick(p.id)}
                    onOpen={() => setOpen(p)}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <PeopleTable
              rows={rows}
              panels={panels}
              segLabel={segLabel}
              picked={picked}
              onPick={togglePick}
              onOpen={setOpen}
              sort={f.sort ?? 'id'}
              onSort={(s) => setF((c) => clean({ ...c, sort: s }))}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 border-t border-border px-4 py-3 text-[13px] text-fg-3">
          <span>
            {fmt(rows.length)} of {fmt(summary.people)} shown
          </span>
          {hasMore ? (
            <button type="button" onClick={loadMore} disabled={loadingMore} className={btn.secondary}>
              {loadingMore ? <MadpSpin className="size-4" /> : null}
              Load more
            </button>
          ) : rows.length ? (
            <span className="inline-flex items-center gap-1 text-teal">
              <Check className="size-3.5" aria-hidden /> That is everyone
            </span>
          ) : null}
        </div>
      </div>

      {open ? (
        <PersonPanel p={open} panels={panels} segLabel={segLabel} onClose={() => setOpen(null)} />
      ) : null}
    </div>
  );
}

const BUSINESS_LABEL: Record<NonNullable<DirFilters['business']>, string> = {
  needs_review: 'business check needs review',
  verified: 'business check auto-verified',
  failed: 'business check failed',
  approved: 'business approved by admin',
  rejected: 'business rejected by admin',
  needs_info: 'business needs more info',
};

function describeFilters(f: DirFilters, panels: PanelInfo[], seg: Record<string, string>) {
  const parts = [
    f.panel ? panelShort(f.panel, panels) : '',
    f.category ? (seg[f.category] ?? f.category) : '',
    f.country ? countryName(f.country) : '',
    f.age ? AGE_LABEL[f.age] : '',
    f.verified === 'true' ? 'verified e-mail' : '',
    f.minor ? 'teens' : '',
    f.multi ? 'in 2+ panels' : '',
    f.social === 'verified'
      ? 'social follow verified'
      : f.social === 'pending'
        ? 'social follow waiting'
        : '',
    f.business ? BUSINESS_LABEL[f.business] : '',
    f.issue ? ISSUE[f.issue].label : '',
    f.q ? `search "${f.q}"` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Everyone';
}

function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 w-24 shrink-0 text-[11px] font-bold uppercase tracking-wider text-fg-3">
        {label}
      </span>
      {children}
    </div>
  );
}

function Pill({
  on,
  onClick,
  dot,
  title,
  children,
}: {
  on: boolean;
  onClick: () => void;
  dot?: string;
  title?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      title={title}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px] font-medium transition',
        on
          ? 'border-transparent bg-gradient-to-r from-[var(--v1-ink)] to-[var(--v2)] text-white shadow-soft'
          : 'border-border bg-surface text-fg-2 hover:-translate-y-px hover:border-accent/50',
      )}
    >
      {dot ? (
        <span className="size-2 rounded-full ring-2 ring-white/60" style={{ background: dot }} aria-hidden />
      ) : null}
      {children}
      {on ? <Check className="size-3.5" aria-hidden /> : null}
    </button>
  );
}

/** A round avatar tinted by the person's first panel, with a verified tick. */
function Avatar({ p, size = 'md' }: { p: PanellistRow; size?: 'md' | 'lg' }) {
  const [a, b] = PANEL_TONES[p.panels[0] ?? ''] ?? ['var(--v1-pale)', 'var(--v1)'];
  const age = ageOf(p);
  return (
    <span className="relative shrink-0">
      <span
        className={cn(
          'grid place-items-center rounded-full font-bold text-white shadow-lift ring-2 ring-white/70',
          size === 'lg' ? 'size-14 text-[18px]' : 'size-11 text-[14px]',
        )}
        style={{ backgroundImage: `radial-gradient(circle at 30% 25%, ${a}, ${b})` }}
        aria-hidden
      >
        {age !== null ? age : <UserRound className="size-5" />}
      </span>
      {p.emailVerified ? (
        <BadgeCheck
          className="absolute -bottom-0.5 -right-0.5 size-4 rounded-full bg-surface text-teal"
          aria-label="Verified e-mail"
        />
      ) : null}
    </span>
  );
}

function PanelChips({ p, panels }: { p: PanellistRow; panels: PanelInfo[] }) {
  const list = p.memberships.length ? p.memberships : p.panels.map((x) => ({ panel: x, status: 'active' }));
  return (
    <span className="flex flex-wrap gap-1">
      {list.map((m) => {
        const [a, b] = PANEL_TONES[m.panel] ?? ['var(--v1-pale)', 'var(--v1)'];
        return (
          <span
            key={m.panel}
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white',
              m.status !== 'active' && 'opacity-60 line-through',
            )}
            style={{ backgroundImage: `linear-gradient(135deg, ${a}, ${b})` }}
            title={
              m.status === 'active'
                ? 'Active'
                : m.status === 'deleted'
                  ? 'Removed by the panel'
                  : 'Deactivated on the panel'
            }
          >
            {panelShort(m.panel, panels)}
          </span>
        );
      })}
    </span>
  );
}

function IssueChips({ p }: { p: PanellistRow }) {
  if (!p.issues?.length) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {p.issues.map((i) => (
        <span key={i} title={ISSUE[i].why}>
          <Badge tone={ISSUE[i].tone}>{ISSUE[i].label}</Badge>
        </span>
      ))}
    </span>
  );
}

function PersonCard({
  p,
  panels,
  segLabel,
  picked,
  onPick,
  onOpen,
}: {
  p: PanellistRow;
  panels: PanelInfo[];
  segLabel: Record<string, string>;
  picked: boolean;
  onPick: () => void;
  onOpen: () => void;
}) {
  return (
    <TiltCard
      className={cn(
        'group relative h-full rounded-2xl border bg-surface p-4 shadow-soft transition hover:shadow-lift',
        picked ? 'border-accent ring-2 ring-accent/30' : 'border-border/80',
      )}
    >
      <input
        type="checkbox"
        checked={picked}
        onChange={onPick}
        className="absolute right-3 top-3 size-4 accent-[var(--v1)]"
        aria-label="Tick this person"
      />
      <button type="button" onClick={onOpen} className="flex w-full items-start gap-3 pr-6 text-left">
        <Avatar p={p} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[13.5px] font-semibold text-fg">
            {p.country ? <Flag code={p.country} /> : null}
            <span className="line-clamp-2">{describe(p, panels)}</span>
          </span>
          <span className="mt-0.5 block font-mono text-[11px] text-fg-3">
            {p.id.slice(0, 8)} · {p.emailMasked ?? 'no e-mail'}
          </span>
        </span>
      </button>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <PanelChips p={p} panels={panels} />
        {p.categories.map((c) => (
          <Badge key={c}>{segLabel[c] ?? c}</Badge>
        ))}
        {p.minor ? (
          <Badge tone={p.guardianConsent === 'granted' ? 'teal' : 'warn'}>
            Teen · {p.guardianConsent === 'granted' ? 'guardian ok' : 'guardian waiting'}
          </Badge>
        ) : null}
      </div>
      {p.issues?.length ? (
        <div className="mt-2">
          <IssueChips p={p} />
        </div>
      ) : null}
    </TiltCard>
  );
}

function PeopleTable({
  rows,
  panels,
  segLabel,
  picked,
  onPick,
  onOpen,
  sort,
  onSort,
}: {
  rows: PanellistRow[];
  panels: PanelInfo[];
  segLabel: Record<string, string>;
  picked: Set<string>;
  onPick: (id: string) => void;
  onOpen: (p: PanellistRow) => void;
  sort: DirSort;
  onSort: (s: DirSort) => void;
}) {
  const Head = ({ label, s, alt }: { label: string; s?: DirSort; alt?: DirSort }) => {
    const on = s && (sort === s || sort === alt);
    return (
      <th className="px-4 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-fg-3">
        {s ? (
          <button
            type="button"
            onClick={() => onSort(sort === s && alt ? alt : s)}
            className={cn('inline-flex items-center gap-1 font-semibold', on && 'text-accent')}
          >
            {label} <ArrowDownUp className="size-3" aria-hidden />
          </button>
        ) : (
          label
        )}
      </th>
    );
  };
  return (
    <div className="dt-wrap" data-cards="">
      <table className="dt md:min-w-[860px]" data-cards="">
        <thead>
          <tr>
            <th className="w-10 px-4" />
            <Head label="Person" s="newest" />
            <Head label="Panels" />
            <Head label="Segments" />
            <Head label="Age" s="youngest_born" alt="oldest_born" />
            <Head label="Location" s="country" />
            <Head label="E-mail" />
            <Head label="Needs a look" />
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((p) => (
            <tr key={p.id} className={cn('hover:bg-surface-2/60', picked.has(p.id) && 'bg-accent-soft/50')}>
              <td className="px-4 py-2">
                <input
                  type="checkbox"
                  checked={picked.has(p.id)}
                  onChange={() => onPick(p.id)}
                  className="size-4 accent-[var(--v1)]"
                  aria-label="Tick this person"
                />
              </td>
              <td className="px-4 py-2">
                <button type="button" onClick={() => onOpen(p)} className="flex items-center gap-2 text-left">
                  <Avatar p={p} />
                  <span className="font-mono text-[11.5px] text-accent hover:underline">
                    {p.id.slice(0, 8)}
                  </span>
                </button>
              </td>
              <td data-l="Panels" className="px-4 py-2">
                <PanelChips p={p} panels={panels} />
              </td>
              <td data-l="Segments" className="px-4 py-2">
                <span className="flex flex-wrap gap-1">
                  {p.categories.map((c) => (
                    <Badge key={c}>{segLabel[c] ?? c}</Badge>
                  ))}
                </span>
              </td>
              <td data-l="Age" className="num px-4 py-2">
                {ageOf(p) ?? '—'}
              </td>
              <td data-l="Location" className="px-4 py-2">
                {p.country || p.city ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Flag code={p.country} />
                    {[p.city ? cap(p.city) : null, p.country ? countryName(p.country) : null]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                ) : (
                  '—'
                )}
              </td>
              <td
                data-l="E-mail"
                data-w="long"
                className="whitespace-nowrap px-4 py-2 font-mono text-[11.5px]"
              >
                {p.emailMasked ?? '—'}{' '}
                {p.emailVerified ? (
                  <BadgeCheck className="inline size-3.5 text-teal" aria-label="verified" />
                ) : null}
              </td>
              <td data-l="Needs a look" className="px-4 py-2">
                <IssueChips p={p} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 5. Everything the list already knows about one person. The full profile opens on its own page and is logged. */
function PersonPanel({
  p,
  panels,
  segLabel,
  onClose,
}: {
  p: PanellistRow;
  panels: PanelInfo[];
  segLabel: Record<string, string>;
  onClose: () => void;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const band = bandOf(ageOf(p));
  const explore = new URLSearchParams();
  for (const x of p.panels) explore.append('panel', x);
  if (p.country) explore.set('country', p.country.toLowerCase());
  if (band) explore.set('age', band);
  const memberships = p.memberships.length
    ? p.memberships
    : p.panels.map((x) => ({ panel: x, status: 'active' }));
  const facts: [string, ReactNode][] = [
    ['Age', ageOf(p) !== null ? `${ageOf(p)} years (born ${p.birthYear})` : 'Not given'],
    ['Gender', p.gender ? cap(p.gender) : 'Not given'],
    [
      'Location',
      p.country || p.city ? (
        <span className="inline-flex items-center gap-1.5">
          <Flag code={p.country} />
          {[p.city, p.state]
            .filter(Boolean)
            .map((x) => cap(x!))
            .join(', ')}
          {p.country ? `${p.city || p.state ? ', ' : ''}${countryName(p.country)}` : ''}
        </span>
      ) : (
        'Not given'
      ),
    ],
    [
      'E-mail',
      <span key="e" className="font-mono text-[12px]">
        {p.emailMasked ?? '—'}{' '}
        {p.emailVerified ? <Badge tone="teal">verified</Badge> : <Badge tone="warn">not verified</Badge>}
      </span>,
    ],
    [
      'Joined MADP',
      p.createdAt ? new Date(p.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '—',
    ],
  ];
  return (
    <Portal>
      <div className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[1px]" onClick={onClose} aria-hidden />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Person"
        className="slide-in fixed inset-y-0 right-0 z-50 flex w-full max-w-lg flex-col bg-surface shadow-lift"
      >
        <header className="relative overflow-hidden border-b border-border px-5 py-5">
          <div
            className="absolute inset-0 opacity-15"
            style={{
              backgroundImage: `linear-gradient(135deg, ${(PANEL_TONES[p.panels[0] ?? ''] ?? ['var(--v1-pale)', 'var(--v1)']).join(', ')})`,
            }}
            aria-hidden
          />
          <div className="relative flex items-start gap-3">
            <Avatar p={p} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="text-[16px] font-semibold text-fg">{describe(p, panels)}</p>
              <p className="font-mono text-[11.5px] text-fg-3">{p.id}</p>
              <div className="mt-2">
                <PanelChips p={p} panels={panels} />
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-fg-3 hover:bg-surface-2"
              aria-label="Close"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        </header>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4 text-[13px]">
          <div className="flex flex-wrap gap-2">
            <Link href={`/panellists/${p.id}`} className={btn.primary}>
              <ExternalLink className="size-4" aria-hidden /> Open full profile
            </Link>
            <Link href={`/audience?${explore}`} className={btn.secondary}>
              <Telescope className="size-4" aria-hidden /> People like this
            </Link>
          </div>
          <p className="-mt-3 text-[11.5px] text-fg-3">
            The full profile shows answers and contact details your role allows, and every opening is logged.
          </p>

          {p.issues?.length ? (
            <section>
              <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-fg-3">Needs a look</h3>
              <ul className="grid gap-2">
                {p.issues.map((i) => {
                  const I = ISSUE[i].icon;
                  return (
                    <li key={i} className="flex gap-2 rounded-xl border border-border bg-surface-2/50 p-3">
                      <I
                        className={cn(
                          'mt-0.5 size-4 shrink-0',
                          ISSUE[i].tone === 'danger'
                            ? 'text-danger'
                            : ISSUE[i].tone === 'warn'
                              ? 'text-warn'
                              : 'text-fg-3',
                        )}
                        aria-hidden
                      />
                      <span>
                        <b className="text-fg">{ISSUE[i].label}.</b>{' '}
                        <span className="text-fg-2">{ISSUE[i].why}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          <section>
            <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-fg-3">About</h3>
            <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2">
              {facts.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-fg-3">{k}</dt>
                  <dd className="text-fg">{v}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section>
            <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-fg-3">Panels</h3>
            <ul className="grid gap-1.5">
              {memberships.map((m) => (
                <li
                  key={m.panel}
                  className="flex items-center justify-between rounded-lg bg-surface-2/60 px-3 py-2"
                >
                  <span className="font-medium">{panelShort(m.panel, panels)}</span>
                  <Badge tone={m.status === 'active' ? 'teal' : m.status === 'deleted' ? 'danger' : 'warn'}>
                    {m.status === 'active'
                      ? 'Active'
                      : m.status === 'deleted'
                        ? 'Removed by the panel'
                        : 'Deactivated'}
                  </Badge>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-fg-3">Segments</h3>
            <div className="flex flex-wrap gap-1.5">
              {p.categories.length ? (
                p.categories.map((c) => <Badge key={c}>{segLabel[c] ?? c}</Badge>)
              ) : (
                <span className="text-fg-3">None</span>
              )}
              {p.minor ? (
                <Badge
                  tone={
                    p.guardianConsent === 'granted'
                      ? 'teal'
                      : p.guardianConsent && p.guardianConsent !== 'unknown'
                        ? 'danger'
                        : 'warn'
                  }
                >
                  Teen · guardian{' '}
                  {p.guardianConsent === 'granted'
                    ? 'approved'
                    : p.guardianConsent === 'denied'
                      ? 'declined'
                      : p.guardianConsent === 'withdrawn'
                        ? 'withdrew'
                        : 'not decided'}
                </Badge>
              ) : null}
            </div>
          </section>
        </div>
      </aside>
    </Portal>
  );
}
