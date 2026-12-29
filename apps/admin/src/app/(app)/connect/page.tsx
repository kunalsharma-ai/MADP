import type { Metadata } from 'next';
import Link from 'next/link';
import type {
  ConnectAccountState,
  ConnectAnalytics,
  ConnectAuditPage,
  ConnectCommunityView,
  ConnectOverview,
  ConnectPeoplePage,
  ConnectPostView,
  ConnectReportQueue,
} from '@madp/contracts';
import { api } from '@/lib/api';
import { panelName } from '@/lib/panel-names';
import {
  Badge,
  BarList,
  Card,
  CardHeader,
  DataModeBadge,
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
import { CommunityEditor, CommunityRow, NewBox, PostEditor, PostRow } from './content';
import { PersonAction, ReportActions } from './people-actions';
import { AutoSwitch, ConnectionForm, PanelForm, RulesForm, RunButtons, SegmentCard } from './settings';

export const metadata: Metadata = { title: 'SampConnect' };

type View = ConnectOverview & { can: { manage: boolean; publish: boolean; moderate: boolean } };
const TABS = [
  ['overview', 'Accounts'],
  ['people', 'People'],
  ['panels', 'Panels'],
  ['settings', 'Settings'],
  ['publish', 'Publish'],
  ['vibe', 'Vibe'],
  ['communities', 'Communities'],
  ['reports', 'Reports'],
  ['numbers', 'Numbers'],
  ['log', 'Log'],
] as const;
const STATE: Record<ConnectAccountState, { name: string; hint: string }> = {
  listed: { name: 'Listed', hint: 'In the Network; everything is open' },
  waiting: { name: 'Not joined yet', hint: 'Has an account, not shown to anyone' },
  left: { name: 'Said no', hint: 'Opted out, or left inside SampConnect' },
  teen: { name: 'Teen side', hint: 'With a parent’s yes' },
  guardian: { name: 'Waiting for a parent', hint: 'Closed until a parent says yes' },
  suspended: { name: 'Suspended', hint: 'By a moderator' },
  off: { name: 'Closed', hint: 'Not active on any panel that is on' },
};
const SYNC = {
  pending: { name: 'Waiting', tone: 'neutral' },
  done: { name: 'Has an account', tone: 'teal' },
  failed: { name: 'Failed', tone: 'danger' },
  held: { name: 'Held back', tone: 'accent' },
} as const;
const SHOW = [
  ['all', 'Everyone'],
  ['pending', 'Waiting'],
  ['failed', 'Failed'],
  ['held', 'Held back'],
  ...Object.entries(STATE).map(([k, v]) => [k, v.name] as const),
] as const;

export default async function ConnectPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    show?: string;
    q?: string;
    page?: string;
    before?: string;
    status?: string;
  }>;
}) {
  const sp = await searchParams;
  const v = await api<View>('/connect');
  const tabs = TABS.filter(([k]) => k !== 'reports' || v.can.moderate);
  const tab = tabs.find(([k]) => k === sp.tab)?.[0] ?? 'overview';
  const connected = v.connection.keySet && v.connection.reachable;
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="SampConnect control"
        description="SampConnect in every member dashboard, run from here: accounts, switches, official posts, reports and the log. It has no other admin."
      />
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Stat
            label="SampConnect"
            value={v.rules?.enabled ? 'Open' : 'Closed'}
            tone={v.rules?.enabled ? 'teal' : undefined}
            hint={
              !v.connection.keySet
                ? 'Not connected yet. Start in Settings.'
                : !v.connection.reachable
                  ? 'SampConnect does not answer'
                  : !v.rules?.enabled
                    ? 'Nobody can open it. Switch it on in Settings.'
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
        <nav className="flex flex-wrap items-center gap-2" aria-label="SampConnect">
          {tabs.map(([k, name]) => (
            <Link
              key={k}
              href={`/connect?tab=${k}`}
              className={pill(k === tab)}
              aria-current={k === tab ? 'page' : undefined}
            >
              {name}
            </Link>
          ))}
          <DataModeBadge mode={v.dataMode} />
        </nav>
        {tab === 'overview' ? (
          <Overview v={v} />
        ) : tab === 'people' ? (
          <People sp={sp} canAct={v.can.moderate && connected} />
        ) : tab === 'panels' ? (
          v.panels.map((p) => (
            <PanelForm key={`${p.panel}:${JSON.stringify(p)}`} p={p} ro={!v.can.manage || !connected} />
          ))
        ) : tab === 'settings' ? (
          <Settings v={v} />
        ) : !connected ? (
          <Card>
            <EmptyState title="SampConnect is not reachable">
              {v.connection.problem ?? 'Paste its code in Settings first.'}
            </EmptyState>
          </Card>
        ) : tab === 'reports' ? (
          <Reports status={sp.status} />
        ) : tab === 'numbers' ? (
          <Numbers />
        ) : tab === 'log' ? (
          <Log before={sp.before} />
        ) : (
          <Content place={tab === 'communities' ? 'community' : tab} before={sp.before} v={v} />
        )}
      </div>
    </>
  );
}

function Overview({ v }: { v: View }) {
  const running = v.runs.some(
    (r) => r.status === 'running' && Date.now() - Date.parse(r.startedAt) < 3_600_000,
  );
  return (
    <>
      <Card>
        <CardHeader
          title="Accounts for members"
          hint="One per person, however many panels they are on. No sign-up, no password. Running it again never makes anyone twice."
        />
        <div className="grid gap-5 px-5 py-4 lg:grid-cols-2">
          <div className="grid content-start gap-4">
            {v.can.manage ? <RunButtons failed={v.failed} running={running} /> : null}
            <p className="text-[12.5px] text-fg-2">
              A dry run counts what would happen and writes nothing. {fmt(v.pending)} people wait for their
              account
              {v.held
                ? `, ${fmt(v.held)} are held back because MADP can’t tell their age or member type`
                : ''}
              .
            </p>
            {v.atDoor ? (
              <p role="status" className="text-[12.5px] font-medium text-accent">
                {fmt(v.atDoor)} {v.atDoor === 1 ? 'member has' : 'members have'} just opened SampConnect
                without an account.{' '}
                {v.auto
                  ? 'MADP is making it now. If this number stays, run a sync of the panel in Panel connections.'
                  : 'Switch on “by themselves” below, or run the accounts now.'}
              </p>
            ) : null}
            <div>
              <p className="mb-2 text-[13px] font-medium">New and changed members, by themselves</p>
              {v.can.manage ? (
                <AutoSwitch on={v.auto} />
              ) : (
                <p className="text-[13px]">{v.auto ? 'On' : 'Off'}</p>
              )}
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-[13px]">
            {(Object.keys(STATE) as ConnectAccountState[]).map((k) => (
              <div
                key={k}
                className="flex items-baseline justify-between gap-3 border-b border-border pb-1.5"
                title={STATE[k].hint}
              >
                <dt className="text-fg-2">
                  <Link className="hover:text-accent" href={`/connect?tab=people&show=${k}`}>
                    {STATE[k].name}
                  </Link>
                </dt>
                <dd className="num font-semibold">{fmt(v.states[k])}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Accounts per panel" hint="Someone on two panels counts in both" />
          <BarList rows={v.panels.map((p) => ({ key: p.panel, label: p.name, value: p.people }))} />
        </Card>
        <Card>
          <CardHeader title="Accounts per member type" />
          <BarList
            rows={v.segments
              .filter((s) => s.people)
              .map((s) => ({ key: s.key, label: s.label, value: s.people }))}
          />
        </Card>
      </div>
      <Card>
        <CardHeader title="Runs" hint="Automatic rounds show here when they changed something" />
        {v.runs.length ? (
          <Table head={['When', 'What', 'New', 'Changed', 'Same', 'Held', 'Failed', 'Result']}>
            {v.runs.map((r) => (
              <tr key={r.id}>
                <td className="px-5 py-2.5">{fmtDate(r.startedAt)}</td>
                <td className="px-5 py-2.5">
                  {r.kind === 'dry_run' ? 'Dry run' : r.startedBy ? 'Accounts' : 'Automatic'}
                </td>
                {[r.counts.created, r.counts.updated, r.counts.unchanged, r.counts.held, r.counts.failed].map(
                  (n, i) => (
                    <td key={i} className="num px-5 py-2.5">
                      {fmt(n)}
                    </td>
                  ),
                )}
                <td className="px-5 py-2.5">
                  <Badge
                    tone={r.status === 'succeeded' ? 'teal' : r.status === 'failed' ? 'danger' : 'accent'}
                  >
                    {r.status === 'succeeded' ? 'Done' : r.status === 'failed' ? 'Stopped' : 'Running'}
                  </Badge>
                  {r.error ? <p className="mt-1 text-xs text-danger">{r.error}</p> : null}
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <EmptyState title="No run yet">Start with a dry run: it only counts.</EmptyState>
        )}
      </Card>
    </>
  );
}

async function People({ sp, canAct }: { sp: { show?: string; q?: string; page?: string }; canAct: boolean }) {
  const show = SHOW.find(([k]) => k === sp.show)?.[0] ?? 'all';
  const q = (sp.q ?? '').trim().slice(0, 128);
  const page = Math.max(1, Math.min(100_000, Number(sp.page) || 1));
  const r = await api<ConnectPeoplePage>(
    `/connect/people?${new URLSearchParams({ show, q, page: String(page) })}`,
  );
  return (
    <Card>
      <CardHeader
        title={`${fmt(r.total)} people`}
        hint="The state is as SampConnect last answered. Names are not shown; open the person for them."
      />
      <div className="flex flex-wrap items-center gap-2 px-5 pt-4">
        {SHOW.map(([k, name]) => (
          <Link
            key={k}
            className={pill(k === show)}
            href={`/connect?${new URLSearchParams({ tab: 'people', show: k, ...(q ? { q } : {}) })}`}
          >
            {name}
          </Link>
        ))}
        <form className="ml-auto flex gap-2">
          <input type="hidden" name="tab" value="people" />
          <input type="hidden" name="show" value={show} />
          <input
            name="q"
            defaultValue={q}
            className={`${input} w-64 py-1.5`}
            placeholder="Member id or MADP person id"
            aria-label="Search"
          />
          <button className={btn.secondary}>Search</button>
        </form>
      </div>
      {r.items.length ? (
        <Table head={['Person', 'Panel accounts', 'Member type', 'Account', 'State', '']}>
          {r.items.map((p) => (
            <tr key={p.personId}>
              <td className="px-5 py-2.5">
                <Link
                  className="font-mono text-[12px] text-accent hover:underline"
                  href={`/panellists/${p.personId}`}
                >
                  {p.personId.slice(0, 8)}
                </Link>
                {p.audience === 'teen' ? <Badge tone="accent">teen</Badge> : null}
              </td>
              <td className="px-5 py-2.5 text-[12.5px]">
                {p.accounts.map((a) => (
                  <p key={`${a.panel}:${a.memberId}`}>
                    {panelName(a.panel)} <span className="text-fg-3">{a.memberId}</span>
                  </p>
                ))}
              </td>
              <td className="px-5 py-2.5 text-[12.5px]">{p.segments.join(', ') || '—'}</td>
              <td className="px-5 py-2.5">
                <Badge tone={SYNC[p.sync].tone}>{SYNC[p.sync].name}</Badge>
                {p.problem ? <p className="mt-1 max-w-64 text-xs text-fg-3">{p.problem}</p> : null}
              </td>
              <td className="px-5 py-2.5 text-[12.5px]" title={p.state ? STATE[p.state].hint : undefined}>
                {p.state ? STATE[p.state].name : '—'}
                <p className="text-xs text-fg-3">{fmtDate(p.syncedAt)}</p>
              </td>
              <td className="px-5 py-2.5">
                {canAct && p.state && p.state !== 'off' ? (
                  <PersonAction id={p.personId} suspended={p.state === 'suspended'} />
                ) : null}
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <EmptyState title="Nobody here" />
      )}
      <Pager
        total={r.total}
        page={r.page}
        size={r.pageSize}
        path="/connect"
        params={{ tab: 'people', show, q: q || undefined }}
      />
    </Card>
  );
}

function Settings({ v }: { v: View }) {
  const ro = !v.can.manage;
  return (
    <>
      <ConnectionForm key={JSON.stringify(v.connection)} view={v.connection} ro={ro} />
      {v.rules ? <RulesForm key={JSON.stringify(v.rules)} view={v.rules} ro={ro} /> : null}
      <Card>
        <CardHeader
          title="Member types"
          hint="Take a whole type out, or hide sections for it. SampConnect only sees a neutral code, never the word patient or caregiver."
        />
        <ul className="divide-y divide-border">
          {v.segments.map((s) => (
            <SegmentCard key={`${s.key}:${s.enabled}:${s.sectionsOff.join()}`} s={s} ro={ro || !v.rules} />
          ))}
        </ul>
      </Card>
    </>
  );
}

async function Content({
  place,
  before,
  v,
}: {
  place: 'publish' | 'vibe' | 'community';
  before?: string;
  v: View;
}) {
  const q = new URLSearchParams({ place, ...(before && /^[a-f0-9]{24}$/i.test(before) ? { before } : {}) });
  const [posts, communities] = await Promise.all([
    api<{ items: ConnectPostView[]; next: string | null }>(`/connect/posts?${q}`),
    place === 'community' ? api<ConnectCommunityView[]>('/connect/communities') : [],
  ]);
  const segments = v.segments.filter((s) => s.enabled).map(({ key, label }) => ({ key, label }));
  const adults = v.segments.filter((s) => s.enabled && !s.minors).map(({ key, label }) => ({ key, label }));
  const tab = place === 'community' ? 'communities' : place;
  return (
    <>
      {place === 'community' ? (
        <>
          {v.can.publish ? (
            <NewBox
              title="New community"
              hint="Only the team makes communities. Adults join them, read, react and vote."
            >
              <CommunityEditor segments={adults} />
            </NewBox>
          ) : null}
          <Card>
            <CardHeader title={`${fmt(communities.length)} communities`} />
            {communities.length ? (
              <ul className="divide-y divide-border">
                {communities.map((c) => (
                  <CommunityRow
                    key={`${c.communityId}:${JSON.stringify(c)}`}
                    c={c}
                    segments={v.segments}
                    canEdit={v.can.publish}
                  />
                ))}
              </ul>
            ) : (
              <EmptyState title="No community yet" />
            )}
          </Card>
        </>
      ) : null}
      {v.can.publish ? (
        <NewBox
          title={
            place === 'vibe' ? 'New question' : place === 'community' ? 'New post in a community' : 'New post'
          }
          hint="Only the team publishes. Members read, react, vote and save; they can’t write in public."
        >
          <PostEditor place={place} communities={communities} segments={segments} />
        </NewBox>
      ) : null}
      <Card>
        <CardHeader title={place === 'vibe' ? 'Questions' : 'Posts'} hint="Newest first" />
        {posts.items.length ? (
          <ul className="divide-y divide-border">
            {posts.items.map((p) => (
              <PostRow
                key={`${p.postId}:${p.updatedAt}`}
                post={p}
                communities={communities}
                segments={v.segments}
                canEdit={v.can.publish}
              />
            ))}
          </ul>
        ) : (
          <EmptyState title="Nothing here yet" />
        )}
        {posts.next ? (
          <p className="px-5 py-4">
            <Link className={btn.secondary} href={`/connect?tab=${tab}&before=${posts.next}`}>
              Older
            </Link>
          </p>
        ) : null}
      </Card>
    </>
  );
}

const REPORT_TABS = [
  ['open', 'Open'],
  ['actioned', 'Acted on'],
  ['dismissed', 'Nothing wrong'],
] as const;
async function Reports({ status }: { status?: string }) {
  const picked = REPORT_TABS.find(([k]) => k === status)?.[0] ?? 'open';
  const r = await api<ConnectReportQueue>(`/connect/reports?status=${picked}`);
  return (
    <Card>
      <CardHeader
        title="Reports from members"
        hint="What people reported about others. Suspending closes SampConnect for that person at once; their panel account stays."
        action={
          <span className="flex gap-2">
            {REPORT_TABS.map(([k, name]) => (
              <Link key={k} className={pill(k === picked)} href={`/connect?tab=reports&status=${k}`}>
                {name} <span className="ml-1 opacity-70">{fmt(r.counts[k] ?? 0)}</span>
              </Link>
            ))}
          </span>
        }
      />
      {r.reports.length ? (
        <ul className="divide-y divide-border">
          {r.reports.map((x) => (
            <li key={x.reportId} className="grid gap-2 px-5 py-4">
              <p className="flex flex-wrap items-center gap-2 text-[13.5px] font-medium">
                {x.subject?.displayName ?? 'Someone who left'}
                <Badge tone="danger">{x.reason.replaceAll('_', ' ')}</Badge>
                <span className="text-xs font-normal text-fg-3">
                  {x.targetType} · reported by {x.reporter?.displayName ?? 'someone who left'} ·{' '}
                  {fmtDate(x.createdAt)}
                  {x.alsoReported ? ` · ${fmt(x.alsoReported)} more reports about it` : ''}
                </span>
                {x.subjectPersonId && !x.subjectPersonId.startsWith('staff-') ? (
                  <Link
                    className="text-xs text-accent hover:underline"
                    href={`/panellists/${x.subjectPersonId}`}
                  >
                    Open in MADP
                  </Link>
                ) : null}
              </p>
              {x.details ? <p className="text-[13px] text-fg-2">{x.details}</p> : null}
              {x.snapshot ? (
                <blockquote className="border-l-2 border-border pl-3 text-[13px] text-fg-2">
                  {x.snapshot}
                </blockquote>
              ) : null}
              {x.resolution ? (
                <p className="text-xs text-fg-3">
                  {x.resolution.action.replaceAll('_', ' ')}: {x.resolution.note} ({fmtDate(x.resolution.at)})
                </p>
              ) : (
                <ReportActions report={x} />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={picked === 'open' ? 'Nothing to look at' : 'Nothing here'} />
      )}
    </Card>
  );
}

async function Numbers() {
  const a = await api<ConnectAnalytics>('/connect/analytics');
  const sum = (k: 'opened' | 'connections' | 'messages' | 'reactions') =>
    a.days.reduce((n, d) => n + d[k], 0);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="In the Network" value={fmt(a.totals.listed)} tone="teal" />
        <Stat
          label="Connections"
          value={fmt(a.totals.connections)}
          hint={`${fmt(a.totals.pendingRequests)} requests wait`}
        />
        <Stat label="Messages" value={fmt(a.totals.messages)} hint="Counted only. MADP can’t read them." />
        <Stat label="Posts" value={fmt(a.totals.posts)} hint={`${fmt(a.totals.communities)} communities`} />
      </div>
      <Card>
        <CardHeader
          title={`Last ${a.days.length} days`}
          hint={`${fmt(sum('opened'))} visits, ${fmt(sum('connections'))} new connections, ${fmt(sum('messages'))} messages, ${fmt(sum('reactions'))} reactions. Totals only, never about one person.`}
        />
        <Table head={['Day', 'People who opened it', 'New connections', 'Messages', 'Reactions']}>
          {[...a.days].reverse().map((d) => (
            <tr key={d.day}>
              <td className="px-5 py-2">{d.day}</td>
              {[d.opened, d.connections, d.messages, d.reactions].map((n, i) => (
                <td key={i} className="num px-5 py-2">
                  {fmt(n)}
                </td>
              ))}
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}

async function Log({ before }: { before?: string }) {
  const at = before && !Number.isNaN(Date.parse(before)) ? new Date(before).toISOString() : null;
  const r = await api<ConnectAuditPage>(`/connect/audit${at ? `?before=${encodeURIComponent(at)}` : ''}`);
  return (
    <Card>
      <CardHeader
        title="What was done in SampConnect"
        hint="As SampConnect wrote it down. MADP’s own Audit log has the same changes with their reasons."
      />
      {r.items.length ? (
        <Table head={['When', 'Who', 'What', 'Details']}>
          {r.items.map((x) => (
            <tr key={x.id}>
              <td className="px-5 py-2.5">{fmtDate(x.at)}</td>
              <td className="px-5 py-2.5">{x.by ?? 'A member'}</td>
              <td className="px-5 py-2.5">
                {x.action.replace(/^(panel_network|network)\./, '').replaceAll(/[._]/g, ' ')}
              </td>
              <td className="max-w-md break-words px-5 py-2.5 text-xs text-fg-3">
                {x.target ? `${x.target.type} ${x.target.id} ` : ''}
                {Object.keys(x.detail).length ? JSON.stringify(x.detail) : ''}
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <EmptyState title="Nothing yet" />
      )}
      {r.next ? (
        <p className="px-5 py-4">
          <Link className={btn.secondary} href={`/connect?tab=log&before=${encodeURIComponent(r.next)}`}>
            Older
          </Link>
        </p>
      ) : null}
    </Card>
  );
}
