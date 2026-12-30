import type { Metadata } from 'next';
import Link from 'next/link';
import type { ConnectSupportPage, ConnectSupportThread, SessionUser } from '@madp/contracts';
import { Megaphone } from 'lucide-react';
import { may } from '@/lib/access';
import { api, ApiError, currentBrand } from '@/lib/api';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Pager,
  Stat,
  btn,
  fmt,
  fmtDate,
  input,
  pill,
} from '@/components/ui';
import { Conversation, KeepFresh, MemberPoll, Reactions, SupportReply } from './chat';
import { fileSize } from './files';

export const metadata: Metadata = { title: 'SampConnect support' };

const TABS = [
  ['waiting', 'Needs an answer'],
  ['late', 'Late'],
  ['open', 'Open'],
  ['closed', 'Resolved'],
  ['all', 'All'],
] as const;
const WHO = [
  ['all', 'Everybody’s chats'],
  ['me', 'My chats'],
  ['none', 'Nobody’s yet'],
] as const;
const CHAT = /^[a-z][a-z0-9-]{1,23}:[^\s/?#]{1,128}$/;
const team = (panel: string) => `${panel.toUpperCase()} Support Team`;

export default async function ConnectSupportScreen({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; who?: string; q?: string; page?: string; id?: string }>;
}) {
  const sp = await searchParams;
  const state = TABS.find(([k]) => k === sp.state)?.[0] ?? 'waiting';
  const who = WHO.find(([k]) => k === sp.who)?.[0] ?? 'all';
  const search = (sp.q ?? '').trim().slice(0, 80);
  const page = Math.max(1, Math.min(10_000, Number(sp.page) || 1));
  const href = (o: { state?: string; who?: string; page?: number; id?: string }) => {
    const q = new URLSearchParams({ state: o.state ?? state });
    if ((o.who ?? who) !== 'all') q.set('who', o.who ?? who);
    if (search) q.set('q', search);
    if ((o.page ?? 1) > 1) q.set('page', String(o.page));
    if (o.id) q.set('id', o.id);
    return `/connect-support?${q}`;
  };
  const user = await api<SessionUser>('/auth/me');
  const header = (
    <PageHeader
      eyebrow="SampConnect"
      title="SampConnect support"
      description="Members ask “T2O Support Team”, “MFR Support Team” and “MHO Support Team” in SampConnect. Read the questions of all panels here and answer them: the member sees the team’s name, never yours."
      actions={
        may(user, 'connect_broadcast', 'create') ? (
          <Link href="/connect-support/everybody" className={btn.primary}>
            <Megaphone className="size-4" aria-hidden /> Message to everybody
          </Link>
        ) : null
      }
    />
  );
  const brand = await currentBrand();
  let r: ConnectSupportPage;
  let open: ConnectSupportThread | null = null;
  try {
    // the open chat first: reading it takes it off the unread count of the list
    if (sp.id && CHAT.test(sp.id))
      open = await api<ConnectSupportThread>(`/connect/support/${encodeURIComponent(sp.id)}`).catch((e) => {
        // the other panel was picked at the top while a chat was open
        if (e instanceof ApiError && (e.status === 403 || e.status === 404)) return null;
        throw e;
      });
    r = await api<ConnectSupportPage>(
      `/connect/support?${new URLSearchParams({ state, who, page: String(page), ...(search ? { q: search } : {}) })}`,
    );
  } catch (e) {
    if (!(e instanceof ApiError) || ![403, 409, 502, 503, 504].includes(e.status)) throw e;
    return (
      <>
        {header}
        <Card>
          <EmptyState
            title={e.status === 503 ? 'SampConnect is not connected yet' : 'Not available right now'}
          >
            {e.message}
          </EmptyState>
        </Card>
      </>
    );
  }
  return (
    <>
      <KeepFresh />
      {header}
      <div className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            label="Need an answer"
            value={fmt(r.counts.waiting)}
            tone="accent"
            hint="The member wrote last."
          />
          <Stat
            label="Late"
            value={fmt(r.counts.late)}
            tone={r.counts.late ? 'accent' : undefined}
            hint="Waiting for more than 24 hours."
          />
          <Stat label="Open" value={fmt(r.counts.open)} hint="Not resolved yet, answered or not." />
          <Stat
            label="Resolved"
            value={fmt(r.counts.closed)}
            tone="teal"
            hint="A new message opens it again."
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {TABS.map(([k, l]) => (
            <Link key={k} href={href({ state: k })} className={pill(k === state)}>
              {l}
            </Link>
          ))}
          <span className="mx-1 h-5 w-px bg-border" aria-hidden />
          {WHO.map(([k, l]) => (
            <Link key={k} href={href({ who: k })} className={pill(k === who)}>
              {l}
            </Link>
          ))}
          <form action="/connect-support" className="ml-auto flex gap-1.5">
            <input type="hidden" name="state" value={state} />
            <input type="hidden" name="who" value={who} />
            <input
              className={`${input} w-52 py-1 text-[12.5px]`}
              name="q"
              defaultValue={search}
              placeholder="Name or member id"
              aria-label="Search chats"
            />
            <button className={btn.secondary} type="submit">
              Search
            </button>
          </form>
        </div>
        <div className={open ? 'grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]' : ''}>
          <Card>
            <CardHeader
              title={`${fmt(r.total)} ${r.total === 1 ? 'chat' : 'chats'}`}
              hint={`${!brand || brand === 'all' ? 'All panels' : brand.toUpperCase()} · ${state === 'waiting' || state === 'late' ? 'waiting longest first' : 'newest first'}`}
            />
            {r.items.length ? (
              <ul className="divide-y divide-border">
                {r.items.map((c) => (
                  <li key={c.chatId}>
                    <Link
                      href={href({ page, id: c.chatId })}
                      aria-current={c.chatId === open?.chatId ? 'true' : undefined}
                      className={`flex flex-col gap-1 px-5 py-3 hover:bg-surface-2 ${c.chatId === open?.chatId ? 'bg-surface-2' : ''}`}
                    >
                      <span className="flex flex-wrap items-center gap-2 text-[13px]">
                        <strong className={c.unread ? 'text-fg' : 'font-medium text-fg-2'}>
                          {c.displayName}
                        </strong>
                        <Badge tone="teal">{c.panel.toUpperCase()}</Badge>
                        {c.unread ? <Badge tone="accent">{c.unread} new</Badge> : null}
                        {c.late ? <Badge tone="danger">late</Badge> : null}
                        {c.state === 'closed' ? <Badge tone="neutral">resolved</Badge> : null}
                        <span className="ml-auto text-[11px] text-fg-3">
                          {c.last ? fmtDate(c.last.at) : ''}
                        </span>
                      </span>
                      <span className="line-clamp-1 text-[12px] text-fg-2">
                        {c.last?.from === 'team' ? 'Team: ' : ''}
                        {c.last?.text}
                      </span>
                      {c.assignedTo ? (
                        <span className="text-[11px] text-fg-3">
                          {c.assignedTo.id === user.id ? 'Yours' : `With ${c.assignedTo.name}`}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                title={state === 'waiting' || state === 'late' ? 'Nobody is waiting' : 'Nothing here'}
              >
                {state === 'waiting'
                  ? 'When a member asks something in SampConnect, it shows up here.'
                  : null}
              </EmptyState>
            )}
            <Pager
              total={r.total}
              page={r.page}
              size={r.limit}
              path="/connect-support"
              params={Object.fromEntries(new URLSearchParams(href({}).split('?')[1]))}
            />
          </Card>
          {open ? (
            <Card>
              <CardHeader
                title={open.displayName}
                hint={`Writes to ${team(open.panel)} · ${open.state === 'closed' ? 'resolved' : open.late ? 'late' : 'open'} · ${open.assignedTo ? `with ${open.assignedTo.id === open.me ? 'you' : open.assignedTo.name}` : 'nobody has it yet'}`}
                action={
                  <span className="flex gap-3 text-[12.5px]">
                    {brand === open.panel ? (
                      <Link className="text-accent hover:underline" href={`/members/${open.memberId}`}>
                        Open the member
                      </Link>
                    ) : null}
                    <Link className="text-fg-2 hover:text-fg" href={href({ page })}>
                      Hide
                    </Link>
                  </span>
                }
              />
              <Conversation newest={open.messages.at(-1)?.messageId ?? ''}>
                {open.before ? (
                  <p className="text-center text-[11px] text-fg-3">Older messages are in SampConnect.</p>
                ) : null}
                {open.messages.map((m) => (
                  <div
                    key={m.messageId}
                    className={`max-w-[85%] rounded-xl border px-3 py-2 text-[13px] ${
                      m.from === 'team'
                        ? 'self-end border-accent/30 bg-[color-mix(in_oklab,var(--accent)_8%,transparent)]'
                        : 'self-start border-border bg-surface-2'
                    }`}
                  >
                    {m.replyTo ? (
                      <p className="mb-1 line-clamp-2 border-l-2 border-accent/50 pl-2 text-[11.5px] text-fg-2">
                        {m.replyTo.from === 'team' ? 'Team' : open.displayName}: {m.replyTo.text}
                      </p>
                    ) : null}
                    {m.file ? (
                      <a
                        className="mb-1 block text-accent hover:underline"
                        href={`/connect-support/${encodeURIComponent(open.chatId)}/file/${m.file.fileId}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {m.file.mimeType.startsWith('image/') ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={`/connect-support/${encodeURIComponent(open.chatId)}/file/${m.file.fileId}`}
                            alt=""
                            className="mb-1 max-h-60 max-w-full rounded-lg object-contain"
                          />
                        ) : null}
                        {m.file.name} ({fileSize(m.file.size)})
                      </a>
                    ) : null}
                    {m.poll ? (
                      <MemberPoll chat={open.chatId} message={m.messageId} from={m.from} poll={m.poll} />
                    ) : null}
                    {!m.poll && (m.text || !m.file) ? (
                      <p className="whitespace-pre-wrap break-words">{m.file ? m.text : m.line}</p>
                    ) : null}
                    {m.link ? (
                      <a
                        className="mt-1 block break-all text-accent hover:underline"
                        href={m.link.url}
                        target="_blank"
                        rel="noreferrer noopener"
                      >
                        {m.link.label}
                      </a>
                    ) : null}
                    <p className="mt-1 text-[10.5px] text-fg-2">
                      {m.from === 'team'
                        ? `${m.by ?? 'Team'} (shown as ${team(open.panel)})`
                        : open.displayName}{' '}
                      · {fmtDate(m.at)}
                      {m.from === 'team' && open.seenAt && open.seenAt >= m.at ? ' · seen' : ''}
                    </p>
                    <Reactions
                      chat={open.chatId}
                      message={m.messageId}
                      from={m.from}
                      reactions={m.reactions ?? {}}
                    />
                  </div>
                ))}
              </Conversation>
              <SupportReply
                key={open.chatId}
                id={open.chatId}
                team={team(open.panel)}
                state={open.state}
                assignedTo={open.assignedTo}
                admins={open.team}
                me={open.me}
              />
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
