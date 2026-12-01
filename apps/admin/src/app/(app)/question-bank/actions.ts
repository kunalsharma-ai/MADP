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
