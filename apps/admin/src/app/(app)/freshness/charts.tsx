'use client';

import { useMemo, useState } from 'react';
import { PANEL_TONES } from '@/lib/panel-tones';
import { fmt } from '@/components/ui';

/** Health score per panel over the last 90 days: one line per panel, with a dot for each saved day. */
export function TrendChart({
  rows,
  panels,
  panelName,
}: {
  rows: { panel: string; day: string; health: number }[];
  panels: string[];
  panelName: (c: string) => string;
}) {
  const days = useMemo(() => [...new Set(rows.map((r) => r.day))].sort(), [rows]);
  const [hover, setHover] = useState<number | null>(null);
  if (days.length < 2)
    return (
      <div className="grid h-44 place-items-center rounded-xl border border-dashed border-border text-center text-[12.5px] text-fg-3">
        <p>
          The trend starts today. Each day this page is opened, the numbers are saved,
          <br />
          so the line grows from tomorrow.
        </p>
      </div>
    );
  const W = 640;
  const H = 180;
  const pad = { l: 30, r: 10, t: 10, b: 22 };
  const x = (i: number) => pad.l + (i / (days.length - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / 100) * (H - pad.t - pad.b);
  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-48 w-full"
        role="img"
        aria-label="Health score over time per panel"
      >
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line
              x1={pad.l}
              x2={W - pad.r}
              y1={y(v)}
              y2={y(v)}
              stroke="var(--border)"
              strokeDasharray={v ? '3 4' : undefined}
            />
            <text x={pad.l - 6} y={y(v) + 3} textAnchor="end" fontSize="9" fill="var(--text-3)">
              {v}
            </text>
          </g>
        ))}
        {panels.map((p) => {
          const pts = days
            .map((d, i) => {
              const r = rows.find((z) => z.panel === p && z.day === d);
              return r ? ([x(i), y(r.health)] as const) : null;
            })
            .filter((v): v is readonly [number, number] => !!v);
          if (!pts.length) return null;
          const [a, b] = PANEL_TONES[p] ?? ['var(--v1-soft)', 'var(--v1)'];
          return (
            <g key={p}>
              <defs>
                <linearGradient id={`tr-${p}`} x1="0" x2="1">
                  <stop offset="0" stopColor={a} />
                  <stop offset="1" stopColor={b} />
                </linearGradient>
              </defs>
              <polyline
                className="draw-line"
                points={pts.map(([px, py]) => `${px},${py}`).join(' ')}
                fill="none"
                stroke={`url(#tr-${p})`}
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {pts.map(([px, py], i) => (
                <circle key={i} cx={px} cy={py} r={hover !== null && x(hover) === px ? 4.5 : 2.5} fill={b} />
              ))}
            </g>
          );
        })}
        {days.map((d, i) => (
          <rect
            key={d}
            x={x(i) - (W - pad.l - pad.r) / days.length / 2}
            y={pad.t}
            width={(W - pad.l - pad.r) / days.length}
            height={H - pad.t - pad.b}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          />
        ))}
        <text x={pad.l} y={H - 6} fontSize="9" fill="var(--text-3)">
          {days[0]}
        </text>
        <text x={W - pad.r} y={H - 6} fontSize="9" fill="var(--text-3)" textAnchor="end">
          {days[days.length - 1]}
        </text>
      </svg>
      {hover !== null ? (
        <div className="pointer-events-none absolute top-1 right-2 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[11.5px] shadow-lg">
          <p className="font-semibold text-fg">{days[hover]}</p>
          {panels.map((p) => {
            const r = rows.find((z) => z.panel === p && z.day === days[hover]);
            return r ? (
              <p key={p} className="text-fg-2">
                {panelName(p)}: <b>{r.health}</b>
              </p>
            ) : null;
          })}
        </div>
      ) : null}
    </div>
  );
}

/** A year of answer updates as a calendar: one square per day, darker for more answers that day. */
export function Heatmap({
  data,
  tone,
}: {
  data: { day: string; n: number }[];
  tone: readonly [string, string];
}) {
  const byDay = new Map(data.map((d) => [d.day, d.n]));
  const max = Math.max(1, ...data.map((d) => d.n));
  const today = new Date();
  const start = new Date(today);
  start.setDate(start.getDate() - 364 - start.getDay());
  const weeks: { day: string; n: number }[][] = [];
  for (let d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
    if (d.getDay() === 0) weeks.push([]);
    const key = d.toISOString().slice(0, 10);
    weeks[weeks.length - 1]!.push({ day: key, n: byDay.get(key) ?? 0 });
  }
  const total = data.reduce((s, d) => s + d.n, 0);
  const level = (n: number) => (n === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4)));
  const alpha = ['0', '40', '70', 'a8', 'ff'];
  return (
    <div>
      <div className="overflow-x-auto pb-1">
        <div className="flex gap-[3px]">
          {weeks.map((w, i) => (
            <div key={i} className="flex flex-col gap-[3px]">
              {w.map((d) => (
                <span
                  key={d.day}
                  title={`${d.day}: ${fmt(d.n)} answers updated`}
                  className="size-[11px] rounded-[3px]"
                  style={{ background: d.n ? `${tone[1]}${alpha[level(d.n)]}` : 'var(--surface-2)' }}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-fg-3">
        <span>{fmt(total)} answers updated in the last year</span>
        <span className="flex items-center gap-1">
          Less
          {alpha.map((a, i) => (
            <span
              key={i}
              className="size-[10px] rounded-[2px]"
              style={{ background: i ? `${tone[1]}${a}` : 'var(--surface-2)' }}
            />
          ))}
          More
        </span>
      </div>
    </div>
  );
}
