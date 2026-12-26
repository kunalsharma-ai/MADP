'use server';

import { revalidatePath } from 'next/cache';
import type { Supply360Release } from '@madp/contracts';
import { api } from '@/lib/api';
import { attempt } from '@/lib/attempt';

export async function releaseMailsAction(body: Supply360Release) {
  return attempt(async () => {
    const r = await api<{ mailsReleased: number; mailsDropped: number }>('/supply360-projects/release', { method: 'POST', json: body });
    revalidatePath('/supply360', 'layout');
    return r;
  });
}
