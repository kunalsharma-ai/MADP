import type { Metadata } from 'next';
import Link from 'next/link';
import type { DataMode, MailControlView, MailQueuePage, PanelCode } from '@madp/contracts';
import { api } from '@/lib/api';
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
  Table,
  fmt,
  fmtDate,
  pill,
} from '@/components/ui';
import { MailPreview } from '@/components/sent-preview';
import { StatusReason } from '@/components/status-reason';
import { PAGE_SIZES, readPaging } from '@/lib/paging';
import { StepGuide } from '@/components/step-guide';
import { FlaskConical, Power, Send, ShieldCheck } from 'lucide-react';
import {
  CancelMail,
  ManualSend,
  MasterSwitch,
  PanelSending,
  StopAll,
  Supply360Switch,
  TestAddresses,
  TestSend,
  type VersionOption,
} from './sending-forms';

export const metadata: Metadata = { title: 'Sending control' };

const STATUS_TONE: Record<string, 'teal' | 'warn' | 'danger' | 'neutral'> = {
  sent: 'teal',
  queued: 'warn',
  held: 'warn',
  sending: 'warn',
  failed: 'danger',
  cancelled: 'neutral',
  skipped: 'neutral',
  panel_sent: 'teal',
  panel_failed: 'danger',
};
const STATUSES = [
  'queued',
  'held',
  'sent',
  'failed',
  'cancelled',
  'skipped',
  'panel_sent',
  'panel_failed',
] as const;
/** What a status is called on screen: "held" is a Supply360 mail kept back because its project is on hold or by an old project setting; the two panel ones are mails a panel sends from its own mail server. */
const STATUS_LABEL: Record<string, string> = {
  held: 'kept back',
  panel_sent: 'sent by panel',
  panel_failed: 'panel did not send',
};
const statusLabel = (s: string) => STATUS_LABEL[s] ?? s;

export default async function SendingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status as (typeof STATUSES)[number]) ? sp.status : undefined;
  const paging = readPaging(sp);
  const queueQs = new URLSearchParams({ limit: String(paging.size), page: String(paging.page) });
  if (status) queueQs.set('status', status);
  const isDay = (v?: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? '') ? v : undefined);
  const sort = ['panel', 'to', 'subject', 'status', 'when'].includes(sp.sort ?? '') ? sp.sort : undefined;
  const find = {
    q: sp.q?.trim().slice(0, 80) || undefined,
    from: isDay(sp.from),
    to: isDay(sp.to),
    sort,
    dir: sort ? (sp.dir === 'asc' ? 'asc' : 'desc') : undefined,
  };
  for (const [k, v] of Object.entries(find)) if (v) queueQs.set(k, v);
  const [view, queue, tpl] = await Promise.all([
    api<MailControlView>('/communications/sending'),
    api<MailQueuePage>(`/communications/sending/queue?${queueQs}`),
    api<{
      items: {
        id: string;
        panel: PanelCode;
        name: string;
        versions: { id: string; version: number; status: string }[];
      }[];
    }>('/communications/templates'),
  ]);
  const approved: VersionOption[] = tpl.items.flatMap((t) =>
    t.versions
      .filter((v) => v.status === 'approved')
      .map((v) => ({
        id: v.id,
        panel: t.panel,
        label: `${t.panel.toUpperCase()} · ${t.name} v${v.version}`,
      })),
  );
  const testable: VersionOption[] = tpl.items.flatMap((t) =>
    t.versions
      .filter((v) => v.status !== 'retired' && v.status !== 'rejected')
      .map((v) => ({
        id: v.id,
        panel: t.panel,
        label: `${t.panel.toUpperCase()} · ${t.name} v${v.version} (${v.status.replace('_', ' ')})`,
      })),
  );
  const anyBrandLive = view.panels.some((p) => p.live);
  // a picked page size stays when the status filter changes; the page goes back to 1
  const sizeQs = new URLSearchParams(
    Object.entries({ ...find, size: paging.size !== PAGE_SIZES[0] ? String(paging.size) : undefined }).filter(
      (e): e is [string, string] => !!e[1],
    ),
  ).toString();
  return (
    <>
      <PageHeader
        eyebrow="Engagement"
        title="Sending control"
        description="The one place that decides whether MADP's mails reach real members. Nothing goes out unless the master switch, the brand's switch and (for an automation) its own switch are on. All start off. Stop all halts everything at once."
        actions={
          <>
            <DataModeBadge mode={view.dataMode as DataMode} />
            <Badge tone={view.live ? 'teal' : 'warn'}>{view.live ? 'Live' : 'Sending off'}</Badge>
          </>
        }
      />
      <DemoBanner mode={view.dataMode as DataMode} />
      <StepGuide
        steps={[
          {
            icon: ShieldCheck,
            title: 'SMTP ready',
            body: 'Saved and switched on in Support settings (each panel its own server, or the shared one).',
            done: view.smtpReady,
          },
          {
            icon: FlaskConical,
            title: 'Test mail',
            body: 'Add your address and send yourself a test.',
            done: view.testAddresses.length > 0,
          },
          {
            icon: Power,
            title: 'One brand live',
            body: 'Turn on the master switch and one brand.',
            done: view.live && anyBrandLive,
          },
          {
            icon: Send,
            title: 'Automations live',
            body: 'On Lifecycle automations, switch on the ones you want.',
            done: false,
          },
        ]}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Master switch"
            hint="Super Admin only. Every change asks for a reason and is audited."
            action={<StopAll canSend={view.canSend} queued={view.totals.queued} />}
          />
          <div className="grid gap-3 px-5 py-4">
            <MasterSwitch live={view.live} canFlip={view.canFlip} smtpReady={view.smtpReady} />
            {view.reason ? (
              <p className="text-[12px] text-fg-3">
                Last change {fmtDate(view.updatedAt)}: {view.reason}
              </p>
            ) : null}
            <p className="text-[12px] text-fg-3">
              Waiting {fmt(view.totals.queued)} · sent {fmt(view.totals.sent)} · failed{' '}
              {fmt(view.totals.failed)} · cancelled {fmt(view.totals.cancelled)}
              {view.totals.skipped ? ` · DEMO skipped ${fmt(view.totals.skipped)}` : ''}
              {view.totals.panel_sent || view.totals.panel_failed
                ? ` · sent by a panel ${fmt(view.totals.panel_sent)}${view.totals.panel_failed ? ` (${fmt(view.totals.panel_failed)} refused)` : ''}`
                : ''}
            </p>
            {!view.smtpReady ? (
              <p className="text-[12px] text-warn">
                SMTP is not ready. Set it in{' '}
                <Link className="font-semibold underline" href="/auto-support/settings">
                  Support settings
                </Link>
                .
              </p>
            ) : null}
          </div>
        </Card>
        <Card>
          <CardHeader
            title="Test list"
            hint="Test mails go only to these addresses, never to members, even while sending is off."
          />
          <div className="grid gap-4 px-5 py-4">
            <TestAddresses addresses={view.testAddresses} canFlip={view.canFlip} />
            <TestSend versions={testable} addresses={view.testAddresses} />
          </div>
        </Card>
      </div>
      <Card className="mt-4">
        <CardHeader
          title="Brands"
          hint="Each brand has its own switch and a daily limit. Teens are never e-mailed; marketing mail only goes to members who opted in."
        />
        <ul className="divide-y divide-border">
          {view.panels.map((p) => (
            <li key={p.panel} className="grid gap-2 px-5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <PanelChip panel={p.panel as PanelCode} />
                <span className="font-medium">{p.name}</span>
                <span className="text-[12px] text-fg-3">
                  From: {p.from ?? 'not set'} ·{' '}
                  {p.smtp === 'own'
                    ? 'its own mail server'
                    : p.smtp === 'shared'
                      ? 'the shared mail server'
                      : 'no mail server ready'}
                </span>
                <span className="ml-auto text-[12px] text-fg-3">
                  Sent in 24 h {fmt(p.sentLast24h)} / {fmt(p.dailyLimit)} · waiting {fmt(p.queued)}
                </span>
              </div>
              <PanelSending
                panel={p.panel}
                name={p.name}
                live={p.live}
                dailyLimit={p.dailyLimit}
                canFlip={view.canFlip}
              />
              <p className="text-[12px] text-fg-3">
                Rules: at most {p.policy.maxPerWeek} a week and {p.policy.maxPerMonth} a month per member;
                nothing between {String(p.policy.quietStartHour).padStart(2, '0')}:00 and{' '}
                {String(p.policy.quietEndHour).padStart(2, '0')}:00 in the member&apos;s time zone.
              </p>
            </li>
          ))}
        </ul>
      </Card>
      <Card className="mt-4" id="supply360">
        <CardHeader
          title="Supply360 survey invites"
          hint="Survey mails for Supply360 projects have their own switch, so turning on birthday or newsletter mails never sends survey invites by itself."
          action={
            <Link className="text-[13px] font-semibold text-accent hover:underline" href="/supply360">
              See who got them
            </Link>
          }
        />
        <div className="grid gap-2 px-5 py-4">
          <Supply360Switch live={view.supply360.live} canFlip={view.canFlip} />
          {view.supply360.reason ? (
            <p className="text-[12px] text-fg-3">
              Last change {fmtDate(view.supply360.updatedAt)}: {view.supply360.reason}
            </p>
          ) : null}
        </div>
      </Card>
      <Card className="mt-4">
        <CardHeader
          title="Send by hand"
          hint="One mail to one member. Check first shows whether it would go and why not. For a segment or audience, use a campaign in the Engagement studio (Dry run, then Send now)."
        />
        <div className="px-5 py-4">
          <ManualSend versions={approved} canSend={view.canSend} />
        </div>
      </Card>
      <Card className="mt-4 scroll-mt-24" id="queue">
        <CardHeader
          title="Queue and log"
          hint="Every mail MADP sends: waiting, sent, failed, cancelled. Mails a panel sends itself (MFR's guardian Remind) show as sent by panel. Addresses are masked. Point at (or tap) a status to see why."
          action={
            <span className="flex flex-wrap gap-1.5">
              <Link
                className={pill(!status)}
                href={`/communications/sending${sizeQs ? `?${sizeQs}` : ''}#queue`}
              >
                All
              </Link>
              {STATUSES.map((s) => (
                <Link
                  key={s}
                  className={pill(status === s)}
                  href={`/communications/sending?status=${s}${sizeQs ? `&${sizeQs}` : ''}#queue`}
                >
                  {statusLabel(s)}
                </Link>
              ))}
            </span>
          }
        />
        <Table
          name="mails"
          total={queue.total}
          graphs="none"
          empty={
            <EmptyState title="No mails here">
              Mails appear here when they are queued. With a filter on, clear it to see the rest.
            </EmptyState>
          }
          remote={{
            path: '/communications/sending',
            params: { status, ...find, size: sp.size },
            sort: { by: sort ?? '', dir: find.dir },
            search: { param: 'q', placeholder: 'Search subject or masked address' },
            cols: {
              0: { sort: 'panel' },
              2: { sort: 'to' },
              3: { sort: 'subject' },
              4: {
                sort: 'status',
                filter: {
                  kind: 'choice',
                  param: 'status',
                  options: STATUSES.map((s) => ({ value: s, label: statusLabel(s) })),
                },
              },
              5: { sort: 'when', desc: true, filter: { kind: 'date', from: 'from', to: 'to' } },
            },
          }}
          head={['Brand', 'From', 'To', 'Subject', 'Status', 'When', '']}
        >
          {queue.items.map((m) => (
            <tr key={m.id}>
              <td className="px-5 py-2.5">
                <PanelChip panel={m.panel as PanelCode} />
              </td>
              <td className="px-5 py-2.5 text-fg-2">
                {m.source === 'automation'
                  ? `${m.automation ?? 'automation'} · day ${m.step}`
                  : m.source === 'campaign'
                    ? (m.campaign ?? 'campaign')
                    : m.source}
              </td>
              <td className="px-5 py-2.5 font-mono text-[12px]">{m.to}</td>
              <td className="max-w-72 truncate px-5 py-2.5" title={m.subject}>
                {m.subject}
              </td>
              <td className="px-5 py-2.5">
                <StatusReason
                  tone={STATUS_TONE[m.status] ?? 'neutral'}
                  badge={<Badge tone={STATUS_TONE[m.status] ?? 'neutral'}>{statusLabel(m.status)}</Badge>}
                  title={m.why.title}
                  lines={[
                    m.why.at
                      ? `${m.status === 'sent' || m.status === 'panel_sent' ? 'At' : 'Until'} ${fmtDate(m.why.at)}`
                      : null,
                    m.why.detail,
                    m.reason ? `Why it was queued: ${m.reason}` : null,
                  ]}
                  error={m.why.error}
                />
                {m.status === 'failed' ||
                m.status === 'panel_failed' ||
                (m.status === 'queued' && m.attempts > 0) ? (
                  <span className="mt-0.5 block max-w-56 truncate text-[11px] text-fg-3" title={m.why.title}>
                    {m.why.title}
                  </span>
                ) : null}
              </td>
              <td className="px-5 py-2.5 text-[12px] text-fg-2">{fmtDate(m.sentAt ?? m.notBefore)}</td>
              <td className="px-5 py-2.5 whitespace-nowrap">
                <MailPreview id={m.id} subject={m.subject} />
                {m.status === 'queued' && view.canSend ? <CancelMail id={m.id} /> : null}
              </td>
            </tr>
          ))}
        </Table>
        <Pager
          total={queue.total}
          page={queue.page}
          size={queue.size}
          sizes={PAGE_SIZES}
          path="/communications/sending"
          params={{ status, ...find, size: sp.size }}
          anchor="queue"
        />
      </Card>
    </>
  );
}
