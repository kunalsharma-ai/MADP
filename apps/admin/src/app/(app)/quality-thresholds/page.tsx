import type { Metadata } from 'next';
import type { QualityThresholdView, SessionUser } from '@madp/contracts';
import { api } from '@/lib/api';
import { withPanel } from '@/lib/panel';
import { Badge, Card, CardHeader, PageHeader, Table } from '@/components/ui';
import { ThresholdEditor } from './editor';
import { SOURCES } from './sources';

export const metadata: Metadata = { title: 'Quality thresholds' };

export default async function QualityThresholdsPage() {
  return (
    <>
      <PageHeader
        eyebrow="Quality & trust"
        title="Quality thresholds"
        description="Every number behind this brand's quality score in one place. Change them with a reason; a second admin approves. MADP's own numbers apply at once. The panel's numbers go to the panel when it supports it, otherwise they wait here."
      />
      {await withPanel(async (brand) => {
        const [view, me] = await Promise.all([
          api<QualityThresholdView>(`/quality-thresholds?panel=${brand}`),
          api<SessionUser>('/auth/me'),
        ]);
        const canManage = me.permissions.includes('quality.manage');
        return (
          <div className="grid gap-4">
            <ThresholdEditor view={view} meId={me.id} canManage={canManage} />
            <Card>
              <CardHeader
                title="Where quality points come from"
                hint="What each panel does today (read from the panels' code on 4 Dec 2026), and where you manage it."
              />
              <Table head={['Source', 'T2O', 'MFR', 'MHO', 'Managed from MADP']}>
                {SOURCES.map((s) => (
                  <tr key={s.key}>
                    <td className="px-5 py-3 align-top">
                      <p className="font-medium">{s.label}</p>
                      <p className="text-xs text-fg-3">{s.detail}</p>
                    </td>
                    <td className="px-5 py-3 align-top text-xs">{s.t2o}</td>
                    <td className="px-5 py-3 align-top text-xs">{s.mfr}</td>
                    <td className="px-5 py-3 align-top text-xs">{s.mho}</td>
                    <td className="px-5 py-3 align-top">
                      <Badge tone={s.madp === 'yes' ? 'teal' : s.madp === 'panel' ? 'warn' : 'neutral'}>
                        {s.madp === 'yes'
                          ? 'Yes, works now'
                          : s.madp === 'panel'
                            ? 'Saved here, panel must accept'
                            : 'No (nothing to set)'}
                      </Badge>
                      <p className="mt-1 text-xs text-fg-3">{s.where}</p>
                    </td>
                  </tr>
                ))}
              </Table>
            </Card>
          </div>
        );
      })}
    </>
  );
}
