import type { Metadata } from 'next';
import Link from 'next/link';
import { CircleCheck, Circle } from 'lucide-react';
import {
  BENEFIT_OFFERS,
  BENEFIT_OFFER_LABELS,
  BENEFIT_ORDER_LABELS,
  BENEFIT_ORDER_STATES,
  BenefitStatsQuerySchema,
  type BenefitLiability,
  type BenefitStats,
} from '@madp/contracts';
import { Flag, countryName } from '@/components/country';
import { Donut3D, Wave } from '@/components/dashboard/charts-kit';
import { DownloadMenu } from '@/components/files';
import {
  Badge,
  BarList,
  Card,
  CardHeader,
  PageHeader,
  Stat,
  Table,
  btn,
  fmt,
  fmtDate,
  input,
} from '@/components/ui';
import { api } from '@/lib/api';
import { loadBenefits } from './load';

export const metadata: Metadata = { title: 'Rewards dashboard' };

const money = (n: number, currency: string) => {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 }).format(
      n,
    );
  } catch {
    return `${currency} ${fmt(n)}`;
  }
};

export default async function BenefitsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const given = Object.fromEntries(Object.entries(sp).filter(([, v]) => typeof v === 'string' && v));
  const asked = BenefitStatsQuerySchema.safeParse(given);
  const q = asked.success ? asked.data : {};
  const search = new URLSearchParams(
    Object.entries(q).flatMap(([k, v]) => (v ? [[k, String(v)]] : [])),
  ).toString();
  const [d, s, l] = await Promise.all([
    loadBenefits(),
    api<BenefitStats>(`/benefits/stats?${search}`),
    api<BenefitLiability>('/benefits/liability'),
  ]);
  const open = d.rewards.filter((r) => !r.archivedAt);
  const live = open.filter((r) => r.state === 'live').length;
  const out = open.filter((r) => r.state === 'out');
  const steps: [boolean, string, string][] = [
    [d.brands.length > 0, 'Add a brand you have an agreement with', '/benefits/rewards?tab=brands'],
    [live > 0, 'Add a voucher, upload its codes and switch it on', '/benefits/rewards'],
    [d.settings.enabled, 'Open the section', '/benefits/settings#open'],
    [d.settings.redeem, 'Let members use their SampCoins', '/benefits/settings#open'],
  ];
  const needs: [string, string][] = [
    ...(d.waiting
      ? ([[`${fmt(d.waiting)} waiting for your yes`, '/benefits/orders?state=waiting']] as const)
      : []),
    ...(d.helpOpen
      ? ([[`${fmt(d.helpOpen)} questions about a reward`, '/benefits/orders?help=open']] as const)
      : []),
    ...out.slice(0, 5).map((r): [string, string] => [`${r.title} is out of stock`, '/benefits/rewards']),
    ...l.low
      .filter((r) => r.left > 0)
      .slice(0, 5)
      .map((r): [string, string] => [`${r.title}: only ${fmt(r.left)} left`, '/benefits/rewards']),
  ].map((x) => [x[0], x[1]]);
  const total = BENEFIT_ORDER_STATES.reduce((n, k) => n + s.orders[k], 0);
  const plays = s.games.reduce((n, g) => n + g.plays, 0);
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
        title="Rewards dashboard"
        description="What members do with their SampCoins: rewards taken, cards and wheels played, offers opened. Separate from the panels’ survey rewards."
        actions={
          <DownloadMenu
            screen="benefit_stats"
            title="Rewards & Benefits by day"
            subtitle={`${s.from} to ${s.to}${search ? ` (${search.replaceAll('&', ', ')})` : ''}`}
            columns={[
              { key: 'day', label: 'Day' },
              { key: 'orders', label: 'Rewards taken', type: 'number' },
              { key: 'points', label: 'SampCoins used', type: 'number' },
              { key: 'plays', label: 'Turns', type: 'number' },
            ]}
            rows={s.days}
          />
        }
      />

      {steps.every(([done]) => done) ? null : (
        <Card className="mb-5">
          <CardHeader title="Before you open" hint="Members see nothing until the last two are done" />
          <ol className="grid gap-2 px-5 py-4 sm:grid-cols-2">
            {steps.map(([done, words, href]) => (
              <li key={words}>
                <Link
                  href={href}
                  className="flex items-center gap-2.5 rounded-xl border border-border px-3 py-2.5 text-[13.5px] transition hover:border-accent/50"
                >
                  {done ? (
                    <CircleCheck className="size-5 text-teal" aria-hidden />
                  ) : (
                    <Circle className="size-5 text-fg-3" aria-hidden />
                  )}
                  <span className={done ? 'text-fg-3' : 'font-medium'}>{words}</span>
                  <span className="sr-only">{done ? 'done' : 'to do'}</span>
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      )}
      {needs.length ? (
        <Card className="mb-5">
          <CardHeader title="Needs you" />
          <ul className="flex flex-wrap gap-2 px-5 py-4">
            {needs.map(([words, href]) => (
              <li key={words}>
                <Link href={href} className={btn.secondary}>
                  {words}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card className="mb-5">
        <form className="grid items-end gap-3 px-5 py-4 sm:grid-cols-3 lg:grid-cols-5">
          <label className="grid gap-1 text-[12px] font-medium text-fg-3">
            From
            <input type="date" name="from" defaultValue={q.from ?? s.from.slice(0, 10)} className={input} />
          </label>
          <label className="grid gap-1 text-[12px] font-medium text-fg-3">
            To
            <input type="date" name="to" defaultValue={q.to ?? s.to.slice(0, 10)} className={input} />
          </label>
          <label className="grid gap-1 text-[12px] font-medium text-fg-3">
            Country (two letters)
            <input name="country" maxLength={2} placeholder="IN" defaultValue={q.country} className={input} />
          </label>
          {pick('who', 'Who', [
            ['members', 'Panel members'],
            ['others', 'Other SampConnect users'],
          ])}
          {pick(
            'categoryId',
            'Category',
            d.categories.map((c) => [c.categoryId, c.name]),
          )}
          {pick(
            'brandId',
            'Brand',
            d.brands.map((b) => [b.brandId, b.name]),
          )}
          {pick(
            'gameId',
            'Wheel or card',
            d.games.map((g) => [g.gameId, g.title]),
          )}
          {pick(
            'campaignId',
            'Campaign',
            d.campaigns.map((c) => [c.campaignId, c.title]),
          )}
          {pick(
            'offer',
            'Kind',
            BENEFIT_OFFERS.map((k) => [k, BENEFIT_OFFER_LABELS[k]]),
          )}
          {pick(
            'state',
            'State',
            BENEFIT_ORDER_STATES.map((k) => [k, BENEFIT_ORDER_LABELS[k]]),
          )}
          <span className="flex gap-2">
            <button className={btn.primary}>Show</button>
            <Link href="/benefits" className={btn.secondary}>
              Clear
            </Link>
          </span>
        </form>
        {asked.success ? null : (
          <p className="px-5 pb-3 text-[13px] text-danger">
            One of the filters can’t be read, so everything is shown.
          </p>
        )}
      </Card>

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="SampCoins earned"
          value={fmt(s.points.earned)}
          hint={s.won ? `${fmt(s.won)} of them won on wheels and cards` : 'By everybody, in this time'}
        />
        <Stat
          label="SampCoins used"
          value={fmt(s.points.used)}
          hint={s.points.back ? `${fmt(s.points.back)} given back` : 'Nothing given back'}
          tone="accent"
        />
        <Stat label="Rewards taken" value={fmt(total)} hint={`${fmt(s.people)} people`} tone="teal" />
        <Stat
          label="Rewards open now"
          value={fmt(live)}
          hint={out.length ? `${fmt(out.length)} out of stock` : 'None out of stock'}
        />
      </div>

      <Card className="mb-5">
        <CardHeader
          title="From handed over to used"
          hint="Each step is counted on its own. “Used at the shop” only when a shop or partner said so."
        />
        <ol className="grid gap-3 px-5 py-4 sm:grid-cols-5">
          {(
            [
              ['Issued', s.steps.issued],
              ['Viewed', s.steps.viewed],
              ['Code copied', s.steps.copied],
              ['Marked as used', s.steps.used],
              ['Used at the shop', s.steps.confirmed],
            ] as const
          ).map(([label, n]) => {
            const share = s.steps.issued ? Math.round((n / s.steps.issued) * 100) : 0;
            return (
              <li key={label} className="rounded-2xl bg-surface-2 p-3.5 text-[13px]">
                <span className="text-fg-3">{label}</span>
                <b className="num block text-[22px]">{fmt(n)}</b>
                <span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-border">
                  <span className="block h-full rounded-full bg-accent" style={{ width: `${share}%` }} />
                </span>
                <span className="text-[12px] text-fg-3">{share}% of the issued</span>
              </li>
            );
          })}
        </ol>
      </Card>

      <div className="mb-5 grid items-start gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Rewards taken each day"
            hint={`${fmtDate(s.from).split(',')[0]} to ${fmtDate(s.to).split(',')[0]}`}
          />
          <div className="px-3 py-3">
            <Wave
              rows={s.days.map((x) => ({ label: x.day.slice(5), value: x.orders }))}
              label="Rewards taken each day"
            />
          </div>
        </Card>
        <Card>
          <CardHeader title="Where they stand" />
          {total ? (
            <Donut3D
              rows={BENEFIT_ORDER_STATES.filter((k) => s.orders[k]).map((k) => ({
                label: BENEFIT_ORDER_LABELS[k],
                value: s.orders[k],
              }))}
              label="Rewards by state"
              centre={fmt(total)}
            />
          ) : (
            <p className="px-5 py-6 text-sm text-fg-3">Nothing in this time.</p>
          )}
        </Card>
      </div>

      <Card className="mb-5">
        <CardHeader
          title="SampCoins held, and what there is to give"
          hint={`Now, for everybody. ${fmt(l.people)} people hold SampCoins.`}
          action={
            <Badge tone={l.covered >= 100 ? 'teal' : l.covered >= 50 ? 'warn' : 'danger'}>
              {fmt(l.covered)}% covered by stock
            </Badge>
          }
        />
        <div className="grid gap-4 px-5 py-4 text-[13px] sm:grid-cols-2 xl:grid-cols-4">
          {(
            [
              ['SampCoins people hold', fmt(l.held), 'All of them'],
              ['Can be used here', fmt(l.usable), 'After the limit for old SampCoins'],
              [
                'Stock, at its price in SampCoins',
                fmt(l.stockPoints),
                l.unlimited ? `${fmt(l.unlimited)} more without a limit` : 'Codes and pieces you put in',
              ],
              ['Waiting for a yes', fmt(l.waiting.points), `SampCoins in ${fmt(l.waiting.orders)} requests`],
            ] as const
          ).map(([label, n, hint]) => (
            <div key={label}>
              <p className="text-fg-3">{label}</p>
              <p className="num text-xl font-semibold">{n}</p>
              <p className="text-[12px] text-fg-3">{hint}</p>
            </div>
          ))}
        </div>
        {l.money.length ? (
          <Table head={['Currency', 'Stock is worth', 'If all SampCoins were used']}>
            {l.money.map((m) => (
              <tr key={m.currency}>
                <td className="px-5 py-2.5 font-medium">{m.currency}</td>
                <td className="num px-5 py-2.5">{money(m.stock, m.currency)}</td>
                <td className="num px-5 py-2.5">
                  {m.ifAllUsed === null ? 'Not known yet' : `about ${money(m.ifAllUsed, m.currency)}`}
                </td>
              </tr>
            ))}
          </Table>
        ) : null}
      </Card>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Most taken rewards" />
          <BarList
            rows={s.top.map((r) => ({
              key: r.rewardId,
              label: r.brandName ? `${r.title} · ${r.brandName}` : r.title,
              value: r.orders,
            }))}
            empty="Nothing in this time."
          />
        </Card>
        <Card>
          <CardHeader title="Countries" />
          <BarList
            rows={s.countries.map((c) => ({
              key: c.country ?? '-',
              label: (
                <span className="inline-flex items-center gap-2">
                  <Flag code={c.country} /> {countryName(c.country)}
                </span>
              ),
              value: c.orders,
            }))}
            empty="Nothing in this time."
          />
        </Card>
        <Card>
          <CardHeader title="Scratch cards and wheels" hint={`${fmt(plays)} turns`} />
          {s.games.length ? (
            <Table head={['Campaign', 'Turns', 'People', 'Won']}>
              {s.games.map((g) => (
                <tr key={g.gameId}>
                  <td className="px-5 py-2.5 font-medium">{g.title}</td>
                  <td className="num px-5 py-2.5">{fmt(g.plays)}</td>
                  <td className="num px-5 py-2.5">{fmt(g.people)}</td>
                  <td className="num px-5 py-2.5">{fmt(g.wins)}</td>
                </tr>
              ))}
            </Table>
          ) : (
            <p className="px-5 py-6 text-sm text-fg-3">No turns in this time.</p>
          )}
        </Card>
        <Card>
          <CardHeader title="Partner offers" hint="Clicks, and purchases the partner reported" />
          {s.offers.length ? (
            <Table head={['Offer', 'Clicks', 'People', 'Purchases']}>
              {s.offers.map((o) => (
                <tr key={o.rewardId}>
                  <td className="px-5 py-2.5 font-medium">{o.title}</td>
                  <td className="num px-5 py-2.5">{fmt(o.clicks)}</td>
                  <td className="num px-5 py-2.5">{fmt(o.people)}</td>
                  <td className="num px-5 py-2.5">{fmt(o.conversions)}</td>
                </tr>
              ))}
            </Table>
          ) : (
            <p className="px-5 py-6 text-sm text-fg-3">No clicks in this time.</p>
          )}
        </Card>
      </div>
    </>
  );
}
