'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import type { SessionUser } from '@madp/contracts';
import { api, apiPublic, SESSION_COOKIE } from '@/lib/api';
import { LOOK_COOKIE } from '@/lib/look';
import { attempt } from '@/lib/attempt';

const cookieOpts = {
  httpOnly: true,
  sameSite: 'strict' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  // The API decides when a session ends (Sessions & tokens: idle time and longest sign-in, or never). The cookie
  // only has to outlive that, so it is kept for the browser's maximum of 400 days.
  maxAge: 400 * 24 * 60 * 60,
};

/** After a full sign-in: the account's own look for this browser, and a short welcome on the first screen. */
async function arrive(user: SessionUser | undefined) {
  const jar = await cookies();
  if (user?.look) jar.set(LOOK_COOKIE, JSON.stringify(user.look), cookieOpts);
  else jar.delete(LOOK_COOKIE);
  // Read and cleared by the page (components/intro.tsx), so not httpOnly. It holds nothing.
  jar.set('madp_welcome', '1', { ...cookieOpts, httpOnly: false, maxAge: 120 });
}

export async function signIn(_: unknown, form: FormData): Promise<{ error?: string }> {
  const totp = String(form.get('totp') ?? '').trim();
  const r = await apiPublic<{ token?: string; mfaSetupRequired?: boolean; user?: SessionUser; message?: string }>('/auth/login', {
    email: String(form.get('email') ?? ''),
    password: String(form.get('password') ?? ''),
    ...(totp ? { totp } : {}),
  });
  if (!r.ok || !r.body.token)
    return {
      error:
        r.status === 429
          ? 'Too many attempts. Wait a minute and try again.'
          : 'Those details did not match. Check your e-mail, password and authenticator code.',
    };
  (await cookies()).set(SESSION_COOKIE, r.body.token, cookieOpts);
  if (!r.body.mfaSetupRequired) await arrive(r.body.user);
  redirect(r.body.mfaSetupRequired ? '/mfa' : '/');
}

export async function confirmMfa(_: unknown, form: FormData): Promise<{ error?: string }> {
  try {
    const r = await api<{ token: string; user: SessionUser }>('/auth/mfa/confirm', {
      method: 'POST',
      json: { code: String(form.get('code') ?? '').trim() },
    });
    (await cookies()).set(SESSION_COOKIE, r.token, cookieOpts);
    await arrive(r.user);
  } catch {
    return { error: 'That code did not work. Codes change every 30 seconds — try the current one.' };
  }
  redirect('/');
}

export async function signOut() {
  // End the server-side session too, so the token cannot be reused.
  await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
  (await cookies()).delete(SESSION_COOKIE);
  redirect('/login');
}

/** Returns the API's message on a refusal (a run already going: 409), since a thrown error is hidden in production. */
export async function runImport(panel: string, dryRun: boolean) {
  return attempt(async () => {
    const r = await api<{ status: string; jobId: string; error?: string; counts?: Record<string, unknown> }>(
      `/connectors/${encodeURIComponent(panel)}/import`,
      { method: 'POST', json: { dryRun, background: true } },
    );
    revalidatePath('/connectors');
    return r;
  });
}

/** One import job, read while the console waits for a background import to finish. */
export async function importJob(id: string) {
  return attempt(() =>
    api<{ status: string; error: string | null; counts: Record<string, unknown> | null }>(
      `/imports/${encodeURIComponent(id)}`,
    ),
  );
}

/** Refreshes the Connectors & sync page once a background import has finished. */
export async function refreshConnectors() {
  revalidatePath('/connectors');
}

export async function runSync(panel: string) {
  return attempt(async () => {
    const r = await api<{
      status: string;
      jobId: string | null;
      error?: string;
      counts?: Record<string, unknown>;
    }>(`/connectors/${encodeURIComponent(panel)}/sync`, { method: 'POST', json: {} });
    revalidatePath('/connectors');
    return r;
  });
}

export async function retryDeadLetters(panel: string) {
  return attempt(async () => {
    const r = await api<{ attempted: number; resolved: number; stillOpen: number }>(
      `/connectors/${encodeURIComponent(panel)}/dead-letters/retry`,
      { method: 'POST', json: {} },
    );
    revalidatePath('/connectors');
    return r;
  });
}

export async function decideIdentityMatch(id: string, decision: 'approve' | 'reject', reason?: string) {
  return attempt(async () => {
    const r = await api<{ status: string; personId?: string; answersMoved?: number }>(
      `/identity/candidates/${encodeURIComponent(id)}/decision`,
      { method: 'POST', json: { decision, ...(reason ? { reason } : {}) } },
    );
    revalidatePath('/identity');
    return r;
  });
}

export async function unlinkIdentity(identityId: string, reason: string, personId?: string) {
  return attempt(async () => {
    const r = await api<{ personId: string; fromPersonId: string; answersMoved: number }>(
      `/identity/source-identities/${encodeURIComponent(identityId)}/unlink`,
      { method: 'POST', json: { reason } },
    );
    revalidatePath('/identity');
    if (personId) revalidatePath(`/panellists/${personId}`);
    return r;
  });
}

// --- Engagement studio ----------------------------------------------------------------------------------------

export async function createTemplateAction(panel: string, key: string, name: string, kind: string) {
  return attempt(async () => {
    await api('/communications/templates', { method: 'POST', json: { panel, key, name, kind } });
    revalidatePath('/communications');
  });
}

/** A campaign mailer becomes a draft studio version, in the mailer's own panel. The API checks that brand's grants. */
export async function mailerToStudioAction(pack: string, id: string, panel: string, subject: number) {
  return attempt(async () => {
    const r = await api<{
      created: boolean;
      version: { version: number; problems: string[] };
      added: string[];
    }>(`/communications/mailers/${encodeURIComponent(pack)}/${encodeURIComponent(id)}/studio`, {
      method: 'POST',
      json: { subject },
      headers: { 'x-madp-brand': panel },
    });
    revalidatePath('/communications');
    return r.created
      ? `Studio template created, draft version ${r.version.version}`
      : `Draft version ${r.version.version} added`;
  });
}

export async function addTemplateVersion(
  templateId: string,
  subject: string,
  bodyHtml: string,
  bodyText: string,
) {
  return attempt(async () => {
    const r = await api<{ id: string; problems: string[] }>(
      `/communications/templates/${encodeURIComponent(templateId)}/versions`,
      { method: 'POST', json: { subject, bodyHtml, bodyText } },
    );
    revalidatePath('/communications');
    return r;
  });
}

export async function versionAction(versionId: string, action: 'submit' | 'approve' | 'reject') {
  return attempt(async () => {
    const id = encodeURIComponent(versionId);
    if (action === 'submit')
      await api(`/communications/template-versions/${id}/submit`, { method: 'POST', json: {} });
    else
      await api(`/communications/template-versions/${id}/review`, {
        method: 'POST',
        json: { decision: action },
      });
    revalidatePath('/communications');
  });
}

export async function createCampaignAction(
  name: string,
  templateVersionId: string,
  audience: { categories?: string[] } = {},
) {
  return attempt(async () => {
    await api('/communications/campaigns', { method: 'POST', json: { name, templateVersionId, audience } });
    revalidatePath('/communications');
  });
}

export async function campaignAction(
  id: string,
  action: 'approve' | 'pause' | 'resume' | 'archive' | 'dry_run',
) {
  return attempt(async () => {
    const cid = encodeURIComponent(id);
    const r =
      action === 'dry_run'
        ? await api<Record<string, unknown>>(`/communications/campaigns/${cid}/run`, {
            method: 'POST',
            json: { dryRun: true },
          })
        : await api<Record<string, unknown>>(`/communications/campaigns/${cid}/decision`, {
            method: 'POST',
            json: { decision: action },
          });
    revalidatePath('/communications');
    return r;
  });
}

export async function createCelebrationAction(
  panel: string,
  name: string,
  observance: string,
  onDate: string,
  countries: string[],
) {
  return attempt(async () => {
    await api('/communications/calendar', {
      method: 'POST',
      json: { panel, name, observance, onDate, countries },
    });
    revalidatePath('/communications/automations');
  });
}

export async function reviewCelebrationAction(id: string, decision: 'approve' | 'reject') {
  return attempt(async () => {
    await api(`/communications/calendar/${encodeURIComponent(id)}/review`, {
      method: 'POST',
      json: { decision },
    });
    revalidatePath('/communications/automations');
  });
}

export async function createAutomationAction(body: Record<string, unknown>) {
  return attempt(async () => {
    await api('/communications/automations', { method: 'POST', json: body });
    revalidatePath('/communications/automations');
  });
}

export async function automationVersionAction(
  versionId: string,
  action: 'submit' | 'approve' | 'reject' | 'restore',
) {
  return attempt(async () => {
    const id = encodeURIComponent(versionId);
    if (action === 'submit')
      await api(`/communications/automation-versions/${id}/submit`, { method: 'POST', json: {} });
    else if (action === 'restore')
      await api(`/communications/automation-versions/${id}/restore`, { method: 'POST', json: {} });
    else
      await api(`/communications/automation-versions/${id}/review`, {
        method: 'POST',
        json: { decision: action },
      });
    revalidatePath('/communications/automations');
  });
}

export async function automationAction(
  id: string,
  action: 'pause' | 'resume' | 'archive' | 'dry_run',
  asOf?: string,
) {
  return attempt(async () => {
    const aid = encodeURIComponent(id);
    const r =
      action === 'dry_run'
        ? await api<{ planned: number; due: number }>(`/communications/automations/${aid}/run`, {
            method: 'POST',
            json: { dryRun: true, ...(asOf ? { asOf } : {}) },
          })
        : await api(`/communications/automations/${aid}/decision`, {
            method: 'POST',
            json: { decision: action },
          });
    revalidatePath('/communications/automations');
    return action === 'dry_run'
      ? `Dry run: ${(r as { planned: number }).planned} of ${(r as { due: number }).due} due would get it`
      : r;
  });
}

export async function approveSurveyAction(panel: string, surveySlug: string, note: string) {
  return attempt(async () => {
    const r = await api<{ completes: number; points: number }>(
      `/loyalty/${encodeURIComponent(panel)}/survey-approvals`,
      {
        method: 'POST',
        json: { surveySlug, note },
      },
    );
    revalidatePath('/loyalty');
    return `Approved ${r.completes} completes (${r.points} points)`;
  });
}

export async function loyaltyAction(panel: string, action: 'sync' | 'reconcile' | 'repair') {
  return attempt(async () => {
    const p = encodeURIComponent(panel);
    if (action === 'sync') {
      const r = await api<{ status: string; linesWritten: number }>(`/loyalty/${p}/sync`, {
        method: 'POST',
        json: {},
      });
      revalidatePath('/loyalty');
      return r.status === 'succeeded'
        ? `Mirror updated: ${r.linesWritten} new ledger lines`
        : `Not available: ${r.status}`;
    }
    const r = await api<{
      matches: boolean;
      missing: number;
      different: number;
      onlyInMadp: number;
      unmatched: number;
    }>(`/loyalty/${p}/reconcile`, { method: 'POST', json: { repair: action === 'repair' } });
    revalidatePath('/loyalty');
    return r.matches
      ? `Matches the panel${r.unmatched ? ` (${r.unmatched} rows of members MADP does not know)` : ''}`
      : `Differences: ${r.missing} missing, ${r.different} different, ${r.onlyInMadp} only in MADP`;
  });
}

export async function createServiceClientAction(input: {
  name: string;
  scopes: string[];
  panels: string[];
  rateLimitPerMinute: number;
}) {
  return attempt(async () => {
    const r = await api<{ clientId: string; secret: string }>('/service-clients', {
      method: 'POST',
      json: input,
    });
    revalidatePath('/supply360');
    return { clientId: r.clientId, secret: r.secret };
  });
}

export async function setServiceClientDeliveryAction(id: string, input: { send: boolean; callbackUrl: string | null }) {
  return attempt(async () => {
    await api(`/service-clients/${encodeURIComponent(id)}/delivery`, { method: 'PUT', json: input });
    revalidatePath('/supply360');
    return input.send ? 'Saved. Supply360 may now hand over invites.' : 'Saved. Supply360 may not send invites.';
  });
}

export async function revokeServiceClientAction(id: string) {
  return attempt(async () => {
    await api(`/service-clients/${encodeURIComponent(id)}/revoke`, { method: 'POST', json: {} });
    revalidatePath('/supply360');
    return 'Client revoked. Its requests are refused from now on.';
  });
}

export async function recordPreferenceAction(
  personId: string,
  input: { panel: string; channel: string; status: string; source: string; reason: string },
) {
  return attempt(async () => {
    await api(`/consent/persons/${encodeURIComponent(personId)}/preferences`, { method: 'POST', json: input });
    revalidatePath('/consent');
    return input.status === 'opted_out'
      ? 'Opt-out recorded. MADP will not contact this member on that channel.'
      : 'Opt-out lifted.';
  });
}

export async function createPrivacyRequestAction(input: {
  personId: string;
  kind: string;
  reference: string;
  jurisdiction?: string;
  dueInDays: number;
}) {
  return attempt(async () => {
    await api('/privacy/requests', { method: 'POST', json: input });
    revalidatePath('/privacy');
    return 'Request logged. A second person must verify and carry it out.';
  });
}

export async function privacyStepAction(
  id: string,
  step: 'verify' | 'execute' | 'reject' | 'complete',
  note: string,
) {
  return attempt(async () => {
    const r = await api<{ status: string }>(`/privacy/requests/${encodeURIComponent(id)}/${step}`, {
      method: 'POST',
      json: { note },
    });
    revalidatePath('/privacy');
    return `Request is now ${r.status.replace('_', ' ')}`;
  });
}

export async function purgeRetentionAction(key: string) {
  return attempt(async () => {
    const r = await api<{ removed: number }>(`/privacy/retention/${encodeURIComponent(key)}/purge`, {
      method: 'POST',
      json: {},
    });
    revalidatePath('/privacy');
    return `${r.removed} rows removed`;
  });
}

export async function refreshInsightsAction() {
  return attempt(async () => {
    const r = await api<{ raised: number; updated: number; resolved: number }>('/insights/refresh', {
      method: 'POST',
      json: {},
    });
    revalidatePath('/insights');
    return `Checked again: ${r.raised} new, ${r.updated} still open, ${r.resolved} solved`;
  });
}

export async function decideInsightAction(id: string, decision: 'accepted' | 'dismissed', note: string) {
  return attempt(async () => {
    await api(`/insights/${encodeURIComponent(id)}/decision`, { method: 'POST', json: { decision, note } });
    revalidatePath('/insights');
    return decision === 'accepted' ? 'Marked as being handled.' : 'Hidden for at least 7 days.';
  });
}

/** Drafts a panel's three win-back mailers (30, 60 and 90 days quiet) for review on Messages. */
export async function draftWinBackAction(panel: string) {
  return attempt(async () => {
    const r = await api<{ panel: string; created: string[] }>('/communications/automations/win-back/drafts', {
      method: 'POST',
      json: { panel },
    });
    revalidatePath('/communications/automations');
    revalidatePath('/communications');
    return r;
  });
}

/** Sets up a panel's win-back journey from its approved mailers and sends it to a second admin for approval. */
export async function startWinBackAction(panel: string) {
  return attempt(async () => {
    await api('/communications/automations/win-back', { method: 'POST', json: { panel } });
    revalidatePath('/communications/automations');
    return null;
  });
}

/** Sets up a panel's ready-made welcome journey (day 1, 3 and 7) and sends it to a second admin for approval. */
export async function startWelcomeJourneyAction(panel: string) {
  return attempt(async () => {
    await api('/communications/automations/welcome-journey', { method: 'POST', json: { panel } });
    revalidatePath('/communications/automations');
    return null;
  });
}
