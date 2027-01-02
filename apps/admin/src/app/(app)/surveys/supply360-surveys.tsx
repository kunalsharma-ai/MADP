import { FEATURE_HELP } from '@/lib/feature-help';
import Link from 'next/link';
import type { Supply360Project } from '@madp/contracts';
import { ApiError, api } from '@/lib/api';
import { panelShort } from '@/lib/panel-names';
import { Badge, Card, CardHeader, EmptyState, Table, fmt, fmtDate } from '@/components/ui';
import { StateBadge, StatusCounts, projectHref, projectLabel } from '../supply360/status';

const SHOWN = 10;

/**
 * The surveys Supply360 sent to this brand's members (or to every panel's, without a brand), beside the panel's own. To look at only: Supply360 runs them,
 * and the member list is on the project's page. MADP keeps these itself, so they show even when the panel does not
 * answer. An admin without the Supply360 section sees the panel's surveys only.
 */
export async function Supply360Surveys({ brand, q }: { brand?: string; q?: string }) {
  let all: Supply360Project[];
  try {
    all = await api<Supply360Project[]>(
      brand ? `/supply360-projects?panel=${encodeURIComponent(brand)}` : '/supply360-projects',
    );
  } catch (e) {
    if (e instanceof ApiError && e.status === 403) return null;
    return (
      <Card className="mb-4">
        <EmptyState title="Supply360 surveys could not be loaded">
          Reload this page in a minute. The panel’s own surveys are below.
        </EmptyState>
      </Card>
    );
  }
  const whose = brand ? `${panelShort(brand)} members` : 'members of any panel';
  const find = q?.trim().toLowerCase();
  const rows = find
    ? all.filter((p) => (p.name ?? projectLabel(p.projectRef)).toLowerCase().includes(find))
    : all;
  return (
    <Card className="mb-4" id="supply360">
      <CardHeader
        info={FEATURE_HELP.supply360Surveys}
        title={`Supply360 surveys (${fmt(rows.length)})`}
        hint={`Surveys sent from Supply360 to ${whose}, newest first. Supply360 runs them; here you only follow them.`}
        action={
          <Link href="/supply360#projects" className="text-[13px] font-semibold text-accent hover:underline">
            {rows.length > SHOWN ? `See all ${fmt(rows.length)}` : 'Supply360 console'}
          </Link>
        }
      />
      {rows.length === 0 ? (
        <EmptyState title={find ? 'No Supply360 survey with that name' : 'No Supply360 surveys yet'}>
          {find ? 'Clear the search to see them all.' : `One shows here once Supply360 sends it to ${whose}.`}
        </EmptyState>
      ) : (
        <Table head={['Survey', 'Members', 'Invited', 'Completed', 'Where they stand', 'Last activity']}>
          {rows.slice(0, SHOWN).map((p) => (
            <tr key={`${p.clientId}|${p.projectRef}`} className="align-top hover:bg-surface-2">
              <td className="px-5 py-2.5">
                <Link
                  href={projectHref(p)}
                  title={p.projectRef}
                  className="font-medium text-accent hover:underline"
                >
                  {p.name ?? projectLabel(p.projectRef)}
                </Link>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  <Badge tone="teal">Supply360</Badge>
                  {p.dataMode === 'demo' ? <Badge tone="demo">DEMO</Badge> : null}
                  <StateBadge state={p.state} />
                </div>
              </td>
              <td className="num px-5 py-2.5">{fmt(p.members)}</td>
              <td className="num px-5 py-2.5">
                {fmt(
                  p.counts.invited + p.counts.opened + p.counts.started + p.counts.completed + p.counts.ended,
                )}
              </td>
              <td className="num px-5 py-2.5">{fmt(p.counts.completed)}</td>
              <td className="px-5 py-2.5">
                <StatusCounts counts={p.counts} />
              </td>
              <td className="px-5 py-2.5 text-[12px] text-fg-3">{fmtDate(p.lastActivityAt)}</td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}
