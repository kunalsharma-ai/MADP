import type { Metadata } from 'next';
import Link from 'next/link';
import type { ConnectAccountState, ConnectOverview } from '@madp/contracts';
import { Badge, BarList, Card, CardHeader, EmptyState, Table, fmt, fmtDate } from '@/components/ui';
import { loadConnect } from '../load';
import { AutoSwitch, RunButtons } from '../settings';
import { STATE } from '../state';
import { PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'SampConnect accounts' };

export default async function AccountsPage() {
  const { v, manage } = await loadConnect();
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="SampConnect accounts"
        description="One account per person, made by MADP from its own people."
      />
      <div className="flex flex-col gap-5">
        <Accounts v={v} manage={manage} />
      </div>
    </>
  );
}

function Accounts({ v, manage }: { v: ConnectOverview; manage: boolean }) {
  const running = v.runs.some(
    (r) => r.status === 'running' && Date.now() - Date.parse(r.startedAt) < 3_600_000,
  );
  return (
    <>
      <Card>
        <CardHeader
          title="Accounts for members"
          hint="One per person, however many panels they are on. No sign-up, no password. Running it again never makes anyone twice."
        />
        <div className="grid gap-5 px-5 py-4 lg:grid-cols-2">
          <div className="grid content-start gap-4">
            {manage ? <RunButtons failed={v.failed} running={running} /> : null}
            <p className="text-[12.5px] text-fg-2">
              A dry run counts what would happen and writes nothing. {fmt(v.pending)} people wait for their
              account
              {v.held
                ? `, ${fmt(v.held)} are held back because MADP can’t tell their age or member type`
                : ''}
              .
            </p>
            {v.atDoor ? (
              <p role="status" className="text-[12.5px] font-medium text-accent">
                {fmt(v.atDoor)} {v.atDoor === 1 ? 'member has' : 'members have'} just opened SampConnect
                without an account.{' '}
                {v.auto
                  ? 'MADP is making it now. If this number stays, run a sync of the panel in Panel connections.'
                  : 'Switch on “by themselves” below, or run the accounts now.'}
              </p>
            ) : null}
            <div>
              <p className="mb-2 text-[13px] font-medium">New and changed members, by themselves</p>
              {manage ? <AutoSwitch on={v.auto} /> : <p className="text-[13px]">{v.auto ? 'On' : 'Off'}</p>}
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-[13px]">
            {(Object.keys(STATE) as ConnectAccountState[]).map((k) => (
              <div
                key={k}
                className="flex items-baseline justify-between gap-3 border-b border-border pb-1.5"
                title={STATE[k].hint}
              >
                <dt className="text-fg-2">
                  <Link className="hover:text-accent" href={`/connect/people?show=${k}`}>
                    {STATE[k].name}
                  </Link>
                </dt>
                <dd className="num font-semibold">{fmt(v.states[k])}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Accounts per panel" hint="Someone on two panels counts in both" />
          <BarList rows={v.panels.map((p) => ({ key: p.panel, label: p.name, value: p.people }))} />
        </Card>
        <Card>
          <CardHeader title="Accounts per member type" />
          <BarList
            rows={v.segments
              .filter((s) => s.people)
              .map((s) => ({ key: s.key, label: s.label, value: s.people }))}
          />
        </Card>
      </div>
      <Card>
        <CardHeader title="Runs" hint="Automatic rounds show here when they changed something" />
        {v.runs.length ? (
          <Table head={['When', 'What', 'New', 'Changed', 'Same', 'Held', 'Failed', 'Result']}>
            {v.runs.map((r) => (
              <tr key={r.id}>
                <td className="px-5 py-2.5">{fmtDate(r.startedAt)}</td>
                <td className="px-5 py-2.5">
                  {r.kind === 'dry_run' ? 'Dry run' : r.startedBy ? 'Accounts' : 'Automatic'}
                </td>
                {[r.counts.created, r.counts.updated, r.counts.unchanged, r.counts.held, r.counts.failed].map(
                  (n, i) => (
                    <td key={i} className="num px-5 py-2.5">
                      {fmt(n)}
                    </td>
                  ),
                )}
                <td className="px-5 py-2.5">
                  <Badge
                    tone={r.status === 'succeeded' ? 'teal' : r.status === 'failed' ? 'danger' : 'accent'}
                  >
                    {r.status === 'succeeded' ? 'Done' : r.status === 'failed' ? 'Stopped' : 'Running'}
                  </Badge>
                  {r.error ? <p className="mt-1 text-xs text-danger">{r.error}</p> : null}
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <EmptyState title="No run yet">Start with a dry run: it only counts.</EmptyState>
        )}
      </Card>
    </>
  );
}
