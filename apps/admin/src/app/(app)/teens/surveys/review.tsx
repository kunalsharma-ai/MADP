'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Check, X } from 'lucide-react';
import type { TeenSurveyRow } from '@madp/contracts';
import { btn, input } from '@/components/ui';
import { decideTeenSurvey } from '../../parents/actions';

/** Approve or reject one survey for teens. Approving needs the tick: no health questions, fit for 13 to 17. */
export function ReviewSurvey({ survey }: { survey: TeenSurveyRow }) {
  const [open, setOpen] = useState<'approve' | 'reject' | null>(null);
  const [checked, setChecked] = useState(false);
  const [reason, setReason] = useState('');
  const [pending, start] = useTransition();
  if (!open)
    return (
      <div className="flex flex-wrap gap-1.5">
        {survey.status !== 'approved' ? (
          <button className={btn.primary} onClick={() => setOpen('approve')}>
            <Check className="size-4" aria-hidden /> Approve
          </button>
        ) : null}
        {survey.status !== 'rejected' ? (
          <button className={btn.secondary} onClick={() => setOpen('reject')}>
            <X className="size-4" aria-hidden /> {survey.status === 'approved' ? 'Stop it' : 'Reject'}
          </button>
        ) : null}
      </div>
    );
  return (
    <div className="grid w-72 max-w-full gap-2 whitespace-normal">
      {open === 'approve' ? (
        <label className="flex items-start gap-2 text-[12.5px]">
          <input
            type="checkbox"
            className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
          />
          I read this survey. It asks nothing about health and suits ages 13 to 17.
        </label>
      ) : (
        <p className="text-[12.5px] text-fg-2">
          No more mails go out, and the survey leaves the teens’ Surveys page.
        </p>
      )}
      <input
        className={`${input} py-1 text-[12px]`}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={500}
        aria-label="Reason"
        placeholder="Reason (kept in the audit log)"
      />
      <div className="flex gap-1.5">
        <button
          className={btn.primary}
          disabled={pending || reason.trim().length < 5 || (open === 'approve' && !checked)}
          onClick={() =>
            start(async () => {
              const r = await decideTeenSurvey(survey.id, open, checked, reason.trim());
              if (!r.ok) return void toast.error(r.error);
              toast.success(
                open === 'approve'
                  ? 'Approved: Supply360 can send it now'
                  : 'Rejected: nothing more is sent to teens',
              );
              setOpen(null);
            })
          }
        >
          {open === 'approve' ? 'Approve' : 'Reject'}
        </button>
        <button className={btn.ghost} onClick={() => setOpen(null)}>
          Cancel
        </button>
      </div>
    </div>
  );
}
