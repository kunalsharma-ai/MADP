import type { Metadata } from 'next';
import Link from 'next/link';
import {
  CONNECT_LINK_REASONS,
  CONNECT_LINK_STATUS,
  CONNECT_LINK_VIEWS,
  type ConnectLinkPage,
  type ConnectLinkRecord,
  type ConnectLinkView,
  type ConnectSecurity,
} from '@madp/contracts';
import { api, ApiError } from '@/lib/api';
import { canIn } from '../library/load';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Stat,
  btn,
  fmt,
  fmtDate,
  input,
  pill,
} from '@/components/ui';
import { LinkPolicyForm, RecordActions, Websites } from './forms';

export const metadata: Metadata = { title: 'SampConnect link security' };

const TABS = [
  ['links', 'Links'],
  ['settings', 'Settings'],
  ['websites', 'Trusted and blocked websites'],
] as const;

export default async function LinkSecurityPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; view?: string; q?: string; before?: string }>;
}) {
  const sp = await searchParams;
  const tab = TABS.find(([k]) => k === sp.tab)?.[0] ?? 'links';
  const [loaded, can] = await Promise.all([
    api<ConnectSecurity>('/connect/security').catch((e: unknown) => {
      if (e instanceof ApiError && [404, 409, 502, 504].includes(e.status)) return e.message;
      throw e;
    }),
    canIn('connect_security'),
  ]);
  const header = (
    <PageHeader
      eyebrow="SampConnect"
      title="Link security"
      description="Members share what they like. Only a link that is known to be dangerous is taken out; an unknown website gets a warning before it opens."
    />
  );
  if (typeof loaded === 'string')
    return (
      <>
        {header}
        <Card>
          <EmptyState title="SampConnect can’t show this now">{loaded}</EmptyState>
        </Card>
      </>
    );
  const s = loaded;
  const listed = s.lists.reduce((n, l) => n + l.entries, 0);
  return (
    <>
      {header}
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
          <Stat
            label="To decide"
            value={fmt(s.pending)}
            tone={s.pending ? 'accent' : 'teal'}
            hint={s.pending ? 'Reports and mistakes that wait for you' : 'Nothing waits'}
          />
          <Stat
            label="Links removed"
            value={fmt(s.removed)}
            hint={`In ${s.days} days. The same link from the same person counts once`}
          />
          <Stat label="Reported" value={fmt(s.reported)} hint={`By members, in ${s.days} days`} />
          <Stat
            label="Removed by mistake"
            value={fmt(s.mistakes)}
            hint="Members said so, or you released it"
          />
          <Stat
            label="Links checked"
            value={fmt(s.checked)}
            tone="teal"
            hint={
              !s.policy.links.scan
                ? 'Checking is switched off'
                : listed
                  ? `Against ${fmt(listed)} known dangerous addresses`
                  : 'The lists are not downloaded yet'
            }
          />
        </div>
        <nav className="flex flex-wrap items-center gap-2" aria-label="Link security">
          {TABS.map(([k, name]) => (
            <Link
              key={k}
              href={`/connect-security?tab=${k}`}
              className={pill(k === tab)}
              aria-current={k === tab ? 'page' : undefined}
            >
              {name}
            </Link>
          ))}
        </nav>
        {tab === 'settings' ? (
          <>
            <LinkPolicyForm key={JSON.stringify(s.policy)} policy={s.policy} ro={!can.manage} />
            <Lists s={s} />
          </>
        ) : tab === 'websites' ? (
          <div className="grid items-start gap-5 xl:grid-cols-2">
            <Websites kind="trust" sites={s.policy.trustedDomains} ro={!can.manage} />
            <Websites kind="block" sites={s.policy.blockedDomains} ro={!can.manage} />
          </div>
        ) : (
          <>
            <Records sp={sp} canDecide={can.edit} canManage={can.manage} />
            <Days s={s} />
          </>
        )}
      </div>
    </>
  );
}

async function Records({
  sp,
  canDecide,
  canManage,
}: {
  sp: { view?: string; q?: string; before?: string };
  canDecide: boolean;
  canManage: boolean;
}) {
  const views = Object.entries(CONNECT_LINK_VIEWS) as [ConnectLinkView, string][];
  const view = views.find(([k]) => k === sp.view)?.[0] ?? 'pending';
  const q = (sp.q ?? '').trim().slice(0, 100);
  const before = /^[\w-]{1,64}$/.test(sp.before ?? '') ? sp.before : undefined;
  const at = (more: Record<string, string>) =>
    `/connect-security?${new URLSearchParams({ view, ...(q ? { q } : {}), ...more })}`;
  const r = await api<ConnectLinkPage>(
    `/connect/security/links?${new URLSearchParams({ view, ...(q ? { q } : {}), ...(before ? { before } : {}) })}`,
  );
  return (
    <Card>
      <CardHeader
        title={`${CONNECT_LINK_VIEWS[view]}: ${fmt(r.total)}`}
        hint="Only the website is shown. The full address opens with “Look at it”, and that is written down. Words of a message are never shown."
      />
      <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">
        {views.map(([k, name]) => (
          <Link key={k} className={pill(k === view)} href={`/connect-security?view=${k}`}>
            {name}
          </Link>
        ))}
        <form action="/connect-security" className="flex gap-2 sm:ml-auto">
          <input type="hidden" name="view" value={view} />
          <input
            className={`${input} max-w-60`}
            name="q"
            defaultValue={q}
            maxLength={100}
            aria-label="Search"
            placeholder="Website or SEC- number"
          />
          <button className={btn.secondary}>Search</button>
        </form>
      </div>
      {r.items.length ? (
        <ul className="divide-y divide-border border-t border-border">
          {r.items.map((x) => (
            <Record key={x.id} x={x} canDecide={canDecide} canManage={canManage} />
          ))}
        </ul>
      ) : (
        <EmptyState
          title={q ? 'Nothing found' : view === 'pending' ? 'Nothing waits for you' : 'Nothing here'}
        />
      )}
      {before || r.next ? (
        <div className="flex justify-between gap-2 border-t border-border px-5 py-3">
          {before ? (
            <Link className={btn.secondary} href={at({})}>
              Newest
            </Link>
          ) : (
            <span />
          )}
          {r.next ? (
            <Link className={btn.secondary} href={at({ before: r.next })}>
              Older
            </Link>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}

const TONE: Record<string, 'danger' | 'accent' | 'teal' | 'neutral'> = {
  held: 'accent',
  escalated: 'accent',
  blocked: 'danger',
  confirmed: 'danger',
  released: 'teal',
  cleared: 'teal',
};

function Record({
  x,
  canDecide,
  canManage,
}: {
  x: ConnectLinkRecord;
  canDecide: boolean;
  canManage: boolean;
}) {
  return (
    <li className="grid gap-2 px-5 py-4">
      <p className="flex flex-wrap items-center gap-2 text-[13.5px] font-medium">
        <span className="break-all">{x.website || 'Unknown address'}</span>
        <Badge tone={TONE[x.status] ?? 'neutral'}>{CONNECT_LINK_STATUS[x.status] ?? x.status}</Badge>
        <span className="text-xs font-normal text-fg-3">
          {x.ref} · {fmtDate(x.at)}
          {x.destination ? ` · ${x.destination}` : ''}
        </span>
      </p>
      {x.endsAt ? <p className="text-[13px] text-fg-2">It leads to {x.endsAt}</p> : null}
      {x.why.length ? <p className="text-[13px] text-fg-2">{x.why.join(' ')}</p> : null}
      <p className="text-[13px] text-fg-2">
        Sent by{' '}
        {x.sender?.personId && !x.sender.personId.startsWith('staff-') ? (
          <Link className="text-accent hover:underline" href={`/panellists/${x.sender.personId}`}>
            {x.sender.name}
          </Link>
        ) : (
          (x.sender?.name ?? 'someone who left')
        )}
      </p>
      {x.reports.map((r, i) => (
        <p key={i} className="border-l-2 border-border pl-3 text-[13px] text-fg-2">
          <span className="font-medium">{CONNECT_LINK_REASONS[r.reason] ?? r.reason}</span> · {r.by},{' '}
          {fmtDate(r.at)}
          {r.note ? `: ${r.note}` : ''}
        </p>
      ))}
      <RecordActions record={x} canDecide={canDecide} canManage={canManage} />
    </li>
  );
}

/** Links checked and removed per day, as a table with bars: the numbers are readable without hovering. */
function Days({ s }: { s: ConnectSecurity }) {
  const days = [...s.perDay].reverse().slice(0, 14);
  const most = Math.max(1, ...days.map((d) => d.links));
  return (
    <Card>
      <CardHeader title="Day by day" hint="Links checked, and dangerous ones among them." />
      {days.length ? (
        <ul className="grid gap-2 border-t border-border px-5 py-4 text-[13px]">
          {days.map((d) => (
            <li key={d.day} className="grid grid-cols-[6rem_minmax(0,1fr)_auto] items-center gap-3">
              <span className="num text-fg-3">{d.day}</span>
              <span className="h-2 rounded-full bg-surface-2" aria-hidden>
                <span
                  className="block h-2 rounded-full bg-teal"
                  style={{ width: `${Math.max(2, (d.links / most) * 100)}%` }}
                />
              </span>
              <span className="num whitespace-nowrap">
                {fmt(d.links)} checked
                {d.threats ? <span className="text-danger"> · {fmt(d.threats)} dangerous</span> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No link was checked yet" />
      )}
    </Card>
  );
}

function Lists({ s }: { s: ConnectSecurity }) {
  return (
    <Card>
      <CardHeader
        title="Lists of dangerous websites"
        hint="Free lists SampConnect downloads itself every few hours. Nothing is sent to anybody. No list knows every dangerous website."
      />
      <ul className="divide-y divide-border border-t border-border">
        {s.lists.map((l) => (
          <li
            key={l.name}
            className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-[13px]"
          >
            <span className="font-medium">{l.name}</span>
            <span className="text-fg-3">
              {l.entries ? `${fmt(l.entries)} entries, ` : ''}
              {l.at ? `downloaded ${fmtDate(l.at)}` : 'not downloaded yet'}
              {l.error ? <span className="text-danger"> · {l.error}</span> : null}
            </span>
          </li>
        ))}
        {s.lists.length ? null : <EmptyState title="No list is switched on" />}
      </ul>
    </Card>
  );
}
