'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { supportCountAction } from '@/app/(app)/connect-support/actions';

const EVERY_MS = 60_000;

/** How many members wait for an answer in SampConnect support, next to its name in the menu. */
export function ConnectSupportCount({ brand }: { brand: string }) {
  const [n, setN] = useState<{ waiting: number; late: number } | null>(null);
  // coming from or leaving the screen itself, the number is asked for at once
  const there = usePathname().startsWith('/connect-support');
  useEffect(() => {
    let on = true;
    const ask = () => void supportCountAction().then((x) => on && setN(x));
    ask();
    const id = setInterval(() => document.visibilityState === 'visible' && ask(), EVERY_MS);
    return () => {
      on = false;
      clearInterval(id);
    };
  }, [brand, there]);
  if (!n?.waiting) return null;
  return (
    <span
      title={`${n.waiting} waiting for an answer${n.late ? `, ${n.late} late` : ''}`}
      className={`ml-auto grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-[11px] font-bold ${
        n.late ? 'bg-danger-soft text-danger' : 'bg-accent-soft text-accent'
      }`}
    >
      {n.waiting > 99 ? '99+' : n.waiting}
    </span>
  );
}
