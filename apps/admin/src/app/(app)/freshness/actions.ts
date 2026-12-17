'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import { attempt } from '@/lib/attempt';

export async function setGoal(panel: string, metric: 'health' | 'profiled' | 'fresh', target: number | null) {
  return attempt(async () => {
    await api('/profiles/freshness/goals', { method: 'PUT', json: { panel, metric, target } });
    revalidatePath('/freshness');
  });
}

/** "Ask again after N days" for one topic folder; null removes the rule. */
export async function setRule(panel: string, topic: string, maxAgeDays: number | null) {
  return attempt(async () => {
    await api('/profiles/freshness/rules', { method: 'PUT', json: { panel, topic, maxAgeDays } });
    revalidatePath('/freshness');
  });
}

/** A draft reminder automation. It sends nothing until it is approved in Lifecycle automations. */
export async function draftReminder(panel: string, days: number) {
  return attempt(async () => {
    const a = await api<{ id: string; note: string }>('/profiles/freshness/reminder-draft', {
      method: 'POST',
      json: { panel, days },
    });
    revalidatePath('/freshness');
    return a;
  });
}

export async function draftOffer(panel: string, topic: string | null, points: number, note: string) {
  return attempt(async () => {
    await api('/profiles/freshness/offers', { method: 'POST', json: { panel, topic, points, note } });
    revalidatePath('/freshness');
  });
}

export async function decideOffer(id: string, decision: 'approve' | 'reject') {
  return attempt(async () => {
    await api(`/profiles/freshness/offers/${id}/decision`, { method: 'POST', json: { decision } });
    revalidatePath('/freshness');
  });
}

export interface MemberHit {
  id: string;
  email: string | null;
  place: string;
  panels: string[];
}

/** Find members by panel member id, full e-mail or city for the member card (the directory's own search). */
export async function findMembers(q: string, panel: string) {
  return attempt(async () => {
    const r = await api<{
      items: {
        id: string;
        emailMasked: string | null;
        city: string | null;
        country: string | null;
        panels: string[];
      }[];
    }>(`/panellists?q=${encodeURIComponent(q)}&panel=${panel}&limit=8`);
    return r.items.map((i) => ({
      id: i.id,
      email: i.emailMasked,
      place: [i.city, i.country?.toUpperCase()].filter(Boolean).join(', '),
      panels: i.panels,
    })) as MemberHit[];
  });
}

export async function memberFreshness(personId: string, panel: string) {
  return attempt(async () =>
    api<{
      items: {
        sourceQuestionId: string;
        label: string;
        topic: string;
        answeredAt: string;
        ageDays: number;
        maxAgeDays: number;
        stale: boolean;
      }[];
      questionBank: number;
      hiddenHealth: boolean;
    }>(`/profiles/freshness/member/${personId}?panel=${panel}`),
  );
}
