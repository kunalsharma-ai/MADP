'use server';

import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/**
 * Approve or reject one social follow request. MADP's API checks points.adjust, holds an approval at or above the
 * brand's four-eyes amount for a second admin, and audits the decision.
 */
export async function socialFollowDecisionAction(
  id: string,
  decision: 'approve' | 'reject',
  reason: string,
): Promise<Result<{ waiting: boolean }>> {
  try {
    const r = await api<{ awaitingSecondAdmin?: boolean }>(
      `/panel/social-follows/${encodeURIComponent(id)}/decision`,
      { method: 'POST', json: { decision, reason } },
    );
    revalidatePath('/social-follows');
    return { ok: true, waiting: Boolean(r?.awaitingSecondAdmin) };
  } catch (e) {
    return { ok: false, error: e instanceof ApiError ? e.message : 'Something went wrong' };
  }
}

/** Reads every request of the brand from the panel into MADP's copy (for the Panellists filter). */
export async function socialFollowRefreshAction(): Promise<Result<{ read: number; total: number }>> {
  try {
    const r = await api<{ read: number; total: number }>('/panel/social-follows/refresh', { method: 'POST' });
    revalidatePath('/social-follows');
    return { ok: true, read: r.read, total: r.total };
  } catch (e) {
    return { ok: false, error: e instanceof ApiError ? e.message : 'Something went wrong' };
  }
}
