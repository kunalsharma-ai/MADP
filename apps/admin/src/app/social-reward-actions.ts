'use server';

import { revalidatePath } from 'next/cache';
import type { SocialLinkState, SocialRewardDecision, SocialRewardSettingsSave } from '@madp/contracts';
import { api, ApiError } from '@/lib/api';

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const failed = (e: unknown) => ({
  ok: false as const,
  error: e instanceof ApiError ? e.message : 'Something went wrong',
});

/** Approve with the final points, reject, or ask for a correction. MADP's API checks the permission and four eyes. */
export async function socialRewardDecisionAction(
  id: string,
  body: SocialRewardDecision,
): Promise<Result<{ waiting: boolean; credited: boolean }>> {
  try {
    const r = await api<{ awaitingSecondAdmin: boolean; credited: boolean }>(
      `/panel/social-rewards/${encodeURIComponent(id)}/decision`,
      { method: 'POST', json: body },
    );
    revalidatePath('/social-rewards');
    return { ok: true, waiting: r.awaitingSecondAdmin, credited: r.credited };
  } catch (e) {
    return failed(e);
  }
}

export async function socialRewardCheckLinkAction(id: string): Promise<Result<{ state: SocialLinkState }>> {
  try {
    const r = await api<{ state: SocialLinkState }>(
      `/panel/social-rewards/${encodeURIComponent(id)}/check-link`,
      { method: 'POST' },
    );
    revalidatePath('/social-rewards');
    return { ok: true, state: r.state };
  } catch (e) {
    return failed(e);
  }
}

export async function socialRewardSettingsAction(body: SocialRewardSettingsSave): Promise<Result> {
  try {
    await api('/panel/social-rewards/settings', { method: 'PUT', json: body });
    revalidatePath('/social-rewards');
    return { ok: true };
  } catch (e) {
    return failed(e);
  }
}
