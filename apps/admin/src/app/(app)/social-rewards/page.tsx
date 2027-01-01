import type { Metadata } from 'next';
import Link from 'next/link';
import type { SocialRewardDetail, SocialRewardItem, SocialRewardSettings } from '@madp/contracts';
import { api } from '@/lib/api';
import { withPanel } from '@/lib/panel';
import { panelName } from '@/lib/panel-names';
import { ACTIVITY, PLATFORM, STATUS } from '@/lib/social-rewards';
import { segmentName } from '@/lib/segment-names';
import { DownloadMenu } from '@/components/files';
import { PostLink } from '@/components/post-link';
import { SocialFollowShot } from '@/components/social-follow-shot';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Pager,
  Stat,
  Table,
  fmt,
  fmtDate,
  pill,
} from '@/components/ui';
import { CheckLink, RewardDecision } from './decision';
import { SocialRewardsEditor } from './editor';

export const metadata: Metadata = { title: 'Social rewards' };

interface Page {
  total: number;
  page: number;
  pageSize: number;
  counts: Record<string, number>;
  items: SocialRewardItem[];
}
const TABS = [
  ['waiting', 'Waiting'],
  ['approved', 'Approved'],
  ['credited', 'Credited'],
  ['resubmit', 'Being corrected'],
  ['rejected', 'Rejected'],
  ['all', 'All'],
  ['settings', 'Settings'],
] as const;
const LINK = {
  live: { text: 'Public', tone: 'teal' },
  gone: { text: 'Not found', tone: 'danger' },
  unknown: { text: 'Open it yourself', tone: 'neutral' },
} as const;
const OPEN = ['submitted', 'under_verification'];

export default async function SocialRewardsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; activity?: string; page?: string; id?: string }>;
}) {
  const sp = await searchParams;
  const tab = TABS.find(([k]) => k === sp.tab)?.[0] ?? 'waiting';
  const activity = sp.activity && Object.hasOwn(ACTIVITY, sp.activity) ? sp.activity : '';
  const page = Math.max(1, Math.min(10_000, Number(sp.page) || 1));
  const href = (o: { tab?: string; activity?: string; page?: number; id?: string }) => {
    const q = new URLSearchParams({ tab: o.tab ?? tab });
    const a = o.activity ?? activity;
    if (a) q.set('activity', a);
    if ((o.page ?? 1) > 1) q.set('page', String(o.page));
    if (o.id) q.set('id', o.id);
    return `/social-rewards?${q}`;
  };
  return (
    <>
      <PageHeader
        eyebrow="Panel"
        title="Social rewards"
        description="Members post about the panel and earn points. You set what counts and what it pays, check each post, and MADP credits the points once the waiting days are over."
      />
      {await withPanel(async (brand) => {
        const settings = await api<SocialRewardSettings & { canEdit: boolean }>(
          '/panel/social-rewards/settings',
        );
        const c = settings.counts;
        const tabs = (
          <div className="flex flex-wrap items-center gap-2">
            {TABS.map(([k, l]) => (
              <Link key={k} href={href({ tab: k, page: 1 })} className={pill(k === tab)}>
                {l}
                {k !== 'all' && k !== 'settings' ? (
                  <span className="ml-1 opacity-70">
                    {fmt(k === 'waiting' ? c.submitted + c.under_verification : c[k])}
                  </span>
                ) : null}
              </Link>
            ))}
          </div>
        );
        const top = (
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Stat
              label="Section on the panel"
              value={settings.live ? 'Live' : 'Off'}
              tone={settings.live ? 'teal' : undefined}
              hint={
                settings.live
                  ? 'Members can send posts'
                  : 'Members see nothing yet. Switch it on in Settings.'
              }
            />
            <Stat label="Waiting for a check" value={fmt(c.submitted + c.under_verification)} tone="accent" />
            <Stat
              label="Points approved, not out yet"
              value={fmt(settings.points.waiting)}
              hint={`Go out ${settings.waitDays} days after the member sent the post`}
            />
            <Stat
              label="Points credited"
              value={fmt(settings.points.credited)}
              tone="teal"
              hint={`${fmt(c.credited)} submissions, each with its own transaction id`}
            />
          </div>
        );
        if (tab === 'settings')
          return (
            <div className="flex flex-col gap-5">
              {top}
              {tabs}
              <SocialRewardsEditor
                key={`${brand}:${settings.updatedAt ?? ''}`}
                brand={brand}
                view={settings}
              />
            </div>
          );
        const q = new URLSearchParams({ status: tab, page: String(page), limit: '50' });
        if (activity) q.set('activity', activity);
        const [r, d] = await Promise.all([
          api<Page>(`/panel/social-rewards?${q}`),
          sp.id && /^[a-f0-9]{24}$/i.test(sp.id)
            ? api<SocialRewardDetail & { canDecide: boolean }>(`/panel/social-rewards/${sp.id}`)
            : null,
        ]);
        return (
          <div className="flex flex-col gap-5">
            {top}
            {tabs}
            <div className="flex flex-wrap items-center gap-2">
              <Link href={href({ activity: '', page: 1 })} className={pill(!activity)}>
                Every activity
              </Link>
              {Object.entries(ACTIVITY).map(([k, a]) => (
                <Link key={k} href={href({ activity: k, page: 1 })} className={pill(k === activity)}>
                  {a.name}
                </Link>
              ))}
            </div>
            {d ? <Detail d={d} brand={brand} back={href({ page })} /> : null}
            <Card>
              <CardHeader
                title={`${fmt(r.total)} ${r.total === 1 ? 'submission' : 'submissions'}`}
                hint={`${brand.toUpperCase()} · newest first`}
                action={
                  <DownloadMenu
                    screen="social_rewards"
                    title="Social rewards"
                    subtitle={`Showing: ${TABS.find(([k]) => k === tab)![1]}`}
                    columns={[
                      { key: 'member', label: 'Member' },
                      { key: 'activity', label: 'Activity' },
                      { key: 'platform', label: 'Platform' },
                      { key: 'url', label: 'Link' },
                      { key: 'points', label: 'Points', type: 'number' },
                      { key: 'status', label: 'Status' },
                      { key: 'sent', label: 'Sent', type: 'date' },
                      { key: 'credited', label: 'Credited', type: 'date' },
                      { key: 'tx', label: 'Transaction id' },
                    ]}
                    rows={r.items.map((x) => ({
                      member: x.member.name,
                      activity: ACTIVITY[x.activity].name,
                      platform: PLATFORM[x.platform],
                      url: x.url,
                      points: x.finalPoints ?? x.points,
                      status: STATUS[x.status].name,
                      sent: x.submittedAt,
                      credited: x.creditedAt,
                      tx: x.transactionId ?? '',
                    }))}
                  />
                }
              />
              {r.items.length === 0 ? (
                <EmptyState title={tab === 'waiting' ? 'Nothing is waiting' : 'Nothing here'}>
                  {tab === 'waiting' && !settings.live
                    ? 'The section is off, so members can’t send anything yet.'
                    : null}
                </EmptyState>
              ) : (
                <Table
                  name="social rewards"
                  total={r.total}
                  head={['Member', 'Activity', 'Proof', 'Points', 'Sent', 'Status']}
                >
                  {r.items.map((x) => (
                    <tr key={x.id} className={x.id === d?.id ? 'bg-accent-soft/40' : undefined}>
                      <td className="px-5 py-2.5">
                        <Link
                          className="font-medium text-accent hover:underline"
                          href={href({ page, id: x.id })}
                        >
                          {x.member.name}
                        </Link>
                        <p className="text-[11px] text-fg-3">{segmentName(x.member.segment)}</p>
                      </td>
                      <td className="px-5 py-2.5 text-[12.5px]">
                        {ACTIVITY[x.activity].name}
                        <p className="text-[11px] text-fg-3">{PLATFORM[x.platform]}</p>
                      </td>
                      <td className="px-5 py-2.5 text-[12px]">
                        <div className="flex items-center gap-2">
                          {x.hasScreenshot ? (
                            <SocialFollowShot
                              screen="social-rewards"
                              id={x.id}
                              brand={brand}
                              alt={`Screenshot from ${x.member.name}`}
                              thumb
                            />
                          ) : null}
                          {x.url ? (
                            <div className="flex flex-col items-start gap-1">
                              <PostLink url={x.url} />
                              {x.link ? (
                                <Badge tone={LINK[x.link.state].tone}>{LINK[x.link.state].text}</Badge>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </td>
                      <td className="num px-5 py-2.5">{fmt(x.finalPoints ?? x.points)}</td>
                      <td className="px-5 py-2.5 text-[12px] text-fg-2">{fmtDate(x.submittedAt)}</td>
                      <td className="px-5 py-2.5">
                        <Badge tone={STATUS[x.status].tone}>{STATUS[x.status].name}</Badge>
                        {x.finalCheck ? <p className="text-[11px] text-accent">Final check</p> : null}
                        {x.awaiting ? <p className="text-[11px] text-accent">needs a second admin</p> : null}
                        {x.problem ? <p className="text-[11px] text-danger">points not out yet</p> : null}
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
              <Pager
                total={r.total}
                page={r.page}
                size={r.pageSize || 50}
                path="/social-rewards"
                params={Object.fromEntries(new URLSearchParams(href({ page: 1 }).split('?')[1]))}
              />
            </Card>
          </div>
        );
      })}
    </>
  );
}

const WARN = {
  link: 'The same post was also sent',
  screenshot: 'The same screenshot was also sent',
  account: 'The same account name was also sent',
};

function Detail({
  d,
  brand,
  back,
}: {
  d: SocialRewardDetail & { canDecide: boolean };
  brand: string;
  back: string;
}) {
  const due = new Date(d.dueAt) <= new Date();
  const line = (label: string, value: React.ReactNode) => (
    <div>
      <dt className="text-[11px] uppercase tracking-wide text-fg-3">{label}</dt>
      <dd className="break-words">{value}</dd>
    </div>
  );
  return (
    <Card>
      <CardHeader
        title={`${d.member.name}: ${ACTIVITY[d.activity].name} on ${PLATFORM[d.platform]}`}
        hint={`${segmentName(d.member.segment)} · ${d.member.email || 'no e-mail'} · ${fmt(d.memberCounts.credited ?? 0)} credited and ${fmt(d.memberCounts.rejected ?? 0)} rejected before`}
        action={
          <Link className="text-[12.5px] text-fg-3 hover:text-fg" href={back}>
            Close
          </Link>
        }
      />
      <div className="grid gap-5 p-5 text-[13px] md:grid-cols-2">
        <div className="flex flex-col gap-4">
          {d.finalCheck ? (
            <p className="rounded-xl bg-accent-soft px-3 py-2">
              Final check: the waiting days are over. Please look once more that the post is still public,
              then approve to pay at once.
            </p>
          ) : null}
          {d.matches.map((m) => (
            <p key={`${m.panel}${m.id}`} className="rounded-xl bg-warn-soft px-3 py-2">
              {WARN[m.kind]} {m.sameMember ? 'by this member' : 'by another member'} on {panelName(m.panel)} (
              {m.status.replace(/_/g, ' ')}, {fmtDate(m.submittedAt)}).
            </p>
          ))}
          {d.problem ? (
            <p className="rounded-xl bg-danger-soft px-3 py-2">
              The points could not go out: {d.problem}. MADP tries again every hour.
            </p>
          ) : null}
          <dl className="grid grid-cols-2 gap-3">
            {line('Status', <Badge tone={STATUS[d.status].tone}>{STATUS[d.status].name}</Badge>)}
            {line(
              'Points',
              d.finalPoints ? `${fmt(d.finalPoints)} (offered ${fmt(d.points)})` : `${fmt(d.points)} offered`,
            )}
            {line('Sent', fmtDate(d.submittedAt))}
            {line('Must stay public until', fmtDate(d.keepUntil))}
            {line('Points from', fmtDate(d.dueAt))}
            {d.creditedAt ? line('Credited', fmtDate(d.creditedAt)) : null}
            {d.handle ? line('Account name', d.handle) : null}
            {d.transactionId
              ? line('Transaction id', <span className="font-mono text-[12px]">{d.transactionId}</span>)
              : null}
          </dl>
          {d.comment ? line('Member’s comment', `“${d.comment}”`) : null}
          {d.reason ? line('Last reason', `“${d.reason}”`) : null}
          {d.awaiting ? (
            <p className="text-accent">
              {fmt(d.awaiting.points)} points wait for a second admin since {fmtDate(d.awaiting.at)}: “
              {d.awaiting.reason}”
            </p>
          ) : null}
          {OPEN.includes(d.status) && d.canDecide ? (
            <RewardDecision
              id={d.id}
              points={d.points}
              fourEyesAt={d.fourEyesAt}
              awaitingPoints={d.awaiting?.points ?? null}
              due={due}
            />
          ) : null}
          <Link className="text-accent hover:underline" href={`/members/${d.member.id}`}>
            Open the member
          </Link>
        </div>
        <div className="flex flex-col gap-4">
          {d.url ? (
            <div>
              <p className="text-[11px] uppercase tracking-wide text-fg-3">Link</p>
              <PostLink url={d.url} full />
              <div className="mt-1 flex items-center gap-2">
                {d.link ? (
                  <span className="text-[12px] text-fg-3">
                    <Badge tone={LINK[d.link.state].tone}>{LINK[d.link.state].text}</Badge> checked{' '}
                    {fmtDate(d.link.checkedAt)}
                  </span>
                ) : null}
                <CheckLink id={d.id} />
              </div>
            </div>
          ) : null}
          <div>
            <p className="text-[11px] uppercase tracking-wide text-fg-3">Screenshot</p>
            {d.shotState === 'ok' ? (
              <SocialFollowShot
                screen="social-rewards"
                id={d.id}
                brand={brand}
                alt={`Screenshot from ${d.member.name}`}
              />
            ) : (
              <p className="text-fg-3">{d.shotNote}</p>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
