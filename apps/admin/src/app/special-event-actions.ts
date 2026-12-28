'use server';

import { revalidatePath } from 'next/cache';
import type {
  ConsoleEvents,
  SpecialEventCreate,
  SpecialEventSave,
  SpecialEventSettingsSave,
  SpecialEventsView,
} from '@madp/contracts';
import { api, ApiError } from '@/lib/api';

type Result = { ok: true; data: SpecialEventsView } | { ok: false; error: string };
async function change(path: string, method: 'POST' | 'PUT' | 'DELETE', json?: unknown): Promise<Result> {
  try {
    const data = await api<SpecialEventsView>(`/special-events${path}`, { method, json });
    revalidatePath('/special-events');
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e instanceof ApiError ? e.message : 'Something went wrong' };
  }
}

export async function eventSettingsAction(body: SpecialEventSettingsSave) {
  return change('/settings', 'PUT', body);
}
export async function eventSaveAction(id: string, body: SpecialEventSave) {
  return change(`/${encodeURIComponent(id)}`, 'PUT', body);
}
export async function eventCreateAction(body: SpecialEventCreate) {
  return change('', 'POST', body);
}
export async function eventDeleteAction(id: string) {
  return change(`/${encodeURIComponent(id)}`, 'DELETE');
}
export async function eventSyncAction() {
  return change('/sync', 'POST', {});
}

/** The events the console itself shows. Null when they can't be read: the console then keeps its own look. */
export async function consoleEventsAction(): Promise<ConsoleEvents | null> {
  try {
    return await api<ConsoleEvents>('/special-events/console');
  } catch {
    return null;
  }
}
