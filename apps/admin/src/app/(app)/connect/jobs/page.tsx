import type { Metadata } from 'next';
import Link from 'next/link';
import {
  CONNECT_JOB_LISTS,
  type ConnectJobList,
  type ConnectJobSettings,
  type ConnectJobsPage,
} from '@madp/contracts';
import { api } from '@/lib/api';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  Pager,
  Table,
  btn,
  fmt,
  fmtDate,
  input,
  pill,
} from '@/components/ui';
import { JobAction, JobSettings } from '../jobs';
import { NotReachable, Trouble, loadConnect } from '../load';
import { PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'SampConnect jobs' };

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const { v, manage, moderate, connected } = await loadConnect();
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="SampConnect jobs"
        description="The jobs members post, and the rules for them."
      />
      <div className="flex flex-col gap-5">
        {connected ? (
          <Jobs sp={sp} canEdit={manage} canSee={moderate} />
        ) : (
          <NotReachable problem={v.connection.problem} />
        )}
      </div>
    </>
  );
}

const JOB_LISTS = Object.entries(CONNECT_JOB_LISTS) as [ConnectJobList, string][];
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
    return <Trouble title="Jobs can’t be managed right now" error={e} />;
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
                href={`/connect/jobs?${new URLSearchParams({ status: k, ...(q ? { q } : {}) })}`}
              >
                {name} <span className="ml-1 opacity-70">{fmt(r.counts[k])}</span>
              </Link>
            ))}
            <form className="ml-auto flex gap-2">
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
            path="/connect/jobs"
            params={{ status, q: q || undefined }}
          />
        </Card>
      ) : null}
    </>
  );
}
