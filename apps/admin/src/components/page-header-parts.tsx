'use client';

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { NAV } from './nav';
import { ScreenTabsSlot } from './screen-tabs';
import { ICONS, tintFor } from './nav-icons';
import { helpFor } from '@/lib/screen-help';
import { cn } from '@/lib/cn';
import { mixIn } from '@/lib/look';

function useScreenTint(): {
  item: (typeof NAV)[number]['items'][number] | undefined;
  from: string;
  to: string;
} {
  const path = usePathname();
  const key = helpFor(path)?.key;
  const item = NAV.flatMap((g) => g.items).find((i) => i.href === key || i.tabs?.some((t) => t.href === key));
  const [from, to] = tintFor(item?.href ?? '');
  return { item, from, to };
}

/**
 * The screen's own menu icon as a glossy 3D tile beside the page title: it floats gently, carries a highlight and a
 * soft floor shadow, and a tilted ring orbits it. Motion stops under prefers-reduced-motion.
 */
export function ScreenIcon() {
  const { item, from, to } = useScreenTint();
  if (!item) return null;
  const Icon = ICONS[item.icon as keyof typeof ICONS];
  return (
    <span className="relative hidden size-16 shrink-0 sm:block" aria-hidden>
      <span
        className="orbit absolute -inset-2 rounded-full border-2 border-dashed"
        style={{ borderColor: `${mixIn(from, 53)}` }}
      />
      <span className="float-icon absolute inset-1 block">
        <span
          className="ev-tile icon-3d relative grid size-full place-items-center rounded-2xl text-white"
          style={{
            backgroundImage: `linear-gradient(145deg, ${from}, ${to})`,
            boxShadow: `0 1px 0 rgba(255,255,255,.45) inset, 0 -6px 12px -4px rgba(0,0,0,.25) inset, 0 18px 28px -14px ${to}`,
          }}
        >
          <span className="absolute inset-x-1.5 top-1 h-1/2 rounded-t-xl bg-gradient-to-b from-white/45 to-transparent" />
          <Icon className="relative size-7 drop-shadow-[0_3px_3px_rgba(0,0,0,.25)]" />
        </span>
      </span>
      <span
        className="icon-floor absolute -bottom-2 left-1/2 h-2 w-10 -translate-x-1/2 rounded-full blur-[5px]"
        style={{ background: `${mixIn(to, 40)}` }}
      />
    </span>
  );
}

/**
 * The coloured hero band behind every page title. Its colours follow the screen's menu tile, and two blurred orbs drift
 * behind the text. The orbs live in their own clipped layer, so the "i" card can still open past the band's edge.
 */
export function PageHero({ children }: { children: ReactNode }) {
  const { from, to } = useScreenTint();
  return (
    <>
      <div
        className="hero-band rise relative z-10 mb-6 rounded-[26px] border border-white/70 px-5 py-5 shadow-soft sm:px-7 sm:py-6 dark:border-border"
        style={{ ['--hero-a' as string]: from, ['--hero-b' as string]: to }}
      >
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]" aria-hidden>
          <div
            className="float-a absolute -right-12 -top-20 size-64 rounded-full opacity-35 blur-3xl"
            style={{ background: from }}
          />
          <div
            className="float-b absolute -bottom-24 right-1/3 size-56 rounded-full opacity-25 blur-3xl"
            style={{ background: to }}
          />
          <div className="hero-grid absolute inset-0 opacity-60" />
          <div className="hero-shine absolute inset-y-0 -left-1/3 w-1/3" />
        </div>
        <div className="relative">{children}</div>
      </div>
      <ScreenTabsSlot />
    </>
  );
}

/** A page description kept to two lines, with "Read more" when it is longer. */
export function ShortDescription({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) setLong(el.scrollHeight > el.clientHeight + 2);
  }, [children]);
  return (
    <div className="mt-1.5 max-w-3xl text-[14px] leading-relaxed text-fg-2">
      <div ref={ref} className={cn(!open && 'line-clamp-2')}>
        {children}
      </div>
      {long || open ? (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="mt-1 inline-flex items-center gap-1 text-[12.5px] font-semibold text-accent hover:underline"
          aria-expanded={open}
        >
          {open ? 'Show less' : 'Read more'}
          <ChevronDown className={cn('size-3.5 transition', open && 'rotate-180')} aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
