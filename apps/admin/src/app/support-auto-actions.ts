'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import { attempt } from '@/lib/attempt';

const ALLOWED = /^\/support\/(desk|config)\/[A-Za-z0-9/_\-.?=&%:]+$/;

/**
 * One call to the automated support API (desk or settings) from a console screen. The API checks the admin's
 * permissions, validates the body and audits the change; this only refuses paths outside the support API.
 */
export async function supportCall<T = unknown>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  json?: unknown,
) {
  return attempt(async () => {
    if (!ALLOWED.test(path) || path.includes('..')) throw new Error('Not a support route');
    const r = await api<T>(path, { method, ...(json !== undefined ? { json } : {}) });
    if (method !== 'GET') revalidatePath('/auto-support', 'layout');
    return r;
  });
}
