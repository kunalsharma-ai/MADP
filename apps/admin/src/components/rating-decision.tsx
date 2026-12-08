'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { ratingDecisionAction } from '@/app/rating-actions';
import { btn, input } from '@/components/ui';

/**
 * Approve or reject a member rating, each with a reason for the audit log (the panel keeps it too). Approving shows it
 * on the panel's site; rejecting an approved one takes it down. Nothing is e-mailed and no points move.
 */
export function RatingDecision({ id, status }: { id: string; status: 'pending' | 'approved' | 'rejected' }) {
  const [mode, setMode] = useState<'closed' | 'approve' | 'reject'>('closed');
  const [reason, setReason] = useState('');
  const [pending, start] = useTransition();
  if (mode === 'closed')
    return (
      <div className="flex flex-wrap gap-1">
        {status !== 'approved' ? (
          <button className={btn.secondary} onClick={() => setMode('approve')}>
            {status === 'rejected' ? 'Approve after all' : 'Approve'}
          </button>
        ) : null}
        {status !== 'rejected' ? (
          <button className={`${btn.ghost} text-danger`} onClick={() => setMode('reject')}>
            {status === 'approved' ? 'Take down' : 'Reject'}
          </button>
        ) : null}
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
            ? 'Why it can go on the site (kept in the audit log)'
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
              const r = await ratingDecisionAction(id, mode, reason.trim());
              if (!r.ok) return void toast.error(r.error);
              toast.success(
                mode === 'approve'
                  ? 'Approved: the rating now shows on the site'
                  : 'Rejected: hidden from the site',
              );
              setMode('closed');
              setReason('');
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
