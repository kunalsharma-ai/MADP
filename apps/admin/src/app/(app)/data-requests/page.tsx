import type { Metadata } from 'next';
import { api } from '@/lib/api';
import Link from 'next/link';
import { FromCopy, withPanel } from '@/lib/panel';
import { Badge, Card, CardHeader, EmptyState, PageHeader, Pager, Stat, Table, fmt, fmtDate } from '@/components/ui';
import { PAGE_SIZES, readPaging, slicePage } from '@/lib/paging';
import { Donut3D } from '@/components/dashboard/charts-kit';
import { ReasonAction } from '@/components/reason-action';
import { AccountCarryOut } from '@/components/account-carry-out';

export const metadata: Metadata = { title: 'Data requests' };

import { DownloadMenu } from '@/components/files';

interface AccountAction {
  id: string;
  memberId: string;
  action: 'hold' | 'deactivate' | 'delete' | 'reactivate';
  requestedKind: string | null;
  days: number | null;
  dueAt: string | null;
  purgeOpen: boolean;
  restoreUntil: string | null;
  reason: string;
  appliedAt: string;
  lastError: string | null;
}

const KIND: Record<string, string> = {
  delete: 'Delete account',
  deactivate: 'Deactivate',
  hold: 'Hold',
  reactivate: 'Reactivate',
};
const kindLabel = (kind: string, days?: number | null) =>
  `${KIND[kind] ?? kind}${kind === 'deactivate' && days ? ` for ${days} days` : ''}`;

interface Req {
  id: string;
  kind: string;
  days?: number | null;
  status: string;
  reason: string;
  member: { name: string; email: string; teen: boolean } | null;
  createdAt: string;
  ageDays: number;
}

export default async function DataRequestsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const paging = readPaging(sp);
  return (
    <>
      <PageHeader
        eyebrow="Privacy"
        title="Data requests"
        description="Members' requests from My Account to delete, deactivate (30, 60 or 90 days), hold or reactivate their account. Carry out does it on the panel: the member is signed out at once, a deactivation ends by itself, and a deleted account is removed for good by a second admin after the 30- or 60-day window."
      />
      {await withPanel(async (brand) => {
        const r = await api<{ total: number; items: Req[]; source?: 'madp_copy' }>(
          '/panel/data-requests?status=open',
        );
        const copy = r.source === 'madp_copy';
        const pg = slicePage(r.items, paging.page, paging.size);
        const byStatus = [...new Set(r.items.map((x) => x.status))].map((k) => ({
          label: k.replaceAll('_', ' '),
          value: r.items.filter((x) => x.status === k).length,
        }));
        const oldest = r.items.length ? Math.max(...r.items.map((x) => x.ageDays)) : 0;
        return (
          <div className="grid gap-4">
            {copy ? (
              <FromCopy brand={brand}>
                These are the open privacy requests recorded in MADP that name this panel (access, correction,
                deletion or restriction). The reference column shows where each one came from. Work them on{' '}
                <Link href="/privacy" className="font-semibold text-accent hover:underline">
                  Privacy
                </Link>
                .
              </FromCopy>
            ) : null}
            <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
              <div className="grid grid-cols-2 gap-3">
                <Stat label="Open requests" value={fmt(r.total)} tone="accent" />
                <Stat
                  label="Oldest waiting"
                  value={r.items.length ? `${fmt(oldest)} days` : '—'}
                  hint="Days since the member asked"
                />
                <Stat label="From teens" value={fmt(r.items.filter((x) => x.member?.teen).length)} />
                <Stat
                  label="Waiting over 20 days"
                  value={fmt(r.items.filter((x) => x.ageDays > 20).length)}
                  tone="teal"
                />
              </div>
              <Card>
                <CardHeader title="Requests by step" />
                <div className="px-5 py-4">
                  {byStatus.length ? (
                    <Donut3D label="Open data requests by step" rows={byStatus} centre="open" />
                  ) : (
                    <EmptyState title="Nothing open" />
                  )}
                </div>
              </Card>
            </div>
            <Card>
              <CardHeader
                title={`${r.total} open`}
                action={
                  <DownloadMenu
                    screen="data_requests"
                    title="Data requests (open)"
                    columns={[
                      { key: 'name', label: 'Member' },
                      { key: 'email', label: 'E-mail' },
                      { key: 'teen', label: 'Teen' },
                      { key: 'kind', label: 'Request' },
                      { key: 'reason', label: 'Reason' },
                      { key: 'status', label: 'Status' },
                      { key: 'days', label: 'Waiting (days)', type: 'number' },
                      { key: 'created', label: 'Asked', type: 'date' },
                    ]}
                    rows={r.items.map((d) => ({
                      name: d.member?.name ?? '',
                      email: d.member?.email ?? '',
                      teen: d.member?.teen ?? null,
                      kind: kindLabel(d.kind, d.days),
                      reason: d.reason,
                      status: d.status,
                      days: d.ageDays,
                      created: d.createdAt,
                    }))}
                  />
                }
              />
              {r.items.length === 0 ? (
                <EmptyState title="No open requests" />
              ) : (
                <Table head={['Member', 'Request', 'Waiting', 'Status', '']}>
                  {pg.rows.map((d) => (
                    <tr key={d.id}>
                      <td className="px-5 py-2.5">
                        {d.member?.name ?? '—'} {d.member?.teen ? <Badge tone="warn">Teen</Badge> : null}
                        <p className="text-[11px] text-fg-3">{d.member?.email}</p>
                      </td>
                      <td className="px-5 py-2.5 text-[12px]">
                        {kindLabel(d.kind, d.days)}
                        {d.reason ? ` · “${d.reason}”` : ''}
                        <p className="text-fg-3">{fmtDate(d.createdAt)}</p>
                      </td>
                      <td className="num px-5 py-2.5">{d.ageDays} days</td>
                      <td className="px-5 py-2.5">
                        <Badge tone={d.status === 'approved' ? 'teal' : 'accent'}>{d.status}</Badge>
                      </td>
                      <td className="px-5 py-2.5">
                        {copy ? (
                          <Link
                            href="/privacy"
                            className="text-[12px] font-semibold text-accent hover:underline"
                          >
                            Open in Privacy
                          </Link>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {d.member ? (
                              <AccountCarryOut id={d.id} kind={d.kind} days={d.days ?? null} />
                            ) : null}
                            <ReasonAction
                              op={{ op: 'data-request', id: d.id, status: 'rejected' }}
                              label="Reject"
                              done="Rejected"
                              danger
                            />
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
              <Pager total={pg.total} page={pg.page} size={paging.size} sizes={PAGE_SIZES} path="/data-requests" params={sp} />
            </Card>
            {copy ? null : <AccountActionsCard sp={sp} />}
          </div>
        );
      })}
    </>
  );
}

/** Holds, deactivations and deletes carried out from this page that are still running, soonest end first. */
async function AccountActionsCard({ sp }: { sp: Record<string, string | undefined> }) {
  const r = await api<{ total: number; items: AccountAction[] }>('/panel/account-actions?state=active');
  const paging = readPaging(sp, { pageParam: 'apage', sizeParam: 'asize' });
  const pg = slicePage(r.items, paging.page, paging.size);
  return (
    <Card>
      <CardHeader title={`Accounts on hold, deactivated or deleted (${r.total})`} />
      {r.items.length === 0 ? (
        <EmptyState title="Nothing running" />
      ) : (
        <Table head={['Member', 'Action', 'Ends', '']}>
          {pg.rows.map((a) => {
            const restorable =
              a.action === 'delete' && !!a.restoreUntil && new Date(a.restoreUntil) > new Date();
            return (
              <tr key={a.id}>
                <td className="px-5 py-2.5 text-[12px]">
                  <Link href={`/members/${a.memberId}`} className="font-semibold text-accent hover:underline">
                    Open member
                  </Link>
                  <p className="text-fg-3">“{a.reason}”</p>
                </td>
                <td className="px-5 py-2.5 text-[12px]">
                  <Badge tone={a.action === 'delete' ? 'warn' : 'accent'}>
                    {kindLabel(a.action, a.days)}
                  </Badge>
                  <p className="text-fg-3">since {fmtDate(a.appliedAt)}</p>
                  {a.lastError ? <p className="text-danger">Last try failed: {a.lastError}</p> : null}
                </td>
                <td className="px-5 py-2.5 text-[12px]">
                  {a.action === 'hold'
                    ? 'No end date'
                    : a.action === 'delete'
                      ? a.purgeOpen
                        ? 'Window over: ready to delete for good'
                        : `Delete for good after ${fmtDate(a.dueAt)}`
                      : `Back on ${fmtDate(a.dueAt)}`}
                  {a.action === 'delete' && restorable ? (
                    <p className="text-fg-3">Can be restored until {fmtDate(a.restoreUntil)}</p>
                  ) : null}
                </td>
                <td className="px-5 py-2.5">
                  <div className="flex flex-wrap gap-1">
                    {a.action !== 'delete' ? (
                      <ReasonAction
                        op={{ op: 'account-end', id: a.id }}
                        label="Reactivate now"
                        done="Reactivated"
                      />
                    ) : null}
                    {restorable ? (
                      <ReasonAction op={{ op: 'account-end', id: a.id }} label="Restore" done="Restored" />
                    ) : null}
                    {a.purgeOpen ? (
                      <ReasonAction
                        op={{ op: 'account-purge', id: a.id }}
                        label="Delete for good"
                        done="Deleted for good"
                        placeholder="Reason (a second admin; cannot be undone)"
                        danger
                      />
                    ) : null}
                  </div>
                </td>
              </tr>
            );
          })}
        </Table>
      )}
      <Pager
        total={pg.total}
        page={pg.page}
        size={paging.size}
        sizes={PAGE_SIZES}
        path="/data-requests"
        params={sp}
        pageParam="apage"
        sizeParam="asize"
      />
    </Card>
  );
}
