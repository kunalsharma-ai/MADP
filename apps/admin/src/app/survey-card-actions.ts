'use server';

import { revalidatePath } from 'next/cache';
import type { Supply360Choose, Supply360PanelSettings, Supply360PointsDecision } from '@madp/contracts';
import { api } from '@/lib/api';
import { attempt } from '@/lib/attempt';

const run = <T,>(method: 'PUT' | 'POST', path: string, body: unknown) =>
  attempt(async () => {
    const r = await api<T>(`/supply360-projects/${path}`, { method, json: body });
    revalidatePath('/supply360', 'layout');
    return r;
  });

export async function saveSurveyCardAction(body: Supply360PanelSettings) {
  return run<{ mailsHeld: number; mailsReleased: number }>('PUT', 'panel', body);
}

export async function chooseMembersAction(body: Omit<Supply360Choose, 'members'> & { members?: string[] }) {
  return run<{ changed: number; mailsHeld: number; mailsReleased: number }>('POST', 'choose', body);
}

export async function decidePointsAction(body: Supply360PointsDecision) {
  return run<{ decided: number; skipped: number; points: number }>('POST', 'points', body);
}
