import type { Metadata } from 'next';
import type { ConnectActiveCount, ConnectAnalytics } from '@madp/contracts';
import { api } from '@/lib/api';
import { Card, CardHeader, EmptyState, Stat, Table, fmt, fmtDate } from '@/components/ui';
import { NotReachable, loadConnect } from '../load';
import { PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'Active accounts' };

export default async function ActivePage() {
  const { v, connected } = await loadConnect();
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="Active accounts"
        description="How many members really use SampConnect, by panel and by day. Counted only: MADP can’t read messages."
      />
      <div className="flex flex-col gap-5">
        {connected ? <Numbers /> : <NotReachable problem={v.connection.problem} />}
      </div>
    </>
  );
}

const share = (n: number, of: number) =>
  of ? `${Math.round((n / of) * 100)}% of ${fmt(of)}` : 'No account yet';
const TIMES = [
  ['day', 'last 24 hours'],
  ['week', 'last 7 days'],
  ['month', 'last 30 days'],
] as const;

async function Numbers() {
  const a = await api<ConnectAnalytics>('/connect/analytics');
  const sum = (k: 'opened' | 'connections' | 'messages') => a.days.reduce((n, d) => n + d[k], 0);
  const x = a.activity;
  const rows: [string, ConnectActiveCount][] = x
    ? x.panels.map((p): [string, ConnectActiveCount] => [p.name, p])
    : [];
  return (
    <>
      {x ? (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Stat label="Accounts" value={fmt(x.all.accounts)} hint={`${fmt(x.never)} never opened it`} />
            {TIMES.map(([k, name]) => (
              <Stat
                key={k}
                label={`Active, ${name}`}
                value={fmt(x.all[k])}
                tone={k === 'day' ? 'teal' : 'accent'}
                hint={share(x.all[k], x.all.accounts)}
              />
            ))}
          </div>
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Card>
              <CardHeader
                title="Active by panel"
                hint={`Active: opened or used SampConnect in that time. Someone on two panels counts in both, and once in the total. Counted ${fmtDate(x.at)}.`}
              />
              <Table head={['', 'Accounts', '24 hours', '7 days', '30 days']}>
                {rows.map(([name, c]) => (
                  <tr key={name}>
                    <td className="px-5 py-2.5 font-medium">{name}</td>
                    {[c.accounts, c.day, c.week, c.month].map((n, i) => (
                      <td key={i} className="num px-5 py-2.5">
                        {fmt(n)}
                      </td>
                    ))}
                  </tr>
                ))}
              </Table>
            </Card>
            <Card>
              <CardHeader
                title="Where the accounts stand"
                hint="Panel accounts are not touched by any of these"
              />
              <dl className="grid gap-y-2 px-5 py-4 text-[13px]">
                {(
                  [
                    ['Listed in the Network', x.states.listed],
                    ['Not joined yet', x.states.waiting],
                    ['Said no or deactivated', x.states.left],
                    ['Suspended by the team', x.states.suspended],
                    ['Closed with the panel account', x.states.off],
                    ['Deleted by the member', x.deleted],
                  ] as const
                ).map(([name, n]) => (
                  <div key={name} className="flex justify-between gap-3 border-b border-border pb-1.5">
                    <dt className="text-fg-2">{name}</dt>
                    <dd className="num font-semibold">{fmt(n)}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          </div>
        </>
      ) : (
        <Card>
          <EmptyState title="Active accounts need the new SampConnect">
            Update SampConnect to its newest build, then the numbers appear here by themselves.
          </EmptyState>
        </Card>
      )}
      <Card>
        <CardHeader
          title={`Last ${a.days.length} days`}
          hint={`${fmt(sum('opened'))} visits, ${fmt(sum('connections'))} new connections, ${fmt(sum('messages'))} messages. In all ${fmt(a.totals.connections)} connections, ${fmt(a.totals.pendingRequests)} waiting requests and ${fmt(a.totals.messages)} messages. Counted only: MADP can’t read messages.`}
        />
        <Table head={['Day', 'People who opened it', 'New connections', 'Messages']}>
          {[...a.days].reverse().map((d) => (
            <tr key={d.day}>
              <td className="px-5 py-2">{d.day}</td>
              {[d.opened, d.connections, d.messages].map((n, i) => (
                <td key={i} className="num px-5 py-2">
                  {fmt(n)}
                </td>
              ))}
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
