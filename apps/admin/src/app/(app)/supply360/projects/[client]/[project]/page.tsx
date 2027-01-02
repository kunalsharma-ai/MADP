import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  SURVEY_MEMBER_STATUSES,
  type Supply360Card,
  type Supply360MembersPage,
  type SurveyMemberStatus,
} from '@madp/contracts';
import { ApiError, api } from '@/lib/api';
import { PAGE_SIZES, readPaging } from '@/lib/paging';
import {
  Badge,
  Card,
  CardHeader,
  DataModeBadge,
  DemoBanner,
  EmptyState,
  PageHeader,
  PanelChip,
  Pager,
  Stat,
  Table,
  fmt,
  fmtDate,
  pill,
} from '@/components/ui';
import { SentPreview } from '@/components/sent-preview';
import {
  AudienceBadges,
  CARD,
  STATUS,
  StateBadge,
  projectHref,
  projectLabel,
  reasonText,
} from '../../../status';
import { HeldMails } from './survey-card';

export const metadata: Metadata = { title: 'Survey members' };

const CARD_FILTERS = { points: 'Points waiting', errors: 'Panel problem' } as const;
type CardFilter = keyof typeof CARD_FILTERS;

export default async function ProjectMembersPage({
  params,
  searchParams,
}: {
  params: Promise<{ client: string; project: string }>;
  searchParams: Promise<{
    status?: string;
    panel?: string;
    card?: string;
    q?: string;
    page?: string;
    size?: string;
  }>;
}) {
  const p = await params;
  const sp = await searchParams;
  const project = decodeURIComponent(p.project);
  const status = SURVEY_MEMBER_STATUSES.includes(sp.status as SurveyMemberStatus)
    ? (sp.status as SurveyMemberStatus)
    : undefined;
  const panel = sp.panel && /^[a-z][a-z0-9_]{1,15}$/.test(sp.panel) ? sp.panel : undefined;
  const card = sp.card && sp.card in CARD_FILTERS ? (sp.card as CardFilter) : undefined;
  const find = sp.q?.trim().slice(0, 80) || undefined;
  const paging = readPaging(sp);
  const q = new URLSearchParams({
    client: p.client,
    project,
    limit: String(paging.size),
    page: String(paging.page),
  });
  if (status) q.set('status', status);
  if (panel) q.set('panel', panel);
  if (card) q.set('card', card);
  if (find) q.set('q', find);
  let data: Supply360MembersPage;
  try {
    data = await api<Supply360MembersPage>(`/supply360-projects/members?${q}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 400 && find) return <BadSearch find={find} />;
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) notFound();
    throw e;
  }
  const { counts, members, panels } = data.project;
  const path = projectHref(data.project);
  const view = data.onPanel;
  const cardCounts: Record<CardFilter, number> = {
    points: view?.pointsWaiting ?? 0,
    errors: view?.errors ?? 0,
  };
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
        title={data.project.name ?? projectLabel(project)}
        description="Who got this survey and where each member stands. Supply360 decides who gets it and the points; MADP sends the mail and shows the result here."
        actions={
          <>
            <AudienceBadges project={data.project} />
            <StateBadge state={data.project.state} />
            <DataModeBadge mode={data.project.dataMode} />
            <Link
              className="text-[13px] font-semibold text-accent hover:underline"
              href="/supply360#projects"
            >
              All projects
            </Link>
          </>
        }
      />
      <DemoBanner mode={data.project.dataMode} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Members" value={fmt(members)} hint="The survey was sent or tried" />
        <Stat label="Got the survey" value={fmt(mailed)} hint="Mail sent or survey opened" />
        <Stat
          label="Opened survey"
          value={fmt(counts.opened + counts.started + counts.completed + counts.ended)}
          hint="Opened the survey link"
        />
        <Stat label="Completed" value={fmt(counts.completed)} hint="Reported by Supply360" />
        <Stat
          label="Did not get it"
          value={fmt(counts.not_sent + counts.bounced)}
          hint="Not sent or bounced"
        />
      </div>
      {data.project.audiences.includes('teens') ? (
        <p className="mb-4 rounded-2xl border border-border bg-accent-soft px-4 py-3 text-[13px] text-fg-2">
          {data.project.teenApproval === 'approved'
            ? 'For teens: the survey shows on each teen’s own Surveys page, and the mails go to their parents.'
            : data.project.teenApproval === 'rejected'
              ? 'This survey was rejected for teens, so nothing is sent.'
              : 'This survey is for teens and waits for an approval. Nothing is sent before that.'}{' '}
          <Link className="font-semibold text-accent hover:underline" href="/teens/surveys">
            Teens &amp; surveys
          </Link>
        </p>
      ) : null}
      <Card className="mb-4">
        <CardHeader
          title="On the panels' Surveys page"
          hint="Filled in by Supply360 with every send. Nothing needs to be done here."
        />
        {view ? (
          <dl className="grid gap-x-6 gap-y-3 px-5 py-4 text-[13px] sm:grid-cols-3 lg:grid-cols-6">
            {(
              [
                ['Survey name', view.name],
                ['Minutes', view.minutes ? fmt(view.minutes) : 'As sent by Supply360'],
                ['Points', fmt(view.points)],
                ['On the page now', fmt(view.onPanel)],
                ['Points waiting', fmt(view.pointsWaiting)],
                ['Panel problem', fmt(view.errors)],
              ] as const
            ).map(([k, v]) => (
              <div key={k}>
                <dt className="text-[12px] text-fg-3">{k}</dt>
                <dd className="font-medium break-words">{v}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="px-5 py-4 text-[13px] text-fg-2">
            Supply360 has not sent points for this project, so members get only the mail. In Supply360, open
            Workflow Automation and fill in the survey name and points; the next send shows the survey on
            their Surveys page.
          </p>
        )}
        {data.project.state !== 'open' ? (
          <p className="px-5 pb-4 text-[13px] text-fg-2">
            {data.project.state === 'hold'
              ? 'On hold in Supply360: the survey is off the members’ Surveys page and waiting mails are kept back. Both return by themselves once it is resumed there.'
              : 'Closed in Supply360: the survey is off the members’ Surveys page and waiting mails were dropped. Members who finished still get their points.'}
          </p>
        ) : null}
        {view?.pointsWaiting ? (
          <p className="px-5 pb-4 text-[13px] text-fg-2">
            Points are added by themselves once Supply360 reports that the client approved the complete.
          </p>
        ) : null}
        {view?.heldMails ? (
          <HeldMails client={data.project.clientId} project={project} count={view.heldMails} />
        ) : null}
        {view?.unsupported.length ? (
          <p className="mx-5 mb-4 rounded-xl border border-warn/40 bg-warn/5 px-3 py-2 text-[13px] text-fg-2">
            {view.unsupported.map((x) => x.toUpperCase()).join(', ')} can’t show Supply360 surveys yet. Update
            the panel, then press Check contract in{' '}
            <Link className="font-semibold text-accent hover:underline" href="/panel-connections">
              Panel connections
            </Link>
            .
          </p>
        ) : null}
      </Card>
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
            <Link
              key={s}
              className={pill(status === s)}
              href={href({ status: s, panel, card })}
              title={STATUS[s].hint}
            >
              {STATUS[s].label} {fmt(counts[s])}
            </Link>
          ))}
        </div>
        <form className="flex flex-wrap items-center gap-2 px-5 pb-3" action={path}>
          {status ? <input type="hidden" name="status" value={status} /> : null}
          {panel ? <input type="hidden" name="panel" value={panel} /> : null}
          <input
            name="q"
            defaultValue={find}
            aria-label="Supply360 member code"
            placeholder="Supply360 member code, e.g. T2O-3FA9-C21B"
            className="h-9 w-80 rounded-lg border border-border bg-surface px-3 font-mono text-[13px]"
          />
          <button
            type="submit"
            className="h-9 rounded-lg bg-accent px-3 text-[13px] font-semibold text-white"
          >
            Find
          </button>
          {find ? (
            <Link className="text-[13px] text-accent hover:underline" href={href({ status, panel, card })}>
              Clear
            </Link>
          ) : null}
          <span className="text-[12px] text-fg-3">
            Supply360 shows each member by this code; paste it here to find them.
          </span>
        </form>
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
        {view && (card || view.pointsWaiting || view.errors) ? (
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
          </>
        ) : null}
        {data.items.length === 0 ? (
          <EmptyState title="Nobody here">
            {find ? `No member of this project has the code ${find}.` : 'No member matches this filter.'}
          </EmptyState>
        ) : (
          <Table
            name="project members"
            total={data.total}
            head={[
              'Member',
              'Supply360 code',
              'Panel',
              'Status',
              ...(view ? ['Surveys page'] : []),
              'Mail sent',
              'Opened survey',
              'Last change',
              'Survey & mail',
            ]}
          >
            {data.items.map((m) => (
              <tr key={`${m.personId}|${m.panel}`} className="align-top">
                <td className="px-5 py-3">
                  <Link
                    className="font-medium text-accent hover:underline"
                    href={`/panellists/${m.personId}`}
                  >
                    {m.name ?? 'Member'}
                  </Link>
                  <div className="font-mono text-[12px] text-fg-3">{m.email ?? 'no e-mail'}</div>
                  {m.audience !== 'adults' ? (
                    <div className="mt-1">
                      <Badge tone="accent">{m.audience === 'teens' ? 'Teen' : 'Parent'}</Badge>
                    </div>
                  ) : null}
                </td>
                <td className="px-5 py-3 font-mono text-[13px] font-semibold whitespace-nowrap">
                  {m.code ?? '—'}
                </td>
                <td className="px-5 py-3">
                  <PanelChip panel={m.panel} />
                </td>
                <td className="px-5 py-3">
                  <span title={STATUS[m.status].hint}>
                    <Badge tone={STATUS[m.status].tone}>{STATUS[m.status].label}</Badge>
                  </span>
                  {m.reason ? (
                    <div className="mt-1 max-w-64 text-[12px] text-fg-2">{reasonText(m.reason)}</div>
                  ) : null}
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
                <td className="px-5 py-3 text-[12px] text-fg-2">{fmtDate(m.sentAt)}</td>
                <td className="px-5 py-3 text-[12px] text-fg-2">{fmtDate(m.clickedAt)}</td>
                <td className="px-5 py-3 text-[12px] text-fg-3">{fmtDate(m.updatedAt)}</td>
                <td className="px-5 py-3">
                  <SentPreview
                    target={{ member: m.memberId }}
                    name={m.name}
                    project={{ client: data.project.clientId, project }}
                  />
                </td>
              </tr>
            ))}
          </Table>
        )}
        <Pager
          total={data.total}
          page={data.page}
          size={data.size}
          sizes={PAGE_SIZES}
          path={path}
          params={{ status, panel, card, q: find, size: sp.size }}
        />
      </Card>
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
        <span className="text-fg-2">
          {card.decision === 'approved' ? `${fmt(card.points)} points approved` : 'Points not approved'}
        </span>
      ) : null}
      {card.error ? (
        <span className="max-w-56 text-danger">{card.error}</span>
      ) : card.syncing ? (
        <span className="text-fg-3">Updating the panel</span>
      ) : null}
    </div>
  );
}

function BadSearch({ find }: { find: string }) {
  return (
    <EmptyState title="Not a member code">
      “{find}” is not a Supply360 member code. A code looks like T2O-3FA9-C21B; a full reference starting ref_
      works too.
    </EmptyState>
  );
}
