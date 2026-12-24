import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SURVEY_MEMBER_STATUSES, type Supply360Card, type Supply360MembersPage, type SurveyMemberStatus } from '@madp/contracts';
import { ApiError, api } from '@/lib/api';
import { PAGE_SIZES, readPaging } from '@/lib/paging';
import { Badge, Card, CardHeader, DataModeBadge, DemoBanner, EmptyState, PageHeader, PanelChip, Pager, Stat, Table, fmt, fmtDate, pill } from '@/components/ui';
import type { SessionUser } from '@/lib/types';
import { CARD, STATUS, projectHref, projectLabel, reasonText } from '../../../status';
import { PickBar, PickBox, PickProvider, SurveyCardForm } from './survey-card';

export const metadata: Metadata = { title: 'Survey members' };

const CARD_FILTERS = { chosen: 'Chosen', points: 'Points waiting', errors: 'Panel problem' } as const;
type CardFilter = keyof typeof CARD_FILTERS;

export default async function ProjectMembersPage({
  params,
  searchParams,
}: {
  params: Promise<{ client: string; project: string }>;
  searchParams: Promise<{ status?: string; panel?: string; card?: string; page?: string; size?: string }>;
}) {
  const p = await params;
  const sp = await searchParams;
  const project = decodeURIComponent(p.project);
  const status = SURVEY_MEMBER_STATUSES.includes(sp.status as SurveyMemberStatus) ? (sp.status as SurveyMemberStatus) : undefined;
  const panel = sp.panel && /^[a-z][a-z0-9_]{1,15}$/.test(sp.panel) ? sp.panel : undefined;
  const card = sp.card && sp.card in CARD_FILTERS ? (sp.card as CardFilter) : undefined;
  const paging = readPaging(sp);
  const q = new URLSearchParams({ client: p.client, project, limit: String(paging.size), page: String(paging.page) });
  if (status) q.set('status', status);
  if (panel) q.set('panel', panel);
  if (card) q.set('card', card);
  let data: Supply360MembersPage;
  let me: SessionUser;
  try {
    [data, me] = await Promise.all([api<Supply360MembersPage>(`/supply360-projects/members?${q}`), api<SessionUser>('/auth/me')]);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) notFound();
    throw e;
  }
  const { counts, members, panels } = data.project;
  const path = projectHref(data.project);
  const target = { client: data.project.clientId, project };
  const view = data.onPanel;
  const cardCounts: Record<CardFilter, number> = { chosen: view?.chosen ?? 0, points: view?.pointsWaiting ?? 0, errors: view?.errors ?? 0 };
  const href = (next: { status?: string; panel?: string; card?: string }) => {
    const x = new URLSearchParams();
    if (next.status) x.set('status', next.status);
    if (next.panel) x.set('panel', next.panel);
    if (next.card) x.set('card', next.card);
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
      <Card className="mb-4">
        <CardHeader
          title="On the panels' Surveys page"
          hint="Members open the survey from their own Surveys page. The mail only tells them about it."
        />
        {view ? (
          <div className="flex flex-wrap items-center gap-2 px-5 pt-4 text-[13px] text-fg-2">
            <Badge tone={view.live ? 'teal' : 'neutral'}>{view.live ? 'On' : 'Off'}</Badge>
            <span>
              On the page of {fmt(view.onPanel)} {view.onPanel === 1 ? 'member' : 'members'}
              {view.audience === 'chosen' ? `, ${fmt(view.chosen)} chosen` : ''}
              {view.pointsWaiting ? `, ${fmt(view.pointsWaiting)} waiting for points` : ''}
            </span>
          </div>
        ) : null}
        {view?.unsupported.length ? (
          <p className="mx-5 mt-3 rounded-xl border border-warn/40 bg-warn/5 px-3 py-2 text-[13px] text-fg-2">
            {view.unsupported.map((x) => x.toUpperCase()).join(', ')} can’t show Supply360 surveys yet. Update the panel, then press Check contract in{' '}
            <Link className="font-semibold text-accent hover:underline" href="/panel-connections">
              Panel connections
            </Link>
            .
          </p>
        ) : null}
        <SurveyCardForm key={JSON.stringify([view?.name, view?.minutes, view?.points, view?.audience, view?.live])} target={target} view={view} />
      </Card>
      <PickProvider>
        <Card>
          <CardHeader
            title="Members"
            hint={`Reference ${project} · ${data.project.clientName}${data.namesShown ? '' : ' · Names are hidden: your role may not read personal data.'}`}
          />
          <div className="flex flex-wrap gap-1.5 px-5 pt-3 pb-3">
            <Link className={pill(!status)} href={href({ panel, card })}>
              All {fmt(members)}
            </Link>
            {SURVEY_MEMBER_STATUSES.filter((s) => counts[s] > 0 || s === status).map((s) => (
              <Link key={s} className={pill(status === s)} href={href({ status: s, panel, card })} title={STATUS[s].hint}>
                {STATUS[s].label} {fmt(counts[s])}
              </Link>
            ))}
          </div>
          {panels.length > 1 ? (
            <div className="flex flex-wrap gap-1.5 px-5 pb-3">
              <Link className={pill(!panel)} href={href({ status, card })}>
                All panels
              </Link>
              {panels.map((x) => (
                <Link key={x} className={pill(panel === x)} href={href({ status, panel: x, card })}>
                  {x.toUpperCase()}
                </Link>
              ))}
            </div>
          ) : null}
          {view ? (
            <>
              <div className="flex flex-wrap gap-1.5 px-5 pb-3">
                <Link className={pill(!card)} href={href({ status, panel })}>
                  Any card
                </Link>
                {(Object.keys(CARD_FILTERS) as CardFilter[])
                  .filter((x) => cardCounts[x] > 0 || x === card)
                  .map((x) => (
                    <Link key={x} className={pill(card === x)} href={href({ status, panel, card: x })}>
                      {CARD_FILTERS[x]} {fmt(cardCounts[x])}
                    </Link>
                  ))}
              </div>
              <PickBar
                target={target}
                panel={panel}
                audience={view.audience}
                canPoints={me.permissions.includes('points.adjust')}
                rows={data.items.map((m) => ({ id: m.memberId, pointsWaiting: !!m.card?.pointsWaiting, points: m.card?.points ?? null }))}
              />
            </>
          ) : null}
          {data.items.length === 0 ? (
            <EmptyState title="Nobody here">No member matches this filter.</EmptyState>
          ) : (
            <Table
              head={[
                ...(view ? [<PickBox key="all" ids={data.items.map((m) => m.memberId)} label="Tick everyone on this page" />] : []),
                'Member',
                'Panel',
                'Status',
                ...(view ? ['Surveys page'] : []),
                'Held',
                'Mail sent',
                'Opened survey',
                'Last change',
              ]}
            >
              {data.items.map((m) => (
                <tr key={`${m.personId}|${m.panel}`} className="align-top">
                  {view ? (
                    <td className="px-5 py-3">
                      <PickBox ids={[m.memberId]} label={`Tick ${m.name ?? 'this member'}`} />
                    </td>
                  ) : null}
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
                  {view ? (
                    <td className="px-5 py-3">
                      <SurveysPageCell card={m.card} />
                    </td>
                  ) : null}
                  <td className="px-5 py-3 text-[12px] text-fg-2">{fmtDate(m.heldAt)}</td>
                  <td className="px-5 py-3 text-[12px] text-fg-2">{fmtDate(m.sentAt)}</td>
                  <td className="px-5 py-3 text-[12px] text-fg-2">{fmtDate(m.clickedAt)}</td>
                  <td className="px-5 py-3 text-[12px] text-fg-3">{fmtDate(m.updatedAt)}</td>
                </tr>
              ))}
            </Table>
          )}
          <Pager total={data.total} page={data.page} size={data.size} sizes={PAGE_SIZES} path={path} params={{ status, panel, card, size: sp.size }} />
        </Card>
      </PickProvider>
    </>
  );
}

function SurveysPageCell({ card }: { card: Supply360Card | null }) {
  if (!card) return <span className="text-[12px] text-fg-3">Not shown</span>;
  const state = card.state ? (CARD[card.state] ?? { label: card.state, tone: 'neutral' as const }) : null;
  return (
    <div className="grid min-w-36 justify-items-start gap-1 text-[12px]">
      {state ? <Badge tone={state.tone}>{state.label}</Badge> : <span className="text-fg-3">Not shown</span>}
      {card.pointsWaiting ? <Badge tone="warn">Points waiting: {fmt(card.points)}</Badge> : null}
      {card.decision ? (
        <span className="text-fg-2">{card.decision === 'approved' ? `${fmt(card.points)} points approved` : 'Points rejected'}</span>
      ) : null}
      {card.chosen ? <span className="text-fg-3">Chosen</span> : null}
      {card.error ? <span className="max-w-56 text-danger">{card.error}</span> : card.syncing ? <span className="text-fg-3">Updating the panel</span> : null}
    </div>
  );
}
