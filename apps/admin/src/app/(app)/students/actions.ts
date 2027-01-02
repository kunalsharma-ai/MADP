'use server';

import { revalidatePath } from 'next/cache';
import type {
  StudentListQuery,
  StudentQuestionUpdate,
  StudentSwitch,
  StudentTypedDecision,
  StudentTypedResult,
} from '@madp/contracts';
import { api, ApiError } from '@/lib/api';

/** The Students screen. MADP's API checks permissions, changes the panels and writes the audit trail. */
type Result<T> = { ok: true; data: T } | { ok: false; error: string };
type EachPanel = { panels: { panel: string; ok: boolean; message: string | null }[] };
async function run<T>(fn: () => Promise<T>, refresh = true): Promise<Result<T>> {
  try {
    const data = await fn();
    if (refresh) revalidatePath('/students');
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e instanceof ApiError ? e.message : 'Something went wrong' };
  }
}

export async function flipStudents(body: StudentSwitch) {
  return run(() => api<EachPanel>('/students/switch', { method: 'PUT', json: body }));
}

export async function changeStudentQuestion(body: StudentQuestionUpdate) {
  return run(() => api<EachPanel>('/students/questions', { method: 'PUT', json: body }));
}

export async function decideTyped(body: StudentTypedDecision) {
  return run(() => api<StudentTypedResult>('/students/typed', { method: 'POST', json: body }));
}

export async function listedAnswers(q: StudentListQuery) {
  return run(
    () =>
      api<{ total: number; items: string[] }>(`/students/list?${new URLSearchParams({ ...q }).toString()}`),
    false,
  );
}
