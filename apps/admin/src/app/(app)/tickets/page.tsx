import type { Metadata } from 'next';
import Link from 'next/link';
import { AlarmClock, CheckCircle2, Clock3, Inbox, MessagesSquare, UserX } from 'lucide-react';
import type { ReactNode } from 'react';
import { api } from '@/lib/api';
import { withPanel } from '@/lib/panel';
import { Card, CardHeader, EmptyState, PageHeader, Pager, btn, fmt, input } from '@/components/ui';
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
  qs.set('status', sp.status ?? 'open_all');
  for (const k of ['priority', 'q', 'page', 'tag', 'assignedTo'] as const) if (sp[k]) qs.set(k, sp[k]!);
  const status = qs.get('status')!;
  const tag = sp.tag;
  const link = (o: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(o)) if (v) u.set(k, v);
    return `/tickets${u.size ? `?${u}` : ''}`;
  };
  return (
    <>
      <PageHeader
        eyebrow="Support"
        title="Ticket desk"
        description="Member queries for the brand picked at the top. Click a ticket to read it and reply in a side panel; tick rows to act on many at once. Replies show in the member's Support and Messages pages; nothing is e-mailed while the e-mail switches are off. Internal notes are never shown to the member."
      />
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
        }>(`/panel/tickets?${qs}`);
        // the assign picker; an older MADP API without it just leaves the picker with "Unassigned" and you
        const people = await api<{ items: Assignee[] }>('/panel/tickets/assignees').catch(() => ({
          items: [],
        }));
        const assignees = people.items;
        const c = (k: string) => d.counts[k] ?? 0;
        const s = d.summary;
        const chips: [string, string, number | null][] = [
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
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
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
                title={`${fmt(d.total)} ticket${d.total === 1 ? '' : 's'}`}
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
                <TicketBoard items={d.items} me={d.me} canReply={d.canReply} assignees={assignees} />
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
