'use server';

import { revalidatePath } from 'next/cache';
import type {
  ClAdmin,
  ClDraftSave,
  ClLive,
  ClPublish,
  CnItemChange,
  CnSourceAdd,
  CnStoryChange,
  CnStorySave,
  CnTried,
  CnTry,
  ConnectAttributeSave,
  ConnectBadgeSave,
  ConnectConnectionSave,
  ConnectGamesSave,
  ConnectJobSettingsSave,
  ConnectLiveSave,
  ConnectNotificationsSave,
  ConnectPanelSave,
  ConnectProfileSwitches,
  ConnectReportAction,
  ConnectRulesSave,
  ConnectSegmentSave,
  ConnectTitleDecision,
  CpCommentsPage,
  CpCommunitySave,
  CpMediaStart,
  CpPostChange,
  CpPostSave,
  CpReach,
  CpSettingsSave,
  CrLineSave,
} from '@madp/contracts';
import { api, ApiError } from '@/lib/api';

export type ConnectResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** One change to Connect through MADP's API, which checks the permission, the reason and the values. */
async function change<T extends object = object>(
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  json?: unknown,
): Promise<ConnectResult<T>> {
  try {
    const r = await api<T>(`/connect/${path}`, { method, json });
    revalidatePath('/connect', 'layout');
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
export const saveGamesAction = async (b: ConnectGamesSave) =>
  change<{ panels: Record<string, string | null> }>('PUT', 'games', b);
export const saveLiveAction = async (b: ConnectLiveSave) => change('PUT', 'live-now', b);
export const saveNotificationsAction = async (b: ConnectNotificationsSave) =>
  change('PUT', 'notifications', b);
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
export const reportAction = async (id: string, b: ConnectReportAction) =>
  change('POST', `reports/${seg(id)}/action`, b);
export const profileSwitchesAction = async (b: ConnectProfileSwitches) =>
  change('PATCH', 'profiles/switches', b);
export const saveAttributeAction = async (id: string, b: ConnectAttributeSave) =>
  change('PUT', `profiles/attributes/${seg(id)}`, b);
export const saveBadgeAction = async (id: string, b: ConnectBadgeSave) =>
  change('PUT', `profiles/badges/${seg(id)}`, b);
export const titleDecisionAction = async (id: string, b: ConnectTitleDecision) =>
  change('POST', `profiles/checks/${seg(id)}`, b);
export const jobSettingsAction = async (b: ConnectJobSettingsSave) => change('PATCH', 'jobs/settings', b);
export const jobAction = async (id: string, what: 'remove' | 'restore' | 'release', reason: string) =>
  change('POST', `jobs/${seg(id)}/${what}`, { reason });
export const jobFeatureAction = async (id: string, on: boolean, reason: string) =>
  change('POST', `jobs/${seg(id)}/feature`, { on, reason });
export const jobCompanyAction = async (id: string, on: boolean, reason: string) =>
  change('POST', `jobs/companies/${seg(id)}/verify`, { on, reason });

const POSTS = 'community-posts';
export const savePostAction = async (id: string | null, b: CpPostSave) =>
  change<{ postId: string }>(id ? 'PUT' : 'POST', `${POSTS}${id ? `/${seg(id)}` : ''}`, b);
export const changePostAction = async (id: string, b: CpPostChange) =>
  change('PATCH', `${POSTS}/${seg(id)}`, b);
export const deletePostsAction = async (ids: string[]) =>
  change<{ deleted: number }>('POST', `${POSTS}/delete`, { ids });
export const postReachAction = async (b: CpReach) => change<{ members: number }>('POST', `${POSTS}/reach`, b);
export const saveCommunityAction = async (id: string | null, b: CpCommunitySave) =>
  change(id ? 'PUT' : 'POST', `${POSTS}/communities${id ? `/${seg(id)}` : ''}`, b);
export const orderCommunitiesAction = async (ids: string[]) =>
  change('PUT', `${POSTS}/communities/order`, { ids });
export const deleteCommunityAction = async (id: string) =>
  change('DELETE', `${POSTS}/communities/${seg(id)}`);
export const postSettingsAction = async (b: CpSettingsSave) => change('PATCH', `${POSTS}/settings`, b);
export const startPostFileAction = async (b: CpMediaStart) =>
  change<{ mediaId: string; pieces: number }>('POST', `${POSTS}/media`, b);
export const finishPostFileAction = async (id: string) =>
  change<{ mediaId: string }>('POST', `${POSTS}/media/${seg(id)}/finish`);
export const removeCommentAction = async (id: string) => change('DELETE', `${POSTS}/comments/${seg(id)}`);

const NEWS = 'news';
export const saveNewsAction = async (id: string | null, b: CnStorySave) =>
  change(id ? 'PUT' : 'POST', `${NEWS}/own${id ? `/${seg(id)}` : ''}`, b);
export const changeNewsAction = async (id: string, b: CnStoryChange) =>
  change('PATCH', `${NEWS}/own/${seg(id)}`, b);
export const deleteNewsAction = async (id: string) => change('DELETE', `${NEWS}/own/${seg(id)}`);
export const readNewsAction = async () => change('POST', `${NEWS}/run`);
export const tryNewsFeedAction = async (b: CnTry) => change<CnTried>('POST', `${NEWS}/try`, b);
export const addNewsSourceAction = async (b: CnSourceAdd) => change('POST', `${NEWS}/sources`, b);
export const switchNewsSourceAction = async (id: string, on: boolean) =>
  change('PATCH', `${NEWS}/sources/${seg(id)}`, { on });
export const dropNewsSourceAction = async (id: string) => change('DELETE', `${NEWS}/sources/${seg(id)}`);
export const changeNewsItemAction = async (id: string, b: CnItemChange) =>
  change('PATCH', `${NEWS}/stories/${seg(id)}`, b);

const READY = 'ready-messages';
export const saveReadyAction = async (id: string | null, b: CrLineSave) =>
  change(id ? 'PUT' : 'POST', `${READY}${id ? `/${seg(id)}` : ''}`, b);
export const switchReadyAction = async (id: string, on: boolean) =>
  change('PATCH', `${READY}/${seg(id)}`, { on });
export const removeReadyAction = async (id: string) => change('DELETE', `${READY}/${seg(id)}`);

const LEGAL = 'legal';
export const saveLegalAction = async (b: ClDraftSave) => change<ClAdmin>('PUT', `${LEGAL}/draft`, b);
export const discardLegalAction = async () => change<ClAdmin>('DELETE', `${LEGAL}/draft`);
export const publishLegalAction = async (b: ClPublish) => change<ClAdmin>('POST', `${LEGAL}/publish`, b);
/** Reads one version only, when the admin looks at it. */
export async function legalVersionAction(no: number): Promise<ConnectResult<ClLive>> {
  try {
    return { ...(await api<ClLive>(`/connect/${LEGAL}/versions/${Number(no)}`)), ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof ApiError ? e.message : 'Something went wrong' };
  }
}

/** Reads only, when the admin opens the comments: each look is in the audit log. */
export async function postCommentsAction(
  id: string,
  before?: string,
): Promise<ConnectResult<CpCommentsPage>> {
  try {
    const q = before ? `?before=${seg(before)}` : '';
    return { ...(await api<CpCommentsPage>(`/connect/${POSTS}/${seg(id)}/comments${q}`)), ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof ApiError ? e.message : 'Something went wrong' };
  }
}
