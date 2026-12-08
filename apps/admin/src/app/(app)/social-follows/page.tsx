import type { Metadata } from 'next';
import Link from 'next/link';
import type { SocialFollowDetail, SocialFollowItem } from '@madp/contracts';
import { api } from '@/lib/api';
import { withPanel } from '@/lib/panel';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Stat,
  pill,
  Table,
  fmt,
  fmtDate,
} from '@/components/ui';
import { Donut3D } from '@/components/dashboard/charts-kit';
import { SocialFollowDecision, SocialFollowRefresh } from '@/components/social-follow-decision';
import { DownloadMenu } from '@/components/files';
import { SocialFollowShot } from '@/components/social-follow-shot';

export const metadata: Metadata = { title: 'Social follows' };

interface Page {
  total: number;
  page: number;
  pageSize: number;
  counts: Record<string, number>;
  platforms: string[];
  items: SocialFollowItem[];
  fourEyesAt: number;
}
const TABS = [
  ['pending', 'Waiting'],
  ['approved', 'Approved'],
  ['rejected', 'Rejected'],
  ['all', 'All'],
] as const;
const tone = (s: string) => (s === 'approved' ? 'teal' : s === 'rejected' ? 'danger' : 'accent');
const label = (s: string) => (s === 'pending' ? 'waiting' : s);
const PLATFORM = /^[a-z0-9 ._-]{1,40}$/;
const title = (p: string) =>
  p === 'twitter' || p === 'x' ? 'X (Twitter)' : p.charAt(0).toUpperCase() + p.slice(1);

export default async function SocialFollowsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; platform?: string; page?: string; id?: string }>;
}) {
  const sp = await searchParams;
  const status = TABS.some(([k]) => k === sp.status) ? (sp.status as string) : 'pending';
  const platform = sp.platform && PLATFORM.test(sp.platform.toLowerCase()) ? sp.platform.toLowerCase() : '';
  const page = Math.max(1, Math.min(10_000, Number(sp.page) || 1));
  const href = (o: { status?: string; platform?: string; page?: number; id?: string }) => {
    const q = new URLSearchParams();
    q.set('status', o.status ?? status);
    const pl = o.platform ?? platform;
    if (pl) q.set('platform', pl);
    if ((o.page ?? 1) > 1) q.set('page', String(o.page));
    if (o.id) q.set('id', o.id);
    return `/social-follows?${q}`;
  };
  return (
    <>
      <PageHeader
        eyebrow="Panel"
        title="Social follows"
        description="Members who say they follow the panel on social media, with their username and a screenshot. Check the screenshot (click it to open it full size), then approve (the page’s points are added once on the panel) or reject, each with a reason. Approved is final; a rejected member can send it again. Nothing is e-mailed, and every look and decision is in the audit log."
      />
      {await withPanel(async (brand) => {
        const q = new URLSearchParams({ status, page: String(page), limit: '50' });
        if (platform) q.set('platform', platform);
        const r = await api<Page>(`/panel/social-follows?${q}`);
        const detail =
          sp.id && /^[a-f0-9]{24}$/i.test(sp.id)
            ? await api<SocialFollowDetail>(`/panel/social-follows/${sp.id}`)
            : null;
        const pages = Math.max(1, Math.ceil(r.total / (r.pageSize || 50)));
        const decided = (r.counts.approved ?? 0) + (r.counts.rejected ?? 0);
        return (
          <div className="flex flex-col gap-5">
            <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
              <div className="grid grid-cols-2 gap-3">
                <Stat label="Waiting for a check" value={fmt(r.counts.pending ?? 0)} tone="accent" />
                <Stat label="Approved follows" value={fmt(r.counts.approved ?? 0)} tone="teal" />
                <Stat label="Rejected" value={fmt(r.counts.rejected ?? 0)} />
                <Stat
                  label="Approved share"
                  value={decided ? `${Math.round(((r.counts.approved ?? 0) / decided) * 100)}%` : '—'}
                  hint={`Of the requests already decided. A second admin approves from ${fmt(r.fourEyesAt)} points.`}
                />
              </div>
              <Card>
                <CardHeader title="Requests by result" action={<SocialFollowRefresh />} />
                <div className="px-5 py-4">
                  <Donut3D
                    label="Social follow requests by result"
                    centre="requests"
                    rows={[
                      { label: 'Waiting', value: r.counts.pending ?? 0 },
                      { label: 'Approved', value: r.counts.approved ?? 0 },
                      { label: 'Rejected', value: r.counts.rejected ?? 0 },
                    ].filter((x) => x.value > 0)}
                  />
                </div>
              </Card>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {TABS.map(([k, l]) => (
                <Link key={k} href={href({ status: k, page: 1 })} className={pill(k === status)}>
                  {l}
                  {k !== 'all' ? <span className="ml-1 opacity-70">{r.counts[k] ?? 0}</span> : null}
                </Link>
              ))}
              {r.platforms.length ? <span className="mx-1 h-5 w-px bg-border" aria-hidden /> : null}
              {r.platforms.length ? (
                <Link href={href({ platform: '', page: 1 })} className={pill(!platform)}>
                  Every platform
                </Link>
              ) : null}
              {r.platforms.map((p) => (
                <Link key={p} href={href({ platform: p, page: 1 })} className={pill(p === platform)}>
                  {title(p)}
                </Link>
              ))}
            </div>
            {detail ? (
              <Card>
                <CardHeader
                  title={`${detail.member.name}: ${title(detail.platform)} ${detail.handle}`}
                  hint={`Sent ${fmtDate(detail.createdAt)} · ${detail.points} points · ${detail.member.email || 'no e-mail'}`}
                  action={
                    <Link className="text-[12.5px] text-fg-3 hover:text-fg" href={href({ page })}>
                      Close
                    </Link>
                  }
                />
                <div className="grid gap-4 px-5 pb-5 text-[13px] md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                  <div className="flex flex-col gap-2">
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-fg-3">
                        Handle the member follows with
                      </p>
                      <p className="break-all font-mono text-[12.5px]">{detail.handle || '—'}</p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-fg-3">Status</p>
                      <Badge tone={tone(detail.status)}>{label(detail.status)}</Badge>
                      {detail.reason ? <p className="mt-1 text-fg-2">“{detail.reason}”</p> : null}
                      {detail.decidedAt ? (
                        <p className="text-fg-3">
                          {fmtDate(detail.decidedAt)} ·{' '}
                          {detail.decidedBy?.startsWith('madp:')
                            ? 'in MADP'
                            : detail.decidedBy
                              ? 'on the panel'
                              : ''}
                        </p>
                      ) : null}
                      {detail.awaiting ? (
                        <p className="mt-1 text-accent">
                          Waiting for a second admin since {fmtDate(detail.awaiting.at)}: “
                          {detail.awaiting.reason}”
                        </p>
                      ) : null}
                    </div>
                    <Link className="text-accent hover:underline" href={`/members/${detail.member.id}`}>
                      Open the member
                    </Link>
                    {detail.status !== 'approved' ? (
                      <div className="border-t border-border pt-3">
                        <SocialFollowDecision
                          id={detail.id}
                          points={detail.points}
                          waitingOnOther={Boolean(detail.awaiting)}
                        />
                      </div>
                    ) : null}
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-fg-3">Screenshot</p>
                    {detail.shotState === 'ok' ? (
                      <>
                        <SocialFollowShot
                          id={detail.id}
                          brand={brand}
                          alt={`Screenshot ${detail.member.name} sent for ${title(detail.platform)}`}
                        />
                        <a
                          className="mt-1 inline-block text-[12.5px] text-accent hover:underline"
                          href={`/social-follows/${detail.id}/screenshot?brand=${brand}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Open full size ({Math.max(1, Math.round(detail.screenshot.bytes / 1024))} KB)
                        </a>
                      </>
                    ) : (
                      <p className="text-fg-3">{detail.screenshot.note}</p>
                    )}
                  </div>
                </div>
              </Card>
            ) : null}
            <Card>
              <CardHeader
                title={`${fmt(r.total)} ${status === 'all' ? 'requests' : TABS.find(([k]) => k === status)![1].toLowerCase()}${platform ? ` on ${title(platform)}` : ''}`}
                hint={`${brand.toUpperCase()} · newest first · page ${r.page} of ${pages}`}
                action={
                  <DownloadMenu
                    screen="social_follows"
                    title="Social follows"
                    subtitle={`Showing: ${TABS.find(([k]) => k === status)?.[1] ?? status}${platform ? `, ${title(platform)}` : ''}`}
                    columns={[
                      { key: 'name', label: 'Member' },
                      { key: 'platform', label: 'Platform' },
                      { key: 'handle', label: 'Handle' },
                      { key: 'points', label: 'Points', type: 'number' },
                      { key: 'status', label: 'Status' },
                      { key: 'asked', label: 'Sent', type: 'date' },
                      { key: 'decided', label: 'Decided', type: 'date' },
                      { key: 'reason', label: 'Reason' },
                    ]}
                    rows={r.items.map((x) => ({
                      name: x.member.name,
                      platform: title(x.platform),
                      handle: x.handle,
                      points: x.points,
                      status: label(x.status),
                      asked: x.createdAt,
                      decided: x.decidedAt,
                      reason: x.reason,
                    }))}
                  />
                }
              />
              {r.items.length === 0 ? (
                <EmptyState title={status === 'pending' ? 'No one is waiting' : 'Nothing here'}>
                  {status === 'pending'
                    ? 'When a member sends a follow with a screenshot on the panel’s site, it shows up here.'
                    : null}
                </EmptyState>
              ) : (
                <Table head={['Screenshot', 'Member', 'Follow', 'Sent', 'Status', '']}>
                  {r.items.map((x) => (
                    <tr key={x.id}>
                      <td className="px-5 py-2.5">
                        {x.hasScreenshot ? (
                          <SocialFollowShot
                            id={x.id}
                            brand={brand}
                            alt={`Screenshot ${x.member.name} sent for ${title(x.platform)}`}
                            thumb
                          />
                        ) : (
                          <p className="text-[11.5px] text-fg-3">none sent</p>
                        )}
                      </td>
                      <td className="px-5 py-2.5">
                        <Link className="text-accent hover:underline" href={href({ page, id: x.id })}>
                          {x.member.name}
                        </Link>
                        <p className="text-[11px] text-fg-3">{x.member.email || '—'}</p>
                      </td>
                      <td className="px-5 py-2.5 text-[12px]">
                        <p>
                          {title(x.platform)} · <span className="text-fg-2">+{x.points}</span>
                        </p>
                        <p className="truncate font-mono text-fg-2" style={{ maxWidth: '16rem' }}>
                          {x.handle}
                        </p>
                      </td>
                      <td className="px-5 py-2.5 text-[12px] text-fg-2">{fmtDate(x.createdAt)}</td>
                      <td className="px-5 py-2.5">
                        <Badge tone={tone(x.status)}>{label(x.status)}</Badge>
                        {x.awaiting ? <p className="text-[11px] text-accent">needs a second admin</p> : null}
                      </td>
                      <td className="px-5 py-2.5">
                        {x.status !== 'approved' ? (
                          <SocialFollowDecision
                            id={x.id}
                            points={x.points}
                            waitingOnOther={Boolean(x.awaiting)}
                          />
                        ) : x.reason ? (
                          <span className="text-[12px] text-fg-3">“{x.reason}”</span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
              {pages > 1 ? (
                <div className="flex items-center justify-between border-t border-border px-5 py-3 text-[12.5px]">
                  {r.page > 1 ? (
                    <Link className="text-accent hover:underline" href={href({ page: r.page - 1 })}>
                      ← Previous page
                    </Link>
                  ) : (
                    <span />
                  )}
                  {r.page < pages ? (
                    <Link className="text-accent hover:underline" href={href({ page: r.page + 1 })}>
                      Next page →
                    </Link>
                  ) : null}
                </div>
              ) : null}
            </Card>
          </div>
        );
      })}
    </>
  );
}
