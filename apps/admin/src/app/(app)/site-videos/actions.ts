'use server';

import { revalidatePath } from 'next/cache';
import type { SiteVideosView } from '@madp/contracts';
import { api, ApiError } from '@/lib/api';

/** Saves and publishes the brand's site videos. Errors come back as text for a toast. */
export async function siteVideosSaveAction(body: {
  rows: { page: string; link: string }[];
  channel: string;
  reason?: string;
}): Promise<{ ok: true; data: SiteVideosView } | { ok: false; error: string }> {
  try {
    const data = await api<SiteVideosView>('/panel/site-videos', { method: 'PUT', json: body });
    revalidatePath('/site-videos');
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e instanceof ApiError ? e.message : 'Something went wrong' };
  }
}
