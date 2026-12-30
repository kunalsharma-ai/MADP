import type { Metadata } from 'next';
import Link from 'next/link';
import {
  CONNECT_GUARD_KINDS,
  CONNECT_JOB_LISTS,
  type ConnectGuardKind,
  type ConnectTextGuardReport,
  type ConnectJobList,
  type ConnectJobSettings,
  type ConnectJobsPage,
  CpPostsQuery,
  type CpCommunity,
  type CpPostsPage,
  type CpSettings,
} from '@madp/contracts';
import type {
  ConnectAccountState,
  ConnectActiveCount,
  ConnectAnalytics,
  ConnectAuditPage,
  ConnectOverview,
  ConnectPeoplePage,
  ConnectProfileOptions,
  ConnectReportQueue,
  ConnectTitleCheck,
} from '@madp/contracts';
import { api, ApiError } from '@/lib/api';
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
import { CommunityPosts } from './community-posts';
import { JobAction, JobSettings } from './jobs';
import { PersonAction, ReportActions, ReportMedia } from './people-actions';
import { GuardForm } from './guard';
import { AttributeList, BadgeList, NetworkChoices, ProfileSwitches, TitleChecks } from './profiles';
import { AutoSwitch, ConnectionForm, PanelForm, RulesForm, RunButtons, SegmentCard } from './settings';

export const metadata: Metadata = { title: 'SampConnect' };

type View = ConnectOverview & { can: { manage: boolean; moderate: boolean } };
const TABS = [
  ['overview', 'Accounts'],
  ['numbers', 'Active accounts'],
  ['people', 'People'],
  ['panels', 'Panels'],
  ['profiles', 'Profiles'],
  ['posts', 'Community Posts'],
  ['jobs', 'Jobs'],
  ['safety', 'Links'],
  ['settings', 'Settings'],
  ['reports', 'Reports'],
  ['log', 'Log'],
] as const;
const STATE: Record<ConnectAccountState, { name: string; hint: string }> = {
  listed: { name: 'Listed', hint: 'In the Network; everything is open' },
  waiting: { name: 'Not joined yet', hint: 'Has an account, not shown to anyone' },
  left: { name: 'Said no', hint: 'Said no to the notice, or deactivated SampConnect' },
  teen: { name: 'Teens', hint: 'A parent said yes: games and the support team only' },
  guardian: { name: 'Teens waiting', hint: 'Waiting for a parent’s yes' },
  suspended: { name: 'Suspended', hint: 'By a moderator' },
  off: { name: 'Closed', hint: 'Not active on any panel that is on, or deleted by the member' },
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
    state?: string;
    community?: string;
    sort?: string;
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
        description="SampConnect in every member dashboard, run from here: accounts, switches, reports and the log. It has no other admin."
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
        ) : tab === 'profiles' ? (
          <Profiles canEdit={v.can.manage} />
        ) : tab === 'posts' ? (
          <Posts sp={sp} v={v} />
        ) : tab === 'jobs' ? (
          <Jobs sp={sp} canEdit={v.can.manage} canSee={v.can.moderate} />
        ) : tab === 'reports' ? (
          <Reports status={sp.status} />
        ) : tab === 'safety' ? (
          <Guard view={v} />
        ) : tab === 'numbers' ? (
          <Numbers />
        ) : (
          <Log before={sp.before} />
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
          title="Sections by member type"
          hint="Hide sections for a type. SampConnect only sees a neutral code, never the word patient or caregiver."
          action={
            <Link className={btn.secondary} href="/connect-access">
              Who may use it
            </Link>
          }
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

async function Profiles({ canEdit }: { canEdit: boolean }) {
  let options: ConnectProfileOptions;
  let checks: ConnectTitleCheck[] = [];
  try {
    [options, checks] = await Promise.all([
      api<ConnectProfileOptions>('/connect/profiles'),
      canEdit
        ? api<{ items: ConnectTitleCheck[] }>('/connect/profiles/checks').then((r) => r.items)
        : Promise.resolve([]),
    ]);
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    return (
      <Card>
        <EmptyState title="Profiles can’t be managed right now">{e.message}</EmptyState>
      </Card>
    );
  }
  return (
    <>
      {canEdit ? <TitleChecks items={checks} /> : null}
      <ProfileSwitches
        key={JSON.stringify([options.badgesOn, options.customBadges, options.verificationOn])}
        o={options}
        ro={!canEdit}
      />
      <NetworkChoices
        key={JSON.stringify([options.segments, options.peopleFilters])}
        o={options}
        ro={!canEdit}
      />
      <AttributeList items={options.attributes} ro={!canEdit} />
      <BadgeList items={options.badges} ro={!canEdit} />
    </>
  );
}

const JOB_LISTS = Object.entries(CONNECT_JOB_LISTS) as [ConnectJobList, string][];
async function Posts({ sp, v }: { sp: Record<string, string | undefined>; v: View }) {
  const asked = CpPostsQuery.safeParse(
    Object.fromEntries(['state', 'community', 'q', 'sort', 'page'].map((k) => [k, sp[k] || undefined])),
  );
  const q = asked.success ? asked.data : CpPostsQuery.parse({});
  const query = Object.entries(q).filter(([, x]) => x !== undefined && x !== '');
  let page: CpPostsPage;
  let communities: CpCommunity[];
  let settings: CpSettings;
  try {
    [page, communities, settings] = await Promise.all([
      api<CpPostsPage>(
        `/connect/community-posts?${new URLSearchParams(query.map(([k, x]) => [k, String(x)]))}`,
      ),
      api<CpCommunity[]>('/connect/community-posts/communities'),
      api<CpSettings>('/connect/community-posts/settings'),
    ]);
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    return (
      <Card>
        <EmptyState title="Community Posts can’t be managed right now">{e.message}</EmptyState>
      </Card>
    );
  }
  return (
    <CommunityPosts
      page={page}
      communities={communities}
      settings={settings}
      segments={v.segments.map(({ key, label }) => ({ key, label }))}
      view={{ ...q, community: q.community ?? '' }}
      ro={!v.can.manage}
    />
  );
}

async function Jobs({
  sp,
  canEdit,
  canSee,
}: {
  sp: { status?: string; q?: string; page?: string };
  canEdit: boolean;
  canSee: boolean;
}) {
  const status = JOB_LISTS.find(([k]) => k === sp.status)?.[0] ?? 'open';
  const q = (sp.q ?? '').trim().slice(0, 80);
  const page = Math.max(1, Math.min(500, Number(sp.page) || 1));
  let settings: ConnectJobSettings;
  let r: ConnectJobsPage | null;
  try {
    [settings, r] = await Promise.all([
      api<ConnectJobSettings>('/connect/jobs/settings'),
      canSee
        ? api<ConnectJobsPage>(`/connect/jobs?${new URLSearchParams({ status, q, page: String(page) })}`)
        : null,
    ]);
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    return (
      <Card>
        <EmptyState title="Jobs can’t be managed right now">{e.message}</EmptyState>
      </Card>
    );
  }
  return (
    <>
      <JobSettings key={JSON.stringify(settings)} s={settings} ro={!canEdit} />
      {r ? (
        <Card>
          <CardHeader
            title="Jobs"
            hint="Who applied and their CVs are only for the person who posted the job. MADP never gets them."
          />
          <div className="flex flex-wrap items-center gap-2 px-5 py-4">
            {JOB_LISTS.map(([k, name]) => (
              <Link
                key={k}
                className={pill(k === status)}
                href={`/connect?${new URLSearchParams({ tab: 'jobs', status: k, ...(q ? { q } : {}) })}`}
              >
                {name} <span className="ml-1 opacity-70">{fmt(r.counts[k])}</span>
              </Link>
            ))}
            <form className="ml-auto flex gap-2">
              <input type="hidden" name="tab" value="jobs" />
              <input type="hidden" name="status" value={status} />
              <input
                name="q"
                defaultValue={q}
                className={`${input} w-64 py-1.5`}
                placeholder="Title or company"
                aria-label="Search jobs"
              />
              <button className={btn.secondary}>Search</button>
            </form>
          </div>
          {r.items.length ? (
            <Table head={['Job', 'Posted by', 'Posted', 'Last date', 'Applied', 'Comments', 'Reports', '']}>
              {r.items.map((j) => (
                <tr key={j.jobId}>
                  <td className="px-5 py-2.5">
                    <p className="text-[13.5px] font-medium">{j.title}</p>
                    <p className="text-xs text-fg-3">{[j.company, j.place].filter(Boolean).join(' · ')}</p>
                    {j.removedReason ? <p className="text-xs text-danger">{j.removedReason}</p> : null}
                  </td>
                  <td className="px-5 py-2.5">{j.postedBy}</td>
                  <td className="whitespace-nowrap px-5 py-2.5">{fmtDate(j.postedAt)}</td>
                  <td className="whitespace-nowrap px-5 py-2.5">{j.deadline.slice(0, 10)}</td>
                  {[j.applications, j.comments].map((n, i) => (
                    <td key={i} className="num px-5 py-2.5">
                      {fmt(n)}
                    </td>
                  ))}
                  <td className="num px-5 py-2.5">
                    {j.reports ? <Badge tone="danger">{fmt(j.reports)}</Badge> : '0'}
                  </td>
                  <td className="whitespace-nowrap px-5 py-2.5">
                    <JobAction job={j} />
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <EmptyState title={q ? 'No job found' : 'No jobs here'} />
          )}
          <Pager
            total={r.total}
            page={page}
            size={25}
            path="/connect"
            params={{ tab: 'jobs', status, q: q || undefined }}
          />
        </Card>
      ) : null}
    </>
  );
}

const TARGET: Record<string, string> = { job: 'a job', job_comment: 'a comment on a job' };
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
        title="Reports and checks"
        hint="What people reported, and photos, videos and words SampConnect held back by itself. Nobody sees a held status until you decide. Suspending closes SampConnect for that person at once; their panel account stays."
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
                {x.automatic ? <Badge tone="accent">held by itself</Badge> : null}
                {x.removedBefore ? (
                  <Badge tone="danger">{fmt(x.removedBefore)} taken down before</Badge>
                ) : null}
                <span className="text-xs font-normal text-fg-3">
                  {TARGET[x.targetType] ?? x.targetType}
                  {x.automatic
                    ? ''
                    : ` · reported by ${x.reporter?.displayName ?? 'someone who left'}`} ·{' '}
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
              {x.media ? (
                <ReportMedia id={x.reportId} status={picked} video={x.media.mimeType.startsWith('video/')} />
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

const KINDS = Object.entries(CONNECT_GUARD_KINDS) as [ConnectGuardKind, string][];

/** What members can't send each other, and who keeps trying (SampConnect: docs/safety.md). */
async function Guard({ view }: { view: View }) {
  const g = view.rules?.textGuard;
  if (!g)
    return (
      <Card>
        <EmptyState
          title={
            view.rules ? 'This needs the new SampConnect' : 'SampConnect is not connected or does not answer'
          }
        >
          {view.rules
            ? 'Update SampConnect to its newest build, then the switch and the list appear here by themselves.'
            : 'Check the connection in Settings.'}
        </EmptyState>
      </Card>
    );
  const r = await api<ConnectTextGuardReport>('/connect/text-guard');
  return (
    <>
      <GuardForm key={JSON.stringify(g)} view={g} ro={!view.can.manage} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <Card>
          <CardHeader
            title={`Stopped in the last ${r.days} days: ${fmt(r.total)}`}
            hint="Counted only. What somebody wrote is never kept."
          />
          <dl className="grid gap-y-2 px-5 py-4 text-[13px]">
            {KINDS.map(([k, name]) => (
              <div key={k} className="flex justify-between gap-3 border-b border-border pb-1.5">
                <dt className="text-fg-2">{name}</dt>
                <dd className="num font-semibold">{fmt(r.byKind[k] ?? 0)}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card>
          <CardHeader
            title="Who was stopped most often"
            hint="Once or twice is usually a mistake. Many times is worth a look: open the person to suspend them."
          />
          {r.people.length ? (
            <Table head={['Person', 'Times', 'What', 'Last']}>
              {r.people.map((p, i) => (
                <tr key={p.personId ?? i}>
                  <td className="px-5 py-2.5 font-medium">
                    {p.personId ? (
                      <Link
                        className="text-accent hover:underline"
                        href={`/connect?tab=people&q=${encodeURIComponent(p.name)}`}
                      >
                        {p.name}
                      </Link>
                    ) : (
                      p.name
                    )}
                  </td>
                  <td className="num px-5 py-2.5">{fmt(p.count)}</td>
                  <td className="px-5 py-2.5 min-w-52 text-[12.5px] text-fg-2">
                    {KINDS.filter(([k]) => p.byKind[k])
                      .map(([k, name]) => `${name} ${fmt(p.byKind[k] ?? 0)}`)
                      .join(', ')}
                  </td>
                  <td className="px-5 py-2.5 whitespace-nowrap">{fmtDate(p.lastAt)}</td>
                </tr>
              ))}
            </Table>
          ) : (
            <EmptyState title="Nobody yet">When a member is stopped, they appear here.</EmptyState>
          )}
        </Card>
      </div>
    </>
  );
}

const share = (n: number, of: number) =>
  of ? `${Math.round((n / of) * 100)}% of ${fmt(of)}` : 'No account yet';
const TIMES = [
  ['day', 'last 24 hours'],
  ['week', 'last 7 days'],
  ['month', 'last 30 days'],
] as const;

async function Numbers() {
  const a = await api<ConnectAnalytics>('/connect/analytics');
  const sum = (k: 'opened' | 'connections' | 'messages') => a.days.reduce((n, d) => n + d[k], 0);
  const x = a.activity;
  const rows: [string, ConnectActiveCount][] = x
    ? x.panels.map((p): [string, ConnectActiveCount] => [p.name, p])
    : [];
  return (
    <>
      {x ? (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Stat label="Accounts" value={fmt(x.all.accounts)} hint={`${fmt(x.never)} never opened it`} />
            {TIMES.map(([k, name]) => (
              <Stat
                key={k}
                label={`Active, ${name}`}
                value={fmt(x.all[k])}
                tone={k === 'day' ? 'teal' : 'accent'}
                hint={share(x.all[k], x.all.accounts)}
              />
            ))}
          </div>
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Card>
              <CardHeader
                title="Active by panel"
                hint={`Active: opened or used SampConnect in that time. Someone on two panels counts in both, and once in the total. Counted ${fmtDate(x.at)}.`}
              />
              <Table head={['', 'Accounts', '24 hours', '7 days', '30 days']}>
                {rows.map(([name, c]) => (
                  <tr key={name}>
                    <td className="px-5 py-2.5 font-medium">{name}</td>
                    {[c.accounts, c.day, c.week, c.month].map((n, i) => (
                      <td key={i} className="num px-5 py-2.5">
                        {fmt(n)}
                      </td>
                    ))}
                  </tr>
                ))}
              </Table>
            </Card>
            <Card>
              <CardHeader
                title="Where the accounts stand"
                hint="Panel accounts are not touched by any of these"
              />
              <dl className="grid gap-y-2 px-5 py-4 text-[13px]">
                {(
                  [
                    ['Listed in the Network', x.states.listed],
                    ['Not joined yet', x.states.waiting],
                    ['Said no or deactivated', x.states.left],
                    ['Suspended by the team', x.states.suspended],
                    ['Closed with the panel account', x.states.off],
                    ['Deleted by the member', x.deleted],
                  ] as const
                ).map(([name, n]) => (
                  <div key={name} className="flex justify-between gap-3 border-b border-border pb-1.5">
                    <dt className="text-fg-2">{name}</dt>
                    <dd className="num font-semibold">{fmt(n)}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          </div>
        </>
      ) : (
        <Card>
          <EmptyState title="Active accounts need the new SampConnect">
            Update SampConnect to its newest build, then the numbers appear here by themselves.
          </EmptyState>
        </Card>
      )}
      <Card>
        <CardHeader
          title={`Last ${a.days.length} days`}
          hint={`${fmt(sum('opened'))} visits, ${fmt(sum('connections'))} new connections, ${fmt(sum('messages'))} messages. In all ${fmt(a.totals.connections)} connections, ${fmt(a.totals.pendingRequests)} waiting requests and ${fmt(a.totals.messages)} messages. Counted only: MADP can’t read messages.`}
        />
        <Table head={['Day', 'People who opened it', 'New connections', 'Messages']}>
          {[...a.days].reverse().map((d) => (
            <tr key={d.day}>
              <td className="px-5 py-2">{d.day}</td>
              {[d.opened, d.connections, d.messages].map((n, i) => (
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
