import { panelShort } from '@/lib/panel-names';
import type { ReactNode } from 'react';
import {
  AUDIENCE_CATEGORY_LABELS,
  type AudienceCategory,
  type DataMode,
  type PanelCode,
} from '@madp/contracts';
import { Sparkles } from 'lucide-react';
import { cn } from '@/lib/cn';
import { ScreenInfo } from './screen-info';
import { PageHero, ScreenIcon, ShortDescription } from './page-header-parts';
import { CountUp, TiltCard } from './dashboard/fx';
import { mixIn } from '@/lib/look';

export function Card({ className, children, id }: { className?: string; children: ReactNode; id?: string }) {
  return (
    <section
      id={id}
      className={cn(
        'card-sheen rise rounded-2xl border border-border/80 bg-surface shadow-soft transition-shadow duration-300 hover:shadow-lift',
        className,
      )}
    >
      {children}
    </section>
  );
}

export function CardHeader({
  title,
  hint,
  action,
}: {
  title: ReactNode;
  hint?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-border px-5 py-3.5">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-sm font-semibold tracking-tight text-fg">
          <span className="bead size-2.5 shrink-0 rounded-full" aria-hidden />
          <span className="min-w-0">{title}</span>
        </h2>
        {hint ? <p className="mt-0.5 pl-[18px] text-xs text-fg-3">{hint}</p> : null}
      </div>
      {action}
    </header>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <PageHero>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 items-start gap-5">
          <ScreenIcon />
          <div className="min-w-0">
            {eyebrow ? (
              <p className="hero-eyebrow inline-flex items-center gap-1.5 rounded-full bg-white/70 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.16em] shadow-sm dark:bg-white/10">
                <span className="ping-dot relative size-1.5 rounded-full" aria-hidden />
                {eyebrow}
              </p>
            ) : null}
            <h1 className="mt-1.5 flex items-center text-[26px] font-bold tracking-tight text-fg sm:text-[28px]">
              <span className="min-w-0 break-words">{title}</span>
              <ScreenInfo />
            </h1>
            {description ? <ShortDescription>{description}</ShortDescription> : null}
          </div>
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </PageHero>
  );
}

type Tone = 'neutral' | 'accent' | 'teal' | 'warn' | 'danger' | 'demo';
const tones: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-fg-2',
  accent: 'bg-accent-soft text-accent',
  teal: 'bg-teal-soft text-teal',
  warn: 'bg-warn-soft text-warn',
  danger: 'bg-danger-soft text-danger',
  demo: 'bg-demo-soft text-demo',
};
export function Badge({
  tone = 'neutral',
  children,
  className,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function PanelChip({ panel, label }: { panel: PanelCode; label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] font-semibold text-fg-2">
      <span
        className="size-1.5 rounded-full"
        style={{ background: `var(--panel-${panel}, var(--text-3))` }}
        aria-hidden
      />
      {label ?? panelShort(panel)}
    </span>
  );
}

export function CategoryChip({ category, label }: { category: AudienceCategory; label?: string }) {
  return <Badge tone="neutral">{label ?? AUDIENCE_CATEGORY_LABELS[category] ?? category}</Badge>;
}

export function DataModeBadge({ mode }: { mode: DataMode }) {
  return mode === 'demo' ? <Badge tone="demo">DEMO data</Badge> : <Badge tone="teal">Live data</Badge>;
}

/** Shown on every screen that renders panel data while it comes from DEMO fixtures. */
export function DemoBanner({ mode }: { mode: DataMode }) {
  if (mode !== 'demo') return null;
  return (
    <div
      role="note"
      className="mb-5 flex items-start gap-3 rounded-2xl border border-demo/30 bg-demo-soft px-4 py-2.5 text-[13px] text-fg"
    >
      <Badge tone="demo">DEMO</Badge>
      <p>
        Counts and people on this screen are <strong>synthetic fixtures</strong>, not panel data. Question
        definitions for T2O and MHO come from their repository exports; MFR questions are placeholders. Live
        data appears only after read-only access to each panel is approved.
      </p>
    </div>
  );
}

const STAT_TINTS: [string, string][] = [
  ['var(--v1)', 'var(--v2)'],
  ['var(--v3)', '#f43f5e'],
  ['#f97316', '#f59e0b'],
  ['#10b981', '#14b8a6'],
  ['#0ea5e9', '#3b82f6'],
  ['var(--v2)', 'var(--v2b)'],
  ['#06b6d4', '#10b981'],
];
/** A stable colour pair for a tile, picked from its label, so the same tile keeps its colour on every visit. */
function tintOf(label: string): [string, string] {
  let h = 0;
  for (const ch of label) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return STAT_TINTS[h % STAT_TINTS.length]!;
}

/**
 * A headline number on a 3D card that leans toward the pointer. Plain whole numbers (as fmt() writes them) count up
 * when the card appears; anything else is shown as it is.
 */
export function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: 'accent' | 'teal';
}) {
  const [from, to] = tintOf(label);
  const n =
    typeof value === 'string' && /^\d{1,3}(,\d{2,3})*$|^\d+$/.test(value)
      ? Number(value.replaceAll(',', ''))
      : null;
  return (
    // The entry animation sits on a wrapper: an animation's end state would otherwise override the tilt transform.
    <div className="rise">
      <TiltCard className="h-full overflow-hidden rounded-2xl border border-border/80 bg-surface px-5 py-4 shadow-soft">
        <span
          className="absolute inset-x-0 top-0 h-1"
          style={{ backgroundImage: `linear-gradient(90deg, ${from}, ${to})` }}
          aria-hidden
        />
        <span
          className="float-a pointer-events-none absolute -right-8 -top-8 size-24 rounded-full opacity-20 blur-xl"
          style={{ background: `radial-gradient(circle at 30% 30%, ${from}, ${to})` }}
          aria-hidden
        />
        <p className="relative flex items-center gap-2 text-xs font-medium text-fg-3">
          <span
            className="size-2 shrink-0 rounded-full"
            style={{
              backgroundImage: `linear-gradient(135deg, ${from}, ${to})`,
              boxShadow: `0 0 0 3px ${mixIn(from, 13)}`,
            }}
            aria-hidden
          />
          {label}
        </p>
        <p
          className={cn(
            'num relative mt-1.5 text-[28px] font-semibold leading-none tracking-tight',
            tone === 'accent' ? 'text-accent' : tone === 'teal' ? 'text-teal' : 'text-fg',
          )}
        >
          {n !== null ? <CountUp value={n} duration={1100} /> : value}
        </p>
        {hint ? <p className="relative mt-2 text-xs text-fg-3">{hint}</p> : null}
      </TiltCard>
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="ev-card rounded-2xl px-6 py-14 text-center">
      <span className="relative mx-auto mb-4 block size-14" aria-hidden>
        <span className="ping-soft absolute inset-0 rounded-2xl bg-[var(--v2-soft)]/30" />
        <span className="float-icon icon-3d relative grid size-full place-items-center rounded-2xl bg-gradient-to-br from-[var(--v1-soft)] via-[var(--v2)] to-[var(--v3)] text-white shadow-[0_16px_28px_-14px_var(--v2)]">
          <span className="absolute inset-x-1.5 top-1 h-1/2 rounded-t-xl bg-gradient-to-b from-white/45 to-transparent" />
          <Sparkles className="relative size-6" />
        </span>
      </span>
      <p className="text-sm font-semibold text-fg">{title}</p>
      {children ? <div className="mx-auto mt-1.5 max-w-md text-sm text-fg-3">{children}</div> : null}
    </div>
  );
}

export const btn = {
  primary:
    'btn-shine inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[var(--v1-ink)] to-[var(--v2)] px-3.5 py-2 text-sm font-medium text-white shadow-[0_6px_16px_-8px_rgba(99,102,241,0.8)] transition hover:-translate-y-px hover:brightness-110 disabled:opacity-50',
  secondary:
    'inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-1.5 text-sm font-semibold text-fg shadow-soft transition hover:-translate-y-px hover:bg-surface-2 disabled:opacity-50',
  ghost:
    'inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-medium text-fg-2 transition hover:bg-surface-2 hover:text-fg',
};
/** A filter or view tab drawn as a pill. The picked one lights up in the console's gradient and lifts a little. */
export const pill = (active: boolean) =>
  cn(
    'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[12.5px] font-medium transition hover:-translate-y-px',
    active
      ? 'border-transparent bg-gradient-to-r from-[var(--v1-ink)] via-[var(--v2)] to-[var(--v3)] text-white shadow-[0_8px_18px_-10px_rgba(139,92,246,0.9)]'
      : 'border-border bg-surface text-fg-2 shadow-soft hover:border-accent/40 hover:text-fg',
  );

export const input =
  'w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-3 transition focus:border-accent focus:shadow-[0_0_0_3px_color-mix(in_oklab,var(--accent)_18%,transparent)]';

export const fmt = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : new Intl.NumberFormat('en-IN').format(n);
export const fmtDate = (d: string | null | undefined) =>
  d
    ? new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
        .format(new Date(d))
        // non-breaking spaces, so a date never wraps over several lines in a narrow column
        .replaceAll(' ', '\u00a0')
    : '—';

export function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[13px]">
        <thead>
          <tr className="table-head border-b border-border text-[11px] uppercase tracking-wider text-fg-3">
            {head.map((h, i) => (
              <th key={i} scope="col" className="px-5 py-3 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border [&>tr]:transition-colors [&>tr:hover]:bg-accent-soft/40">
          {children}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Page links under a long list. params are the current search params; only "page" (and "size" when the reader
 * picks another page size) change. With `sizes`, a "Rows per page" choice is shown too; picking one goes back to page 1.
 */
export function Pager({
  total,
  page,
  size,
  path,
  params,
  sizes,
  sizeParam = 'size',
  pageParam = 'page',
  anchor,
}: {
  total: number;
  page: number;
  size: number;
  path: string;
  params: Record<string, string | undefined>;
  /** Page sizes the reader can pick, e.g. PAGE_SIZES. Leave out for a fixed size. */
  sizes?: readonly number[];
  sizeParam?: string;
  /** Use another name when two lists on one screen page on their own. */
  pageParam?: string;
  /** An element id to land on, so a list lower down the screen stays in view after a page change. */
  anchor?: string;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  const smallest = sizes?.length ? Math.min(...sizes) : size;
  if (pages <= 1 && total <= smallest) return null;
  const href = (n: number, s = size) => {
    const q = new URLSearchParams(
      Object.entries(params).filter(
        (e): e is [string, string] => !!e[1] && e[0] !== pageParam && e[0] !== sizeParam,
      ),
    );
    if (sizes?.length && s !== sizes[0]) q.set(sizeParam, String(s));
    else if (!sizes?.length && params[sizeParam]) q.set(sizeParam, params[sizeParam]!);
    if (n > 1) q.set(pageParam, String(n));
    const str = q.toString();
    return `${str ? `${path}?${str}` : path}${anchor ? `#${anchor}` : ''}`;
  };
  const shown = Math.min(Math.max(page, 1), pages);
  const near = [...new Set([1, shown - 1, shown, shown + 1, pages])]
    .filter((n) => n >= 1 && n <= pages)
    .sort((a, b) => a - b);
  const cell =
    'grid h-9 min-w-9 place-items-center rounded-xl px-3 text-[13px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';
  const plain = 'border border-border bg-surface hover:bg-surface-2';
  const off = 'border border-border bg-surface opacity-40 pointer-events-none';
  return (
    <nav
      aria-label="Pages"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-border px-5 py-3"
    >
      <p className="text-[13px] text-fg-3">
        {total === 0 ? (
          'Nothing to show'
        ) : (
          <>
            Showing <b className="text-fg-2">{fmt((shown - 1) * size + 1)}–{fmt(Math.min(total, shown * size))}</b> of{' '}
            <b className="text-fg-2">{fmt(total)}</b>
            {pages > 1 ? (
              <span className="whitespace-nowrap">
                {' '}
                · page {fmt(shown)} of {fmt(pages)}
              </span>
            ) : null}
          </>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {sizes?.length ? (
          <div className="flex items-center gap-1.5 text-[12px] text-fg-3" role="group" aria-label="Rows per page">
            <span className="whitespace-nowrap">Rows per page</span>
            {sizes.map((s) => (
              <a
                key={s}
                href={href(1, s)}
                aria-current={s === size ? 'true' : undefined}
                className={cn(
                  'grid h-8 min-w-9 place-items-center rounded-lg px-2 text-[12px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                  s === size
                    ? 'bg-gradient-to-r from-[var(--v1-ink)] to-[var(--v2)] text-white shadow-soft'
                    : 'border border-border bg-surface text-fg-2 hover:bg-surface-2',
                )}
              >
                {s}
              </a>
            ))}
          </div>
        ) : null}
        {pages > 1 ? (
          <div className="flex flex-wrap items-center gap-1">
            {shown > 1 ? (
              <a href={href(shown - 1)} rel="prev" className={cn(cell, plain)}>
                Previous
              </a>
            ) : (
              <span aria-hidden className={cn(cell, off)}>
                Previous
              </span>
            )}
            {near.map((n, i) => (
              <span key={n} className="flex items-center gap-1">
                {i > 0 && n - near[i - 1]! > 1 ? <span className="px-1 text-fg-3">…</span> : null}
                <a
                  href={href(n)}
                  aria-current={n === shown ? 'page' : undefined}
                  aria-label={`Page ${n}`}
                  className={cn(
                    cell,
                    n === shown ? 'bg-gradient-to-r from-[var(--v1-ink)] to-[var(--v2)] text-white shadow-soft' : plain,
                  )}
                >
                  {n}
                </a>
              </span>
            ))}
            {shown < pages ? (
              <a href={href(shown + 1)} rel="next" className={cn(cell, plain)}>
                Next
              </a>
            ) : (
              <span aria-hidden className={cn(cell, off)}>
                Next
              </span>
            )}
          </div>
        ) : null}
      </div>
    </nav>
  );
}

/** A checkbox drawn as a pill that lights up when ticked. Works in plain GET forms, no script needed. */
export function ChipCheck({
  name,
  value,
  label,
  defaultChecked,
  dot,
}: {
  name: string;
  value: string;
  label: ReactNode;
  defaultChecked?: boolean;
  /** Optional colour dot, e.g. a panel colour. */
  dot?: string;
}) {
  return (
    <label className="inline-flex cursor-pointer select-none items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-[13px] font-medium text-fg-2 transition hover:border-accent/50 has-[:checked]:border-transparent has-[:checked]:bg-gradient-to-r has-[:checked]:from-[var(--v1-ink)] has-[:checked]:to-[var(--v2)] has-[:checked]:text-white has-[:checked]:shadow-soft has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent">
      <input type="checkbox" name={name} value={value} defaultChecked={defaultChecked} className="sr-only" />
      {dot ? (
        <span className="size-2 rounded-full ring-2 ring-white/60" style={{ background: dot }} aria-hidden />
      ) : null}
      {label}
    </label>
  );
}

/** A list of named counts with a coloured bar each. Suppressed cells say so instead of a number. */
export function BarList({
  rows,
  empty = 'No data yet.',
}: {
  rows: { key: string; label: ReactNode; value: number | null; suppressed?: boolean }[];
  empty?: string;
}) {
  if (!rows.length) return <p className="px-5 py-6 text-sm text-fg-3">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => r.value ?? 0));
  const tints = ['var(--v1)', 'var(--v3)', '#f97316', '#10b981', '#0ea5e9', 'var(--v2)', '#eab308'];
  return (
    <ul className="space-y-3 px-5 py-4">
      {rows.map((r, i) => (
        <li key={r.key} className="text-[13px]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-fg">{r.label}</span>
            <span className="num font-semibold text-fg">
              {r.suppressed ? <Badge>too few to show</Badge> : fmt(r.value)}
            </span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2">
            <div
              className="grow-x h-full rounded-full"
              style={{
                width: `${((r.value ?? 0) / max) * 100}%`,
                backgroundImage: `linear-gradient(90deg, ${mixIn(tints[i % tints.length], 60)}, ${tints[i % tints.length]})`,
                animationDelay: `${i * 60}ms`,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
