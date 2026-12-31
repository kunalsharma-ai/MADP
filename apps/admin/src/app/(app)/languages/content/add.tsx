'use client';

import { useRouter } from 'next/navigation';
import { btn } from '@/components/ui';

export function AddEntry({ kinds, lang }: { kinds: [string, string][]; lang?: string }) {
  const router = useRouter();
  return (
    <select
      className={btn.primary}
      aria-label="Add something new"
      value=""
      onChange={(e) =>
        router.push(
          `/languages/content/new?${new URLSearchParams({ kind: e.target.value, ...(lang ? { lang } : {}) })}`,
        )
      }
    >
      <option value="" disabled>
        Add new…
      </option>
      {kinds.map(([k, n]) => (
        <option key={k} value={k} className="bg-surface text-fg">
          A {n}
        </option>
      ))}
    </select>
  );
}
