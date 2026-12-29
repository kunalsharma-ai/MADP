'use server';

import { revalidatePath } from 'next/cache';
import type { ConnectAccessSave, ConnectExceptionEnd, ConnectExceptionSave } from '@madp/contracts';
import { api, ApiError } from '@/lib/api';
import type { ConnectResult } from './connect-actions';

/** One change to who may use SampConnect. MADP's API checks the right, the reason and the version. */
async function change<T extends object>(
  method: 'POST' | 'PUT',
  path: string,
  json: unknown,
): Promise<ConnectResult<T>> {
  try {
    const r = await api<T>(`/connect/access/${path}`, { method, json });
    revalidatePath('/connect-access');
    return { ...r, ok: true };
  } catch (e) {
    // somebody else was faster: show what is saved now
    if (e instanceof ApiError && e.status === 409) revalidatePath('/connect-access');
    return { ok: false, error: e instanceof ApiError ? e.message : 'Something went wrong' };
  }
}

export const saveAccessAction = async (b: ConnectAccessSave) => change('PUT', 'draft', b);
export const discardAccessAction = async (version: number) => change('POST', 'discard', { version });
export const applyAccessAction = async (version: number, reason: string, teens: boolean) =>
  change<{ problem: string | null }>('POST', 'apply', { version, reason, teens });
export const setMembersAction = async (b: ConnectExceptionSave) =>
  change<{ people: number; unknown: string[]; problem: string | null }>('POST', 'members', b);
export const endMembersAction = async (b: ConnectExceptionEnd) =>
  change<{ people: number; problem: string | null }>('POST', 'members/reset', b);
