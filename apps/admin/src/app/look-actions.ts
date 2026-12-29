'use server';

import { cookies } from 'next/headers';
import { Look } from '@madp/contracts';
import { api } from '@/lib/api';
import { LOOK_COOKIE } from '@/lib/look';

/** Saves the admin's look on their account, and in this browser for the next first paint. */
export async function saveLookAction(input: Look): Promise<{ error?: string }> {
  const look = Look.parse(input);
  (await cookies()).set(LOOK_COOKIE, JSON.stringify(look), {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 400 * 24 * 60 * 60,
  });
  try {
    await api('/auth/look', { method: 'PUT', json: look });
    return {};
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function introSeenAction(): Promise<void> {
  // If this fails the intro only plays once more; nothing to tell the admin.
  await api('/auth/intro-seen', { method: 'POST' }).catch(() => undefined);
}
