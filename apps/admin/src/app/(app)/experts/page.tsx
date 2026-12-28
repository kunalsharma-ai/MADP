import type { Metadata } from 'next';
import Link from 'next/link';
import { api } from '@/lib/api';
import { withPanel } from '@/lib/panel';
import { Badge, Card, CardHeader, EmptyState, PageHeader, Pager, Stat, Table, fmt, fmtDate, pill } from '@/components/ui';
import { PAGE_SIZES, readPaging, slicePage } from '@/lib/paging';
import { Donut3D } from '@/components/dashboard/charts-kit';
import { ExpertDecision } from '@/components/expert-decision';

export const metadata: Metadata = { title: 'Expert verification' };

import { DownloadMenu } from '@/components/files';

interface Item {
  id: string;
  status: 'requested' | 'verified' | 'declined';
  member: {
    id: string;
    name: string;
    segment: string | null;
    qualityScore?: number | null;
    memberStatus?: string;
  };
  linkedin: string | null;
  workEmail: string | null;
  workDomain: string | null;
  jobTitle: string | null;
  note: string | null;
  requestedAt: string;
  decidedAt: string | null;
}
interface Detail extends Item {
  adminNote: string | null;
  memberSince: string | null;
  completedSurveys: number;
  verifiedAtSameDomain: number;
  history: { status: string; at: string; by: string }[];
}
const TABS = [
  ['requested', 'Waiting'],
  ['verified', 'Verified'],
  ['declined', 'Declined'],
  ['all', 'All'],
] as const;
const tone = (s: string) => (s === 'verified' ? 'teal' : s === 'declined' ? 'danger' : 'accent');

export default async function ExpertsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; id?: string; page?: string; size?: string }>;
}) {
  const sp = await searchParams;
  const status = TABS.some(([k]) => k === sp.status) ? (sp.status as string) : 'requested';
  return (
    <>
      <PageHeader
        eyebrow="Quality & trust"
        title="Expert verification"
        description="Professionals who asked to be shown as verified experts. Check the LinkedIn profile and the work e-mail domain by hand, then verify or decline. A decline needs a short note the member sees. Nothing is e-mailed, and every look and decision is in the audit log."
      />
      {await withPanel(async () => {
        const r = await api<{ total: number; counts: Record<string, number>; items: Item[] }>(
          `/panel/experts?status=${status}`,
        );
        const paging = readPaging(sp);
        const pg = slicePage(r.items, paging.page, paging.size);
        const detail =
          sp.id && /^[a-f0-9]{24}$/i.test(sp.id) ? await api<Detail>(`/panel/experts/${sp.id}`) : null;
        return (
          <div className="flex flex-col gap-5">
            <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
              <div className="grid grid-cols-2 gap-3">
                <Stat label="Waiting for a check" value={fmt(r.counts.requested ?? 0)} tone="accent" />
                <Stat label="Verified experts" value={fmt(r.counts.verified ?? 0)} tone="teal" />
                <Stat label="Declined" value={fmt(r.counts.declined ?? 0)} />
                <Stat
                  label="Verified share"
                  value={(() => {
                    const done = (r.counts.verified ?? 0) + (r.counts.declined ?? 0);
                    return done ? `${Math.round(((r.counts.verified ?? 0) / done) * 100)}%` : '—';
                  })()}
                  hint="Of the requests already decided"
                />
              </div>
              <Card>
                <CardHeader title="Requests by result" />
                <div className="px-5 py-4">
                  <Donut3D
                    label="Expert requests by result"
                    centre="requests"
                    rows={[
                      { label: 'Waiting', value: r.counts.requested ?? 0 },
                      { label: 'Verified', value: r.counts.verified ?? 0 },
                      { label: 'Declined', value: r.counts.declined ?? 0 },
                    ].filter((x) => x.value > 0)}
                  />
                </div>
              </Card>
            </div>
            <div className="flex flex-wrap gap-2">
              {TABS.map(([k, label]) => (
                <Link key={k} href={`/experts?status=${k}`} className={pill(k === status)}>
                  {label}
                  {k !== 'all' ? <span className="ml-1 opacity-70">{r.counts[k] ?? 0}</span> : null}
                </Link>
              ))}
            </div>
            {detail ? (
              <Card>
                <CardHeader
                  title={`${detail.member.name}: ${detail.jobTitle ?? 'no job title given'}`}
                  hint={`Member since ${fmtDate(detail.memberSince)} · ${detail.completedSurveys} completed survey${detail.completedSurveys === 1 ? '' : 's'} · quality ${detail.member.qualityScore ?? '—'}`}
                  action={
                    <Link
                      className="text-[12.5px] text-fg-3 hover:text-fg"
                      href={`/experts?status=${status}`}
                    >
                      Close
                    </Link>
                  }
                />
                <div className="grid gap-4 px-5 pb-5 text-[13px] sm:grid-cols-3">
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-fg-3">LinkedIn</p>
                    {detail.linkedin && /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\//.test(detail.linkedin) ? (
                      <a
                        className="break-all text-accent hover:underline"
                        href={detail.linkedin}
                        target="_blank"
                        rel="noreferrer noopener"
                      >
                        {detail.linkedin}
                      </a>
                    ) : (
                      <p className="text-fg-3">Not given</p>
                    )}
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-fg-3">Work e-mail</p>
                    <p className="font-mono text-[12px]">{detail.workEmail ?? '—'}</p>
                    {detail.workDomain ? (
                      <p className="text-fg-3">
                        {detail.verifiedAtSameDomain
                          ? `${detail.verifiedAtSameDomain} already verified at ${detail.workDomain}`
                          : `No one verified yet at ${detail.workDomain}`}
                      </p>
                    ) : null}
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-fg-3">History</p>
                    {detail.history.length ? (
                      detail.history.map((h, i) => (
                        <p key={i} className="text-fg-2">
                          {h.status} · {fmtDate(h.at)} · {h.by.startsWith('madp:') ? 'console' : 'member'}
                        </p>
                      ))
                    ) : (
                      <p className="text-fg-3">—</p>
                    )}
                    {detail.note ? <p className="mt-1 text-fg-3">Note to member: “{detail.note}”</p> : null}
                  </div>
                </div>
                {detail.status === 'requested' ? (
                  <div className="border-t border-border px-5 py-3">
                    <ExpertDecision id={detail.id} canVerify={detail.member.segment === 'professional'} />
                  </div>
                ) : null}
              </Card>
            ) : null}
            <Card>
              <CardHeader
                title={`${r.total} ${status === 'all' ? 'requests' : TABS.find(([k]) => k === status)![1].toLowerCase()}`}
                action={
                  <DownloadMenu
                    screen="experts"
                    title="Expert verification"
                    subtitle={`Showing: ${TABS.find(([k]) => k === status)?.[1] ?? status}`}
                    columns={[
                      { key: 'name', label: 'Member' },
                      { key: 'segment', label: 'Segment' },
                      { key: 'job', label: 'Job title' },
                      { key: 'domain', label: 'Work domain' },
                      { key: 'linkedin', label: 'LinkedIn' },
                      { key: 'status', label: 'Status' },
                      { key: 'asked', label: 'Asked', type: 'date' },
                      { key: 'decided', label: 'Decided', type: 'date' },
                    ]}
                    rows={r.items.map((x) => ({
                      name: x.member.name,
                      segment: x.member.segment,
                      job: x.jobTitle,
                      domain: x.workDomain,
                      linkedin: x.linkedin,
                      status: x.status,
                      asked: x.requestedAt,
                      decided: x.decidedAt,
                    }))}
                  />
                }
              />
              {r.items.length === 0 ? (
                <EmptyState title={status === 'requested' ? 'No one is waiting' : 'Nothing here'} />
              ) : (
                <Table head={['Member', 'Evidence', 'Asked', 'Status', '']}>
                  {pg.rows.map((x) => (
                    <tr key={x.id}>
                      <td className="px-5 py-2.5">
                        <Link
                          className="text-accent hover:underline"
                          href={`/experts?status=${status}&id=${x.id}`}
                        >
                          {x.member.name}
                        </Link>
                        <p className="text-[11px] text-fg-3">
                          {x.member.segment ?? '—'} · quality {x.member.qualityScore ?? '—'}
                        </p>
                      </td>
                      <td className="px-5 py-2.5 text-[12px]">
                        {x.jobTitle ? <p>{x.jobTitle}</p> : null}
                        {x.linkedin ? (
                          <p className="truncate text-fg-2" style={{ maxWidth: '18rem' }}>
                            {x.linkedin.replace(/^https:\/\/(www\.)?/, '')}
                          </p>
                        ) : null}
                        {x.workDomain ? <p className="text-fg-3">@{x.workDomain}</p> : null}
                      </td>
                      <td className="px-5 py-2.5 text-[12px] text-fg-2">{fmtDate(x.requestedAt)}</td>
                      <td className="px-5 py-2.5">
                        <Badge tone={tone(x.status)}>{x.status === 'requested' ? 'waiting' : x.status}</Badge>
                      </td>
                      <td className="px-5 py-2.5">
                        {x.status === 'requested' ? (
                          <ExpertDecision id={x.id} canVerify={x.member.segment === 'professional'} />
                        ) : x.note ? (
                          <span className="text-[12px] text-fg-3">“{x.note}”</span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
              <Pager
                total={pg.total}
                page={pg.page}
                size={paging.size}
                sizes={PAGE_SIZES}
                path="/experts"
                params={{ status: sp.status, size: sp.size }}
              />
            </Card>
          </div>
        );
      })}
    </>
  );
}
