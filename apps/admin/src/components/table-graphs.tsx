'use client';

import { useMemo } from 'react';
import {
  colourOf,
  graphColumns,
  split,
  timeline,
  type ColFilter,
  type ColInfo,
  type Filters,
  type RowValues,
} from '@/lib/table-engine';

const n = (x: number) => x.toLocaleString('en-IN');
const R = 46;
const ROUND = 2 * Math.PI * R;

/** The biggest slices, with the small rest added up. */
const top = (rows: { label: string; n: number }[], max: number) => {
  if (rows.length <= max) return rows.map((r) => ({ ...r, rest: false }));
  const head = rows.slice(0, max - 1).map((r) => ({ ...r, rest: false }));
  return [...head, { label: 'Other', n: rows.slice(max - 1).reduce((a, r) => a + r.n, 0), rest: true }];
};

/**
 * Number cards and graphs above a table. They count the rows the browser already has (no request, no chart library),
 * and every card, bar and slice filters the table when pressed.
 */
export function TableGraphs({
  rows,
  all,
  heads,
  cols,
  filters,
  onFilter,
  noun,
  mode,
  scope,
  canFilter,
}: {
  /** The rows that match now. */
  rows: RowValues[];
  /** Every row of the table, for the number cards. */
  all: RowValues[];
  heads: string[];
  cols: ColInfo[];
  filters: Filters;
  onFilter: (col: number, f: ColFilter | null) => void;
  noun: string;
  /** What to draw: number cards, graphs or both. */
  mode: 'all' | 'cards' | 'graphs';
  /** Said beside each graph when the browser has only part of the list. */
  scope: string;
  canFilter: (col: number) => boolean;
}) {
  const pick = useMemo(() => graphColumns(heads, cols), [heads, cols]);
  const main = pick.state ?? pick.by;
  const second = pick.by ?? pick.state;
  const states = useMemo(() => (main === undefined ? [] : split(all, main)), [all, main]);
  const slices = useMemo(
    () => (second === undefined || mode === 'cards' ? [] : top(split(rows, second), 6)),
    [rows, second, mode],
  );
  const time = useMemo(
    () => (pick.date === undefined || mode === 'cards' ? [] : timeline(rows, pick.date)),
    [rows, pick.date, mode],
  );
  const showTiles = mode !== 'graphs' && states.length > 1;
  if (!showTiles && slices.length < 2 && !time.length) return null;

  const picked = (col: number, label: string) => {
    const f = filters[col];
    return f?.kind === 'set' && f.any.length === 1 && f.any[0] === label;
  };
  const press = (col: number, label: string) =>
    onFilter(col, picked(col, label) ? null : { kind: 'set', any: [label] });
  const sum = slices.reduce((a, s) => a + s.n, 0);
  const max = Math.max(1, ...time.map((b) => b.n));
  const every = Math.ceil(time.length / 6);
  let at = 0;

  return (
    <div className="grid gap-3 border-t border-border px-4 py-4">
      {showTiles ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <button
            type="button"
            className="dt-tile"
            style={{ '--c': 'var(--v1)' } as React.CSSProperties}
            aria-pressed={!filters[main!]}
            disabled={!canFilter(main!)}
            onClick={() => onFilter(main!, null)}
          >
            <span className="col-span-2 text-[12.5px] font-medium text-fg-2">All {noun}</span>
            <b className="num text-[24px] font-semibold leading-none">{n(all.length)}</b>
          </button>
          {states.slice(0, 3).map((s, i) => (
            <button
              key={s.label}
              type="button"
              className="dt-tile"
              disabled={!canFilter(main!)}
              style={{ '--c': colourOf(s.label, i) } as React.CSSProperties}
              aria-pressed={picked(main!, s.label)}
              onClick={() => press(main!, s.label)}
            >
              <span className="col-span-2 truncate text-[12.5px] font-medium text-fg-2 first-letter:uppercase">
                {s.label}
              </span>
              <b className="num text-[24px] font-semibold leading-none">{n(s.n)}</b>
              <span className="num text-[12.5px] font-semibold text-fg-2">
                {Math.round((s.n / Math.max(1, all.length)) * 100)}%
              </span>
              <span className="col-span-2 mt-2 h-1.5 overflow-hidden rounded-full bg-surface" aria-hidden>
                <span
                  className="dt-grow block h-full rounded-full"
                  style={{
                    width: `${(s.n / Math.max(1, all.length)) * 100}%`,
                    background: 'var(--c)',
                    animationDelay: `${i * 80}ms`,
                  }}
                />
              </span>
            </button>
          ))}
        </div>
      ) : null}
      {time.length || slices.length > 1 ? (
        <div
          className={`grid gap-3 ${time.length && slices.length > 1 ? 'lg:grid-cols-[1.7fr_1fr]' : slices.length > 1 ? 'max-w-xl' : ''}`}
        >
          {time.length ? (
            <figure className="min-w-0 rounded-2xl border border-border/70 px-4 py-3">
              <figcaption className="text-[13px] font-semibold text-fg">
                {heads[pick.date!]} <span className="font-normal text-fg-3">over time {scope}</span>
              </figcaption>
              <div className="mt-3 flex h-[116px] items-stretch gap-[3px]">
                {time.map((b, i) => (
                  <button
                    key={b.from}
                    type="button"
                    className="dt-hit relative flex min-w-0 flex-1 items-end rounded-md hover:bg-surface-2"
                    title={`${b.label}: ${n(b.n)}`}
                    aria-label={`${b.label}: ${n(b.n)}. Show only these`}
                    disabled={!b.n || !canFilter(pick.date!)}
                    onClick={() => {
                      const f = filters[pick.date!];
                      onFilter(
                        pick.date!,
                        f?.kind === 'date' && f.from === b.from && f.to === b.to
                          ? null
                          : { kind: 'date', from: b.from, to: b.to },
                      );
                    }}
                  >
                    <span
                      className="dt-bar block w-full rounded-t-[6px] rounded-b-[2px] bg-gradient-to-t from-[var(--v1-ink)] to-[var(--v2-soft)]"
                      style={{
                        height: b.n ? `${Math.max(5, (b.n / max) * 100)}%` : 2,
                        animationDelay: `${i * 18}ms`,
                      }}
                    />
                  </button>
                ))}
              </div>
              <div className="mt-1.5 flex gap-[3px] text-[11.5px] text-fg-3" aria-hidden>
                {time.map((b, i) => (
                  <span key={b.from} className="min-w-0 flex-1">
                    {i % every === 0 ? <span className="whitespace-nowrap">{b.label}</span> : null}
                  </span>
                ))}
              </div>
            </figure>
          ) : null}
          {slices.length > 1 ? (
            <figure className="min-w-0 rounded-2xl border border-border/70 px-4 py-3">
              <figcaption className="text-[13px] font-semibold text-fg">
                By {heads[second!]!.toLowerCase()} <span className="font-normal text-fg-3">{scope}</span>
              </figcaption>
              <div className="mt-2 flex items-center gap-4">
                <svg viewBox="0 0 120 120" className="size-[120px] shrink-0 -rotate-90" aria-hidden>
                  <circle cx="60" cy="60" r={R} fill="none" stroke="var(--surface-2)" strokeWidth="14" />
                  {slices.map((s, i) => {
                    const len = (s.n / sum) * ROUND;
                    const el = (
                      <circle
                        key={s.label}
                        className="dt-arc"
                        cx="60"
                        cy="60"
                        r={R}
                        fill="none"
                        stroke={s.rest ? '#94a0b8' : colourOf(s.label, i)}
                        strokeWidth="14"
                        strokeDasharray={`${Math.max(0.5, len - 2)} ${ROUND}`}
                        strokeDashoffset={-at}
                        style={{ animationDelay: `${i * 70}ms` }}
                      />
                    );
                    at += len;
                    return el;
                  })}
                  <text
                    x="60"
                    y="60"
                    transform="rotate(90 60 60)"
                    textAnchor="middle"
                    dominantBaseline="central"
                    className="num fill-[var(--text)] text-[20px] font-semibold"
                  >
                    {n(sum)}
                  </text>
                </svg>
                <ul className="min-w-0 flex-1">
                  {slices.map((s, i) => (
                    <li key={s.label}>
                      <button
                        type="button"
                        disabled={s.rest || !canFilter(second!)}
                        aria-pressed={picked(second!, s.label)}
                        onClick={() => press(second!, s.label)}
                        className="flex min-h-7 w-full items-center gap-2 rounded-lg px-1.5 text-left text-[12.5px] enabled:hover:bg-surface-2 aria-pressed:bg-accent-soft"
                      >
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ background: s.rest ? '#94a0b8' : colourOf(s.label, i) }}
                          aria-hidden
                        />
                        <span className="min-w-0 flex-1 truncate first-letter:uppercase">{s.label}</span>
                        <b className="num font-semibold">{n(s.n)}</b>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </figure>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
