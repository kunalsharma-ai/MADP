'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import { attempt } from '@/lib/attempt';

type Decision = 'approve' | 'reject' | 'needs_info' | 'reopen';

/** One decision on one panel question. `reopen` is Undo: the question goes back to the queue. */
export async function decide(
  id: string,
  decision: Decision,
  attributeKey?: string,
  valueMap?: Record<string, string>,
  notes?: string,
) {
  return attempt(async () => {
    await send(id, decision, attributeKey, valueMap, notes);
    revalidatePath('/mappings');
  });
}

/** Several approvals at once (bulk and "approve all 95%+"). Each is still its own audited decision. */
export async function decideMany(
  items: { id: string; decision: Decision; attributeKey?: string; valueMap?: Record<string, string> }[],
) {
  return attempt(async () => {
    const failed: { id: string; error: string }[] = [];
    let done = 0;
    for (const it of items.slice(0, 300)) {
      try {
        await send(it.id, it.decision, it.attributeKey, it.valueMap);
        done++;
      } catch (e) {
        failed.push({ id: it.id, error: (e as Error).message });
      }
    }
    revalidatePath('/mappings');
    return { done, failed };
  });
}

async function send(
  id: string,
  decision: Decision,
  attributeKey?: string,
  valueMap?: Record<string, string>,
  notes?: string,
) {
  const map = valueMap && Object.keys(valueMap).length ? valueMap : undefined;
  await api(`/mappings/${id}/decision`, {
    method: 'POST',
    json: {
      decision,
      ...(attributeKey && decision === 'approve' ? { attributeKey } : {}),
      ...(map && decision === 'approve' ? { valueMap: map } : {}),
      ...(notes ? { notes } : {}),
    },
  });
}

export async function createCommonQuestion(a: {
  key: string;
  label: string;
  category: string | null;
  valueType: string;
  sensitivity: string;
  description: string;
}) {
  return attempt(async () => {
    const row = await api<{ key: string }>('/mappings/attributes', { method: 'POST', json: a });
    revalidatePath('/mappings');
    return row;
  });
}

export async function assignTopic(topic: string, adminId: string | null) {
  return attempt(async () => {
    await api('/mappings/assignments', { method: 'PUT', json: { topic, adminId } });
    revalidatePath('/mappings');
  });
}
