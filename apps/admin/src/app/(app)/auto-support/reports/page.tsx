import type { Metadata } from 'next';
import { api } from '@/lib/api';
import { Badge, Card, CardHeader, EmptyState, PageHeader, Table, fmt, input, pill } from '@/components/ui';
import { SubNav } from '../sub-nav';
import { PANEL_LABEL, words } from '../shared';
import { UnmatchedList } from './unmatched-list';

export const metadata: Metadata = { title: 'Support reports' };

interface Metrics {
  period: { from: string; to: string; panel: string | null; mode: string };
  totals: {
    total: number;
    auto: number;
    agent: number;
    open: number;
    reopened: number;
    escalated: number;
    unmatched: number;
    breaches: number;
  };
  measures: Record<string, number | null>;
  targets: Record<string, number>;
  byIntent: {
    intent: string | null;
    tickets: number;
    auto: number;
    no: number;
    yes: number;
    noRate: number | null;
    autoRate: number | null;
  }[];
  handoffReasons: { reason: string; n: number }[];
  agents: { agent: string; email: string | null; assigned: number; replies: number; resolved: number }[];
  weeks: {
    week: string;
    total: number;
    auto: number;
    autoRate: number | null;
    unmatchedRate: number | null;
  }[];
  autoActions: { action: string; n: number; value: number; failed: number }[];
  deflected: { yes: number; no: number };
}
interface Unmatched {
  words: { term: string; count: number }[];
  phrases: { term: string; count: number }[];
  texts: {
    ticketId: number;
    ticketNo: string;
    panel: string;
    text: string;
    reviewed: boolean;
    converted: string | null;
    createdAt: string;
  }[];
  mostNo: { intent: string | null; no: number; noRate: number | null }[];
}

const MEASURES: { key: string; label: string; unit: string; better: 'up' | 'down'; target: string }[] = [
  {
    key: 'autoResolutionRate',
    label: 'Solved with no person',
    unit: '%',
    better: 'up',
    target: 'autoResolutionRate',
  },
  {
    key: 'firstReplyWithin10sRate',
    label: 'First reply within 10 s',
    unit: '%',
    better: 'up',
    target: 'firstReplyWithin10sRate',
  },
  { key: 'reopenRate', label: 'Reopened', unit: '%', better: 'down', target: 'reopenRate' },
  { key: 'unmatchedRate', label: 'No topic found', unit: '%', better: 'down', target: 'unmatchedRate' },
  {
    key: 'humanReplyHours',
    label: 'Person replies within',
    unit: 'h',
    better: 'down',
    target: 'humanReplyHours',
  },
  {
    key: 'hcpHumanReplyHours',
    label: 'HCP: person replies within',
    unit: 'h',
    better: 'down',
    target: 'hcpHumanReplyHours',
  },
];

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  for (const k of ['from', 'to', 'panel', 'mode'] as const) if (sp[k]) qs.set(k, sp[k]!);
  const [m, u] = await Promise.all([
    api<Metrics>(`/support/config/reports?${qs}`),
    api<Unmatched>(`/support/config/unmatched?${qs}`),
  ]);
  const max = Math.max(1, ...m.weeks.map((w) => w.total));
  return (
    <>
      <PageHeader
        eyebrow="Automated support"
        title="Support reports"
        description="The measures of the spec, counted honestly: a ticket counts as solved automatically only if no person touched it and it was never reopened. Help Centre answers are shown apart. DEMO tickets are never mixed into live numbers."
      />
      <SubNav />
      <Card className="mb-4">
        <form className="flex flex-wrap items-end gap-2 px-5 py-4" action="/auto-support/reports">
          <label className="text-[12px] text-fg-3">
            From
            <input
              type="date"
              name="from"
              defaultValue={sp.from ?? m.period.from.slice(0, 10)}
              className={input}
            />
          </label>
          <label className="text-[12px] text-fg-3">
            To
            <input type="date" name="to" defaultValue={sp.to ?? ''} className={input} />
          </label>
          <label className="w-48 text-[12px] text-fg-3">
            Panel
            <select name="panel" defaultValue={sp.panel ?? ''} className={input}>
              <option value="">All panels</option>
              {Object.entries(PANEL_LABEL).map(([c, n]) => (
                <option key={c} value={c}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="w-32 text-[12px] text-fg-3">
            Data
            <select name="mode" defaultValue={sp.mode ?? 'live'} className={input}>
              <option value="live">Live</option>
              <option value="demo">DEMO</option>
            </select>
          </label>
          <button className={pill(true)}>Show</button>
          {m.period.mode === 'demo' ? <Badge tone="demo">DEMO data</Badge> : null}
        </form>
      </Card>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
        {MEASURES.map((x) => {
          const v = m.measures[x.key] ?? null;
          const t = m.targets[x.target] ?? null;
          const good = v != null && t != null && (x.better === 'up' ? v >= t : v <= t);
          const pct =
            v == null ? 0 : x.unit === '%' ? Math.min(100, v) : t ? Math.min(100, (v / t) * 100) : 0;
          return (
            <Card key={x.key}>
              <div className="px-4 py-3">
                <p className="text-[12px] font-medium text-fg-3">{x.label}</p>
                <p
                  className={`num text-[24px] font-semibold ${v == null ? 'text-fg-3' : good ? 'text-teal' : 'text-warn'}`}
                >
                  {v == null ? '—' : `${v}${x.unit === '%' ? '%' : ' h'}`}
                </p>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                  <div
                    className={`h-full rounded-full ${good ? 'bg-teal' : 'bg-warn'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="mt-1 text-[11px] text-fg-3">
                  Target {x.better === 'up' ? '≥' : '≤'} {t}
                  {x.unit === '%' ? '%' : ' h'}
                </p>
              </div>
            </Card>
          );
        })}
      </div>
      <div className="mb-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Week by week"
            hint={`${fmt(m.totals.total)} tickets · ${fmt(m.totals.auto)} solved automatically · ${fmt(m.totals.open)} open · ${fmt(m.totals.breaches)} replies overdue`}
          />
          {m.weeks.length === 0 ? (
            <EmptyState title="No tickets in this period" />
          ) : (
            <ul className="grid gap-2 px-5 py-4 text-[12.5px]">
              {m.weeks.map((w) => (
                <li key={w.week} className="grid grid-cols-[90px_1fr_120px] items-center gap-3">
                  <span className="text-fg-3">{w.week}</span>
                  <span className="relative h-5 overflow-hidden rounded-full bg-surface-2">
                    <span
                      className="absolute inset-y-0 left-0 rounded-full bg-accent/30"
                      style={{ width: `${(w.total / max) * 100}%` }}
                    />
                    <span
                      className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#10b981] to-[#14b8a6]"
                      style={{ width: `${(w.auto / max) * 100}%` }}
                    />
                  </span>
                  <span className="num text-right">
                    {fmt(w.total)} · {w.autoRate ?? '—'}% auto
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Why tickets went to a person" />
          <ul className="grid gap-1.5 px-5 py-4 text-[12.5px]">
            {m.handoffReasons.length === 0 ? <li className="text-fg-3">None</li> : null}
            {m.handoffReasons.map((r) => (
              <li key={r.reason} className="flex justify-between gap-2">
                <span>{words(r.reason)}</span>
                <span className="num font-semibold">{fmt(r.n)}</span>
              </li>
            ))}
          </ul>
          <CardHeader title="Help Centre" hint="Answered without a ticket" />
          <p className="px-5 py-3 text-[12.5px]">
            {fmt(m.deflected.yes)} said an article helped · {fmt(m.deflected.no)} said it did not
          </p>
        </Card>
      </div>
      <div className="mb-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader
            title="By topic"
            hint={`“No, it didn't help” should stay under ${m.targets.noRatePerIntent}% for each topic.`}
          />
          <Table head={['Topic', 'Tickets', 'Automatic', '“No” rate']}>
            {m.byIntent.map((r) => (
              <tr key={r.intent ?? 'none'}>
                <td className="px-5 py-2 font-mono">{r.intent ?? 'none yet'}</td>
                <td className="num px-5 py-2">{fmt(r.tickets)}</td>
                <td className="num px-5 py-2">{r.autoRate ?? '—'}%</td>
                <td
                  className={`num px-5 py-2 ${r.noRate != null && r.noRate > m.targets.noRatePerIntent! ? 'font-semibold text-danger' : ''}`}
                >
                  {r.noRate ?? '—'}%
                </td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card>
          <CardHeader
            title="Automatic fixes"
            hint="Points credited, links resent and other actions, with refusals."
          />
          <Table head={['Action', 'Done', 'Value', 'Refused']}>
            {m.autoActions.map((a) => (
              <tr key={a.action}>
                <td className="px-5 py-2">{words(a.action)}</td>
                <td className="num px-5 py-2">{fmt(a.n)}</td>
                <td className="num px-5 py-2">{fmt(a.value)}</td>
                <td className="num px-5 py-2">{fmt(a.failed)}</td>
              </tr>
            ))}
          </Table>
          <CardHeader title="Agents" />
          <Table head={['Agent', 'Assigned', 'Replies', 'Solved']}>
            {m.agents.map((a) => (
              <tr key={a.agent}>
                <td className="px-5 py-2">{a.email ?? a.agent}</td>
                <td className="num px-5 py-2">{fmt(a.assigned)}</td>
                <td className="num px-5 py-2">{fmt(a.replies)}</td>
                <td className="num px-5 py-2">{fmt(a.resolved)}</td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
      <UnmatchedList data={u} />
    </>
  );
}
