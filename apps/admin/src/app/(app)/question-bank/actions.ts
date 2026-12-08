'use server';

import { api, ApiError } from '@/lib/api';
import type { QuestionData } from './[name]/question-editor';

/** One question with its options and profiles, for the preview panel. Null when it can't be read. */
export async function questionPreviewAction(
  name: string,
): Promise<{ ok: true; data: QuestionData } | { ok: false; error: string }> {
  if (!/^[a-z0-9][a-z0-9_.-]{0,79}$/.test(name))
    return { ok: false, error: 'This question has no usable key.' };
  try {
    return { ok: true, data: await api<QuestionData>(`/panel/questions/${encodeURIComponent(name)}`) };
  } catch (e) {
    return { ok: false, error: e instanceof ApiError ? e.message : 'Could not load the question' };
  }
}

export interface OptionsPage {
  total: number;
  matched: number;
  page: number;
  pages: number;
  /** The panel's build takes one answer at a time (contract 1.10.0), and this admin may edit answers. */
  oneAnswer?: boolean;
  canEdit?: boolean;
  items: { id: string | null; value: string; label: string; parentValue: string[]; isExclusive?: boolean }[];
}
/** One page of a long answer list (a city question has ~129k), searched on the server. */
export async function optionsPageAction(
  name: string,
  q: string,
  page: number,
): Promise<{ ok: true; data: OptionsPage } | { ok: false; error: string }> {
  if (!/^[a-z0-9][a-z0-9_.-]{0,79}$/.test(name)) return { ok: false, error: 'This question has no usable key.' };
  const qs = new URLSearchParams({ page: String(Math.max(1, Math.floor(page) || 1)) });
  if (q.trim()) qs.set('q', q.trim().slice(0, 100));
  try {
    return { ok: true, data: await api<OptionsPage>(`/panel/questions/${encodeURIComponent(name)}/options?${qs}`) };
  } catch (e) {
    return { ok: false, error: e instanceof ApiError ? e.message : 'Could not load the answers' };
  }
}
