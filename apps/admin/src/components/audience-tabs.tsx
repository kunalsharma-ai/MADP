import Link from 'next/link';
import type { SessionUser } from '@madp/contracts';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { AUDIENCE_TABS, canOpen } from './nav';

/** The tabs of the Audience screen: counts, segments, geography and duplicates. Only the ones this admin may open. */
export async function AudienceTabs({ current }: { current: 'people' | 'segments' | 'geo' | 'duplicates' }) {
  const me = await api<SessionUser>('/auth/me');
  return (
    <nav
      aria-label="Audience"
      className="mb-5 inline-flex max-w-full flex-wrap gap-1 rounded-xl bg-surface-2 p-1 text-[13px]"
    >
      {AUDIENCE_TABS.filter((t) => canOpen(t, me)).map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === current ? 'page' : undefined}
          className={cn(
            'rounded-lg px-3.5 py-1.5 font-semibold transition',
            t.key === current ? 'bg-surface text-fg shadow-soft' : 'text-fg-2 hover:text-fg',
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
