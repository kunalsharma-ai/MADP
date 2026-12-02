import type { Metadata } from 'next';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui';
import { SubNav } from '../sub-nav';
import { LimitsEditor, type Limit } from './limits-editor';

export const metadata: Metadata = { title: 'Auto-action limits' };

export default async function LimitsPage() {
  const d = await api<{ rows: Limit[]; signoff: { by: string; at: string } | null }>(
    '/support/config/limits',
  );
  return (
    <>
      <PageHeader
        eyebrow="Automated support"
        title="Auto-action limits"
        description="Safety caps on every automatic fix that moves points or rewards: how often, how much at once, and a daily total per panel. A fix over a cap is never made; the ticket goes to a person instead. Only a Super Admin changes these, and finance signs them off."
      />
      <SubNav />
      <LimitsEditor rows={d.rows} signoff={d.signoff} />
    </>
  );
}
