import { FEATURE_HELP } from '@/lib/feature-help';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CONNECT_COUNTRIES, CONNECT_PARENT_DAYS, CONNECT_PARENT_STATES } from '@madp/contracts';
import type {
  ConnectAccessHistory,
  ConnectAccessView,
  ConnectCountryChecks,
  ConnectExceptionPage,
  ConnectParentPage,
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
import { InviteParents } from './invite-parents';
import { AddMembers, EndMembers } from './members';
import { changes, type Names } from './words';

export const metadata: Metadata = { title: 'SampConnect Access & Eligibility Management' };

const TABS = [
  ['settings', 'Access settings'],
  ['members', 'Single members'],
  ['teens', 'Teens & parents'],
  ['checks', 'Country check'],
  ['history', 'History'],
] as const;

export default async function AccessPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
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
        title="SampConnect Access & Eligibility Management"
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
                  : 'For everyone. The main switch is in SampConnect → Settings & log.'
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
        <nav className="flex flex-wrap items-center gap-2" aria-label="SampConnect Access">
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
        ) : tab === 'teens' ? (
          <>
            <InviteParents sp={sp} me={me} open={teens.open} />
            <Teens state={CONNECT_PARENT_STATES.find((s) => s === sp.state)} page={page} open={teens.open} />
          </>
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
          <Table
            name="access members"
            total={r.total}
            head={['Person', 'Panel accounts', 'SampConnect', 'Group', 'Why', '']}
          >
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

const PARENT = {
  waiting: { name: 'Waiting for the parent', tone: 'accent' },
  yes: { name: 'Parent said yes', tone: 'teal' },
  no: { name: 'Parent said no', tone: 'danger' },
  expired: { name: 'No answer, link ran out', tone: 'neutral' },
} as const;

async function Teens({ state, page, open }: { state?: keyof typeof PARENT; page: number; open: number }) {
  const r = await api<ConnectParentPage>(
    `/connect/access/parents?${new URLSearchParams({ page: String(page), ...(state ? { state } : {}) })}`,
  );
  const all = CONNECT_PARENT_STATES.reduce((n, s) => n + r.counts[s], 0);
  return (
    <Card>
      <CardHeader
        title="What the parents said"
        info={FEATURE_HELP.connectAnswers}
        hint={`The parent gets one e-mail, from the teen’s button “Ask my parent” or from you above, or finds the same page right after the panel’s consent form. They read the SampConnect Terms and say yes or no for the teen, and choose on their own whether to join too. A link takes a yes for ${CONNECT_PARENT_DAYS} days, and a no at any time.${open ? '' : ' SampConnect is off for teens now, so nobody can be asked.'}`}
      />
      <nav className="flex flex-wrap gap-2 px-5 py-4" aria-label="What the parent said">
        <Link href="/connect-access?tab=teens" className={pill(!state)} aria-current={!state || undefined}>
          All {fmt(all)}
        </Link>
        {CONNECT_PARENT_STATES.map((s) => (
          <Link
            key={s}
            href={`/connect-access?tab=teens&state=${s}`}
            className={pill(s === state)}
            aria-current={s === state || undefined}
          >
            {PARENT[s].name} {fmt(r.counts[s])}
          </Link>
        ))}
      </nav>
      {r.items.length ? (
        <Table
          name="access teens"
          total={r.total}
          head={['Teen', 'Panel account', 'For the teen', 'Asked', 'Answered', 'Parent joins too']}
        >
          {r.items.map((x) => (
            <tr key={`${x.panel}:${x.memberId}`}>
              <td className="px-5 py-2.5">{x.personId ? <Person id={x.personId} /> : '—'}</td>
              <td className="px-5 py-2.5 text-[12.5px]">
                <Accounts list={[x]} />
              </td>
              <td className="whitespace-nowrap px-5 py-2.5">
                <Badge tone={PARENT[x.state].tone}>{PARENT[x.state].name}</Badge>
              </td>
              <td className="px-5 py-2.5 text-[12.5px]">{x.askedAt ? fmtDate(x.askedAt) : '—'}</td>
              <td className="px-5 py-2.5 text-[12.5px]">{x.answeredAt ? fmtDate(x.answeredAt) : '—'}</td>
              <td className="px-5 py-2.5 text-[12.5px]">
                {x.joinAt ? <Badge tone="teal">Chose it {fmtDate(x.joinAt)}</Badge> : '—'}
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <p className="px-5 py-8 text-center text-sm text-fg-3">
          {state ? 'Nobody here.' : 'No parent was asked yet.'}
        </p>
      )}
      <Pager
        path="/connect-access"
        params={{ tab: 'teens', ...(state ? { state } : {}) }}
        page={r.page}
        size={r.pageSize}
        total={r.total}
      />
    </Card>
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
        <Table
          name="access checks"
          total={r.total}
          head={['Person', 'Panel accounts', 'On the profile', 'Seen in', 'When']}
        >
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
