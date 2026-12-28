'use server';

import { revalidatePath } from 'next/cache';
import type { ProfilePromptSave } from '@madp/contracts';
import { api, ApiError } from '@/lib/api';
import type { MemberMail } from '@/lib/member-mail';

/** Server actions for the members, question bank and profiles screens. Errors come back as text for a toast. */
type Result<T> = { ok: true; data: T } | { ok: false; error: string };
async function run<T>(fn: () => Promise<T>, path?: string): Promise<Result<T>> {
  try {
    const data = await fn();
    if (path) revalidatePath(path);
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e instanceof ApiError ? e.message : 'Something went wrong' };
  }
}
const id = (s: string) => encodeURIComponent(s);
/** Names the panel for a screen that shows several at once; without it the brand switcher decides. */
const onBrand = (brand?: string) => (brand ? { headers: { 'x-madp-brand': brand } } : {});

export async function memberEditAction(member: string, patch: Record<string, string>, reason: string) {
  return run(
    () => api(`/panel/members/${id(member)}`, { method: 'PUT', json: { ...patch, reason } }),
    `/members/${member}`,
  );
}
/** E-mail, phone, date of birth or address on the member's request (contract 1.9.0), with a reason and ticket. */
export async function memberContactAction(
  member: string,
  fields: {
    email?: string;
    phone?: string;
    dob?: string;
    address?: Record<string, string>;
    ticketNo?: string;
  },
  reason: string,
) {
  return run(
    () =>
      api<{ changed: string[] }>(`/panel/members/${id(member)}/contact`, {
        method: 'PUT',
        json: { ...fields, reason },
      }),
    `/members/${member}`,
  );
}
export async function memberStatusAction(member: string, action: string, reason: string) {
  return run(
    () => api<{ memberMail?: MemberMail }>(`/panel/members/${id(member)}/status`, { method: 'POST', json: { action, reason } }),
    `/members/${member}`,
  );
}
/** Delete (soft, restorable for 30 days from the Archive), restore, or permanent delete of a member. */
export async function memberDeleteAction(
  member: string,
  step: 'delete' | 'undelete' | 'purge',
  reason: string,
  brand?: string,
) {
  const r = await run(() =>
    api<{ before: Record<string, unknown>; after: Record<string, unknown>; memberMail?: MemberMail }>(
      `/panel/members/${id(member)}/${step}`,
      { method: 'POST', json: { reason }, ...onBrand(brand) },
    ),
  );
  if (r.ok) {
    revalidatePath('/members/archive');
    revalidatePath('/members/duplicates');
    revalidatePath('/audience/duplicates');
    revalidatePath('/members');
    if (step !== 'purge') revalidatePath(`/members/${member}`);
  }
  return r;
}
/** Delete (soft), restore (30 days) or permanently delete console content: audiences, surveys, help articles... */
export async function trashAction(
  kind: string,
  itemId: string,
  step: 'delete' | 'restore' | 'purge',
  reason: string,
) {
  const r = await run(() =>
    api<{ before: Record<string, unknown>; after: Record<string, unknown>; label: string | null }>(
      `/panel/trash/${id(kind)}/${id(itemId)}/${step}`,
      { method: 'POST', json: { reason } },
    ),
  );
  if (r.ok)
    for (const p of [
      '/members/archive',
      '/segments',
      '/surveys',
      '/messages',
      '/help',
      '/rewards',
      '/engagement',
    ])
      revalidatePath(p);
  return r;
}
export async function memberSegmentAction(member: string, category: string, reason: string) {
  return run(
    () => api(`/panel/members/${id(member)}/segment`, { method: 'POST', json: { category, reason } }),
    `/members/${member}`,
  );
}
export async function memberUnmaskAction(member: string, fields: string[], reason: string) {
  return run(() =>
    api<{ fields: string[]; values: Record<string, unknown> }>(`/panel/members/${id(member)}/unmask`, {
      method: 'POST',
      json: { fields, reason },
    }),
  );
}
export type MemberAlerts = {
  notifications?: Partial<
    Record<
      | 'email'
      | 'push'
      | 'whatsapp'
      | 'weeklySummary'
      | 'expiryReminders'
      | 'newSurvey'
      | 'lifecycle'
      | 'birthday',
      boolean
    >
  > & {
    quietHours?: { enabled?: boolean; start?: string; end?: string };
  };
  survey?: { invitesPerWeek?: number | null };
};
export async function memberAlertsAction(member: string, alerts: MemberAlerts, reason: string) {
  return run(
    () => api(`/panel/members/${id(member)}/alerts`, { method: 'PUT', json: { ...alerts, reason } }),
    `/members/${member}`,
  );
}
export async function memberPayoutClearAction(member: string, reason: string) {
  return run(
    () =>
      api<{ cleared: boolean; was: string | null }>(`/panel/members/${id(member)}/payout/clear`, {
        method: 'POST',
        json: { reason },
      }),
    `/members/${member}`,
  );
}
export type MemberEmailResult = {
  sent: boolean;
  switch: string;
  wouldSend: { template: string; to: string; brand: string; subject: string };
};
export async function memberEmailAction(
  member: string,
  kind: 'reset-password' | 'resend-welcome',
  reason: string,
) {
  return run(() =>
    api<MemberEmailResult>(`/panel/members/${id(member)}/${kind}`, { method: 'POST', json: { reason } }),
  );
}
export type LoginAsResult = {
  sessionId: string;
  url: string;
  redeemBy: string;
  expiresAt: string;
  refused: string[];
};
export async function memberLoginAsAction(member: string, reason: string) {
  return run(() =>
    api<LoginAsResult>(`/panel/members/${id(member)}/login-as`, { method: 'POST', json: { reason } }),
  );
}
export type AdminSessionRow = {
  id: string;
  actor: string;
  reason: string;
  issuedAt: string;
  usedAt: string | null;
  expiresAt: string;
  endedAt: string | null;
  state: 'waiting' | 'open' | 'unused' | 'expired' | 'ended';
};
export async function memberAdminSessionsAction(member: string) {
  return run(() => api<{ items: AdminSessionRow[] }>(`/panel/members/${id(member)}/admin-sessions`));
}
export async function memberEndSessionAction(member: string, session: string) {
  return run(() =>
    api(`/panel/members/${id(member)}/admin-sessions/${id(session)}/end`, { method: 'POST', json: {} }),
  );
}
export type MergeReport = {
  dryRun: boolean;
  keep: { id: string; name: string; email: string | null; status: string };
  duplicate: { id: string; name: string; email: string | null; status: string };
  blockers: { code: string; message: string }[];
  warnings: string[];
  collections: Record<string, { move: number; stay: number }>;
  referrals: number;
  points: Record<string, { earned?: number; available?: number; pending?: number } | undefined>;
  mergeId?: string;
  moved?: Record<string, number>;
  /** After a real merge: whether the "your accounts are merged" mail to the member was queued. */
  memberMail?: MemberMail;
};
/** Dry run or merge of one pair. The screen calls refreshDuplicates when it is done, once per run. */
export async function mergeAction(
  keep: string,
  duplicate: string,
  apply: boolean,
  reason?: string,
  brand?: string,
) {
  return run(() =>
    api<MergeReport>('/panel/duplicates/merge', {
      method: 'POST',
      json: { keep, duplicate, apply, ...(reason ? { reason } : {}) },
      ...onBrand(brand),
    }),
  );
}
export async function refreshDuplicates() {
  revalidatePath('/members/duplicates');
  revalidatePath('/audience/duplicates');
}
export async function mergeUndoAction(mergeId: string, reason: string, brand?: string) {
  const r = await run(() =>
    api(`/panel/duplicates/merges/${id(mergeId)}/undo`, {
      method: 'POST',
      json: { reason },
      ...onBrand(brand),
    }),
  );
  if (r.ok) await refreshDuplicates();
  return r;
}
export async function archiveRunAction(dryRun: boolean, reason?: string) {
  return run(
    () =>
      api<{ dryRun: boolean; months: number; checked: number; archived: number; activityUpdated: number }>(
        '/panel/members/archive-run',
        { method: 'POST', json: { dryRun, ...(reason ? { reason } : {}) } },
      ),
    dryRun ? undefined : '/members',
  );
}
export async function restoreAction(ids: string[], reason: string) {
  const r = await run(
    () =>
      api<{ asked: number; restored: number }>('/panel/members/restore', {
        method: 'POST',
        json: { ids, reason },
      }),
    '/members',
  );
  if (r.ok) revalidatePath('/members/archive');
  return r;
}

export async function questionSaveAction(name: string, patch: Record<string, unknown>, isNew: boolean) {
  return run(
    () =>
      isNew
        ? api('/panel/questions', { method: 'POST', json: { name, ...patch } })
        : api(`/panel/questions/${id(name)}`, { method: 'PUT', json: patch }),
    `/question-bank/${name}`,
  );
}
export async function optionsSaveAction(name: string, options: Record<string, unknown>[], reason?: string) {
  return run(
    () =>
      api<{ added: number; retired: number }>(`/panel/questions/${id(name)}/options`, {
        method: 'PUT',
        json: { options, ...(reason ? { reason } : {}) },
      }),
    `/question-bank/${name}`,
  );
}
export async function importAction(file: unknown, write: boolean) {
  return run(
    () =>
      api<Record<string, unknown>>(`/panel/qb/import?dryRun=${write ? 0 : 1}`, {
        method: 'POST',
        json: file,
      }),
    write ? '/question-bank' : undefined,
  );
}
/** The same import from an Excel workbook, sent as base64; MADP reads it and the panel gets the same JSON. */
export async function importXlsxAction(base64: string, write: boolean) {
  return run(
    () =>
      api<Record<string, unknown>>(`/panel/qb/import/xlsx?dryRun=${write ? 0 : 1}`, {
        method: 'POST',
        json: { file: base64 },
      }),
    write ? '/question-bank' : undefined,
  );
}
/** A new profile (contract 1.10.0): the panel creates it switched off and empty; questions go in via the builder. */
export async function profileCreateAction(body: {
  category: string;
  slug: string;
  name: string;
  points?: number | null;
  estimatedMinutes?: number | null;
  reason: string;
}) {
  return run(
    () =>
      api<{ id: string; after: Record<string, unknown> }>('/panel/profiles', { method: 'POST', json: body }),
    '/profiles',
  );
}
/** One answer at a time (contract 1.10.0), for lists too long to send whole. Each needs a reason. */
export async function optionAddAction(
  name: string,
  option: { value: string; label: string; parentValue?: string[]; isExclusive?: boolean },
  reason: string,
) {
  return run(
    () =>
      api<{ id: string; restored?: boolean }>(`/panel/questions/${id(name)}/options`, {
        method: 'POST',
        json: { ...option, reason },
      }),
    `/question-bank/${name}`,
  );
}
export async function optionChangeAction(
  name: string,
  option: string,
  patch: { label?: string; parentValue?: string[]; isExclusive?: boolean },
  reason: string,
) {
  return run(
    () =>
      api<{ before: Record<string, unknown>; after: Record<string, unknown> }>(
        `/panel/questions/${id(name)}/options/${id(option)}`,
        { method: 'PUT', json: { ...patch, reason } },
      ),
    `/question-bank/${name}`,
  );
}
export async function optionRetireAction(name: string, option: string, reason: string) {
  return run(
    () =>
      api(`/panel/questions/${id(name)}/options/${id(option)}/retire`, { method: 'POST', json: { reason } }),
    `/question-bank/${name}`,
  );
}
export async function profileSaveAction(profile: string, patch: Record<string, unknown>) {
  return run(() => api(`/panel/profiles/${id(profile)}`, { method: 'PUT', json: patch }), '/profiles');
}
/** Saves the About You lock (which profiles open surveys and the other profiles). groups null = panel default. */
export async function aboutYouSaveAction(body: {
  groups: string[][] | null;
  byCategory: Record<string, string[][] | null>;
  reason: string;
}) {
  return run(() => api(`/panel/about-you`, { method: 'PUT', json: body }), '/profiles');
}

/** Sets which live profiles of one segment members finish first (their primary flag); the others are cleared. */
export async function aboutYouPrimaryAction(body: { category: string; ids: string[]; reason: string }) {
  return run(() => api(`/panel/about-you/primary`, { method: 'PUT', json: body }), '/profiles');
}

/** The "please complete your profile" pop-up members see at login: segments, words and days. */
export async function profilePromptSaveAction(body: ProfilePromptSave) {
  return run(() => api(`/panel/profile-prompt`, { method: 'PUT', json: body }), '/profile-prompt');
}

// ---- step 3a: segments, audiences, surveys, points, quality; question bank versions -----------------------------
export async function segmentSaveAction(name: string, patch: Record<string, unknown>, reason: string) {
  return run(
    () => api(`/panel/segments/${id(name)}`, { method: 'PUT', json: { ...patch, reason } }),
    '/segments',
  );
}
export async function audienceCountAction(filter: Record<string, unknown>) {
  return run(() =>
    api<{ count: number; bySegment: Record<string, number> }>('/panel/audiences/count', {
      method: 'POST',
      json: { filter },
    }),
  );
}
export async function audienceSaveAction(name: string, description: string, filter: Record<string, unknown>) {
  return run(
    () =>
      api<{ id: string; count: number }>('/panel/audiences', {
        method: 'POST',
        json: { name, description, filter },
      }),
    '/segments',
  );
}
export async function surveyCreateAction(survey: Record<string, unknown>) {
  return run(() => api<{ id: string }>('/panel/surveys', { method: 'POST', json: survey }), '/surveys');
}
export async function surveyUpdateAction(survey: string, patch: Record<string, unknown>) {
  return run(() => api(`/panel/surveys/${id(survey)}`, { method: 'PUT', json: patch }), `/surveys/${survey}`);
}
export async function surveyStatusAction(survey: string, status: string, reason?: string) {
  const r = await run(
    () =>
      api(`/panel/surveys/${id(survey)}/status`, {
        method: 'POST',
        json: { status, ...(reason ? { reason } : {}) },
      }),
    `/surveys/${survey}`,
  );
  // The status is changed from the survey list too, so refresh it as well as the survey's own page.
  if (r.ok) revalidatePath('/surveys');
  return r;
}
export async function surveyInviteAction(
  survey: string,
  dryRun: boolean,
  audienceId?: string,
  reason?: string,
) {
  return run(
    () =>
      api<{ dryRun: boolean; wouldInvite?: number; invited?: number; emailSent: boolean }>(
        `/panel/surveys/${id(survey)}/invite`,
        {
          method: 'POST',
          json: { dryRun, ...(audienceId ? { audienceId } : {}), ...(reason ? { reason } : {}) },
        },
      ),
    dryRun ? undefined : `/surveys/${survey}`,
  );
}
export async function surveyFeasibilityAction(survey: string, audienceId?: string) {
  return run(() =>
    api<{ eligible: number; alreadyInvited: number; wouldInvite: number }>(
      `/panel/surveys/${id(survey)}/feasibility`,
      {
        method: 'POST',
        json: audienceId ? { audienceId } : {},
      },
    ),
  );
}
export async function reconcileAction(survey: string, approve: string[], reject: string[], reason: string) {
  return run(
    () =>
      api<{ approved: number; rejected: number; skipped: number }>(`/panel/surveys/${id(survey)}/reconcile`, {
        method: 'POST',
        json: { approve, reject, reason },
      }),
    `/surveys/${survey}`,
  );
}
export async function pointsAdjustAction(member: string, points: number, reasonCode: string, note: string) {
  return run(
    () =>
      api<{
        adjustment: { status: string };
        before: { available: number };
        after: { available: number };
        fourEyesAt: number;
      }>(`/panel/members/${id(member)}/points`, { method: 'POST', json: { points, reasonCode, note } }),
    `/members/${member}`,
  );
}
export async function pointsDecideAction(adjustment: string, decision: 'approve' | 'reject', note?: string) {
  return run(
    () =>
      api(`/panel/points/approvals/${id(adjustment)}`, {
        method: 'POST',
        json: { decision, ...(note ? { note } : {}) },
      }),
    '/points',
  );
}
/** Hold one survey or reward entry of a member while it is checked (points.adjust). The member sees the note only. */
export async function holdCreateAction(
  member: string,
  hold: {
    source: 'survey' | 'reward';
    entry: string;
    reason: string;
    memberNote?: string;
    expectedBy?: string;
  },
) {
  return run(
    () =>
      api<{ id: string; existing: boolean }>('/panel/points/holds', {
        method: 'POST',
        json: {
          member: id(member),
          source: hold.source,
          entry: id(hold.entry),
          reason: hold.reason,
          ...(hold.memberNote ? { memberNote: hold.memberNote } : {}),
          ...(hold.expectedBy ? { expectedBy: hold.expectedBy } : {}),
        },
      }),
    `/members/${member}`,
  );
}
export async function holdReleaseAction(hold: string, reason: string) {
  return run(
    () => api(`/panel/points/holds/${id(hold)}/release`, { method: 'POST', json: { reason } }),
    '/points',
  );
}
export async function qualityChangeAction(member: string, rule: string, delta: number, note: string) {
  return run(
    () =>
      api<{ before: { score: number }; after: { score: number } }>(`/panel/members/${id(member)}/quality`, {
        method: 'POST',
        json: { rule, delta, note },
      }),
    `/members/${member}`,
  );
}
export async function versionCreateAction(note: string) {
  return run(
    () => api<{ number: number }>('/panel/qb/versions', { method: 'POST', json: note ? { note } : {} }),
    '/question-bank',
  );
}
export async function versionMoveAction(n: number, action: 'review' | 'publish' | 'discard') {
  return run(() => api(`/panel/qb/versions/${n}/${action}`, { method: 'POST' }), '/question-bank');
}

// ---- step 3b: tickets, portal messages, help centre ---------------------------------------------------------------
export async function ticketReplyAction(ticket: string, message: string, internal: boolean) {
  return run(
    () =>
      api<{ status: string; emailSent: boolean; memberMail?: string }>(`/panel/tickets/${id(ticket)}/reply`, {
        method: 'POST',
        json: { message, internal },
      }),
    `/tickets/${ticket}`,
  );
}
export async function ticketStatusAction(ticket: string, status: string) {
  return run(
    () =>
      api<{ memberMail?: string }>(`/panel/tickets/${id(ticket)}/status`, {
        method: 'POST',
        json: { status },
      }),
    `/tickets/${ticket}`,
  );
}
export async function ticketUpdateAction(ticket: string, patch: Record<string, string>) {
  return run(() => api(`/panel/tickets/${id(ticket)}`, { method: 'PUT', json: patch }), `/tickets/${ticket}`);
}
/** One ticket with its conversation, for the Ticket desk side panel. */
export async function ticketGetAction(ticket: string) {
  return run(() => api<TicketDetail>(`/panel/tickets/${id(ticket)}`));
}
export interface TicketDetail {
  id: string;
  no: string;
  subject: string;
  description: string;
  status: string;
  priority: string;
  assignedTo: string | null;
  category: string;
  from: { name: string; email: string; phone?: string | null };
  member: { id: string; segment: string } | null;
  tags?: string[];
  duplicateOf?: string;
  createdAt: string;
  conversation: { id: string; type: string; by: string; name: string | null; message: string; at: string }[];
  history: { action: string; by: string; at: string }[];
}
export async function messageCreateAction(m: Record<string, unknown>) {
  return run(() => api<{ id: string }>('/panel/messages', { method: 'POST', json: m }), '/messages');
}
export async function messagePreviewAction(message: string, audienceId?: string) {
  return run(() =>
    api<{ recipients: number; teens: number }>(`/panel/messages/${id(message)}/preview`, {
      method: 'POST',
      json: audienceId ? { audienceId } : {},
    }),
  );
}
export async function messageSendAction(message: string, reason: string, audienceId?: string) {
  return run(
    () =>
      api<{ recipients: number }>(`/panel/messages/${id(message)}/send`, {
        method: 'POST',
        json: { reason, ...(audienceId ? { audienceId } : {}) },
      }),
    '/messages',
  );
}
export async function messageWithdrawAction(message: string, reason: string) {
  return run(
    () => api(`/panel/messages/${id(message)}/withdraw`, { method: 'POST', json: { reason } }),
    '/messages',
  );
}
export async function helpSaveAction(entry: string | null, data: Record<string, unknown>) {
  return run(
    () =>
      entry
        ? api(`/panel/help/${id(entry)}`, { method: 'PUT', json: data })
        : api<{ id: string }>('/panel/help', { method: 'POST', json: data }),
    '/help-centre',
  );
}
export async function helpStatusAction(entry: string, status: string) {
  return run(
    () => api(`/panel/help/${id(entry)}/status`, { method: 'POST', json: { status } }),
    '/help-centre',
  );
}

// ---- content and legal pages (MFR#64, turn2opinion#33, MHO#15) ---------------------------------------------------
export async function contentCreateAction(data: {
  key: string;
  kind?: string;
  lang?: string;
  title: string;
  body: unknown[];
}) {
  return run(() => api<{ id: string }>('/panel/content', { method: 'POST', json: data }), '/content');
}
export async function contentSaveAction(page: string, data: { title?: string; body?: unknown[] }) {
  return run(() => api(`/panel/content/${id(page)}`, { method: 'PUT', json: data }), `/content/${page}`);
}
export async function contentMoveAction(page: string, action: 'review' | 'publish' | 'discard') {
  return run(() => api(`/panel/content/${id(page)}/${action}`, { method: 'POST' }), `/content/${page}`);
}
export async function contentRestoreAction(page: string, version: number) {
  return run(
    () => api(`/panel/content/${id(page)}/revisions/${version}/restore`, { method: 'POST' }),
    `/content/${page}`,
  );
}

// ---- question translations ----------------------------------------------------------------------------------------
export async function translationSaveAction(
  name: string,
  body: { lang: string; label?: string; description?: string; options?: { value: string; label: string }[] },
) {
  return run(
    () =>
      api<{ optionsSet?: number }>(`/panel/questions/${id(name)}/translations`, {
        method: 'PUT',
        json: body,
      }),
    `/question-bank/${name}`,
  );
}

/**
 * Rows for the translation sheet of one language: each question's wording and each option label, the English text
 * beside it and the translation the panel has now (blank where missing). Read-only.
 */
export async function translationSheetAction(lang: string, names: string[]) {
  return run(async () => {
    if (!/^[a-z]{2}(-[A-Z]{2})?$/.test(lang) || lang === 'en')
      throw new ApiError(400, 'Pick a language other than English');
    const list = [...new Set(names)].slice(0, 300);
    type Q = {
      name: string;
      label: string;
      description?: string;
      category: string[];
      profiles: { category: string }[];
      translations?: Record<string, { label?: string; description?: string }>;
      options: { value: string; label: string; translations?: Record<string, string> }[];
    };
    const out: Record<string, string | null>[] = [];
    for (let i = 0; i < list.length; i += 8) {
      const qs = await Promise.all(
        list.slice(i, i + 8).map((n) => api<Q>(`/panel/questions/${id(n)}`).catch(() => null)),
      );
      for (const q of qs) {
        if (!q) continue;
        const teen =
          q.category.some((c) => c.includes('minor')) || q.profiles.some((p) => p.category.includes('minor'));
        const t = q.translations?.[lang];
        out.push({
          question: q.name,
          part: 'wording',
          value: '',
          english: q.label,
          translation: t?.label ?? '',
          teens: teen ? 'yes' : 'no',
        });
        if (q.description)
          out.push({
            question: q.name,
            part: 'description',
            value: '',
            english: q.description,
            translation: t?.description ?? '',
            teens: teen ? 'yes' : 'no',
          });
        for (const o of q.options)
          out.push({
            question: q.name,
            part: 'option',
            value: o.value,
            english: o.label,
            translation: o.translations?.[lang] ?? '',
            teens: teen ? 'yes' : 'no',
          });
      }
    }
    return out;
  });
}
