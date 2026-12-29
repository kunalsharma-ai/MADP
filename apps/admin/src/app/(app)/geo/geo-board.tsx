'use client';

import { useEffect, useMemo, useState, useTransition, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import type { CountsRequest, GeoResponse, OverlapResponse, PanelInfo } from '@madp/contracts';
import {
  Bookmark,
  Check,
  ChevronRight,
  Clock,
  Globe2,
  Layers,
  MapPin,
  MapPinOff,
  Telescope,
  Trophy,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { CountUp, TiltCard } from '@/components/dashboard/fx';
import { Columns, TINTS } from '@/components/audience-charts';
import { Country, countryName } from '@/components/country';
import { DownloadMenu } from '@/components/files';
import { Badge, btn, fmt, fmtDate, input } from '@/components/ui';
import { panelShort } from '@/lib/panel-names';
import { PANEL_TONES } from '@/lib/panel-tones';
import { cn } from '@/lib/cn';
import { saveAudienceAction } from '../audience/actions';
import { MadpSpin } from '@/components/madp-logo';
import { mixIn } from '@/lib/look';

const place = (k: string) => (k === 'unknown' ? 'Not given' : k);

export function GeoBoard({
  panels,
  segments,
  filters,
  country,
  state,
  world,
  view,
  overlap,
  map,
}: {
  panels: PanelInfo[];
  segments: { key: string; label: string }[];
  filters: { panels: string[]; categories: string[] };
  country: string | null;
  state: string | null;
  world: GeoResponse;
  view: GeoResponse;
  overlap: OverlapResponse;
  map: ReactNode;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const segLabel = useMemo(() => Object.fromEntries(segments.map((s) => [s.key, s.label])), [segments]);

  const href = (
    f: { panels: string[]; categories: string[] },
    extra: Record<string, string | null | undefined> = {},
  ) => {
    const q = new URLSearchParams();
    for (const p of f.panels) q.append('panel', p);
    for (const c of f.categories) q.append('category', c);
    for (const [k, v] of Object.entries(extra)) if (v) q.set(k, v);
    const s = q.toString();
    return s ? `/geo?${s}` : '/geo';
  };
  const go = (url: string) => start(() => router.replace(url, { scroll: false }));
  const toggle = (kind: 'panels' | 'categories', v: string) => {
    const list = filters[kind].includes(v) ? filters[kind].filter((x) => x !== v) : [...filters[kind], v];
    go(href({ ...filters, [kind]: list }, { country, state }));
  };

  // ---- tiles ----
  const countries = world.rows.filter((r) => r.key !== 'unknown');
  const top = view.rows.find((r) => r.key !== 'unknown' && r.uniquePeople);
  const multi = overlap.panelCombinations
    .filter((c) => c.panels.length > 1)
    .reduce((a, c) => a + (c.people ?? 0), 0);
  const unknown = view.rows.find((r) => r.key === 'unknown')?.uniquePeople ?? 0;
  const where = state ? place(state) : country ? countryName(country) : 'the world';

  const explorerHref = (() => {
    const q = new URLSearchParams();
    for (const p of filters.panels) q.append('panel', p);
    for (const c of filters.categories) q.append('category', c);
    if (country) q.append('country', country);
    const s = q.toString();
    return s ? `/audience?${s}` : '/audience';
  })();

  return (
    <div className="grid gap-4">
      {/* ---- live filters ---- */}
      <div className="rise flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-border/80 bg-surface px-4 py-3 shadow-soft">
        <ChipGroup label="Panels">
          {panels.map((p) => (
            <Pill
              key={p.code}
              on={filters.panels.includes(p.code)}
              onClick={() => toggle('panels', p.code)}
              dot={PANEL_TONES[p.code]?.[1]}
            >
              {panelShort(p.code, panels)}
            </Pill>
          ))}
        </ChipGroup>
        <ChipGroup label="Segments">
          {segments.map((s) => (
            <Pill
              key={s.key}
              on={filters.categories.includes(s.key)}
              onClick={() => toggle('categories', s.key)}
            >
              {s.label}
            </Pill>
          ))}
        </ChipGroup>
        <span className="ml-auto flex items-center gap-2 text-[12px] text-fg-3">
          {pending ? <MadpSpin className="size-4" /> : null}
          {filters.panels.length || filters.categories.length ? (
            <button
              type="button"
              className="font-semibold text-accent hover:underline"
              onClick={() => go(href({ panels: [], categories: [] }, { country, state }))}
            >
              Clear filters
            </button>
          ) : null}
        </span>
      </div>

      {/* ---- tiles ---- */}
      <div className={cn('grid grid-cols-2 gap-3 lg:grid-cols-5', pending && 'opacity-70')}>
        <Tile
          icon={Users}
          from="var(--v1)"
          to="var(--v2)"
          label={`People in ${where}`}
          value={view.uniquePeople}
        />
        <Tile icon={Globe2} from="#0ea5e9" to="#10b981" label="Countries reached" value={countries.length} />
        <Tile
          icon={Trophy}
          from="#f97316"
          to="var(--v3)"
          label={top ? `Top: ${country ? place(top.key) : countryName(top.key)}` : 'Top place'}
          value={
            top?.uniquePeople
              ? Math.round(((top.uniquePeople ?? 0) / Math.max(1, view.uniquePeople)) * 100)
              : 0
          }
          suffix="%"
        />
        <Tile icon={Layers} from="var(--v2)" to="var(--v3)" label="In 2 or more panels" value={multi} />
        <Tile icon={MapPinOff} from="#94a3b8" to="#64748b" label="Location not given" value={unknown ?? 0} />
      </div>

      {/* ---- map and places ---- */}
      <div className={cn('grid gap-4 xl:grid-cols-[1.4fr_1fr]', pending && 'opacity-70')}>
        <section className="rise rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Crumbs country={country} state={state} href={(extra) => href(filters, extra)} />
            <span className="flex flex-wrap items-center gap-2">
              <Link href={explorerHref} className={btn.ghost}>
                <Telescope className="size-4" aria-hidden /> Open in explorer
              </Link>
              <SaveSearch
                filters={filters}
                country={country}
                people={view.uniquePeople}
                suggested={describe(filters, country, segLabel, panels)}
              />
              <DownloadMenu
                screen="geo"
                title="Geography"
                subtitle={`${describe(filters, country, segLabel, panels)}${state ? `, ${state}` : ''}. Groups under ${view.minimumCellSize} are hidden.`}
                columns={[
                  {
                    key: 'place',
                    label: view.level === 'country' ? 'Country' : view.level === 'state' ? 'State' : 'City',
                  },
                  { key: 'people', label: 'Unique people', type: 'number' },
                  ...panels.map((p) => ({ key: p.code, label: p.shortName, type: 'number' as const })),
                ]}
                rows={view.rows.map((r) => ({
                  place: view.level === 'country' ? countryName(r.key) : place(r.key),
                  people: r.uniquePeople,
                  ...Object.fromEntries(panels.map((p) => [p.code, r.byPanel[p.code as 't2o'] ?? null])),
                }))}
              />
            </span>
          </div>
          {view.level === 'country' ? (
            <div className="mt-3">{map}</div>
          ) : (
            <div className="mt-3">
              <p className="rounded-xl bg-surface-2/60 px-3 py-2 text-[12.5px] text-fg-2">
                Top {view.level === 'state' ? 'states and provinces' : 'cities'} in {where}.{' '}
                {view.level === 'state' ? 'Click a column to see its cities.' : ''}
              </p>
              <div className="capitalize">
                <Columns
                  rows={view.rows
                    .filter((r) => !r.suppressed && r.uniquePeople && r.key !== 'unknown')
                    .slice(0, 10)
                    .map((r) => ({ key: r.key, value: r.uniquePeople, suppressed: false }))}
                  active={[]}
                  onPick={(k) => view.level === 'state' && go(href(filters, { country, state: k }))}
                />
              </div>
            </div>
          )}
        </section>
        <Places view={view} href={(extra) => href(filters, extra)} country={country} />
      </div>

      {/* ---- overlap ---- */}
      <div className={cn('grid gap-4 lg:grid-cols-2', pending && 'opacity-70')}>
        <Venn overlap={overlap} panels={panels} />
        <SegmentOverlap overlap={overlap} segments={segments} />
      </div>

      {view.timezones.length ? <TimeZones zones={view.timezones} /> : null}

      <p className="text-xs text-fg-3">
        Counted {fmtDate(view.computedAt)}. Groups smaller than {view.minimumCellSize} people are hidden to
        protect privacy. A person counts once, at the place their highest-priority panel gave.
      </p>
    </div>
  );
}

function describe(
  f: { panels: string[]; categories: string[] },
  country: string | null,
  seg: Record<string, string>,
  panels: PanelInfo[],
) {
  const parts = [
    f.panels.map((p) => panelShort(p, panels)).join(' + '),
    f.categories.map((c) => seg[c] ?? c).join(', '),
    country ? countryName(country) : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Everyone, every panel';
}

function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-fg-3">{label}</span>
      {children}
    </div>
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
          ? 'border-transparent bg-gradient-to-r from-[var(--v1-ink)] to-[var(--v2)] text-white shadow-soft'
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

function Tile({
  icon: Icon,
  from,
  to,
  label,
  value,
  suffix,
}: {
  icon: LucideIcon;
  from: string;
  to: string;
  label: string;
  value: number;
  suffix?: string;
}) {
  return (
    <TiltCard className="rise rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
      <span
        className="pop mb-2 grid size-10 place-items-center rounded-xl text-white shadow-lift"
        style={{ backgroundImage: `linear-gradient(135deg, ${from}, ${to})` }}
      >
        <Icon className="size-5" aria-hidden />
      </span>
      <p className="truncate text-[12px] text-fg-3">{label}</p>
      <p className="text-[24px] font-bold leading-tight text-fg">
        <CountUp value={value} />
        {suffix}
      </p>
    </TiltCard>
  );
}

function Crumbs({
  country,
  state,
  href,
}: {
  country: string | null;
  state: string | null;
  href: (extra: Record<string, string | null | undefined>) => string;
}) {
  return (
    <nav aria-label="Where you are" className="flex flex-wrap items-center gap-1 text-[14px]">
      <MapPin className="size-4 text-accent" aria-hidden />
      <Link
        href={href({})}
        className={cn('rounded-md px-1.5 py-0.5 hover:bg-surface-2', !country && 'font-semibold text-fg')}
      >
        World
      </Link>
      {country ? (
        <>
          <ChevronRight className="size-4 text-fg-3" aria-hidden />
          <Link
            href={href({ country })}
            className={cn('rounded-md px-1.5 py-0.5 hover:bg-surface-2', !state && 'font-semibold text-fg')}
          >
            <Country code={country} />
          </Link>
        </>
      ) : null}
      {state ? (
        <>
          <ChevronRight className="size-4 text-fg-3" aria-hidden />
          <span className="px-1.5 font-semibold capitalize text-fg">{place(state)}</span>
        </>
      ) : null}
    </nav>
  );
}

/** Places with enough people, each a bar; the small ones folded into one line that opens on click. */
function Places({
  view,
  href,
  country,
}: {
  view: GeoResponse;
  href: (extra: Record<string, string | null | undefined>) => string;
  country: string | null;
}) {
  const [more, setMore] = useState(false);
  const big = view.rows.filter((r) => !r.suppressed && r.uniquePeople);
  const small = view.rows.filter((r) => r.suppressed);
  const max = Math.max(1, ...big.map((r) => r.uniquePeople ?? 0));
  const link = (k: string) =>
    view.level === 'country'
      ? href({ country: k })
      : view.level === 'state'
        ? href({ country, state: k })
        : null;
  const label = (k: string) =>
    view.level === 'country' ? <Country code={k} /> : <span className="capitalize">{place(k)}</span>;
  const what = view.level === 'country' ? 'countries' : view.level === 'state' ? 'states' : 'cities';
  return (
    <section className="rise flex min-h-0 flex-col rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
      <p className="text-[14px] font-semibold text-fg">
        {big.length} {what} with people
      </p>
      <p className="text-[12px] text-fg-3">
        {link('x') ? 'Click one to look inside.' : 'The smallest level.'}
      </p>
      <ul className="mt-2 grid max-h-[430px] gap-1 overflow-y-auto pr-1">
        {big.map((r, i) => {
          const to = r.key !== 'unknown' ? link(r.key) : null;
          const body = (
            <>
              <span className="flex items-center justify-between gap-2 text-[13px]">
                <span className="min-w-0 truncate">{label(r.key)}</span>
                <span className="num font-semibold">{fmt(r.uniquePeople)}</span>
              </span>
              <span className="mt-1 block h-2 overflow-hidden rounded-full bg-surface-2">
                <span
                  className="grow-x flex h-full overflow-hidden rounded-full"
                  style={{ width: `${((r.uniquePeople ?? 0) / max) * 100}%`, animationDelay: `${i * 30}ms` }}
                >
                  {(['t2o', 'mfr', 'mho'] as const).map((p) => (
                    <span
                      key={p}
                      className="h-full"
                      style={{ flexGrow: r.byPanel[p] ?? 0, background: PANEL_TONES[p]?.[1] }}
                    />
                  ))}
                </span>
              </span>
            </>
          );
          return (
            <li key={r.key}>
              {to ? (
                <Link href={to} scroll={false} className="block rounded-lg px-2 py-1.5 hover:bg-surface-2">
                  {body}
                </Link>
              ) : (
                <div className="px-2 py-1.5">{body}</div>
              )}
            </li>
          );
        })}
        {small.length ? (
          <li>
            <button
              type="button"
              onClick={() => setMore((m) => !m)}
              className="w-full rounded-lg bg-surface-2/60 px-2 py-2 text-left text-[12.5px] text-fg-2 hover:bg-surface-2"
            >
              {more ? 'Hide' : 'Show'} {small.length} more {what} with fewer than {view.minimumCellSize}{' '}
              people each
            </button>
            {more ? (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {small.map((r) => {
                  const to = r.key !== 'unknown' ? link(r.key) : null;
                  return to ? (
                    <Link
                      key={r.key}
                      href={to}
                      scroll={false}
                      className="rounded-full border border-border px-2 py-0.5 text-[12px] hover:bg-surface-2"
                    >
                      {label(r.key)}
                    </Link>
                  ) : (
                    <span key={r.key} className="rounded-full border border-border px-2 py-0.5 text-[12px]">
                      {label(r.key)}
                    </span>
                  );
                })}
              </div>
            ) : null}
          </li>
        ) : null}
        {!big.length && !small.length ? <li className="text-[13px] text-fg-3">No one here.</li> : null}
      </ul>
      <p className="mt-2 flex flex-wrap gap-3 text-[11px] text-fg-3">
        {(['t2o', 'mfr', 'mho'] as const).map((p) => (
          <span key={p} className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full" style={{ background: PANEL_TONES[p]?.[1] }} />
            {p.toUpperCase()}
          </span>
        ))}
      </p>
    </section>
  );
}

/** Three panels as three circles; every region shows the people in exactly those panels. */
function Venn({ overlap, panels }: { overlap: OverlapResponse; panels: PanelInfo[] }) {
  const three = panels.slice(0, 3).map((p) => p.code);
  const val = (set: string[]) => {
    const key = [...set].sort().join('+');
    const c = overlap.panelCombinations.find((x) => [...x.panels].sort().join('+') === key);
    return c ? (c.suppressed ? 'few' : fmt(c.people)) : '0';
  };
  const [a, b, c] = three;
  const C = [
    { x: 150, y: 125, code: a },
    { x: 260, y: 125, code: b },
    { x: 205, y: 215, code: c },
  ];
  const labels: { x: number; y: number; set: string[]; big?: boolean }[] =
    a && b && c
      ? [
          { x: 112, y: 105, set: [a] },
          { x: 298, y: 105, set: [b] },
          { x: 205, y: 275, set: [c] },
          { x: 205, y: 95, set: [a, b] },
          { x: 160, y: 195, set: [a, c] },
          { x: 250, y: 195, set: [b, c] },
          { x: 205, y: 160, set: [a, b, c], big: true },
        ]
      : [];
  const multi = overlap.panelCombinations
    .filter((x) => x.panels.length > 1)
    .reduce((s, x) => s + (x.people ?? 0), 0);
  return (
    <section className="rise rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
      <p className="text-[14px] font-semibold text-fg">Who is in which panels</p>
      <p className="text-[12px] text-fg-3">
        Each number is people in exactly those panels. <b className="text-fg">{fmt(multi)}</b> people are in
        more than one ({Math.round((multi / Math.max(1, overlap.uniquePeople)) * 100)}%).
      </p>
      {labels.length ? (
        <svg
          viewBox="0 0 410 345"
          className="mx-auto mt-2 w-full max-w-md"
          role="img"
          aria-label="Panel overlap"
        >
          <defs>
            {C.map((k) => (
              <radialGradient key={k.code} id={`venn-${k.code}`} cx="35%" cy="30%" r="80%">
                <stop offset="0%" stopColor={PANEL_TONES[k.code!]?.[0] ?? 'var(--v1-pale)'} stopOpacity="0.75" />
                <stop offset="100%" stopColor={PANEL_TONES[k.code!]?.[1] ?? 'var(--v1)'} stopOpacity="0.4" />
              </radialGradient>
            ))}
          </defs>
          {C.map((k, i) => (
            <g
              key={k.code}
              className="pop-in"
              style={{ animationDelay: `${i * 120}ms`, transformOrigin: `${k.x}px ${k.y}px` }}
            >
              <circle
                cx={k.x}
                cy={k.y}
                r="98"
                fill={`url(#venn-${k.code})`}
                style={{ mixBlendMode: 'multiply' }}
              />
              <circle
                cx={k.x}
                cy={k.y}
                r="98"
                fill="none"
                stroke={PANEL_TONES[k.code!]?.[1] ?? 'var(--v1)'}
                strokeWidth="1.5"
              />
            </g>
          ))}
          {C.map((k, i) => (
            <text
              key={`n-${k.code}`}
              x={i === 2 ? k.x : i === 0 ? k.x - 70 : k.x + 70}
              y={i === 2 ? k.y + 112 : k.y - 92}
              textAnchor="middle"
              fontSize="13"
              fontWeight="700"
              fill={PANEL_TONES[k.code!]?.[1] ?? 'var(--v1)'}
            >
              {panelShort(k.code!, panels)}
            </text>
          ))}
          {labels.map((l) => (
            <text
              key={l.set.join('+')}
              x={l.x}
              y={l.y}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize={l.big ? 17 : 14}
              fontWeight="700"
              className="fill-fg"
            >
              {val(l.set)}
            </text>
          ))}
        </svg>
      ) : (
        <ul className="mt-2 grid gap-1 text-[13px]">
          {overlap.panelCombinations.map((x) => (
            <li key={x.panels.join('+')} className="flex justify-between">
              {x.panels.map((p) => panelShort(p, panels)).join(' + ')}
              <span className="num font-semibold">{x.suppressed ? 'few' : fmt(x.people)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Pick a segment and see how many of its people are also in each other one. */
function SegmentOverlap({
  overlap,
  segments,
}: {
  overlap: OverlapResponse;
  segments: { key: string; label: string }[];
}) {
  const usable = segments.filter((s) =>
    overlap.categoryMatrix.some((m) => m.a === s.key && m.b === s.key && (m.people ?? 0) > 0),
  );
  const [pick, setPick] = useState(usable[0]?.key ?? '');
  const total = overlap.categoryMatrix.find((m) => m.a === pick && m.b === pick)?.people ?? 0;
  const rows = overlap.categoryMatrix
    .filter((m) => m.a === pick && m.b !== pick)
    .sort((x, y) => (y.people ?? 0) - (x.people ?? 0));
  const label = (k: string) => segments.find((s) => s.key === k)?.label ?? k;
  return (
    <section className="rise rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
      <p className="text-[14px] font-semibold text-fg">Who is in two segments</p>
      <p className="text-[12px] text-fg-3">Pick a segment to see who else its people are.</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {usable.map((s) => (
          <Pill key={s.key} on={pick === s.key} onClick={() => setPick(s.key)}>
            {s.label}
          </Pill>
        ))}
      </div>
      {pick ? (
        <div className="mt-3 grid gap-2 text-[13px]">
          <p className="text-fg-2">
            <b className="text-fg">{fmt(total)}</b> people are {label(pick)}. Of them:
          </p>
          {!rows.length ? <p className="text-fg-3">None of them is in another segment.</p> : null}
          {rows.map((m, i) => {
            const share = (m.people ?? 0) / Math.max(1, total);
            return (
              <div key={m.b}>
                <div className="flex justify-between">
                  <span>
                    also <b>{label(m.b)}</b>
                  </span>
                  <span>
                    {m.suppressed ? (
                      <Badge>too few</Badge>
                    ) : (
                      <>
                        <span className="num font-semibold">{fmt(m.people)}</span>{' '}
                        <span className="text-[11px] text-fg-3">({Math.round(share * 100)}%)</span>
                      </>
                    )}
                  </span>
                </div>
                <span className="mt-1 block h-2 overflow-hidden rounded-full bg-surface-2">
                  <span
                    className="grow-x block h-full rounded-full"
                    style={{
                      width: `${share * 100}%`,
                      backgroundImage: `linear-gradient(90deg, ${mixIn(TINTS[i % TINTS.length], 60)}, ${TINTS[i % TINTS.length]})`,
                    }}
                  />
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="mt-3 text-[13px] text-fg-3">No segment has people for these filters.</p>
      )}
    </section>
  );
}

/** Local time for the most common time zones, and whether it is a good hour to send. */
function TimeZones({ zones }: { zones: GeoResponse['timezones'] }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  const known = zones.filter((z) => z.key !== 'unknown');
  const total = Math.max(
    1,
    zones.reduce((a, z) => a + (z.people ?? 0), 0),
  );
  return (
    <section className="rise rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
      <p className="flex items-center gap-2 text-[14px] font-semibold text-fg">
        <Clock className="size-4 text-accent" aria-hidden /> What time is it for them now
      </p>
      <p className="text-[12px] text-fg-3">
        Green means a good hour to send (10:00 to 19:59 their time). Quiet hours still apply to every message.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {known.map((z) => {
          let time = '';
          let hour = -1;
          try {
            if (now) {
              const parts = new Intl.DateTimeFormat('en-GB', {
                timeZone: z.key,
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              }).formatToParts(now);
              hour = Number(parts.find((p) => p.type === 'hour')?.value ?? -1);
              time = `${parts.find((p) => p.type === 'hour')?.value}:${parts.find((p) => p.type === 'minute')?.value}`;
            }
          } catch {
            time = '';
          }
          const good = hour >= 10 && hour < 20;
          const night = hour >= 22 || (hour >= 0 && hour < 7);
          return (
            <div key={z.key} className="rounded-xl border border-border p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[12px] text-fg-3">{z.key.replace(/_/g, ' ')}</span>
                <span className="num text-[12px] font-semibold">
                  {z.people === null ? 'few' : `${Math.round(((z.people ?? 0) / total) * 100)}%`}
                </span>
              </div>
              <p className="num mt-1 text-[22px] font-bold text-fg">{time || '—'}</p>
              {hour >= 0 ? (
                <span
                  className={cn(
                    'mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold',
                    good
                      ? 'bg-teal-soft text-teal'
                      : night
                        ? 'bg-surface-2 text-fg-3'
                        : 'bg-warn-soft text-warn',
                  )}
                >
                  {good ? 'Good time to send' : night ? 'Night, wait' : 'Off-peak'}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function SaveSearch({
  filters,
  country,
  people,
  suggested,
}: {
  filters: { panels: string[]; categories: string[] };
  country: string | null;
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
        className={btn.ghost}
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
      className="flex items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveAudienceAction(
            name.trim(),
            {
              ...(filters.panels.length
                ? { panels: filters.panels as NonNullable<CountsRequest['panels']> }
                : {}),
              ...(filters.categories.length
                ? { categories: filters.categories as NonNullable<CountsRequest['categories']> }
                : {}),
              ...(country ? { countries: [country] } : {}),
            },
            people,
          );
          if (!r.ok) return void toast.error(r.error);
          toast.success('Saved. It opens from the Audience explorer.');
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
        className={`${input} w-48 py-1.5 text-[13px]`}
      />
      <button className={btn.primary} disabled={pending || name.trim().length < 2}>
        Save
      </button>
    </form>
  );
}
