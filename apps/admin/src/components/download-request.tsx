'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { btn, input } from './ui';

/** Sent to `/downloads/request`: which export, and what it needs. */
export type DownloadPayload = {
  target:
    | 'table'
    | 'document'
    | 'text'
    | 'members'
    | 'audit'
    | 'report'
    | 'question-bank'
    | 'privacy'
    | 'network-template'
    | 'languages';
  [k: string]: unknown;
};

/** Asks for a file. True when the request is with a second admin; errors are shown as a toast. */
export async function requestDownload(payload: DownloadPayload, reason: string): Promise<boolean> {
  try {
    const res = await fetch('/downloads/request', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...payload, reason }),
    });
    if (!res.ok) {
      const b = (await res.json().catch(() => ({}))) as { message?: string };
      toast.error(b.message ?? 'The download request did not work');
      return false;
    }
    window.dispatchEvent(new Event('madp:downloads'));
    toast.success('Sent to a second admin for approval', {
      description: (
        <>
          Your file will be on{' '}
          <Link href="/downloads" className="font-semibold underline">
            Downloads
          </Link>{' '}
          once it is approved.
        </>
      ),
    });
    return true;
  } catch {
    toast.error('The download request did not work. Check your connection and try again.');
    return false;
  }
}

/** The one question before every download: why. */
export function ReasonDialog({
  title,
  onSend,
  onClose,
}: {
  title: string;
  onSend: (reason: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  useEffect(() => field.current?.focus(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        className="pop-in w-full max-w-md rounded-2xl border border-border bg-surface p-5 text-left text-[13px] shadow-2xl"
        onSubmit={async (e) => {
          e.preventDefault();
          e.stopPropagation();
          setBusy(true);
          if (await onSend(reason.trim())) onClose();
          else setBusy(false);
        }}
      >
        <h2 id={id} className="flex items-center gap-2 text-[15px] font-bold text-fg">
          <ShieldCheck className="size-5 text-accent" aria-hidden /> Ask to download
        </h2>
        <p className="mt-1 text-fg-2">
          {title}. A second admin approves it first; then you can download it once, within 24 hours.
        </p>
        <label className="mt-3 block font-semibold text-fg">
          Why do you need this file?
          <input
            ref={field}
            className={`${input} mt-1 font-normal`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
            placeholder="For example: monthly client report"
          />
        </label>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={btn.ghost} onClick={onClose}>
            Cancel
          </button>
          <button className={btn.primary} disabled={busy || reason.trim().length < 5}>
            {busy ? 'Sending…' : 'Send for approval'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

/** A plain button for one fixed file. */
export function RequestDownloadButton({
  payload,
  title,
  className = btn.secondary,
  children,
}: {
  /** The request, or a function that builds it when the reason is sent. */
  payload: DownloadPayload | (() => DownloadPayload);
  title: string;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        {children}
      </button>
      {open ? (
        // React bubbles events through the portal, so clicks in the dialog must not reach the button's own parents
        <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          <ReasonDialog
            title={title}
            onClose={() => setOpen(false)}
            onSend={(reason) => requestDownload(typeof payload === 'function' ? payload() : payload, reason)}
          />
        </span>
      ) : null}
    </>
  );
}
