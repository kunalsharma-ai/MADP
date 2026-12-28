import type { Metadata } from 'next';
import Link from 'next/link';
import { api } from '@/lib/api';
import { withPanel } from '@/lib/panel';
import { Badge, Card, CardHeader, EmptyState, PageHeader, Pager, Stat, Table, btn, fmt, fmtDate } from '@/components/ui';
import { PAGE_SIZES, readPaging, slicePage } from '@/lib/paging';
import { Columns3D } from '@/components/dashboard/charts-kit';
import { DecideButtons, ReleaseHold } from './points-actions';

export const metadata: Metadata = { title: 'Points approvals' };

import { DownloadMenu } from '@/components/files';

interface Adjustment {
  id: string;
  member: string;
  memberName: string | null;
  points: number;
  reasonCode: string;
  note: string;
  status: 'pending' | 'applied' | 'rejected';
  requestedBy: string;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
}
interface Hold {
  id: string;
  member: string;
  source: string;
  reason: string;
  memberNote: string;
  expectedBy: string | null;
  createdAt: string;
}
const TONE = { pending: 'warn', applied: 'teal', rejected: 'danger' } as const;

export default async function PointsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const status = ['pending', 'applied', 'rejected', 'all'].includes(sp.status ?? '') ? sp.status! : 'pending';
  return (
    <>
      <PageHeader
        eyebrow="Quality & trust"
        title="Points approvals & holds"
        description="Adjustments at or above the brand's four-eyes amount (Brands & settings, 50,000 points by default) wait here until a different admin decides them. Smaller ones apply at once. Balances are always worked out from the ledger and can't go below zero."
      />
      {await withPanel(async () => {
        const [rows, holds] = await Promise.all([
          api<Adjustment[]>(`/panel/points/approvals?status=${status}`),
          api<Hold[]>('/panel/points/holds'),
        ]);
        const paging = readPaging(sp);
        const pg = slicePage(rows, paging.page, paging.size);
        const hp = readPaging(sp, { pageParam: 'hpage', sizeParam: 'hsize' });
        const hpg = slicePage(holds, hp.page, hp.size);
        const net = rows.reduce((a, r) => a + r.points, 0);
        const reasons = [...new Set(rows.map((r) => r.reasonCode))]
          .map((k) => ({
            label: k.replaceAll('_', ' '),
            value: rows.filter((r) => r.reasonCode === k).reduce((a, r) => a + Math.abs(r.points), 0),
          }))
          .sort((a, b) => b.value - a.value)
          .slice(0, 8);
        return (
          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat
                label={status === 'all' ? 'Adjustments' : `Adjustments ${status}`}
                value={fmt(rows.length)}
                tone="accent"
              />
              <Stat
                label="Points added"
                value={fmt(rows.filter((r) => r.points > 0).reduce((a, r) => a + r.points, 0))}
                tone="teal"
              />
              <Stat
                label="Points taken back"
                value={fmt(rows.filter((r) => r.points < 0).reduce((a, r) => a - r.points, 0))}
              />
              <Stat
                label="Holds waiting"
                value={fmt(holds.length)}
                hint={`Net change in this list: ${fmt(net)}`}
              />
            </div>
            {reasons.length ? (
              <Card>
                <CardHeader
                  title="Points by reason"
                  hint="How many points the adjustments in this list move, per reason."
                />
                <div className="px-3 py-3">
                  <Columns3D label="Points per adjustment reason" rows={reasons} height={220} />
                </div>
              </Card>
            ) : null}
            <Card>
              <CardHeader
                title={`${fmt(rows.length)} ${status === 'all' ? '' : `${status} `}adjustment${rows.length === 1 ? '' : 's'}`}
                hint="You can't decide an adjustment you asked for."
                action={
                  <DownloadMenu
                    screen="points"
                    title="Points adjustments"
                    subtitle={`Status: ${status}`}
                    columns={[
                      { key: 'member', label: 'Member' },
                      { key: 'name', label: 'Name' },
                      { key: 'points', label: 'Points', type: 'number' },
                      { key: 'reason', label: 'Reason' },
                      { key: 'note', label: 'Note' },
                      { key: 'status', label: 'Status' },
                      { key: 'by', label: 'Asked by' },
                      { key: 'asked', label: 'Asked', type: 'date' },
                      { key: 'decidedBy', label: 'Decided by' },
                      { key: 'decided', label: 'Decided', type: 'date' },
                    ]}
                    rows={rows.map((a) => ({
                      member: a.member,
                      name: a.memberName,
                      points: a.points,
                      reason: a.reasonCode,
                      note: a.note,
                      status: a.status,
                      by: a.requestedBy,
                      asked: a.createdAt,
                      decidedBy: a.decidedBy,
                      decided: a.decidedAt,
                    }))}
                  />
                }
              />
              <div className="flex gap-1 px-5 pt-3 text-[12px]">
                {['pending', 'applied', 'rejected', 'all'].map((k) => (
                  <Link
                    key={k}
                    href={`/points?status=${k}`}
                    className={`${btn.ghost} ${status === k ? 'bg-surface-2 text-fg' : ''}`}
                  >
                    {k}
                  </Link>
                ))}
              </div>
              {rows.length === 0 ? (
                <EmptyState title="Nothing here" />
              ) : (
                <Table head={['Member', 'Points', 'Reason', 'Note', 'Status', 'Asked', 'Decided', '']}>
                  {pg.rows.map((a) => (
                    <tr key={a.id}>
                      <td className="px-5 py-2.5">
                        <Link href={`/members/${a.member}`} className="text-accent hover:underline">
                          {a.memberName ?? a.member}
                        </Link>
                      </td>
                      <td className={`num px-5 py-2.5 font-medium ${a.points < 0 ? 'text-danger' : ''}`}>
                        {a.points > 0 ? '+' : ''}
                        {fmt(a.points)}
                      </td>
                      <td className="px-5 py-2.5">{a.reasonCode.replaceAll('_', ' ')}</td>
                      <td className="px-5 py-2.5">{a.note}</td>
                      <td className="px-5 py-2.5">
                        <Badge tone={TONE[a.status]}>{a.status}</Badge>
                      </td>
                      <td className="px-5 py-2.5">{fmtDate(a.createdAt)}</td>
                      <td className="px-5 py-2.5">{fmtDate(a.decidedAt)}</td>
                      <td className="px-5 py-2.5">
                        {a.status === 'pending' ? <DecideButtons id={a.id} /> : null}
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
              <Pager total={pg.total} page={pg.page} size={paging.size} sizes={PAGE_SIZES} path="/points" params={sp} />
            </Card>
            <Card>
              <CardHeader
                title={`${fmt(holds.length)} open holds`}
                hint="Points held while the quality team checks a survey or reward (Hold on a line of the member's Points ledger). They are out of the member's balance until released. Members see the note, not the reason."
                action={
                  <DownloadMenu
                    screen="points"
                    title="Points on hold"
                    columns={[
                      { key: 'member', label: 'Member' },
                      { key: 'source', label: 'Source' },
                      { key: 'reason', label: 'Reason' },
                      { key: 'note', label: 'Member sees' },
                      { key: 'expected', label: 'Expected by', type: 'date' },
                      { key: 'since', label: 'Held since', type: 'date' },
                    ]}
                    rows={holds.map((h) => ({
                      member: h.member,
                      source: h.source,
                      reason: h.reason,
                      note: h.memberNote,
                      expected: h.expectedBy,
                      since: h.createdAt,
                    }))}
                  />
                }
              />
              {holds.length === 0 ? (
                <EmptyState title="No open holds" />
              ) : (
                <Table head={['Member', 'Source', 'Reason', 'Member sees', 'Expected by', 'Held since', '']}>
                  {hpg.rows.map((h) => (
                    <tr key={h.id}>
                      <td className="px-5 py-2.5">
                        <Link
                          href={`/members/${h.member}`}
                          className="font-mono text-[12px] text-accent hover:underline"
                        >
                          {h.member}
                        </Link>
                      </td>
                      <td className="px-5 py-2.5">{h.source}</td>
                      <td className="px-5 py-2.5">{h.reason}</td>
                      <td className="px-5 py-2.5 text-fg-2">{h.memberNote}</td>
                      <td className="px-5 py-2.5">{fmtDate(h.expectedBy)}</td>
                      <td className="px-5 py-2.5">{fmtDate(h.createdAt)}</td>
                      <td className="px-5 py-2.5">
                        <ReleaseHold id={h.id} />
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
              <Pager
                total={hpg.total}
                page={hpg.page}
                size={hp.size}
                sizes={PAGE_SIZES}
                path="/points"
                params={sp}
                pageParam="hpage"
                sizeParam="hsize"
              />
            </Card>
          </div>
        );
      })}
    </>
  );
}
