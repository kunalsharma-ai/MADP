'use server';

import { revalidatePath } from 'next/cache';
import type { AccessMatrix, InviteResult, RoleGrant } from '@madp/contracts';
import { api } from '@/lib/api';
import { attempt } from '@/lib/attempt';

const one = (id: string) => `/admins/${encodeURIComponent(id)}`;

/** Adds a user and e-mails them the link to set their own password. */
export async function addUserAction(input: {
  email: string;
  displayName: string;
  grants: RoleGrant[];
  access: AccessMatrix | null;
}) {
  return attempt(async () => {
    const r = await api<{ id: string; invite: InviteResult }>('/admins', {
      method: 'POST',
      json: { ...input, invite: true },
    });
    revalidatePath('/users');
    return r.invite;
  });
}

export async function updateUserAction(
  id: string,
  input: {
    displayName?: string;
    isActive?: boolean;
    grants?: RoleGrant[];
    access?: AccessMatrix | null;
    reason: string;
  },
) {
  return attempt(async () => {
    await api(one(id), { method: 'PUT', json: input });
    revalidatePath('/users');
  });
}

export async function resendInviteAction(id: string) {
  return attempt(async () => {
    const r = await api<InviteResult>(`${one(id)}/invite`, { method: 'POST' });
    revalidatePath('/users');
    return r;
  });
}

export async function deleteUserAction(id: string, reason: string) {
  return attempt(async () => {
    await api(one(id), { method: 'DELETE', json: { reason } });
    revalidatePath('/users');
  });
}

/** Issue #94: a new one-time password for another admin, shown once. */
export async function resetUserPasswordAction(id: string, input: { resetMfa: boolean; reason: string }) {
  return attempt(async () => {
    const r = await api<{ oneTimePassword: string }>(`${one(id)}/reset-password`, { method: 'POST', json: input });
    revalidatePath('/users');
    return r.oneTimePassword;
  });
}

export async function saveRoleAction(
  key: string,
  input: {
    name: string;
    description: string;
    permissions?: string[];
    access: AccessMatrix | null;
    defaultBrands: string[] | null;
    reason?: string;
  },
  isNew: boolean,
) {
  return attempt(async () => {
    if (isNew) await api('/roles', { method: 'POST', json: { key, ...input } });
    else await api(`/roles/${encodeURIComponent(key)}`, { method: 'PUT', json: input });
    revalidatePath('/users');
  });
}

export async function deleteRoleAction(key: string, reason: string) {
  return attempt(async () => {
    await api(`/roles/${encodeURIComponent(key)}`, { method: 'DELETE', json: { reason } });
    revalidatePath('/users');
  });
}
