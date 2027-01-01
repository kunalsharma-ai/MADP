import type { Metadata } from 'next';
import Link from 'next/link';
import {
  CONNECT_JOB_LISTS,
  CONNECT_JOB_MARKS,
  type ConnectJobCompaniesPage,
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
import { CompanyAction, JobAction, JobSettings } from '../jobs';
import { NotReachable, Trouble, loadConnect } from '../load';
import { PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'SampConnect jobs' };

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; page?: string; cq?: string; cpage?: string }>;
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

const pageOf = (p?: string) => Math.max(1, Math.min(500, Math.trunc(Number(p)) || 1));
const JOB_LISTS = Object.entries(CONNECT_JOB_LISTS) as [ConnectJobList, string][];
async function Jobs({
  sp,
  canEdit,
  canSee,
}: {
  sp: { status?: string; q?: string; page?: string; cq?: string; cpage?: string };
  canEdit: boolean;
  canSee: boolean;
}) {
  const status = JOB_LISTS.find(([k]) => k === sp.status)?.[0] ?? 'open';
  const q = (sp.q ?? '').trim().slice(0, 80);
  const page = pageOf(sp.page);
  const cq = (sp.cq ?? '').trim().slice(0, 80);
  const cpage = pageOf(sp.cpage);
  let settings: ConnectJobSettings;
  let r: ConnectJobsPage | null;
  let companies: ConnectJobCompaniesPage | null;
  try {
    [settings, r, companies] = await Promise.all([
      api<ConnectJobSettings>('/connect/jobs/settings'),
      canSee
        ? api<ConnectJobsPage>(`/connect/jobs?${new URLSearchParams({ status, q, page: String(page) })}`)
        : null,
      canSee
        ? api<ConnectJobCompaniesPage>(
            `/connect/jobs/companies?${new URLSearchParams({ q: cq, page: String(cpage) })}`,
          )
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
            hint="Who applied and what they wrote are only for the person who posted the job. MADP never gets them."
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
            <Table
              name="jobs"
              total={r.total}
              head={['Job', 'Posted by', 'Posted', 'Last date', 'Applied', 'Comments', 'Reports', '']}
            >
              {r.items.map((j) => (
                <tr key={j.jobId}>
                  <td className="min-w-52 px-5 py-2.5">
                    <p className="text-[13.5px] font-medium">
                      {j.title} {j.featured ? <Badge tone="teal">Featured</Badge> : null}
                    </p>
                    <p className="text-xs text-fg-3">{[j.company, j.place].filter(Boolean).join(' · ')}</p>
                    {j.marks.map((m) => (
                      <p key={m} className="text-xs text-danger">
                        {CONNECT_JOB_MARKS[m] ?? m}
                      </p>
                    ))}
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
      {companies ? (
        <Card>
          <CardHeader
            title="Companies"
            hint="Members write these themselves. Give the tick only after you checked the company: its website, its address, and that this person works there."
          />
          <form className="ml-auto flex w-fit max-w-full gap-2 px-5 py-4">
            <input type="hidden" name="status" value={status} />
            <input
              name="cq"
              defaultValue={cq}
              className={`${input} w-64 py-1.5`}
              placeholder="Company"
              aria-label="Search companies"
            />
            <button className={btn.secondary}>Search</button>
          </form>
          {companies.items.length ? (
            <Table
              name="job companies"
              total={companies.total}
              head={['Company', 'Added by', 'Added', 'Open jobs', '']}
            >
              {companies.items.map((c) => (
                <tr key={c.companyId}>
                  <td className="min-w-52 px-5 py-2.5">
                    <p className="text-[13.5px] font-medium">
                      {c.name} {c.verified ? <Badge tone="teal">Verified</Badge> : null}
                    </p>
                    <p className="break-words text-xs text-fg-3">{c.website || 'No website'}</p>
                  </td>
                  <td className="px-5 py-2.5">{c.addedBy}</td>
                  <td className="whitespace-nowrap px-5 py-2.5">{fmtDate(c.createdAt)}</td>
                  <td className="num px-5 py-2.5">{fmt(c.openJobs)}</td>
                  <td className="whitespace-nowrap px-5 py-2.5">
                    <CompanyAction company={c} />
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <EmptyState title={cq ? 'No company found' : 'No companies yet'} />
          )}
          <Pager
            total={companies.total}
            page={cpage}
            size={25}
            path="/connect/jobs"
            pageParam="cpage"
            params={{ status, q: q || undefined, cq: cq || undefined }}
          />
        </Card>
      ) : null}
    </>
  );
}
