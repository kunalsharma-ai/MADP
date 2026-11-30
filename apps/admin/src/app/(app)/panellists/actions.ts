'use server';

import { api } from '@/lib/api';
import { attempt } from '@/lib/attempt';
import type { PanellistPage, PanellistSummary } from '@/lib/types';
import { dirQuery, type DirFilters } from './filters';

export async function loadPanellists(f: DirFilters, more?: { after?: string; offset?: number }) {
  return api<PanellistPage>(
    `/panellists?${dirQuery(f, { limit: 30, after: more?.after, offset: more?.offset })}`,
  );
}

export async function loadSummary(f: DirFilters) {
  return api<PanellistSummary>(`/panellists/summary?${dirQuery({ ...f, sort: undefined })}`);
}

/** One page of people plus the totals for the same filters. */
export async function directoryAction(f: DirFilters) {
  return attempt(async () => {
    const [page, summary] = await Promise.all([loadPanellists(f), loadSummary(f)]);
    return { page, summary };
  });
}

export async function moreAction(f: DirFilters, more: { after?: string; offset?: number }) {
  return attempt(() => loadPanellists(f, more));
}
