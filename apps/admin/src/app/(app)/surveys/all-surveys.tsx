import { FEATURE_HELP } from '@/lib/feature-help';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { api } from '@/lib/api';
import { onPanel } from '@/lib/panel';
import { segmentLabel } from '@/lib/panel-segments';
import { getPanels } from '@/lib/panels';
import { DownloadMenu } from '@/components/files';
import { Badge, Card, CardHeader, EmptyState, PanelChip, Stat, Table, fmt } from '@/components/ui';
import { OpenSurvey } from './open-survey';
import { SURVEY_TONE, type SurveyRow } from './shared';
import { Supply360Surveys } from './supply360-surveys';

type Row = SurveyRow & { panel: string };
const LIVE = (s: string) => (s === 'active' ? 'Live' : s[0]!.toUpperCase() + s.slice(1));
const invitedOf = (r: SurveyRow) => Object.values(r.counts ?? {}).reduce((a, b) => a + b, 0);
const screened = (r: SurveyRow) => (r.counts?.terminate ?? 0) + (r.counts?.overquota ?? 0);

/**
 * Every panel's surveys in one list, to look at only: creating, inviting and changing a status happen in the survey's
 * own brand. A panel that does not answer gets its own note and the others still show.
 */
export async function AllSurveys() {
  const panels = await getPanels();
  const read = await Promise.all(
    panels.map(async (p) => {
      let rows: Row[] | null = null;
      const note: ReactNode = await onPanel(p.code as 't2o' | 'mfr' | 'mho', async (brand) => {
        const list = await api<SurveyRow[]>('/panel/surveys', { headers: { 'x-madp-brand': brand } });
        rows = list.map((r) => ({ ...r, panel: brand }));
        return null;
      });
      return { panel: p, rows: rows as Row[] | null, note };
    }),
  );
  const rows = read
    .flatMap((r) => r.rows ?? [])
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  const missing = read.filter((r) => !r.rows);
  const sum = (list: Row[], f: (r: Row) => number) => list.reduce((a, r) => a + f(r), 0);
  const invited = sum(rows, invitedOf);
  const complete = sum(rows, (r) => r.counts?.complete ?? 0);
  return (
    <div className="grid gap-4">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-border bg-surface px-5 py-3 text-[13px] text-fg-2">
        <b className="text-fg">All panels</b>
        To create a survey, invite members or change a status, open the survey or pick its panel.
        <Link href="/surveys" className="font-semibold text-accent hover:underline sm:ml-auto">
          Pick one panel
        </Link>
      </p>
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
      {missing.length ? (
        <div className="grid gap-3">
          <p className="text-[13px] font-semibold text-warn">
            Not in the numbers and list on this page: {missing.map((m) => m.panel.shortName).join(', ')}
          </p>
          {missing.map((m) => (
            <div key={m.panel.code}>{m.note}</div>
          ))}
        </div>
      ) : null}
      <Supply360Surveys />
      <Card>
        <CardHeader
          info={FEATURE_HELP.allSurveys}
          title={`Panel surveys · ${fmt(rows.length)}`}
          hint="The panels' own surveys, newest first. Opening one switches the brand at the top to its panel."
          action={
            <DownloadMenu
              table="surveys of all panels"
              screen="surveys"
              title="Surveys, all panels"
              columns={[
                { key: 'panel', label: 'Panel' },
                { key: 'name', label: 'Survey' },
                { key: 'segment', label: 'Segment' },
                { key: 'status', label: 'Status' },
                { key: 'points', label: 'Points', type: 'number' },
                { key: 'loi', label: 'LOI (min)', type: 'number' },
                { key: 'invited', label: 'Invited', type: 'number' },
                { key: 'complete', label: 'Complete', type: 'number' },
                { key: 'screened', label: 'Screened out', type: 'number' },
                { key: 'rejected', label: 'Rejected', type: 'number' },
                { key: 'created', label: 'Created', type: 'date' },
              ]}
              rows={rows.map((s) => ({
                panel: s.panel.toUpperCase(),
                name: s.name,
                segment: segmentLabel(s.category),
                status: LIVE(s.status),
                points: s.points,
                loi: s.loi,
                invited: invitedOf(s),
                complete: s.counts?.complete ?? 0,
                screened: screened(s),
                rejected: s.counts?.rejected ?? 0,
                created: s.createdAt,
              }))}
            />
          }
        />
        {rows.length === 0 ? (
          <EmptyState title="No surveys yet">Pick a panel to create its first one.</EmptyState>
        ) : (
          <Table
            name="surveys of all panels"
            graphs="all"
            head={[
              'Survey',
              'Panel',
              'Segment',
              'Status',
              'Points',
              'LOI',
              'Invited',
              'Complete',
              'Screened out',
              'Rejected',
            ]}
          >
            {rows.map((s) => (
              <tr key={`${s.panel}|${s.id}`} className="hover:bg-surface-2">
                <td className="px-5 py-2.5">
                  <OpenSurvey panel={s.panel} id={s.id} name={s.name} />
                  <div className="font-mono text-[11px] text-fg-3">{s.slug}</div>
                </td>
                <td className="px-5 py-2.5">
                  <PanelChip panel={s.panel} />
                </td>
                <td className="px-5 py-2.5">{segmentLabel(s.category)}</td>
                <td className="px-5 py-2.5">
                  <Badge tone={SURVEY_TONE[s.status] ?? 'neutral'}>{LIVE(s.status)}</Badge>
                </td>
                <td className="num px-5 py-2.5">{fmt(s.points)}</td>
                <td className="num px-5 py-2.5">{s.loi} min</td>
                <td className="num px-5 py-2.5">{fmt(invitedOf(s))}</td>
                <td className="num px-5 py-2.5">{fmt(s.counts?.complete ?? 0)}</td>
                <td className="num px-5 py-2.5">{fmt(screened(s))}</td>
                <td className="num px-5 py-2.5">{fmt(s.counts?.rejected ?? 0)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}
