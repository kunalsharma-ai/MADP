import type { Metadata } from 'next';
import { api } from '@/lib/api';
import { FromCopy, NotServed, notServed, withPanel } from '@/lib/panel';
import { Columns3D, Donut3D } from '@/components/dashboard/charts-kit';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Stat,
  Table,
  fmt,
  fmtDate,
  Pager,
} from '@/components/ui';
import { wholeList } from '@/lib/paging';
import { ReasonAction } from '@/components/reason-action';
import { CatalogueForm, OfferForm } from './forms';

export const metadata: Metadata = { title: 'Rewards' };

import { DownloadMenu } from '@/components/files';
import { DeleteContent } from '@/app/(app)/members/delete-tools';

interface Redemption {
  id: string;
  reference: string;
  item: { title?: string; kind?: string };
  points: number;
  status: string;
  payout: { method: string | null; masked: string };
  member: { name: string; email: string; teen: boolean } | null;
  createdAt: string;
}
interface Item {
  key: string;
  /** Since the Archive (MFR, admin.trash); older panel builds leave it out. */
  id?: string;
  kind: string;
  title: string;
  points: number;
  value: number | null;
  audience: string[];
  active: boolean;
}
interface Draw {
  id: string;
  month: string;
  title: string;
  status: string;
  ticketPoints: number;
  countries: string[];
  closesAt: string;
  members: number;
  tickets: number;
}
interface Offer {
  id: string;
  title: string;
  multiplier: number;
  startsAt: string;
  endsAt: string;
  active: boolean;
}

const TONE: Record<string, 'neutral' | 'accent' | 'teal' | 'warn' | 'danger'> = {
  requested: 'accent',
  guardian_pending: 'warn',
  approved: 'teal',
  fulfilled: 'neutral',
  rejected: 'danger',
  cancelled: 'neutral',
};

function Actions({ r }: { r: Redemption }) {
  return (
    <div className="flex flex-wrap gap-1">
      {r.status === 'requested' ? (
        <ReasonAction
          op={{ op: 'redemption', id: r.id, status: 'approved' }}
          label="Approve"
          done="Approved"
        />
      ) : null}
      {r.status === 'approved' ? (
        <ReasonAction
          op={{ op: 'redemption', id: r.id, status: 'fulfilled' }}
          label="Mark paid"
          done="Marked paid"
          placeholder="How it was paid (reference)"
        />
      ) : null}
      {['requested', 'approved', 'guardian_pending'].includes(r.status) ? (
        <ReasonAction
          op={{ op: 'redemption', id: r.id, status: 'rejected' }}
          label="Reject"
          done="Rejected; the points are back"
          danger
        />
      ) : null}
    </div>
  );
}

const STEP_LABEL: Record<string, string> = {
  requested: 'Waiting',
  approved: 'Approved',
  guardian_pending: 'Guardian',
  fulfilled: 'Paid',
  rejected: 'Declined',
};

export default async function RewardsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  return (
    <>
      <PageHeader
        eyebrow="Panel"
        title="Rewards"
        description="The redemption queue, the catalogue, prize draws and bonus offers. Nothing here pays anyone: “Mark paid” records that the team paid a request by hand. Approving and paying need the brand's redemptions switch on; at the four-eyes amount a second admin marks it paid."
      />
      {await withPanel(async (brand) => {
        const [q, items, draws, offers] = await Promise.all([
          api<{
            items: Redemption[];
            counts: Record<string, { n: number; points: number }>;
            switches: { redemptions: boolean; teenRedemptions: boolean };
            teensHidden: boolean;
            source?: 'madp_copy';
            redeemed?: { entries: number; points: number; members: number };
          }>('/panel/redemptions?status=open'),
          api<Item[]>('/panel/rewards/catalogue').catch(notServed),
          api<{ enabled: boolean; items: Draw[] }>('/panel/draws').catch(notServed),
          api<Offer[]>('/panel/offers').catch(notServed),
        ]);
        const copy = q.source === 'madp_copy';
        const c = (s: string) => q.counts[s]?.n ?? 0;
        const list = wholeList(q.items, sp);
        return (
          <div className="grid gap-4">
            {copy ? (
              <FromCopy brand={brand}>
                The list below is the points members redeemed, as the panel recorded them. MADP can&apos;t see
                the request queue, payout details or the switches for this panel, so nothing here can be
                approved or paid.
              </FromCopy>
            ) : null}
            {copy ? (
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                <Stat label="Redemptions recorded" value={fmt(q.redeemed?.entries ?? 0)} tone="accent" />
                <Stat label="Points redeemed" value={fmt(q.redeemed?.points ?? 0)} tone="teal" />
                <Stat label="Members who redeemed" value={fmt(q.redeemed?.members ?? 0)} />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Stat label="Waiting for a decision" value={fmt(c('requested'))} tone="accent" />
                <Stat label="Approved, not yet paid" value={fmt(c('approved'))} />
                <Stat label="Waiting for a guardian" value={fmt(c('guardian_pending'))} />
                <Stat
                  label="Redemptions switch"
                  value={q.switches.redemptions ? 'On' : 'Off'}
                  hint={`Teen learning rewards: ${q.switches.teenRedemptions ? 'on' : 'off'}`}
                  tone={q.switches.redemptions ? 'teal' : undefined}
                />
              </div>
            )}
            {Object.keys(q.counts).length ? (
              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader
                    title="Requests in the queue"
                    hint="How many redemption requests are at each step."
                  />
                  <div className="px-5 py-4">
                    <Donut3D
                      label="Redemption requests by step"
                      centre="requests"
                      rows={Object.entries(q.counts).map(([k, v]) => ({
                        label: STEP_LABEL[k] ?? k,
                        value: v.n,
                      }))}
                    />
                  </div>
                </Card>
                <Card>
                  <CardHeader title="Points at each step" hint="The points those requests would pay out." />
                  <div className="px-3 py-3">
                    <Columns3D
                      label="Points per redemption step"
                      height={220}
                      rows={Object.entries(q.counts).map(([k, v]) => ({
                        label: STEP_LABEL[k] ?? k,
                        value: v.points,
                      }))}
                    />
                  </div>
                </Card>
              </div>
            ) : null}
            <Card>
              <CardHeader
                title={copy ? 'Redeemed points (latest 100)' : 'Redemption queue'}
                hint={
                  copy
                    ? 'Newest first, from the reward ledger MADP syncs.'
                    : q.teensHidden
                      ? 'Teen requests are hidden: they need teen access.'
                      : 'Oldest first. Payout addresses are always masked.'
                }
                action={
                  <DownloadMenu
                    table="withdrawals"
                    screen="rewards"
                    title="Redemption queue"
                    columns={[
                      { key: 'reference', label: 'Request' },
                      { key: 'name', label: 'Member' },
                      { key: 'email', label: 'E-mail' },
                      { key: 'teen', label: 'Teen' },
                      { key: 'reward', label: 'Reward' },
                      { key: 'kind', label: 'Kind' },
                      { key: 'points', label: 'Points', type: 'number' },
                      { key: 'method', label: 'Payout method' },
                      { key: 'to', label: 'Payout to (masked)' },
                      { key: 'status', label: 'Status' },
                      { key: 'asked', label: 'Asked', type: 'date' },
                    ]}
                    rows={q.items.map((r) => ({
                      reference: r.reference,
                      name: r.member?.name ?? '',
                      email: r.member?.email ?? '',
                      teen: r.member?.teen ?? null,
                      reward: r.item.title ?? '',
                      kind: r.item.kind ?? '',
                      points: r.points,
                      method: r.payout.method,
                      to: r.payout.masked,
                      status: r.status,
                      asked: r.createdAt,
                    }))}
                  />
                }
              />
              {q.items.length === 0 ? (
                <EmptyState title={copy ? 'No redeemed points synced yet' : 'Nothing waiting'}>
                  {copy
                    ? 'Redemptions appear here once the panel records them and MADP syncs its rewards.'
                    : 'Requests appear here once members can redeem (the redemptions switch).'}
                </EmptyState>
              ) : (
                <Table
                  name="withdrawals"
                  total={list.total}
                  graphs="graphs"
                  head={['Request', 'Member', 'Reward', 'Points', 'Payout to', 'Status', '']}
                >
                  {list.rows.map((r) => (
                    <tr key={r.id}>
                      <td className="px-5 py-2.5">
                        <p className="font-mono text-[12px]">{r.reference}</p>
                        <p className="text-[11px] text-fg-3">{fmtDate(r.createdAt)}</p>
                      </td>
                      <td className="px-5 py-2.5">
                        <p>
                          {r.member?.name ?? '—'} {r.member?.teen ? <Badge tone="warn">Teen</Badge> : null}
                        </p>
                        <p className="text-[11px] text-fg-3">{r.member?.email}</p>
                      </td>
                      <td className="px-5 py-2.5">{r.item.title}</td>
                      <td className="num px-5 py-2.5">{fmt(r.points)}</td>
                      <td className="px-5 py-2.5 text-[12px]">
                        {r.payout.method} · {r.payout.masked}
                      </td>
                      <td className="px-5 py-2.5">
                        <Badge tone={TONE[r.status] ?? 'neutral'}>{r.status.replace('_', ' ')}</Badge>
                      </td>
                      <td className="px-5 py-2.5">{copy ? null : <Actions r={r} />}</td>
                    </tr>
                  ))}
                </Table>
              )}
              {list.pager ? <Pager {...list.pager} path="/rewards" params={sp} /> : null}
            </Card>
            {items === null ? (
              <NotServed brand={brand} what="reward catalogue" />
            ) : (
              <>
                <CatalogueForm />
                <Card>
                  <CardHeader
                    title={`Catalogue (${fmt(items.length)})`}
                    hint="While the catalogue is empty, members see the placeholder list from the engagement settings."
                    action={
                      <DownloadMenu
                        screen="rewards"
                        title="Reward catalogue"
                        columns={[
                          { key: 'title', label: 'Reward' },
                          { key: 'key', label: 'Key' },
                          { key: 'kind', label: 'Kind' },
                          { key: 'points', label: 'Points', type: 'number' },
                          { key: 'value', label: 'Value', type: 'money' },
                          { key: 'audience', label: 'For' },
                          { key: 'active', label: 'Active' },
                        ]}
                        rows={items.map((i) => ({
                          title: i.title,
                          key: i.key,
                          kind: i.kind,
                          points: i.points,
                          value: i.value,
                          audience: i.audience.join(', '),
                          active: i.active,
                        }))}
                      />
                    }
                  />
                  {items.length === 0 ? (
                    <EmptyState title="No rewards yet" />
                  ) : (
                    <Table head={['Reward', 'Kind', 'Points', 'For', '', '']}>
                      {items.map((i) => (
                        <tr key={i.key}>
                          <td className="px-5 py-2.5">
                            <p className="font-medium">{i.title}</p>
                            <p className="font-mono text-[11px] text-fg-3">{i.key}</p>
                          </td>
                          <td className="px-5 py-2.5">{i.kind}</td>
                          <td className="num px-5 py-2.5">{fmt(i.points)}</td>
                          <td className="px-5 py-2.5 text-[12px]">
                            {i.audience.length ? i.audience.join(', ') : 'everyone'}
                          </td>
                          <td className="px-5 py-2.5">
                            {i.active ? <Badge tone="teal">Live</Badge> : <Badge>Retired</Badge>}
                          </td>
                          <td className="px-5 py-2.5">
                            {i.id ? <DeleteContent kind="reward" id={i.id} name={i.title} /> : null}
                          </td>
                        </tr>
                      ))}
                    </Table>
                  )}
                </Card>
              </>
            )}
            {draws === null ? (
              <NotServed brand={brand} what="prize draws" />
            ) : (
              <Card>
                <CardHeader
                  title="Prize draws"
                  hint={
                    draws.enabled
                      ? 'The draw switch is on for this brand.'
                      : 'The draw switch is off: members see no draw and a draw can’t be run. It stays off until legal clears each country.'
                  }
                  action={
                    <DownloadMenu
                      screen="rewards"
                      title="Prize draws"
                      columns={[
                        { key: 'month', label: 'Month' },
                        { key: 'title', label: 'Draw' },
                        { key: 'countries', label: 'Countries' },
                        { key: 'ticket', label: 'Points per ticket', type: 'number' },
                        { key: 'members', label: 'Members', type: 'number' },
                        { key: 'tickets', label: 'Tickets', type: 'number' },
                        { key: 'status', label: 'Status' },
                        { key: 'closes', label: 'Closes', type: 'date' },
                      ]}
                      rows={draws.items.map((d) => ({
                        month: d.month,
                        title: d.title,
                        countries: d.countries.join(', '),
                        ticket: d.ticketPoints,
                        members: d.members,
                        tickets: d.tickets,
                        status: d.status,
                        closes: d.closesAt,
                      }))}
                    />
                  }
                />
                {draws.items.length === 0 ? (
                  <EmptyState title="No draws" />
                ) : (
                  <Table head={['Month', 'Draw', 'Countries', 'Entries', 'Status', '']}>
                    {draws.items.map((d) => (
                      <tr key={d.id}>
                        <td className="px-5 py-2.5 font-mono text-[12px]">{d.month}</td>
                        <td className="px-5 py-2.5">
                          {d.title}
                          <p className="text-[11px] text-fg-3">closes {fmtDate(d.closesAt)}</p>
                        </td>
                        <td className="px-5 py-2.5 text-[12px]">
                          {d.countries.join(', ').toUpperCase() || 'nowhere'}
                        </td>
                        <td className="num px-5 py-2.5">
                          {fmt(d.members)} members · {fmt(d.tickets)} tickets
                        </td>
                        <td className="px-5 py-2.5">
                          <Badge>{d.status}</Badge>
                        </td>
                        <td className="px-5 py-2.5">
                          {d.status === 'open' ? (
                            <div className="flex gap-1">
                              {draws.enabled ? (
                                <ReasonAction
                                  op={{ op: 'draw', id: d.id, action: 'run' }}
                                  label="Run draw"
                                  done="Draw run"
                                />
                              ) : null}
                              <ReasonAction
                                op={{ op: 'draw', id: d.id, action: 'cancel' }}
                                label="Cancel"
                                done="Cancelled; tickets refunded"
                                danger
                              />
                            </div>
                          ) : d.status === 'cancelled' ? (
                            <DeleteContent kind="draw" id={d.id} name={d.title} />
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Card>
            )}
            {offers === null ? (
              <NotServed brand={brand} what="bonus offers" />
            ) : (
              <>
                <OfferForm />
                <Card>
                  <CardHeader
                    title="Bonus offers"
                    action={
                      <DownloadMenu
                        screen="rewards"
                        title="Bonus offers"
                        columns={[
                          { key: 'title', label: 'Offer' },
                          { key: 'multiplier', label: 'Multiplier', type: 'number' },
                          { key: 'starts', label: 'Starts', type: 'date' },
                          { key: 'ends', label: 'Ends', type: 'date' },
                          { key: 'active', label: 'Active' },
                        ]}
                        rows={offers.map((o) => ({
                          title: o.title,
                          multiplier: o.multiplier,
                          starts: o.startsAt,
                          ends: o.endsAt,
                          active: o.active,
                        }))}
                      />
                    }
                  />
                  {offers.length === 0 ? (
                    <EmptyState title="No offers" />
                  ) : (
                    <Table head={['Offer', 'Multiplier', 'Runs', '']}>
                      {offers.map((o) => (
                        <tr key={o.id}>
                          <td className="px-5 py-2.5">{o.title}</td>
                          <td className="num px-5 py-2.5">{o.multiplier}×</td>
                          <td className="px-5 py-2.5 text-[12px]">
                            {fmtDate(o.startsAt)} to {fmtDate(o.endsAt)}
                          </td>
                          <td className="px-5 py-2.5">
                            {o.active ? (
                              <ReasonAction
                                op={{ op: 'offer-end', id: o.id }}
                                label="End now"
                                done="Offer ended"
                                danger
                              />
                            ) : (
                              <div className="flex flex-wrap items-center gap-1">
                                <Badge>Ended</Badge>
                                <DeleteContent kind="offer" id={o.id} name={o.title} />
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </Table>
                  )}
                </Card>
              </>
            )}
          </div>
        );
      })}
    </>
  );
}
