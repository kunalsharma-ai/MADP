'use server';

import { revalidatePath } from 'next/cache';
import type { FamilyPanelState, ParentAskResult, TeenSurveyStatus } from '@madp/contracts';
import { api, ApiError } from '@/lib/api';

/** Parents, and Teens & surveys. MADP's API checks permissions and writes the audit trail. */
type Result<T> = { ok: true; data: T } | { ok: false; error: string };
async function run<T>(fn: () => Promise<T>, refresh = true): Promise<Result<T>> {
  try {
    const data = await fn();
    if (refresh) {
      revalidatePath('/parents');
      revalidatePath('/teens/surveys');
    }
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e instanceof ApiError ? e.message : 'Something went wrong' };
  }
}

export async function refreshFamily() {
  return run(() => api<{ panels: FamilyPanelState[] }>('/family/refresh', { method: 'POST', json: {} }));
}

export async function askParents(dryRun: boolean, reason?: string) {
  return run(
    () =>
      api<ParentAskResult>('/family/parents/ask', {
        method: 'POST',
        json: { dryRun, ...(reason ? { reason } : {}) },
      }),
    !dryRun,
  );
}

export async function previewAsk() {
  return run(() => api<{ subject: string; html: string }>('/family/parents/mail-preview'), false);
}

export async function stopParent(id: string, reason: string) {
  return run(() =>
    api<{ ok: true }>(`/family/parents/${encodeURIComponent(id)}/stop`, { method: 'POST', json: { reason } }),
  );
}

export async function decideTeenSurvey(
  id: string,
  decision: 'approve' | 'reject',
  checked: boolean,
  reason: string,
) {
  return run(() =>
    api<{ status: TeenSurveyStatus }>(`/family/teen-surveys/${encodeURIComponent(id)}/decision`, {
      method: 'POST',
      json: { decision, checked, reason },
    }),
  );
}
