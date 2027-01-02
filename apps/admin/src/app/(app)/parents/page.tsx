import type { Metadata } from 'next';
import Link from 'next/link';
import {
  PARENT_ANSWERS,
  PARENT_ANSWER_LABELS,
  type ParentAnswer,
  type ParentsView,
  type SessionUser,
} from '@madp/contracts';
import { api } from '@/lib/api';
import { wholeList } from '@/lib/paging';
import { Country } from '@/components/country';
import { DownloadMenu } from '@/components/files';
import {
  Badge,
  Card,
  CardHeader,
  DemoBanner,
  EmptyState,
  PageHeader,
  Pager,
  PanelChip,
  Stat,
  Table,
  fmt,
  fmtDate,
  pill,
} from '@/components/ui';
import { AskParents, FamilyStatus, StopParent } from './family-bits';

export const metadata: Metadata = { title: 'Parents' };

const TONE: Record<ParentAnswer, 'teal' | 'warn' | 'neutral' | 'danger'> = {
  yes: 'teal',
  waiting: 'warn',
  not_asked: 'neutral',
  no: 'danger',
};
const cap = (s: string | null) => (s ? s[0]!.toUpperCase() + s.slice(1) : '—');

export default async function ParentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const [data, me] = await Promise.all([
    api<ParentsView>('/family/parents'),
    api<SessionUser>('/auth/me').catch(() => null),
  ]);
  const answer = PARENT_ANSWERS.find((a) => a === sp.answer);
  const items = answer ? data.items.filter((x) => x.answer === answer) : data.items;
  const list = wholeList(items, sp);
  const sum = (k: 'sent' | 'completed') => data.items.reduce((n, x) => n + x[k], 0);
  const teens = (x: (typeof items)[number]) =>
    x.teens.map((t) => `${t.name ?? 'Teen'}${t.age ? ` (${t.age})` : ''}`).join(', ');
  return (
    <>
      <PageHeader
        eyebrow="Panel"
        title="Parents"
        description="Every parent or guardian whose permission for a teen of 13 to 17 is active, with their teen and the surveys they got themselves. Supply360 can send them surveys once they said yes."
        actions={
          <Link className="text-[13px] font-semibold text-accent hover:underline" href="/teens/surveys">
            Teens &amp; surveys
          </Link>
        }
      />
      <DemoBanner mode={data.dataMode} />
      <div className="grid gap-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat label="Parents" value={fmt(data.items.length)} hint="With an active permission" />
          <Stat label="Said yes" value={fmt(data.counts.yes)} tone="accent" hint="Can get surveys" />
          <Stat label="No answer yet" value={fmt(data.counts.waiting)} hint="Asked by mail" />
          <Stat label="Surveys sent" value={fmt(sum('sent'))} hint="To parents, from Supply360" />
          <Stat label="Surveys completed" value={fmt(sum('completed'))} hint="By parents" />
        </div>
        <FamilyStatus panels={data.panels} />
        <AskParents canSend={!!me?.permissions.includes('communications.approve')} />
        <Card>
          <CardHeader
            title={`Parents · ${fmt(items.length)}`}
            hint={
              data.namesShown
                ? 'Click a teen to open their page.'
                : 'Names and addresses are hidden: your role may not read personal data.'
            }
            action={
              <DownloadMenu
                table="parents"
                screen="parents"
                title="Parents"
                subtitle={answer ? `Showing: ${PARENT_ANSWER_LABELS[answer]}` : 'All parents'}
                columns={[
                  { key: 'name', label: 'Parent' },
                  { key: 'email', label: 'E-mail' },
                  { key: 'panel', label: 'Panel' },
                  { key: 'relation', label: 'Relation' },
                  { key: 'teens', label: 'Teens' },
                  { key: 'country', label: 'Country' },
                  { key: 'answer', label: 'Wants surveys' },
                  { key: 'sent', label: 'Surveys sent', type: 'number' },
                  { key: 'opened', label: 'Opened', type: 'number' },
                  { key: 'completed', label: 'Completed', type: 'number' },
                  { key: 'last', label: 'Last survey', type: 'date' },
                ]}
                rows={list.rows.map((x) => ({
                  name: x.name,
                  email: x.email,
                  panel: x.panel.toUpperCase(),
                  relation: cap(x.relation),
                  teens: teens(x),
                  country: x.country?.toUpperCase() ?? null,
                  answer: PARENT_ANSWER_LABELS[x.answer],
                  sent: x.sent,
                  opened: x.opened,
                  completed: x.completed,
                  last: x.lastSentAt,
                }))}
              />
            }
          />
          <nav className="flex flex-wrap gap-1.5 px-5 pt-3 pb-3" aria-label="Wants surveys">
            <Link className={pill(!answer)} href="/parents">
              All {fmt(data.items.length)}
            </Link>
            {PARENT_ANSWERS.map((a) => (
              <Link key={a} className={pill(answer === a)} href={`/parents?answer=${a}`}>
                {PARENT_ANSWER_LABELS[a]} {fmt(data.counts[a])}
              </Link>
            ))}
          </nav>
          <Table
            name="parents"
            total={list.total}
            graphs="all"
            empty={
              <EmptyState title="No parents here">
                Parents come from the panels with each sync. Press Refresh now to read them at once.
              </EmptyState>
            }
            head={[
              'Parent',
              'Panel',
              'Teen',
              'Country',
              'Wants surveys',
              'Surveys sent',
              'Opened',
              'Completed',
              'Last survey',
              '',
            ]}
          >
            {list.rows.map((x) => (
              <tr key={x.id} className="align-top">
                <td className="px-5 py-3">
                  <span className="font-medium">{x.name ?? 'Parent'}</span>
                  <div className="text-[12px] text-fg-3">{x.email ?? 'address hidden'}</div>
                  <div className="text-[12px] text-fg-3">
                    {cap(x.relation)}
                    {x.ownAccount ? ' · has an own account' : ''}
                  </div>
                </td>
                <td className="px-5 py-3">
                  <PanelChip panel={x.panel} />
                </td>
                <td className="px-5 py-3">
                  {x.teens.map((t) => (
                    <div key={t.membershipId} className="whitespace-nowrap">
                      <Link className="text-accent hover:underline" href={`/panellists/${t.personId}`}>
                        {t.name ?? 'Teen'}
                      </Link>
                      {t.age ? <span className="text-fg-3"> · {t.age} yr</span> : null}
                    </div>
                  ))}
                </td>
                <td className="px-5 py-3">{x.country ? <Country code={x.country} compact /> : '—'}</td>
                <td className="px-5 py-3">
                  <Badge tone={TONE[x.answer]}>{PARENT_ANSWER_LABELS[x.answer]}</Badge>
                  <div className="mt-1 text-[12px] text-fg-3">
                    {x.answeredAt
                      ? `Answered ${fmtDate(x.answeredAt)}`
                      : x.lastAskedAt
                        ? `Asked ${x.askedCount}×, last ${fmtDate(x.lastAskedAt)}`
                        : ''}
                  </div>
                </td>
                <td className="num px-5 py-3">{fmt(x.sent)}</td>
                <td className="num px-5 py-3">{fmt(x.opened)}</td>
                <td className="num px-5 py-3">{fmt(x.completed)}</td>
                <td className="px-5 py-3 text-[12px] text-fg-2">{fmtDate(x.lastSentAt)}</td>
                <td className="px-5 py-3">
                  {x.answer !== 'no' && me?.permissions.includes('teen.review') ? (
                    <StopParent id={x.id} />
                  ) : null}
                </td>
              </tr>
            ))}
          </Table>
          {list.pager ? <Pager {...list.pager} path="/parents" params={{ answer }} /> : null}
        </Card>
      </div>
    </>
  );
}
