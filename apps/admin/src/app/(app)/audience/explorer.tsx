'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type ReactNode } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import {
  AGE_BANDS,
  AUDIENCE_GENDERS,
  HEALTH_ACCESS_PURPOSE_LABELS,
  HealthAccessPurpose,
  type AgeBand,
  type AudienceCategory,
  type AudienceGender,
  type CountCell,
  type CountsRequest,
  type PanelCode,
  type PanelInfo,
  type SavedAudienceInfo,
} from '@madp/contracts';
import {
  BadgeCheck,
  Bookmark,
  Check,
  ChevronDown,
  Clock,
  Filter,
  Loader2,
  Mail,
  MousePointerClick,
  Search,
  SlidersHorizontal,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { Country, Flag, countryName } from '@/components/country';
import { SpinningGlobe } from '@/components/dashboard/globe';
import { DownloadMenu } from '@/components/files';
import { Badge, btn, fmt, fmtDate, input } from '@/components/ui';
import { panelName, panelShort } from '@/lib/panel-names';
import { PANEL_TONES } from '@/lib/panel-tones';
import { cn } from '@/lib/cn';
import type { Attribute } from '@/lib/types';
import {
  draftMessageAction,
  exploreAction,
  removeSavedAudienceAction,
  saveAudienceAction,
  type ExplorerResult,
} from './actions';
import { AGE_LABEL, GENDER_LABEL, clean, isEmpty, toQuery } from './filters';

export interface TemplateOption {
  id: string;
  panel: PanelCode;
  label: string;
}

const TINTS = ['#6366f1', '#ec4899', '#f97316', '#10b981', '#0ea5e9', '#a855f7', '#eab308', '#14b8a6'];
const GENDER_TINT: Record<AudienceGender, string> = {
  female: '#ec4899',
  male: '#6366f1',
  other: '#f59e0b',
  unknown: '#94a3b8',
};
const RECENT_KEY = 'madp.audience.recent';
const nf = new Intl.NumberFormat('en-IN');

const toggle = <T,>(list: T[] | undefined, v: T) =>
  (list ?? []).includes(v) ? (list ?? []).filter((x) => x !== v) : [...(list ?? []), v];

/** A number that slides from the last value to the new one (no jump back to zero on every change). */
function Tween({ value }: { value: number }) {
  const [n, setN] = useState(value);
  const from = useRef(value);
  useLayoutEffect(() => {
    const start = from.current;
    if (start === value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      from.current = value;
      return setN(value);
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 600);
      const v = Math.round(start + (value - start) * (1 - (1 - p) ** 3));
      from.current = v;
      setN(v);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span className="num">{nf.format(n)}</span>;
}

interface Recent {
  label: string;
  filters: CountsRequest;
  people: number;
  at: string;
}
function readRecent(): Recent[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? (v as Recent[]).slice(0, 6) : [];
  } catch {
    return [];
  }
}
function writeRecent(list: Recent[]) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 6)));
  } catch {
    /* private window or storage blocked: recent searches simply are not kept */
  }
}

export function AudienceExplorer({
  initialFilters,
  initial,
  panels,
  segments,
  catalogue,
  countryOptions,
  saved,
  templates,
}: {
  initialFilters: CountsRequest;
  initial: ExplorerResult;
  panels: PanelInfo[];
  segments: { key: string; label: string }[];
  catalogue: Attribute[];
  countryOptions: string[];
  saved: SavedAudienceInfo[];
  /** Approved template versions the admin may draft a campaign with; null without communications access. */
  templates: TemplateOption[] | null;
}) {
  const [f, setF] = useState<CountsRequest>(initialFilters);
  const [res, setRes] = useState<ExplorerResult>(initial);
  const [delta, setDelta] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const [recent, setRecent] = useState<Recent[]>([]);
  const first = useRef(true);
  const seq = useRef(0);
  const segLabel = useMemo(() => Object.fromEntries(segments.map((s) => [s.key, s.label])), [segments]);

  useEffect(() => setRecent(readRecent()), []);

  const describe = (x: CountsRequest): string => {
    const parts = [
      x.panels?.map((p) => panelShort(p, panels)).join(' + '),
      x.categories?.map((c) => segLabel[c] ?? c).join(', '),
      x.countries?.map((c) => countryName(c)).join(', '),
      x.ageBands?.map((a) => AGE_LABEL[a]).join(', '),
      x.genders?.map((g) => GENDER_LABEL[g]).join(', '),
      x.verifiedEmailOnly ? 'Verified e-mail' : '',
      x.attributes?.[0] ? `${x.attributes[0].key}: ${x.attributes[0].values.join(', ')}` : '',
    ].filter(Boolean);
    return parts.length ? parts.join(' · ') : 'Everyone, every panel';
  };

  // Live count: every change re-counts after a short pause, and the address keeps the search so it can be shared.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const q = toQuery(f);
    window.history.replaceState(null, '', `/audience${q}`);
    const my = ++seq.current;
    const t = setTimeout(
      () =>
        start(async () => {
          const r = await exploreAction(clean(f));
          if (my !== seq.current) return;
          if (!r.ok) return void toast.error(r.error);
          setDelta(r.data.counts.uniquePeople - res.counts.uniquePeople);
          setRes(r.data);
          if (!isEmpty(f)) {
            const item: Recent = {
              label: describe(f),
              filters: clean(f),
              people: r.data.counts.uniquePeople,
              at: new Date().toISOString(),
            };
            const next = [item, ...readRecent().filter((x) => x.label !== item.label)];
            writeRecent(next);
            setRecent(next.slice(0, 6));
          }
        }),
      280,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f]);

  const c = res.counts;
  const set = (patch: Partial<CountsRequest>) => setF((x) => ({ ...x, ...patch }));

  // ---- chip line of active filters ----
  const chips: { key: string; label: ReactNode; remove: () => void }[] = [
    ...(f.panels ?? []).map((p) => ({
      key: `p-${p}`,
      label: (
        <>
          <span className="size-2 rounded-full" style={{ background: PANEL_TONES[p]?.[1] ?? '#6366f1' }} />
          {panelShort(p, panels)}
        </>
      ),
      remove: () => set({ panels: toggle(f.panels, p) }),
    })),
    ...(f.categories ?? []).map((k) => ({
      key: `c-${k}`,
      label: segLabel[k] ?? k,
      remove: () => set({ categories: toggle(f.categories, k) }),
    })),
    ...(f.countries ?? []).map((k) => ({
      key: `n-${k}`,
      label: <Country code={k} />,
      remove: () => set({ countries: toggle(f.countries, k) }),
    })),
    ...(f.ageBands ?? []).map((k) => ({
      key: `a-${k}`,
      label: AGE_LABEL[k],
      remove: () => set({ ageBands: toggle(f.ageBands, k) }),
    })),
    ...(f.genders ?? []).map((k) => ({
      key: `g-${k}`,
      label: GENDER_LABEL[k],
      remove: () => set({ genders: toggle(f.genders, k) }),
    })),
    ...(f.verifiedEmailOnly
      ? [{ key: 'v', label: 'Verified e-mail', remove: () => set({ verifiedEmailOnly: false }) }]
      : []),
    ...(f.attributes?.[0]
      ? [
          {
            key: 'attr',
            label: `${f.attributes[0].key}: ${f.attributes[0].values.join(', ')}`,
            remove: () => set({ attributes: [], purpose: undefined }),
          },
        ]
      : []),
  ];

  const downloadRows = [
    ...c.byPanel.map((x) => ({ group: 'Panel', name: panelName(x.key, panels), people: x.value })),
    ...c.byCategory.map((x) => ({ group: 'Segment', name: segLabel[x.key] ?? x.key, people: x.value })),
    ...(c.byAge ?? []).map((x) => ({
      group: 'Age',
      name: AGE_LABEL[x.key as AgeBand] ?? x.key,
      people: x.value,
    })),
    ...(c.byGender ?? []).map((x) => ({
      group: 'Gender',
      name: GENDER_LABEL[x.key as AudienceGender] ?? x.key,
      people: x.value,
    })),
    ...c.byCountry.map((x) => ({ group: 'Country', name: countryName(x.key), people: x.value })),
  ];

  return (
    <div className="grid gap-4">
      {/* ---- hero: the live count, what it covers, and the next steps ---- */}
      <section className="rise relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#eef0ff] via-[#f6ecff] to-[#ffeef6] p-5 sm:p-6 dark:from-[#141c3a] dark:via-[#1c1838] dark:to-[#2a1630]">
        <div className="flex flex-wrap items-center gap-5">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#6366f1] to-[#a855f7] text-white shadow-lift">
            {pending ? (
              <Loader2 className="size-7 animate-spin" aria-hidden />
            ) : (
              <Users className="size-7" aria-hidden />
            )}
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-fg-2">People who match</p>
            <p
              className="mt-1 flex flex-wrap items-baseline gap-3 text-[40px] font-bold leading-none text-fg"
              aria-live="polite"
            >
              <Tween value={c.uniquePeople} />
              {delta ? (
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[13px] font-semibold',
                    delta > 0 ? 'bg-teal-soft text-teal' : 'bg-danger-soft text-danger',
                  )}
                >
                  {delta > 0 ? '+' : '−'}
                  {nf.format(Math.abs(delta))}
                </span>
              ) : null}
            </p>
            <p className="mt-2 text-[12.5px] text-fg-3">
              {fmt(c.panelMemberships)} panel accounts · {fmt(c.categoryMemberships)} segment memberships
            </p>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <SaveButton filters={clean(f)} people={c.uniquePeople} suggested={describe(f)} />
            <DownloadMenu
              screen="audience"
              title="Audience explorer"
              subtitle={`Filters: ${describe(f)}. Groups under ${c.minimumCellSize} are hidden.`}
              columns={[
                { key: 'group', label: 'Breakdown' },
                { key: 'name', label: 'Group' },
                { key: 'people', label: 'People', type: 'number' },
              ]}
              rows={downloadRows}
            />
            {templates ? (
              <DraftMessage
                templates={templates}
                filters={f}
                segLabel={segLabel}
                panels={panels}
                people={c.uniquePeople}
              />
            ) : null}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-white/60 pt-3 dark:border-white/10">
          <Filter className="size-4 text-fg-3" aria-hidden />
          {chips.length ? (
            <>
              {chips.map((ch) => (
                <button
                  key={ch.key}
                  type="button"
                  onClick={ch.remove}
                  className="inline-flex items-center gap-1.5 rounded-full bg-surface/90 px-2.5 py-1 text-[12.5px] font-medium text-fg shadow-soft transition hover:bg-danger-soft hover:text-danger"
                  aria-label="Remove this filter"
                >
                  {ch.label}
                  <X className="size-3.5" aria-hidden />
                </button>
              ))}
              <button
                type="button"
                onClick={() => setF({})}
                className="ml-1 text-[12.5px] font-semibold text-accent hover:underline"
              >
                Clear all
              </button>
            </>
          ) : (
            <span className="text-[12.5px] text-fg-2">
              Everyone in every panel. Pick filters on the left, or click any bar.
            </span>
          )}
        </div>
      </section>

      {res.filterError ? (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          Profile answer filter not applied: {res.filterError}
        </p>
      ) : null}
      {c.attributeFilters?.[0] ? (
        <p className="rounded-xl bg-surface-2 px-4 py-2.5 text-sm text-fg-2">
          {c.attributeFilters[0].approvedMappings === 0
            ? `No approved mapping for ${c.attributeFilters[0].key} yet, so no one can match. Approve mappings in the Mapping workbench.`
            : `${c.attributeFilters[0].key}: ${c.attributeFilters[0].approvedMappings} approved mapping(s) from ${c.attributeFilters[0].panels
                .map((p) => panelShort(p, panels))
                .join(', ')}. Members of other panels match only through a linked identity.`}
        </p>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-[300px_1fr]">
        {/* ---- filters ---- */}
        <aside className="grid gap-4 lg:sticky lg:top-4">
          <div className="rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
            <p className="flex items-center gap-2 text-[14px] font-semibold text-fg">
              <SlidersHorizontal className="size-4 text-accent" aria-hidden /> Who are you looking for?
            </p>
            <p className="mt-0.5 text-[12px] text-fg-3">
              The count updates as you click. Empty means everyone.
            </p>

            <Group title="Panels">
              {panels.map((p) => (
                <Pill
                  key={p.code}
                  on={!!f.panels?.includes(p.code as PanelCode)}
                  onClick={() => set({ panels: toggle(f.panels, p.code as PanelCode) })}
                  dot={PANEL_TONES[p.code]?.[1]}
                >
                  {panelShort(p.code, panels)}
                </Pill>
              ))}
            </Group>
            <Group title="Segments">
              {segments.map((s) => (
                <Pill
                  key={s.key}
                  on={!!f.categories?.includes(s.key as AudienceCategory)}
                  onClick={() => set({ categories: toggle(f.categories, s.key as AudienceCategory) })}
                >
                  {s.label}
                </Pill>
              ))}
            </Group>
            <Group title="Countries">
              <CountryPicker
                options={countryOptions}
                value={f.countries ?? []}
                onChange={(countries) => set({ countries })}
              />
            </Group>
            <Group title="Age">
              {AGE_BANDS.map((a) => (
                <Pill
                  key={a}
                  on={!!f.ageBands?.includes(a)}
                  onClick={() => set({ ageBands: toggle(f.ageBands, a) })}
                >
                  {AGE_LABEL[a]}
                </Pill>
              ))}
            </Group>
            <Group title="Gender">
              {AUDIENCE_GENDERS.map((g) => (
                <Pill
                  key={g}
                  on={!!f.genders?.includes(g)}
                  onClick={() => set({ genders: toggle(f.genders, g) })}
                  dot={GENDER_TINT[g]}
                >
                  {GENDER_LABEL[g]}
                </Pill>
              ))}
            </Group>
            <Group title="Contact">
              <Pill
                on={!!f.verifiedEmailOnly}
                onClick={() => set({ verifiedEmailOnly: !f.verifiedEmailOnly })}
              >
                <BadgeCheck className="size-3.5" aria-hidden /> Verified e-mail only
              </Pill>
            </Group>
            <AnswerFilter catalogue={catalogue} value={f} onApply={(patch) => set(patch)} />
          </div>
          <SavedAndRecent
            saved={saved}
            recent={recent}
            onOpen={(x) => setF(x)}
            onClearRecent={() => {
              writeRecent([]);
              setRecent([]);
            }}
          />
        </aside>

        {/* ---- visuals; every bar is also a filter ---- */}
        <div className={cn('grid gap-4 transition-opacity md:grid-cols-2', pending && 'opacity-70')}>
          <p className="flex items-center gap-1.5 text-[12px] text-fg-3 md:col-span-2">
            <MousePointerClick className="size-3.5" aria-hidden /> Click a bar to filter by it. Click again to
            remove it.
          </p>
          <Panel title="By panel">
            <Bars
              rows={c.byPanel}
              label={(k) => panelName(k, panels)}
              color={(k, i) => PANEL_TONES[k]?.[1] ?? TINTS[i % TINTS.length]!}
              active={f.panels ?? []}
              onPick={(k) => set({ panels: toggle(f.panels, k as PanelCode) })}
            />
          </Panel>
          <Panel title="In more than one panel" hint="Each person counted once, by the panels they are in">
            <OverlapView overlap={res.overlap} panels={panels} />
          </Panel>
          <Panel title="By segment" hint="A person can be in several">
            <Bars
              rows={c.byCategory}
              label={(k) => segLabel[k] ?? k}
              color={(_, i) => TINTS[i % TINTS.length]!}
              active={f.categories ?? []}
              onPick={(k) => set({ categories: toggle(f.categories, k as AudienceCategory) })}
            />
          </Panel>
          <Panel title="By age">
            <Columns
              rows={c.byAge ?? []}
              active={f.ageBands ?? []}
              onPick={(k) => set({ ageBands: toggle(f.ageBands, k as AgeBand) })}
            />
          </Panel>
          <Panel title="By gender">
            <Donut
              rows={c.byGender ?? []}
              active={f.genders ?? []}
              onPick={(k) => set({ genders: toggle(f.genders, k as AudienceGender) })}
            />
          </Panel>
          <Panel
            wide
            title="By country"
            action={
              <Link href="/geo" className="text-xs font-semibold text-accent hover:underline">
                States & cities →
              </Link>
            }
          >
            <div className="grid items-center gap-4 px-4 pb-4 sm:grid-cols-[220px_1fr]">
              <div className="mx-auto hidden sm:block">
                <SpinningGlobe values={c.byCountry} size={210} />
              </div>
              <div className="max-h-72 overflow-y-auto">
                <Bars
                  rows={c.byCountry}
                  label={(k) => <Country code={k} />}
                  color={(_, i) => TINTS[i % TINTS.length]!}
                  active={f.countries ?? []}
                  onPick={(k) => /^[a-z]{2}$/.test(k) && set({ countries: toggle(f.countries, k) })}
                  compact
                />
              </div>
            </div>
          </Panel>
          <p className="text-xs text-fg-3 md:col-span-2">
            Each person counts once, even if they are in several panels. Groups smaller than{' '}
            {c.minimumCellSize} are hidden to protect privacy. Counted {fmtDate(c.computedAt)} · freshest sync{' '}
            {fmtDate(c.freshestSourceSyncAt)}.
          </p>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="mt-4">
      <legend className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-fg-3">{title}</legend>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </fieldset>
  );
}

function Pill({
  on,
  onClick,
  dot,
  children,
}: {
  on: boolean;
  onClick: () => void;
  dot?: string | undefined;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px] font-medium transition',
        on
          ? 'border-transparent bg-gradient-to-r from-[#4f5bd5] to-[#8b5cf6] text-white shadow-soft'
          : 'border-border bg-surface text-fg-2 hover:border-accent/50',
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

function Panel({
  title,
  hint,
  action,
  wide,
  children,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        'rise min-w-0 rounded-2xl border border-border/80 bg-surface shadow-soft',
        wide && 'md:col-span-2',
      )}
    >
      <header className="flex items-start justify-between gap-2 px-4 pb-2 pt-4">
        <div>
          <h2 className="text-[14px] font-semibold text-fg">{title}</h2>
          {hint ? <p className="text-[11.5px] text-fg-3">{hint}</p> : null}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

function Value({ cell }: { cell: CountCell }) {
  return cell.suppressed ? (
    <Badge>too few</Badge>
  ) : (
    <span className="num font-semibold text-fg">{fmt(cell.value)}</span>
  );
}

function Bars({
  rows,
  label,
  color,
  active,
  onPick,
  compact,
}: {
  rows: CountCell[];
  label: (k: string) => ReactNode;
  color: (k: string, i: number) => string;
  active: string[];
  onPick: (k: string) => void;
  compact?: boolean;
}) {
  if (!rows.length) return <p className="px-4 pb-5 text-sm text-fg-3">No one matches.</p>;
  const max = Math.max(1, ...rows.map((r) => r.value ?? 0));
  return (
    <ul className={cn('grid px-2 pb-3', compact ? 'gap-0.5' : 'gap-1')}>
      {rows.map((r, i) => {
        const on = active.includes(r.key);
        return (
          <li key={r.key}>
            <button
              type="button"
              aria-pressed={on}
              onClick={() => onPick(r.key)}
              className={cn(
                'w-full rounded-lg px-2 py-1.5 text-left text-[13px] transition hover:bg-surface-2',
                on && 'bg-accent-soft ring-1 ring-accent/40',
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5 truncate text-fg">
                  {on ? <Check className="size-3.5 shrink-0 text-accent" aria-hidden /> : null}
                  {label(r.key)}
                </span>
                <Value cell={r} />
              </span>
              <span className="mt-1 block h-2 overflow-hidden rounded-full bg-surface-2">
                <span
                  className="grow-x block h-full rounded-full"
                  style={{
                    width: `${((r.value ?? 0) / max) * 100}%`,
                    backgroundImage: `linear-gradient(90deg, ${color(r.key, i)}99, ${color(r.key, i)})`,
                    animationDelay: `${i * 50}ms`,
                  }}
                />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Columns({
  rows,
  active,
  onPick,
}: {
  rows: CountCell[];
  active: string[];
  onPick: (k: string) => void;
}) {
  if (!rows.length) return <p className="px-4 pb-5 text-sm text-fg-3">No one matches.</p>;
  const max = Math.max(1, ...rows.map((r) => r.value ?? 0));
  return (
    <div className="flex h-48 items-end gap-1.5 px-4 pb-4 pt-2">
      {rows.map((r, i) => {
        const on = active.includes(r.key);
        const h = r.suppressed ? 4 : Math.max(4, ((r.value ?? 0) / max) * 100);
        return (
          <button
            key={r.key}
            type="button"
            aria-pressed={on}
            onClick={() => onPick(r.key)}
            title={`${AGE_LABEL[r.key as AgeBand] ?? r.key}: ${r.suppressed ? 'too few to show' : fmt(r.value)}`}
            className={cn(
              'group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1 rounded-lg pt-1',
              on && 'bg-accent-soft',
            )}
          >
            <span className="num text-[11px] font-semibold text-fg">{r.suppressed ? '–' : fmt(r.value)}</span>
            <span
              className="grow-y w-full max-w-10 rounded-t-md transition group-hover:brightness-110"
              style={{
                height: `${h}%`,
                backgroundImage: `linear-gradient(180deg, ${TINTS[i % TINTS.length]}, ${TINTS[i % TINTS.length]}88)`,
                animationDelay: `${i * 60}ms`,
              }}
            />
            <span className={cn('truncate text-[10.5px]', on ? 'font-semibold text-accent' : 'text-fg-3')}>
              {AGE_LABEL[r.key as AgeBand]?.replace('Age not given', 'Not given') ?? r.key}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Donut({
  rows,
  active,
  onPick,
}: {
  rows: CountCell[];
  active: string[];
  onPick: (k: string) => void;
}) {
  if (!rows.length) return <p className="px-4 pb-5 text-sm text-fg-3">No one matches.</p>;
  const total = rows.reduce((s, r) => s + (r.value ?? 0), 0) || 1;
  const R = 52;
  const C = 2 * Math.PI * R;
  let off = 0;
  return (
    <div className="flex flex-wrap items-center gap-4 px-4 pb-4">
      <svg viewBox="0 0 140 140" className="size-36 shrink-0 -rotate-90" role="img" aria-label="Gender split">
        <circle cx="70" cy="70" r={R} fill="none" strokeWidth="18" className="stroke-surface-2" />
        {rows.map((r) => {
          const len = ((r.value ?? 0) / total) * C;
          const el = (
            <circle
              key={r.key}
              cx="70"
              cy="70"
              r={R}
              fill="none"
              strokeWidth={active.includes(r.key) ? 24 : 18}
              stroke={GENDER_TINT[r.key as AudienceGender] ?? '#94a3b8'}
              strokeDasharray={`${len} ${C - len}`}
              strokeDashoffset={-off}
              className="cursor-pointer transition-all"
              onClick={() => onPick(r.key)}
            />
          );
          off += len;
          return el;
        })}
      </svg>
      <ul className="grid min-w-0 flex-1 gap-1">
        {rows.map((r) => {
          const on = active.includes(r.key);
          return (
            <li key={r.key}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onPick(r.key)}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[13px] hover:bg-surface-2',
                  on && 'bg-accent-soft ring-1 ring-accent/40',
                )}
              >
                <span className="flex items-center gap-2">
                  <span
                    className="size-2.5 rounded-full"
                    style={{ background: GENDER_TINT[r.key as AudienceGender] }}
                  />
                  {GENDER_LABEL[r.key as AudienceGender] ?? r.key}
                </span>
                <span className="flex items-center gap-2">
                  <Value cell={r} />
                  {!r.suppressed ? (
                    <span className="num w-10 text-right text-[11px] text-fg-3">
                      {Math.round(((r.value ?? 0) / total) * 100)}%
                    </span>
                  ) : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function OverlapView({ overlap, panels }: { overlap: ExplorerResult['overlap']; panels: PanelInfo[] }) {
  if (!overlap) return <p className="px-4 pb-5 text-sm text-fg-3">Overlap is not available right now.</p>;
  const rows = overlap.panelCombinations;
  if (!rows.length) return <p className="px-4 pb-5 text-sm text-fg-3">No one matches.</p>;
  const total = Math.max(1, overlap.uniquePeople);
  const multi = rows.filter((r) => r.panels.length > 1).reduce((s, r) => s + (r.people ?? 0), 0);
  return (
    <div className="px-4 pb-4">
      <p className="mb-3 text-[13px] text-fg-2">
        <span className="num text-[22px] font-bold text-fg">{fmt(multi)}</span> people are in two or more
        panels ({Math.round((multi / total) * 100)}%).
      </p>
      <ul className="grid gap-2">
        {rows.slice(0, 7).map((r) => (
          <li key={r.panels.join('+')} className="flex items-center gap-2 text-[13px]">
            <span className="flex w-28 shrink-0 items-center">
              {r.panels.map((p, i) => (
                <span
                  key={p}
                  className="grid h-6 min-w-6 place-items-center rounded-full border-2 border-surface px-1.5 text-[10px] font-bold text-white"
                  style={{ background: PANEL_TONES[p]?.[1] ?? '#6366f1', marginLeft: i ? -6 : 0 }}
                  title={panelName(p, panels)}
                >
                  {panelShort(p, panels)}
                </span>
              ))}
            </span>
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
              <span
                className="grow-x block h-full rounded-full bg-gradient-to-r from-[#6366f1] to-[#ec4899]"
                style={{ width: `${((r.people ?? 0) / total) * 100}%` }}
              />
            </span>
            <span className="w-16 text-right">
              {r.suppressed ? (
                <Badge>too few</Badge>
              ) : (
                <span className="num font-semibold">{fmt(r.people)}</span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CountryPicker({
  options,
  value,
  onChange,
}: {
  options: string[];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const all = useMemo(
    () => [...new Set([...options, ...value])].filter((c) => /^[a-z]{2}$/.test(c)),
    [options, value],
  );
  const term = q.trim().toLowerCase();
  const list = all
    .filter((c) => !term || c.includes(term) || countryName(c).toLowerCase().includes(term))
    .sort((a, b) => countryName(a).localeCompare(countryName(b)));
  // A two-letter code typed that is not in the list yet can still be added.
  const typed = /^[a-z]{2}$/.test(term) && !all.includes(term) ? term : null;
  return (
    <div className="w-full">
      {value.length ? (
        <div className="mb-1.5 flex flex-wrap gap-1">
          {value.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onChange(value.filter((x) => x !== c))}
              className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[12px] font-medium text-accent"
              aria-label={`Remove ${countryName(c)}`}
            >
              <Flag code={c} /> {countryName(c)} <X className="size-3" aria-hidden />
            </button>
          ))}
        </div>
      ) : null}
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-3"
          aria-hidden
        />
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Search a country"
          aria-label="Search a country"
          className={`${input} w-full py-1.5 pl-8 text-[13px]`}
        />
        {open ? (
          <ul className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-lift">
            {typed ? (
              <li>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange([...value, typed]);
                    setQ('');
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-surface-2"
                >
                  <Flag code={typed} /> {countryName(typed)}{' '}
                  <span className="text-[11px] text-fg-3">(no members yet)</span>
                </button>
              </li>
            ) : null}
            {list.map((c) => {
              const on = value.includes(c);
              return (
                <li key={c}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onChange(on ? value.filter((x) => x !== c) : [...value, c])}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-surface-2"
                  >
                    <Flag code={c} />
                    <span className="flex-1 truncate">{countryName(c)}</span>
                    {on ? <Check className="size-3.5 text-accent" aria-hidden /> : null}
                  </button>
                </li>
              );
            })}
            {!list.length && !typed ? (
              <li className="px-2 py-1.5 text-[12.5px] text-fg-3">No country found</li>
            ) : null}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

function AnswerFilter({
  catalogue,
  value,
  onApply,
}: {
  catalogue: Attribute[];
  value: CountsRequest;
  onApply: (p: Partial<CountsRequest>) => void;
}) {
  const a = value.attributes?.[0];
  const [key, setKey] = useState(a?.key ?? '');
  const [vals, setVals] = useState(a?.values.join(', ') ?? '');
  const [purpose, setPurpose] = useState<string>(value.purpose ?? '');
  const picked = catalogue.find((x) => x.key === key);
  const sensitive = picked?.sensitivity === 'special_category';
  return (
    <details className="group mt-4 rounded-xl border border-border bg-surface-2/40" open={!!a}>
      <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-[12.5px] font-semibold text-accent">
        Profile answers
        <ChevronDown className="size-4 transition group-open:rotate-180" aria-hidden />
      </summary>
      <div className="grid gap-2 px-3 pb-3">
        <p className="text-[11.5px] text-fg-3">
          Only questions approved in the Mapping workbench are listed.
        </p>
        <select
          value={key}
          onChange={(e) => setKey(e.target.value)}
          aria-label="Profile question"
          className={`${input} text-[13px]`}
        >
          <option value="">Any answer</option>
          {catalogue.map((x) => (
            <option key={x.key} value={x.key}>
              {x.label}
              {x.sensitivity === 'special_category' ? ' (sensitive)' : ''}
            </option>
          ))}
        </select>
        <input
          value={vals}
          onChange={(e) => setVals(e.target.value)}
          placeholder="Answers, separated by commas"
          aria-label="Answers"
          className={`${input} text-[13px]`}
        />
        {sensitive ? (
          <select
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            aria-label="Reason for a sensitive filter"
            className={`${input} text-[13px]`}
          >
            <option value="">Reason (needed for sensitive health questions)</option>
            {HealthAccessPurpose.options.map((k) => (
              <option key={k} value={k}>
                {HEALTH_ACCESS_PURPOSE_LABELS[k]}
              </option>
            ))}
          </select>
        ) : null}
        <div className="flex gap-2">
          <button
            type="button"
            className={btn.secondary}
            onClick={() => {
              const values = vals
                .split(',')
                .map((v) => v.trim())
                .filter(Boolean)
                .slice(0, 50);
              onApply({
                attributes: key && values.length ? [{ key, values }] : [],
                purpose: sensitive && purpose ? (purpose as HealthAccessPurpose) : undefined,
              });
            }}
          >
            Apply
          </button>
          {a ? (
            <button
              type="button"
              className={btn.ghost}
              onClick={() => {
                setKey('');
                setVals('');
                setPurpose('');
                onApply({ attributes: [], purpose: undefined });
              }}
            >
              Remove
            </button>
          ) : null}
        </div>
      </div>
    </details>
  );
}

function SaveButton({
  filters,
  people,
  suggested,
}: {
  filters: CountsRequest;
  people: number;
  suggested: string;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button
        type="button"
        className={btn.secondary}
        onClick={() => {
          setName(suggested.slice(0, 80));
          setOpen(true);
        }}
      >
        <Bookmark className="size-4" aria-hidden /> Save search
      </button>
    );
  return (
    <form
      className="flex flex-wrap items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveAudienceAction(name.trim(), filters, people);
          if (!r.ok) return void toast.error(r.error);
          toast.success('Saved. Everyone who uses the explorer can open it.');
          setOpen(false);
        });
      }}
    >
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        minLength={2}
        maxLength={80}
        required
        autoFocus
        aria-label="Name for this search"
        className={`${input} w-56 py-1.5 text-[13px]`}
      />
      <button className={btn.primary} disabled={pending || name.trim().length < 2}>
        Save
      </button>
      <button type="button" className={btn.ghost} onClick={() => setOpen(false)}>
        Cancel
      </button>
    </form>
  );
}

function SavedAndRecent({
  saved,
  recent,
  onOpen,
  onClearRecent,
}: {
  saved: SavedAudienceInfo[];
  recent: Recent[];
  onOpen: (f: CountsRequest) => void;
  onClearRecent: () => void;
}) {
  const [pending, start] = useTransition();
  return (
    <div className="rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
      <p className="flex items-center gap-2 text-[14px] font-semibold text-fg">
        <Bookmark className="size-4 text-accent" aria-hidden /> Saved searches
      </p>
      {saved.length ? (
        <ul className="mt-2 grid gap-1">
          {saved.map((s) => (
            <li key={s.id} className="group flex items-center gap-1">
              <button
                type="button"
                onClick={() => onOpen(s.filters)}
                className="min-w-0 flex-1 rounded-lg px-2 py-1.5 text-left hover:bg-surface-2"
              >
                <span className="block truncate text-[13px] font-medium text-fg">{s.name}</span>
                <span className="block truncate text-[11px] text-fg-3">
                  {s.people !== null ? `${fmt(s.people)} people when saved · ` : ''}
                  {s.createdByName ?? 'someone'}, {fmtDate(s.createdAt)}
                </span>
              </button>
              {s.mine ? (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const r = await removeSavedAudienceAction(s.id);
                      if (!r.ok) return void toast.error(r.error);
                      toast.success('Removed');
                    })
                  }
                  className="rounded-md p-1.5 text-fg-3 opacity-0 transition hover:bg-danger-soft hover:text-danger focus:opacity-100 group-hover:opacity-100"
                  aria-label={`Remove ${s.name}`}
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-[12px] text-fg-3">Press Save search above to keep a search for the team.</p>
      )}
      <div className="mt-4 flex items-center justify-between">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-fg">
          <Clock className="size-4 text-fg-3" aria-hidden /> Recent on this device
        </p>
        {recent.length ? (
          <button type="button" onClick={onClearRecent} className="text-[11.5px] text-fg-3 hover:text-danger">
            Clear
          </button>
        ) : null}
      </div>
      {recent.length ? (
        <ul className="mt-1 grid gap-0.5">
          {recent.map((r) => (
            <li key={r.label}>
              <button
                type="button"
                onClick={() => onOpen(r.filters)}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] hover:bg-surface-2"
              >
                <span className="min-w-0 truncate text-fg-2">{r.label}</span>
                <span className="num shrink-0 text-[11px] text-fg-3">{fmt(r.people)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-[12px] text-fg-3">Your last searches show here.</p>
      )}
    </div>
  );
}

function DraftMessage({
  templates,
  filters,
  segLabel,
  panels,
  people,
}: {
  templates: TemplateOption[];
  filters: CountsRequest;
  segLabel: Record<string, string>;
  panels: PanelInfo[];
  people: number;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [version, setVersion] = useState('');
  const [pending, start] = useTransition();
  const [made, setMade] = useState(false);
  const usable = filters.panels?.length
    ? templates.filter((t) => filters.panels!.includes(t.panel))
    : templates;
  const skipped = [
    filters.ageBands?.length ? 'age' : '',
    filters.genders?.length ? 'gender' : '',
    filters.verifiedEmailOnly ? 'verified e-mail' : '',
    filters.attributes?.length ? 'profile answers' : '',
  ].filter(Boolean);
  return (
    <>
      <button
        type="button"
        className={btn.secondary}
        onClick={() => {
          setOpen(true);
          setMade(false);
          setVersion(usable[0]?.id ?? '');
        }}
      >
        <Mail className="size-4" aria-hidden /> Draft a message
      </button>
      {open
        ? createPortal(
            <div
              className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4"
              role="dialog"
              aria-modal="true"
              aria-label="Draft a message"
            >
              <div className="w-full max-w-md rounded-2xl bg-surface p-5 shadow-lift">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[15px] font-semibold text-fg">Draft a message to this audience</p>
                    <p className="mt-0.5 text-[12.5px] text-fg-3">
                      Only a draft is made. Nothing is sent: a second person approves it in the Engagement
                      studio, and runs there are dry runs.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="rounded-md p-1 text-fg-3 hover:bg-surface-2"
                    aria-label="Close"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                </div>
                {made ? (
                  <div className="mt-4 grid gap-3 text-[13px]">
                    <p className="rounded-lg bg-teal-soft px-3 py-2 text-teal">
                      Draft made. It is waiting for approval.
                    </p>
                    <Link href="/communications" className={btn.primary}>
                      Open the Engagement studio
                    </Link>
                  </div>
                ) : usable.length ? (
                  <form
                    className="mt-4 grid gap-3 text-[13px]"
                    onSubmit={(e) => {
                      e.preventDefault();
                      start(async () => {
                        const r = await draftMessageAction(name.trim(), version, {
                          ...(filters.categories?.length
                            ? { categories: filters.categories.slice(0, 5) }
                            : {}),
                          ...(filters.countries?.length ? { countries: filters.countries.slice(0, 50) } : {}),
                        });
                        if (!r.ok) return void toast.error(r.error);
                        setMade(true);
                      });
                    }}
                  >
                    <label className="grid gap-1">
                      Campaign name
                      <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                        minLength={2}
                        maxLength={120}
                        className={input}
                      />
                    </label>
                    <label className="grid gap-1">
                      Approved template
                      <select value={version} onChange={(e) => setVersion(e.target.value)} className={input}>
                        {usable.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="rounded-lg bg-surface-2 px-3 py-2 text-[12.5px] text-fg-2">
                      <p>
                        Goes to members of{' '}
                        <b>{panelName(usable.find((t) => t.id === version)?.panel ?? '', panels)}</b>
                        {filters.categories?.length
                          ? ` in ${filters.categories.map((c) => segLabel[c] ?? c).join(', ')}`
                          : ''}
                        {filters.countries?.length
                          ? ` from ${filters.countries.map((c) => countryName(c)).join(', ')}`
                          : ''}
                        . About {fmt(people)} people match the whole search; consent, opt-outs and contact
                        limits are checked on the dry run.
                      </p>
                      {skipped.length ? (
                        <p className="mt-1 text-warn">
                          Messages use panel, segment and country only, so {skipped.join(', ')} will not
                          narrow it.
                        </p>
                      ) : null}
                    </div>
                    <div className="flex justify-end gap-2">
                      <button type="button" className={btn.ghost} onClick={() => setOpen(false)}>
                        Cancel
                      </button>
                      <button
                        className={btn.primary}
                        disabled={pending || name.trim().length < 2 || !version}
                      >
                        Make draft
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="mt-4 text-[13px] text-fg-2">
                    No approved template for {filters.panels?.length ? 'the picked panels' : 'any panel'} yet.
                    Write one and get it approved in the{' '}
                    <Link href="/communications" className="font-semibold text-accent">
                      Engagement studio
                    </Link>
                    .
                  </p>
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
