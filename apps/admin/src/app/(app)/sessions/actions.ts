'use server';

import { revalidatePath } from 'next/cache';
import type { SessionPolicy } from '@madp/contracts';
import { api } from '@/lib/api';
import { attempt } from '@/lib/attempt';

export async function savePolicyAction(
  idleMinutes: number | null,
  lifetimeMinutes: number | null,
  reason: string,
) {
  const r = await attempt(() =>
    api<SessionPolicy>('/security/session-policy', {
      method: 'PUT',
      json: { idleMinutes, lifetimeMinutes, reason },
    }),
  );
  if (r.ok) revalidatePath('/sessions');
  return r;
}

export async function revokeAction(target: { sessionId: string } | { everyone: true }, reason: string) {
  const r = await attempt(() =>
    api<{ ended: number }>('/security/sessions/revoke', { method: 'POST', json: { ...target, reason } }),
  );
  if (r.ok) revalidatePath('/sessions');
  return r;
}
