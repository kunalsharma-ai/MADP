import type { Metadata } from 'next';
import type { NetworkStatus, SessionUser } from '@madp/contracts';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui';
import { NetworksBoard } from './board';

export const metadata: Metadata = { title: 'Networks' };

export default async function NetworksPage() {
  const [data, me] = await Promise.all([
    api<{ networks: NetworkStatus[]; panels: { panel: string; name: string; members: number }[] }>('/networks'),
    api<SessionUser>('/auth/me'),
  ]);
  const canEdit = me.grants.some((g) => g.role === 'super_admin' && g.brands === null);
  return (
    <>
      <PageHeader
        eyebrow="Connectors"
        title="Networks"
        description="Bring in a partner network that runs on other software: add it, approve live sync, then send its questions, members and answers as a file or by live push. Everything is checked first and nothing is saved until every row is fine. Duplicate matching, consent, minors, segments and the audit log work as for T2O, MFR and MHO. Imports and live sync need approval; only a Super Admin on every brand sends data."
      />
      <NetworksBoard networks={data.networks} panels={data.panels} canEdit={canEdit} meId={me.id} />
    </>
  );
}
