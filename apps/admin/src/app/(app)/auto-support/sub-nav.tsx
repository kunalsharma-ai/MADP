'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ChartColumn,
  Bot,
  FileText,
  Gauge,
  LibraryBig,
  Power,
  Settings2,
  Tags,
  Upload,
  Workflow,
} from 'lucide-react';

const TABS = [
  { href: '/auto-support', label: 'Inbox', icon: Bot },
  { href: '/auto-support/control', label: 'Automation control', icon: Power },
  { href: '/auto-support/bank', label: 'Intents & keywords', icon: Tags },
  { href: '/auto-support/rules', label: 'Rules', icon: Workflow },
  { href: '/auto-support/templates', label: 'Templates', icon: FileText },
  { href: '/auto-support/faq', label: 'FAQ', icon: LibraryBig },
  { href: '/auto-support/limits', label: 'Action limits', icon: Gauge },
  { href: '/auto-support/reports', label: 'Reports', icon: ChartColumn },
  { href: '/auto-support/import', label: 'Import & launch check', icon: Upload },
  { href: '/auto-support/settings', label: 'Settings', icon: Settings2 },
] as const;

/** Tabs across the automated support screens. Wraps on small screens; never overlaps the page. */
export function SubNav() {
  const path = usePathname();
  const active = (href: string) =>
    href === '/auto-support' ? path === href || /^\/auto-support\/\d+/.test(path) : path.startsWith(href);
  return (
    <nav aria-label="Automated support" className="mb-5 flex flex-wrap gap-2">
      {TABS.map((t) => {
        const Icon = t.icon;
        const on = active(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={on ? 'page' : undefined}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition hover:-translate-y-0.5 ${
              on
                ? 'border-accent bg-accent text-white shadow-soft'
                : 'border-border bg-surface text-fg-2 hover:border-accent/50 hover:text-fg'
            }`}
          >
            <Icon className="size-3.5" aria-hidden />
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
