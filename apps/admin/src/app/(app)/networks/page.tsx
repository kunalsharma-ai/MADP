import type { Metadata } from 'next';
import type { NetworkStatus, SessionUser } from '@madp/contracts';
import { api } from '@/lib/api';
import Link from 'next/link';
import { Card, CardHeader, PageHeader, fmt } from '@/components/ui';
import { NetworksBoard } from './board';

export const metadata: Metadata = { title: 'Networks' };

export default async function NetworksPage() {
  const [data, me] = await Promise.all([
    api<{ networks: NetworkStatus[]; panels: { panel: string; name: string; members: number }[] }>(
      '/networks',
    ),
    api<SessionUser>('/auth/me'),
  ]);
  const canEdit = me.grants.some((g) => g.role === 'super_admin' && g.brands === null);
  // T2O, MFR and MHO (and any panel added on the Panels screen with an API) are not partner networks: they connect
  // through their API on Panel connections. They are listed here too, so the screen never looks empty for them.
  const networkCodes = new Set(data.networks.map((n) => n.panel));
  const own = data.panels.filter((p) => !networkCodes.has(p.panel));
  return (
    <>
      <PageHeader
        eyebrow="Connectors"
        title="Networks"
        description="Bring in a partner network that runs on other software: add it, approve live sync, then send its questions, members and answers as a file or by live push. Everything is checked first and nothing is saved until every row is fine. Duplicate matching, consent, minors, segments and the audit log work as for T2O, MFR and MHO. Imports and live sync need approval; only a Super Admin on every brand sends data."
      />
      {own.length ? (
        <Card>
          <CardHeader
            title="Your own panels"
            hint="These connect through their own API, not through this screen. Their address, token and live sync are on Panel connections; sync status is on Connectors & sync."
          />
          <div className="grid gap-3 px-5 py-4 sm:grid-cols-2 lg:grid-cols-3">
            {own.map((p) => (
              <div key={p.panel} className="rounded-xl border border-border bg-surface-2 px-4 py-3">
                <p className="font-semibold">{p.name}</p>
                <p className="text-[12px] text-fg-3">{fmt(p.members)} members in MADP</p>
                <div className="mt-2 flex gap-3 text-[12px] font-semibold">
                  <Link href="/panel-connections" className="text-accent hover:underline">
                    Panel connections
                  </Link>
                  <Link href="/connectors" className="text-accent hover:underline">
                    Connectors &amp; sync
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </Card>
      ) : null}
      <NetworksBoard networks={data.networks} panels={data.panels} canEdit={canEdit} meId={me.id} />
    </>
  );
}
