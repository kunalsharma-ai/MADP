import { FEATURE_HELP } from '@/lib/feature-help';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { SessionUser, TeenSurveyRow, TeenSurveyStatus, TeensView } from '@madp/contracts';
import { api } from '@/lib/api';
import { wholeList } from '@/lib/paging';
import { Country } from '@/components/country';
import { DeviceName } from '@/components/device';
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
} from '@/components/ui';
import { SentPreview } from '@/components/sent-preview';
import { FamilyStatus } from '../../parents/family-bits';
import { projectLabel } from '../../supply360/status';
import { ReviewSurvey } from './review';

export const metadata: Metadata = { title: 'Teens & surveys' };

const STATUS: Record<TeenSurveyStatus, { label: string; tone: 'warn' | 'teal' | 'danger' }> = {
  pending: { label: 'Waiting for you', tone: 'warn' },
  approved: { label: 'Approved', tone: 'teal' },
  rejected: { label: 'Rejected', tone: 'danger' },
};

export default async function TeenSurveysPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const [data, reviews, me] = await Promise.all([
    api<TeensView>('/family/teens'),
    api<{ items: TeenSurveyRow[] }>('/family/teen-surveys'),
    api<SessionUser>('/auth/me').catch(() => null),
  ]);
  const waiting = reviews.items.filter((x) => x.status === 'pending').length;
  const list = wholeList(data.items, sp);
  const sum = (k: 'sent' | 'opened' | 'completed') => data.items.reduce((n, x) => n + x[k], 0);
  const canDecide = !!me?.permissions.includes('teen.review');
  return (
    <>
      <PageHeader
        eyebrow="Panel"
        title="Teens & surveys"
        description="Teens of 13 to 17 whose parent gave permission, and the surveys Supply360 wants to send them. A survey goes out only after you approve it. It shows on the teen's own Surveys page, and the mail goes to the parent."
        actions={
          <Link className="text-[13px] font-semibold text-accent hover:underline" href="/parents">
            Parents
          </Link>
        }
      />
      <DemoBanner mode={data.dataMode} />
      <div className="grid gap-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat label="Teens" value={fmt(data.items.length)} hint="With an active permission" />
          <Stat
            label="Surveys to approve"
            value={fmt(waiting)}
            tone="accent"
            hint={waiting ? 'Nothing goes out before your yes' : 'Nothing is waiting'}
          />
          <Stat label="Surveys sent" value={fmt(sum('sent'))} hint="Mail to the parent left" />
          <Stat label="Opened" value={fmt(sum('opened'))} hint="By teens" />
          <Stat label="Completed" value={fmt(sum('completed'))} hint="By teens" />
        </div>
        <FamilyStatus panels={data.panels} />
        <Card>
          <CardHeader
            info={FEATURE_HELP.teenSurveys}
            title={`Surveys for teens · ${fmt(reviews.items.length)}`}
            hint="Read each survey in Supply360 before you approve it. Surveys about health are never for teens."
          />
          <Table
            name="teen surveys"
            total={reviews.items.length}
            graphs="none"
            empty={
              <EmptyState title="No surveys for teens yet">
                A survey shows here as soon as Supply360 picks teens for it.
              </EmptyState>
            }
            head={['Survey', 'Panels', 'Teens', 'Minutes', 'Asked', 'Status', '']}
          >
            {reviews.items.map((x) => (
              <tr key={x.id} className="align-top">
                <td className="px-5 py-3">
                  <span className="font-medium">{x.name ?? projectLabel(x.projectRef)}</span>
                  <div className="text-[12px] text-fg-3">{x.clientName}</div>
                  <div className="font-mono text-[11px] break-all text-fg-3">{x.projectRef}</div>
                </td>
                <td className="px-5 py-3">
                  <div className="flex flex-wrap gap-1">
                    {x.panels.map((p) => (
                      <PanelChip key={p} panel={p} />
                    ))}
                  </div>
                </td>
                <td className="num px-5 py-3">{fmt(x.teens)}</td>
                <td className="num px-5 py-3">{x.minutes ? fmt(x.minutes) : '—'}</td>
                <td className="px-5 py-3 text-[12px] text-fg-2">{fmtDate(x.askedAt)}</td>
                <td className="px-5 py-3">
                  <Badge tone={STATUS[x.status].tone}>{STATUS[x.status].label}</Badge>
                  {x.decidedAt ? (
                    <div className="mt-1 max-w-56 text-[12px] whitespace-normal text-fg-3">
                      {x.decidedBy ?? 'An admin'}, {fmtDate(x.decidedAt)}. {x.reason}
                    </div>
                  ) : null}
                </td>
                <td className="px-5 py-3">{canDecide ? <ReviewSurvey survey={x} /> : null}</td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card>
          <CardHeader
            title={`Teens · ${fmt(data.items.length)}`}
            hint={
              data.namesShown
                ? 'Each teen with their parent and the surveys they got.'
                : 'Names and addresses are hidden: your role may not read personal data.'
            }
            action={
              <DownloadMenu
                table="teens with surveys"
                screen="teen_surveys"
                title="Teens and their surveys"
                columns={[
                  { key: 'name', label: 'Teen' },
                  { key: 'age', label: 'Age', type: 'number' },
                  { key: 'panel', label: 'Panel' },
                  { key: 'parent', label: 'Parent' },
                  { key: 'parentEmail', label: 'Parent e-mail' },
                  { key: 'country', label: 'Country' },
                  { key: 'device', label: 'Device' },
                  { key: 'os', label: 'Operating system' },
                  { key: 'sent', label: 'Surveys sent', type: 'number' },
                  { key: 'opened', label: 'Opened', type: 'number' },
                  { key: 'completed', label: 'Completed', type: 'number' },
                  { key: 'last', label: 'Last survey', type: 'date' },
                ]}
                rows={list.rows.map((x) => ({
                  name: x.name,
                  age: x.age,
                  panel: x.panel.toUpperCase(),
                  parent: x.parentName,
                  parentEmail: x.parentEmail,
                  country: x.country?.toUpperCase() ?? null,
                  device: x.device,
                  os: x.os,
                  sent: x.sent,
                  opened: x.opened,
                  completed: x.completed,
                  last: x.lastSentAt,
                }))}
              />
            }
          />
          <Table
            name="teens with surveys"
            total={list.total}
            graphs="all"
            empty={
              <EmptyState title="No teens with an active permission">
                Press Refresh now to read the panels at once.
              </EmptyState>
            }
            head={[
              'Teen',
              'Age',
              'Panel',
              'Parent',
              'Country',
              'Device',
              'Operating system',
              'Surveys sent',
              'Opened',
              'Completed',
              'Last survey',
              'Mails & surveys',
            ]}
          >
            {list.rows.map((x) => (
              <tr key={x.membershipId} className="align-top">
                <td className="px-5 py-3">
                  <Link
                    className="font-medium text-accent hover:underline"
                    href={`/panellists/${x.personId}`}
                  >
                    {x.name ?? 'Teen'}
                  </Link>
                  {x.stopped ? (
                    <div className="mt-1">
                      <Badge tone="danger">Stopped by the parent</Badge>
                    </div>
                  ) : null}
                </td>
                <td className="num px-5 py-3">{x.age ?? '—'}</td>
                <td className="px-5 py-3">
                  <PanelChip panel={x.panel} />
                </td>
                <td className="px-5 py-3">
                  {x.parentName ?? 'Parent'}
                  <div className="text-[12px] text-fg-3">{x.parentEmail ?? 'address hidden'}</div>
                </td>
                <td className="px-5 py-3">{x.country ? <Country code={x.country} compact /> : '—'}</td>
                <td className="px-5 py-3">
                  <DeviceName kind={x.device} />
                </td>
                <td className="px-5 py-3">{x.os ?? '—'}</td>
                <td className="num px-5 py-3">{fmt(x.sent)}</td>
                <td className="num px-5 py-3">{fmt(x.opened)}</td>
                <td className="num px-5 py-3">{fmt(x.completed)}</td>
                <td className="px-5 py-3 text-[12px] text-fg-2">{fmtDate(x.lastSentAt)}</td>
                <td className="px-5 py-3">
                  <SentPreview target={{ member: x.membershipId }} name={x.name ?? 'this teen'} />
                </td>
              </tr>
            ))}
          </Table>
          {list.pager ? <Pager {...list.pager} path="/teens/surveys" params={{}} /> : null}
        </Card>
      </div>
    </>
  );
}
