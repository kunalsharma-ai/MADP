'use server';

import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';

type Result = { ok: true } | { ok: false; error: string };

/**
 * Approve (show on the site) or reject (hide) one member rating. MADP's API checks content.manage, refuses the same
 * decision twice and audits it.
 */
export async function ratingDecisionAction(
  id: string,
  decision: 'approve' | 'reject',
  reason: string,
): Promise<Result> {
  try {
    await api(`/panel/ratings/${encodeURIComponent(id)}/decision`, {
      method: 'POST',
      json: { decision, reason },
    });
    revalidatePath('/ratings');
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof ApiError ? e.message : 'Something went wrong' };
  }
}
