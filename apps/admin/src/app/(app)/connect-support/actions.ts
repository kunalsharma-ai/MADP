'use server';

import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';

type Result = { ok: true } | { ok: false; error: string };
const fail = (e: unknown) => ({
  ok: false as const,
  error: e instanceof ApiError ? e.message : 'Something went wrong',
});
const path = (id: string, rest = '') => `/connect/support/${encodeURIComponent(id)}${rest}`;

/** The member sees the answer under the team's name. MADP's API checks support.reply and audits it without the text. */
export async function supportReplyAction(
  id: string,
  text: string,
  close: boolean,
  clientId: string,
): Promise<Result> {
  try {
    await api(path(id, '/reply'), { method: 'POST', json: { text, close, clientId } });
    revalidatePath('/connect-support');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function supportStateAction(id: string, state: 'open' | 'closed'): Promise<Result> {
  try {
    await api(path(id), { method: 'PATCH', json: { state } });
    revalidatePath('/connect-support');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
