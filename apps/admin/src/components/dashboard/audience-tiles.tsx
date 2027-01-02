'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { TINTS } from '@/components/audience-charts';
import { mixIn } from '@/lib/look';
import { segmentIcon } from '@/lib/segment-icons';
import { CountUp } from './fx';

export interface AudienceTile {
  key: string;
  label: string;
  /** Null: too few people to show. */
  value: number | null;
  note: string;
  href: string;
}

/** One tile per kind of person (parents, teens, consumers, professionals ...), each opening its own list. */
export function AudienceTiles({ tiles }: { tiles: AudienceTile[] }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-3 p-4">
      {tiles.map((t, i) => {
        const Icon = segmentIcon(t.key);
        const tint = t.key === 'parents' ? '#db2777' : t.key === 'students' ? '#0ea5e9' : TINTS[i % TINTS.length]!;
        return (
          <Link
            key={t.key}
            href={t.href}
            className="rise group flex flex-col rounded-2xl border border-border bg-surface p-4 transition hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-lift"
            style={{ animationDelay: `${i * 50}ms` }}
          >
            <span className="flex items-start justify-between">
              <span
                className="grid size-10 place-items-center rounded-xl text-white"
                style={{ backgroundImage: `linear-gradient(135deg, ${tint}, ${mixIn(tint, 60)})` }}
              >
                <Icon className="size-5" aria-hidden />
              </span>
              <ArrowRight
                className="size-4 text-fg-3 transition group-hover:translate-x-0.5 group-hover:text-accent"
                aria-hidden
              />
            </span>
            <span className="mt-3 text-[26px] font-bold leading-none text-fg">
              {t.value === null ? (
                <span className="text-[14px] font-semibold text-fg-3">Too few to show</span>
              ) : (
                <CountUp value={t.value} />
              )}
            </span>
            <span className="mt-1.5 text-[13px] font-semibold text-fg">{t.label}</span>
            {t.note ? <span className="mt-0.5 text-[11.5px] text-fg-3">{t.note}</span> : null}
          </Link>
        );
      })}
    </div>
  );
}
