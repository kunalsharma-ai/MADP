'use server';

import { api } from '@/lib/api';
import { attempt } from '@/lib/attempt';
import type { ImportJob } from '@/lib/types';

/** Older runs for "Load more" in the history. */
export async function olderJobsAction(before: string) {
  return attempt(() => api<ImportJob[]>(`/imports?limit=100&before=${encodeURIComponent(before)}`));
}
