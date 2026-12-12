'use server';

import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/**
 * The business website and company check works in the brand of the member's panel account, whatever brand the
 * switcher shows; the API still checks the admin holds verification.review on that brand.
 */
const inBrand = (panel: string) => ({ 'x-madp-brand': panel });

/** Approve, reject or ask for more information, with a reason. Audited by MADP; nothing goes to the panel or member. */
export async function businessDecisionAction(
  personId: string,
  panel: string,
  decision: 'approved' | 'rejected' | 'needs_info',
  reason: string,
): Promise<Result> {
  try {
    await api(`/business-checks/person/${encodeURIComponent(personId)}/decision`, {
      method: 'POST',
      json: { panel, decision, reason },
      headers: inBrand(panel),
    });
    revalidatePath(`/panellists/${personId}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof ApiError ? e.message : 'Something went wrong' };
  }
}

/** Runs the automatic check for this member again now (a few seconds). */
export async function businessRecheckAction(
  personId: string,
  panel: string,
): Promise<Result<{ autoStatus: string }>> {
  try {
    const r = await api<{ autoStatus: string }>(
      `/business-checks/person/${encodeURIComponent(personId)}/recheck`,
      {
        method: 'POST',
        json: { panel },
        headers: inBrand(panel),
      },
    );
    revalidatePath(`/panellists/${personId}`);
    return { ok: true, autoStatus: r.autoStatus };
  } catch (e) {
    return { ok: false, error: e instanceof ApiError ? e.message : 'Something went wrong' };
  }
}
