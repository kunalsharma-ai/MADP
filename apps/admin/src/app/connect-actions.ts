'use server';

import { revalidatePath } from 'next/cache';
import type {
  ConnectCommunitySave,
  ConnectConnectionSave,
  ConnectPanelSave,
  ConnectPostCreate,
  ConnectPostUpdate,
  ConnectReportAction,
  ConnectRulesSave,
  ConnectSegmentSave,
} from '@madp/contracts';
import { api, ApiError } from '@/lib/api';

export type ConnectResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** One change to Connect through MADP's API, which checks the permission, the reason and the values. */
async function change<T extends object = object>(
  method: 'POST' | 'PUT' | 'PATCH',
  path: string,
  json: unknown,
): Promise<ConnectResult<T>> {
  try {
    const r = await api<T>(`/connect/${path}`, { method, json });
    revalidatePath('/connect');
    return { ...r, ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof ApiError ? e.message : 'Something went wrong' };
  }
}
const seg = encodeURIComponent;

export const saveConnectionAction = async (b: ConnectConnectionSave) =>
  change<{ problem: string | null }>('PUT', 'connection', b);
export const saveRulesAction = async (b: ConnectRulesSave) =>
  change<{ panels: Record<string, string | null> }>('PATCH', 'rules', b);
export const saveSegmentAction = async (key: string, b: ConnectSegmentSave) =>
  change('PUT', `segments/${seg(key)}`, b);
export const savePanelAction = async (panel: string, b: ConnectPanelSave) =>
  change<{ problem: string | null }>('PUT', `panels/${seg(panel)}`, b);
export const panelKeyAction = async (panel: string, reason: string) =>
  change<{ problem: string | null }>('POST', `panels/${seg(panel)}/key`, { reason });
export const autoAction = async (on: boolean, reason: string) => change('PUT', 'auto', { on, reason });
export const runAction = async (kind: 'dry_run' | 'provision', reason: string) =>
  change<{ id: string }>('POST', 'runs', { kind, reason });
export const retryAction = async (reason: string) => change<{ failed: number }>('POST', 'retry', { reason });
export const personAction = async (id: string, what: 'suspend' | 'restore', reason: string) =>
  change<{ state: string }>('POST', `people/${seg(id)}/${what === 'suspend' ? 'suspend' : 'restore'}`, {
    reason,
  });
export const createPostAction = async (b: ConnectPostCreate) =>
  change<{ postId: string }>('POST', 'posts', b);
export const updatePostAction = async (id: string, b: ConnectPostUpdate) =>
  change<{ postId: string }>('PATCH', `posts/${seg(id)}`, b);
export const addMediaAction = async (data: string) =>
  change<{ mediaId: string; url: string }>('POST', 'media', { data });
export const saveCommunityAction = async (id: string | null, b: ConnectCommunitySave) =>
  change<{ communityId: string }>(id ? 'PUT' : 'POST', id ? `communities/${seg(id)}` : 'communities', b);
export const reportAction = async (id: string, b: ConnectReportAction) =>
  change('POST', `reports/${seg(id)}/action`, b);
