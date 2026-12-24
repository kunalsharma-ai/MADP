import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SURVEY_MEMBER_STATUSES, type Supply360MembersPage, type SurveyMemberStatus } from '@madp/contracts';
import { ApiError, api } from '@/lib/api';
import { PAGE_SIZES, readPaging } from '@/lib/paging';
import { Badge, Card, CardHeader, DataModeBadge, DemoBanner, EmptyState, PageHeader, PanelChip, Pager, Stat, Table, fmt, fmtDate, pill } from '@/components/ui';
import { STATUS, projectHref, projectLabel, reasonText } from '../../../status';

export const metadata: Metadata = { title: 'Survey members' };

export default async function ProjectMembersPage({
  params,
  searchParams,
}: {
  params: Promise<{ client: string; project: string }>;
  searchParams: Promise<{ status?: string; panel?: string; page?: string; size?: string }>;
}) {
  const p = await params;
  const sp = await searchParams;
  const project = decodeURIComponent(p.project);
  const status = SURVEY_MEMBER_STATUSES.includes(sp.status as SurveyMemberStatus) ? (sp.status as SurveyMemberStatus) : undefined;
  const panel = sp.panel && /^[a-z][a-z0-9_]{1,15}$/.test(sp.panel) ? sp.panel : undefined;
  const paging = readPaging(sp);
  const q = new URLSearchParams({ client: p.client, project, limit: String(paging.size), page: String(paging.page) });
  if (status) q.set('status', status);
  if (panel) q.set('panel', panel);
  let data: Supply360MembersPage;
  try {
    data = await api<Supply360MembersPage>(`/supply360-projects/members?${q}`);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) notFound();
    throw e;
  }
  const { counts, members, panels } = data.project;
  const path = projectHref(data.project);
  const href = (next: { status?: string; panel?: string }) => {
    const x = new URLSearchParams();
    if (next.status) x.set('status', next.status);
    if (next.panel) x.set('panel', next.panel);
    if (paging.size !== PAGE_SIZES[0]) x.set('size', String(paging.size));
    return x.size ? `${path}?${x}` : path;
  };
  const mailed = counts.invited + counts.opened + counts.started + counts.completed + counts.ended;
  return (
    <>
      <PageHeader
        eyebrow="Supply360"
        title={projectLabel(project)}
        description="Who this survey went to and where each member stands. Supply360 sees none of these names or addresses."
        actions={
          <>
            <DataModeBadge mode={data.project.dataMode} />
            <Link className="text-[13px] font-semibold text-accent hover:underline" href="/supply360#projects">
              All projects
            </Link>
          </>
        }
      />
      <DemoBanner mode={data.project.dataMode} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Members" value={fmt(members)} hint="Held for this project" />
        <Stat label="Got the survey" value={fmt(mailed)} hint="Mail sent or survey opened" />
        <Stat label="Opened survey" value={fmt(counts.opened + counts.started + counts.completed + counts.ended)} hint="Opened the survey link" />
        <Stat label="Completed" value={fmt(counts.completed)} hint="Reported by Supply360" />
        <Stat label="Did not get it" value={fmt(counts.not_sent + counts.bounced)} hint="Not sent or bounced" />
      </div>
      <Card>
        <CardHeader
          title="Members"
          hint={`Reference ${project} · ${data.project.clientName}${data.namesShown ? '' : ' · Names are hidden: your role may not read personal data.'}`}
        />
        <div className="flex flex-wrap gap-1.5 px-5 pt-3 pb-3">
          <Link className={pill(!status)} href={href({ panel })}>
            All {fmt(members)}
          </Link>
          {SURVEY_MEMBER_STATUSES.filter((s) => counts[s] > 0 || s === status).map((s) => (
            <Link key={s} className={pill(status === s)} href={href({ status: s, panel })} title={STATUS[s].hint}>
              {STATUS[s].label} {fmt(counts[s])}
            </Link>
          ))}
        </div>
        {panels.length > 1 ? (
          <div className="flex flex-wrap gap-1.5 px-5 pb-3">
            <Link className={pill(!panel)} href={href({ status })}>
              All panels
            </Link>
            {panels.map((x) => (
              <Link key={x} className={pill(panel === x)} href={href({ status, panel: x })}>
                {x.toUpperCase()}
              </Link>
            ))}
          </div>
        ) : null}
        {data.items.length === 0 ? (
          <EmptyState title="Nobody here">No member matches this filter.</EmptyState>
        ) : (
          <Table head={['Member', 'Panel', 'Status', 'Held', 'Mail sent', 'Opened survey', 'Last change']}>
            {data.items.map((m) => (
              <tr key={`${m.personId}|${m.panel}`} className="align-top">
                <td className="px-5 py-3">
                  <Link className="font-medium text-accent hover:underline" href={`/panellists/${m.personId}`}>
                    {m.name ?? 'Member'}
                  </Link>
                  <div className="font-mono text-[12px] text-fg-3">{m.email ?? 'no e-mail'}</div>
                </td>
                <td className="px-5 py-3">
                  <PanelChip panel={m.panel} />
                </td>
                <td className="px-5 py-3">
                  <span title={STATUS[m.status].hint}>
                    <Badge tone={STATUS[m.status].tone}>{STATUS[m.status].label}</Badge>
                  </span>
                  {m.reason ? <div className="mt-1 max-w-64 text-[12px] text-fg-2">{reasonText(m.reason)}</div> : null}
                  {m.reminders ? (
                    <div className="mt-1 text-[12px] text-fg-3">
                      {fmt(m.reminders)} {m.reminders === 1 ? 'reminder' : 'reminders'} sent
                    </div>
                  ) : null}
                </td>
                <td className="px-5 py-3 text-[12px] text-fg-2">{fmtDate(m.heldAt)}</td>
                <td className="px-5 py-3 text-[12px] text-fg-2">{fmtDate(m.sentAt)}</td>
                <td className="px-5 py-3 text-[12px] text-fg-2">{fmtDate(m.clickedAt)}</td>
                <td className="px-5 py-3 text-[12px] text-fg-3">{fmtDate(m.updatedAt)}</td>
              </tr>
            ))}
          </Table>
        )}
        <Pager total={data.total} page={data.page} size={data.size} sizes={PAGE_SIZES} path={path} params={{ status, panel, size: sp.size }} />
      </Card>
    </>
  );
}
