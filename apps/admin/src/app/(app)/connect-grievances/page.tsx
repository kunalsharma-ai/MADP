import type { Metadata } from 'next';
import Link from 'next/link';
import { CONNECT_GRIEVANCE_KINDS, type ConnectGrievance, type ConnectGrievancePage } from '@madp/contracts';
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
import { GrievanceAnswer } from './answer';

export const metadata: Metadata = { title: 'SampConnect complaints' };

const TABS = [
  ['open', 'Open'],
  ['overdue', 'Late'],
  ['resolved', 'Solved'],
  ['all', 'All'],
] as const;
const STATE = {
  new: { name: 'Not answered', tone: 'accent' },
  acknowledged: { name: 'Being looked at', tone: 'neutral' },
  resolved: { name: 'Solved', tone: 'teal' },
} as const;
const due = (g: ConnectGrievance) =>
  g.state === 'resolved'
    ? `Solved ${fmtDate(g.resolvedAt)}`
    : g.state === 'new'
      ? `First answer due ${fmtDate(g.ackDueAt)}`
      : `Solution due ${fmtDate(g.dueAt)}`;

export default async function GrievanceScreen({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; q?: string; page?: string; id?: string }>;
}) {
  const sp = await searchParams;
  const state = TABS.find(([k]) => k === sp.state)?.[0] ?? 'open';
  const search = (sp.q ?? '').trim().slice(0, 80);
  const page = Math.max(1, Math.min(10_000, Number(sp.page) || 1));
  const href = (o: { state?: string; page?: number; id?: string }) => {
    const q = new URLSearchParams({ state: o.state ?? state });
    if (search) q.set('q', search);
    if ((o.page ?? 1) > 1) q.set('page', String(o.page));
    if (o.id) q.set('id', o.id);
    return `/connect-grievances?${q}`;
  };
  const header = (
    <PageHeader
      eyebrow="SampConnect"
      title="SampConnect complaints"
      description="What members wrote to the Grievance Officer in SampConnect. The first answer is due within 24 hours, the solution within 7 days."
    />
  );
  const brand = await currentBrand();
  let r: ConnectGrievancePage;
  let open: ConnectGrievance | null = null;
  try {
    const [list, one] = await Promise.all([
      api<ConnectGrievancePage>(
        `/connect/grievances?${new URLSearchParams({ state, page: String(page), ...(search ? { q: search } : {}) })}`,
      ),
      sp.id && /^SC-\d{4}-\d{6,9}$/.test(sp.id)
        ? api<ConnectGrievance>(`/connect/grievances/${sp.id}`).catch((e) => {
            // the other panel was picked at the top while a complaint was open
            if (e instanceof ApiError && (e.status === 403 || e.status === 404)) return null;
            throw e;
          })
        : null,
    ]);
    r = list;
    open = one;
  } catch (e) {
    if (!(e instanceof ApiError) || ![403, 404, 409, 502, 503, 504].includes(e.status)) throw e;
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
      {header}
      <div className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat
            label="Open"
            value={fmt(r.counts.open)}
            tone="accent"
            hint="Not solved yet, answered or not."
          />
          <Stat
            label="Late"
            value={fmt(r.counts.overdue)}
            hint={r.counts.overdue ? 'Answer these first.' : 'Everything is in time.'}
          />
          <Stat label="Solved" value={fmt(r.counts.resolved)} tone="teal" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {TABS.map(([k, l]) => (
            <Link
              key={k}
              href={href({ state: k })}
              className={pill(k === state)}
              aria-current={k === state ? 'page' : undefined}
            >
              {l}
            </Link>
          ))}
          <form action="/connect-grievances" className="ml-auto flex gap-1.5">
            <input type="hidden" name="state" value={state} />
            <input
              className={`${input} w-52 py-1 text-[12.5px]`}
              name="q"
              defaultValue={search}
              placeholder="Ticket number or name"
              aria-label="Search complaints"
            />
            <button className={btn.secondary} type="submit">
              Search
            </button>
          </form>
        </div>
        <div className={open ? 'grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]' : ''}>
          <Card>
            <CardHeader
              title={`${fmt(r.total)} ${r.total === 1 ? 'complaint' : 'complaints'}`}
              hint={`${!brand || brand === 'all' ? 'All panels' : brand.toUpperCase()} · ${state === 'open' || state === 'overdue' ? 'due first' : 'newest first'}`}
            />
            {r.items.length ? (
              <ul className="divide-y divide-border">
                {r.items.map((g) => (
                  <li key={g.ticket}>
                    <Link
                      href={href({ page, id: g.ticket })}
                      aria-current={g.ticket === open?.ticket ? 'true' : undefined}
                      className={`flex flex-col gap-1 px-5 py-3 hover:bg-surface-2 ${g.ticket === open?.ticket ? 'bg-surface-2' : ''}`}
                    >
                      <span className="flex flex-wrap items-center gap-2 text-[13px]">
                        <strong className="num">{g.ticket}</strong>
                        <span className="text-fg-2">{g.displayName}</span>
                        <Badge tone="teal">{g.panel.toUpperCase()}</Badge>
                        <Badge tone={STATE[g.state].tone}>{STATE[g.state].name}</Badge>
                        {g.overdue ? <Badge tone="danger">late</Badge> : null}
                      </span>
                      <span className="line-clamp-1 text-[12px] text-fg-2">
                        {CONNECT_GRIEVANCE_KINDS[g.kind]}: {g.text}
                      </span>
                      <span className={`text-[11px] ${g.overdue ? 'text-danger' : 'text-fg-3'}`}>
                        {due(g)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title={state === 'open' ? 'No open complaint' : 'Nothing here'}>
                {state === 'open'
                  ? 'When a member complains in SampConnect, under Settings, it shows up here.'
                  : null}
              </EmptyState>
            )}
            <Pager
              total={r.total}
              page={r.page}
              size={r.limit}
              path="/connect-grievances"
              params={Object.fromEntries(new URLSearchParams(href({}).split('?')[1]))}
            />
          </Card>
          {open ? (
            <Card>
              <CardHeader
                title={open.ticket}
                hint={`${open.displayName} · ${open.panel.toUpperCase()} · sent ${fmtDate(open.createdAt)}`}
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
              <div className="grid gap-3 px-5 py-4">
                <p className="flex flex-wrap items-center gap-2 text-[12.5px]">
                  <Badge tone={STATE[open.state].tone}>{STATE[open.state].name}</Badge>
                  {open.overdue ? <Badge tone="danger">late</Badge> : null}
                  <span className={open.overdue ? 'text-danger' : 'text-fg-2'}>{due(open)}</span>
                </p>
                <div className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-[13px]">
                  <p className="mb-1 text-[11.5px] text-fg-2">{CONNECT_GRIEVANCE_KINDS[open.kind]}</p>
                  <p className="whitespace-pre-wrap break-words">{open.text}</p>
                </div>
                {open.replies.map((a, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-accent/30 bg-[color-mix(in_oklab,var(--accent)_8%,transparent)] px-3 py-2 text-[13px]"
                  >
                    <p className="whitespace-pre-wrap break-words">{a.text}</p>
                    <p className="mt-1 text-[10.5px] text-fg-2">
                      {a.by} (shown as Grievance Officer) · {fmtDate(a.at)}
                    </p>
                  </div>
                ))}
              </div>
              <GrievanceAnswer key={open.ticket} ticket={open.ticket} solved={open.state === 'resolved'} />
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
