'use server';

import { revalidatePath } from 'next/cache';
import type { QualityThresholds } from '@madp/contracts';
import { api } from '@/lib/api';
import { attempt } from '@/lib/attempt';

const done = () => {
  revalidatePath('/quality-thresholds');
  revalidatePath('/quality');
};

export async function draftThresholds(panel: string, settings: QualityThresholds, reason: string) {
  return attempt(async () => {
    await api('/quality-thresholds', { method: 'POST', json: { panel, settings, reason } });
    done();
  });
}

export async function decideThresholds(id: string, decision: 'approve' | 'reject', note?: string) {
  return attempt(async () => {
    const r = await api<{ pushState: string | null; pushMessage: string | null }>(
      `/quality-thresholds/${id}/decision`,
      {
        method: 'POST',
        json: { decision, ...(note ? { note } : {}) },
      },
    );
    done();
    return r;
  });
}

export async function resendThresholds(panel: string) {
  return attempt(async () => {
    const r = await api<{ state: string; message: string | null }>(
      `/quality-thresholds/resend?panel=${encodeURIComponent(panel)}`,
      {
        method: 'POST',
      },
    );
    done();
    return r;
  });
}
