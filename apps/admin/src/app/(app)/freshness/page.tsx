import type { Metadata } from 'next';
import type { SessionUser } from '@madp/contracts';
import { getPanels } from '@/lib/panels';
import { api } from '@/lib/api';
import { DataModeBadge, DemoBanner, PageHeader } from '@/components/ui';
import { FreshnessBoard } from './board';
import type { Freshness } from './model';

export const metadata: Metadata = { title: 'Profile freshness' };

export default async function FreshnessPage({
  searchParams,
}: {
  searchParams: Promise<{ staleDays?: string; segment?: string }>;
}) {
  const sp = await searchParams;
  const qs = new URLSearchParams({ staleDays: /^\d+$/.test(sp.staleDays ?? '') ? sp.staleDays! : '180' });
  if (sp.segment && /^[a-z0-9_-]{1,60}$/i.test(sp.segment)) qs.set('segment', sp.segment);
  const [panelList, data, attrs, me] = await Promise.all([
    getPanels(),
    api<Freshness>(`/profiles/freshness?${qs}`),
    api<{ categories: { key: string; label: string }[] }>('/audience/attributes').catch(() => ({
      categories: [],
    })),
    api<SessionUser>('/auth/me').catch(() => null),
  ]);
  return (
    <>
      <PageHeader
        eyebrow="Data"
        title="Profile freshness"
        description="How complete and how up to date each panel's member profiles are, and what to do about it. Surveys pick members by their answers, so old answers send surveys to the wrong people. Every suggestion here is a rule you can read; reminders and bonus offers are drafts until a second admin approves."
        actions={<DataModeBadge mode={data.dataMode} />}
      />
      <DemoBanner mode={data.dataMode} />
      <FreshnessBoard
        data={data}
        panels={panelList.map((p) => ({ code: p.code, name: p.shortName }))}
        segments={attrs.categories}
        meId={me?.id ?? null}
      />
    </>
  );
}
