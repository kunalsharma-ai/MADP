'use server';

import type { SentMailView, SentQuery, SentView } from '@madp/contracts';
import { api, ApiError } from '@/lib/api';

type Result<T> = { ok: true; data: T } | { ok: false; error: string };
async function run<T>(path: string, q: Record<string, string | undefined>): Promise<Result<T>> {
  try {
    const set = Object.entries(q).filter((x): x is [string, string] => Boolean(x[1]));
    return { ok: true, data: await api<T>(`${path}?${new URLSearchParams(set)}`) };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof ApiError ? e.message : 'MADP did not answer. Try again in a minute.',
    };
  }
}

/** What one member was sent. Read only when somebody presses Preview; MADP's API checks the rights and audits it. */
export async function loadSent(q: Partial<SentQuery>) {
  return run<SentView>('/sent-mails', q);
}
export async function openSentMail(key: string) {
  return run<SentMailView>('/sent-mails/open', { key });
}
