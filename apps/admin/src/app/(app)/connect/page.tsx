import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, ExternalLink } from 'lucide-react';
import type { ConnectOverview, SessionUser } from '@madp/contracts';
import { api } from '@/lib/api';
import { screenState } from '@/lib/access';
import { NAV, SAMPCONNECT, canOpen } from '@/components/nav';
import { ICONS, tintFor } from '@/components/nav-icons';
import { PageHeader, Stat, btn, fmt } from '@/components/ui';
import { fromOldTab } from './old-links';

export const metadata: Metadata = { title: 'SampConnect' };

export default async function ConnectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const old = fromOldTab(await searchParams);
  if (old) redirect(old);
  const [v, me] = await Promise.all([
    api<ConnectOverview>('/connect'),
    // all rights, not only those of this screen: the cards lead to the others
    api<SessionUser>('/auth/me', { headers: { 'x-madp-screen': '' } }),
  ]);
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="SampConnect"
        description="Everything about SampConnect in one place: people, messages, posts, games, books and safety. It has no other admin."
        actions={
          <Link href="/connect/open" className={btn.primary}>
            <ExternalLink className="mr-1.5 inline size-4" aria-hidden />
            Open SampConnect
          </Link>
        }
      />
      <div className="flex flex-col gap-6">
        <Numbers v={v} />
        <Cards me={me} />
      </div>
    </>
  );
}

function Numbers({ v }: { v: ConnectOverview }) {
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <Stat
        label="SampConnect"
        value={v.rules?.enabled ? 'Open' : 'Closed'}
        tone={v.rules?.enabled ? 'teal' : undefined}
        hint={
          !v.connection.keySet
            ? 'Not connected yet. Start in Settings & log.'
            : !v.connection.reachable
              ? 'SampConnect does not answer'
              : !v.rules?.enabled
                ? 'Nobody can open it. Switch it on in Settings & log.'
                : `On for ${v.panels.filter((p) => p.enabled).length} of ${v.panels.length} panels`
        }
      />
      <Stat
        label="People with an account"
        value={fmt(v.provisioned)}
        tone="accent"
        hint={`${fmt(v.eligible)} may have one`}
      />
      <Stat
        label="On several panels, one account"
        value={fmt(v.matched)}
        hint={`${fmt(v.duplicates)} possible duplicates to decide in Identity`}
      />
      <Stat
        label="Failed"
        value={fmt(v.failed)}
        hint={v.failed ? 'They are tried again by themselves' : 'Nothing is stuck'}
      />
    </div>
  );
}

/** Small buttons on one card; the screen itself has the rest as tabs. */
const SHOWN = 4;

/** One card for each entry of the menu section, so a new one shows here by itself. Only what this admin may open. */
function Cards({ me }: { me: SessionUser }) {
  const cards = NAV.find((g) => g.label === SAMPCONNECT)!.items.flatMap((i) => {
    if (i.href === '/connect' || i.href === '/connect/open') return [];
    const own = {
      key: i.href,
      href: i.href,
      label: i.label,
      permission: i.permission,
      anyBrand: i.brandScoped,
    };
    const links = (i.tabs ?? [own]).filter((t) => canOpen(t, me));
    const locked = !links.length && screenState(me, i.href, i.permission, null) === 'locked';
    return links.length || locked ? [{ ...i, links }] : [];
  });
  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Sections of SampConnect">
      {cards.map((c) => {
        const Icon = ICONS[c.icon as keyof typeof ICONS];
        const [from, to] = tintFor(c.href);
        const first = c.links[0];
        return (
          <li
            key={c.href}
            className="group relative flex flex-col overflow-hidden rounded-[22px] border border-border bg-surface p-5 shadow-soft transition duration-200 focus-within:shadow-lift hover:-translate-y-1 hover:shadow-lift motion-reduce:transform-none"
          >
            <span
              className="pointer-events-none absolute -right-10 -top-14 size-40 rounded-full opacity-15 blur-2xl transition group-hover:opacity-30"
              style={{ background: `linear-gradient(135deg, ${from}, ${to})` }}
              aria-hidden
            />
            <div className="flex items-center gap-3.5">
              <span
                className="ev-tile icon-3d grid size-12 shrink-0 place-items-center rounded-2xl text-white shadow-md transition duration-200 group-hover:-rotate-6 group-hover:scale-110 motion-reduce:transform-none"
                style={{ backgroundImage: `linear-gradient(135deg, ${from}, ${to})` }}
              >
                <Icon className="size-6" aria-hidden />
              </span>
              <h2 className="min-w-0 flex-1 text-[16px] font-bold tracking-tight">
                {first ? (
                  // the whole card opens the first screen; the chips lie above it
                  <Link href={first.href} className="after:absolute after:inset-0">
                    {c.label}
                  </Link>
                ) : (
                  c.label
                )}
              </h2>
              <ArrowRight
                className="size-4 shrink-0 text-fg-3 transition group-hover:translate-x-1 group-hover:text-accent"
                aria-hidden
              />
            </div>
            <p className="mt-2.5 text-[13px] text-fg-2">{first ? c.hint : 'Locked for you'}</p>
            {c.links.length > 1 ? (
              <div className="relative mt-3.5 flex flex-wrap gap-1.5 self-start">
                {c.links.slice(0, SHOWN).map((t) => (
                  <Link
                    key={t.href}
                    href={t.href}
                    className="rounded-full border border-border bg-surface-2 px-3 py-1 text-[12px] font-semibold text-fg-2 transition hover:bg-accent-soft hover:text-accent"
                  >
                    {t.label}
                  </Link>
                ))}
                {c.links.length > SHOWN ? (
                  <span className="px-1.5 py-1 text-[12px] text-fg-3">and {c.links.length - SHOWN} more</span>
                ) : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
