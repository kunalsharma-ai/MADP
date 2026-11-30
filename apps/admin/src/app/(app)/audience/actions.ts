'use server';

import { revalidatePath } from 'next/cache';
import type { CampaignAudience, CountsRequest, CountsResponse, OverlapResponse } from '@madp/contracts';
import { api, ApiError } from '@/lib/api';
import { attempt } from '@/lib/attempt';

export interface ExplorerResult {
  counts: CountsResponse;
  overlap: OverlapResponse | null;
  /** Why the profile-answer filter was left out (a sensitive filter without the right permission or reason). */
  filterError: string | null;
}

/** Counts for the filters on screen. A refused sensitive filter is dropped and the reason shown, as before. */
export async function exploreAction(f: CountsRequest) {
  return attempt(() => explore(f));
}

export async function explore(f: CountsRequest): Promise<ExplorerResult> {
  let filters = f;
  let filterError: string | null = null;
  let counts: CountsResponse;
  try {
    counts = await api<CountsResponse>('/audience/counts', { method: 'POST', json: filters });
  } catch (e) {
    if (!(e instanceof ApiError) || (e.status !== 403 && e.status !== 404) || !f.attributes?.length) throw e;
    filterError = e.message;
    filters = { ...f, attributes: undefined, purpose: undefined };
    counts = await api<CountsResponse>('/audience/counts', { method: 'POST', json: filters });
  }
  const overlap = await api<OverlapResponse>('/audience/overlap', { method: 'POST', json: filters }).catch(
    () => null,
  );
  return { counts, overlap, filterError };
}

export async function saveAudienceAction(name: string, filters: CountsRequest, people: number) {
  const r = await attempt(() =>
    api<{ id: string }>('/audience/saved', { method: 'POST', json: { name, filters, people } }),
  );
  if (r.ok) revalidatePath('/audience');
  return r;
}

export async function removeSavedAudienceAction(id: string) {
  const r = await attempt(() => api(`/audience/saved/${encodeURIComponent(id)}`, { method: 'DELETE' }));
  if (r.ok) revalidatePath('/audience');
  return r;
}

/** Makes a campaign in draft. Nothing is sent: a second person approves it, and runs are dry runs. */
export async function draftMessageAction(
  name: string,
  templateVersionId: string,
  audience: CampaignAudience,
) {
  return attempt(() =>
    api<{ id: string }>('/communications/campaigns', {
      method: 'POST',
      json: { name, templateVersionId, audience },
    }),
  );
}
