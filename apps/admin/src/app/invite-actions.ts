'use server';

import type { SessionUser } from '@madp/contracts';
import { apiPublic } from '@/lib/api';
import { enter } from '@/lib/session';

const DEAD = 'The invitation has expired or was already used. Ask your Super Admin to send a new one.';

/** Who the invitation is for, or why the link does not work. */
export async function lookInvite(token: string): Promise<{ displayName: string; email: string } | { error: string }> {
  const r = await apiPublic<{ displayName: string; email: string }>('/invite/look', { token });
  if (r.ok) return { displayName: r.body.displayName, email: r.body.email };
  return { error: r.status === 429 ? 'Too many tries. Wait a minute and open the link again.' : DEAD };
}

/** Sets the password and goes on like a sign-in: two-factor first, then the welcome intro. */
export async function acceptInvite(token: string, password: string): Promise<{ error: string } | undefined> {
  const r = await apiPublic<{ token?: string; mfaSetupRequired?: boolean; user?: SessionUser }>('/invite/accept', {
    token,
    password,
  });
  if (!r.ok || !r.body.token)
    return {
      error:
        r.status === 400
          ? 'Use a password of 12 to 200 characters.'
          : r.status === 429
            ? 'Too many tries. Wait a minute.'
            : DEAD,
    };
  return enter(r.body.token, r.body.mfaSetupRequired ? undefined : r.body.user);
}
