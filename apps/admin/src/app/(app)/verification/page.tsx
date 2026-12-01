import type { Metadata } from 'next';
import type { SessionUser } from '@madp/contracts';
import { getPanels } from '@/lib/panels';
import { api } from '@/lib/api';
import { DataModeBadge, DemoBanner, PageHeader } from '@/components/ui';
import { QualityCenter } from './center';
import type { Evidence, Overview, TeamRow } from './model';

export const metadata: Metadata = { title: 'Verification & data quality' };

export default async function VerificationPage({ searchParams }: { searchParams: Promise<{ segment?: string }> }) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  if (sp.segment && /^[a-z0-9_-]{1,60}$/i.test(sp.segment)) qs.set('segment', sp.segment);
  const [panelList, me, data, ev, team, attrs] = await Promise.all([
    getPanels(),
    api<SessionUser>('/auth/me'),
    api<Overview>(`/verification/overview?${qs}`),
    api<{ items: Evidence[] }>('/verification/evidence?limit=200'),
    api<{ admins: TeamRow[] }>('/verification/team').catch(() => ({ admins: [] })),
    api<{ categories: { key: string; label: string }[] }>('/audience/attributes').catch(() => ({ categories: [] })),
  ]);
  const has = (x: SessionUser['permissions'][number]) => me.permissions.includes(x);
  return (
    <>
      <PageHeader
        eyebrow="Data"
        title="Verification & data quality"
        description="How clean and trustworthy each panel's member data is, what to fix first, and proofs your team checked by hand. Every score is a rule you can read. Fixes, rules and reminders wait for a second admin; nothing is sent to members from here. MHO health answers stay special-category and are not used here."
        actions={<DataModeBadge mode={data.dataMode} />}
      />
      <DemoBanner mode={data.dataMode} />
      <QualityCenter
        data={data}
        evidence={ev.items}
        team={team.admins}
        panels={panelList.map((p) => ({ code: p.code, name: p.shortName }))}
        segments={attrs.categories}
        meId={me.id}
        can={{ drill: has('panellists.read'), review: has('verification.review'), comms: has('communications.manage') }}
      />
    </>
  );
}
