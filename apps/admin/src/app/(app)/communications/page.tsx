import { panelName, panelShort } from '@/lib/panel-names';
import { getPanels } from '@/lib/panels';
import Link from 'next/link';
import type { Metadata } from 'next';
import {
  AUDIENCE_CATEGORY_LABELS,
  brandKitGaps,
  SUPPRESSION_REASONS,
  type BrandKit,
  type DataMode,
  type MailControlView,
  type PanelCode,
} from '@madp/contracts';
import { api, currentBrand } from '@/lib/api';
import {
  Badge,
  Card,
  CardHeader,
  DataModeBadge,
  DemoBanner,
  EmptyState,
  PageHeader,
  PanelChip,
  fmt,
  fmtDate,
} from '@/components/ui';
import { StepGuide } from '@/components/step-guide';
import { Megaphone, PenLine, PlayCircle, UserCheck } from 'lucide-react';
import { CampaignButtons, NewCampaign, NewTemplate, NewVersion, VersionButtons } from './studio-forms';
import { CampaignSendButton } from './sending/sending-forms';
import { DownloadMenu } from '@/components/files';

export const metadata: Metadata = { title: 'Engagement studio' };

interface Version {
  id: string;
  version: number;
  subject: string;
  status: string;
  reviewNote: string | null;
  createdAt: string;
}
interface Template {
  id: string;
  panel: PanelCode;
  key: string;
  name: string;
  kind: string;
  source: { pack: string; template: string } | null;
  versions: Version[];
}
interface Run {
  startedAt: string;
  dryRun?: boolean;
  counts: {
    audience: number;
    planned: number;
    queued?: number;
    suppressed: number;
    delayedByQuietHours: number;
    reasons: Record<string, number>;
    consentRequired: string | null;
  } | null;
}
interface Campaign {
  id: string;
  panel: PanelCode;
  name: string;
  kind: string;
  status: string;
  createdAt: string;
  audience?: { categories?: string[]; countries?: string[] } | null;
  lastRun: Run | null;
}

const REASON_LABELS: Record<string, string> = {
  membership_not_active: 'Membership not active',
  minor_excluded: 'Minor (excluded)',
  parent_not_listed: 'parent of no teen on the panel',
  teen_permission_missing: 'no active permission from a parent',
  teen_age: 'not 13 to 17 years old',
  no_consent: 'No consent on record',
  no_email: 'No usable e-mail',
  opted_out: 'Opted out',
  bounced_or_complained: 'Bounced or complained',
  already_sent: 'Already sent',
  frequency_cap_week: 'Weekly cap reached',
  frequency_cap_month: 'Monthly cap reached',
};
const TONE: Record<string, 'teal' | 'warn' | 'danger' | 'neutral'> = {
  approved: 'teal',
  in_review: 'warn',
  rejected: 'danger',
  paused: 'warn',
};

export default async function CommunicationsPage({
  searchParams,
}: {
  searchParams: Promise<{ panel?: string }>;
}) {
  const panelList = await getPanels();
  const sp = await searchParams;
  // The brand switcher narrows the studio to one panel, like every other screen; ?panel= still picks one under "All".
  const brand = await currentBrand();
  const picked = sp.panel ?? (brand && brand !== 'all' ? brand : undefined);
  const panel = panelList.map((x) => x.code).includes(picked ?? '') ? (picked as PanelCode) : undefined;
  const qs = panel ? `?panel=${panel}` : '';
  const [tpl, camp, sending, mailers] = await Promise.all([
    api<{ brandKits: Record<PanelCode, BrandKit>; items: Template[] }>(`/communications/templates${qs}`),
    api<{ dataMode: DataMode; sendingEnabled: boolean; items: Campaign[] }>(`/communications/campaigns${qs}`),
    api<MailControlView>('/communications/sending'),
    // A template made from a mailer pack written for one segment (MHO's patient, caregiver and HCP packs) suggests it.
    api<{ packs: { id: string; category: string | null }[] }>('/communications/mailers').catch(() => ({ packs: [] })),
  ]);
  const packCategory = new Map(mailers.packs.map((p) => [p.id, p.category]));
  const approved = tpl.items.flatMap((t) =>
    t.versions
      .filter((v) => v.status === 'approved')
      .map((v) => ({
        id: v.id,
        label: `${t.panel.toUpperCase()} · ${t.name} v${v.version}`,
        category: (t.source?.pack && packCategory.get(t.source.pack)) || null,
      })),
  );
  return (
    <>
      <PageHeader
        eyebrow="Engagement"
        title="Engagement studio"
        description="Templates and campaigns for each panel's own brand. A second person approves every template version and campaign. Runs are dry runs: they show who would get a message, when, and why others would not. Nothing is sent."
        actions={
          <>
            <DataModeBadge mode={camp.dataMode} />
            <Badge tone="warn">Sending off</Badge>
          </>
        }
      />
      <DemoBanner mode={camp.dataMode} />
      <StepGuide
        steps={[
          {
            icon: PenLine,
            title: 'Write a template',
            body: 'Pick a panel and write the message in its own brand.',
            done: tpl.items.length > 0,
          },
          {
            icon: UserCheck,
            title: 'Get it approved',
            body: 'A second person checks and approves each version.',
            done: approved.length > 0,
          },
          {
            icon: Megaphone,
            title: 'Make a campaign',
            body: 'Choose an approved template and who should get it.',
            done: camp.items.length > 0,
          },
          {
            icon: PlayCircle,
            title: 'Try a dry run',
            body: 'See who would get it and why others would not. Nothing is sent.',
            done: camp.items.some((c) => c.lastRun),
          },
        ]}
      />
      <form method="get" className="mb-4 flex items-center gap-2">
        <select
          name="panel"
          defaultValue={panel ?? ''}
          aria-label="Panel"
          className="rounded-xl border border-border bg-surface px-3 py-2 text-sm"
        >
          <option value="">All panels</option>
          {panelList
            .map((x) => x.code)
            .map((p) => (
              <option key={p} value={p}>
                {panelName(p, panelList)}
              </option>
            ))}
        </select>
        <button className="rounded-xl border border-border bg-surface px-3 py-2 text-sm">Show</button>
      </form>
      {panelList.map((x) => x.code).some((p) => brandKitGaps(tpl.brandKits[p]).length) ? (
        <p className="mb-4 rounded-xl border border-warn/30 bg-warn-soft px-3 py-2 text-[13px] text-fg-2">
          Still to set in Brands &amp; settings:{' '}
          {panelList
            .map((x) => x.code)
            .filter((p) => brandKitGaps(tpl.brandKits[p]).length)
            .map((p) => `${panelShort(p, panelList)} (${brandKitGaps(tpl.brandKits[p]).join(', ')})`)
            .join('; ')}
          . Previews show a placeholder until then. Nothing is sent from this screen.
        </p>
      ) : null}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader
            title="Templates"
            hint="Approved versions never change; edits make a new version"
            action={
              <span className="flex flex-wrap items-center gap-2">
                <DownloadMenu
                  screen="automations"
                  title="Studio templates"
                  columns={[
                    { key: 'panel', label: 'Panel' },
                    { key: 'name', label: 'Template' },
                    { key: 'key', label: 'Key' },
                    { key: 'kind', label: 'Kind' },
                    { key: 'version', label: 'Version', type: 'number' },
                    { key: 'subject', label: 'Subject' },
                    { key: 'status', label: 'Status' },
                    { key: 'note', label: 'Review note' },
                    { key: 'created', label: 'Created', type: 'date' },
                  ]}
                  rows={tpl.items.flatMap((t) =>
                    t.versions.map((v) => ({
                      panel: t.panel.toUpperCase(),
                      name: t.name,
                      key: t.key,
                      kind: t.kind,
                      version: v.version,
                      subject: v.subject,
                      status: v.status,
                      note: v.reviewNote,
                      created: v.createdAt,
                    })),
                  )}
                />
                <NewTemplate />
              </span>
            }
          />
          {tpl.items.length === 0 ? (
            <EmptyState title="No templates yet">Create one for a panel to start.</EmptyState>
          ) : (
            <ul className="divide-y divide-border">
              {tpl.items.map((t) => (
                <li key={t.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <PanelChip panel={t.panel} />
                    <span className="font-medium">{t.name}</span>
                    <span className="font-mono text-[11px] text-fg-3">{t.key}</span>
                    <Badge>{t.kind.replace('_', ' ')}</Badge>
                    {t.source ? (
                      <Link
                        href={`/communications/mailers/${t.source.pack}/${t.source.template}`}
                        className="text-[12px] text-accent underline"
                      >
                        From the mailer library
                      </Link>
                    ) : null}
                  </div>
                  <ul className="mt-2 space-y-1.5">
                    {t.versions.map((v) => (
                      <li key={v.id} className="flex flex-wrap items-center gap-2 text-[13px]">
                        <span className="w-8 text-fg-3">v{v.version}</span>
                        <span className="min-w-0 flex-1 truncate">{v.subject}</span>
                        <Badge tone={TONE[v.status] ?? 'neutral'}>{v.status.replace('_', ' ')}</Badge>
                        <VersionButtons id={v.id} status={v.status} />
                      </li>
                    ))}
                  </ul>
                  <NewVersion templateId={t.id} />
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader
            title="Campaigns"
            hint="Approved by a second person before any run"
            action={
              <span className="flex flex-wrap items-center gap-2">
                <DownloadMenu
                  screen="automations"
                  title="Campaigns"
                  columns={[
                    { key: 'panel', label: 'Panel' },
                    { key: 'name', label: 'Campaign' },
                    { key: 'kind', label: 'Kind' },
                    { key: 'status', label: 'Status' },
                    { key: 'lastRun', label: 'Last run', type: 'date' },
                    { key: 'audience', label: 'Audience', type: 'number' },
                    { key: 'planned', label: 'Would send', type: 'number' },
                    { key: 'suppressed', label: 'Held back', type: 'number' },
                    { key: 'quiet', label: 'Delayed by quiet hours', type: 'number' },
                    { key: 'created', label: 'Created', type: 'date' },
                  ]}
                  rows={camp.items.map((c) => ({
                    panel: c.panel.toUpperCase(),
                    name: c.name,
                    kind: c.kind,
                    status: c.status,
                    lastRun: c.lastRun?.startedAt ?? null,
                    audience: c.lastRun?.counts?.audience ?? null,
                    planned: c.lastRun?.counts?.planned ?? null,
                    suppressed: c.lastRun?.counts?.suppressed ?? null,
                    quiet: c.lastRun?.counts?.delayedByQuietHours ?? null,
                    created: c.createdAt,
                  }))}
                />
                <NewCampaign versions={approved} />
              </span>
            }
          />
          {camp.items.length === 0 ? (
            <EmptyState title="No campaigns yet">A campaign needs an approved template version.</EmptyState>
          ) : (
            <ul className="divide-y divide-border">
              {camp.items.map((c) => (
                <li key={c.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <PanelChip panel={c.panel} />
                    <span className="font-medium">{c.name}</span>
                    <Badge>{c.kind.replace('_', ' ')}</Badge>
                    <Badge tone={TONE[c.status] ?? 'neutral'}>{c.status}</Badge>
                    {c.audience?.categories?.length ? (
                      <Badge>Only {c.audience.categories.map((k) => AUDIENCE_CATEGORY_LABELS[k] ?? k).join(', ')}</Badge>
                    ) : null}
                    <span className="ml-auto flex flex-wrap items-center gap-1">
                      <CampaignButtons id={c.id} status={c.status} />
                      {c.status === 'approved' && sending.canSend ? (
                        <CampaignSendButton id={c.id} live={sending.live && (sending.panels.find((p) => p.panel === c.panel)?.live ?? false)} />
                      ) : null}
                    </span>
                  </div>
                  {c.lastRun?.counts ? (
                    <div className="mt-2 text-[12px] text-fg-2">
                      <p>
                        {c.lastRun.dryRun === false
                          ? `Sent ${fmtDate(c.lastRun.startedAt)}: ${fmt(c.lastRun.counts.queued ?? 0)} of ${fmt(c.lastRun.counts.audience)} queued`
                          : `Last dry run ${fmtDate(c.lastRun.startedAt)}: ${fmt(c.lastRun.counts.planned)} of ${fmt(c.lastRun.counts.audience)} would get it`}
                        {c.lastRun.counts.delayedByQuietHours
                          ? `, ${fmt(c.lastRun.counts.delayedByQuietHours)} held until after quiet hours`
                          : ''}
                        .
                        {c.lastRun.counts.consentRequired
                          ? ` Needs consent: ${c.lastRun.counts.consentRequired}.`
                          : ''}
                      </p>
                      <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-fg-3">
                        {SUPPRESSION_REASONS.filter((r) => c.lastRun!.counts!.reasons[r]).map((r) => (
                          <li key={r}>
                            {REASON_LABELS[r]}: {fmt(c.lastRun!.counts!.reasons[r])}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
