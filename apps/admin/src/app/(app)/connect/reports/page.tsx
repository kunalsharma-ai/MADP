import type { Metadata } from 'next';
import Link from 'next/link';
import type { ConnectReportQueue } from '@madp/contracts';
import { api } from '@/lib/api';
import { Badge, Card, CardHeader, EmptyState, fmt, fmtDate, pill } from '@/components/ui';
import { NotReachable, loadConnect } from '../load';
import { ReportActions, ReportMedia } from '../people-actions';
import { PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'SampConnect reports' };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  const { v, moderate, connected } = await loadConnect();
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="SampConnect reports"
        description="What members reported, and what SampConnect held back by itself until you decide."
      />
      <div className="flex flex-col gap-5">
        {connected ? (
          <Reports status={sp.status} canAct={moderate} />
        ) : (
          <NotReachable problem={v.connection.problem} />
        )}
      </div>
    </>
  );
}

const TARGET: Record<string, string> = { job: 'a job', job_comment: 'a comment on a job' };
const REPORT_TABS = [
  ['open', 'Open'],
  ['actioned', 'Acted on'],
  ['dismissed', 'Nothing wrong'],
] as const;
async function Reports({ status, canAct }: { status?: string; canAct: boolean }) {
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
              <Link key={k} className={pill(k === picked)} href={`/connect/reports?status=${k}`}>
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
              ) : canAct ? (
                <ReportActions report={x} />
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={picked === 'open' ? 'Nothing to look at' : 'Nothing here'} />
      )}
    </Card>
  );
}
