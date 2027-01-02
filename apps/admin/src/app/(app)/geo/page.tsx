import type { Metadata } from 'next';
import type { AudienceCategory, GeoResponse, OverlapResponse, PanelCode } from '@madp/contracts';
import { getPanels } from '@/lib/panels';
import { getSegments } from '@/lib/segments';
import { AudienceTabs } from '@/components/audience-tabs';
import { ParentsStrip } from '@/components/parents-strip';
import { api } from '@/lib/api';
import { DataModeBadge, DemoBanner, PageHeader } from '@/components/ui';
import { GeoBoard } from './geo-board';
import { WorldMap } from './world-map';

export const metadata: Metadata = { title: 'Geography & overlap' };

type SP = Promise<Record<string, string | string[] | undefined>>;
const arr = (v: string | string[] | undefined) => (v === undefined ? [] : ([] as string[]).concat(v));

export default async function GeoPage({ searchParams }: { searchParams: SP }) {
  const [segmentList, panelList, sp] = await Promise.all([getSegments(), getPanels(), searchParams]);
  const panels = arr(sp.panel).filter((p): p is PanelCode => panelList.some((x) => x.code === p));
  const categories = arr(sp.category).filter((c): c is AudienceCategory =>
    segmentList.some((s) => s.key === c),
  );
  const country =
    typeof sp.country === 'string' && /^[a-z]{2}$/i.test(sp.country) ? sp.country.toLowerCase() : undefined;
  const state = country && typeof sp.state === 'string' && sp.state.length <= 120 ? sp.state : undefined;
  const filters = { panels, categories };
  const [world, here, overlap] = await Promise.all([
    api<GeoResponse>('/audience/geo', { method: 'POST', json: filters }),
    country
      ? api<GeoResponse>('/audience/geo', { method: 'POST', json: { ...filters, country, state } })
      : null,
    api<OverlapResponse>('/audience/overlap', {
      method: 'POST',
      json: { ...filters, ...(country ? { countries: [country] } : {}) },
    }),
  ]);
  const href = (extra: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    for (const p of panels) q.append('panel', p);
    for (const c of categories) q.append('category', c);
    for (const [k, v] of Object.entries(extra)) if (v) q.set(k, v);
    const s = q.toString();
    return s ? `/geo?${s}` : '/geo';
  };
  const mapValues = Object.fromEntries(
    world.rows.filter((r) => r.key !== 'unknown').map((r) => [r.key, r.uniquePeople]),
  );
  return (
    <>
      <PageHeader
        eyebrow="Audience"
        title="Audience"
        description="Where your people are and who is in more than one panel or segment. Click a country to see its states, then a state to see its cities. Each person counts once."
        actions={<DataModeBadge mode={world.dataMode} />}
      />
      <AudienceTabs current="geo" />
      <ParentsStrip brand="all" />
      <DemoBanner mode={world.dataMode} />
      <GeoBoard
        panels={panelList}
        segments={segmentList.map((s) => ({ key: s.key, label: s.label }))}
        filters={{ panels, categories }}
        country={country ?? null}
        state={state ?? null}
        world={world}
        view={here ?? world}
        overlap={overlap}
        map={<WorldMap values={mapValues} selected={country ?? null} hrefFor={(c) => href({ country: c })} />}
      />
    </>
  );
}
