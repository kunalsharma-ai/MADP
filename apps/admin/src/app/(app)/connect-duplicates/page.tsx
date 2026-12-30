import type { Metadata } from 'next';
import Link from 'next/link';
import {
  CONNECT_ACCOUNT_COUNTS,
  CONNECT_ACCOUNT_KINDS,
  CONNECT_MERGE_BLOCKS,
  type ConnectAccountCounts,
  type ConnectDoorPage,
  type ConnectMergePage,
  type ConnectMergePreview,
  type ConnectMergeSide,
  type ConnectTwinPage,
} from '@madp/contracts';
import { api, ApiError } from '@/lib/api';
import { panelName } from '@/lib/panel-names';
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
import { canIn } from '../library/load';
import { JoinAccounts, PickPanel, UndoJoin } from './forms';

export const metadata: Metadata = { title: 'One SampConnect account each' };

const PATH = '/connect-duplicates';
const TABS = [
  ['panels', 'Which panel opens it'],
  ['same', 'Same e-mail twice'],
  ['joined', 'Made one'],
] as const;
type Search = { tab?: string; page?: string; q?: string; show?: string; look?: string };

/** What SampConnect can't answer now is said in its place; everything else is a fault. */
const ask = <T,>(path: string) =>
  api<T>(path).catch((e: unknown) => {
    if (e instanceof ApiError && [404, 409, 502, 504].includes(e.status)) return e.message;
    throw e;
  });

export default async function DuplicatesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const tab = TABS.find(([k]) => k === sp.tab)?.[0] ?? 'panels';
  const page = Math.max(1, Math.min(100_000, Number(sp.page) || 1));
  const can = await canIn('connect_duplicates');
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="One account each"
        description="One person has one SampConnect account, and it opens from one panel. Here you see who has more, make two accounts one, and pick the panel."
      />
      <div className="flex flex-col gap-5">
        <nav className="flex flex-wrap items-center gap-2" aria-label="One account each">
          {TABS.map(([k, name]) => (
            <Link
              key={k}
              href={`${PATH}?tab=${k}`}
              className={pill(k === tab)}
              aria-current={k === tab ? 'page' : undefined}
            >
              {name}
            </Link>
          ))}
        </nav>
        {tab === 'panels' ? (
          <Panels sp={sp} page={page} manage={can.manage} />
        ) : tab === 'same' ? (
          <Same sp={sp} page={page} manage={can.manage} />
        ) : (
          <Joined page={page} manage={can.manage} />
        )}
      </div>
    </>
  );
}

const Unavailable = ({ children }: { children: string }) => (
  <Card>
    <EmptyState title="SampConnect can’t show this now">{children}</EmptyState>
  </Card>
);
const OLD = 'SampConnect runs an older build. Update it, then its duplicate accounts show here.';
const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

async function Panels({ sp, page, manage }: { sp: Search; page: number; manage: boolean }) {
  const q = (sp.q ?? '').trim().slice(0, 128);
  const show = sp.show === 'chosen' ? 'chosen' : 'all';
  const r = await api<ConnectDoorPage>(
    `/connect/duplicates/panels?${new URLSearchParams({ q, show, page: String(page) })}`,
  );
  return (
    <Card>
      <CardHeader
        title={`${fmt(r.total)} members with accounts on several panels`}
        hint="The panel account that was made first opens SampConnect. On the other panels there is no button and no bell; surveys and points there go on. Chats, connections and points are the same from either panel."
      />
      <div className="flex flex-wrap items-center gap-2 px-5 pt-4">
        {(
          [
            ['all', 'All'],
            ['chosen', `Picked by the team (${fmt(r.chosen)})`],
          ] as const
        ).map(([k, name]) => (
          <Link
            key={k}
            className={pill(k === show)}
            href={`${PATH}?${new URLSearchParams({ tab: 'panels', show: k, ...(q ? { q } : {}) })}`}
          >
            {name}
          </Link>
        ))}
        <form className="flex w-full gap-2 sm:ml-auto sm:w-auto">
          <input type="hidden" name="tab" value="panels" />
          <input type="hidden" name="show" value={show} />
          <input
            name="q"
            defaultValue={q}
            className={`${input} min-w-0 flex-1 py-1.5 sm:w-64`}
            placeholder="Member id or MADP person id"
            aria-label="Search"
          />
          <button className={btn.secondary}>Search</button>
        </form>
      </div>
      {r.items.length ? (
        <ul className="mt-4 divide-y divide-border border-t border-border">
          {r.items.map((row) => (
            <li
              key={row.personId}
              className="grid items-start gap-4 px-5 py-4 lg:grid-cols-[7rem_minmax(0,1fr)_18rem]"
            >
              <Link
                className="font-mono text-[12px] text-accent hover:underline"
                href={`/panellists/${row.personId}`}
              >
                {row.personId.slice(0, 8)}
              </Link>
              <ol className="flex min-w-0 flex-col gap-2">
                {row.accounts.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
                    <span className="font-semibold">{panelName(a.panel)}</span>
                    <span className="break-all text-fg-3">{a.memberId}</span>
                    <span className="text-fg-3">
                      {a.exact ? 'made' : 'in MADP since'} {day(a.since)}
                    </span>
                    {a.opens ? (
                      <Badge tone="teal">Opens SampConnect</Badge>
                    ) : a.active ? null : (
                      <Badge>Closed</Badge>
                    )}
                  </li>
                ))}
                {row.accounts.some((a) => a.opens) ? null : (
                  <li className="text-[12.5px] text-fg-3">None of them may use SampConnect now.</li>
                )}
              </ol>
              <div className="min-w-0">
                {manage ? (
                  <PickPanel key={row.chosen?.id ?? ''} row={row} />
                ) : (
                  <p className="text-[13px]">
                    {row.chosen ? 'Picked by the team' : 'By itself: the first account'}
                  </p>
                )}
                {row.chosen ? (
                  <p className="mt-1.5 text-xs text-fg-3">
                    {row.chosen.by ?? 'A team member'}, {fmtDate(row.chosen.at)}: {row.chosen.reason}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={q || show === 'chosen' ? 'Nobody here' : 'Nobody has accounts on two panels'} />
      )}
      <Pager
        total={r.total}
        page={r.page}
        size={r.pageSize}
        path={PATH}
        params={{ tab: 'panels', show, q: q || undefined }}
      />
    </Card>
  );
}

async function Same({ sp, page, manage }: { sp: Search; page: number; manage: boolean }) {
  const pair = /^([0-9a-f]{24})-([0-9a-f]{24})$/.exec(sp.look ?? '');
  const [r, look] = await Promise.all([
    ask<ConnectTwinPage>(`/connect/duplicates?page=${page}`),
    pair
      ? ask<ConnectMergePreview>(
          `/connect/duplicates/preview?${new URLSearchParams({ a: pair[1]!, b: pair[2]! })}`,
        )
      : null,
  ]);
  if (typeof r === 'string') return <Unavailable>{r}</Unavailable>;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Stat
          label="Same e-mail, two accounts"
          value={fmt(r.total)}
          tone={r.total ? 'accent' : 'teal'}
          hint="Waiting for you or the member to make them one"
        />
        <Stat
          label="Matches to review"
          value={fmt(r.toReview)}
          hint={
            <Link className="text-accent hover:underline" href="/identity">
              Same e-mail on two panels, for you to decide in Identity review
            </Link>
          }
        />
      </div>
      {typeof look === 'string' ? <Unavailable>{look}</Unavailable> : null}
      {look && typeof look !== 'string' ? <Look look={look} manage={manage} /> : null}
      <Card>
        <CardHeader
          title="Same e-mail twice"
          hint="Nobody can sign up twice any more. These are from before, or a panel confirmed the e-mail only later. They stay until you or the member make them one."
        />
        {!r.supported ? (
          <EmptyState title="Not known yet">{OLD}</EmptyState>
        ) : r.items.length ? (
          <ul className="divide-y divide-border">
            {r.items.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
                {t.accounts.map((a) => (
                  <div key={a.id} className="min-w-44">
                    <p className="text-[13.5px] font-semibold break-words">{a.name}</p>
                    <p className="text-xs text-fg-3">
                      {a.panels.length
                        ? a.panels.map((p) => panelName(p)).join(', ')
                        : CONNECT_ACCOUNT_KINDS[a.kind]}
                    </p>
                  </div>
                ))}
                <p className="text-[12.5px] text-fg-3">
                  {t.email ?? 'E-mail checked by a panel'}
                  <br />
                  Found {fmtDate(t.at)}
                </p>
                <Link
                  className={`${btn.secondary} sm:ml-auto`}
                  href={`${PATH}?${new URLSearchParams({ tab: 'same', page: String(page), look: t.accounts.map((a) => a.id).join('-') })}`}
                >
                  Look and compare
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="Nobody has two accounts" />
        )}
        <Pager total={r.total} page={r.page} size={r.pageSize} path={PATH} params={{ tab: 'same' }} />
      </Card>
    </>
  );
}

function Look({ look, manage }: { look: ConnectMergePreview; manage: boolean }) {
  return (
    <Card>
      <CardHeader
        title="Before you make them one"
        hint={`Nothing is deleted. Everything of the second account goes to the first, and for ${look.undoDays} days you can undo it.`}
      />
      <div className="grid gap-4 p-5 md:grid-cols-2">
        <Side side={look.keep} title="Stays" tone="teal" />
        <Side side={look.from} title="Goes into it" tone="neutral" />
      </div>
      <div className="flex flex-col gap-3 border-t border-border px-5 py-4">
        {look.blocks.length ? (
          look.blocks.map((b) => (
            <p key={b} className="text-[13px] text-danger">
              {CONNECT_MERGE_BLOCKS[b] ?? b}
            </p>
          ))
        ) : (
          <>
            <ul className="list-disc space-y-1 pl-5 text-[13px] text-fg-2">
              <li>All chats, connections, posts and points are kept in one account.</li>
              <li>If one is an own sign-up, that one stays; its password is set again by e-mail.</li>
              <li>If they are from two panels, MADP makes them one member and one panel opens it.</li>
              <li>The same friend in both: their two chats stay two chats.</li>
            </ul>
            {manage ? (
              <div>
                <JoinAccounts a={look.keep.userId} b={look.from.userId} />
              </div>
            ) : null}
          </>
        )}
      </div>
    </Card>
  );
}

function Side({ side, title, tone }: { side: ConnectMergeSide; title: string; tone: 'teal' | 'neutral' }) {
  return (
    <section className="min-w-0 rounded-xl border border-border p-4">
      <Badge tone={tone}>{title}</Badge>
      <p className="mt-2 text-sm font-semibold break-words">{side.displayName}</p>
      <p className="text-xs text-fg-3">
        {CONNECT_ACCOUNT_KINDS[side.kind]}, since {day(side.createdAt)}
      </p>
      <Counts counts={side.counts} />
    </section>
  );
}
function Counts({ counts }: { counts: ConnectAccountCounts }) {
  const all = Object.entries(CONNECT_ACCOUNT_COUNTS) as [keyof ConnectAccountCounts, string][];
  return (
    <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-[13px]">
      {all.map(([k, name]) => (
        <div key={k} className="flex justify-between gap-2">
          <dt className="text-fg-3">{name}</dt>
          <dd className="font-medium">{fmt(counts[k])}</dd>
        </div>
      ))}
    </dl>
  );
}

const STATE = {
  running: { name: 'Not finished', tone: 'accent' },
  done: { name: 'One account', tone: 'teal' },
  undone: { name: 'Undone', tone: 'neutral' },
} as const;

async function Joined({ page, manage }: { page: number; manage: boolean }) {
  const r = await ask<ConnectMergePage>(`/connect/duplicates/merges?page=${page}`);
  if (typeof r === 'string') return <Unavailable>{r}</Unavailable>;
  return (
    <Card>
      <CardHeader
        title="Accounts made one"
        hint="By your team, or by the member with a code from their e-mail. Undo brings the second account back; what was new since stays with the first. Two panel accounts stay one member in MADP: take them apart on the member’s page."
      />
      {!r.supported ? (
        <EmptyState title="Not known yet">{OLD}</EmptyState>
      ) : r.items.length ? (
        <ul className="divide-y divide-border">
          {r.items.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
              <div className="min-w-44">
                <p className="text-[13.5px] font-semibold break-words">{m.displayName}</p>
                <Badge tone={STATE[m.state].tone}>{STATE[m.state].name}</Badge>
              </div>
              <div className="min-w-0 flex-1 basis-64 text-[12.5px] text-fg-3">
                <p className="text-fg-2">
                  {m.by === 'member' ? 'The member' : m.who}, {fmtDate(m.at)}: {m.reason}
                </p>
                <p>
                  Carried over: {fmt(m.counts.chats)} chats, {fmt(m.counts.connections)} connections,{' '}
                  {fmt(m.counts.points)} points
                </p>
                {m.state === 'undone' ? (
                  <p>
                    Undone {fmtDate(m.undoneAt)}
                    {m.leftAsIs ? `; ${fmt(m.leftAsIs)} things had changed since and stayed` : ''}
                  </p>
                ) : null}
              </div>
              {manage && m.state === 'done' && new Date(m.undoUntil) > new Date() ? (
                <div className="flex flex-col items-start gap-1">
                  <UndoJoin id={m.id} />
                  <span className="text-xs text-fg-3">until {day(m.undoUntil)}</span>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="None yet" />
      )}
      <Pager total={r.total} page={r.page} size={r.pageSize} path={PATH} params={{ tab: 'joined' }} />
    </Card>
  );
}
