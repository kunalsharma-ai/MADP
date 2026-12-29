'use client';

import { useEffect, useState } from 'react';
import { MadpLogo } from './madp-logo';

/** A request that starts this soon after a click or key press is the admin's own; background checks are not shown. */
const BY_HAND_MS = 1200;
const SHOW_AFTER_MS = 400;

/**
 * "MADP is working": the small live logo at the bottom of the screen while something the admin asked for is still
 * loading or saving after 0.4 s. It watches this site's own requests (Next.js sends page data and every action with
 * fetch), so every screen has it without its own code. A page that shows the full loader hides it.
 */
export function Busy() {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let last = -BY_HAND_MS;
    let open = 0;
    let timer: number | undefined;
    const touched = () => {
      last = performance.now();
    };
    const events = ['pointerup', 'keydown', 'change'] as const;
    for (const e of events) window.addEventListener(e, touched, { capture: true, passive: true });
    const real = window.fetch;
    const watched: typeof fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      const mine =
        performance.now() - last < BY_HAND_MS &&
        new URL(url, location.href).origin === location.origin &&
        !headers.has('next-router-prefetch');
      if (!mine) return real(input, init);
      open += 1;
      if (open === 1) timer = window.setTimeout(() => setBusy(true), SHOW_AFTER_MS);
      try {
        return await real(input, init);
      } finally {
        open -= 1;
        if (!open) {
          window.clearTimeout(timer);
          setBusy(false);
        }
      }
    };
    window.fetch = watched;
    return () => {
      if (window.fetch === watched) window.fetch = real;
      window.clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, touched, { capture: true });
    };
  }, []);
  if (!busy) return null;
  return (
    <div className="madp-busy pointer-events-none fixed inset-x-0 bottom-5 z-[70] flex justify-center" role="status">
      <span className="rise flex items-center gap-2.5 rounded-full border border-border bg-surface py-2 pl-3 pr-4 text-[13px] font-semibold text-fg shadow-lift">
        <MadpLogo size={26} motion="live" label="" /> Working…
      </span>
    </div>
  );
}
