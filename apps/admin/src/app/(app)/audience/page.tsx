import type { Metadata } from 'next';
import type { CountsResponse, PanelCode, SavedAudienceInfo, SessionUser } from '@madp/contracts';
import { getPanels } from '@/lib/panels';
import { getSegments } from '@/lib/segments';
import { AudienceTabs } from '@/components/audience-tabs';
import { ParentsStrip } from '@/components/parents-strip';
import { api } from '@/lib/api';
import type { Attribute } from '@/lib/types';
import { DataModeBadge, DemoBanner, PageHeader } from '@/components/ui';
import { explore } from './actions';
import { AudienceExplorer, type TemplateOption } from './explorer';
import { readFilters } from './filters';

export const metadata: Metadata = { title: 'Audience explorer' };

interface Template {
  panel: PanelCode;
  name: string;
  versions: { id: string; version: number; status: string }[];
}

export default async function AudiencePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [segments, panels, sp] = await Promise.all([getSegments(), getPanels(), searchParams]);
  const filters = readFilters(
    sp,
    panels.map((p) => p.code),
    segments.map((s) => s.key),
  );
  const [initial, { attributes: catalogue }, saved, everyone, templates] = await Promise.all([
    explore(filters),
    api<{ attributes: Attribute[] }>('/audience/attributes'),
    api<{ items: SavedAudienceInfo[] }>('/audience/saved').catch(() => ({ items: [] })),
    // The country list to pick from: every country with members, not only the ones in the current search.
    api<CountsResponse>('/audience/counts', { method: 'POST', json: {} }).catch(() => null),
    loadTemplates(),
  ]);
  return (
    <>
      <PageHeader
        eyebrow="Audience"
        title="Audience"
        description="How many people can you reach? Click panels, segments, countries, age or gender and the count changes straight away. Click any bar to filter by it. Save a search for the team, download the numbers, or draft a message."
        actions={<DataModeBadge mode={initial.counts.dataMode} />}
      />
      <AudienceTabs current="people" />
      <ParentsStrip brand="all" />
      <DemoBanner mode={initial.counts.dataMode} />
      <AudienceExplorer
        initialFilters={filters}
        initial={initial}
        panels={panels}
        segments={segments.map((s) => ({ key: s.key, label: s.label }))}
        catalogue={catalogue}
        countryOptions={(everyone ?? initial.counts).byCountry.map((c) => c.key)}
        saved={saved.items}
        templates={templates}
      />
    </>
  );
}

/** Approved template versions, when the admin can make campaigns; otherwise the Draft a message button is hidden. */
async function loadTemplates(): Promise<TemplateOption[] | null> {
  try {
    const me = await api<SessionUser>('/auth/me');
    if (!me.permissions.includes('communications.manage')) return null;
    const { items } = await api<{ items: Template[] }>('/communications/templates');
    return items.flatMap((t) =>
      t.versions
        .filter((v) => v.status === 'approved')
        .map((v) => ({
          id: v.id,
          panel: t.panel,
          label: `${t.panel.toUpperCase()} · ${t.name} v${v.version}`,
        })),
    );
  } catch {
    return null;
  }
}
