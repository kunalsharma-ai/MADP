'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { FileCheck2 } from 'lucide-react';
import type { DownloadAlerts } from '@madp/contracts';
import { downloadAlertsAction } from '@/app/(app)/downloads/actions';

const POLL_MS = 60_000;

/** In the header while a download waits for this admin's decision, or a file of theirs is ready. */
export function DownloadAlert() {
  const [n, setN] = useState<DownloadAlerts | null>(null);
  const load = useCallback(async () => {
    const r = await downloadAlertsAction();
    if (r) setN(r);
  }, []);
  useEffect(() => {
    void load();
    const t = window.setInterval(() => document.visibilityState === 'visible' && void load(), POLL_MS);
    const now = () => void load();
    window.addEventListener('madp:downloads', now);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('madp:downloads', now);
    };
  }, [load]);
  const total = (n?.waiting ?? 0) + (n?.ready ?? 0);
  if (!n || !total) return null;
  const label = [
    n.waiting ? `${n.waiting} download${n.waiting > 1 ? 's' : ''} waiting for your approval` : '',
    n.ready ? `${n.ready} file${n.ready > 1 ? 's' : ''} of yours ready to download` : '',
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <Link
      href="/downloads"
      aria-label={label}
      title={label}
      className="relative grid size-9 place-items-center rounded-xl border border-accent/50 bg-surface text-accent shadow-soft transition hover:-translate-y-px"
    >
      <FileCheck2 className="size-[18px]" aria-hidden />
      <span className="absolute -right-2 -top-2 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[11px] font-bold text-white">
        {total > 99 ? '99+' : total}
      </span>
    </Link>
  );
}
