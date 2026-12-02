import type { Metadata } from 'next';
import { api } from '@/lib/api';
import { Card, CardHeader, PageHeader, Table, fmtDate } from '@/components/ui';
import { SubNav } from '../sub-nav';
import { SwitchBoard, type SwitchRow } from './switch-board';

export const metadata: Metadata = { title: 'Automation control' };

interface Meta {
  panels: {
    code: string;
    name: string;
    sensitive: boolean;
    mode: 'demo' | 'live';
    offers: { status: boolean; actions: boolean };
  }[];
  intents: { code: string; name: string; category: string; panelScope: string[]; active: boolean }[];
}

export default async function ControlPage() {
  const [rows, meta, history] = await Promise.all([
    api<(SwitchRow & { on: boolean })[]>('/support/config/switches'),
    api<Meta>('/support/config/meta'),
    api<
      {
        id: number;
        entityId: string;
        data: { enabled: boolean; pausedUntil: string | null; requireApproval: boolean };
        reason: string | null;
        createdAt: string;
      }[]
    >('/support/config/switches/history'),
  ]);
  return (
    <>
      <PageHeader
        eyebrow="Automated support"
        title="Automation control"
        description="Switch automatic answers off for everything, one panel or one topic, pause them for a while, ask for approval before each reply, or show an incident message. Changes apply within seconds and every change is kept with who made it and why."
      />
      <SubNav />
      <SwitchBoard rows={rows} panels={meta.panels} intents={meta.intents} />
      <Card className="mt-4">
        <CardHeader title="Recent changes" hint="Newest first." />
        <Table head={['When', 'Switch', 'State', 'Reason']}>
          {history.slice(0, 40).map((h) => (
            <tr key={h.id}>
              <td className="px-5 py-2 text-[12px] text-fg-3">{fmtDate(h.createdAt)}</td>
              <td className="px-5 py-2 font-mono text-[12px]">
                {h.entityId.replace(/:+$/, '').replace(/::/g, ':')}
              </td>
              <td className="px-5 py-2 text-[12px]">
                {h.data.enabled
                  ? 'On'
                  : h.data.pausedUntil
                    ? `Paused until ${fmtDate(h.data.pausedUntil)}`
                    : 'Off'}
                {h.data.requireApproval ? ' · approval' : ''}
              </td>
              <td className="px-5 py-2 text-[12px] text-fg-2">{h.reason ?? '—'}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
