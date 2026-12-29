'use client';

import type { ConnectReport } from '@madp/contracts';
import { personAction, reportAction } from '@/app/connect-actions';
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
      <AskReason minLength={3} label="Nothing wrong" done="Closed" work={act('dismiss')} />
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
