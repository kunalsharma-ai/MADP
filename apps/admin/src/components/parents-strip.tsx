import Link from 'next/link';
import { ArrowRight, HeartHandshake } from 'lucide-react';
import { fmt } from '@/components/ui';
import { parentsSummary } from '@/lib/parents';
import { PANEL_TONES } from '@/lib/panel-tones';

/** One line with the number of parents, for screens that count members: parents are not members, so they stand apart. */
export async function ParentsStrip({ brand }: { brand?: 'all' }) {
  const p = await parentsSummary(brand);
  if (!p) return null;
  return (
    <Link
      href="/parents"
      className="group mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-border bg-surface px-4 py-3 text-[13px] text-fg-2 shadow-soft transition hover:border-accent/40"
    >
      <span className="inline-flex items-center gap-2.5">
        <span className="grid size-8 place-items-center rounded-xl bg-gradient-to-br from-[#db2777] to-[#f472b6] text-white">
          <HeartHandshake className="size-4" aria-hidden />
        </span>
        <span>
          <b className="text-[15px] text-fg">{fmt(p.parents)}</b> parents
        </span>
      </span>
      <span>
        <b className="text-fg">{fmt(p.counts.yes)}</b> said yes to surveys
      </span>
      {p.byPanel.map((b) => (
        <span key={b.panel} className="inline-flex items-center gap-1.5">
          <span
            className="size-2 rounded-full"
            style={{ background: PANEL_TONES[b.panel]?.[1] ?? 'var(--v1)' }}
            aria-hidden
          />
          {b.panel.toUpperCase()} {fmt(b.parents)}
        </span>
      ))}
      <span className="text-fg-3">Not members, so not in the numbers on this page</span>
      <span className="inline-flex items-center gap-1 font-semibold text-accent sm:ml-auto">
        Open Parents <ArrowRight className="size-3.5 transition group-hover:translate-x-0.5" aria-hidden />
      </span>
    </Link>
  );
}
