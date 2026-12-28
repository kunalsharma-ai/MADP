'use client';

import { useRouter } from 'next/navigation';
import { useTransition, type ReactNode } from 'react';
import { setBrand } from '@/app/super-admin-actions';

/** Opens a member's page from a screen that shows several panels: the brand switcher moves to the member's panel first. */
export function MemberLink({ id, brand, children }: { id: string; brand: string; children: ReactNode }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className="text-left text-accent hover:underline disabled:opacity-60"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await setBrand(brand);
          router.push(`/members/${encodeURIComponent(id)}`);
        })
      }
    >
      {children}
    </button>
  );
}
