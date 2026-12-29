import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AlarmClock, Bot, CheckCircle2, FilePenLine, Inbox, UserRound, Users } from 'lucide-react';
import { api } from '@/lib/api';
import {
  Badge,
  Card,
  EmptyState,
  PageHeader,
  Pager,
  Table,
  fmt,
  fmtDate,
  input,
  pill,
} from '@/components/ui';
import { SubNav } from './sub-nav';
import { PANEL_LABEL, STATUS_TONE, words } from './shared';

export const metadata: Metadata = { title: 'Automated support' };

interface Row {
  id: number;
  ticketNo: string;
  panel: string;
  dataMode: 'demo' | 'live';
  member: string;
  memberId: string;
  category: string;
  subCategory: string | null;
  intent: string | null;
  status: string;
  mode: 'AUTO' | 'HUMAN';
  handoffReason: string | null;
  priority: number;
  assigned: string | null;
  assignedToMe: boolean;
  lockedBy: string | null;
  slaDueAt: string | null;
  slaBreached: boolean;
  draft: boolean;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}
interface Summary {
  open: number;
  needsHuman: number;
  mine: number;
  breached: number;
  drafts: number;
  autoToday: number;
  newToday: number;
  demoTickets: number;
}

const VIEWS: [string, string][] = [
  ['', 'Everything'],
  ['needs_human', 'Needs a person'],
  ['mine', 'Mine'],
  ['breach', 'Reply overdue'],
  ['drafts', 'Drafts to approve'],
  ['auto', 'Automatic'],
  ['open', 'Open'],
  ['solved', 'Solved'],
];

function Tile({
  href,
  label,
  value,
  hint,
  icon,
  tint,
  active,
}: {
  href: string;
  label: string;
  value: number;
  hint: string;
  icon: ReactNode;
  tint: [string, string];
  active: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? 'true' : undefined}
      className={`rise group flex items-center gap-3 rounded-2xl border bg-surface px-4 py-3 shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift ${active ? 'border-accent ring-2 ring-accent/30' : 'border-border/80'}`}
    >
      <span
        className="grid size-11 shrink-0 place-items-center rounded-xl text-white shadow-[0_8px_18px_-10px_rgba(0,0,0,0.5)] transition group-hover:scale-105"
        style={{ backgroundImage: `linear-gradient(135deg, ${tint[0]}, ${tint[1]})` }}
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-[12px] font-medium text-fg-3">{label}</span>
        <span className="num block text-[22px] font-semibold leading-tight text-fg">{fmt(value)}</span>
        <span className="block text-[11px] leading-snug text-fg-3">{hint}</span>
      </span>
    </Link>
  );
}

export default async function AutoSupportInbox({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  for (const k of ['view', 'panel', 'intent', 'priority', 'q', 'page', 'status'] as const)
    if (sp[k]) qs.set(k, sp[k]!);
  const [s, d] = await Promise.all([
    api<Summary>('/support/desk/summary'),
    api<{ rows: Row[]; total: number; page: number; pageSize: number }>(`/support/desk/tickets?${qs}`),
  ]);
  const view = sp.view ?? '';
  const link = (o: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ panel: sp.panel, q: sp.q, ...o })) if (v) u.set(k, v);
    return `/auto-support${u.size ? `?${u}` : ''}`;
  };
  return (
    <>
      <PageHeader
        eyebrow="Automated support"
        title="Support inbox"
        description="Member tickets from all three panels. Rules answer most of them in seconds from the member's own data; the rest wait here for a person. Open a ticket to see why the engine did what it did, take it over, or reply."
      />
      <SubNav />
      {s.demoTickets ? (
        <p className="mb-3 rounded-xl border border-demo/30 bg-demo-soft px-4 py-2 text-[12.5px] text-demo">
          {fmt(s.demoTickets)} DEMO tickets are listed below with a DEMO badge. They are never counted in the
          live tiles or reports.
        </p>
      ) : null}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
        <Tile
          href={link({ view: 'needs_human' })}
          active={view === 'needs_human'}
          label="Needs a person"
          value={s.needsHuman}
          hint="Handed over or taken over"
          icon={<UserRound className="size-5" aria-hidden />}
          tint={['#f97316', '#f43f5e']}
        />
        <Tile
          href={link({ view: 'mine' })}
          active={view === 'mine'}
          label="Mine"
          value={s.mine}
          hint="Assigned to you"
          icon={<Users className="size-5" aria-hidden />}
          tint={['var(--v1)', 'var(--v2)']}
        />
        <Tile
          href={link({ view: 'breach' })}
          active={view === 'breach'}
          label="Reply overdue"
          value={s.breached}
          hint="Past the promised time"
          icon={<AlarmClock className="size-5" aria-hidden />}
          tint={['#ef4444', '#f97316']}
        />
        <Tile
          href={link({ view: 'drafts' })}
          active={view === 'drafts'}
          label="Drafts to approve"
          value={s.drafts}
          hint="Approval mode"
          icon={<FilePenLine className="size-5" aria-hidden />}
          tint={['#eab308', '#f97316']}
        />
        <Tile
          href={link({ view: 'open' })}
          active={view === 'open'}
          label="Open"
          value={s.open}
          hint={`${fmt(s.newToday)} new today`}
          icon={<Inbox className="size-5" aria-hidden />}
          tint={['#0ea5e9', '#3b82f6']}
        />
        <Tile
          href={link({ view: 'solved' })}
          active={view === 'solved'}
          label="Solved automatically today"
          value={s.autoToday}
          hint="No person needed"
          icon={<CheckCircle2 className="size-5" aria-hidden />}
          tint={['#10b981', '#14b8a6']}
        />
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-2 px-5 pt-4" role="tablist" aria-label="Views">
          {VIEWS.map(([k, label]) => (
            <Link
              key={k || 'all'}
              role="tab"
              aria-selected={view === k}
              href={link({ view: k || undefined })}
              className={pill(view === k)}
            >
              {label}
            </Link>
          ))}
        </div>
        <form className="flex flex-wrap items-end gap-2 px-5 py-3" action="/auto-support">
          {view ? <input type="hidden" name="view" value={view} /> : null}
          <label className="min-w-[200px] flex-1 text-[12px] text-fg-3">
            Ticket number or member id
            <input name="q" defaultValue={sp.q ?? ''} className={input} placeholder="T2O-2612-00451" />
          </label>
          <label className="w-40 text-[12px] text-fg-3">
            Panel
            <select name="panel" defaultValue={sp.panel ?? ''} className={input}>
              <option value="">All panels</option>
              {Object.entries(PANEL_LABEL).map(([c, n]) => (
                <option key={c} value={c}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="w-28 text-[12px] text-fg-3">
            Intent
            <input name="intent" defaultValue={sp.intent ?? ''} className={input} placeholder="R1" />
          </label>
          <label className="w-28 text-[12px] text-fg-3">
            Priority
            <select name="priority" defaultValue={sp.priority ?? ''} className={input}>
              <option value="">Any</option>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <button className="rounded-xl border border-border bg-surface px-3 py-2 text-sm font-semibold shadow-soft hover:bg-surface-2">
            Filter
          </button>
        </form>
        {d.rows.length === 0 ? (
          <EmptyState title="No tickets here">
            Nothing matches this view. Tickets arrive once a panel&apos;s Help page sends them to MADP.
          </EmptyState>
        ) : (
          <Table head={['Ticket', 'Panel', 'Topic', 'Status', 'Who', 'Reply due', 'Updated']}>
            {d.rows.map((r) => (
              <tr key={r.id}>
                <td className="px-5 py-3">
                  <Link href={`/auto-support/${r.id}`} className="font-semibold text-accent hover:underline">
                    {r.ticketNo}
                  </Link>
                  <div className="mt-0.5 flex flex-wrap gap-1">
                    {r.dataMode === 'demo' ? <Badge tone="demo">DEMO</Badge> : null}
                    {r.priority <= 2 ? (
                      <Badge tone="danger">P{r.priority}</Badge>
                    ) : (
                      <Badge>P{r.priority}</Badge>
                    )}
                    {r.draft ? <Badge tone="warn">Draft</Badge> : null}
                    {r.tags.includes('sensitive') ? <Badge tone="danger">Sensitive</Badge> : null}
                  </div>
                </td>
                <td className="px-5 py-3 text-fg-2">{r.panel.toUpperCase()}</td>
                <td className="max-w-[260px] px-5 py-3">
                  <span className="font-medium">{r.intent ?? '—'}</span>{' '}
                  <span className="text-fg-3">{[r.category, r.subCategory].filter(Boolean).join(' › ')}</span>
                  <div className="text-[11px] text-fg-3">{r.member}</div>
                </td>
                <td className="px-5 py-3">
                  <Badge tone={STATUS_TONE[r.status] ?? 'neutral'}>{words(r.status)}</Badge>
                  {r.mode === 'HUMAN' && r.handoffReason ? (
                    <div className="mt-0.5 text-[11px] text-fg-3">{words(r.handoffReason)}</div>
                  ) : null}
                </td>
                <td className="px-5 py-3 text-[12px]">
                  {r.mode === 'AUTO' ? (
                    <span className="inline-flex items-center gap-1 text-teal">
                      <Bot className="size-3.5" aria-hidden /> Automatic
                    </span>
                  ) : (
                    <span className="text-fg-2">{r.assigned ?? 'Unassigned'}</span>
                  )}
                  {r.lockedBy ? <div className="text-[11px] text-warn">Open by {r.lockedBy}</div> : null}
                </td>
                <td
                  className={`px-5 py-3 text-[12px] ${r.slaBreached ? 'font-semibold text-danger' : 'text-fg-2'}`}
                >
                  {r.slaDueAt ? fmtDate(r.slaDueAt) : '—'}
                </td>
                <td className="px-5 py-3 text-[12px] text-fg-3">{fmtDate(r.updatedAt)}</td>
              </tr>
            ))}
          </Table>
        )}
        <div className="px-5 py-3">
          <Pager total={d.total} page={d.page} size={d.pageSize} path="/auto-support" params={sp} />
        </div>
      </Card>
    </>
  );
}
