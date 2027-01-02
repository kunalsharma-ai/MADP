'use client';

import type { AgeBand, AudienceGender, CountCell } from '@madp/contracts';
import { Badge, fmt } from '@/components/ui';
import { cn } from '@/lib/cn';
import { mixIn } from '@/lib/look';

/** Charts shared by the Audience explorer, Audience segments and Geography screens. */
export const TINTS = ['var(--v1)', 'var(--v3)', '#f97316', '#10b981', '#0ea5e9', 'var(--v2)', '#eab308', '#14b8a6'];
export const AGE_LABEL: Record<AgeBand, string> = {
  'under-18': 'Under 18',
  '18-24': '18–24',
  '25-34': '25–34',
  '35-44': '35–44',
  '45-54': '45–54',
  '55-64': '55–64',
  '65+': '65+',
  unknown: 'Age not given',
};
export const GENDER_LABEL: Record<AudienceGender, string> = {
  female: 'Female',
  male: 'Male',
  other: 'Other',
  unknown: 'Not given',
};
export const GENDER_TINT: Record<AudienceGender, string> = {
  female: 'var(--v3)',
  male: 'var(--v1)',
  other: '#f59e0b',
  unknown: '#94a3b8',
};

export function Value({ cell }: { cell: CountCell }) {
  return cell.suppressed ? (
    <Badge>too few</Badge>
  ) : (
    <span className="num font-semibold text-fg">{fmt(cell.value)}</span>
  );
}

export function Columns({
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
              className="grow-y relative w-full max-w-10 transition group-hover:-translate-y-0.5 group-hover:brightness-110"
              style={{ height: `${h}%`, animationDelay: `${i * 60}ms` }}
            >
              {/* A 3D column: a lit front face, a shaded side and a rounded top cap. */}
              <span
                className="absolute inset-0 rounded-b-sm"
                style={{
                  backgroundImage: `linear-gradient(90deg, ${TINTS[i % TINTS.length]} 0%, ${mixIn(TINTS[i % TINTS.length], 87)} 62%, ${mixIn(TINTS[i % TINTS.length], 60)} 62%, ${mixIn(TINTS[i % TINTS.length], 47)} 100%)`,
                  boxShadow: `0 10px 18px -8px ${mixIn(TINTS[i % TINTS.length], 67)}`,
                }}
              />
              <span
                className="absolute inset-x-0 -top-1.5 h-3 rounded-[50%]"
                style={{ background: `linear-gradient(90deg, ${mixIn(TINTS[i % TINTS.length], 40)}, #ffffffcc)` }}
              />
            </span>
            <span className={cn('truncate text-[10.5px]', on ? 'font-semibold text-accent' : 'text-fg-3')}>
              {AGE_LABEL[r.key as AgeBand]?.replace('Age not given', 'Not given') ?? r.key}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function Donut({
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
      <svg
        viewBox="0 0 140 140"
        className="size-36 shrink-0 -rotate-90 drop-shadow-[0_10px_14px_rgba(99,102,241,0.28)]"
        role="img"
        aria-label="Gender split"
      >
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

/** A small area chart for a weekly series, drawn with a gradient fill that sweeps in. */
export function Sparkline({
  values,
  color = 'var(--v1)',
  height = 36,
}: {
  values: number[];
  color?: string;
  height?: number;
}) {
  const w = 120;
  const max = Math.max(1, ...values);
  const pts = values.map(
    (v, i) => [(i / Math.max(1, values.length - 1)) * w, height - 3 - (v / max) * (height - 6)] as const,
  );
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  // Only letters and digits: a colour like var(--v1) would break url(#…) and the area turns black.
  const id = `spark-${color.replace(/[^a-z0-9]/gi, '')}`;
  return (
    <svg
      viewBox={`0 0 ${w} ${height}`}
      className="h-9 w-full overflow-visible"
      preserveAspectRatio="none"
      aria-hidden
    >
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w},${height} L0,${height} Z`} fill={`url(#${id})`} />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        className="draw-line"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
