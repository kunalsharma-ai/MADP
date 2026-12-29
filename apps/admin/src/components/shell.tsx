'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Command } from 'cmdk';
import { KeyRound, LogOut, Menu, Search } from 'lucide-react';
import { ICONS, tintFor } from './nav-icons';
import type { PanelInfo, SessionUser } from '@madp/contracts';
import { NAV, PLANNED, canOpen } from './nav';
import { cn } from '@/lib/cn';
import { setBrand } from '@/app/super-admin-actions';
import { BrandLogo } from './brand-logo';
import { PanelsProvider } from './panels-context';
import { NewMembersBell, NewMembersNavBadge, NewMembersProvider } from './new-members';
import { DownloadAlert } from './download-alert';
import { FraudAlert } from './fraud-alert';
import { RuleAlert } from './rule-alert';
import { SupportAlert } from './support-alert';
import { SyncAlert } from './sync-alert';
import { CopyGuard } from './copy-guard';
import { Busy } from './busy';
import { Intro } from './intro';
import { LookPicker } from './look-picker';
import { MadpLogo } from './madp-logo';
import { EventBanner, EventThemeProvider } from './event-theme';

const BRAND_LABEL: Record<string, string> = {
  all: 'All brands',
  t2o: 'Turn2Opinion',
  mfr: 'MyFrequentRewards',
  mho: 'MyHealthOpinions',
};

export function Shell({
  user,
  children,
  signOut,
  brand,
  allowAll,
  panels,
  build,
}: {
  user: SessionUser;
  /** Active panels, for the brand switcher and client components (usePanels). */
  panels: PanelInfo[];
  children: ReactNode;
  signOut: () => Promise<void>;
  /** Brand picked in the switcher: t2o, mfr, mho or all. */
  brand: string;
  allowAll: boolean;
  /** The commit the running admin image was built from, so an old deploy is visible at a glance. */
  build: string;
}) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const groups = NAV.map((g) => ({
    ...g,
    // Cross-brand screens need the permission on every brand; brand-scoped screens on the picked brand.
    items: g.items.filter(
      (i) =>
        user.permissions.includes(i.permission) ||
        (i.brandScoped &&
          brand !== 'all' &&
          (user.brandPermissions[brand as 't2o'] ?? []).includes(i.permission)),
    ),
  })).filter((g) => g.items.length);
  // The longest matching link wins, so /communications/automations does not also light up /communications.
  const current = groups
    .flatMap((g) => g.items.map((i) => ({ ...i, group: g.label })))
    .filter((i) =>
      i.href === '/'
        ? path === '/'
        : [i.href, ...(i.tabs ?? []).map((t) => t.href)].some((h) => path === h || path.startsWith(`${h}/`)),
    )
    .sort((a, b) => b.href.length - a.href.length)[0];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <PanelsProvider panels={panels}>
      <CopyGuard />
      <Busy />
      <Intro name={user.displayName.split(' ')[0]!} seen={user.introSeen} />
      <NewMembersProvider>
        <EventThemeProvider name={user.displayName.split(' ')[0]!}>
          <div className="aurora" aria-hidden />
          <aside className="ev-side hidden w-[17rem] shrink-0 border-r border-side-border bg-side backdrop-blur-xl lg:block">
            <div className="sticky top-0 flex h-dvh flex-col">
              <Link href="/" className="group flex items-center gap-3 px-5 pt-5 pb-6">
                <MadpLogo size={44} motion="hover" label="" />
                <div>
                  <p className="text-[18px] font-extrabold leading-tight tracking-tight text-fg">MADP</p>
                  <p className="text-[11px] text-fg-3">Master Audience Data Platform</p>
                </div>
              </Link>
              <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4" aria-label="Main">
                {groups.map((g) => (
                  <div key={g.label}>
                    <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-fg-3/80">
                      {g.label}
                    </p>
                    <ul className="space-y-0.5">
                      {g.items.map((i) => {
                        const Icon = ICONS[i.icon as keyof typeof ICONS];
                        const active = current?.href === i.href;
                        const tint = tintFor(i.href);
                        return (
                          <li key={i.href}>
                            <Link
                              href={i.href}
                              aria-current={active ? 'page' : undefined}
                              className={cn(
                                'group flex items-center gap-3 rounded-xl px-2 py-1.5 text-[13px] font-medium transition',
                                active
                                  ? 'bg-surface text-fg shadow-soft ring-1 ring-border'
                                  : 'text-fg-2 hover:bg-surface/70 hover:text-fg',
                              )}
                            >
                              <span
                                className={cn(
                                  'ev-tile grid size-7 shrink-0 place-items-center rounded-lg transition duration-200 group-hover:scale-110 group-hover:-rotate-6',
                                  active ? 'text-white shadow-md' : '',
                                )}
                                style={
                                  active
                                    ? { backgroundImage: `linear-gradient(135deg, ${tint[0]}, ${tint[1]})` }
                                    : {
                                        background: `color-mix(in oklab, ${tint[0]} 14%, transparent)`,
                                        color: tint[0],
                                      }
                                }
                              >
                                <Icon className="size-[15px]" aria-hidden />
                              </span>
                              <span className="truncate">{i.label}</span>
                              {i.href === '/members' ? <NewMembersNavBadge brand={brand} /> : null}
                              {active && i.href !== '/members' ? (
                                <span
                                  className="ml-auto size-1.5 rounded-full"
                                  style={{ background: tint[1] }}
                                  aria-hidden
                                />
                              ) : null}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
                {PLANNED.length ? (
                  <div>
                    <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-fg-3/80">
                      Coming next
                    </p>
                    <ul className="space-y-0.5">
                      {PLANNED.map((p) => (
                        <li
                          key={p.label}
                          className="flex items-center justify-between px-3 py-1 text-[12px] text-fg-3"
                        >
                          {p.label}
                          <span className="rounded bg-surface-2 px-1 text-[10px]">{p.milestone}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </nav>
              <div className="ev-user m-3 flex items-center gap-3 rounded-2xl border border-border bg-surface p-3 shadow-soft">
                <div className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[var(--v4)] to-[var(--v3)] text-[13px] font-bold text-white">
                  {user.displayName.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-fg">{user.displayName}</p>
                  <p className="truncate text-[11px] text-fg-3">
                    {user.isPrimary
                      ? 'Primary Super Admin'
                      : user.grants
                          .map(
                            (g) =>
                              `${g.role.replaceAll('_', ' ')}${g.brands ? ` (${g.brands.join(', ').toUpperCase()})` : ''}`,
                          )
                          .join(' · ')}
                  </p>
                </div>
              </div>
              <p
                className="mx-4 mb-3 -mt-1 font-mono text-[10px] text-fg-3"
                title="The MADP build running now"
              >
                Build {build}
              </p>
            </div>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
            <header className="ev-top sticky top-0 z-30 flex h-16 items-center gap-1.5 sm:gap-3 border-b border-border/70 bg-bg/70 px-4 backdrop-blur-xl sm:px-8">
              <nav aria-label="Breadcrumb" className="min-w-0 flex-1 truncate text-[13px] text-fg-3">
                <Link href="/" className="inline-flex items-center gap-1.5 align-middle hover:text-fg">
                  <MadpLogo size={22} label="" className="lg:hidden" />
                  MADP
                </Link>
                {current ? (
                  <>
                    <span className="mx-1.5">/</span>
                    <span>{current.group}</span>
                    <span className="mx-1.5">/</span>
                    <span className="text-fg">{current.label}</span>
                  </>
                ) : null}
              </nav>
              <label className="flex items-center gap-1.5 text-[12px] text-fg-3">
                <span className="hidden md:inline">Brand</span>
                {brand === 't2o' || brand === 'mfr' || brand === 'mho' ? (
                  <BrandLogo panel={brand} size={28} />
                ) : null}
                <select
                  aria-label="Brand"
                  value={brand}
                  onChange={(e) => {
                    const next = e.target.value;
                    void setBrand(next).then(() => router.refresh());
                  }}
                  className="max-w-[7rem] rounded-xl border border-border bg-surface px-2.5 py-1.5 text-[13px] font-medium text-fg shadow-soft sm:max-w-none"
                >
                  {allowAll ? <option value="all">{BRAND_LABEL.all}</option> : null}
                  {user.brands.map((b) => (
                    <option key={b} value={b}>
                      {BRAND_LABEL[b] ?? panels.find((p) => p.code === b)?.name ?? b.toUpperCase()}
                    </option>
                  ))}
                </select>
              </label>
              <button
                onClick={() => setOpen(true)}
                className="hidden items-center gap-2 rounded-xl border border-border bg-surface px-3 py-1.5 text-[13px] text-fg-3 shadow-soft transition hover:text-fg sm:flex"
                aria-label="Open command palette"
              >
                <Search className="size-3.5" aria-hidden /> Search or jump to…
                <kbd className="rounded border border-border px-1 font-mono text-[10px]">Ctrl K</kbd>
              </button>
              <button
                onClick={() => setOpen(true)}
                className="rounded-md p-2 text-fg-3 hover:bg-surface-2 hover:text-fg sm:hidden"
                aria-label="Open menu"
              >
                <Menu className="size-4" aria-hidden />
              </button>
              <SyncAlert />
              <RuleAlert />
              <SupportAlert />
              <FraudAlert />
              <DownloadAlert />
              <NewMembersBell />
              <LookPicker saved={user.look} />
              <Link
                href="/account"
                className="hidden rounded-md p-2 sm:block text-fg-3 hover:bg-surface-2 hover:text-fg"
                aria-label="My account and password"
                title="My account and password"
              >
                <KeyRound className="size-4" aria-hidden />
              </Link>
              <form action={signOut} className="hidden sm:block">
                <button
                  className="rounded-md p-2 text-fg-3 hover:bg-surface-2 hover:text-fg"
                  aria-label="Sign out"
                >
                  <LogOut className="size-4" aria-hidden />
                </button>
              </form>
            </header>
            <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-7 sm:px-8">
              {path === '/' ? <EventBanner /> : null}
              {children}
            </main>
          </div>

          <Command.Dialog
            open={open}
            onOpenChange={setOpen}
            label="Command palette"
            className="fixed inset-0 z-50 grid place-items-start bg-black/40 pt-[14vh] backdrop-blur-sm"
            contentClassName="mx-auto w-full max-w-lg"
          >
            <div className="mx-auto w-full max-w-lg overflow-hidden rounded-xl border border-border bg-surface shadow-2xl">
              <Command.Input
                autoFocus
                placeholder="Jump to a screen…"
                className="w-full border-b border-border bg-transparent px-4 py-3 text-sm text-fg outline-none placeholder:text-fg-3"
              />
              <Command.List className="max-h-80 overflow-y-auto p-2">
                <Command.Empty className="px-3 py-6 text-center text-sm text-fg-3">No match.</Command.Empty>
                {groups.map((g) => (
                  <Command.Group
                    key={g.label}
                    heading={g.label}
                    className="text-[11px] text-fg-3 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5"
                  >
                    {g.items
                      .flatMap((i) => [
                        i,
                        ...(i.tabs ?? [])
                          .filter((t) => t.href !== i.href && canOpen(t, user))
                          .map((t) => ({ href: t.href, label: `${i.label}: ${t.label}` })),
                      ])
                      .map((i) => (
                        <Command.Item
                          key={i.href}
                          value={`${g.label} ${i.label}`}
                          onSelect={() => {
                            setOpen(false);
                            router.push(i.href);
                          }}
                          className="cursor-pointer rounded-md px-2 py-2 text-sm text-fg data-[selected=true]:bg-accent-soft data-[selected=true]:text-accent"
                        >
                          {i.label}
                        </Command.Item>
                      ))}
                  </Command.Group>
                ))}
                {/* A phone's header has no room for these two. */}
                <Command.Group
                  heading="You"
                  className="text-[11px] text-fg-3 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5"
                >
                  {[
                    { label: 'My account and password', go: () => router.push('/account') },
                    { label: 'Sign out', go: () => void signOut() },
                  ].map((i) => (
                    <Command.Item
                      key={i.label}
                      value={`You ${i.label}`}
                      onSelect={() => {
                        setOpen(false);
                        i.go();
                      }}
                      className="cursor-pointer rounded-md px-2 py-2 text-sm text-fg data-[selected=true]:bg-accent-soft data-[selected=true]:text-accent"
                    >
                      {i.label}
                    </Command.Item>
                  ))}
                </Command.Group>
              </Command.List>
            </div>
          </Command.Dialog>
        </EventThemeProvider>
      </NewMembersProvider>
    </PanelsProvider>
  );
}
