import type { Metadata } from 'next';
import type { RoleGrant } from '@madp/contracts';
import { api } from '@/lib/api';
import { Badge, Card, CardHeader, PageHeader, Stat, Table, fmt, fmtDate } from '@/components/ui';
import { Donut3D } from '@/components/dashboard/charts-kit';
import { AdminRowActions, CreateAdmin, RoleEditor } from './admin-forms';
import { DownloadMenu } from '@/components/files';

export const metadata: Metadata = { title: 'Admins & roles' };

interface AdminRow {
  id: string;
  email: string;
  displayName: string;
  isActive: boolean;
  isPrimary: boolean;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  lockedUntil: string | null;
  grants: RoleGrant[];
}
interface RoleRow {
  key: string;
  name: string;
  description: string;
  permissions: string[];
  system: boolean;
  holders: number;
}

const brandText = (b: string[] | null) => (b ? b.map((x) => x.toUpperCase()).join(', ') : 'All brands');

export default async function AdminsPage() {
  const [admins, roles, perms, me] = await Promise.all([
    api<AdminRow[]>('/admins'),
    api<RoleRow[]>('/roles'),
    import('@madp/contracts').then((m) => m.Permission.options as readonly string[]),
    api<{ id: string }>('/auth/me'),
  ]);
  const now = Date.now();
  return (
    <>
      <PageHeader
        eyebrow="Governance"
        title="Admins & roles"
        description="Admin accounts are separate from panel members. A role is a list of permissions, granted brand by brand. Everyone signs in with an authenticator app and is signed out after 30 idle minutes. You can only grant what you hold yourself, and every change is audited with a reason."
      />
      <div className="mb-4 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Admin accounts" value={fmt(admins.length)} tone="accent" />
          <Stat label="Active" value={fmt(admins.filter((a) => a.isActive).length)} tone="teal" />
          <Stat label="Two-factor on" value={fmt(admins.filter((a) => a.mfaEnabled).length)} />
          <Stat
            label="Locked right now"
            value={fmt(admins.filter((a) => a.lockedUntil && new Date(a.lockedUntil).getTime() > now).length)}
            hint="After too many wrong sign-ins"
          />
        </div>
        <Card>
          <CardHeader title="Who holds which role" hint="Admins per role; one admin can hold several." />
          <div className="px-5 py-4">
            <Donut3D
              label="Admins per role"
              centre="role grants"
              rows={roles.filter((r) => r.holders > 0).map((r) => ({ label: r.name, value: r.holders }))}
            />
          </div>
        </Card>
      </div>
      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader
            title="Admins"
            hint={`${admins.length} accounts`}
            action={
              <DownloadMenu
                screen="admins"
                title="Admins"
                columns={[
                  { key: 'name', label: 'Name' },
                  { key: 'email', label: 'E-mail' },
                  { key: 'roles', label: 'Roles and brands' },
                  { key: 'mfa', label: 'Two-factor' },
                  { key: 'last', label: 'Last sign-in', type: 'date' },
                  { key: 'status', label: 'Status' },
                ]}
                rows={admins.map((a) => ({
                  name: a.displayName,
                  email: a.email,
                  roles: a.grants.map((g) => `${g.role} (${brandText(g.brands)})`).join('; '),
                  mfa: a.mfaEnabled ? 'On' : 'Off',
                  last: a.lastLoginAt,
                  status: a.isActive ? 'Active' : 'Disabled',
                }))}
              />
            }
          />
          <Table head={['Admin', 'Roles and brands', 'Two-factor', 'Last sign-in', 'Status', '']}>
            {admins.map((a) => (
              <tr key={a.id} className="align-top">
                <td className="px-5 py-2.5">
                  <p className="flex flex-wrap items-center gap-1.5 text-fg">
                    {a.displayName}
                    {a.isPrimary ? <Badge tone="accent">Primary Super Admin</Badge> : null}
                  </p>
                  <p className="font-mono text-[11px] text-fg-3">{a.email}</p>
                </td>
                <td className="px-5 py-2.5 text-[12px]">
                  {a.grants.map((g) => (
                    <p key={g.role}>
                      {roles.find((r) => r.key === g.role)?.name ?? g.role} ·{' '}
                      <span className="text-fg-3">{brandText(g.brands)}</span>
                    </p>
                  ))}
                </td>
                <td className="px-5 py-2.5">
                  <Badge tone={a.mfaEnabled ? 'teal' : 'warn'}>{a.mfaEnabled ? 'on' : 'not enrolled'}</Badge>
                </td>
                <td className="px-5 py-2.5 whitespace-nowrap">
                  {a.lastLoginAt ? fmtDate(a.lastLoginAt) : '—'}
                </td>
                <td className="px-5 py-2.5">
                  <Badge tone={a.isActive ? 'teal' : 'danger'}>{a.isActive ? 'active' : 'disabled'}</Badge>
                  {a.lockedUntil && new Date(a.lockedUntil).getTime() > now ? (
                    <Badge tone="warn">locked</Badge>
                  ) : null}
                </td>
                <td className="px-5 py-2.5">
                  {a.isPrimary ? (
                    <p className="max-w-52 text-right text-[12px] text-fg-3">
                      {a.id === me.id
                        ? 'This is you. Nobody else can change this account.'
                        : 'Only the owner can change this account.'}
                    </p>
                  ) : (
                    <AdminRowActions
                      id={a.id}
                      email={a.email}
                      isActive={a.isActive}
                      isSelf={a.id === me.id}
                      grants={a.grants}
                      roles={roles.map((r) => ({ key: r.key, name: r.name }))}
                    />
                  )}
                </td>
              </tr>
            ))}
          </Table>
        </Card>
        <CreateAdmin roles={roles.map((r) => ({ key: r.key, name: r.name }))} />
      </div>
      <h2 className="mt-8 mb-3 text-lg font-semibold text-fg">Roles</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        {roles.map((r) => (
          <RoleEditor key={r.key} role={r} allPermissions={[...perms]} />
        ))}
        <RoleEditor role={null} allPermissions={[...perms]} />
      </div>
    </>
  );
}
