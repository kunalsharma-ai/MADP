import type { Metadata } from 'next';
import { getPanels } from '@/lib/panels';
import { getSegments } from '@/lib/segments';
import { ParentsStrip } from '@/components/parents-strip';
import { DataModeBadge, DemoBanner, PageHeader } from '@/components/ui';
import { loadPanellists, loadSummary } from './actions';
import { readDirFilters } from './filters';
import { PanellistBoard } from './panellist-board';

export const metadata: Metadata = { title: 'Panellist directory' };

export default async function PanellistsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [segmentList, panelList, sp] = await Promise.all([getSegments(), getPanels(), searchParams]);
  const filters = readDirFilters(
    sp,
    panelList.map((p) => p.code),
    segmentList.map((s) => s.key),
  );
  const [page, summary] = await Promise.all([loadPanellists(filters), loadSummary(filters)]);
  return (
    <>
      <PageHeader
        eyebrow="Audience"
        title="Panellist directory"
        description="Everyone across the panels, one card per unique person. Click a tile or chip to filter, click a person to see them. Contact details stay masked, and opening a full profile is logged."
        actions={<DataModeBadge mode={page.dataMode} />}
      />
      <DemoBanner mode={page.dataMode} />
      <ParentsStrip brand="all" />
      <PanellistBoard
        panels={panelList}
        segments={segmentList
          .filter((s) => s.status === 'active')
          .map((s) => ({ key: s.key, label: s.label, minors: s.minors }))}
        initial={{ page, summary }}
        initialFilters={filters}
      />
    </>
  );
}
