'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import { attempt } from '@/lib/attempt';

const PATH = '/communications/sending';
const json = (method: 'PUT' | 'POST', body: unknown) => ({ method, json: body });

function refresh() {
  revalidatePath(PATH);
  revalidatePath('/communications/automations');
  revalidatePath('/communications');
}

export async function setMasterLiveAction(live: boolean, reason: string) {
  return attempt(async () => {
    const r = await api<{ live: boolean }>('/communications/sending/live', json('PUT', { live, reason }));
    refresh();
    return r;
  });
}

export async function setSupply360LiveAction(live: boolean, reason: string) {
  return attempt(async () => {
    const r = await api<{ live: boolean }>('/communications/sending/supply360', json('PUT', { live, reason }));
    refresh();
    revalidatePath('/supply360');
    return r;
  });
}

export async function setPanelSendingAction(panel: string, body: { live?: boolean; dailyLimit?: number }, reason: string) {
  return attempt(async () => {
    const r = await api<{ live: boolean; dailyLimit: number }>(
      `/communications/sending/panels/${encodeURIComponent(panel)}`,
      json('PUT', { ...body, reason }),
    );
    refresh();
    return r;
  });
}

export async function setTestAddressesAction(addresses: string[], reason: string) {
  return attempt(async () => {
    const r = await api<{ testAddresses: string[] }>('/communications/sending/test-addresses', json('PUT', { addresses, reason }));
    refresh();
    return r;
  });
}

export async function stopAllAction(reason: string) {
  return attempt(async () => {
    const r = await api<{ cancelled: number }>('/communications/sending/stop-all', json('POST', { reason }));
    refresh();
    return r;
  });
}

export async function cancelMailAction(id: string, reason: string) {
  return attempt(async () => {
    const r = await api(`/communications/sending/queue/${encodeURIComponent(id)}/cancel`, json('POST', { reason }));
    refresh();
    return r;
  });
}

export async function testSendAction(templateVersionId: string, to: string) {
  return attempt(async () => {
    const r = await api<{ status: string; error?: string }>('/communications/sending/test', json('POST', { templateVersionId, to }));
    refresh();
    return r;
  });
}

export interface ManualAnswer {
  member: string;
  to: string | null;
  wouldSend: boolean;
  stoppedBy: string | null;
  consentRequired: string | null;
  notBefore: string | null;
  live: boolean;
  demo: boolean;
  queued: boolean;
}

export async function manualSendAction(body: {
  panel: string;
  templateVersionId: string;
  member: string;
  preview: boolean;
  reason: string;
}) {
  return attempt(async () => {
    const r = await api<ManualAnswer>('/communications/sending/manual', json('POST', body));
    if (!body.preview) refresh();
    return r;
  });
}

export async function sendCampaignAction(id: string, reason: string) {
  return attempt(async () => {
    const r = await api<{ audience: number; queued: number; suppressed: number }>(
      `/communications/sending/campaigns/${encodeURIComponent(id)}/send`,
      json('POST', { reason }),
    );
    refresh();
    return r;
  });
}

export async function setAutomationSendingAction(id: string, body: { live?: boolean; skipSteps?: number[] }, reason: string) {
  return attempt(async () => {
    const r = await api<{ sendLive: boolean; skipSteps: number[]; cancelled: number }>(
      `/communications/sending/automations/${encodeURIComponent(id)}`,
      json('PUT', { ...body, reason }),
    );
    refresh();
    return r;
  });
}

export async function sendAutomationNowAction(id: string, reason: string) {
  return attempt(async () => {
    const r = await api<{ due: number; queued?: number; suppressed: number }>(
      `/communications/sending/automations/${encodeURIComponent(id)}/send-now`,
      json('POST', { reason }),
    );
    refresh();
    return r;
  });
}
