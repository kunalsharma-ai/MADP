'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import type { SocialRewardDecision } from '@madp/contracts';
import { socialRewardCheckLinkAction, socialRewardDecisionAction } from '@/app/social-reward-actions';
import { btn, input } from '@/components/ui';

type Mode = SocialRewardDecision['decision'];
const MODES: Record<Mode, { label: string; ask: string }> = {
  approve: { label: 'Approve', ask: 'Why it is approved (audit log only)' },
  resubmit: { label: 'Ask to correct', ask: 'What the member should correct (they will read this)' },
  reject: { label: 'Reject', ask: 'Why it is rejected (the member will read this)' },
};

export function RewardDecision({
  id,
  points,
  fourEyesAt,
  awaitingPoints,
  due,
}: {
  id: string;
  points: number;
  fourEyesAt: number;
  /** Another admin already asked for this many points; the second approval must be for the same. */
  awaitingPoints: number | null;
  /** The waiting days are over: an approval pays at once. */
  due: boolean;
}) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [reason, setReason] = useState('');
  const [final, setFinal] = useState(String(awaitingPoints ?? points));
  const [pending, start] = useTransition();
  const amount = Number(final);
  const good = Number.isInteger(amount) && amount >= 1 && amount <= 100_000;
  if (!mode)
    return (
      <div className="flex flex-wrap gap-2">
        {(Object.keys(MODES) as Mode[]).map((m) => (
          <button
            key={m}
            type="button"
            className={
              m === 'approve' ? btn.primary : m === 'reject' ? `${btn.ghost} text-danger` : btn.secondary
            }
            onClick={() => setMode(m)}
          >
            {m === 'approve' && awaitingPoints ? 'Approve (second admin)' : MODES[m].label}
          </button>
        ))}
      </div>
    );
  const send = () =>
    start(async () => {
      const why = reason.trim();
      const r = await socialRewardDecisionAction(
        id,
        mode === 'approve'
          ? { decision: mode, points: amount, reason: why }
          : { decision: mode, reason: why },
      );
      if (!r.ok) return void toast.error(r.error);
      toast.success(
        r.waiting
          ? 'Saved. A second admin must approve it too.'
          : mode !== 'approve'
            ? 'Saved. The member sees your reason.'
            : r.credited
              ? `${amount} points credited`
              : due
                ? 'Approved. The points could not go out yet; MADP tries again.'
                : 'Approved. The points go out when the waiting days are over.',
      );
      setMode(null);
      setReason('');
    });
  return (
    <div className="flex flex-col gap-2">
      {mode === 'approve' ? (
        <label className="text-[12.5px] font-medium">
          Final points
          <input
            type="number"
            min={1}
            max={100_000}
            className={`${input} mt-1 w-36`}
            value={final}
            onChange={(e) => setFinal(e.target.value)}
          />
          {good && amount >= fourEyesAt ? (
            <span className="ml-2 text-[12px] font-normal text-accent">needs a second admin</span>
          ) : null}
        </label>
      ) : null}
      <label className="text-[12.5px] font-medium">
        {MODES[mode].ask}
        <textarea
          autoFocus
          rows={2}
          maxLength={500}
          className={`${input} mt-1`}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <div className="flex gap-2">
        <button
          type="button"
          className={btn.primary}
          disabled={pending || reason.trim().length < 5 || (mode === 'approve' && !good)}
          onClick={send}
        >
          {pending ? 'Saving…' : MODES[mode].label}
        </button>
        <button type="button" className={btn.ghost} onClick={() => setMode(null)}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export function CheckLink({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className={btn.ghost}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await socialRewardCheckLinkAction(id);
          if (!r.ok) return void toast.error(r.error);
          if (r.state === 'live') toast.success('The post is public');
          else if (r.state === 'gone') toast.error('The platform says this post does not exist');
          else toast.message('The platform gave no clear answer. Please open the link yourself.');
        })
      }
    >
      {pending ? 'Checking…' : 'Check link now'}
    </button>
  );
}
