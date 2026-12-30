'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ConnectDoorRow } from '@madp/contracts';
import { joinAccountsAction, pickPanelAction, undoJoinAction } from '@/app/connect-duplicates-actions';
import { btn, input } from '@/components/ui';
import { panelName } from '@/lib/panel-names';
import { AskReason, useChange } from '../connect/parts';

export function JoinAccounts({ a, b }: { a: string; b: string }) {
  const router = useRouter();
  return (
    <AskReason
      label="Make them one account"
      done="They are one account now. You can undo it for 30 days"
      primary
      work={async (reason) => {
        const r = await joinAccountsAction({ a, b, reason });
        if (r.ok) router.push('/connect-duplicates?tab=joined');
        return r;
      }}
    />
  );
}

export const UndoJoin = ({ id }: { id: string }) => (
  <AskReason label="Undo" done="They are two accounts again" work={(reason) => undoJoinAction(id, reason)} />
);

/** Which panel opens SampConnect for one member. Empty: the panel account that was made first. */
export function PickPanel({ row }: { row: ConnectDoorRow }) {
  const { pending, run } = useChange();
  const now = row.chosen?.id ?? '';
  const [to, setTo] = useState(now);
  const [reason, setReason] = useState('');
  const changed = to !== now;
  return (
    <div className="flex w-full min-w-56 flex-col gap-2">
      <select
        className={`${input} py-1.5 text-[13px]`}
        aria-label="Panel that opens SampConnect"
        value={to}
        disabled={pending}
        onChange={(e) => setTo(e.target.value)}
      >
        <option value="">By itself: the first account</option>
        {row.accounts
          .filter((a) => a.active || a.id === now)
          .map((a) => (
            <option key={a.id} value={a.id}>
              Always {panelName(a.panel)}
            </option>
          ))}
      </select>
      {changed ? (
        <div className="flex gap-2">
          <input
            className={`${input} min-w-0 flex-1 py-1.5 text-[13px]`}
            value={reason}
            maxLength={300}
            aria-label="Reason"
            placeholder="Reason"
            onChange={(e) => setReason(e.target.value)}
          />
          <button
            type="button"
            className={btn.primary}
            disabled={pending || reason.trim().length < 5}
            onClick={() =>
              run(
                () =>
                  pickPanelAction({ personId: row.personId, accountId: to || null, reason: reason.trim() }),
                'Saved. SampConnect opens from this panel now',
                () => setReason(''),
              )
            }
          >
            {pending ? 'Saving…' : 'Save'}
          </button>
        </div>
      ) : null}
    </div>
  );
}
