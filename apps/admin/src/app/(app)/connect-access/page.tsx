import type { Metadata } from 'next';
import Link from 'next/link';
import { CONNECT_COUNTRIES } from '@madp/contracts';
import type {
  ConnectAccessHistory,
  ConnectAccessView,
  ConnectCountryChecks,
  ConnectExceptionPage,
  PanelCode,
  SessionUser,
} from '@madp/contracts';
import { api, ApiError } from '@/lib/api';
import { panelName } from '@/lib/panel-names';
import { Country, countryName } from '@/components/country';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Pager,
  Stat,
  Table,
  btn,
  fmt,
  fmtDate,
  input,
  pill,
} from '@/components/ui';
import { AccessEditor } from './editor';
import { AddMembers, EndMembers } from './members';
import { changes, type Names } from './words';

export const metadata: Metadata = { title: 'SAM Connect Access & Eligibility Management' };

const TABS = [
  ['settings', 'Access settings'],
  ['members', 'Single members'],
  ['checks', 'Country check'],
  ['history', 'History'],
] as const;

export default async function AccessPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; q?: string; page?: string; before?: string }>;
}) {
  const sp = await searchParams;
  const tab = TABS.find(([k]) => k === sp.tab)?.[0] ?? 'settings';
  const [v, me] = await Promise.all([
    api<ConnectAccessView>('/connect/access'),
    api<SessionUser>('/auth/me'),
  ]);
  const manage = me.permissions.includes('connect.manage');
  const names: Names = {
    panels: Object.fromEntries(v.panels.map((p) => [p.code, p.name])),
    segments: Object.fromEntries(v.segments.map((s) => [s.key, s.label])),
    countries: Object.fromEntries(
      [...CONNECT_COUNTRIES, ...v.otherCountries].map((c) => [c, countryName(c)]),
    ),
  };
  const { total, teens, unknown } = v.counts.live;
  const typesOff = v.live.segmentsOff.length;
  const page = Math.max(1, Math.min(100_000, Number(sp.page) || 1));
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="SAM Connect Access & Eligibility Management"
        description="Who may use SampConnect: by country, panel, member type, any mix of these, and single members. Who may not sees nothing of it and can’t open it by a link either."
      />
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
          <Stat
            label="SampConnect"
            value={v.open === null ? 'Unknown' : v.open ? 'Open' : 'Closed'}
            tone={v.open ? 'teal' : undefined}
            hint={
              v.open === null
                ? 'It is not connected or does not answer'
                : v.open
                  ? 'For everyone these settings let in'
                  : 'For everyone. The main switch is in SampConnect control → Settings.'
            }
          />
          <Stat
            label="May use it"
            value={fmt(total.open)}
            tone="teal"
            hint={`of ${fmt(total.people)} members on the panels`}
          />
          <Stat
            label="May not use it"
            value={fmt(total.people - total.open)}
            tone="accent"
            hint={`${fmt(teens.people - teens.open)} of them are under 18${unknown ? `. ${fmt(unknown)} more have no member type yet` : ''}`}
          />
          <Stat
            label="Countries off"
            value={fmt(v.live.countriesOff.length)}
            hint={
              v.live.noCountry
                ? 'Members without a country are let in'
                : 'Members without a country are not let in'
            }
          />
          <Stat
            label="Panels off"
            value={fmt(v.live.panelsOff.length)}
            hint={`${fmt(typesOff)} member ${typesOff === 1 ? 'type' : 'types'} off, ${fmt(v.live.rules.length)} combined ${v.live.rules.length === 1 ? 'rule' : 'rules'}`}
          />
        </div>
        <nav className="flex flex-wrap items-center gap-2" aria-label="SAM Connect Access">
          {TABS.map(([k, name]) => (
            <Link
              key={k}
              href={`/connect-access?tab=${k}`}
              className={pill(k === tab)}
              aria-current={k === tab ? 'page' : undefined}
            >
              {name}
            </Link>
          ))}
          <span className="rounded-full border border-border bg-surface px-3 py-1 text-xs text-fg-3 sm:ml-auto">
            {v.appliedAt
              ? `Last applied ${fmtDate(v.appliedAt)}${v.appliedBy ? ` by ${v.appliedBy}` : ''}`
              : 'Nothing was restricted here yet'}
          </span>
        </nav>
        {tab === 'settings' ? (
          <AccessEditor key={v.version} v={v} names={names} ro={!manage} />
        ) : tab === 'members' ? (
          <Members q={(sp.q ?? '').trim().slice(0, 128)} page={page} manage={manage} />
        ) : tab === 'checks' ? (
          <Checks page={page} />
        ) : (
          <History before={/^\d+$/.test(sp.before ?? '') ? sp.before : undefined} names={names} />
        )}
      </div>
    </>
  );
}

const Accounts = ({ list }: { list: { panel: PanelCode; memberId: string }[] }) => (
  <>
    {list.map((a) => (
      <p key={`${a.panel}:${a.memberId}`}>
        {panelName(a.panel)} <span className="text-fg-3">{a.memberId}</span>
      </p>
    ))}
  </>
);
const Person = ({ id }: { id: string }) => (
  <Link className="font-mono text-[12px] text-accent hover:underline" href={`/panellists/${id}`}>
    {id.slice(0, 8)}
  </Link>
);

async function Members({ q, page, manage }: { q: string; page: number; manage: boolean }) {
  const r = await api<ConnectExceptionPage>(
    `/connect/access/members?${new URLSearchParams({ page: String(page), ...(q ? { q } : {}) })}`,
  );
  return (
    <>
      {manage ? <AddMembers /> : null}
      {r.groups.length ? (
        <Card>
          <CardHeader title="Groups" />
          <ul className="divide-y divide-border">
            {r.groups.map((g) => (
              <li key={g.name} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13.5px]">
                <Link
                  className="min-w-40 flex-1 font-medium hover:underline"
                  href={`/connect-access?${new URLSearchParams({ tab: 'members', q: g.name })}`}
                >
                  {g.name} <span className="font-normal text-fg-3">{fmt(g.people)} members</span>
                </Link>
                {manage ? <EndMembers group={g.name} /> : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <Card>
        <CardHeader
          title="Members with a setting of their own"
          hint="For everybody else the general settings decide."
          action={
            <form action="/connect-access" className="flex gap-2">
              <input type="hidden" name="tab" value="members" />
              <input
                name="q"
                defaultValue={q}
                maxLength={128}
                className={`${input} w-56 py-1.5`}
                placeholder="Member id or group"
                aria-label="Search"
              />
              <button className={btn.secondary}>Search</button>
            </form>
          }
        />
        {r.items.length ? (
          <Table head={['Person', 'Panel accounts', 'SampConnect', 'Group', 'Why', '']}>
            {r.items.map((p) => (
              <tr key={p.personId}>
                <td className="px-5 py-2.5">
                  <Person id={p.personId} />
                </td>
                <td className="px-5 py-2.5 text-[12.5px]">
                  <Accounts list={p.accounts} />
                </td>
                <td className="whitespace-nowrap px-5 py-2.5">
                  <Badge tone={p.allow ? 'teal' : 'danger'}>{p.allow ? 'Always on' : 'Always off'}</Badge>
                </td>
                <td className="px-5 py-2.5 text-[12.5px]">{p.group || '—'}</td>
                <td className="px-5 py-2.5 text-[12.5px]">
                  {p.reason}
                  <span className="block text-xs text-fg-3">
                    {p.by ?? 'Someone who left'}, {fmtDate(p.at)}
                  </span>
                </td>
                <td className="px-5 py-2.5">{manage ? <EndMembers personId={p.personId} /> : null}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <p className="px-5 py-8 text-center text-sm text-fg-3">
            {q ? 'Nobody fits this search.' : 'Nobody has a setting of their own.'}
          </p>
        )}
        <Pager
          path="/connect-access"
          params={{ tab: 'members', q }}
          page={r.page}
          size={r.pageSize}
          total={r.total}
        />
      </Card>
    </>
  );
}

async function Checks({ page }: { page: number }) {
  let r: ConnectCountryChecks;
  try {
    r = await api<ConnectCountryChecks>(`/connect/access/country-checks?page=${page}`);
  } catch (e) {
    if (!(e instanceof ApiError) || ![409, 424, 502, 503, 504].includes(e.status)) throw e;
    return (
      <Card>
        <EmptyState title="Not available right now">{e.message}</EmptyState>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader
        title="Country check"
        hint="These people opened SampConnect from another country than their profile says. It is only a hint: people travel and use VPNs, so nobody is closed by it. Only the country is kept, never the internet address."
      />
      {r.items.length ? (
        <Table head={['Person', 'Panel accounts', 'On the profile', 'Seen in', 'When']}>
          {r.items.map((x) => (
            <tr key={x.personId}>
              <td className="px-5 py-2.5">
                <Person id={x.personId} />
              </td>
              <td className="px-5 py-2.5 text-[12.5px]">
                <Accounts list={x.accounts} />
              </td>
              <td className="px-5 py-2.5">{x.profile ? <Country code={x.profile} /> : 'No country'}</td>
              <td className="px-5 py-2.5">
                <Country code={x.seen} />
              </td>
              <td className="px-5 py-2.5 text-[12.5px]">{fmtDate(x.at)}</td>
            </tr>
          ))}
        </Table>
      ) : (
        <p className="px-5 py-8 text-center text-sm text-fg-3">
          {r.supported
            ? 'Everybody came from the country on their profile.'
            : 'SampConnect’s build does not look at this yet. It starts when SampConnect is updated.'}
        </p>
      )}
      <Pager
        path="/connect-access"
        params={{ tab: 'checks' }}
        page={r.page}
        size={r.pageSize}
        total={r.total}
      />
    </Card>
  );
}

const DID = {
  saved: { name: 'Saved', tone: 'neutral' },
  discarded: { name: 'Thrown away', tone: 'neutral' },
  applied: { name: 'Applied', tone: 'teal' },
  member_open: { name: 'Members always on', tone: 'accent' },
  member_closed: { name: 'Members always off', tone: 'accent' },
  member_reset: { name: 'Members back to the general settings', tone: 'accent' },
} as const;

async function History({ before, names }: { before?: string; names: Names }) {
  const r = await api<ConnectAccessHistory>(`/connect/access/history${before ? `?before=${before}` : ''}`);
  return (
    <Card>
      <CardHeader
        title="History"
        hint="Who changed what, and when. Nobody can change or delete these lines."
      />
      {r.items.length ? (
        <ul className="divide-y divide-border">
          {r.items.map((x) => {
            const list = x.before && x.after ? changes(x.before, x.after, names) : [];
            return (
              <li key={x.id} className="grid gap-1.5 px-5 py-3 text-[13px]">
                <p className="flex flex-wrap items-center gap-2">
                  <Badge tone={DID[x.action].tone}>{DID[x.action].name}</Badge>
                  <span className="font-medium">{x.by ?? 'Someone who left'}</span>
                  <span className="text-xs text-fg-3">{fmtDate(x.at)}</span>
                  {x.people !== null ? <span>{fmt(x.people)} members</span> : null}
                </p>
                {list.map((c) => (
                  <p key={c} className="text-fg-2">
                    {c}
                  </p>
                ))}
                {x.reason ? <p className="text-xs text-fg-3">Why: {x.reason}</p> : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="px-5 py-8 text-center text-sm text-fg-3">Nothing was changed yet.</p>
      )}
      {r.next ? (
        <p className="border-t border-border px-5 py-3">
          <Link className={btn.secondary} href={`/connect-access?tab=history&before=${r.next}`}>
            Older
          </Link>
        </p>
      ) : null}
    </Card>
  );
}
