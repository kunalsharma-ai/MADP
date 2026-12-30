'use client';

import { createContext, useContext, type ReactNode } from 'react';
import Link from 'next/link';
import type { NavTab } from './nav';
import { cn } from '@/lib/cn';

/** The tabs of the screen's menu entry: the shell knows them, the page title draws them under itself. */
const Slot = createContext<ReactNode>(null);
export const ScreenTabsProvider = Slot.Provider;
export const ScreenTabsSlot = () => useContext(Slot);

/** The screens of one menu entry as tabs, in the colours of its menu tile. */
export function ScreenTabs({
  label,
  tabs,
  current,
  tint,
}: {
  label: string;
  tabs: NavTab[];
  current: string | undefined;
  tint: [string, string];
}) {
  if (tabs.length < 2) return null;
  return (
    <nav
      aria-label={label}
      className="relative -mt-2 mb-6 inline-flex max-w-full flex-wrap gap-1 rounded-2xl border border-border bg-surface p-1 text-[13px] shadow-soft"
    >
      {tabs.map((t) => {
        const on = t.href === current;
        return (
          <Link
            key={t.key}
            href={t.href}
            aria-current={on ? 'page' : undefined}
            className={cn(
              'rounded-xl px-3.5 py-1.5 font-semibold transition',
              on ? 'text-fg' : 'text-fg-2 hover:bg-surface-2 hover:text-fg',
            )}
            style={
              on
                ? {
                    background: `color-mix(in oklab, ${tint[0]} 16%, var(--surface))`,
                    boxShadow: `inset 0 -2px 0 ${tint[0]}`,
                  }
                : undefined
            }
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
