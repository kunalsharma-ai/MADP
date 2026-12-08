import type { Metadata } from 'next';
import Link from 'next/link';
import type { RatingItem, RatingPage } from '@madp/contracts';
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
import { RatingDecision } from '@/components/rating-decision';
import { Stars } from '@/components/rating-stars';
import { DownloadMenu } from '@/components/files';

export const metadata: Metadata = { title: 'Ratings' };

const TABS = [
  ['pending', 'Waiting'],
  ['approved', 'Approved'],
  ['rejected', 'Rejected'],
  ['all', 'All'],
] as const;
const tone = (s: string) => (s === 'approved' ? 'teal' : s === 'rejected' ? 'danger' : 'accent');
const label = (s: string) => (s === 'pending' ? 'waiting' : s === 'approved' ? 'on the site' : s);

export default async function RatingsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; rating?: string; page?: string; id?: string }>;
}) {
  const sp = await searchParams;
  const status = TABS.some(([k]) => k === sp.status) ? (sp.status as string) : 'pending';
  const stars = /^[1-5]$/.test(sp.rating ?? '') ? Number(sp.rating) : 0;
  const page = Math.max(1, Math.min(10_000, Number(sp.page) || 1));
  const href = (o: { status?: string; rating?: number; page?: number; id?: string }) => {
    const q = new URLSearchParams();
    q.set('status', o.status ?? status);
    const st = o.rating ?? stars;
    if (st) q.set('rating', String(st));
    if ((o.page ?? 1) > 1) q.set('page', String(o.page));
    if (o.id) q.set('id', o.id);
    return `/ratings?${q}`;
  };
  return (
    <>
      <PageHeader
        eyebrow="Panel"
        title="Ratings"
        description="Ratings members give the panel from the About section of its site: 1 to 5 stars and a few words. A rating shows on the site only after it is approved here. Approve or reject each with a reason; an approved rating can be taken down later. No points move, nothing is e-mailed, and every look and decision is in the audit log."
      />
      {await withPanel(async (brand) => {
        const q = new URLSearchParams({ status, page: String(page), limit: '50' });
        if (stars) q.set('rating', String(stars));
        const r = await api<RatingPage>(`/panel/ratings?${q}`);
        const detail: RatingItem | null =
          sp.id && /^[a-f0-9]{24}$/i.test(sp.id)
            ? (r.items.find((x) => x.id === sp.id) ?? (await api<RatingItem>(`/panel/ratings/${sp.id}`)))
            : null;
        const pages = Math.max(1, Math.ceil(r.total / (r.pageSize || 50)));
        const decided = (r.counts.approved ?? 0) + (r.counts.rejected ?? 0);
        const tabName = TABS.find(([k]) => k === status)![1];
        return (
          <div className="flex flex-col gap-5">
            <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
              <div className="grid grid-cols-2 gap-3">
                <Stat label="Waiting for a check" value={fmt(r.counts.pending ?? 0)} tone="accent" />
                <Stat label="On the site" value={fmt(r.counts.approved ?? 0)} tone="teal" />
                <Stat
                  label="Average on the site"
                  value={r.average != null ? `${r.average.toFixed(1)} ★` : '—'}
                  hint="Average stars of the approved ratings."
                />
                <Stat
                  label="Approved share"
                  value={decided ? `${Math.round(((r.counts.approved ?? 0) / decided) * 100)}%` : '—'}
                  hint={`Of ${fmt(decided)} ratings already decided. ${fmt(r.counts.rejected ?? 0)} rejected.`}
                />
              </div>
              <Card>
                <CardHeader title="Ratings by result" />
                <div className="px-5 py-4">
                  <Donut3D
                    label="Member ratings by result"
                    centre="ratings"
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
              <span className="mx-1 h-5 w-px bg-border" aria-hidden />
              <Link href={href({ rating: 0, page: 1 })} className={pill(!stars)}>
                Any stars
              </Link>
              {[5, 4, 3, 2, 1].map((n) => (
                <Link key={n} href={href({ rating: n, page: 1 })} className={pill(n === stars)}>
                  {n} ★
                </Link>
              ))}
            </div>
            {detail ? (
              <Card>
                <CardHeader
                  title={`${detail.member.name}: ${detail.rating} of 5 stars`}
                  hint={`Sent ${fmtDate(detail.createdAt)} · ${detail.member.email || 'no e-mail'}${detail.member.country ? ` · ${detail.member.country}` : ''}${detail.member.segment ? ` · ${detail.member.segment}` : ''}`}
                  action={
                    <Link className="text-[12.5px] text-fg-3 hover:text-fg" href={href({ page })}>
                      Close
                    </Link>
                  }
                />
                <div className="flex flex-col gap-3 px-5 pb-5 text-[13px]">
                  <Stars n={detail.rating} />
                  <p className="whitespace-pre-wrap break-words rounded-md border border-border bg-surface-2 px-3 py-2">
                    {detail.message || '—'}
                  </p>
                  <div>
                    <Badge tone={tone(detail.status)}>{label(detail.status)}</Badge>
                    {detail.reason ? <span className="ml-2 text-fg-2">“{detail.reason}”</span> : null}
                    {detail.decidedAt ? (
                      <span className="ml-2 text-fg-3">
                        {fmtDate(detail.decidedAt)}
                        {detail.decidedBy?.startsWith('madp:')
                          ? ' · in MADP'
                          : detail.decidedBy
                            ? ' · on the panel'
                            : ''}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-4 border-t border-border pt-3">
                    <RatingDecision id={detail.id} status={detail.status} />
                    <Link className="text-accent hover:underline" href={`/members/${detail.member.id}`}>
                      Open the member
                    </Link>
                  </div>
                </div>
              </Card>
            ) : null}
            <Card>
              <CardHeader
                title={`${fmt(r.total)} ${status === 'all' ? 'ratings' : tabName.toLowerCase()}${stars ? ` with ${stars} ★` : ''}`}
                hint={`${brand.toUpperCase()} · newest first · page ${r.page} of ${pages}`}
                action={
                  <DownloadMenu
                    screen="ratings"
                    title="Member ratings"
                    subtitle={`Showing: ${tabName}${stars ? `, ${stars} stars` : ''}`}
                    columns={[
                      { key: 'name', label: 'Member' },
                      { key: 'stars', label: 'Stars', type: 'number' },
                      { key: 'message', label: 'Words' },
                      { key: 'status', label: 'Status' },
                      { key: 'sent', label: 'Sent', type: 'date' },
                      { key: 'decided', label: 'Decided', type: 'date' },
                      { key: 'reason', label: 'Reason' },
                    ]}
                    rows={r.items.map((x) => ({
                      name: x.member.name,
                      stars: x.rating,
                      message: x.message,
                      status: label(x.status),
                      sent: x.createdAt,
                      decided: x.decidedAt,
                      reason: x.reason,
                    }))}
                  />
                }
              />
              {r.items.length === 0 ? (
                <EmptyState title={status === 'pending' ? 'No one is waiting' : 'Nothing here'}>
                  {status === 'pending'
                    ? 'When a member rates the panel from the About section of its site, the rating shows up here.'
                    : null}
                </EmptyState>
              ) : (
                <Table head={['Member', 'Rating', 'Sent', 'Status', '']}>
                  {r.items.map((x) => (
                    <tr key={x.id}>
                      <td className="px-5 py-2.5">
                        <Link className="text-accent hover:underline" href={href({ page, id: x.id })}>
                          {x.member.name}
                        </Link>
                        <p className="text-[11px] text-fg-3">
                          {x.member.email || '—'}
                          {x.member.country ? ` · ${x.member.country}` : ''}
                        </p>
                      </td>
                      <td className="px-5 py-2.5 text-[12.5px]">
                        <Stars n={x.rating} />
                        <p className="line-clamp-2 text-fg-2" style={{ maxWidth: '28rem' }}>
                          {x.message}
                        </p>
                      </td>
                      <td className="px-5 py-2.5 text-[12px] text-fg-2">{fmtDate(x.createdAt)}</td>
                      <td className="px-5 py-2.5">
                        <Badge tone={tone(x.status)}>{label(x.status)}</Badge>
                        {x.reason ? (
                          <p className="truncate text-[11px] text-fg-3" style={{ maxWidth: '12rem' }}>
                            “{x.reason}”
                          </p>
                        ) : null}
                      </td>
                      <td className="px-5 py-2.5">
                        <RatingDecision id={x.id} status={x.status} />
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
