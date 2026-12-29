import type { Metadata } from 'next';
import Link from 'next/link';
import { Permission, type SessionUser } from '@madp/contracts';
import { api } from '@/lib/api';
import { may } from '@/lib/access';
import { DownloadMenu } from '@/components/files';
import { PageHeader, Stat, fmt, pill } from '@/components/ui';
import { RolesBoard } from './roles-board';
import { UsersBoard } from './users-board';
import type { Can, RoleRow, UserRow } from './types';

export const metadata: Metadata = { title: 'Users' };

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const tab = (await searchParams).tab === 'roles' ? 'roles' : 'users';
  const [users, roles, me] = await Promise.all([
    api<UserRow[]>('/admins'),
    api<RoleRow[]>('/roles'),
    api<SessionUser>('/auth/me'),
  ]);
  const can: Can = {
    create: may(me, 'users', 'create'),
    edit: may(me, 'users', 'edit'),
    delete: may(me, 'users', 'delete'),
    manage: may(me, 'users', 'manage'),
    primary: me.isPrimary,
  };
  const name = (k: string) => roles.find((r) => r.key === k)?.name ?? k;
  return (
    <>
      <PageHeader
        eyebrow="Governance"
        title="Users"
        description="Choose who can open MADP, which sections and panels each person sees, and what they may do there."
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Users" value={fmt(users.length)} tone="accent" />
        <Stat label="Super Admins" value={fmt(users.filter((u) => u.isSuperAdmin).length)} />
        <Stat label="Waiting to join" value={fmt(users.filter((u) => u.status === 'invited').length)} />
        <Stat label="Suspended" value={fmt(users.filter((u) => u.status === 'suspended').length)} />
      </div>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <nav aria-label="Users and roles" className="flex gap-2">
          <Link href="/users" className={pill(tab === 'users')} aria-current={tab === 'users' ? 'page' : undefined}>
            Users
          </Link>
          <Link
            href="/users?tab=roles"
            className={pill(tab === 'roles')}
            aria-current={tab === 'roles' ? 'page' : undefined}
          >
            Roles
          </Link>
        </nav>
        {tab === 'users' && may(me, 'users', 'export') ? (
          <div className="ml-auto">
            <DownloadMenu
              screen="admins"
              title="Users"
              columns={[
                { key: 'name', label: 'Name' },
                { key: 'email', label: 'E-mail' },
                { key: 'roles', label: 'Roles and panels' },
                { key: 'mfa', label: 'Two-factor' },
                { key: 'last', label: 'Last sign-in', type: 'date' },
                { key: 'status', label: 'Status' },
              ]}
              rows={users.map((u) => ({
                name: u.displayName,
                email: u.email,
                roles: u.grants
                  .map((g) => `${name(g.role)} (${g.brands ? g.brands.join(', ').toUpperCase() : 'every panel'})`)
                  .join('; '),
                mfa: u.mfaEnabled ? 'On' : 'Off',
                last: u.lastLoginAt,
                status: u.status,
              }))}
            />
          </div>
        ) : null}
      </div>
      {tab === 'users' ? (
        <UsersBoard users={users} roles={roles} can={can} meId={me.id} />
      ) : (
        <RolesBoard roles={roles} permissions={Permission.options} can={can} />
      )}
    </>
  );
}
