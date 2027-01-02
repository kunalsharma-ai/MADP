'use server';

import { revalidatePath } from 'next/cache';
import type { ConnectInvite, ConnectInviteResult, ParentAutoUpdate } from '@madp/contracts';
import { api, ApiError } from '@/lib/api';

/** Asking parents about SampConnect. MADP's API checks permissions and writes the audit trail. */
async function run<T>(fn: () => Promise<T>) {
  try {
    const data = await fn();
    return { ok: true as const, data };
  } catch (e) {
    return { ok: false as const, error: e instanceof ApiError ? e.message : 'Something went wrong' };
  }
}

export async function inviteParents(b: Omit<Partial<ConnectInvite>, 'dryRun'>, dryRun: boolean) {
  const r = await run(() =>
    api<ConnectInviteResult>('/connect/access/invites', { method: 'POST', json: { ...b, dryRun } }),
  );
  if (!dryRun) revalidatePath('/connect-access');
  return r;
}

export async function setInviteAuto(body: ParentAutoUpdate) {
  const r = await run(() =>
    api<{ live: boolean }>('/connect/access/invites/auto', { method: 'PUT', json: body }),
  );
  revalidatePath('/connect-access');
  return r;
}
