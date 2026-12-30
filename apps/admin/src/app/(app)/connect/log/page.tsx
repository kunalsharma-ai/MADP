import type { Metadata } from 'next';
import Link from 'next/link';
import type { ConnectAuditPage } from '@madp/contracts';
import { api } from '@/lib/api';
import { Card, CardHeader, EmptyState, Table, btn, fmtDate } from '@/components/ui';
import { NotReachable, loadConnect } from '../load';
import { PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'SampConnect log' };

export default async function LogPage({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  const sp = await searchParams;
  const { v, connected } = await loadConnect();
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="SampConnect log"
        description="Everything that was done in SampConnect, as it wrote it down."
      />
      <div className="flex flex-col gap-5">
        {connected ? <Log before={sp.before} /> : <NotReachable problem={v.connection.problem} />}
      </div>
    </>
  );
}

async function Log({ before }: { before?: string }) {
  const at = before && !Number.isNaN(Date.parse(before)) ? new Date(before).toISOString() : null;
  const r = await api<ConnectAuditPage>(`/connect/audit${at ? `?before=${encodeURIComponent(at)}` : ''}`);
  return (
    <Card>
      <CardHeader
        title="What was done in SampConnect"
        hint="As SampConnect wrote it down. MADP’s own Audit log has the same changes with their reasons."
      />
      {r.items.length ? (
        <Table head={['When', 'Who', 'What', 'Details']}>
          {r.items.map((x) => (
            <tr key={x.id}>
              <td className="px-5 py-2.5">{fmtDate(x.at)}</td>
              <td className="px-5 py-2.5">{x.by ?? 'A member'}</td>
              <td className="px-5 py-2.5">
                {x.action.replace(/^(panel_network|network)\./, '').replaceAll(/[._]/g, ' ')}
              </td>
              <td className="max-w-md break-words px-5 py-2.5 text-xs text-fg-3">
                {x.target ? `${x.target.type} ${x.target.id} ` : ''}
                {Object.keys(x.detail).length ? JSON.stringify(x.detail) : ''}
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <EmptyState title="Nothing yet" />
      )}
      {r.next ? (
        <p className="px-5 py-4">
          <Link className={btn.secondary} href={`/connect/log?before=${encodeURIComponent(r.next)}`}>
            Older
          </Link>
        </p>
      ) : null}
    </Card>
  );
}
