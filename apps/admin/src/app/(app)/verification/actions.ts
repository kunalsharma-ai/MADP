'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import { attempt } from '@/lib/attempt';
import type { MemberRow, TrustCard } from './model';

const done = () => revalidatePath('/verification');

export async function setQualityGoal(panel: string, metric: string, target: number | null) {
  return attempt(async () => {
    await api('/verification/goals', { method: 'PUT', json: { panel, metric, target } });
    done();
  });
}

export async function draftQualityRule(panel: string, check: string, points: number, note: string) {
  return attempt(async () => {
    await api('/verification/rules', { method: 'POST', json: { panel, check, points, note } });
    done();
  });
}

export async function decideQualityRule(id: string, decision: 'approve' | 'reject') {
  return attempt(async () => {
    await api(`/verification/rules/${id}/decision`, { method: 'POST', json: { decision } });
    done();
  });
}

export async function previewFix(panel: string) {
  return attempt(() =>
    api<{ affected: number; sample: { sourceMember: string; country: string; timezone: string }[] }>(
      '/verification/fixes/preview',
      { method: 'POST', json: { panel, kind: 'timezone_from_country' } },
    ),
  );
}

export async function draftFix(panel: string) {
  return attempt(async () => {
    await api('/verification/fixes', { method: 'POST', json: { panel, kind: 'timezone_from_country' } });
    done();
  });
}

export async function decideFix(id: string, decision: 'approve' | 'reject') {
  return attempt(async () => {
    const r = await api<{ applied: number | null }>(`/verification/fixes/${id}/decision`, {
      method: 'POST',
      json: { decision },
    });
    done();
    return r;
  });
}

/** A "please check your details" automation draft. Sends nothing until it is approved. */
export async function draftQualityReminder(panel: string) {
  return attempt(async () => {
    const a = await api<{ id: string; note: string }>('/verification/reminder-draft', { method: 'POST', json: { panel } });
    done();
    return a;
  });
}

export async function loadMembers(panel: string, light: string | null, check: string | null) {
  const q = new URLSearchParams({ panel, limit: '100' });
  if (light) q.set('light', light);
  if (check) q.set('check', check);
  return attempt(() => api<{ items: MemberRow[] }>(`/verification/members?${q}`));
}

export async function loadTrustCard(personId: string, panel: string) {
  return attempt(() => api<TrustCard>(`/verification/member/${personId}?panel=${panel}`));
}

export async function loadDuplicates(panel: string) {
  return attempt(() =>
    api<{
      groups: {
        group: number;
        members: { personId: string; sourceMember: string; qualityScore: number | null; inReview: boolean }[];
      }[];
    }>(`/verification/duplicates?panel=${panel}`),
  );
}

export async function recordEvidence(input: {
  personId: string;
  panel: string;
  claim: string;
  method: string;
  reference: string;
  expiresOn?: string;
}) {
  return attempt(async () => {
    await api('/verification/evidence', { method: 'POST', json: input });
    done();
  });
}

export async function decideEvidence(id: string, step: 'verified' | 'rejected' | 'revoke', note: string) {
  return attempt(async () => {
    const path = step === 'revoke' ? 'revoke' : 'decision';
    const json = step === 'revoke' ? { note } : { decision: step, note };
    await api(`/verification/evidence/${encodeURIComponent(id)}/${path}`, { method: 'POST', json });
    done();
  });
}
