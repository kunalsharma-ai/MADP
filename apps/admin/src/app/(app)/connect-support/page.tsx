import type { Metadata } from 'next';
import Link from 'next/link';
import type { ConnectSupportPage, ConnectSupportThread } from '@madp/contracts';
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
import { Conversation, KeepFresh, SupportReply } from './chat';

export const metadata: Metadata = { title: 'SampConnect support' };

const TABS = [
  ['waiting', 'Needs an answer'],
  ['open', 'Open'],
  ['closed', 'Closed'],
  ['all', 'All'],
] as const;
const CHAT = /^[a-z][a-z0-9-]{1,23}:[^\s/?#]{1,128}$/;
const team = (panel: string) => `${panel.toUpperCase()} Support Team`;
const size = (n: number) => (n < 1_048_576 ? `${Math.max(1, Math.round(n / 1024))} KB` : '1 MB');

export default async function ConnectSupportScreen({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; q?: string; page?: string; id?: string }>;
}) {
  const sp = await searchParams;
  const state = TABS.find(([k]) => k === sp.state)?.[0] ?? 'waiting';
  const search = (sp.q ?? '').trim().slice(0, 80);
  const page = Math.max(1, Math.min(10_000, Number(sp.page) || 1));
  const href = (o: { state?: string; page?: number; id?: string }) => {
    const q = new URLSearchParams({ state: o.state ?? state });
    if (search) q.set('q', search);
    if ((o.page ?? 1) > 1) q.set('page', String(o.page));
    if (o.id) q.set('id', o.id);
    return `/connect-support?${q}`;
  };
  const header = (
    <PageHeader
      eyebrow="Support"
      title="SampConnect support"
      description="Members ask “T2O Support Team”, “MFR Support Team” and “MHO Support Team” in SampConnect. Read the questions of all panels here and answer them: the member sees the team’s name, never yours."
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
      `/connect/support?${new URLSearchParams({ state, page: String(page), ...(search ? { q: search } : {}) })}`,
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
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat
            label="Need an answer"
            value={fmt(r.counts.waiting)}
            tone="accent"
            hint="The member wrote last."
          />
          <Stat label="Open" value={fmt(r.counts.open)} hint="Not closed yet, answered or not." />
          <Stat
            label="Closed"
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
          <form action="/connect-support" className="ml-auto flex gap-1.5">
            <input type="hidden" name="state" value={state} />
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
              hint={`${!brand || brand === 'all' ? 'All panels' : brand.toUpperCase()} · ${state === 'waiting' ? 'waiting longest first' : 'newest first'}`}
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
                        {c.audience === 'teen' ? <Badge tone="neutral">teen</Badge> : null}
                        {c.unread ? <Badge tone="accent">{c.unread} new</Badge> : null}
                        {c.state === 'closed' ? <Badge tone="neutral">closed</Badge> : null}
                        <span className="ml-auto text-[11px] text-fg-3">
                          {c.last ? fmtDate(c.last.at) : ''}
                        </span>
                      </span>
                      <span className="line-clamp-1 text-[12px] text-fg-2">
                        {c.last?.from === 'team' ? 'Team: ' : ''}
                        {c.last?.text}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title={state === 'waiting' ? 'Nobody is waiting' : 'Nothing here'}>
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
                hint={`Writes to ${team(open.panel)}${open.audience === 'teen' ? ' · teen' : ''} · ${open.state}`}
                action={
                  <span className="flex gap-3 text-[12.5px]">
                    {brand === open.panel ? (
                      <Link className="text-accent hover:underline" href={`/members/${open.memberId}`}>
                        Open the member
                      </Link>
                    ) : null}
                    <Link className="text-fg-2 hover:text-fg" href={href({ page })}>
                      Close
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
                        {m.file.name} ({size(m.file.size)})
                      </a>
                    ) : null}
                    <p className="whitespace-pre-wrap break-words">{m.text}</p>
                    <p className="mt-1 text-[10.5px] text-fg-2">
                      {m.from === 'team'
                        ? `${m.by ?? 'Team'} (shown as ${team(open.panel)})`
                        : open.displayName}{' '}
                      · {fmtDate(m.at)}
                      {m.from === 'team' && open.seenAt && open.seenAt >= m.at ? ' · seen' : ''}
                    </p>
                  </div>
                ))}
              </Conversation>
              <SupportReply key={open.chatId} id={open.chatId} team={team(open.panel)} state={open.state} />
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
