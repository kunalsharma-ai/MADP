'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { socialFollowDecisionAction, socialFollowRefreshAction } from '@/app/social-follow-actions';
import { btn, input } from '@/components/ui';

/**
 * Approve or reject a waiting social follow request, each with a reason for the audit log (the panel keeps it too).
 * Approving credits the page's points once on the panel; at or above the brand's four-eyes amount it waits for a second
 * admin first. Nothing is e-mailed.
 */
export function SocialFollowDecision({
  id,
  points,
  waitingOnOther,
}: {
  id: string;
  points: number;
  /** Someone already asked for approval; this admin's approve is the second one. */
  waitingOnOther?: boolean;
}) {
  const [mode, setMode] = useState<'closed' | 'approve' | 'reject'>('closed');
  const [reason, setReason] = useState('');
  const [pending, start] = useTransition();
  if (mode === 'closed')
    return (
      <div className="flex flex-wrap gap-1">
        <button className={btn.secondary} onClick={() => setMode('approve')}>
          {waitingOnOther ? 'Approve (second admin)' : `Approve +${points}`}
        </button>
        <button className={`${btn.ghost} text-danger`} onClick={() => setMode('reject')}>
          Reject
        </button>
      </div>
    );
  return (
    <div className="flex min-w-72 flex-col gap-1.5">
      <input
        className={`${input} py-1 text-[12px]`}
        autoFocus
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder={
          mode === 'approve'
            ? 'Why it is verified (kept in the audit log)'
            : 'Why it is rejected (kept in the audit log)'
        }
        maxLength={500}
      />
      <div className="flex gap-1.5">
        <button
          className={mode === 'approve' ? btn.primary : btn.secondary}
          disabled={pending || reason.trim().length < 5}
          onClick={() =>
            start(async () => {
              const r = await socialFollowDecisionAction(id, mode, reason.trim());
              if (!r.ok) return void toast.error(r.error);
              toast.success(
                r.waiting
                  ? 'Saved. A second admin must approve it before the points are added.'
                  : mode === 'approve'
                    ? `Approved: +${points} points credited on the panel`
                    : 'Rejected',
              );
              setMode('closed');
            })
          }
        >
          {mode === 'approve' ? 'Approve' : 'Reject'}
        </button>
        <button className={btn.ghost} onClick={() => setMode('closed')}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** Reads every request of the brand into MADP's copy, so the Panellists "social follow verified" filter is current. */
export function SocialFollowRefresh() {
  const [pending, start] = useTransition();
  return (
    <button
      className={btn.secondary}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await socialFollowRefreshAction();
          if (!r.ok) return void toast.error(r.error);
          toast.success(`Read ${r.read} of ${r.total} requests from the panel`);
        })
      }
    >
      {pending ? 'Refreshing…' : 'Refresh from the panel'}
    </button>
  );
}
