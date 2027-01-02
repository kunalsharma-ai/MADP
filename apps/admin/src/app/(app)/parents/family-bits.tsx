'use client';

import { useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { toast } from 'sonner';
import { Eye, MailQuestion, RefreshCw, X } from 'lucide-react';
import {
  PARENT_ASK_GAP_DAYS,
  PARENT_MAX_ASKS,
  type FamilyPanelState,
  type ParentAskResult,
  type ParentAskSkip,
} from '@madp/contracts';
import { Card, CardHeader, btn, fmt, fmtDate, input } from '@/components/ui';
import { askParents, previewAsk, refreshFamily, stopParent } from './actions';

/** When each panel's list was last read, and a button to read it now. */
export function FamilyStatus({ panels }: { panels: FamilyPanelState[] }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface px-4 py-3 text-[13px] shadow-soft">
      {panels.map((p) => (
        <span
          key={p.panel}
          className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-xl border border-border bg-surface-2/60 px-3 py-1"
        >
          <span
            className={`size-2 rounded-full ${errors[p.panel] || !p.supported ? 'bg-warn' : 'bg-teal'}`}
            aria-hidden
          />
          <b>{p.panel.toUpperCase()}</b>
          <span className="text-fg-3">
            {!p.supported ? (
              <>
                needs its new version, then Check contract on{' '}
                <Link className="text-accent hover:underline" href="/panel-connections">
                  Panel connections
                </Link>
              </>
            ) : errors[p.panel] ? (
              errors[p.panel]
            ) : p.lastRefreshAt ? (
              `read ${fmtDate(p.lastRefreshAt)}`
            ) : (
              'not read yet'
            )}
          </span>
        </span>
      ))}
      <button
        className={`${btn.secondary} ml-auto`}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await refreshFamily();
            if (!r.ok) return void toast.error(r.error);
            const bad = r.data.panels.filter((p) => p.error);
            setErrors(Object.fromEntries(bad.map((p) => [p.panel, p.error!])));
            if (bad.length)
              toast.error(`${bad.map((p) => p.panel.toUpperCase()).join(', ')}: could not be read`);
            else toast.success('The lists are up to date');
          })
        }
      >
        <RefreshCw className={`size-4 ${pending ? 'motion-safe:animate-spin' : ''}`} aria-hidden />
        Refresh now
      </button>
    </div>
  );
}

const SKIP: Record<ParentAskSkip, string> = {
  answered: 'already said yes or no',
  limit: `asked ${PARENT_MAX_ASKS} times already`,
  too_soon: `asked less than ${PARENT_ASK_GAP_DAYS} days ago`,
  opted_out: 'opted out of e-mails',
  no_email: 'no usable e-mail',
  demo: 'DEMO parent, never e-mailed',
  sending_off: 'e-mail sending is off, or the day’s limit is reached',
};

/** "Would you like surveys too?": see who would be asked, read the mail, then send. */
export function AskParents({ canSend }: { canSend: boolean }) {
  const [plan, setPlan] = useState<ParentAskResult | null>(null);
  const [mail, setMail] = useState<{ subject: string; html: string } | null>(null);
  const [reason, setReason] = useState('');
  const [pending, start] = useTransition();
  const skipped = Object.entries(plan?.skipped ?? {}) as [ParentAskSkip, number][];
  return (
    <Card>
      <CardHeader
        title="Ask parents if they want surveys too"
        hint={`New parents answer this on the consent page for their teen. This mail is only for those who have not answered yet. Each parent is asked at most ${PARENT_MAX_ASKS} times, ${PARENT_ASK_GAP_DAYS} days apart.`}
      />
      <div className="grid gap-3 px-5 py-4">
        <div className="flex flex-wrap gap-2">
          <button
            className={btn.secondary}
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await previewAsk();
                if (!r.ok) return void toast.error(r.error);
                setMail(r.data);
              })
            }
          >
            <Eye className="size-4" aria-hidden /> See the mail
          </button>
          {canSend ? (
            <button
              className={btn.secondary}
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await askParents(true);
                  if (!r.ok) return void toast.error(r.error);
                  setPlan(r.data);
                })
              }
            >
              <MailQuestion className="size-4" aria-hidden /> Check who can be asked
            </button>
          ) : null}
        </div>
        {plan ? (
          <div className="rise grid gap-3 rounded-2xl border border-border bg-surface-2/50 p-4">
            <p className="text-[14px]">
              <b className="num text-[22px] text-accent">{fmt(plan.asked)}</b>{' '}
              {plan.dryRun
                ? plan.asked === 1
                  ? 'parent can be asked now'
                  : 'parents can be asked now'
                : plan.asked === 1
                  ? 'parent was asked'
                  : 'parents were asked'}
            </p>
            {skipped.length ? (
              <ul className="flex flex-wrap gap-1.5 text-[12px]">
                {skipped.map(([k, n]) => (
                  <li
                    key={k}
                    className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-fg-2"
                  >
                    <b className="num">{fmt(n)}</b> {SKIP[k]}
                  </li>
                ))}
              </ul>
            ) : null}
            {plan.dryRun && plan.asked > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  className={`${input} min-w-0 flex-1 basis-64`}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={500}
                  aria-label="Reason"
                  placeholder="Reason (kept in the audit log)"
                />
                <button
                  className={btn.primary}
                  disabled={pending || reason.trim().length < 5}
                  onClick={() =>
                    start(async () => {
                      const r = await askParents(false, reason.trim());
                      if (!r.ok) return void toast.error(r.error);
                      setPlan(r.data);
                      setReason('');
                      toast.success(`${fmt(r.data.asked)} mails are in the queue`);
                    })
                  }
                >
                  Send to {fmt(plan.asked)}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {mail
        ? createPortal(
            <div
              className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 backdrop-blur-sm"
              onClick={() => setMail(null)}
            >
              <div
                role="dialog"
                aria-label="The mail to parents"
                className="rise flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-lift"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
                  <h3 className="min-w-0 truncate text-sm font-semibold">{mail.subject}</h3>
                  <button className={btn.ghost} onClick={() => setMail(null)} aria-label="Close">
                    <X className="size-4" aria-hidden />
                  </button>
                </div>
                <iframe
                  title="The mail to parents"
                  sandbox=""
                  srcDoc={mail.html}
                  className="h-[72vh] w-full border-0 bg-white"
                />
              </div>
            </div>,
            document.body,
          )
        : null}
    </Card>
  );
}

/** A parent told the team no. There is no "yes" here: only the parent can say it. */
export function StopParent({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button className={btn.ghost} onClick={() => setOpen(true)}>
        Mark as no
      </button>
    );
  return (
    <div className="flex min-w-72 items-center gap-1.5">
      <input
        className={`${input} py-1 text-[12px]`}
        autoFocus
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={500}
        aria-label="Reason"
        placeholder="How did the parent tell you?"
      />
      <button
        className={btn.secondary}
        disabled={pending || reason.trim().length < 5}
        onClick={() =>
          start(async () => {
            const r = await stopParent(id, reason.trim());
            if (!r.ok) return void toast.error(r.error);
            toast.success('No more surveys for this parent');
            setOpen(false);
          })
        }
      >
        Save
      </button>
      <button className={btn.ghost} onClick={() => setOpen(false)}>
        Cancel
      </button>
    </div>
  );
}
