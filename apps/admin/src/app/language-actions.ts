'use server';

import { revalidatePath } from 'next/cache';
import type {
  LuCheckBody,
  LuDone,
  LuEntry,
  LuEntrySave,
  LuImportBody,
  LuImported,
  LuLanguage,
  LuLanguageSave,
  LuPolicy,
  LuReportAnswer,
} from '@madp/contracts';
import { api, ApiError } from '@/lib/api';
import type { Result } from '@/lib/result';

type Method = 'POST' | 'PUT' | 'PATCH' | 'DELETE';
/** One change to Language Universe through MADP's API, which checks the right and the values. */
async function call<T>(method: Method, path: string, json?: unknown, change = true): Promise<Result<T>> {
  try {
    const data = await api<T>(`/languages${path}`, { method, ...(json === undefined ? {} : { json }) });
    if (change) revalidatePath('/languages', 'layout');
    return { ok: true, data };
  } catch (e) {
    if (e instanceof ApiError) return { ok: false, error: e.message };
    throw e;
  }
}
const seg = encodeURIComponent;

export const savePolicyAction = async (body: LuPolicy) => call<LuPolicy>('PUT', '/policy', body);
export const saveLanguageAction = async (body: LuLanguageSave, isNew: boolean) =>
  isNew ? call<LuLanguage>('POST', '/list', body) : call<LuLanguage>('PUT', `/list/${seg(body.code)}`, body);
export const loadPreparedAction = async (code: string) =>
  call<LuImported>('POST', `/list/${seg(code)}/prepared`, {});
export const betaAction = async (code: string, on: boolean) =>
  call<{ ok: true }>('PUT', `/list/${seg(code)}/beta`, { on });
/** One step for everything of a language that is ready for it. */
export const wholeAction = async (code: string, step: 'submit' | 'check' | 'publish') =>
  call<LuDone>('POST', `/list/${seg(code)}/${step}`, {});
/** Without a version a new entry is made. */
export const saveEntryAction = async (body: LuEntrySave, version?: number) =>
  version
    ? call<LuEntry>(
        'PUT',
        `/entries/${seg(`${body.lang}:${body.kind}:${body.key}`)}?version=${version}`,
        body,
      )
    : call<LuEntry>('POST', '/entries', body);
export const removeEntryAction = async (id: string) => call<{ ok: true }>('DELETE', `/entries/${seg(id)}`);
export const submitAction = async (ids: string[]) => call<LuDone>('POST', '/submit', { ids });
export const checkAction = async (body: LuCheckBody) => call<LuDone>('POST', '/check', body);
export const publishAction = async (ids: string[]) => call<LuDone>('POST', '/publish', { ids });
export const takeOffAction = async (ids: string[]) => call<LuDone>('POST', '/take-off', { ids });
export const importAction = async (body: LuImportBody) =>
  call<LuImported>('POST', '/import', body, !body.dry);
export const checkVoiceAction = async (id: string, ok: boolean) =>
  call<LuEntry>('PATCH', `/audio/${seg(id)}`, { ok });
export const dropVoiceAction = async (id: string) => call<LuEntry>('DELETE', `/audio/${seg(id)}`);
export const answerLanguageReportAction = async (id: string, body: LuReportAnswer) =>
  call<{ ok: true }>('PATCH', `/reports/${seg(id)}`, body);
