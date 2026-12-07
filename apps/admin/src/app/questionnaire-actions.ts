'use server';

import { revalidatePath } from 'next/cache';
import { redirect, unstable_rethrow } from 'next/navigation';
import type { DraftSpec } from '@madp/contracts';
import { api, ApiError } from '@/lib/api';

/** Server actions for the questionnaire builder. Errors come back as text for a toast. */
type Result<T> = { ok: true; data: T } | { ok: false; error: string };
async function run<T>(fn: () => Promise<T>, path?: string): Promise<Result<T>> {
  try {
    const data = await fn();
    if (path) revalidatePath(path);
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e instanceof ApiError ? e.message : 'Something went wrong' };
  }
}
const at = (id: string) => `/questionnaires/${encodeURIComponent(id)}`;

/** Starts a draft and opens it. On failure the reason comes back so the start dialog can show it (no endless spinner). */
export async function startDraftAction(form: FormData): Promise<{ ok: false; error: string }> {
  let id: string;
  try {
    const note = String(form.get('note') ?? '').trim();
    const d = await api<{ id: string }>('/questionnaires/drafts', {
      method: 'POST',
      json: { category: String(form.get('category')), slug: String(form.get('slug')), ...(note ? { note } : {}) },
    });
    id = d.id;
  } catch (e) {
    unstable_rethrow(e);
    return { ok: false, error: e instanceof ApiError ? e.message : 'Could not start the draft. Please try again.' };
  }
  // "Add to profile" from the question registry: put the question at the end of the last page. The draft is only a
  // draft, so nothing reaches the panel until a second admin approves it. If this step fails the draft still opens
  // and the admin can add the question with "Add a question".
  const add = String(form.get('add') ?? '').trim().toLowerCase();
  if (ADD_KEY.test(add)) await addToDraft(id, add).catch(() => undefined);
  redirect(at(id));
}

const ADD_KEY = /^[a-z0-9][a-z0-9_.-]{0,79}$/;
async function addToDraft(id: string, name: string) {
  const d = await api<{ spec: DraftSpec; note: string | null }>(`/questionnaires/drafts/${encodeURIComponent(id)}`);
  if (d.spec.pages.some((p) => p.questions.includes(name))) return;
  const pages = d.spec.pages.length
    ? d.spec.pages.map((p, i, all) => (i === all.length - 1 ? { ...p, questions: [...p.questions, name] } : p))
    : [{ title: 'Page 1', questions: [name] }];
  await api(`/questionnaires/drafts/${encodeURIComponent(id)}`, {
    method: 'PUT',
    json: { spec: { ...d.spec, pages }, ...(d.note ? { note: d.note } : {}) },
  });
}
export async function saveDraftAction(id: string, spec: DraftSpec, note?: string) {
  return run(() => api(`/questionnaires/drafts/${encodeURIComponent(id)}`, { method: 'PUT', json: { spec, note } }), at(id));
}
export async function moveDraftAction(id: string, action: 'submit' | 'discard' | 'apply') {
  return run(
    () => api<{ ok?: boolean }>(`/questionnaires/drafts/${encodeURIComponent(id)}/${action}`, { method: 'POST' }),
    at(id),
  );
}
export async function reviewDraftAction(id: string, decision: 'approve' | 'reject', note?: string) {
  return run(
    () => api(`/questionnaires/drafts/${encodeURIComponent(id)}/review`, { method: 'POST', json: { decision, note } }),
    at(id),
  );
}
