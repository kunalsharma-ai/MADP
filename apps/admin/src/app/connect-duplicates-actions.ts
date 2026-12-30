'use server';

import { revalidatePath } from 'next/cache';
import type { ConnectDoorSave, ConnectMergeAccounts } from '@madp/contracts';
import { api, ApiError } from '@/lib/api';
import type { ConnectResult } from './connect-actions';

async function change<T extends object>(path: string, json: unknown): Promise<ConnectResult<T>> {
  try {
    const r = await api<T>(`/connect/duplicates${path}`, { method: 'POST', json });
    revalidatePath('/connect-duplicates');
    return { ok: true, ...r };
  } catch (e) {
    return { ok: false, error: e instanceof ApiError ? e.message : 'Something went wrong' };
  }
}

export const joinAccountsAction = async (b: ConnectMergeAccounts) =>
  change<{ separate: boolean }>('/merges', b);
export const undoJoinAction = async (id: string, reason: string) =>
  change<{ leftAsIs: number }>(`/merges/${encodeURIComponent(id)}/undo`, { reason });
export const pickPanelAction = async (b: ConnectDoorSave) => change<{ problem: string | null }>('/panels', b);
