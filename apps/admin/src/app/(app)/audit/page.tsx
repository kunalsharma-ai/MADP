import type { Metadata } from 'next';
import Link from 'next/link';
import type { SessionUser } from '@madp/contracts';
import { api } from '@/lib/api';
import type { AuditRow } from '@/lib/types';
import {
  Badge,
  Card,
  CardHeader,
  PageHeader,
  PanelChip,
  Stat,
  Table,
  btn,
  fmt,
  fmtDate,
  input,
  EmptyState,
} from '@/components/ui';
import { RequestDownloadButton } from '@/components/download-request';
import { Columns3D, Donut3D } from '@/components/dashboard/charts-kit';
import { VerifyChain } from './verify-chain';
import { DownloadMenu } from '@/components/files';
import { scopeText } from '@/lib/export-scope';

export const metadata: Metadata = { title: 'Security audit' };

const FILTERS = ['actorId', 'action', 'targetType', 'targetId', 'outcome', 'from', 'to'] as const;

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  for (const k of [...FILTERS, 'before'] as const) if (sp[k]) qs.set(k, String(sp[k]));
  const [data, me] = await Promise.all([
    api<{ items: AuditRow[]; nextBefore: number | null }>(`/audit?${qs}`),
    api<SessionUser>('/auth/me'),
  ]);
  // The chain check covers every brand's entries, so it needs audit.read on all of them.
  const canVerify = me.permissions.includes('audit.read');
  const exportQs = new URLSearchParams(qs);
  exportQs.delete('before');
  const older = new URLSearchParams(qs);
  if (data.nextBefore) older.set('before', String(data.nextBefore));
  return (
    <>
      <PageHeader
        eyebrow="Governance"
        title="Security audit"
        description="Every admin write and sensitive read, for the brand picked at the top. Entries are append-only and hash-chained: each stores the hash of the one before, so a changed or missing entry shows up in the chain check. Personal data in old and new values is masked."
        actions={
          <div className="flex gap-2">
            {canVerify ? <VerifyChain /> : null}
            {me.permissions.includes('export.pii') ? (
              <RequestDownloadButton
                payload={{ target: 'audit', query: String(exportQs) }}
                title="Every matching audit entry (CSV)"
              >
                Full CSV
              </RequestDownloadButton>
            ) : null}
            <DownloadMenu
              screen="audit"
              title="Security audit"
              subtitle={scopeText(sp)}
              columns={[
                { key: 'at', label: 'When (UTC)', type: 'date' },
                { key: 'brand', label: 'Brand' },
                { key: 'action', label: 'Action' },
                { key: 'outcome', label: 'Outcome' },
                { key: 'actor', label: 'Admin' },
                { key: 'role', label: 'Role' },
                { key: 'target', label: 'Target' },
                { key: 'change', label: 'Change' },
                { key: 'reason', label: 'Reason' },
              ]}
              rows={data.items.map((e) => ({
                at: e.at,
                brand: e.panel?.toUpperCase() ?? '',
                action: e.action,
                outcome: e.outcome,
                actor: `${e.actorType}${e.actorId ? ` · ${e.actorId.slice(0, 8)}` : ''}`,
                role: e.actorRole ?? '',
                target: e.targetType ? `${e.targetType} · ${String(e.targetId ?? '')}` : '',
                change:
                  e.before != null || e.after != null
                    ? `old ${JSON.stringify(e.before)} new ${JSON.stringify(e.after)}`
                    : JSON.stringify(e.metadata),
                reason: e.reason ?? '',
              }))}
            />
          </div>
        }
      />
      {data.items.length ? <AuditCharts items={data.items} /> : null}
      <Card className="mb-4">
        <form className="grid gap-3 px-5 py-4 md:grid-cols-4" method="get">
          <label className="text-[13px]">
            Action (or prefix ending in a dot)
            <input name="action" defaultValue={sp.action} className={input} placeholder="points." />
          </label>
          <label className="text-[13px]">
            Admin id
            <input name="actorId" defaultValue={sp.actorId} className={input} />
          </label>
          <label className="text-[13px]">
            Target type
            <input name="targetType" defaultValue={sp.targetType} className={input} placeholder="member" />
          </label>
          <label className="text-[13px]">
            Target id (member, admin, role)
            <input name="targetId" defaultValue={sp.targetId} className={input} />
          </label>
          <label className="text-[13px]">
            Outcome
            <select name="outcome" defaultValue={sp.outcome ?? ''} className={input}>
              <option value="">Any</option>
              <option value="success">success</option>
              <option value="denied">denied</option>
              <option value="failure">failure</option>
            </select>
          </label>
          <label className="text-[13px]">
            From
            <input type="date" name="from" defaultValue={sp.from} className={input} />
          </label>
          <label className="text-[13px]">
            To
            <input type="date" name="to" defaultValue={sp.to} className={input} />
          </label>
          <div className="flex items-end gap-2">
            <button className={btn.primary}>Filter</button>
            <Link className={btn.ghost} href="/audit">
              Clear
            </Link>
          </div>
        </form>
      </Card>
      <Card>
        <Table
          name="entries"
          partial={!!data.nextBefore || !!sp.before}
          graphs="none"
          empty={<EmptyState title="Nothing matches">Try a wider date, or clear the filters.</EmptyState>}
          remote={{
            path: '/audit',
            params: Object.fromEntries(FILTERS.map((k) => [k, sp[k]])),
            pageParam: 'before',
            cols: {
              0: { filter: { kind: 'date', from: 'from', to: 'to' } },
              2: { filter: { kind: 'text', param: 'action', placeholder: 'points. or members.updated' } },
              3: {
                filter: {
                  kind: 'choice',
                  param: 'outcome',
                  options: ['success', 'denied', 'failure'].map((value) => ({ value, label: value })),
                },
              },
              4: { filter: { kind: 'text', param: 'actorId', placeholder: 'Admin id' } },
              5: { filter: { kind: 'text', param: 'targetId', placeholder: 'Target id' } },
            },
          }}
          head={['When (UTC)', 'Brand', 'Action', 'Outcome', 'Admin', 'Target', 'Change', 'Reason']}
        >
          {data.items.map((e) => (
            <tr key={e.id} className="align-top">
              <td className="px-5 py-2.5 whitespace-nowrap">{fmtDate(e.at)}</td>
              <td className="px-5 py-2.5">{e.panel ? <PanelChip panel={e.panel} /> : '—'}</td>
              <td className="px-5 py-2.5 font-mono text-xs">{e.action}</td>
              <td className="px-5 py-2.5">
                <Badge tone={e.outcome === 'success' ? 'teal' : 'danger'}>{e.outcome}</Badge>
              </td>
              <td className="px-5 py-2.5 font-mono text-xs">
                {e.actorType}
                {e.actorId ? ` · ${e.actorId.slice(0, 8)}` : ''}
                {e.actorRole ? <span className="block text-fg-3">{e.actorRole}</span> : null}
              </td>
              <td className="px-5 py-2.5 font-mono text-xs">
                {e.targetType ? `${e.targetType} · ${String(e.targetId ?? '').slice(0, 24)}` : '—'}
              </td>
              <td className="max-w-sm px-5 py-2.5 font-mono text-[11px] text-fg-3">
                {e.before != null || e.after != null ? (
                  <>
                    <span className="block">old {JSON.stringify(e.before)}</span>
                    <span className="block">new {JSON.stringify(e.after)}</span>
                  </>
                ) : (
                  JSON.stringify(e.metadata)
                )}
              </td>
              <td className="max-w-xs px-5 py-2.5 text-[12px]">{e.reason ?? '—'}</td>
            </tr>
          ))}
        </Table>
        {data.nextBefore ? (
          <div className="border-t border-border px-5 py-3 text-right">
            <Link className={btn.secondary} href={`/audit?${older}`}>
              Older
            </Link>
          </div>
        ) : null}
      </Card>
    </>
  );
}

/** Tiles and charts for the entries on this page: what was done most, and how it ended. */
function AuditCharts({ items }: { items: AuditRow[] }) {
  const group = (f: (e: AuditRow) => string) => {
    const m = new Map<string, number>();
    for (const e of items) m.set(f(e), (m.get(f(e)) ?? 0) + 1);
    return [...m].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  };
  const actions = group((e) => e.action.split('.')[0] ?? e.action).slice(0, 8);
  const outcomes = group((e) => e.outcome);
  const admins = new Set(items.map((e) => e.actorId).filter(Boolean)).size;
  const denied = items.filter((e) => e.outcome !== 'success').length;
  return (
    <div className="mb-4 grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Entries on this page" value={fmt(items.length)} tone="accent" />
        <Stat label="Admins involved" value={fmt(admins)} />
        <Stat label="Not a success" value={fmt(denied)} hint="Refused or failed" />
        <Stat label="Kinds of action" value={fmt(actions.length)} tone="teal" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader
            title="What was done"
            hint="Entries on this page by area (the first part of the action)."
          />
          <div className="px-3 py-3">
            <Columns3D label="Audit entries by area" rows={actions} height={220} />
          </div>
        </Card>
        <Card>
          <CardHeader title="How it ended" />
          <div className="px-5 py-4">
            <Donut3D label="Audit entries by outcome" rows={outcomes} centre="entries" />
          </div>
        </Card>
      </div>
    </div>
  );
}
