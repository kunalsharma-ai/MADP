import type { Metadata } from 'next';
import Link from 'next/link';
import type { ConnectPeoplePage } from '@madp/contracts';
import { api } from '@/lib/api';
import { panelName } from '@/lib/panel-names';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  Pager,
  Table,
  btn,
  fmt,
  fmtDate,
  input,
  pill,
} from '@/components/ui';
import { loadConnect } from '../load';
import { PersonAction } from '../people-actions';
import { STATE } from '../state';
import { PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'SampConnect people' };

export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string; q?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const { moderate, connected } = await loadConnect();
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="SampConnect people"
        description="Everybody MADP made an account for, and where each account stands."
      />
      <div className="flex flex-col gap-5">
        <People sp={sp} canAct={moderate && connected} />
      </div>
    </>
  );
}

const SYNC = {
  pending: { name: 'Waiting', tone: 'neutral' },
  done: { name: 'Has an account', tone: 'teal' },
  failed: { name: 'Failed', tone: 'danger' },
  held: { name: 'Held back', tone: 'accent' },
} as const;
const SHOW = [
  ['all', 'Everyone'],
  ['pending', 'Waiting'],
  ['failed', 'Failed'],
  ['held', 'Held back'],
  ...Object.entries(STATE).map(([k, v]) => [k, v.name] as const),
] as const;

async function People({ sp, canAct }: { sp: { show?: string; q?: string; page?: string }; canAct: boolean }) {
  const show = SHOW.find(([k]) => k === sp.show)?.[0] ?? 'all';
  const q = (sp.q ?? '').trim().slice(0, 128);
  const page = Math.max(1, Math.min(100_000, Number(sp.page) || 1));
  const r = await api<ConnectPeoplePage>(
    `/connect/people?${new URLSearchParams({ show, q, page: String(page) })}`,
  );
  return (
    <Card>
      <CardHeader
        title={`${fmt(r.total)} people`}
        hint="The state is as SampConnect last answered. Names are not shown; open the person for them."
      />
      <div className="flex flex-wrap items-center gap-2 px-5 pt-4">
        {SHOW.map(([k, name]) => (
          <Link
            key={k}
            className={pill(k === show)}
            href={`/connect/people?${new URLSearchParams({ show: k, ...(q ? { q } : {}) })}`}
          >
            {name}
          </Link>
        ))}
        <form className="ml-auto flex gap-2">
          <input type="hidden" name="show" value={show} />
          <input
            name="q"
            defaultValue={q}
            className={`${input} w-64 py-1.5`}
            placeholder="Member id or MADP person id"
            aria-label="Search"
          />
          <button className={btn.secondary}>Search</button>
        </form>
      </div>
      {r.items.length ? (
        <Table
          name="connect people"
          total={r.total}
          head={['Person', 'Panel accounts', 'Member type', 'Account', 'State', '']}
        >
          {r.items.map((p) => (
            <tr key={p.personId}>
              <td className="px-5 py-2.5">
                <Link
                  className="font-mono text-[12px] text-accent hover:underline"
                  href={`/panellists/${p.personId}`}
                >
                  {p.personId.slice(0, 8)}
                </Link>
              </td>
              <td className="px-5 py-2.5 text-[12.5px]">
                {p.accounts.map((a) => (
                  <p key={`${a.panel}:${a.memberId}`}>
                    {panelName(a.panel)} <span className="text-fg-3">{a.memberId}</span>
                  </p>
                ))}
              </td>
              <td className="px-5 py-2.5 text-[12.5px]">{p.segments.join(', ') || '—'}</td>
              <td className="px-5 py-2.5">
                <Badge tone={SYNC[p.sync].tone}>{SYNC[p.sync].name}</Badge>
                {p.problem ? <p className="mt-1 max-w-64 text-xs text-fg-3">{p.problem}</p> : null}
              </td>
              <td className="px-5 py-2.5 text-[12.5px]" title={p.state ? STATE[p.state].hint : undefined}>
                {p.state ? STATE[p.state].name : '—'}
                <p className="text-xs text-fg-3">{fmtDate(p.syncedAt)}</p>
              </td>
              <td className="px-5 py-2.5">
                {canAct && p.state && p.state !== 'off' ? (
                  <PersonAction id={p.personId} suspended={p.state === 'suspended'} />
                ) : null}
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <EmptyState title="Nobody here" />
      )}
      <Pager
        total={r.total}
        page={r.page}
        size={r.pageSize}
        path="/connect/people"
        params={{ show, q: q || undefined }}
      />
    </Card>
  );
}
