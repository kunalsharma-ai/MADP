'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, GraduationCap } from 'lucide-react';
import type { StudentPanelState } from '@madp/contracts';
import { SmallModal } from '@/components/small-modal';
import { Toggle } from '@/components/toggle';
import { Badge, Card, CardHeader, btn, fmt, fmtDate, input } from '@/components/ui';
import { FEATURE_HELP } from '@/lib/feature-help';
import { PANEL_TONES } from '@/lib/panel-tones';
import { mixIn } from '@/lib/look';
import { flipStudents } from './actions';

/** One card per panel: are the student questions on there? */
export function StudentSwitches({
  panels,
  names,
  canFlip,
}: {
  panels: StudentPanelState[];
  names: Record<string, string>;
  canFlip: boolean;
}) {
  const [ask, setAsk] = useState<{ panel: StudentPanelState['panel']; enabled: boolean } | null>(null);
  const [reason, setReason] = useState('');
  const [pending, start] = useTransition();
  const nameOf = (p: string) => names[p] ?? p.toUpperCase();
  return (
    <Card>
      <CardHeader
        title="Student questions on the panels"
        info={FEATURE_HELP.studentSwitch}
        hint="One switch per panel. Off means every member is asked exactly as before."
      />
      <ul className="grid gap-3 px-5 py-4 md:grid-cols-3">
        {panels.map((p) => {
          const tint = PANEL_TONES[p.panel]?.[1] ?? 'var(--v1)';
          const on = p.state === 'ready' && p.enabled;
          return (
            <li
              key={p.panel}
              className="grid min-w-0 content-start gap-3 rounded-2xl border border-border bg-surface-2/40 p-4"
            >
              <div className="flex items-center gap-3">
                <span
                  className="grid size-10 shrink-0 place-items-center rounded-xl text-white"
                  style={{ backgroundImage: `linear-gradient(135deg, ${tint}, ${mixIn(tint, 60)})` }}
                >
                  <GraduationCap className="size-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <b className="block truncate text-[14px]">{nameOf(p.panel)}</b>
                  <span className="text-[12px] text-fg-3">
                    {p.state !== 'ready' ? 'Not ready yet' : on ? 'Students are asked' : 'Off'}
                  </span>
                </div>
                {p.state === 'ready' ? (
                  <Toggle
                    on={on}
                    label={`${nameOf(p.panel)}: student questions`}
                    readOnly={!canFlip}
                    pending={ask?.panel === p.panel}
                    onClick={() => {
                      setReason('');
                      setAsk({ panel: p.panel, enabled: !on });
                    }}
                  />
                ) : (
                  <Badge tone="warn">{p.state === 'update_needed' ? 'Update needed' : 'Not connected'}</Badge>
                )}
              </div>
              {p.state === 'ready' ? (
                <p className="text-[12.5px] text-fg-2">
                  <b className="text-fg">{fmt(p.students)}</b> chose Student ·{' '}
                  <b className="text-fg">{fmt(p.questions.filter((q) => q.on).length)}</b> of{' '}
                  {fmt(p.questions.length)} questions on ·{' '}
                  {p.changedAt ? `changed ${fmtDate(p.changedAt)}` : 'never changed'}
                </p>
              ) : (
                <p className="flex gap-2 text-[12.5px] text-fg-2">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
                  <span className="min-w-0 break-words">{p.message}</span>
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {ask ? (
        <SmallModal
          title={`${nameOf(ask.panel)}: switch student questions ${ask.enabled ? 'on' : 'off'}?`}
          onClose={() => setAsk(null)}
        >
          <div className="grid gap-3 text-[13px] text-fg-2">
            {ask.enabled ? (
              <ul className="grid list-disc gap-1.5 pl-5">
                <li>“Student” can be chosen as employment status.</li>
                <li>Students get the study and career questions inside their Education profile.</li>
                <li>
                  They are not asked about company, website, work or personal income any more. Older answers
                  stay saved.
                </li>
                <li>Nothing changes for any other member.</li>
              </ul>
            ) : (
              <p>
                Everybody is asked the old questions again. The answers students already gave stay saved, and
                show again when you switch it on.
              </p>
            )}
            <input
              className={input}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              aria-label="Reason"
              placeholder="Reason (kept in the audit log)"
            />
            <div className="flex justify-end gap-2">
              <button className={btn.secondary} onClick={() => setAsk(null)}>
                Cancel
              </button>
              <button
                className={btn.primary}
                disabled={pending || reason.trim().length < 5}
                onClick={() =>
                  start(async () => {
                    const r = await flipStudents({
                      panels: [ask.panel],
                      enabled: ask.enabled,
                      reason: reason.trim(),
                    });
                    const bad = r.ok ? r.data.panels.find((x) => !x.ok)?.message : r.error;
                    if (bad) return void toast.error(bad);
                    toast.success(
                      `${nameOf(ask.panel)}: student questions are ${ask.enabled ? 'on' : 'off'}`,
                    );
                    setAsk(null);
                  })
                }
              >
                {pending ? 'Saving…' : ask.enabled ? 'Switch on' : 'Switch off'}
              </button>
            </div>
          </div>
        </SmallModal>
      ) : null}
    </Card>
  );
}
