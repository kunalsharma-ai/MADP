'use client';

import Link from 'next/link';
import { EyeOff, Lock } from 'lucide-react';
import { ICONS, tintFor } from './nav-icons';
import { Card, PageHeader, btn } from './ui';

/** Shown in place of a screen the admin may not open. The API refuses its data too. */
export function NoAccess({ label, locked }: { label: string; locked: boolean }) {
  const Icon = locked ? Lock : EyeOff;
  return (
    <div className="mx-auto mt-[8vh] max-w-lg">
      <Card>
        <div className="grid justify-items-center gap-3 px-6 py-10 text-center" role="alert">
          <span className="grid size-16 place-items-center rounded-3xl bg-gradient-to-br from-[var(--v1)] to-[var(--v3)] text-white shadow-lg">
            <Icon className="size-7" aria-hidden />
          </span>
          <h1 className="text-xl font-bold text-fg">
            {locked ? `${label} is locked for you` : `You do not have access to ${label}`}
          </h1>
          <p className="text-sm text-fg-2">
            {locked
              ? 'Your Super Admin locked this section. Ask them to unlock it.'
              : 'Your Super Admin decides which sections and panels you can open. Ask them if you need this one.'}
          </p>
          <Link href="/" className={`${btn.primary} mt-2`}>
            Go to my start page
          </Link>
        </div>
      </Card>
    </div>
  );
}

interface Item {
  href: string;
  label: string;
  icon: string;
  locked?: boolean;
}
/** The start page of someone without the Executive dashboard: the screens they do have. */
export function YourScreens({ name, groups }: { name: string; groups: { label: string; items: Item[] }[] }) {
  const open = groups
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.locked) }))
    .filter((g) => g.items.length);
  return (
    <>
      <PageHeader eyebrow="Overview" title={`Welcome, ${name}`} description="Here is everything you can open." />
      {open.map((g) => (
        <section key={g.label} className="mb-6">
          <h2 className="mb-2 text-[13px] font-bold text-fg-2">{g.label}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {g.items.map((i) => {
              const Icon = ICONS[i.icon as keyof typeof ICONS];
              const tint = tintFor(i.href);
              return (
                <li key={i.href}>
                  <Link
                    href={i.href}
                    className="group flex items-center gap-3 rounded-2xl border border-border bg-surface p-4 shadow-soft transition hover:-translate-y-0.5 hover:border-accent/40"
                  >
                    <span
                      className="grid size-10 shrink-0 place-items-center rounded-xl text-white"
                      style={{ backgroundImage: `linear-gradient(135deg, ${tint[0]}, ${tint[1]})` }}
                    >
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span className="font-semibold text-fg">{i.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}
