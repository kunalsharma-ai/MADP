import type { Metadata } from 'next';
import type { SegmentInsightsResponse, SegmentRuleInfo, SessionUser } from '@madp/contracts';
import { AudienceTabs } from '@/components/audience-tabs';
import { api } from '@/lib/api';
import { getPanels } from '@/lib/panels';
import { parentsSummary } from '@/lib/parents';
import { studentsSummary } from '@/lib/students';
import { DataModeBadge, DemoBanner, PageHeader } from '@/components/ui';
import { DownloadMenu } from '@/components/files';
import { SegmentBoard, type SegmentRow } from './segment-board';

export const metadata: Metadata = { title: 'Audience segments' };

export default async function AudienceSegmentsPage() {
  const [{ segments, rules }, me, panels] = await Promise.all([
    api<{ segments: SegmentRow[]; rules: SegmentRuleInfo[] }>('/audience-segments'),
    api<SessionUser>('/auth/me'),
    getPanels(),
  ]);
  // Counts, trend, overlap and gaps need audience and connector access; without them the cards show no numbers.
  const insights = await api<SegmentInsightsResponse>('/audience-segments/insights').catch(() => null);
  const [parents, students] = await Promise.all([parentsSummary('all'), studentsSummary('all')]);
  const canEdit = me.grants.some((g) => g.role === 'super_admin' && g.brands === null);
  const label = Object.fromEntries(segments.map((s) => [s.key, s.label]));
  const panelName = Object.fromEntries(panels.map((p) => [p.code, p.shortName]));
  const people = Object.fromEntries((insights?.segments ?? []).map((s) => [s.key, s.people]));
  return (
    <>
      <PageHeader
        eyebrow="Audience"
        title="Audience"
        description="MADP's own groups of people, used in counts, filters, Supply360 and campaigns. Each panel stores a category on a member (like b2c or minor); a rule sends that value to a segment. Click a card to see who is in it, its rules and its history."
        actions={
          <span className="flex flex-wrap items-center gap-2">
            {insights ? <DataModeBadge mode={insights.dataMode} /> : null}
            <DownloadMenu
              screen="audience_segments"
              title="Audience segments"
              columns={[
                { key: 'label', label: 'Segment' },
                { key: 'key', label: 'Key' },
                { key: 'people', label: 'People', type: 'number' },
                { key: 'about', label: 'About' },
                { key: 'rules', label: 'Comes from' },
                { key: 'minors', label: 'Minors' },
                { key: 'status', label: 'Status' },
              ]}
              rows={segments.map((s) => ({
                label: s.label,
                key: s.key,
                people: people[s.key] ?? null,
                about: s.description,
                rules: rules
                  .filter((r) => r.segment === s.key && r.status === 'active')
                  .map((r) => `${panelName[r.panel] ?? r.panel} ${r.sourceValue}`)
                  .join(', '),
                minors: s.minors,
                status: s.status,
              }))}
            />
            <DownloadMenu
              screen="audience_segments"
              title="Segment rules"
              label="Rules"
              columns={[
                { key: 'panel', label: 'Panel' },
                { key: 'value', label: 'Panel value' },
                { key: 'joins', label: 'Joins' },
                { key: 'minor', label: 'Minor' },
                { key: 'evidence', label: 'Where it comes from' },
                { key: 'status', label: 'Status' },
              ]}
              rows={rules.map((r) => ({
                panel: panelName[r.panel] ?? r.panel,
                value: r.sourceValue,
                joins: label[r.segment] ?? r.segment,
                minor: r.minor,
                evidence: r.evidence,
                status: r.status,
              }))}
            />
          </span>
        }
      />
      <AudienceTabs current="segments" />
      {insights ? <DemoBanner mode={insights.dataMode} /> : null}
      <SegmentBoard segments={segments} rules={rules} insights={insights} parents={parents}
        students={students} panels={panels} canEdit={canEdit} />
    </>
  );
}
