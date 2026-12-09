'use server';

import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (e: unknown) => ({
  ok: false as const,
  error: e instanceof ApiError ? e.message : 'Something went wrong',
});
const path = (id: string, rest = '') => `/panel/chat/threads/${encodeURIComponent(id)}${rest}`;

/**
 * Answer a member in the team chat. MADP's API checks support.reply, refuses leftover {placeholders} and audits it
 * (without the text). The panel e-mails the member only when its own email_chat_reply switch is on.
 */
export async function chatReplyAction(
  id: string,
  message: string,
  close: boolean,
  clientId: string,
): Promise<Result<{ status: string; emailSent: boolean }>> {
  try {
    const r = await api<{ status: string; emailSent: boolean }>(path(id, '/reply'), {
      method: 'POST',
      json: { message, close, clientId },
    });
    revalidatePath('/team-chat');
    return { ok: true, status: r.status, emailSent: Boolean(r.emailSent) };
  } catch (e) {
    return fail(e);
  }
}

export async function chatStatusAction(id: string, status: 'open' | 'waiting' | 'closed'): Promise<Result> {
  try {
    await api(path(id, '/status'), { method: 'POST', json: { status } });
    revalidatePath('/team-chat');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function chatReadAction(id: string): Promise<Result> {
  try {
    await api(path(id, '/read'), { method: 'POST' });
    revalidatePath('/team-chat');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function chatAssignAction(id: string, assignedTo: string): Promise<Result> {
  try {
    await api(path(id), { method: 'PUT', json: { assignedTo } });
    revalidatePath('/team-chat');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
