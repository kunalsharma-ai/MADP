import type { Metadata } from 'next';
import Link from 'next/link';
import type { ChatPage, ChatThreadDetail, ChatThreadRow } from '@madp/contracts';
import { api, ApiError } from '@/lib/api';
import { withPanel } from '@/lib/panel';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Stat,
  btn,
  input,
  pill,
  fmt,
  fmtDate,
} from '@/components/ui';
import { MarkChatRead, TeamChatReply } from '@/components/team-chat-actions';
import { assigneeLabel, type Assignee } from '@/app/(app)/tickets/assign-picker';

export const metadata: Metadata = { title: 'Team chat' };

const TABS = [
  ['active', 'Needs us'],
  ['open', 'Open'],
  ['waiting', 'Waiting for member'],
  ['closed', 'Closed'],
  ['all', 'All'],
] as const;
const tone = (s: string) => (s === 'open' ? 'accent' : s === 'waiting' ? 'teal' : 'neutral');
const label = (s: string) => (s === 'waiting' ? 'waiting for member' : s);
const ID = /^[a-f0-9]{24}$/i;

export default async function TeamChatPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    unread?: string;
    late?: string;
    q?: string;
    page?: string;
    id?: string;
  }>;
}) {
  const sp = await searchParams;
  const status = TABS.some(([k]) => k === sp.status) ? (sp.status as string) : 'active';
  const unread = sp.unread === '1';
  const late = sp.late === '1';
  const search = (sp.q ?? '').trim().slice(0, 80);
  const page = Math.max(1, Math.min(10_000, Number(sp.page) || 1));
  const href = (o: { status?: string; unread?: boolean; late?: boolean; page?: number; id?: string }) => {
    const q = new URLSearchParams();
    q.set('status', o.status ?? status);
    if (o.unread ?? unread) q.set('unread', '1');
    if (o.late ?? late) q.set('late', '1');
    if (search) q.set('q', search);
    if ((o.page ?? 1) > 1) q.set('page', String(o.page));
    if (o.id) q.set('id', o.id);
    return `/team-chat?${q}`;
  };
  return (
    <>
      <PageHeader
        eyebrow="Support"
        title="Team chat"
        description="Members write to the team from the Messages page of the member area. Read and answer them here: the member sees the answer on their Messages page. Close a chat when it is done. MADP keeps no copy; every look and answer is in the audit log (without the words)."
      />
      {await withPanel(async (brand) => {
        const q = new URLSearchParams({ status, page: String(page) });
        if (unread) q.set('unread', '1');
        if (late) q.set('late', '1');
        if (search) q.set('q', search);
        let r: ChatPage;
        try {
          r = await api<ChatPage>(`/panel/chat/threads?${q}`);
        } catch (e) {
          if (e instanceof ApiError && e.status === 501)
            return (
              <Card>
                <EmptyState title={`${brand.toUpperCase()} has no team chat`}>
                  {brand === 'mfr'
                    ? 'The MFR backend that runs now does not offer the team chat yet. When its update is deployed (it already has the chat), press Check contract on Panel connections and this screen fills in by itself.'
                    : `${brand.toUpperCase()} members reach the team through the help desk instead: their questions land on the Support inbox, and the ones automation can't solve go to the Ticket desk.`}{' '}
                  <Link href="/tickets" className="font-semibold text-accent hover:underline">
                    Open the Ticket desk
                  </Link>
                </EmptyState>
              </Card>
            );
          throw e;
        }
        const detail: ChatThreadDetail | null =
          sp.id && ID.test(sp.id) ? await api<ChatThreadDetail>(`/panel/chat/threads/${sp.id}`) : null;
        const people = detail
          ? await api<{ items: Assignee[]; me: string }>('/panel/tickets/assignees').catch(() => ({
              items: [] as Assignee[],
              me: '',
            }))
          : { items: [] as Assignee[], me: '' };
        const pages = Math.max(1, Math.ceil(r.total / (r.pageSize || 30)));
        const s = r.summary;
        return (
          <div className="flex flex-col gap-5">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat
                label="Unread"
                value={fmt(s.unread)}
                tone="accent"
                hint="Chats with member messages nobody read yet."
              />
              <Stat
                label="Open"
                value={fmt(s.open)}
                hint="The member wrote last; the team has not answered."
              />
              <Stat
                label="Waiting for member"
                value={fmt(s.waiting)}
                tone="teal"
                hint="The team answered last."
              />
              <Stat
                label="Late"
                value={fmt(s.late)}
                tone={s.late ? 'accent' : undefined}
                hint={`Open and unanswered for more than ${s.lateHours} hours.`}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {TABS.map(([k, l]) => (
                <Link key={k} href={href({ status: k, page: 1 })} className={pill(k === status)}>
                  {l}
                  {k === 'open' || k === 'waiting' || k === 'closed' ? (
                    <span className="ml-1 opacity-70">{s[k]}</span>
                  ) : null}
                </Link>
              ))}
              <span className="mx-1 h-5 w-px bg-border" aria-hidden />
              <Link href={href({ unread: !unread, page: 1 })} className={pill(unread)}>
                Unread only
              </Link>
              <Link href={href({ late: !late, page: 1 })} className={pill(late)}>
                Late only
              </Link>
              <form action="/team-chat" className="ml-auto flex gap-1.5">
                <input type="hidden" name="status" value={status} />
                <input
                  className={`${input} w-56 py-1 text-[12.5px]`}
                  name="q"
                  defaultValue={search}
                  placeholder="Name, e-mail or words"
                  aria-label="Search chats"
                />
                <button className={btn.secondary} type="submit">
                  Search
                </button>
              </form>
            </div>
            <div className={detail ? 'grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]' : ''}>
              <Card>
                <CardHeader
                  title={`${fmt(r.total)} chats`}
                  hint={`${brand.toUpperCase()} · newest activity first · page ${r.page} of ${pages}`}
                />
                {r.items.length === 0 ? (
                  <EmptyState title={status === 'active' ? 'Nobody is waiting' : 'Nothing here'}>
                    {status === 'active'
                      ? 'When a member writes from the Messages page, the chat shows up here.'
                      : null}
                  </EmptyState>
                ) : (
                  <ul className="divide-y divide-border">
                    {r.items.map((x: ChatThreadRow) => (
                      <li key={x.id}>
                        <Link
                          href={href({ page, id: x.id })}
                          className={`flex flex-col gap-1 px-5 py-3 hover:bg-surface-2 ${x.id === detail?.id ? 'bg-surface-2' : ''}`}
                        >
                          <span className="flex flex-wrap items-center gap-2 text-[13px]">
                            <strong className={x.unread ? 'text-fg' : 'font-medium text-fg-2'}>
                              {x.member?.name || 'Member'}
                            </strong>
                            <Badge tone={tone(x.status)}>{label(x.status)}</Badge>
                            {x.unread ? <Badge tone="accent">{x.unread} new</Badge> : null}
                            {x.late ? <Badge tone="danger">late</Badge> : null}
                            {x.topic ? <span className="text-[11px] text-fg-3">{x.topic}</span> : null}
                            <span className="ml-auto text-[11px] text-fg-3">
                              {x.last?.at ? fmtDate(x.last.at) : ''}
                            </span>
                          </span>
                          <span className="line-clamp-1 text-[12px] text-fg-2">
                            {x.last?.from === 'team' ? 'Team: ' : ''}
                            {x.last?.text}
                          </span>
                          <span className="text-[11px] text-fg-3">
                            {x.member?.email || ''}
                            {x.assignedTo ? ` · ${x.assignedTo}` : ''}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
                {pages > 1 ? (
                  <div className="flex items-center justify-between border-t border-border px-5 py-3 text-[12.5px]">
                    {r.page > 1 ? (
                      <Link className="text-accent hover:underline" href={href({ page: r.page - 1 })}>
                        ← Previous page
                      </Link>
                    ) : (
                      <span />
                    )}
                    {r.page < pages ? (
                      <Link className="text-accent hover:underline" href={href({ page: r.page + 1 })}>
                        Next page →
                      </Link>
                    ) : null}
                  </div>
                ) : null}
              </Card>
              {detail ? (
                <Card>
                  <MarkChatRead id={detail.id} unread={detail.unread} />
                  <CardHeader
                    title={detail.member?.name || 'Member'}
                    hint={`${detail.member?.email || 'no e-mail'}${detail.member?.country ? ` · ${detail.member.country}` : ''}${detail.segment ? ` · ${detail.segment}` : ''} · ${label(detail.status)} · ${assigneeLabel(detail.assignedTo, people.items, people.me)}`}
                    action={
                      <span className="flex gap-3 text-[12.5px]">
                        {detail.member?.id ? (
                          <Link className="text-accent hover:underline" href={`/members/${detail.member.id}`}>
                            Open the member
                          </Link>
                        ) : null}
                        <Link className="text-fg-3 hover:text-fg" href={href({ page })}>
                          Close
                        </Link>
                      </span>
                    }
                  />
                  <div className="flex max-h-[32rem] flex-col gap-2 overflow-y-auto px-5 py-4">
                    {detail.more ? (
                      <p className="text-center text-[11px] text-fg-3">Older messages are on the panel.</p>
                    ) : null}
                    {detail.conversation.map((m) => (
                      <div
                        key={m.id}
                        className={`max-w-[85%] rounded-xl border px-3 py-2 text-[13px] ${
                          m.from === 'team'
                            ? 'self-end border-accent/30 bg-[color-mix(in_oklab,var(--accent)_8%,transparent)]'
                            : 'self-start border-border bg-surface-2'
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words">{m.text}</p>
                        <p className="mt-1 text-[10.5px] text-fg-3">
                          {m.from === 'team' ? m.agent || 'Team' : detail.member?.name || 'Member'} ·{' '}
                          {fmtDate(m.at)}
                          {m.from === 'team' && m.readAt ? ' · seen' : ''}
                        </p>
                      </div>
                    ))}
                  </div>
                  <TeamChatReply
                    id={detail.id}
                    status={detail.status}
                    assignedTo={detail.assignedTo}
                    assignees={people.items}
                    me={people.me}
                  />
                </Card>
              ) : null}
            </div>
          </div>
        );
      })}
    </>
  );
}
