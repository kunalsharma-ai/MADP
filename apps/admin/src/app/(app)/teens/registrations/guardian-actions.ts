'use server';

import { revalidatePath } from 'next/cache';
import type { GuardianReminderPlan, GuardianReminderRules, TeenGuardianEmailResult } from '@madp/contracts';
import { api, ApiError } from '@/lib/api';

/** Guardian reminders on the Teen registrations screen. MADP's API checks permissions and writes the audit trail. */
type Result<T> = { ok: true; data: T } | { ok: false; error: string };
async function run<T>(fn: () => Promise<T>, refresh = true): Promise<Result<T>> {
  try {
    const data = await fn();
    if (refresh) revalidatePath('/teens/registrations');
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e instanceof ApiError ? e.message : 'Something went wrong' };
  }
}
const P = '/panel/guardian-reminders';

export async function saveGuardianRules(rules: GuardianReminderRules, reason: string) {
  return run(() => api<{ status: string }>(P, { method: 'PUT', json: { rules, reason } }));
}

export async function reviewGuardianRules(decision: 'approve' | 'reject', note?: string) {
  return run(() =>
    api<{ status: string }>(`${P}/review`, { method: 'POST', json: { decision, ...(note ? { note } : {}) } }),
  );
}

export async function setGuardianLive(live: boolean, reason: string) {
  return run(() =>
    api<{ live: boolean; cancelled: number }>(`${P}/live`, { method: 'POST', json: { live, reason } }),
  );
}

export async function guardianDryRun() {
  return run(() => api<GuardianReminderPlan>(`${P}/dry-run`, { method: 'POST', json: {} }), false);
}

export async function guardianSendNow(ids: string[], dryRun: boolean, reason?: string) {
  return run(
    () =>
      api<GuardianReminderPlan>(`${P}/send-now`, {
        method: 'POST',
        json: { ids, dryRun, ...(reason ? { reason } : {}) },
      }),
    !dryRun,
  );
}

export async function guardianPreview(step: 1 | 2) {
  return run(() => api<{ subject: string; html: string; text: string }>(`${P}/preview?step=${step}`), false);
}

/**
 * A new e-mail for the teen's parent or guardian, when the teen typed it wrong (contract 1.14.0). The panel stops the
 * old link and, while its console e-mail switch is on, sends a fresh invitation to the new address.
 */
export async function changeGuardianEmail(id: string, email: string, reason: string, ticketNo?: string) {
  return run(() =>
    api<TeenGuardianEmailResult>(`/panel/teens/registrations/${encodeURIComponent(id)}/guardian-email`, {
      method: 'PUT',
      json: { email, reason, ...(ticketNo ? { ticketNo } : {}) },
    }),
  );
}
