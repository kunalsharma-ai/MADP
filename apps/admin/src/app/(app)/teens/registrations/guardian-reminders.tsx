'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import {
  BellRing,
  CalendarClock,
  Check,
  Eye,
  FlaskConical,
  Mail,
  Pencil,
  ShieldCheck,
  Square,
  X,
} from 'lucide-react';
import {
  GUARDIAN_SKIP_REASONS,
  GUARDIAN_WAIT_STAGES,
  type GuardianReminderPlan,
  type GuardianReminderRules,
  type GuardianReminderView,
  type GuardianSkipReason,
} from '@madp/contracts';
import { Card, CardHeader, Badge, btn, fmt, fmtDate, input } from '@/components/ui';
import { Toggle, ToggleLabel } from '@/components/toggle';
import { LABEL } from './labels';
import {
  guardianDryRun,
  guardianPreview,
  reviewGuardianRules,
  saveGuardianRules,
  setGuardianLive,
} from './guardian-actions';

const STATUS: Record<
  GuardianReminderView['status'],
  { text: string; tone: 'neutral' | 'warn' | 'teal' | 'danger' }
> = {
  draft: { text: 'Not set up', tone: 'neutral' },
  pending: { text: 'Waiting for a second admin', tone: 'warn' },
  approved: { text: 'Approved', tone: 'teal' },
  rejected: { text: 'Rejected', tone: 'danger' },
};

/** A centred sheet over the page (the mail preview). */
function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return createPortal(
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label={title}
        className="rise flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-lift"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <h3 className="text-sm font-semibold">{title}</h3>
          <button className={btn.ghost} onClick={onClose} aria-label="Close">
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/** Counts and the first rows of a dry run (or of a real run). */
export function PlanResult({ plan, title }: { plan: GuardianReminderPlan; title: string }) {
  const total = plan.send.step1 + plan.send.step2;
  const skipped = Object.entries(plan.skipped) as [GuardianSkipReason, number][];
  return (
    <div className="grid gap-3">
      <p className="text-[13px] font-semibold">{title}</p>
      <div className="grid gap-2 sm:grid-cols-4">
        {[
          { k: 'Would get a reminder', v: total, tone: 'text-accent' },
          { k: 'First reminder', v: plan.send.step1, tone: 'text-fg' },
          { k: 'Second (last) reminder', v: plan.send.step2, tone: 'text-fg' },
          { k: 'Left out', v: skipped.reduce((n, [, c]) => n + c, 0), tone: 'text-fg-3' },
        ].map((x) => (
          <div key={x.k} className="rounded-xl border border-border bg-surface-2/50 px-3 py-2">
            <span className="block text-[11px] text-fg-3">{x.k}</span>
            <span className={`num text-[20px] font-semibold ${x.tone}`}>{fmt(x.v)}</span>
          </div>
        ))}
      </div>
      {plan.send.panel > 0 ? (
        <p className="text-[12px] text-fg-3">
          {fmt(plan.send.panel)} through the panel&apos;s own &quot;remind&quot; (the panel e-mails a fresh
          link), {fmt(plan.send.mail)} as MADP&apos;s branded mail.
        </p>
      ) : null}
      {skipped.length ? (
        <ul className="flex flex-wrap gap-1.5 text-[12px]">
          {skipped.map(([k, n]) => (
            <li key={k} className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-fg-2">
              {GUARDIAN_SKIP_REASONS[k] ?? k} <span className="num font-semibold">{fmt(n)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {plan.listCut ? (
        <p className="text-[12px] text-warn">
          The panel cut a list at its limit, so some older registrations were not seen. They come up in a
          later run.
        </p>
      ) : null}
      {plan.rows.length ? (
        <div className="max-h-72 overflow-auto rounded-xl border border-border">
          <table className="w-full text-left text-[12.5px]">
            <thead className="sticky top-0 bg-surface-2 text-[11px] uppercase tracking-wide text-fg-3">
              <tr>
                <th className="px-3 py-1.5">Registration</th>
                <th className="px-3 py-1.5">Where it is</th>
                <th className="px-3 py-1.5">Days</th>
                <th className="px-3 py-1.5">Guardian</th>
                <th className="px-3 py-1.5">What happens</th>
              </tr>
            </thead>
            <tbody>
              {plan.rows.map((r) => (
                <tr key={r.id} className="border-t border-border">
                  <td className="px-3 py-1.5">
                    <span className="font-medium">{r.teen || '—'}</span>{' '}
                    <span className="font-mono text-[11px] text-fg-3">{r.reference}</span>
                  </td>
                  <td className="px-3 py-1.5">{LABEL[r.status as keyof typeof LABEL] ?? r.status}</td>
                  <td className="num px-3 py-1.5">{r.daysWaiting}</td>
                  <td className="px-3 py-1.5 font-mono text-[11.5px]">{r.guardianMasked ?? '—'}</td>
                  <td className="px-3 py-1.5">
                    {r.step ? (
                      <Badge tone="accent">
                        Reminder {r.step} of 2 · {r.via === 'panel' ? 'panel' : 'e-mail'}
                      </Badge>
                    ) : (
                      <span className="text-fg-3">{r.skip ? GUARDIAN_SKIP_REASONS[r.skip] : '—'}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

function RulesForm({
  rules,
  pending,
  onSave,
  onCancel,
}: {
  rules: GuardianReminderRules;
  pending: boolean;
  onSave: (r: GuardianReminderRules, reason: string) => void;
  onCancel: () => void;
}) {
  const [r, setR] = useState<GuardianReminderRules>(rules);
  const [reason, setReason] = useState('');
  const num = (
    k: 'firstAfterDays' | 'secondAfterDays' | 'maxWaitingDays' | 'perRunLimit',
    label: string,
    hint: string,
  ) => (
    <label className="grid gap-1 text-[12.5px]">
      <span className="font-medium">{label}</span>
      <input
        type="number"
        className={input}
        value={r[k]}
        min={1}
        onChange={(e) => setR({ ...r, [k]: Number(e.target.value) })}
      />
      <span className="text-[11.5px] text-fg-3">{hint}</span>
    </label>
  );
  return (
    <div className="grid gap-4 rounded-2xl border border-accent/30 bg-[color-mix(in_oklab,var(--accent)_5%,var(--surface))] p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {num('firstAfterDays', 'First reminder after (days)', 'Days the request has waited')}
        {num('secondAfterDays', 'Second reminder at (days)', 'The last one; then MADP stops')}
        {num('maxWaitingDays', 'Leave alone after (days)', 'Very old requests get nothing')}
        {num('perRunLimit', 'Most per hourly run', 'No big bursts')}
      </div>
      <fieldset className="grid gap-1.5 text-[12.5px]">
        <legend className="mb-1 font-medium">Remind when the request is at</legend>
        <div className="flex flex-wrap gap-3">
          {GUARDIAN_WAIT_STAGES.map((s) => (
            <label key={s} className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={r.stages.includes(s)}
                onChange={(e) =>
                  setR({
                    ...r,
                    stages: e.target.checked ? [...r.stages, s] : r.stages.filter((x) => x !== s),
                  })
                }
              />
              {LABEL[s]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <label className="grid gap-1 text-[12.5px]">
          <span className="font-medium">The panel&apos;s guardian page ({'{id}'} = the registration)</span>
          <input
            className={`${input} font-mono text-[12.5px]`}
            value={r.guardianPageUrl ?? ''}
            onChange={(e) => setR({ ...r, guardianPageUrl: e.target.value.trim() || null })}
            placeholder="https://www.turn2opinion.com/parent-consent/?user={id}"
          />
          <span className="text-[11.5px] text-fg-3">
            The mail&apos;s button opens it; one click there e-mails the guardian a fresh, secure link. Empty:
            only the panel&apos;s own remind action is used.
          </span>
        </label>
        <label className="grid gap-1 text-[12.5px]">
          <span className="font-medium">Quiet hours counted in</span>
          <input
            className={input}
            value={r.timeZone}
            onChange={(e) => setR({ ...r, timeZone: e.target.value })}
          />
          <span className="text-[11.5px] text-fg-3">The brand&apos;s quiet hours, in this time zone</span>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          className={`${input} max-w-md`}
          placeholder="Why the change? e.g. Start reminders for waiting guardians"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          aria-label="Reason"
        />
        <button
          className={btn.primary}
          disabled={pending || reason.trim().length < 5 || r.stages.length === 0}
          onClick={() => onSave(r, reason.trim())}
        >
          <Check className="size-4" aria-hidden /> Save and send for approval
        </button>
        <button className={btn.ghost} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/**
 * Guardian reminders (11 Dec 2026): the automatic, rule-based reminder to the parent or guardian of a teen whose
 * registration waits on them. Off until a second admin approves the rules and Super Admin switches it Live; the
 * mails still wait for Sending control.
 */
export function GuardianReminders({ view, waiting }: { view: GuardianReminderView; waiting: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [plan, setPlan] = useState<GuardianReminderPlan | null>(null);
  const [preview, setPreview] = useState<{ step: 1 | 2; html: string; subject: string } | null>(null);
  const [askLive, setAskLive] = useState(false);
  const [liveReason, setLiveReason] = useState('');
  const [note, setNote] = useState('');
  const r = view.rules;
  const st = STATUS[view.status];
  const running = view.live && view.status === 'approved';

  const act = <T,>(p: Promise<{ ok: true; data: T } | { ok: false; error: string }>, done: (d: T) => void) =>
    start(async () => {
      const res = await p;
      if (!res.ok) return void toast.error(res.error);
      done(res.data);
      router.refresh();
    });
  const openPreview = (step: 1 | 2) =>
    start(async () => {
      const res = await guardianPreview(step);
      if (!res.ok) return void toast.error(res.error);
      setPreview({ step, html: res.data.html, subject: res.data.subject });
    });

  return (
    <Card className="overflow-hidden">
      <div className="h-1 bg-gradient-to-r from-[var(--v1-ink)] via-[var(--v2)] to-[var(--v3)]" aria-hidden />
      <CardHeader
        title={
          <span className="inline-flex flex-wrap items-center gap-2">
            <BellRing className="size-4 text-accent" aria-hidden /> Guardian reminders
            <Badge tone={running ? 'teal' : st.tone}>{running ? 'Live' : st.text}</Badge>
            {!running && view.status === 'approved' ? <Badge>Off</Badge> : null}
          </span>
        }
        hint={`A polite, branded e-mail to the parent or guardian (never the teen) when a request waits on them. Rule-based, no AI. ${fmt(waiting)} waiting on a guardian right now.`}
        action={
          <div className="flex flex-wrap gap-2">
            <button className={btn.secondary} disabled={pending} onClick={() => openPreview(1)}>
              <Eye className="size-4" aria-hidden /> Preview mail
            </button>
            <button
              className={btn.secondary}
              disabled={pending}
              onClick={() => act(guardianDryRun(), (d) => setPlan(d))}
            >
              <FlaskConical className="size-4" aria-hidden /> Dry run
            </button>
            {view.canEdit && !editing ? (
              <button className={btn.secondary} onClick={() => setEditing(true)}>
                <Pencil className="size-4" aria-hidden /> Edit rules
              </button>
            ) : null}
          </div>
        }
      />
      <div className="grid gap-4 px-5 py-4">
        {/* the timeline: what a waiting family gets */}
        <ol className="grid gap-2 sm:grid-cols-4">
          {[
            { icon: CalendarClock, t: 'Day 0', d: 'The teen signs up; the panel e-mails the guardian' },
            { icon: Mail, t: `Day ${r.firstAfterDays}`, d: 'Reminder 1: friendly nudge with a button' },
            { icon: Mail, t: `Day ${r.secondAfterDays}`, d: 'Reminder 2: the last, gentle one' },
            { icon: Square, t: 'Then', d: `MADP stops for good (and never after ${r.maxWaitingDays} days)` },
          ].map((x, i) => (
            <li
              key={x.t}
              className="rise flex items-start gap-3 rounded-xl border border-border bg-surface-2/40 px-3 py-2.5"
              style={{ animationDelay: `${i * 60}ms` }}
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                <x.icon className="size-4" aria-hidden />
              </span>
              <span>
                <span className="block text-[13px] font-semibold">{x.t}</span>
                <span className="block text-[11.5px] leading-snug text-fg-3">{x.d}</span>
              </span>
            </li>
          ))}
        </ol>

        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-border px-4 py-3">
            <p className="text-[11.5px] text-fg-3">Automation</p>
            <div className="mt-1 flex items-center gap-2">
              <Toggle
                on={view.live}
                label="Guardian reminders Live"
                disabled={!view.canFlip || pending || (!view.live && view.status !== 'approved')}
                readOnly={!view.canFlip}
                pending={askLive}
                onClick={() => setAskLive(true)}
              />
              <ToggleLabel on={view.live} onText="Live: runs every hour" offText="Off" />
            </div>
            <p className="mt-1 text-[11.5px] text-fg-3">
              {view.status === 'approved'
                ? `Approved ${fmtDate(view.approvedAt)}. Super Admin switches it on.`
                : 'Needs a second admin to approve the rules first.'}
            </p>
          </div>
          <div className="rounded-xl border border-border px-4 py-3">
            <p className="text-[11.5px] text-fg-3">Sending control</p>
            <p className="mt-1 text-[13px] font-semibold">
              {view.sendingLive ? (
                <span className="text-teal">Master and brand on</span>
              ) : (
                <span className="text-fg-2">Off: nothing is sent</span>
              )}
            </p>
            <p className="mt-1 text-[11.5px] text-fg-3">
              Daily limit, quiet hours ({r.timeZone}) and Stop all apply.{' '}
              <Link href="/communications/sending" className="text-accent hover:underline">
                Open
              </Link>
            </p>
          </div>
          <div className="rounded-xl border border-border px-4 py-3">
            <p className="text-[11.5px] text-fg-3">Last 7 days</p>
            <p className="mt-1 text-[13px]">
              <span className="num font-semibold">{fmt(view.last7Days.step1)}</span> first ·{' '}
              <span className="num font-semibold">{fmt(view.last7Days.step2)}</span> last ·{' '}
              <span className="num font-semibold">{fmt(view.last7Days.stopped)}</span> asked to stop
              {view.last7Days.failed ? (
                <>
                  {' '}
                  · <span className="num font-semibold text-warn">{fmt(view.last7Days.failed)}</span> not sent
                </>
              ) : null}
            </p>
            <p className="mt-1 text-[11.5px] text-fg-3">
              {view.lastRunAt ? `Last automatic run ${fmtDate(view.lastRunAt)}` : 'Not run automatically yet'}
            </p>
          </div>
        </div>

        {view.lastFailure ? (
          <div className="rounded-xl border border-warn/40 bg-warn-soft/40 px-4 py-3 text-[13px]">
            <p className="font-semibold">
              Last reminder that did not go out ({fmtDate(view.lastFailure.at)})
            </p>
            <p className="mt-1 text-fg-2">{view.lastFailure.message}</p>
            <p className="mt-1 text-[11.5px] text-fg-3">
              It is tried again in the next hourly run. If the panel refused, fix it on the panel side first
              (for MFR: Feature switches → email_admin_actions on).
            </p>
          </div>
        ) : null}

        {view.recent.length ? (
          <details className="rounded-xl border border-border px-4 py-3 text-[13px]">
            <summary className="cursor-pointer font-semibold">
              Recent reminders <span className="font-normal text-fg-3">(last {view.recent.length})</span>
            </summary>
            <p className="mt-2 text-[11.5px] text-fg-3">
              “By the panel” reminders are e-mailed by the panel itself (MFR), so they do not appear in
              Sending control’s Queue and log; “Accepted” means the panel took the request. “By e-mail” ones
              are MADP’s own mails and are in Queue and log.
            </p>
            <table className="mt-2 w-full text-left text-[12.5px]">
              <thead className="text-fg-3">
                <tr>
                  <th className="py-1 pr-3 font-medium">When</th>
                  <th className="py-1 pr-3 font-medium">Registration</th>
                  <th className="py-1 pr-3 font-medium">Step</th>
                  <th className="py-1 pr-3 font-medium">How</th>
                  <th className="py-1 font-medium">Result</th>
                </tr>
              </thead>
              <tbody>
                {view.recent.map((x, i) => (
                  <tr key={i} className="border-t border-border/60 align-top">
                    <td className="py-1 pr-3 whitespace-nowrap">{fmtDate(x.at)}</td>
                    <td className="py-1 pr-3">{x.reference}</td>
                    <td className="py-1 pr-3">
                      {x.step} of 2{x.trigger === 'manual' ? ' · by hand' : ''}
                    </td>
                    <td className="py-1 pr-3">{x.via === 'panel' ? 'By the panel' : 'By e-mail'}</td>
                    <td className="py-1">
                      {x.state === 'failed' ? (
                        <span className="text-warn">Not sent: {x.error ?? 'failed'}</span>
                      ) : x.via === 'panel' ? (
                        'Accepted by the panel'
                      ) : (
                        'Queued in MADP'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        ) : null}

        {askLive ? (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-warn/40 bg-warn-soft/40 px-4 py-3 text-[13px]">
            <span className="font-semibold">{view.live ? 'Switch off?' : 'Switch Live?'}</span>
            <input
              autoFocus
              className={`${input} max-w-sm`}
              placeholder={
                view.live ? 'e.g. Pausing for the holidays' : 'e.g. Dry run checked, start reminders'
              }
              value={liveReason}
              onChange={(e) => setLiveReason(e.target.value)}
              aria-label="Reason"
            />
            <button
              className={btn.primary}
              disabled={pending || liveReason.trim().length < 5}
              onClick={() =>
                act(setGuardianLive(!view.live, liveReason.trim()), (d) => {
                  toast.success(
                    d.live
                      ? 'Guardian reminders are Live'
                      : `Switched off${d.cancelled ? `; ${d.cancelled} waiting mails cancelled` : ''}`,
                  );
                  setAskLive(false);
                  setLiveReason('');
                })
              }
            >
              {view.live ? 'Switch off' : 'Switch Live'}
            </button>
            <button className={btn.ghost} onClick={() => setAskLive(false)}>
              Cancel
            </button>
          </div>
        ) : null}

        {view.status === 'pending' ? (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-warn/40 bg-warn-soft/40 px-4 py-3 text-[13px]">
            <ShieldCheck className="size-4 text-warn" aria-hidden />
            <span>
              Changed {fmtDate(view.editedAt)}
              {view.reason ? ` (“${view.reason}”)` : ''}.{' '}
              {view.mine
                ? 'Another admin must approve it.'
                : view.canApprove
                  ? 'Check the rules and the dry run.'
                  : 'Waiting for an approver.'}
            </span>
            {view.canApprove && !view.mine ? (
              <>
                <input
                  className={`${input} max-w-xs`}
                  placeholder="Note (optional)"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  aria-label="Note"
                />
                <button
                  className={btn.primary}
                  disabled={pending}
                  onClick={() =>
                    act(reviewGuardianRules('approve', note || undefined), () => toast.success('Approved'))
                  }
                >
                  Approve
                </button>
                <button
                  className={`${btn.secondary} text-danger`}
                  disabled={pending}
                  onClick={() =>
                    act(reviewGuardianRules('reject', note || undefined), () => toast.success('Rejected'))
                  }
                >
                  Reject
                </button>
              </>
            ) : null}
          </div>
        ) : null}

        {editing ? (
          <RulesForm
            rules={r}
            pending={pending}
            onCancel={() => setEditing(false)}
            onSave={(rules, reason) =>
              act(saveGuardianRules(rules, reason), () => {
                toast.success('Saved. A second admin approves it next.');
                setEditing(false);
              })
            }
          />
        ) : (
          <p className="text-[12px] text-fg-3">
            Steps: {r.stages.map((s) => LABEL[s]).join(', ')} · at most {r.perRunLimit} per hourly run ·
            guardian page:{' '}
            <span className="font-mono">{r.guardianPageUrl ?? 'none (panel remind only)'}</span> · two
            reminders at most, never to the same guardian twice in one run, and never after the guardian
            presses &quot;Stop these reminders&quot;.
          </p>
        )}

        {plan ? (
          <div className="rounded-2xl border border-border bg-surface px-4 py-3">
            <div className="mb-2 flex justify-end">
              <button className={btn.ghost} onClick={() => setPlan(null)} aria-label="Close the dry run">
                <X className="size-4" aria-hidden />
              </button>
            </div>
            <PlanResult
              plan={plan}
              title="Dry run: what the next hourly run would do now. Nothing was sent."
            />
          </div>
        ) : null}
      </div>

      {preview ? (
        <Sheet title={`Preview: ${preview.subject}`} onClose={() => setPreview(null)}>
          <div className="flex gap-2 border-b border-border px-5 py-2">
            {([1, 2] as const).map((s) => (
              <button
                key={s}
                className={preview.step === s ? btn.primary : btn.secondary}
                onClick={() => openPreview(s)}
              >
                Reminder {s}
                {s === 2 ? ' (last)' : ''}
              </button>
            ))}
          </div>
          <iframe
            title="Guardian reminder preview"
            sandbox=""
            srcDoc={preview.html}
            className="h-[1150px] w-full bg-white"
          />
        </Sheet>
      ) : null}
    </Card>
  );
}
