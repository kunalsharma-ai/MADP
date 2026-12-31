import type { Metadata } from 'next';
import Link from 'next/link';
import { api, currentBrand } from '@/lib/api';
import { withPanel } from '@/lib/panel';
import { Card, CardHeader, EmptyState, PageHeader, Pager, Stat, Table, btn, fmt, input } from '@/components/ui';
import { PAGE_SIZES, readPaging, slicePage } from '@/lib/paging';
import { Columns3D, Donut3D } from '@/components/dashboard/charts-kit';
import { NewSurvey } from './new-survey';
import { madpQualityNumbers } from '@/lib/quality-thresholds';
import { StatusSelect } from './[id]/survey-actions';
import { panelSegments } from '@/lib/panel-segments';
import type { SurveyRow } from './shared';
import { DownloadMenu } from '@/components/files';
import { scopeText } from '@/lib/export-scope';
import { Supply360Surveys } from './supply360-surveys';
import { DeleteContent } from '@/app/(app)/members/delete-tools';

export const metadata: Metadata = { title: 'Surveys' };

export default async function SurveysPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  for (const k of ['status', 'category', 'q'] as const) if (sp[k]) qs.set(k, sp[k]!);
  const paging = readPaging(sp);
  const brand = await currentBrand();
  return (
    <>
      <PageHeader
        eyebrow="Panel"
        title="Surveys & invitations"
        description="Surveys of the brand picked at the top. Invitations are always counted in a dry run first. Inviting never sends an e-mail: members see the survey on their dashboard, and e-mail waits for the e-mail switch."
      />
      {brand && brand !== 'all' ? <Supply360Surveys brand={brand} q={sp.q} /> : null}
      {await withPanel(async () => {
        const rows = await api<SurveyRow[]>(`/panel/surveys?${qs}`);
        const pg = slicePage(rows, paging.page, paging.size);
        const sum = (f: (c: Record<string, number>) => number) =>
          rows.reduce((a, r) => a + f(r.counts ?? {}), 0);
        const invited = sum((c) => Object.values(c).reduce((a, b) => a + b, 0));
        const complete = sum((c) => c.complete ?? 0);
        const top = [...rows]
          .map((r) => ({
            label: r.name.length > 18 ? `${r.name.slice(0, 17)}…` : r.name,
            value: r.counts?.complete ?? 0,
          }))
          .filter((r) => r.value > 0)
          .sort((a, b) => b.value - a.value)
          .slice(0, 8);
        const byStatus = (['active', 'paused', 'draft', 'closed'] as const)
          .map((k) => ({
            label: k === 'active' ? 'Live' : k[0]!.toUpperCase() + k.slice(1),
            value: rows.filter((r) => r.status === k).length,
          }))
          .filter((r) => r.value > 0);
        return (
          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat
                label="Live surveys"
                value={fmt(rows.filter((r) => r.status === 'active').length)}
                tone="teal"
              />
              <Stat label="Members invited" value={fmt(invited)} hint="On the surveys listed below" />
              <Stat label="Completes" value={fmt(complete)} tone="accent" />
              <Stat
                label="Complete rate"
                value={invited ? `${Math.round((complete / invited) * 100)}%` : '—'}
                hint="Completes out of invited"
              />
            </div>
            {rows.length ? (
              <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
                <Card>
                  <CardHeader title="Most completes" hint="The surveys with the most finished interviews." />
                  <div className="px-3 py-3">
                    {top.length ? (
                      <Columns3D label="Completes per survey" rows={top} />
                    ) : (
                      <EmptyState title="No completes yet" />
                    )}
                  </div>
                </Card>
                <Card>
                  <CardHeader title="Surveys by status" />
                  <div className="px-5 py-4">
                    <Donut3D label="Surveys by status" rows={byStatus} centre="surveys" />
                  </div>
                </Card>
              </div>
            ) : null}
            <Card>
              <form className="flex flex-wrap items-end gap-3 px-5 py-4 text-[13px]" method="get">
                <label>
                  Search
                  <input name="q" defaultValue={sp.q} className={input} placeholder="Survey name" />
                </label>
                <label>
                  Status
                  <select name="status" defaultValue={sp.status ?? ''} className={input}>
                    <option value="">Any</option>
                    <option value="draft">Draft</option>
                    <option value="active">Live</option>
                    <option value="paused">Paused</option>
                    <option value="closed">Closed</option>
                  </select>
                </label>
                <button className={btn.primary}>Filter</button>
                <Link href="/surveys" className={btn.ghost}>
                  Clear
                </Link>
              </form>
            </Card>
            <Card>
              <CardHeader
                title={`${fmt(rows.length)} surveys`}
                action={
                  <DownloadMenu
                    screen="surveys"
                    title="Surveys"
                    subtitle={scopeText({ search: sp.q, status: sp.status, segment: sp.category })}
                    columns={[
                      { key: 'name', label: 'Survey' },
                      { key: 'slug', label: 'Slug' },
                      { key: 'segment', label: 'Segment' },
                      { key: 'status', label: 'Status' },
                      { key: 'points', label: 'Points', type: 'number' },
                      { key: 'loi', label: 'LOI (min)', type: 'number' },
                      { key: 'minQuality', label: 'Min quality', type: 'number' },
                      { key: 'invited', label: 'Invited', type: 'number' },
                      { key: 'complete', label: 'Complete', type: 'number' },
                      { key: 'screened', label: 'Screened out', type: 'number' },
                      { key: 'rejected', label: 'Rejected', type: 'number' },
                      { key: 'created', label: 'Created', type: 'date' },
                    ]}
                    rows={rows.map((s) => {
                      const c = s.counts ?? {};
                      return {
                        name: s.name,
                        slug: s.slug,
                        segment: s.category,
                        status: s.status === 'active' ? 'live' : s.status,
                        points: s.points,
                        loi: s.loi,
                        minQuality: s.minQualityScore,
                        invited: Object.values(c).reduce((a, b) => a + b, 0),
                        complete: c.complete ?? 0,
                        screened: (c.terminate ?? 0) + (c.overquota ?? 0),
                        rejected: c.rejected ?? 0,
                        created: s.createdAt,
                      };
                    })}
                  />
                }
              />
              {rows.length === 0 ? (
                <EmptyState title="No surveys yet">Create the first one below.</EmptyState>
              ) : (
                <Table
                  head={[
                    'Survey',
                    'Segment',
                    'Status',
                    'Points',
                    'LOI',
                    'Min quality',
                    'Invited',
                    'Complete',
                    'Screened out',
                    'Rejected',
                    '',
                  ]}
                >
                  {pg.rows.map((s) => {
                    const c = s.counts ?? {};
                    const invited = Object.values(c).reduce((a, b) => a + b, 0);
                    return (
                      <tr key={s.id} className="hover:bg-surface-2">
                        <td className="px-5 py-2.5">
                          <Link href={`/surveys/${s.id}`} className="font-medium text-accent hover:underline">
                            {s.name}
                          </Link>
                          <div className="font-mono text-[11px] text-fg-3">{s.slug}</div>
                        </td>
                        <td className="px-5 py-2.5">{s.category}</td>
                        <td className="px-5 py-2.5">
                          <StatusSelect id={s.id} status={s.status} name={s.name} />
                        </td>
                        <td className="num px-5 py-2.5">{fmt(s.points)}</td>
                        <td className="num px-5 py-2.5">{s.loi} min</td>
                        <td className="num px-5 py-2.5">{s.minQualityScore ?? '—'}</td>
                        <td className="num px-5 py-2.5">{fmt(invited)}</td>
                        <td className="num px-5 py-2.5">{fmt(c.complete ?? 0)}</td>
                        <td className="num px-5 py-2.5">{fmt((c.terminate ?? 0) + (c.overquota ?? 0))}</td>
                        <td className="num px-5 py-2.5">{fmt(c.rejected ?? 0)}</td>
                        <td className="px-5 py-2.5">
                          {s.status === 'active' ? null : (
                            <DeleteContent kind="survey" id={s.id} name={s.name} />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </Table>
              )}
              <Pager total={pg.total} page={pg.page} size={paging.size} sizes={PAGE_SIZES} path="/surveys" params={sp} />
            </Card>
            <NewSurvey segments={await panelSegments()} minQualityDefault={(await madpQualityNumbers()).surveyMinDefault} />
          </div>
        );
      })}
    </>
  );
}
