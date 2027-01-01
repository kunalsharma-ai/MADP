import type { Metadata } from 'next';
import Link from 'next/link';
import {
  BENEFIT_CHECK_LABELS,
  BENEFIT_OFFERS,
  BENEFIT_OFFER_LABELS,
  BENEFIT_ORDER_LABELS,
  BENEFIT_ORDER_STATES,
  BENEFIT_SOURCES,
  BenefitAdminOrdersQuerySchema,
  worthText,
  type BenefitAdminOrders,
} from '@madp/contracts';
import { Country, countryName } from '@/components/country';
import { MemberLink } from '@/components/member-link';
import {
  Badge,
  Card,
  EmptyState,
  PageHeader,
  Pager,
  Table,
  btn,
  fmt,
  fmtDate,
  input,
  pill,
} from '@/components/ui';
import { api } from '@/lib/api';
import { readPaging } from '@/lib/paging';
import { OrderState } from '../lib';
import { canIn, loadBenefits } from '../load';
import { Answer, ConfirmUsed } from './confirm';
import { Decide, DownloadOrders } from './decide';

export const metadata: Metadata = { title: 'Requests & history' };

const SOURCE = { points: 'SampCoins', free: 'Free', scratch: 'Scratch card', wheel: 'Wheel' } as const;

export default async function BenefitOrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { page, size } = readPaging(sp);
  const { page: _p, size: _s, ...rest } = sp;
  const given = Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v === 'string' && v));
  const asked = BenefitAdminOrdersQuerySchema.safeParse(given);
  const { page: _1, limit: _2, ...q } = asked.success ? asked.data : BenefitAdminOrdersQuerySchema.parse({});
  const params = Object.fromEntries(
    Object.entries(q).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]])),
  );
  const [desk, can, list] = await Promise.all([
    loadBenefits(),
    canIn('benefits_orders'),
    api<BenefitAdminOrders>(
      `/benefits/orders?${new URLSearchParams({ ...params, page: String(page), limit: String(size) })}`,
    ),
  ]);
  const link = (state?: string) => {
    const s = new URLSearchParams(params);
    if (state) s.set('state', state);
    else s.delete('state');
    s.delete('help');
    return `/benefits/orders?${s}`;
  };
  const pick = (name: keyof typeof q, label: string, options: [string, string][]) => (
    <label className="grid gap-1 text-[12px] font-medium text-fg-3">
      {label}
      <select name={name} defaultValue={q[name] ?? ''} className={input}>
        <option value="">All</option>
        {options.map(([id, n]) => (
          <option key={id} value={id}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <>
      <PageHeader
        eyebrow="Rewards & Benefits"
        title="Requests & history"
        description="Everything members took or won, and what waits for your yes. A no gives the SampCoins back at once."
        actions={
          <>
            {can.manage ? <ConfirmUsed /> : null}
            <DownloadOrders search={new URLSearchParams(params).toString()} shown={list.total} />
          </>
        }
      />
      <nav aria-label="State" className="mb-4 flex flex-wrap gap-2">
        <Link
          href={link()}
          className={pill(!q.state && !q.help)}
          aria-current={!q.state && !q.help ? 'page' : undefined}
        >
          All
        </Link>
        <Link
          href="/benefits/orders?help=open"
          className={pill(q.help === 'open')}
          aria-current={q.help ? 'page' : undefined}
        >
          Questions
          {desk.helpOpen ? <span className="num">{fmt(desk.helpOpen)}</span> : null}
        </Link>
        {BENEFIT_ORDER_STATES.map((s) => (
          <Link
            key={s}
            href={link(s)}
            className={pill(q.state === s)}
            aria-current={q.state === s ? 'page' : undefined}
          >
            {BENEFIT_ORDER_LABELS[s]}
            {s === 'waiting' && desk.waiting ? <span className="num">{fmt(desk.waiting)}</span> : null}
          </Link>
        ))}
      </nav>
      <Card>
        <form className="grid items-end gap-3 px-5 py-4 sm:grid-cols-3 lg:grid-cols-5">
          {q.help ? <input type="hidden" name="help" value={q.help} /> : null}
          {q.state ? <input type="hidden" name="state" value={q.state} /> : null}
          {pick(
            'source',
            'Got by',
            BENEFIT_SOURCES.map((s) => [s, SOURCE[s]]),
          )}
          {pick(
            'rewardId',
            'Reward',
            desk.rewards.map((r) => [r.rewardId, r.title]),
          )}
          {pick(
            'brandId',
            'Brand',
            desk.brands.map((b) => [b.brandId, b.name]),
          )}
          {pick(
            'gameId',
            'Campaign',
            desk.games.map((g) => [g.gameId, g.title]),
          )}
          {pick(
            'offer',
            'Kind',
            BENEFIT_OFFERS.map((k) => [k, BENEFIT_OFFER_LABELS[k]]),
          )}
          {pick('who', 'Who', [
            ['members', 'Panel members'],
            ['others', 'Other SampConnect users'],
          ])}
          <label className="grid gap-1 text-[12px] font-medium text-fg-3">
            From
            <input type="date" name="from" defaultValue={q.from} className={input} />
          </label>
          <label className="grid gap-1 text-[12px] font-medium text-fg-3">
            To
            <input type="date" name="to" defaultValue={q.to} className={input} />
          </label>
          <label className="grid gap-1 text-[12px] font-medium text-fg-3">
            Country (two letters)
            <input name="country" maxLength={2} placeholder="IN" defaultValue={q.country} className={input} />
          </label>
          <label className="grid gap-1 text-[12px] font-medium text-fg-3">
            Reference
            <input name="q" placeholder="RB-…" defaultValue={q.q} className={input} />
          </label>
          <span className="flex gap-2">
            <button className={btn.primary}>Show</button>
            <Link href="/benefits/orders" className={btn.secondary}>
              Clear
            </Link>
          </span>
        </form>
        {asked.success ? null : (
          <p className="px-5 pb-3 text-[13px] text-danger">
            One of the filters can’t be read, so everything is shown.
          </p>
        )}
        {list.items.length ? (
          <Table
            name="reward orders"
            total={list.total}
            head={['Person', 'Reward', 'Got by', 'Country', 'When', 'State', '']}
          >
            {list.items.map((o) => (
              <tr key={o.orderId}>
                <td className="px-5 py-2.5">
                  {o.accounts[0] ? (
                    <MemberLink id={o.accounts[0].externalUserId} brand={o.accounts[0].panel}>
                      {o.name}
                    </MemberLink>
                  ) : (
                    o.name
                  )}
                  <span className="block font-mono text-[11.5px] text-fg-3">{o.ref}</span>
                </td>
                <td className="px-5 py-2.5">
                  <span className="font-medium">{o.title}</span>
                  <span className="block text-fg-3">
                    {[o.brandName, worthText(o.worth)].filter(Boolean).join(' · ')}
                  </span>
                </td>
                <td className="px-5 py-2.5">
                  {o.points ? <span className="num">{fmt(o.points)} SC</span> : SOURCE[o.source]}
                </td>
                <td className="px-5 py-2.5" title={countryName(o.country)}>
                  <Country code={o.country} compact />
                </td>
                <td className="px-5 py-2.5">
                  {fmtDate(o.at)}
                  <ul className="text-[11.5px] text-fg-3">
                    {(
                      [
                        ['Viewed', o.events.viewedAt],
                        ['Copied', o.events.copiedAt],
                        ['Marked as used', o.events.usedAt],
                        ['Used at the shop', o.events.confirmedAt],
                      ] as const
                    ).map(([k, at]) => (at ? <li key={k}>{`${k} ${fmtDate(at)}`}</li> : null))}
                  </ul>
                </td>
                <td className="px-5 py-2.5">
                  <OrderState state={o.state} label={BENEFIT_ORDER_LABELS[o.state]} />
                  {o.state === 'waiting' ? (
                    <span className="mt-1 flex flex-wrap gap-1">
                      {o.checks.map((c) => (
                        <Badge key={c}>{BENEFIT_CHECK_LABELS[c]}</Badge>
                      ))}
                    </span>
                  ) : o.note ? (
                    <span className="block max-w-60 text-[12px] text-fg-3">{o.note}</span>
                  ) : null}
                </td>
                <td className="px-5 py-2.5 text-right">
                  {o.state === 'waiting' && can.manage ? <Decide order={o} /> : null}
                  <Answer order={o} can={!!can.manage} />
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <EmptyState title={Object.keys(params).length ? 'Nothing matches' : 'Nobody took anything yet'} />
        )}
        <Pager page={page} size={size} total={list.total} path="/benefits/orders" params={params} />
      </Card>
    </>
  );
}
