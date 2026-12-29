import type { Metadata } from 'next';
import Link from 'next/link';
import { AlarmClock, CheckCircle2, Clock3, Headset, Inbox, MessagesSquare, UserX } from 'lucide-react';
import { handoffLabel } from '@madp/contracts';
import type { ReactNode } from 'react';
import { api } from '@/lib/api';
import { withPanel } from '@/lib/panel';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Pager,
  btn,
  fmt,
  fmtDate,
  input,
} from '@/components/ui';
import { DownloadMenu } from '@/components/files';
import { scopeText } from '@/lib/export-scope';
import { TicketBoard, type TicketRow } from './ticket-board';
import type { Assignee } from './assign-picker';

export const metadata: Metadata = { title: 'Ticket desk' };

type Tone = 'accent' | 'warn' | 'danger' | 'teal' | 'neutral';
const TONE: Record<Tone, string> = {
  accent: 'text-accent bg-[color-mix(in_oklab,var(--accent)_12%,transparent)]',
  warn: 'text-warn bg-[color-mix(in_oklab,var(--warn)_14%,transparent)]',
  danger: 'text-danger bg-[color-mix(in_oklab,var(--danger)_12%,transparent)]',
  teal: 'text-teal bg-[color-mix(in_oklab,var(--teal)_12%,transparent)]',
  neutral: 'text-fg-2 bg-surface-2',
};

/** One summary tile: a count that is also a filter. */
function Tile({
  href,
  label,
  value,
  hint,
  icon,
  tone,
  active,
}: {
  href: string;
  label: string;
  value: number;
  hint: string;
  icon: ReactNode;
  tone: Tone;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? 'true' : undefined}
      className={`rise group flex items-center gap-3 rounded-2xl border bg-surface px-4 py-3 shadow-soft transition hover:-translate-y-0.5 hover:shadow-md ${
        active ? 'border-accent ring-2 ring-accent/30' : 'border-border/80'
      }`}
    >
      <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${TONE[tone]}`}>{icon}</span>
      <span className="min-w-0">
        <span className="block text-[12px] font-medium text-fg-3">{label}</span>
        <span
          className={`num block text-[22px] font-semibold leading-tight ${value && tone !== 'neutral' && tone !== 'teal' ? TONE[tone].split(' ')[0] : 'text-fg'}`}
        >
          {fmt(value)}
        </span>
        <span className="block text-[11px] leading-snug text-fg-3">{hint}</span>
      </span>
    </Link>
  );
}

/** A Support inbox ticket that automation handed to a person (GET /support/desk/tickets?view=needs_human). */
interface Handover {
  id: number;
  ticketNo: string;
  dataMode: string;
  member: string;
  category: string;
  subCategory: string | null;
  status: string;
  handoffReason: string | null;
  priority: number;
  assigned: string | null;
  slaDueAt: string | null;
  slaBreached: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * Tickets automation could not solve, from MADP's Support inbox, shown on the Ticket desk so the team works one list
 * (Kunal, 9 Dec 2026). Reply opens the ticket in the Support inbox screen, where MADP fills the member's details.
 */
function Handovers({ rows, total }: { rows: Handover[]; total: number }) {
  return (
    <Card className="border-[var(--v2)]/40">
      <CardHeader
        title={`${fmt(total)} handed over by automation`}
        hint="Support inbox tickets automation could not solve, or where the member asked for the team. Open one to reply; the member sees it on the panel's Help page."
        action={
          <Link href="/auto-support?view=needs_human" className={btn.ghost}>
            Open Support inbox
          </Link>
        }
      />
      <ul className="divide-y divide-border text-[13px]">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5">
            <Link
              href={`/auto-support/${r.id}`}
              className="font-mono text-[12px] font-semibold text-accent hover:underline"
            >
              {r.ticketNo}
            </Link>
            <span className="min-w-0 flex-1 truncate">
              {r.category}
              {r.subCategory ? ` · ${r.subCategory}` : ''} <span className="text-fg-3">· {r.member}</span>
            </span>
            <span className="text-[12px] text-fg-2">{handoffLabel(r.handoffReason)}</span>
            {r.priority <= 2 ? <Badge tone="danger">P{r.priority}</Badge> : <Badge>P{r.priority}</Badge>}
            {r.slaBreached ? <Badge tone="danger">Late</Badge> : null}
            <span className="text-[12px] text-fg-3">{r.assigned ?? 'Unassigned'}</span>
            <span className="text-[12px] text-fg-3">{fmtDate(r.updatedAt)}</span>
            <Link href={`/auto-support/${r.id}`} className={btn.secondary}>
              Open and reply
            </Link>
          </li>
        ))}
      </ul>
      {total > rows.length ? (
        <p className="px-5 pb-3 text-[12px] text-fg-3">
          Showing the first {fmt(rows.length)}.{' '}
          <Link href="/auto-support?view=needs_human" className="font-semibold text-accent hover:underline">
            See all in the Support inbox
          </Link>
        </p>
      ) : null}
    </Card>
  );
}

interface Summary {
  overdue: number;
  resolvedToday: number;
  accountDeletion?: number;
  overdueHours: number;
}

export default async function TicketsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  // "Needs a person" (the default): the panel's tickets that are not resolved, plus Support inbox hand-overs.
  const status = sp.status ?? 'needs_person';
  qs.set('status', status === 'needs_person' ? 'open_all' : status);
  for (const k of ['priority', 'q', 'page', 'tag', 'assignedTo'] as const) if (sp[k]) qs.set(k, sp[k]!);
  const tag = sp.tag;
  const link = (o: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(o)) if (v) u.set(k, v);
    return `/tickets${u.size ? `?${u}` : ''}`;
  };
  // Support inbox hand-overs (MADP's own tickets), read before the panel so they show even when the panel's own
  // ticket API is not connected or slow; null when the admin cannot read them or the inbox is not set up.
  const inbox = await api<{ rows: Handover[]; total: number }>(
    '/support/desk/tickets?view=needs_human',
  ).catch(() => null);
  const showHandovers =
    !!inbox && inbox.rows.length > 0 && (status === 'needs_person' || status === 'open_all') && !tag;
  return (
    <>
      <PageHeader
        eyebrow="Support"
        title="Ticket desk"
        description="Member queries for the brand picked at the top that need a person: the panel's own tickets, and Support inbox tickets that automation could not solve or where the member asked for the team. Click a ticket to read it and reply in a side panel; tick rows to act on many at once. Replies show in the member's Support and Messages pages; nothing is e-mailed while the e-mail switches are off. Internal notes are never shown to the member."
      />
      {showHandovers && inbox ? (
        <div className="mb-4">
          <Handovers rows={inbox.rows} total={inbox.total} />
        </div>
      ) : null}
      {await withPanel(async () => {
        const d = await api<{
          items: TicketRow[];
          total: number;
          page: number;
          pageSize?: number;
          counts: Record<string, number>;
          summary?: Summary;
          teensHidden: boolean;
          me: string;
          canReply: boolean;
          canUnmask?: boolean;
        }>(`/panel/tickets?${qs}`);
        // the assign picker; an older MADP API without it just leaves the picker with "Unassigned" and you
        const people = await api<{ items: Assignee[] }>('/panel/tickets/assignees').catch(() => ({
          items: [],
        }));
        const assignees = people.items;
        const handovers = inbox?.total ?? 0;
        const c = (k: string) => d.counts[k] ?? 0;
        const s = d.summary;
        const chips: [string, string, number | null][] = [
          ['needs_person', 'Needs a person', c('new') + c('open') + c('pending') + handovers],
          ['open_all', 'Not resolved', c('new') + c('open') + c('pending')],
          ['new', 'New', c('new')],
          ['open', 'Open', c('open')],
          ['pending', 'Pending', c('pending')],
          ['overdue', 'Overdue', s?.overdue ?? null],
          ['resolved', 'Resolved', c('resolved')],
          ['closed', 'Closed', c('closed')],
        ];
        return (
          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4 2xl:grid-cols-7">
              <Tile
                href={link({ status: 'needs_person' })}
                active={status === 'needs_person' && !tag}
                label="Needs a person"
                value={c('new') + c('open') + c('pending') + handovers}
                hint={`${fmt(handovers)} from automation`}
                icon={<Headset className="size-5" aria-hidden />}
                tone={handovers ? 'danger' : 'accent'}
              />
              <Tile
                href={link({ status: 'new' })}
                active={status === 'new' && !tag}
                label="New"
                value={c('new')}
                hint="Not picked up yet"
                icon={<Inbox className="size-5" aria-hidden />}
                tone="accent"
              />
              <Tile
                href={link({ status: 'open' })}
                active={status === 'open' && !tag}
                label="Open"
                value={c('open')}
                hint="Being worked on"
                icon={<MessagesSquare className="size-5" aria-hidden />}
                tone="accent"
              />
              <Tile
                href={link({ status: 'pending' })}
                active={status === 'pending' && !tag}
                label="Pending"
                value={c('pending')}
                hint="Waiting on the member"
                icon={<Clock3 className="size-5" aria-hidden />}
                tone="warn"
              />
              <Tile
                href={link({ status: 'overdue' })}
                active={status === 'overdue'}
                label="Overdue"
                value={s?.overdue ?? 0}
                hint={`New or open over ${s?.overdueHours ?? 48} h`}
                icon={<AlarmClock className="size-5" aria-hidden />}
                tone="danger"
              />
              <Tile
                href={link({ status: 'open_all', tag: 'account_deletion' })}
                active={tag === 'account_deletion'}
                label="Account deletion"
                value={s?.accountDeletion ?? 0}
                hint="Asks to close an account"
                icon={<UserX className="size-5" aria-hidden />}
                tone="danger"
              />
              <Tile
                href={link({ status: 'resolved' })}
                active={status === 'resolved' && !tag}
                label="Resolved today"
                value={s?.resolvedToday ?? 0}
                hint={`${fmt(c('resolved'))} resolved in all`}
                icon={<CheckCircle2 className="size-5" aria-hidden />}
                tone="teal"
              />
            </div>
            <Card>
              <div
                className="flex flex-wrap items-center gap-2 px-5 pt-4"
                role="tablist"
                aria-label="Ticket status"
              >
                {chips.map(([k, label, n]) => (
                  <Link
                    key={k}
                    role="tab"
                    aria-selected={status === k && !tag}
                    href={link({ status: k, priority: sp.priority, q: sp.q })}
                    className={`rounded-full border px-3 py-1 text-[12px] font-medium transition ${
                      status === k && !tag
                        ? 'border-accent bg-accent text-white'
                        : 'border-border bg-surface text-fg-2 hover:border-accent/50 hover:text-fg'
                    }`}
                  >
                    {label}
                    {n !== null ? <span className="num ml-1.5 opacity-80">{fmt(n)}</span> : null}
                  </Link>
                ))}
                <span className="mx-1 h-5 w-px bg-border" aria-hidden />
                {(
                  [
                    ['account_deletion', 'Account deletion'],
                    ['duplicate', 'Possible duplicates'],
                  ] as const
                ).map(([k, label]) => (
                  <Link
                    key={k}
                    href={tag === k ? link({ status }) : link({ status: 'open_all', tag: k })}
                    aria-pressed={tag === k}
                    className={`rounded-full border px-3 py-1 text-[12px] font-medium transition ${
                      tag === k
                        ? 'border-danger bg-danger text-white'
                        : 'border-border bg-surface text-fg-2 hover:border-danger/50 hover:text-fg'
                    }`}
                  >
                    {label}
                  </Link>
                ))}
              </div>
              <form className="flex flex-wrap items-end gap-3 px-5 py-4 text-[13px]" method="get">
                <input type="hidden" name="status" value={status} />
                {tag ? <input type="hidden" name="tag" value={tag} /> : null}
                <label className="grow">
                  <span className="sr-only">Search</span>
                  <input
                    name="q"
                    defaultValue={sp.q}
                    className={`${input} w-full`}
                    placeholder="Search subject, ticket no., name or e-mail"
                  />
                </label>
                <label>
                  <span className="sr-only">Priority</span>
                  <select
                    name="priority"
                    defaultValue={sp.priority ?? ''}
                    className={input}
                    aria-label="Priority"
                  >
                    <option value="">Any priority</option>
                    {['urgent', 'high', 'normal', 'low'].map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="sr-only">Assigned to</span>
                  <select
                    name="assignedTo"
                    defaultValue={sp.assignedTo ?? ''}
                    className={input}
                    aria-label="Assigned to"
                  >
                    <option value="">Anyone</option>
                    <option value="none">Unassigned</option>
                    {assignees.map((a) => (
                      <option key={a.email} value={a.email}>
                        {a.name}
                        {a.email === d.me ? ' (you)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <button className={btn.primary}>Search</button>
                {sp.q || sp.priority || sp.assignedTo || tag ? (
                  <Link href={link({ status })} className={btn.ghost}>
                    Clear
                  </Link>
                ) : null}
              </form>
            </Card>
            <Card>
              <CardHeader
                title={`${fmt(d.total)} ${status === 'needs_person' ? 'panel ' : ''}ticket${d.total === 1 ? '' : 's'}`}
                action={
                  <DownloadMenu
                    screen="tickets"
                    title="Ticket desk"
                    subtitle={scopeText({
                      status,
                      priority: sp.priority,
                      search: sp.q,
                      page: sp.page,
                    })}
                    columns={[
                      { key: 'no', label: 'Ticket no.' },
                      { key: 'subject', label: 'Subject' },
                      { key: 'name', label: 'From' },
                      { key: 'email', label: 'E-mail' },
                      { key: 'phone', label: 'Phone' },
                      { key: 'segment', label: 'Segment' },
                      { key: 'category', label: 'Category' },
                      { key: 'priority', label: 'Priority' },
                      { key: 'status', label: 'Status' },
                      { key: 'tags', label: 'Tags' },
                      { key: 'assigned', label: 'Assigned' },
                      { key: 'age', label: 'Age (hours)', type: 'number' },
                      { key: 'opened', label: 'Opened', type: 'date' },
                    ]}
                    rows={d.items.map((t) => ({
                      no: t.no,
                      subject: t.subject,
                      name: t.from.name,
                      email: t.from.email,
                      phone: t.from.phone ?? '',
                      segment: t.member?.segment ?? '',
                      category: t.category,
                      priority: t.priority,
                      status: t.status,
                      tags: (t.tags ?? []).join(', '),
                      assigned: t.assignedTo ?? '',
                      age: t.ageHours,
                      opened: t.createdAt,
                    }))}
                  />
                }
                hint={
                  d.teensHidden
                    ? 'Tickets from teens are hidden: your role has no teen access on this brand.'
                    : 'Click a subject to open it here. Tick rows for bulk actions.'
                }
              />
              {d.items.length === 0 ? (
                <EmptyState title="No tickets here">
                  {status === 'overdue'
                    ? 'Nothing is waiting too long. Well done.'
                    : 'Try another status or clear the search.'}
                </EmptyState>
              ) : (
                <TicketBoard
                  items={d.items}
                  me={d.me}
                  canReply={d.canReply}
                  canUnmask={d.canUnmask ?? false}
                  assignees={assignees}
                />
              )}
              <Pager
                total={d.total}
                page={d.page || 1}
                size={d.pageSize || 50}
                path="/tickets"
                params={{ status, priority: sp.priority, q: sp.q, tag, assignedTo: sp.assignedTo }}
              />
            </Card>
          </div>
        );
      })}
    </>
  );
}
