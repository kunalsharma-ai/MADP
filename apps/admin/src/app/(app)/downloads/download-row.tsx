'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Check, Download, X } from 'lucide-react';
import { toast } from 'sonner';
import type { DownloadRequestView, DownloadState } from '@madp/contracts';
import { usePanels } from '@/components/panels-context';
import { Badge, btn, fmt, fmtDate, input } from '@/components/ui';
import { panelName } from '@/lib/panel-names';
import { unwrap } from '@/lib/result';
import { decideDownloadAction } from './actions';

const STATE: Record<DownloadState, { label: string; tone: 'neutral' | 'teal' | 'warn' | 'danger' }> = {
  pending: { label: 'Waiting for approval', tone: 'warn' },
  approved: { label: 'Approved', tone: 'teal' },
  rejected: { label: 'Rejected', tone: 'danger' },
  downloaded: { label: 'Downloaded', tone: 'neutral' },
  expired: { label: 'Closed, not downloaded', tone: 'neutral' },
};

const size = (b: number) =>
  b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`;

export function DownloadRow({ d }: { d: DownloadRequestView }) {
  const panels = usePanels();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');

  const refresh = () => {
    window.dispatchEvent(new Event('madp:downloads'));
    router.refresh();
  };
  const decide = async (decision: 'approve' | 'reject') => {
    setBusy(true);
    try {
      await unwrap(decideDownloadAction(d.id, { decision, ...(note.trim() ? { note: note.trim() } : {}) }));
      toast.success(decision === 'approve' ? 'Approved. They can download it now.' : 'Rejected. The file is erased.');
      setRejecting(false);
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const take = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/downloads/${d.id}/file`, { method: 'POST' });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { message?: string };
        toast.error(b.message ?? 'The download did not work');
        return;
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = d.fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast.success(`${d.fileName} downloaded`);
    } catch {
      toast.error('The download did not work. Check your connection and try again.');
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const facts = [
    d.brand === 'all' ? 'All panels' : panelName(d.brand, panels),
    d.dataMode === 'demo' ? 'DEMO data' : null,
    d.format.toUpperCase(),
    d.rows === null ? null : `${fmt(d.rows)} rows`,
    size(d.sizeBytes),
  ].filter(Boolean);

  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-3 px-4 py-4 text-[13px]">
      <div className="min-w-0 flex-1 basis-72 space-y-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className="break-words font-semibold text-fg">{d.title}</span>
          <Badge tone={STATE[d.state].tone}>{STATE[d.state].label}</Badge>
          {d.pii ? <Badge tone="danger">Personal data</Badge> : null}
        </p>
        <p className="text-fg-3">{facts.join(' · ')}</p>
        <p className="break-words text-fg-2">
          <span className="font-semibold text-fg">Reason:</span> {d.reason}
        </p>
        {d.scope ? (
          <p className="break-words text-fg-2">
            <span className="font-semibold text-fg">Filters:</span> {d.scope}
          </p>
        ) : null}
        {d.columns.length ? (
          <p className="break-words text-fg-2">
            <span className="font-semibold text-fg">Columns:</span> {d.columns.join(', ')}
          </p>
        ) : null}
        <p className="text-fg-3">
          Asked by {d.mine ? 'you' : (d.requestedBy ?? 'a removed admin')}, {fmtDate(d.requestedAt)}
          {d.decidedAt
            ? `. ${d.state === 'rejected' ? 'Rejected' : 'Approved'} by ${d.decidedBy ?? 'a removed admin'}, ${fmtDate(d.decidedAt)}`
            : ''}
          {d.downloadedAt ? `. Downloaded ${fmtDate(d.downloadedAt)}` : ''}
          {d.state === 'approved' && d.expiresAt ? `. Closes ${fmtDate(d.expiresAt)}` : ''}
        </p>
        {d.decisionNote ? (
          <p className="break-words text-fg-2">
            <span className="font-semibold text-fg">Note:</span> {d.decisionNote}
          </p>
        ) : null}
      </div>
      {d.mine && d.state === 'approved' ? (
        <button className={btn.primary} disabled={busy} onClick={take}>
          <Download className="size-4" aria-hidden /> {busy ? 'Downloading…' : 'Download once'}
        </button>
      ) : null}
      {d.canDecide && !rejecting ? (
        <div className="flex gap-2">
          <button className={btn.primary} disabled={busy} onClick={() => decide('approve')}>
            <Check className="size-4" aria-hidden /> Approve
          </button>
          <button className={btn.secondary} disabled={busy} onClick={() => setRejecting(true)}>
            <X className="size-4" aria-hidden /> Reject
          </button>
        </div>
      ) : null}
      {d.canDecide && rejecting ? (
        <form
          className="flex w-full flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void decide('reject');
          }}
        >
          <label className="min-w-0 flex-1 basis-60 font-semibold text-fg">
            Why do you reject it?
            <input
              autoFocus
              className={`${input} mt-1 font-normal`}
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <button className={btn.primary} disabled={busy || note.trim().length < 5}>
            Reject request
          </button>
          <button type="button" className={btn.ghost} onClick={() => setRejecting(false)}>
            Cancel
          </button>
        </form>
      ) : null}
    </li>
  );
}
