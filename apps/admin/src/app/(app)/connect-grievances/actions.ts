'use server';

import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';

/** The member sees the answer as from the Grievance Officer. MADP's API checks the right and audits it without the text. */
export async function answerGrievanceAction(
  ticket: string,
  text: string,
  resolve: boolean,
  clientId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await api(`/connect/grievances/${encodeURIComponent(ticket)}/answers`, {
      method: 'POST',
      json: { text, resolve, clientId },
    });
    revalidatePath('/connect-grievances');
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof ApiError ? e.message : 'Something went wrong' };
  }
}
