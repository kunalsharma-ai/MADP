import { panelName, panelShort } from '@/lib/panel-names';
import { getPanels } from '@/lib/panels';
import type { Metadata } from 'next';
import Link from 'next/link';
import { type PanelCode, type SessionUser, type Supply360Project } from '@madp/contracts';
import { api } from '@/lib/api';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  PanelChip,
  Table,
  fmt,
  fmtDate,
} from '@/components/ui';
import { ConnectGuide, CreateClient, InviteSetup, RevokeClient, type Supply360Setup } from './supply360-forms';
import { StatusCounts, projectHref, projectLabel, StateBadge } from './status';
import { DownloadMenu } from '@/components/files';

export const metadata: Metadata = { title: 'Supply360 console' };

interface ServiceClient {
  id: string;
  clientId: string;
  name: string;
  dataMode: 'demo' | 'live';
  scopes: string[];
  panels: PanelCode[];
  status: 'active' | 'revoked';
  rateLimitPerMinute: number;
  callbackUrl: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  activity: {
    activeReservations: number;
    membersHeld: number;
    invitations: number;
    clicked: number;
    rejectedLast7Days: number;
  };
}

export default async function Supply360Page() {
  const panelList = await getPanels();
  const [me, clients, setup, projects] = await Promise.all([
    api<SessionUser>('/auth/me'),
    api<ServiceClient[]>('/service-clients'),
    api<Supply360Setup>('/service-clients/setup'),
    api<Supply360Project[]>('/supply360-projects'),
  ]);
  const canManage = me.permissions.includes('service_clients.manage');
  const active = clients.filter((c) => c.status === 'active');
  const canSend = (c: ServiceClient) => c.scopes.includes('invitations.send') && !!c.callbackUrl;
  const demoClients = clients.filter((c) => c.status === 'active' && c.dataMode === 'demo');
  return (
    <>
      <PageHeader
        eyebrow="Supply360"
        title="Supply360 console"
        description="Supply360 calls MADP as a signed service client. It gets counts, eligibility and pseudonymous references only, never names, addresses, answers or health data. MADP alone contacts members."
      />
      <Card className="mb-4" id="projects">
        <CardHeader
          title="Survey projects"
          hint="Every Supply360 project that held members, newest activity first. Open one to see who got the survey, who opened it, who completed it, and who did not get it and why."
          action={
            <Link className="text-[13px] font-semibold text-accent hover:underline" href="/communications/sending#supply360">
              Invite switch
            </Link>
          }
        />
        {projects.length === 0 ? (
          <EmptyState title="No projects yet">A project shows here once Supply360 holds members for it.</EmptyState>
        ) : (
          <Table head={['Project', 'Panels', 'Members', 'Where they stand', 'Last activity', '']}>
            {projects.map((p) => (
              <tr key={`${p.clientId}|${p.projectRef}`} className="align-top">
                <td className="px-5 py-3">
                  <Link className="font-medium text-accent hover:underline" href={projectHref(p)} title={p.projectRef}>
                    {p.name ?? projectLabel(p.projectRef)}
                  </Link>
                  <div className="mt-1 flex items-center gap-1 text-[12px] text-fg-3">
                    {p.clientName}
                    {p.dataMode === 'demo' ? <Badge tone="demo">DEMO</Badge> : null}
                    <StateBadge state={p.state} />
                  </div>
                </td>
                <td className="px-5 py-3">
                  <div className="flex flex-wrap gap-1">
                    {p.panels.map((x) => (
                      <PanelChip key={x} panel={x} />
                    ))}
                  </div>
                </td>
                <td className="px-5 py-3">{fmt(p.members)}</td>
                <td className="px-5 py-3">
                  <StatusCounts counts={p.counts} />
                </td>
                <td className="px-5 py-3 text-[12px] text-fg-3">{fmtDate(p.lastActivityAt)}</td>
                <td className="px-5 py-3 text-right">
                  <Link className="text-[13px] font-semibold text-accent hover:underline" href={projectHref(p)}>
                    Members
                  </Link>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      {canManage ? <ConnectGuide setup={setup} /> : null}
      {canManage && setup.newClientDataMode === 'live' && demoClients.length ? (
        <p className="mb-4 rounded-xl border border-warn/30 bg-warn-soft px-3 py-2 text-[13px]" role="alert">
          {demoClients.map((c) => c.name).join(', ')} {demoClients.length === 1 ? 'reads' : 'read'} DEMO data. Create a new client for
          Supply360 and revoke the DEMO one once Supply360 uses the new id.
        </p>
      ) : null}
      {canManage && active.length ? (
        <Card className="mb-4" id="invites">
          <CardHeader
            title="Survey invites set-up"
            hint="Lets Supply360 have MADP mail the survey, show it on the Surveys page and add the points it approves. The client id and secret stay the same. Nothing goes out until the switches in Sending control are on."
          />
          <ul className="divide-y divide-border">
            {active.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13px]">
                <span className="font-medium">{c.name}</span>
                <Badge>{c.dataMode}</Badge>
                <Badge tone={canSend(c) ? 'teal' : 'warn'}>{canSend(c) ? 'Set up' : 'Not set up'}</Badge>
                <span className="ml-auto max-w-full">
                  <InviteSetup id={c.id} name={c.name} send={canSend(c)} callbackUrl={c.callbackUrl} />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {canManage ? <CreateClient panels={panelList.map((x) => x.code)} /> : null}
      <Card className="mt-4">
        <CardHeader
          title="Service clients"
          hint="Each client signs every request with its own secret. A secret is shown once, when the client is created."
          action={
            <DownloadMenu
              screen="supply360"
              title="Supply360 service clients"
              columns={[
                { key: 'name', label: 'Client' },
                { key: 'clientId', label: 'Client id' },
                { key: 'mode', label: 'Data mode' },
                { key: 'panels', label: 'Panels' },
                { key: 'scopes', label: 'Scopes' },
                { key: 'status', label: 'Status' },
                { key: 'rate', label: 'Requests a minute', type: 'number' },
                { key: 'reservations', label: 'Active reservations', type: 'number' },
                { key: 'held', label: 'Members held', type: 'number' },
                { key: 'invitations', label: 'Invitations', type: 'number' },
                { key: 'clicked', label: 'Clicked', type: 'number' },
                { key: 'rejected', label: 'Refused (7 days)', type: 'number' },
                { key: 'last', label: 'Last used', type: 'date' },
                { key: 'created', label: 'Created', type: 'date' },
              ]}
              rows={clients.map((c) => ({
                name: c.name,
                clientId: c.clientId,
                mode: c.dataMode,
                panels: c.panels.map((p) => p.toUpperCase()).join(', '),
                scopes: c.scopes.join(', '),
                status: c.status,
                rate: c.rateLimitPerMinute,
                reservations: c.activity.activeReservations,
                held: c.activity.membersHeld,
                invitations: c.activity.invitations,
                clicked: c.activity.clicked,
                rejected: c.activity.rejectedLast7Days,
                last: c.lastUsedAt,
                created: c.createdAt,
              }))}
            />
          }
        />
        {clients.length === 0 ? (
          <EmptyState title="No service clients yet">Create one above to give Supply360 access.</EmptyState>
        ) : (
          <Table head={['Client', 'Panels', 'Scopes', 'Activity', 'Last used', '']}>
            {clients.map((c) => (
              <tr key={c.id} className="align-top">
                <td className="px-5 py-3">
                  <div className="font-medium">{c.name}</div>
                  <div className="font-mono text-[12px] text-fg-3">{c.clientId}</div>
                  <div className="mt-1 flex gap-1">
                    <Badge tone={c.status === 'active' ? 'teal' : 'warn'}>{c.status}</Badge>
                    <Badge>{c.dataMode}</Badge>
                  </div>
                </td>
                <td className="px-5 py-3">
                  <div className="flex flex-wrap gap-1">
                    {c.panels.map((p) => (
                      <PanelChip key={p} panel={p} />
                    ))}
                  </div>
                </td>
                <td className="px-5 py-3 text-[12px] text-fg-2">
                  {c.scopes.join(', ')}
                  <div className="text-fg-3">{fmt(c.rateLimitPerMinute)} requests a minute</div>
                </td>
                <td className="px-5 py-3 text-[12px] text-fg-2">
                  {fmt(c.activity.activeReservations)} active holds on {fmt(c.activity.membersHeld)} members
                  <br />
                  {fmt(c.activity.invitations)} invitations authorised, {fmt(c.activity.clicked)} clicked
                  <br />
                  {fmt(c.activity.rejectedLast7Days)} refused requests in 7 days
                </td>
                <td className="px-5 py-3 text-[12px] text-fg-3">
                  {c.lastUsedAt ? fmtDate(c.lastUsedAt) : 'never'}
                </td>
                <td className="px-5 py-3 text-right">
                  {canManage && c.status === 'active' ? <RevokeClient id={c.id} name={c.name} /> : null}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
