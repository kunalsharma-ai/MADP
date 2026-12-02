'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { supportCall } from '@/app/support-auto-actions';

/** Runs one support API call with a toast, then refreshes the page's data. */
export function useSupportCall() {
  const [pending, start] = useTransition();
  const router = useRouter();
  function run<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    json?: unknown,
    o: { ok?: string; then?: (data: T) => void; refresh?: boolean } = {},
  ) {
    start(async () => {
      const r = await supportCall<T>(method, path, json);
      if (!r.ok) return void toast.error(r.error);
      if (o.ok) toast.success(o.ok);
      o.then?.(r.data);
      if (o.refresh !== false && method !== 'GET') router.refresh();
    });
  }
  return { pending, run };
}
