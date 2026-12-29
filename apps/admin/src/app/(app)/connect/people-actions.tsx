'use client';

import { useState } from 'react';
import type { ConnectReport } from '@madp/contracts';
import { personAction, reportAction } from '@/app/connect-actions';
import { btn } from '@/components/ui';
import { AskReason } from './parts';

export function PersonAction({ id, suspended }: { id: string; suspended: boolean }) {
  return (
    <AskReason
      label={suspended ? 'Restore' : 'Suspend'}
      danger={!suspended}
      done={suspended ? 'Restored' : 'Suspended. SampConnect is closed for this person at once.'}
      work={(reason) => personAction(id, suspended ? 'restore' : 'suspend', reason)}
    />
  );
}

export function ReportActions({ report }: { report: ConnectReport }) {
  const act = (action: 'dismiss' | 'remove_content' | 'suspend_user') => (note: string) =>
    reportAction(report.reportId, { action, note });
  return (
    <div className="flex flex-wrap gap-2">
      <AskReason
        minLength={3}
        label="It’s fine"
        done="Closed. A held status is shown again."
        work={act('dismiss')}
      />
      {report.targetType === 'user' || report.targetState !== 'active' ? null : (
        <AskReason minLength={3} label="Remove the content" done="Removed" work={act('remove_content')} />
      )}
      {report.subjectPersonId ? (
        <AskReason
          minLength={3}
          danger
          label="Suspend the person"
          done="Suspended"
          work={act('suspend_user')}
        />
      ) : null}
    </div>
  );
}

/** The photo or video of a reported status, hidden until somebody wants to look. */
export function ReportMedia({ id, status, video }: { id: string; status: string; video: boolean }) {
  const [shown, setShown] = useState(false);
  const [gone, setGone] = useState(false);
  const src = `/connect/reports/${encodeURIComponent(id)}/media?status=${status}`;
  if (gone) return <p className="text-xs text-fg-3">The photo or video is not available any more.</p>;
  if (!shown)
    return (
      <button type="button" className={`${btn.secondary} justify-self-start`} onClick={() => setShown(true)}>
        {video ? 'Show the video' : 'Show the photo'}
      </button>
    );
  const box =
    'max-h-96 max-w-full justify-self-start rounded-xl border border-border bg-surface-2 object-contain';
  return video ? (
    <video src={src} controls className={box} onError={() => setGone(true)} />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element -- served by our own route and never kept
    <img src={src} alt="The reported photo" className={box} onError={() => setGone(true)} />
  );
}
