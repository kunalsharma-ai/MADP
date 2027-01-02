'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { setBrand } from '@/app/super-admin-actions';

/** Opens a survey from the All panels list: its page works in one brand, so the brand at the top changes with it. */
export function OpenSurvey({ panel, id, name }: { panel: string; id: string; name: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className="text-left font-medium text-accent hover:underline disabled:opacity-60"
      onClick={() =>
        start(async () => {
          await setBrand(panel);
          router.push(`/surveys/${encodeURIComponent(id)}`);
        })
      }
    >
      {name}
    </button>
  );
}
