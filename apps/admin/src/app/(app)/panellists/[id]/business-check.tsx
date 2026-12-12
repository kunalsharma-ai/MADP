'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  BadgeCheck,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  CircleX,
  ExternalLink,
  Info,
  RefreshCw,
} from 'lucide-react';
import { Badge, Card, CardHeader, PanelChip, btn, fmtDate, input } from '@/components/ui';
import { Titled } from '../../participation/help';
import { businessDecisionAction, businessRecheckAction } from '@/app/business-check-actions';
import type { PanelCode } from '@madp/contracts';

type Line = { key: string; result: 'pass' | 'warn' | 'fail' | 'info'; text: string };
export type BusinessItem =
  | { panel: string; filled: false }
  | {
      panel: string;
      filled: true;
      website: string | null;
      company: string | null;
      autoStatus: 'verified' | 'needs_review' | 'failed';
      checks: Line[];
      checkedAt: string;
      decision: 'approved' | 'rejected' | 'needs_info' | null;
      decisionReason: string | null;
      decidedBy: string | null;
      decidedAt: string | null;
      changedSinceDecision: boolean;
    };

const AUTO = {
  verified: { label: 'Auto-check: verified', tone: 'teal' },
  needs_review: { label: 'Auto-check: needs review', tone: 'warn' },
  failed: { label: 'Auto-check: failed', tone: 'danger' },
} as const;
const DECISION = {
  approved: { label: 'Approved by admin', tone: 'teal', verb: 'Approve' },
  rejected: { label: 'Rejected by admin', tone: 'danger', verb: 'Reject' },
  needs_info: { label: 'Needs more info', tone: 'warn', verb: 'Needs info' },
} as const;
const LINE_ICON = {
  pass: <CircleCheck className="size-4 shrink-0 text-teal" aria-label="Pass" />,
  warn: <CircleAlert className="size-4 shrink-0 text-warn" aria-label="Look at this" />,
  fail: <CircleX className="size-4 shrink-0 text-danger" aria-label="Failed" />,
  info: <Info className="size-4 shrink-0 text-fg-3" aria-label="For information" />,
};

const HELP = {
  why: 'Business professionals on T2O and MFR give their company name and website. This checks those answers are real, so business surveys reach real professionals.',
  where:
    'The answers come from the panel at each sync. MADP checks them by itself with fixed rules (no AI) a minute or so after they arrive, and keeps the result in MADP only. Nothing is sent to the panel or the member.',
  how: [
    'Auto-check: the address must be a real web address, the domain must exist, the site should open over HTTPS, the company name should match the site, the domain or the work e-mail, and no other member should give the same site.',
    'Verified = every rule passed. Needs review = something is doubtful, so a person should look. Failed = the website cannot be real (bad address or no such domain).',
    'Open the website, then press Approve, Reject or Needs info and write why. Your decision shows above the auto result and is kept in the audit log.',
    'Check again runs the rules now for this member (a few seconds), for example after the member fixed the website.',
    'Not filled = the member has not answered these questions yet; it fills in after they answer and the next sync runs.',
  ],
};

/** A safe link to what the member typed: https only, opened in a new tab without passing anything along. */
function siteHref(v: string | null): string | null {
  if (!v) return null;
  const t = v.trim();
  if (/\s/.test(t)) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export function BusinessCheckCard({ personId, items }: { personId: string; items: BusinessItem[] }) {
  return (
    <Card className="mt-4">
      <CardHeader
        title={<Titled title="Business website & company check" help={HELP} />}
        hint="T2O and MFR business professionals. Automatic rule check, then your decision. Nothing goes to the panel or the member."
      />
      <div className="grid gap-4 px-5 py-4 lg:grid-cols-2">
        {items.map((it) => (
          <PanelCheck key={it.panel} personId={personId} item={it} />
        ))}
      </div>
    </Card>
  );
}

function PanelCheck({ personId, item }: { personId: string; item: BusinessItem }) {
  const router = useRouter();
  const [mode, setMode] = useState<'approved' | 'rejected' | 'needs_info' | null>(null);
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();

  if (!item.filled)
    return (
      <div className="rounded-xl border border-dashed border-border bg-surface-2/40 p-4 text-[13px]">
        <p className="flex items-center gap-2">
          <PanelChip panel={item.panel as PanelCode} />
          <Badge>Not filled</Badge>
        </p>
        <p className="mt-2 text-fg-3">
          No website or company name answer has reached MADP for this panel account yet. It is checked by
          itself once the member answers and the next sync runs.
        </p>
      </div>
    );

  const href = siteHref(item.website);
  const auto = AUTO[item.autoStatus];
  const decided = item.decision ? DECISION[item.decision] : null;

  const recheck = () =>
    start(async () => {
      setMsg(null);
      const r = await businessRecheckAction(personId, item.panel);
      setMsg(r.ok ? { ok: true, text: 'Checked again.' } : { ok: false, text: r.error });
      if (r.ok) router.refresh();
    });
  const save = () =>
    start(async () => {
      if (!mode) return;
      setMsg(null);
      const r = await businessDecisionAction(personId, item.panel, mode, reason.trim());
      if (r.ok) {
        setMsg({ ok: true, text: 'Decision saved and logged.' });
        setMode(null);
        setReason('');
        router.refresh();
      } else setMsg({ ok: false, text: r.error });
    });

  return (
    <div className="min-w-0 rounded-xl border border-border bg-surface p-4 shadow-soft">
      <div className="flex flex-wrap items-center gap-2">
        <PanelChip panel={item.panel as PanelCode} />
        {decided ? (
          <Badge tone={decided.tone}>
            <BadgeCheck className="size-3.5" aria-hidden /> {decided.label}
          </Badge>
        ) : null}
        <Badge tone={decided ? 'neutral' : auto.tone}>{auto.label}</Badge>
      </div>

      <dl className="mt-3 grid gap-2 text-[13px] sm:grid-cols-2">
        <div className="min-w-0 rounded-lg bg-surface-2/60 px-3 py-2">
          <dt className="text-[11px] text-fg-3">Company / organisation name</dt>
          <dd className="mt-0.5 break-words font-medium">
            {item.company ?? <span className="text-fg-3">Not filled</span>}
          </dd>
        </div>
        <div className="min-w-0 rounded-lg bg-surface-2/60 px-3 py-2">
          <dt className="text-[11px] text-fg-3">Website</dt>
          <dd className="mt-0.5 break-all font-medium">
            {item.website ? (
              href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  referrerPolicy="no-referrer"
                  className="inline-flex items-center gap-1 text-accent hover:underline"
                >
                  {item.website} <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                </a>
              ) : (
                item.website
              )
            ) : (
              <span className="text-fg-3">Not filled</span>
            )}
          </dd>
        </div>
      </dl>

      <ul className="mt-3 space-y-1.5 text-[12.5px]">
        {item.checks.map((c) => (
          <li key={c.key} className="flex items-start gap-2">
            {LINE_ICON[c.result]}
            <span className="min-w-0 break-words text-fg-2">{c.text}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11.5px] text-fg-3">Auto-checked {fmtDate(item.checkedAt)}</p>

      {decided ? (
        <div className="mt-3 rounded-lg bg-surface-2/60 px-3 py-2 text-[12.5px]">
          <p>
            <strong>{decided.label}</strong>
            {item.decidedBy ? ` by ${item.decidedBy}` : ''}
            {item.decidedAt ? ` on ${fmtDate(item.decidedAt)}` : ''}
          </p>
          {item.decisionReason ? (
            <p className="mt-0.5 break-words text-fg-2">Reason: {item.decisionReason}</p>
          ) : null}
          {item.changedSinceDecision ? (
            <p className="mt-1 flex items-center gap-1.5 text-warn">
              <CircleHelp className="size-3.5" aria-hidden /> The member changed these answers after this
              decision. Please look again.
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {(['approved', 'rejected', 'needs_info'] as const).map((k) => (
          <button
            key={k}
            type="button"
            disabled={busy}
            onClick={() => {
              setMode(mode === k ? null : k);
              setMsg(null);
            }}
            className={mode === k ? btn.primary : btn.secondary}
            aria-pressed={mode === k}
          >
            {DECISION[k].verb}
          </button>
        ))}
        <button
          type="button"
          disabled={busy}
          onClick={recheck}
          className={btn.ghost}
          title="Run the automatic check again now"
        >
          <RefreshCw className={`size-3.5 ${busy && !mode ? 'animate-spin' : ''}`} aria-hidden /> Check again
        </button>
      </div>

      {mode ? (
        <div className="mt-3 grid gap-2">
          <label className="text-[12px] font-medium text-fg-2" htmlFor={`reason-${item.panel}`}>
            Why? ({DECISION[mode].verb}) · required, kept in the audit log
          </label>
          <textarea
            id={`reason-${item.panel}`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="e.g. Opened the website, company name and address match the member's answers."
            className={input}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || reason.trim().length < 3}
              onClick={save}
              className={btn.primary}
            >
              Save decision
            </button>
            <button type="button" disabled={busy} onClick={() => setMode(null)} className={btn.ghost}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {msg ? (
        <p role="status" className={`mt-2 text-[12.5px] ${msg.ok ? 'text-teal' : 'text-danger'}`}>
          {msg.text}
        </p>
      ) : null}
    </div>
  );
}
