'use server';

import { unstable_rethrow } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import type { DownloadAlerts, DownloadDecision } from '@madp/contracts';
import { api } from '@/lib/api';
import { attempt } from '@/lib/attempt';

export async function decideDownloadAction(id: string, input: DownloadDecision) {
  return attempt(async () => {
    await api(`/downloads/${encodeURIComponent(id)}/decision`, { method: 'POST', json: input });
    revalidatePath('/downloads');
  });
}

/** Counts for the header icon. Null on a blip; it asks again on the next round. */
export async function downloadAlertsAction(): Promise<DownloadAlerts | null> {
  try {
    return await api<DownloadAlerts>('/downloads/alerts');
  } catch (e) {
    unstable_rethrow(e);
    return null;
  }
}
