'use client';

import { useTransition } from 'react';
import { toast } from 'sonner';
import type { LucideIcon } from 'lucide-react';
import { PANEL_TONES } from '@/lib/panel-tones';
import { unwrap } from '@/lib/result';
import type { Result } from '@/lib/result';
import { LIGHT, type Light } from './model';

export const tones = (p: string) => PANEL_TONES[p] ?? (['var(--v1-soft)', 'var(--v1)'] as [string, string]);

export function Box({
  id,
  title,
  hint,
  icon: I,
  children,
  action,
  from = 'var(--v1-soft)',
  to = 'var(--v2)',
}: {
  id?: string;
  title: string;
  hint?: string;
  icon: LucideIcon;
  children: React.ReactNode;
  action?: React.ReactNode;
  from?: string;
  to?: string;
}) {
  return (
    <section id={id} className="rise scroll-mt-24 rounded-3xl border border-border bg-surface p-4 shadow-soft">
      <header className="mb-3 flex flex-wrap items-start gap-2.5">
        <span
          className="grid size-8 shrink-0 place-items-center rounded-xl text-white shadow"
          style={{ background: `linear-gradient(135deg, ${from}, ${to})` }}
        >
          <I className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[14.5px] font-semibold text-fg">{title}</h3>
          {hint ? <p className="text-[11.5px] text-fg-3">{hint}</p> : null}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

export function LightBadge({ light, children }: { light: Light; children?: React.ReactNode }) {
  const l = LIGHT[light];
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white"
      style={{ background: `linear-gradient(90deg, ${l.from}, ${l.to})` }}
    >
      <span className="size-1.5 rounded-full bg-white/90" aria-hidden />
      {children ?? l.word}
    </span>
  );
}

/** Runs a server action, shows its error or a success toast, and reports whether it worked. */
export function useRun() {
  const [pending, start] = useTransition();
  const run = <T,>(fn: () => Promise<Result<T>>, ok?: string | ((d: T) => string), after?: (d: T) => void) =>
    start(async () => {
      try {
        const d = await unwrap(fn());
        if (ok) toast.success(typeof ok === 'string' ? ok : ok(d));
        after?.(d);
      } catch (e) {
        toast.error((e as Error).message);
      }
    });
  return { pending, run };
}

/** A small line of the last 30 days for one panel. */
export function Spark({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return <span className="text-[10.5px] text-fg-3">Trend starts today</span>;
  const W = 120;
  const H = 28;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const pts = values
    .map((v, i) => `${(i / (values.length - 1)) * W},${H - 2 - ((v - min) / Math.max(1, max - min)) * (H - 4)}`)
    .join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-7 w-28" aria-hidden>
      <polyline className="draw-line" points={pts} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </svg>
  );
}
