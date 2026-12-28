'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { memberDeleteAction, restoreAction, trashAction } from '@/app/panel-actions';
import { memberMailNote } from '@/lib/member-mail';
import { btn, input } from '@/components/ui';

/**
 * Delete one member (Kunal, 30 Nov 2026). A soft delete: the panel hides the account and blocks sign-in, and nothing
 * is erased. The member can be restored from the Archive page for 30 days. Asks for a reason and a tick first.
 */
export function DeleteMember({
  id,
  name,
  compact = false,
  brand,
}: {
  id: string;
  name: string;
  compact?: boolean;
  /** The member's panel, on a screen that shows several at once. */
  brand?: string;
}) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [sure, setSure] = useState(false);
  const [done, setDone] = useState(false);
  if (done) return <span className="text-[12px] text-fg-3">Deleted (in Archive)</span>;
  if (!open)
    return (
      <button
        className={compact ? `${btn.ghost} text-danger` : `${btn.secondary} text-danger`}
        onClick={() => setOpen(true)}
        aria-label={`Delete ${name}`}
      >
        Delete…
      </button>
    );
  return (
    <div className={`grid gap-1.5 text-[12px] ${compact ? 'w-56' : 'min-w-64'}`}>
      <input
        className={input}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason for deleting"
        aria-label="Reason for deleting"
      />
      <label className="inline-flex items-center gap-1.5">
        <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
        Hide {name} and block sign-in. Restore from Archive within 30 days.
      </label>
      <div className="flex gap-2">
        <button
          className={`${btn.secondary} text-danger`}
          disabled={pending || !sure || reason.trim().length < 5}
          onClick={() =>
            start(async () => {
              const r = await memberDeleteAction(id, 'delete', reason.trim(), brand);
              if (!r.ok) return void toast.error(r.error);
              setDone(true);
              toast.success(`${name} deleted. Restore it from Archive within 30 days.`, {
                description: memberMailNote(r.data.memberMail),
              });
            })
          }
        >
          Delete
        </button>
        <button className={btn.ghost} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** Archive row actions for a deleted member: restore (30 days), or permanent delete (typed DELETE, second admin). */
export function DeletedActions({ id, name, canRestore }: { id: string; name: string; canRestore: boolean }) {
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<null | 'undelete' | 'purge'>(null);
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');
  if (!mode)
    return (
      <div className="flex flex-wrap gap-2">
        {canRestore ? (
          <button className={btn.secondary} onClick={() => setMode('undelete')}>
            Restore…
          </button>
        ) : null}
        <button className={`${btn.ghost} text-danger`} onClick={() => setMode('purge')}>
          Delete permanently…
        </button>
      </div>
    );
  const purge = mode === 'purge';
  const ok = reason.trim().length >= 5 && (!purge || typed === 'DELETE');
  return (
    <div className="grid min-w-64 gap-1.5 text-[12px]">
      <input
        className={input}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder={purge ? 'Reason for the permanent delete' : 'Reason for restoring'}
        aria-label="Reason"
      />
      {purge ? (
        <>
          <p className="text-danger">
            This removes {name}&apos;s account and profile answers for good. It cannot be undone. A different
            admin from the one who deleted the member must do it.
          </p>
          <input
            className={input}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Type DELETE to confirm"
            aria-label="Type DELETE to confirm"
          />
        </>
      ) : null}
      <div className="flex gap-2">
        <button
          className={purge ? `${btn.secondary} text-danger` : btn.primary}
          disabled={pending || !ok}
          onClick={() =>
            start(async () => {
              const r = await memberDeleteAction(id, mode, reason.trim());
              if (!r.ok) return void toast.error(r.error);
              toast.success(purge ? `${name} deleted permanently` : `${name} restored`, {
                description: memberMailNote(r.data.memberMail),
              });
              setMode(null);
            })
          }
        >
          {purge ? 'Delete permanently' : 'Restore'}
        </button>
        <button className={btn.ghost} onClick={() => setMode(null)}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** Restore one member the six-month check archived. */
export function RestoreArchived({ id, name }: { id: string; name: string }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!open)
    return (
      <button className={btn.secondary} onClick={() => setOpen(true)}>
        Restore…
      </button>
    );
  return (
    <div className="grid min-w-64 gap-1.5 text-[12px]">
      <input
        className={input}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason for restoring"
        aria-label="Reason for restoring"
      />
      <div className="flex gap-2">
        <button
          className={btn.primary}
          disabled={pending || reason.trim().length < 5}
          onClick={() =>
            start(async () => {
              const r = await restoreAction([id], reason.trim());
              if (!r.ok) return void toast.error(r.error);
              toast.success(`${name} restored`);
              setOpen(false);
            })
          }
        >
          Restore
        </button>
        <button className={btn.ghost} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/**
 * Delete one piece of console content (an audience, survey, help article, reward...). Soft: it goes to the Archive,
 * where it can be restored for 30 days. Asks for a reason and a tick first.
 */
export function DeleteContent({ kind, id, name }: { kind: string; id: string; name: string }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [sure, setSure] = useState(false);
  const [done, setDone] = useState(false);
  if (done) return <span className="text-[12px] text-fg-3">Deleted (in Archive)</span>;
  if (!open)
    return (
      <button
        className={`${btn.ghost} text-danger`}
        onClick={() => setOpen(true)}
        aria-label={`Delete ${name}`}
      >
        Delete…
      </button>
    );
  return (
    <div className="grid w-56 gap-1.5 text-[12px]">
      <input
        className={input}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason for deleting"
        aria-label="Reason for deleting"
      />
      <label className="inline-flex items-center gap-1.5">
        <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
        Move {name} to Archive (restore within 30 days)
      </label>
      <div className="flex gap-2">
        <button
          className={`${btn.secondary} text-danger`}
          disabled={pending || !sure || reason.trim().length < 5}
          onClick={() =>
            start(async () => {
              const r = await trashAction(kind, id, 'delete', reason.trim());
              if (!r.ok) return void toast.error(r.error);
              setDone(true);
              toast.success(`${name} deleted. Restore it from Archive within 30 days.`);
            })
          }
        >
          Delete
        </button>
        <button className={btn.ghost} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** Archive row actions for deleted content: restore (30 days) or permanent delete (typed DELETE, second admin). */
export function TrashActions({
  kind,
  id,
  name,
  canRestore,
}: {
  kind: string;
  id: string;
  name: string;
  canRestore: boolean;
}) {
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<null | 'restore' | 'purge'>(null);
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');
  if (!mode)
    return (
      <div className="flex flex-wrap gap-2">
        {canRestore ? (
          <button className={btn.secondary} onClick={() => setMode('restore')}>
            Restore…
          </button>
        ) : null}
        <button className={`${btn.ghost} text-danger`} onClick={() => setMode('purge')}>
          Delete permanently…
        </button>
      </div>
    );
  const purge = mode === 'purge';
  const ok = reason.trim().length >= 5 && (!purge || typed === 'DELETE');
  return (
    <div className="grid w-60 gap-1.5 text-[12px]">
      <input
        className={input}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder={purge ? 'Reason for the permanent delete' : 'Reason for restoring'}
        aria-label="Reason"
      />
      {purge ? (
        <>
          <p className="text-danger">
            This removes {name} for good. It cannot be undone. A different admin from the one who deleted it
            must do it.
          </p>
          <input
            className={input}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Type DELETE to confirm"
            aria-label="Type DELETE to confirm"
          />
        </>
      ) : null}
      <div className="flex gap-2">
        <button
          className={purge ? `${btn.secondary} text-danger` : btn.primary}
          disabled={pending || !ok}
          onClick={() =>
            start(async () => {
              const r = await trashAction(kind, id, mode, reason.trim());
              if (!r.ok) return void toast.error(r.error);
              toast.success(purge ? `${name} deleted permanently` : `${name} restored`);
              setMode(null);
            })
          }
        >
          {purge ? 'Delete permanently' : 'Restore'}
        </button>
        <button className={btn.ghost} onClick={() => setMode(null)}>
          Cancel
        </button>
      </div>
    </div>
  );
}
