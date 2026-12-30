'use server';

import { revalidatePath } from 'next/cache';
import type {
  ConnectLinkDecision,
  ConnectLinkPolicySave,
  ConnectLinkRecord,
  ConnectWebsiteSave,
} from '@madp/contracts';
import { api, ApiError } from '@/lib/api';
import type { ConnectResult } from './connect-actions';

const failed = (e: unknown) =>
  ({ ok: false, error: e instanceof ApiError ? e.message : 'Something went wrong' }) as const;
async function change(method: 'POST' | 'PATCH', path: string, json: unknown): Promise<ConnectResult> {
  try {
    await api(`/connect/security${path}`, { method, json });
    revalidatePath('/connect-security');
    return { ok: true };
  } catch (e) {
    return failed(e);
  }
}

export const saveLinkPolicyAction = async (b: ConnectLinkPolicySave) => change('PATCH', '', b);
export const websiteAction = async (b: ConnectWebsiteSave) => change('POST', '/websites', b);
/** `website`: the same decision for the whole website, which needs the Manage right. */
export async function decideLinkAction(
  id: string,
  b: ConnectLinkDecision,
  website: string | null,
): Promise<ConnectResult> {
  if (website) {
    const r = await websiteAction({
      action: b.action === 'confirm' ? 'block' : 'trust',
      website,
      reason: b.reason,
    });
    if (!r.ok) return r;
  }
  return change('POST', `/links/${encodeURIComponent(id)}/decision`, b);
}
/** Opening a record shows the full address; MADP and SampConnect both write down who looked. */
export async function openLinkAction(id: string): Promise<ConnectResult<{ record: ConnectLinkRecord }>> {
  try {
    return {
      ok: true,
      record: await api<ConnectLinkRecord>(`/connect/security/links/${encodeURIComponent(id)}`),
    };
  } catch (e) {
    return failed(e);
  }
}
