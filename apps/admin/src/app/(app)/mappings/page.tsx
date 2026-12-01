import type { Metadata } from 'next';
import type { SessionUser } from '@madp/contracts';
import { getPanels } from '@/lib/panels';
import { api } from '@/lib/api';
import { DataModeBadge, DemoBanner, PageHeader } from '@/components/ui';
import type { Workbench as Data } from './model';
import { Workbench } from './workbench';

export const metadata: Metadata = { title: 'Mapping workbench' };

export default async function MappingsPage() {
  const [panelList, data, me] = await Promise.all([
    getPanels(),
    api<Data>('/mappings/workbench'),
    api<SessionUser>('/auth/me').catch(() => null),
  ]);
  return (
    <>
      <PageHeader
        eyebrow="Data"
        title="Mapping workbench"
        description="Each panel asks the same thing in its own words. Link every panel question to one common question so audience counts can use answers from all panels together. Suggestions come from matching words; nothing is linked until a person presses Approve."
        actions={<DataModeBadge mode={data.dataMode} />}
      />
      <DemoBanner mode={data.dataMode} />
      <Workbench
        data={data}
        panels={panelList.map((p) => ({ code: p.code, name: p.shortName }))}
        meId={me?.id ?? null}
      />
    </>
  );
}
