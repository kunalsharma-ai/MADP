import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight, CalendarCheck, Minus } from 'lucide-react';
import { api } from '@/lib/api';
import { getPanels } from '@/lib/panels';
import { PANEL_TONES } from '@/lib/panel-tones';

interface Week {
  panel: string;
  health: number;
  change: number | null;
  due: number;
  dueChange: number | null;
  goal: number | null;
  belowGoal: boolean;
}

/**
 * The weekly Profile freshness card on the dashboard: each panel's health score and how it moved since last week.
 * It stands out on Mondays and whenever a panel is below its goal; otherwise it stays a slim strip.
 */
export async function FreshnessWeekCard() {
  let panels: Week[] = [];
  try {
    panels = (await api<{ panels: Week[] }>('/profiles/freshness/weekly')).panels;
  } catch {
    return null;
  }
  if (!panels.length) return null;
  const names = new Map((await getPanels()).map((p) => [p.code, p.shortName]));
  const monday = new Date().getDay() === 1;
  const alert = panels.some((p) => p.belowGoal);
  return (
    <section
      className={`rise mb-6 rounded-3xl border p-4 shadow-soft ${alert ? 'border-[#fecdd3] bg-gradient-to-r from-[#fff1f2] to-[#fff7ed]' : monday ? 'border-[var(--v1-pale)] bg-gradient-to-r from-[var(--p1)] to-[var(--p3)]' : 'border-border bg-surface'}`}
    >
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2.5">
          <span className="grid size-10 place-items-center rounded-2xl bg-gradient-to-br from-[#34d399] to-[#0d9488] text-white shadow">
            <CalendarCheck className="size-5" aria-hidden />
          </span>
          <div>
            <p className="text-[14px] font-semibold text-fg">
              {monday ? 'Monday summary: profile freshness' : 'Profile freshness this week'}
            </p>
            <p className="text-[11.5px] text-fg-3">
              {alert ? 'A panel is below its goal.' : 'Health score out of 100, against last week.'}
            </p>
          </div>
        </div>
        <ul className="flex flex-1 flex-wrap gap-2">
          {panels.map((p) => {
            const [a, b] = PANEL_TONES[p.panel] ?? ['var(--v1-soft)', 'var(--v1)'];
            const Arrow =
              p.change === null || p.change === 0 ? Minus : p.change > 0 ? ArrowUpRight : ArrowDownRight;
            return (
              <li
                key={p.panel}
                className={`flex items-center gap-2 rounded-2xl border bg-surface px-3 py-2 ${p.belowGoal ? 'border-[#fda4af]' : 'border-border'}`}
              >
                <span
                  className="size-2.5 rounded-full"
                  style={{ background: `linear-gradient(${a}, ${b})` }}
                  aria-hidden
                />
                <span className="text-[12.5px] font-semibold text-fg">
                  {names.get(p.panel) ?? p.panel.toUpperCase()}
                </span>
                <span className="text-[16px] font-bold text-fg">{p.health}</span>
                <span
                  className={`inline-flex items-center text-[11.5px] font-semibold ${p.change && p.change > 0 ? 'text-[#059669]' : p.change && p.change < 0 ? 'text-[#e11d48]' : 'text-fg-3'}`}
                >
                  <Arrow className="size-3.5" aria-hidden />
                  {p.change === null ? 'new' : `${p.change > 0 ? '+' : ''}${p.change}`}
                </span>
                {p.goal !== null ? <span className="text-[11px] text-fg-3">goal {p.goal}</span> : null}
              </li>
            );
          })}
        </ul>
        <Link href="/freshness" className="text-[12.5px] font-semibold text-accent hover:underline">
          Open Profile freshness →
        </Link>
      </div>
    </section>
  );
}
