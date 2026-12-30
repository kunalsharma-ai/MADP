'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';
import type { NavTab } from './nav';

/** The tabs of Rewards & benefits, only the ones this admin may open. */
export function BenefitTabs({ tabs }: { tabs: NavTab[] }) {
  const path = usePathname();
  if (tabs.length < 2) return null;
  return (
    <nav
      aria-label="Rewards & benefits"
      className="mb-5 inline-flex max-w-full flex-wrap gap-1 rounded-xl bg-surface-2 p-1 text-[13px]"
    >
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.href === path ? 'page' : undefined}
          className={cn(
            'rounded-lg px-3.5 py-1.5 font-semibold transition',
            t.href === path ? 'bg-surface text-fg shadow-soft' : 'text-fg-2 hover:text-fg',
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
