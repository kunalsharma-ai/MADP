'use server';

import { revalidatePath } from 'next/cache';
import type { ConnectBroadcastReach } from '@madp/contracts';
import { unstable_rethrow } from 'next/navigation';
import { api, ApiError } from '@/lib/api';

type Result = { ok: true } | { ok: false; error: string };
const fail = (e: unknown) => ({
  ok: false as const,
  error: e instanceof ApiError ? e.message : 'Something went wrong',
});
const path = (id: string, rest = '') => `/connect/support/${encodeURIComponent(id)}${rest}`;

async function change(to: string, method: string, json?: object): Promise<Result> {
  try {
    await api(to, { method, ...(json ? { json } : {}) });
    revalidatePath('/connect-support', 'layout');
    return { ok: true };
  } catch (e) {
    unstable_rethrow(e);
    return fail(e);
  }
}

/** The member sees the answer under the team's name. MADP's API checks support.reply and audits it without the text. */
export async function supportReplyAction(
  id: string,
  text: string,
  close: boolean,
  clientId: string,
  fileId?: string,
): Promise<Result> {
  return change(path(id, '/reply'), 'POST', { text, close, clientId, ...(fileId ? { fileId } : {}) });
}

export async function supportStateAction(id: string, state: 'open' | 'closed'): Promise<Result> {
  return change(path(id), 'PATCH', { state });
}
/** Gives the chat to an admin who may answer on its panel, or to nobody. */
export async function supportAssignAction(id: string, assignedTo: string | null): Promise<Result> {
  return change(path(id), 'PATCH', { assignedTo });
}
export async function supportReactAction(id: string, message: string, emoji: string | null): Promise<Result> {
  return change(path(id, `/messages/${encodeURIComponent(message)}/reaction`), 'PUT', { emoji });
}
export async function supportVoteAction(id: string, message: string, options: number[]): Promise<Result> {
  return change(path(id, `/messages/${encodeURIComponent(message)}/vote`), 'PUT', { options });
}

/** For the number in the menu. Null when SampConnect does not answer: the menu then shows nothing. */
export async function supportCountAction(): Promise<{ waiting: number; late: number } | null> {
  try {
    return await api('/connect/support/count');
  } catch (e) {
    unstable_rethrow(e);
    return null;
  }
}

// ---- to everybody ----
export async function broadcastReachAction(
  panels: string[],
): Promise<{ ok: true; reach: ConnectBroadcastReach } | { ok: false; error: string }> {
  try {
    const reach = await api<ConnectBroadcastReach>('/connect/broadcasts/audience', {
      method: 'POST',
      json: { panels },
    });
    return { ok: true, reach };
  } catch (e) {
    unstable_rethrow(e);
    return fail(e);
  }
}
export async function broadcastSendAction(body: {
  clientId: string;
  panels: string[];
  text: string;
  fileId?: string;
  link?: { url: string; label?: string };
}): Promise<Result> {
  return change('/connect/broadcasts', 'POST', body);
}
export async function broadcastTakeBackAction(id: string): Promise<Result> {
  return change(`/connect/broadcasts/${encodeURIComponent(id)}/take-back`, 'POST');
}
