import type { Metadata } from 'next';
import { api } from '@/lib/api';
import { getPanels } from '@/lib/panels';
import type { ConnectorRow, ImportActivity, ImportJob, SyncStatus } from '@/lib/types';
import { PageHeader } from '@/components/ui';
import { ConnectorBoard } from './connector-board';

export const metadata: Metadata = { title: 'Connectors & sync' };

export default async function ConnectorsPage() {
  const [rows, jobs, dead, sync, activity, panels] = await Promise.all([
    api<ConnectorRow[]>('/connectors'),
    api<ImportJob[]>('/imports?limit=100'),
    api<{ panel: string; memberCount: number; errorKind: string }[]>('/dead-letters?status=open'),
    api<SyncStatus>('/sync-status'),
    api<ImportActivity>('/imports/activity').catch(() => null),
    getPanels(),
  ]);
  // Answers parked until their member arrives are shown on their own; only real failures count here.
  const deadByPanel: Record<string, { batches: number; members: number }> = {};
  for (const d of dead.filter((x) => x.errorKind !== 'member_not_synced')) {
    const cur = deadByPanel[d.panel] ?? { batches: 0, members: 0 };
    deadByPanel[d.panel] = { batches: cur.batches + 1, members: cur.members + d.memberCount };
  }
  return (
    <>
      <PageHeader
        eyebrow="Data"
        title="Connectors & sync"
        description="How MADP stays in step with each panel. Every panel has its own read-only connection; a green card means its data is coming in. Press Sync now for a quick update."
      />
      <ConnectorBoard
        connectors={rows}
        jobs={jobs}
        sync={sync}
        dead={deadByPanel}
        activity={activity}
        panels={panels}
      />
    </>
  );
}
