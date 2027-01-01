'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  BellRing,
  CheckCircle2,
  Clock,
  Eye,
  Lightbulb,
  ShieldCheck,
  Target,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { btn } from '@/components/ui';
import { draftFix, draftQualityReminder, loadDuplicates, previewFix } from './actions';
import { CHECK_HELP, type Overview, type PanelQuality, type QualityAdvice } from './model';
import { Box, useRun } from './parts';

const TONE: Record<QualityAdvice['tone'], string> = {
  bad: 'border-[#fecdd3] bg-gradient-to-r from-[#fff1f2] to-surface',
  warn: 'border-[#fde68a] bg-gradient-to-r from-[#fffbeb] to-surface',
  good: 'border-[#a7f3d0] bg-gradient-to-r from-[#ecfdf5] to-surface',
};
const DOT: Record<QualityAdvice['tone'], string> = { bad: '#e11d48', warn: '#f59e0b', good: '#10b981' };

/** "What to fix today": rule-based cards, biggest point loss first; checks that pass fold into green ticks. */
export function TodayFixes({
  p,
  data,
  panelName,
  canReview,
  canComms,
  canDrill,
  onShowMembers,
}: {
  p: PanelQuality;
  data: Overview;
  panelName: (c: string) => string;
  canReview: boolean;
  canComms: boolean;
  canDrill: boolean;
  onShowMembers: (check: string) => void;
}) {
  const { pending, run } = useRun();
  const [fix, setFix] = useState<{
    affected: number;
    sample: { sourceMember: string; country: string; timezone: string }[];
  } | null>(null);
  const [dups, setDups] = useState<Awaited<ReturnType<typeof loadDuplicates>> | null>(null);
  const passing = data.checks.filter((c) => !(p.checks[c.key] ?? 0));
  const fixWaiting = data.fixes.some((f) => f.panel === p.panel && f.status === 'draft');
  const remind = () =>
    run(
      () => draftQualityReminder(p.panel),
      (d) => d.note,
    );
  return (
    <Box
      id="today"
      title="What to fix today"
      icon={Lightbulb}
      from="#fbbf24"
      to="#f97316"
      hint={`${panelName(p.panel)} · rule-based, the biggest point loss first. Nothing changes until someone approves.`}
    >
      <ul className="space-y-2">
        {p.advice.map((a, i) => (
          <li
            key={`${a.id}-${i}`}
            className={`rise rounded-2xl border p-3 ${TONE[a.tone]}`}
            style={{ animationDelay: `${i * 60}ms` }}
          >
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 text-lg leading-none" aria-hidden>
                {a.check
                  ? (CHECK_HELP[a.check]?.icon ?? '•')
                  : a.action === 'review'
                    ? '🧑‍⚖️'
                    : a.action === 'expiring'
                      ? '⏳'
                      : a.action === 'goal'
                        ? '🎯'
                        : '✅'}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-[13.5px] font-semibold text-fg">
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ background: DOT[a.tone] }}
                    aria-hidden
                  />
                  {a.title}
                </p>
                <p className="text-[12px] text-fg-2">{a.detail}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {a.action === 'fix_timezone' && canReview ? (
                    fixWaiting ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#fef3c7] px-2.5 py-1 text-[12px] font-medium text-[#92400e]">
                        <Clock className="size-3.5" aria-hidden /> Fix waiting for a second admin
                      </span>
                    ) : (
                      <button
                        className={btn.primary}
                        disabled={pending}
                        onClick={() => run(() => previewFix(p.panel), undefined, setFix)}
                      >
                        <Wand2 className="size-4" aria-hidden /> Preview the fix
                      </button>
                    )
                  ) : null}
                  {a.action === 'duplicates' && canDrill ? (
                    <button
                      className={btn.primary}
                      disabled={pending}
                      onClick={() =>
                        run(
                          () => loadDuplicates(p.panel),
                          undefined,
                          (d) => setDups({ ok: true, data: d }),
                        )
                      }
                    >
                      <Users className="size-4" aria-hidden /> Show the duplicates
                    </button>
                  ) : null}
                  {a.action === 'reminder' && canComms ? (
                    <button className={btn.primary} disabled={pending} onClick={remind}>
                      <BellRing className="size-4" aria-hidden /> Prepare a reminder (draft)
                    </button>
                  ) : null}
                  {a.check && canDrill ? (
                    <button className={btn.secondary} onClick={() => onShowMembers(a.check!)}>
                      <Eye className="size-4" aria-hidden /> See the {a.members ?? ''} members
                    </button>
                  ) : null}
                  {a.action === 'review' || a.action === 'expiring' ? (
                    <a className={btn.secondary} href="#evidence">
                      <ShieldCheck className="size-4" aria-hidden /> Open the proof board
                    </a>
                  ) : null}
                  {a.action === 'goal' ? (
                    <a className={btn.secondary} href="#goals">
                      <Target className="size-4" aria-hidden /> See goals
                    </a>
                  ) : null}
                </div>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {passing.length ? (
        <details className="mt-3 rounded-2xl border border-[#a7f3d0] bg-[#ecfdf5]/60 px-3 py-2 text-[12.5px]">
          <summary className="flex cursor-pointer items-center gap-2 font-medium text-[#047857]">
            <CheckCircle2 className="size-4" aria-hidden /> {passing.length} checks pass for everyone
          </summary>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {passing.map((c) => (
              <li
                key={c.key}
                className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[11.5px] text-[#047857] shadow-soft"
              >
                <CheckCircle2 className="size-3" aria-hidden /> {CHECK_HELP[c.key]?.short ?? c.label}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {fix ? (
        <Modal title="Fill in the time zone from the country" onClose={() => setFix(null)}>
          <p className="text-[13px] text-fg-2">
            <b className="text-fg">{fix.affected}</b> members of {panelName(p.panel)} have no time zone but
            live in a country with only one. This is what would change (first 10, masked ids):
          </p>
          <table className="dt dt-mini mt-3">
            <thead>
              <tr>
                <th className="py-1 font-medium">Member</th>
                <th className="py-1 font-medium">Country</th>
                <th className="py-1 font-medium">Time zone to set</th>
              </tr>
            </thead>
            <tbody>
              {fix.sample.map((s, i) => (
                <tr key={i} className="border-t border-border">
                  <td className="py-1 font-mono">{s.sourceMember}</td>
                  <td className="py-1 uppercase">{s.country}</td>
                  <td className="py-1 font-mono text-[#047857]">{s.timezone}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-[12px] text-fg-2">
            Nothing changes yet. A second admin approves it under “Waiting for approval”. It changes MADP’s
            copy only; the panel keeps its own record.
          </p>
          <div className="mt-3 flex justify-end gap-2">
            <button className={btn.ghost} onClick={() => setFix(null)}>
              Cancel
            </button>
            <button
              className={btn.primary}
              disabled={pending || !fix.affected}
              onClick={() =>
                run(
                  () => draftFix(p.panel),
                  'Saved. A second admin has to approve it.',
                  () => setFix(null),
                )
              }
            >
              <Wand2 className="size-4" aria-hidden /> Ask for approval
            </button>
          </div>
        </Modal>
      ) : null}
      {dups?.ok ? (
        <Modal title="Accounts sharing one e-mail" onClose={() => setDups(null)}>
          <p className="text-[12.5px] text-fg-2">
            Each group is one e-mail address used by two or more {panelName(p.panel)} accounts. The address
            itself is never shown. Open a member, or decide matches in Identity review.
          </p>
          <ul className="mt-3 max-h-[50vh] space-y-2 overflow-y-auto">
            {dups.data.groups.map((g) => (
              <li key={g.group} className="rounded-2xl border border-border p-2.5">
                <p className="mb-1 text-[11.5px] font-semibold text-fg-3">E-mail #{g.group}</p>
                <div className="flex flex-wrap gap-1.5">
                  {g.members.map((m) => (
                    <Link
                      key={m.personId}
                      href={`/panellists/${m.personId}`}
                      className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[12px] hover:border-accent"
                    >
                      <span className="font-mono">{m.sourceMember}</span>
                      <span className="text-fg-3">score {m.qualityScore ?? '—'}</span>
                      {m.inReview ? (
                        <span className="rounded-full bg-[#ede9fe] px-1.5 text-[10.5px] text-[var(--v2-ink)]">
                          in review
                        </span>
                      ) : null}
                    </Link>
                  ))}
                </div>
              </li>
            ))}
            {!dups.data.groups.length ? (
              <li className="text-[12.5px] text-fg-3">No shared e-mails right now.</li>
            ) : null}
          </ul>
          <div className="mt-3 flex justify-end">
            <Link className={btn.primary} href="/identity">
              <Users className="size-4" aria-hidden /> Open Identity review
            </Link>
          </div>
        </Modal>
      ) : null}
    </Box>
  );
}

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[80] grid place-items-center p-4"
      role="dialog"
      aria-modal
      aria-label={title}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <button
        className="absolute inset-0"
        style={{ background: 'rgba(15,23,42,0.45)' }}
        aria-label="Close"
        onClick={onClose}
      />
      <div className="pop-in relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-border bg-surface p-5 shadow-2xl">
        <div className="mb-3 flex items-start gap-2">
          <h2 className="flex-1 text-[16px] font-bold text-fg">{title}</h2>
          <button className={btn.ghost} onClick={onClose} aria-label="Close">
            <X className="size-4" aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
