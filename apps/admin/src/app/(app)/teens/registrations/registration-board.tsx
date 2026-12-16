'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import {
  Ban,
  BellRing,
  Check,
  Copy,
  ExternalLink,
  Mail,
  PencilLine,
  RefreshCw,
  UserRound,
  X,
} from 'lucide-react';
import type { GuardianReminderPlan } from '@madp/contracts';
import type { TeenGuardianEmailResult, TeenRegistrationStatus } from '@madp/contracts';
import { reasonAction } from '@/app/step4-actions';
import { Badge, btn, fmtDate, input } from '@/components/ui';
import { LABEL } from './labels';
import { changeGuardianEmail, guardianSendNow } from './guardian-actions';
import { PlanResult } from './guardian-reminders';

type Action = 'approve' | 'cancel' | 'renew' | 'remind';

export interface Registration {
  id: string;
  reference: string;
  status: TeenRegistrationStatus;
  teenId?: string;
  teen: string;
  birthYear: number | null;
  guardian: { relation: string | null; email: string };
  expiresAt: string | null;
  createdAt?: string;
  updatedAt: string;
  daysWaiting?: number;
  lastNote: string | null;
  lastBy: string | null;
  timeline?: { status: string; at: string; by: string | null; note: string | null }[];
  actions: Action[];
}

const FINAL = new Set<string>(['active', 'rejected', 'cancelled']);
const STUCK_DAYS = 3;

/** What each button says, what it does, and the reason box hint. Reject is a cancel of a manual review. */
const ACT: Record<
  Action | 'reject',
  { label: string; done: string; hint: string; icon: typeof Check; danger?: boolean }
> = {
  approve: {
    label: 'Approve',
    done: 'Approved: the guardian goes on to consent',
    hint: 'e.g. Spoke to the mother; she is the guardian',
    icon: Check,
  },
  reject: {
    label: 'Reject',
    done: 'Rejected (registration cancelled)',
    hint: 'e.g. Could not confirm the guardian',
    icon: Ban,
    danger: true,
  },
  remind: {
    label: 'Remind guardian',
    done: 'A fresh link went to the guardian',
    hint: 'e.g. Guardian asked for the link again',
    icon: BellRing,
  },
  renew: {
    label: 'Renew link',
    done: 'A fresh invitation went to the guardian',
    hint: 'e.g. Link ran out, parent still wants to join',
    icon: RefreshCw,
  },
  cancel: {
    label: 'Cancel',
    done: 'Registration cancelled',
    hint: 'e.g. Duplicate sign-up',
    icon: X,
    danger: true,
  },
};
const run = (a: Action | 'reject'): Action => (a === 'reject' ? 'cancel' : a);
/** The buttons a row shows: a manual review gets Approve and Reject instead of a plain Cancel. */
const buttons = (r: Registration): (Action | 'reject')[] =>
  r.status === 'manual_review'
    ? [
        ...(r.actions.includes('approve') ? (['approve'] as const) : []),
        ...(r.actions.includes('cancel') ? (['reject'] as const) : []),
      ]
    : r.actions;

function expiry(r: Registration) {
  if (!r.expiresAt || FINAL.has(r.status)) return null;
  const h = Math.round((new Date(r.expiresAt).getTime() - Date.now()) / 36e5);
  if (r.status === 'expired' || h <= 0) return { text: 'link ran out', tone: 'neutral' as const };
  if (h <= 48) return { text: `link ends in ${h} h`, tone: 'danger' as const };
  return { text: `link until ${fmtDate(r.expiresAt)}`, tone: 'neutral' as const };
}

/** Steps in which the guardian has not answered yet, so their e-mail can still be changed (contract 1.14.0). */
const EMAIL_CHANGE_STEPS = new Set<string>(['pending_guardian_approval', 'expired']);
const canChangeEmailAt = (r: Registration) =>
  EMAIL_CHANGE_STEPS.has(r.status) || (r.status === 'initial_registration' && Boolean(r.guardian.email));

/** What happened to the link after a new guardian e-mail, in plain words. */
function emailChangeMessage(res: TeenGuardianEmailResult) {
  const to = res.after.email;
  if (res.linkSent)
    return `New guardian e-mail saved. A fresh invitation went to ${to}; the old link stopped working.`;
  if (res.linkReason === 'email_off')
    return "New guardian e-mail saved and the old link stopped working. No mail went out because the panel's console e-mail switch is off: send the link with Remind guardian or Remind now (e-mail).";
  if (res.linkReason === 'teen_not_verified')
    return 'New guardian e-mail saved. The invitation goes to the new address as soon as the teen confirms their own e-mail.';
  return 'New guardian e-mail saved, but the mail could not be sent just now. Try Remind guardian in a few minutes.';
}

/** The form to type the guardian's right e-mail (the teen typed it wrong), with a reason and the ticket number. */
function GuardianEmailBox({
  r,
  pending,
  onGo,
  onCancel,
}: {
  r: Registration;
  pending: boolean;
  onGo: (email: string, reason: string, ticketNo: string) => void;
  onCancel: () => void;
}) {
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('');
  const [ticket, setTicket] = useState('');
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) && reason.trim().length >= 5;
  return (
    <div className="grid w-full max-w-80 min-w-60 gap-1.5 text-[12px]">
      <p className="text-fg-3">
        Now: <span className="font-mono">{r.guardian.email || 'none'}</span>
      </p>
      <input
        autoFocus
        type="email"
        className={input}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="The guardian's right e-mail"
        aria-label="New guardian e-mail"
      />
      <input
        className={input}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason, e.g. Teen typed his father's e-mail wrong"
        aria-label="Reason"
      />
      <input
        className={input}
        value={ticket}
        onChange={(e) => setTicket(e.target.value)}
        placeholder="Ticket no. (optional)"
        aria-label="Ticket number"
      />
      <p className="text-fg-3">
        Check the address with the family first. The old link stops working, and a fresh invitation goes to
        the new address while the panel&apos;s console e-mail switch is on.
      </p>
      <div className="flex gap-2">
        <button
          className={btn.primary}
          disabled={pending || !ok}
          onClick={() => onGo(email.trim(), reason.trim(), ticket.trim())}
        >
          Change e-mail
        </button>
        <button className={btn.ghost} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** A reason box under the buttons, for one registration or for the ticked ones. */
function ReasonBox({
  action,
  count,
  pending,
  onGo,
  onCancel,
}: {
  action: Action | 'reject';
  count: number;
  pending: boolean;
  onGo: (reason: string) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState('');
  const a = ACT[action];
  return (
    <div className="grid w-full max-w-80 min-w-60 gap-1.5 text-[12px]">
      <input
        autoFocus
        className={input}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder={a.hint}
        aria-label="Reason"
        onKeyDown={(e) => e.key === 'Enter' && reason.trim().length >= 5 && onGo(reason.trim())}
      />
      {action === 'remind' || action === 'renew' ? (
        <p className="text-fg-3">
          E-mails the guardian a new link; the old one stops working. Sent only while the brand&apos;s console
          e-mail switch is on.
        </p>
      ) : null}
      <div className="flex gap-2">
        <button
          className={a.danger ? `${btn.secondary} text-danger` : btn.primary}
          disabled={pending || reason.trim().length < 5}
          onClick={() => onGo(reason.trim())}
        >
          {a.label}
          {count > 1 ? ` (${count})` : ''}
        </button>
        <button className={btn.ghost} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/**
 * The Teen registrations list (Kunal, 30 Nov 2026: a page to act on, not only to read). Each row has its actions
 * (approve or reject a manual review, remind the guardian, renew a link, cancel, open the profile); ticked rows take
 * bulk actions; a click on the teen opens the timeline in a side panel. Every action asks for a reason.
 */
export function RegistrationBoard({
  items,
  canReview,
  canOpenMember,
  canChangeGuardianEmail = false,
  guardianEmailOffered = false,
}: {
  items: Registration[];
  canReview: boolean;
  canOpenMember: boolean;
  /** teen.review and pii.view */
  canChangeGuardianEmail?: boolean;
  /** whether this panel's build serves the change (contract 1.14.0) */
  guardianEmailOffered?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [ticked, setTicked] = useState<string[]>([]);
  const [asking, setAsking] = useState<{ id: string; action: Action | 'reject' } | null>(null);
  const [bulkAsk, setBulkAsk] = useState<Action | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const changeEmail = (r: Registration, email: string, reason: string, ticketNo: string) =>
    start(async () => {
      const res = await changeGuardianEmail(r.id, email, reason, ticketNo || undefined);
      if (!res.ok) return void toast.error(res.error);
      const msg = `${r.reference}: ${emailChangeMessage(res.data)}`;
      if (res.data.linkSent || res.data.linkReason === 'teen_not_verified') toast.success(msg);
      else toast.warning(msg);
      setEditing(null);
      router.refresh();
    });
  const open = items.find((i) => i.id === openId) ?? null;
  // "Remind now (e-mail)": MADP's guardian reminder for the ticked rows, dry run first
  const [gPlan, setGPlan] = useState<GuardianReminderPlan | null>(null);
  const [gReason, setGReason] = useState('');
  const guardianDry = () =>
    start(async () => {
      const res = await guardianSendNow(ticked, true);
      if (!res.ok) return void toast.error(res.error);
      setGPlan(res.data);
    });
  const guardianGo = () =>
    start(async () => {
      const res = await guardianSendNow(ticked, false, gReason.trim());
      if (!res.ok) return void toast.error(res.error);
      toast.success(
        `${res.data.queued ?? 0} guardian reminder${res.data.queued === 1 ? '' : 's'} queued. They go out while Sending control is on.`,
      );
      if (res.data.panelRefused) toast.error(`The panel refused: ${res.data.panelRefused}`);
      else if (res.data.failed) toast.error(`${res.data.failed} could not be sent; try again later`);
      setGPlan(null);
      setGReason('');
      setTicked([]);
      router.refresh();
    });

  const one = (r: Registration, a: Action | 'reject', reason: string) =>
    start(async () => {
      const res = await reasonAction({ op: 'teen-registration', id: r.id, action: run(a) }, reason);
      if (!res.ok) return void toast.error(res.error);
      toast.success(`${r.reference}: ${ACT[a].done}`);
      setAsking(null);
      router.refresh();
    });
  const many = (a: Action, reason: string) =>
    start(async () => {
      let done = 0;
      const failed: string[] = [];
      for (const id of ticked) {
        const r = items.find((i) => i.id === id);
        if (!r?.actions.includes(a)) {
          failed.push(`${r?.reference ?? id}: not possible from ${r ? LABEL[r.status] : 'this status'}`);
          continue;
        }
        const res = await reasonAction({ op: 'teen-registration', id, action: a }, reason);
        if (res.ok) done++;
        else failed.push(`${r.reference}: ${res.error}`);
      }
      if (done) toast.success(`${ACT[a].label}: ${done} registration${done === 1 ? '' : 's'}`);
      if (failed.length) toast.error(`${failed.length} skipped. ${failed[0]}`);
      setBulkAsk(null);
      setTicked([]);
      router.refresh();
    });
  const copy = (v: string) => void navigator.clipboard?.writeText(v).then(() => toast.success('Copied'));
  const all = items.length > 0 && ticked.length === items.length;
  const possible = (a: Action) =>
    ticked.filter((id) => items.find((i) => i.id === id)?.actions.includes(a)).length;

  return (
    <>
      {ticked.length > 0 && canReview ? (
        <div className="sticky top-16 z-20 mx-5 mb-2 flex flex-wrap items-center gap-2 rounded-2xl border border-accent/40 bg-[color-mix(in_oklab,var(--accent)_8%,var(--surface))] px-4 py-2 text-[13px] shadow-soft backdrop-blur">
          <span className="font-semibold">{ticked.length} ticked</span>
          {gPlan ? (
            <div className="grid w-full gap-3 py-2">
              <PlanResult
                plan={gPlan}
                title="Remind now (e-mail): dry run for the ticked registrations. Nothing was sent."
              />
              <div className="flex flex-wrap items-center gap-2">
                <input
                  autoFocus
                  className={`${input} max-w-sm`}
                  value={gReason}
                  onChange={(e) => setGReason(e.target.value)}
                  placeholder="Why now? e.g. Guardians waiting over a week"
                  aria-label="Reason"
                />
                <button
                  className={btn.primary}
                  disabled={pending || gReason.trim().length < 5 || gPlan.send.step1 + gPlan.send.step2 === 0}
                  onClick={guardianGo}
                >
                  <Mail className="size-4" aria-hidden /> Send {gPlan.send.step1 + gPlan.send.step2} reminder
                  {gPlan.send.step1 + gPlan.send.step2 === 1 ? '' : 's'}
                </button>
                <button className={btn.ghost} onClick={() => setGPlan(null)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : bulkAsk ? (
            <div className="w-full max-w-md">
              <ReasonBox
                action={bulkAsk}
                count={possible(bulkAsk)}
                pending={pending}
                onGo={(r) => many(bulkAsk, r)}
                onCancel={() => setBulkAsk(null)}
              />
            </div>
          ) : (
            [
              <button
                key="guardian"
                className={btn.secondary}
                disabled={pending}
                title="MADP's branded guardian reminder: a dry run first"
                onClick={guardianDry}
              >
                <Mail className="size-3.5" aria-hidden /> Remind now (e-mail)
              </button>,
              ...(['remind', 'renew', 'cancel'] as const).map((a) => {
                const n = possible(a);
                const Icon = ACT[a].icon;
                return (
                  <button
                    key={a}
                    className={ACT[a].danger ? `${btn.secondary} text-danger` : btn.secondary}
                    disabled={pending || n === 0}
                    title={n === 0 ? 'None of the ticked registrations allows this' : undefined}
                    onClick={() => setBulkAsk(a)}
                  >
                    <Icon className="size-3.5" aria-hidden /> {ACT[a].label} ({n})
                  </button>
                );
              }),
            ]
          )}
          <button
            className={`${btn.ghost} ml-auto`}
            onClick={() => (setTicked([]), setBulkAsk(null), setGPlan(null))}
            aria-label="Clear ticks"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ) : null}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="border-y border-border bg-surface-2/60 text-[11px] uppercase tracking-wide text-fg-3">
            <tr>
              <th className="w-10 px-5 py-2.5">
                <input
                  type="checkbox"
                  aria-label="Tick all"
                  checked={all}
                  onChange={(e) => setTicked(e.target.checked ? items.map((i) => i.id) : [])}
                />
              </th>
              <th className="px-3 py-2.5 font-semibold">Teen</th>
              <th className="px-3 py-2.5 font-semibold">Where it is</th>
              <th className="px-3 py-2.5 font-semibold">Guardian</th>
              <th className="px-3 py-2.5 font-semibold">Quick actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => {
              const ex = expiry(r);
              const days = r.daysWaiting ?? 0;
              const stuck = !FINAL.has(r.status) && r.status !== 'expired' && days >= STUCK_DAYS;
              const ask = asking?.id === r.id ? asking.action : null;
              return (
                <tr
                  key={r.id}
                  className={`border-b border-border/70 align-top transition hover:bg-surface-2/60 ${ticked.includes(r.id) ? 'bg-accent-soft/40' : ''}`}
                >
                  <td className="px-5 py-3">
                    <input
                      type="checkbox"
                      aria-label={`Tick ${r.reference}`}
                      checked={ticked.includes(r.id)}
                      onChange={(e) =>
                        setTicked((t) => (e.target.checked ? [...t, r.id] : t.filter((x) => x !== r.id)))
                      }
                    />
                  </td>
                  <td className="px-3 py-3">
                    <button
                      className="text-left font-medium text-accent hover:underline"
                      onClick={() => setOpenId(r.id)}
                    >
                      {r.teen || 'Teen'}
                    </button>
                    <div className="text-[11px] text-fg-3">
                      born {r.birthYear ?? '—'} ·{' '}
                      <span className="whitespace-nowrap font-mono">{r.reference}</span>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <Badge
                      tone={
                        r.status === 'manual_review'
                          ? 'warn'
                          : r.status === 'expired'
                            ? 'danger'
                            : FINAL.has(r.status)
                              ? 'neutral'
                              : 'accent'
                      }
                    >
                      {LABEL[r.status] ?? r.status}
                    </Badge>
                    <div className="mt-1 flex flex-wrap gap-x-2 text-[11px]">
                      <span className={stuck ? 'font-semibold text-danger' : 'text-fg-3'}>
                        {days === 0 ? 'changed today' : `${days} day${days === 1 ? '' : 's'} in this step`}
                      </span>
                      {ex ? (
                        <span className={ex.tone === 'danger' ? 'font-semibold text-danger' : 'text-fg-3'}>
                          {ex.text}
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-[12px]">
                    <div className="capitalize text-fg-2">
                      {(r.guardian.relation ?? 'guardian').replace('_', ' ')}
                    </div>
                    <div className="flex items-center gap-1 font-mono text-[11.5px]">
                      {r.guardian.email}
                      {r.guardian.email && !r.guardian.email.includes('•') ? (
                        <button
                          className="text-fg-3 hover:text-fg"
                          onClick={() => copy(r.guardian.email)}
                          aria-label="Copy guardian e-mail"
                        >
                          <Copy className="size-3" aria-hidden />
                        </button>
                      ) : null}
                    </div>
                    {canChangeGuardianEmail && canChangeEmailAt(r) ? (
                      <button
                        className="mt-1 inline-flex items-center gap-1 text-[11.5px] font-medium text-accent hover:underline disabled:cursor-not-allowed disabled:text-fg-3 disabled:no-underline"
                        disabled={!guardianEmailOffered}
                        title={
                          guardianEmailOffered
                            ? 'The teen typed it wrong? Type the right one; a fresh link goes there'
                            : "This panel's build can't change it yet. Once the panel is updated, press Check contract on Panel connections."
                        }
                        onClick={() => (setAsking(null), setEditing(r.id))}
                      >
                        <PencilLine className="size-3" aria-hidden /> Change e-mail
                      </button>
                    ) : null}
                  </td>
                  <td className="px-3 py-3">
                    {editing === r.id ? (
                      <GuardianEmailBox
                        r={r}
                        pending={pending}
                        onGo={(email, reason, ticket) => changeEmail(r, email, reason, ticket)}
                        onCancel={() => setEditing(null)}
                      />
                    ) : ask ? (
                      <ReasonBox
                        action={ask}
                        count={1}
                        pending={pending}
                        onGo={(reason) => one(r, ask, reason)}
                        onCancel={() => setAsking(null)}
                      />
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {canReview
                          ? buttons(r).map((a) => {
                              const Icon = ACT[a].icon;
                              return (
                                <button
                                  key={a}
                                  className={`${btn.ghost} ${ACT[a].danger ? 'text-danger' : a === 'approve' ? 'text-teal' : ''}`}
                                  onClick={() => (setEditing(null), setAsking({ id: r.id, action: a }))}
                                >
                                  <Icon className="size-3.5" aria-hidden /> {ACT[a].label}
                                </button>
                              );
                            })
                          : null}
                        {canOpenMember && r.teenId ? (
                          <Link className={btn.ghost} href={`/members/${r.teenId}`}>
                            <UserRound className="size-3.5" aria-hidden /> Profile
                          </Link>
                        ) : null}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {open ? (
        <TimelinePanel r={open} canOpenMember={canOpenMember} onClose={() => setOpenId(null)} copy={copy} />
      ) : null}
    </>
  );
}

/** Side panel: the registration's timeline (newest first) and the guardian's contact. */
function TimelinePanel({
  r,
  canOpenMember,
  onClose,
  copy,
}: {
  r: Registration;
  canOpenMember: boolean;
  onClose: () => void;
  copy: (v: string) => void;
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const ex = expiry(r);
  const steps = [...(r.timeline ?? [])].reverse();
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Registration"
    >
      <button
        className="absolute inset-0 bg-black/20 backdrop-blur-[1px]"
        onClick={onClose}
        aria-label="Close"
      />
      <aside className="rise relative flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-border bg-surface shadow-lift">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <p className="font-mono text-[11px] text-fg-3">{r.reference}</p>
            <h2 className="text-[17px] font-semibold">{r.teen || 'Teen'}</h2>
            <p className="text-[12px] text-fg-3">born {r.birthYear ?? '—'}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <Badge tone={r.status === 'manual_review' ? 'warn' : 'accent'}>
                {LABEL[r.status] ?? r.status}
              </Badge>
              {ex ? <Badge tone={ex.tone === 'danger' ? 'danger' : 'neutral'}>{ex.text}</Badge> : null}
            </div>
          </div>
          <button className={btn.ghost} onClick={onClose} aria-label="Close">
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="grid gap-2 border-b border-border px-5 py-4 text-[13px]">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-fg-3">Guardian</p>
          <p className="capitalize">{(r.guardian.relation ?? 'guardian').replace('_', ' ')}</p>
          <p className="flex items-center gap-1.5 font-mono text-[12px]">
            {r.guardian.email}
            {r.guardian.email && !r.guardian.email.includes('•') ? (
              <button
                className="text-fg-3 hover:text-fg"
                onClick={() => copy(r.guardian.email)}
                aria-label="Copy guardian e-mail"
              >
                <Copy className="size-3.5" aria-hidden />
              </button>
            ) : null}
          </p>
          {canOpenMember && r.teenId ? (
            <Link className={`${btn.secondary} w-fit`} href={`/members/${r.teenId}`}>
              <ExternalLink className="size-3.5" aria-hidden /> Teen&apos;s member page
            </Link>
          ) : null}
        </div>
        <div className="px-5 py-4">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-fg-3">Timeline</p>
          {steps.length === 0 ? (
            <p className="text-[13px] text-fg-3">No steps recorded yet.</p>
          ) : (
            <ol className="relative grid gap-4 border-l-2 border-border pl-5">
              {steps.map((s, i) => (
                <li key={`${s.at}-${i}`} className="relative">
                  <span
                    className={`absolute -left-[27px] top-1 size-3 rounded-full border-2 border-surface ${i === 0 ? 'bg-accent' : 'bg-fg-3/40'}`}
                    aria-hidden
                  />
                  <p className="text-[13px] font-medium">
                    {LABEL[s.status as TeenRegistrationStatus] ?? s.status}
                  </p>
                  <p className="text-[11px] text-fg-3">
                    {fmtDate(s.at)}
                    {s.by ? ` · ${s.by}` : ''}
                  </p>
                  {s.note ? <p className="mt-0.5 text-[12px] text-fg-2">{s.note}</p> : null}
                </li>
              ))}
            </ol>
          )}
        </div>
      </aside>
    </div>,
    document.body,
  );
}
