import type { Metadata } from 'next';
import { loadConnect } from '../load';
import { PanelForm } from '../settings';
import { PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'SampConnect on the panels' };

export default async function PanelsPage() {
  const { v, manage, connected } = await loadConnect();
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="SampConnect on the panels"
        description="Switch SampConnect on or off for each panel, after its privacy page is updated."
      />
      <div className="flex flex-col gap-5">
        {v.panels.map((p) => (
          <PanelForm key={`${p.panel}:${JSON.stringify(p)}`} p={p} ro={!manage || !connected} />
        ))}
      </div>
    </>
  );
}
