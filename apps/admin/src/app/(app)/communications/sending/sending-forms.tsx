'use client';

import { useState, useTransition, type ReactNode } from 'react';
import { toast } from 'sonner';
import { OctagonX, Send, ShieldCheck } from 'lucide-react';
import { Toggle } from '@/components/toggle';
import { btn, input } from '@/components/ui';
import {
  cancelMailAction,
  manualSendAction,
  sendAutomationNowAction,
  sendCampaignAction,
  setAutomationSendingAction,
  setMasterLiveAction,
  setPanelSendingAction,
  setSupply360LiveAction,
  setTestAddressesAction,
  stopAllAction,
  testSendAction,
  type ManualAnswer,
} from '../../../mail-sending-actions';
import type { Result } from '@/lib/result';

const small = 'rounded-lg border border-border bg-surface px-2 py-1 text-[12px]';

/** Runs an action that returns a Result and toasts the outcome. */
function useRun() {
  const [pending, start] = useTransition();
  const run = <T,>(fn: () => Promise<Result<T>>, ok: (d: T) => string, after?: (d: T) => void) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error);
      toast.success(ok(r.data));
      after?.(r.data);
    });
  return { pending, run };
}

/** Asks for a reason (kept in the audit log) before it runs one change. */
function ReasonBox({
  prompt,
  confirm,
  danger,
  pending,
  onConfirm,
  onCancel,
}: {
  prompt: ReactNode;
  confirm: string;
  danger?: boolean;
  pending: boolean;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState('');
  return (
    <div className={`mt-2 grid gap-2 rounded-xl border p-3 text-[13px] ${danger ? 'border-danger/40 bg-danger/5' : 'border-border bg-surface-2'}`}>
      <div className="text-fg-2">{prompt}</div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          className={`${input} min-w-64 flex-1 py-1.5 text-[13px]`}
          autoFocus
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason (kept in the audit log)"
          maxLength={500}
          aria-label="Reason"
        />
        <button
          className={danger ? `${btn.secondary} border-danger text-danger` : btn.primary}
          disabled={pending || reason.trim().length < 5}
          onClick={() => onConfirm(reason.trim())}
        >
          {confirm}
        </button>
        <button className={btn.ghost} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export function MasterSwitch({ live, canFlip, smtpReady }: { live: boolean; canFlip: boolean; smtpReady: boolean }) {
  const [asking, setAsking] = useState(false);
  const { pending, run } = useRun();
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <Toggle
          on={live}
          label={live ? 'Live sending is on' : 'Live sending is off'}
          readOnly={!canFlip}
          pending={pending || asking}
          disabled={!live && !smtpReady}
          onClick={() => setAsking(true)}
        />
        <span className={`text-sm font-semibold ${live ? 'text-teal' : 'text-fg-2'}`}>{live ? 'Live: mails can go to members' : 'Off: nothing goes to members'}</span>
      </div>
      {!smtpReady && !live ? <p className="mt-1 text-[12px] text-warn">Set and switch on SMTP in Support settings first.</p> : null}
      {asking ? (
        <ReasonBox
          prompt={
            live
              ? 'Turn live sending off? Waiting mails stay in the queue and go when you turn it on again (mails more than 48 hours late are dropped). To cancel them now, use Stop all.'
              : 'Turn live sending on? Mails then go to real members, but only for brands whose own switch is on, and only automations whose own switch is on.'
          }
          confirm={live ? 'Turn off' : 'Turn on'}
          danger={!live}
          pending={pending}
          onCancel={() => setAsking(false)}
          onConfirm={(reason) =>
            run(() => setMasterLiveAction(!live, reason), (d) => (d.live ? 'Live sending is on' : 'Live sending is off'), () => setAsking(false))
          }
        />
      ) : null}
    </div>
  );
}

export function StopAll({ canSend, queued }: { canSend: boolean; queued: number }) {
  const [asking, setAsking] = useState(false);
  const { pending, run } = useRun();
  if (!canSend) return null;
  return (
    <div>
      <button className={`${btn.secondary} border-danger/60 text-danger`} onClick={() => setAsking(true)} disabled={pending}>
        <OctagonX className="size-4" aria-hidden /> Stop all sending
      </button>
      {asking ? (
        <ReasonBox
          prompt={`Stop everything now: live sending goes off and ${queued} waiting mail${queued === 1 ? '' : 's'} are cancelled. Nothing more is sent until you turn it on again.`}
          confirm="Stop all"
          danger
          pending={pending}
          onCancel={() => setAsking(false)}
          onConfirm={(reason) =>
            run(() => stopAllAction(reason), (d) => `Stopped. ${d.cancelled} waiting mails cancelled.`, () => setAsking(false))
          }
        />
      ) : null}
    </div>
  );
}

export function Supply360Switch({ live, canFlip }: { live: boolean; canFlip: boolean }) {
  const [asking, setAsking] = useState(false);
  const { pending, run } = useRun();
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <Toggle
          on={live}
          label={`Supply360 survey invites: ${live ? 'on' : 'off'}`}
          readOnly={!canFlip}
          pending={pending || asking}
          onClick={() => setAsking(true)}
        />
        <span className="text-[13px] text-fg-2">{live ? 'On' : 'Off'}</span>
      </div>
      {asking ? (
        <ReasonBox
          prompt={
            live
              ? 'Turn Supply360 survey invites off? Waiting ones wait (dropped after 48 hours) and MADP takes no new ones.'
              : 'Turn Supply360 survey invites on? Members get survey mails while the master switch and their brand are on too.'
          }
          confirm="Save"
          danger={!live}
          pending={pending}
          onCancel={() => setAsking(false)}
          onConfirm={(reason) => run(() => setSupply360LiveAction(!live, reason), () => 'Saved', () => setAsking(false))}
        />
      ) : null}
    </div>
  );
}

export function PanelSending({
  panel,
  name,
  live,
  dailyLimit,
  canFlip,
}: {
  panel: string;
  name: string;
  live: boolean;
  dailyLimit: number;
  canFlip: boolean;
}) {
  const [asking, setAsking] = useState<null | { live?: boolean; dailyLimit?: number }>(null);
  const [limit, setLimit] = useState(dailyLimit);
  const { pending, run } = useRun();
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <Toggle
          on={live}
          label={`${name}: ${live ? 'live' : 'off'}`}
          readOnly={!canFlip}
          pending={pending || !!asking}
          onClick={() => setAsking({ live: !live })}
        />
        <span className="text-[13px] text-fg-2">{live ? 'Live' : 'Off'}</span>
        <label className="ml-auto flex items-center gap-1.5 text-[12px] text-fg-2">
          At most
          <input
            type="number"
            min={1}
            max={200000}
            value={limit}
            disabled={!canFlip}
            onChange={(e) => setLimit(Number(e.target.value) || 1)}
            className={`${small} w-24`}
            aria-label={`${name}: most mails in 24 hours`}
          />
          a day
        </label>
        {canFlip && limit !== dailyLimit ? (
          <button className={btn.ghost} onClick={() => setAsking({ dailyLimit: limit })}>
            Save
          </button>
        ) : null}
      </div>
      {asking ? (
        <ReasonBox
          prompt={
            asking.live === undefined
              ? `Set ${name}'s daily limit to ${asking.dailyLimit} mails?`
              : asking.live
                ? `Turn ${name} live? Its mails go to members while the master switch is on too.`
                : `Turn ${name} off? Its waiting mails wait (dropped after 48 hours).`
          }
          confirm="Save"
          danger={asking.live === true}
          pending={pending}
          onCancel={() => setAsking(null)}
          onConfirm={(reason) =>
            run(() => setPanelSendingAction(panel, asking, reason), () => 'Saved', () => setAsking(null))
          }
        />
      ) : null}
    </div>
  );
}

export function TestAddresses({ addresses, canFlip }: { addresses: string[]; canFlip: boolean }) {
  const [text, setText] = useState(addresses.join(', '));
  const [asking, setAsking] = useState(false);
  const { pending, run } = useRun();
  const list = text
    .split(/[\s,;]+/)
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  return (
    <div className="grid gap-2">
      <textarea
        className={`${input} min-h-16 text-[13px]`}
        value={text}
        disabled={!canFlip}
        onChange={(e) => setText(e.target.value)}
        placeholder="you@yourcompany.com, team@yourcompany.com"
        aria-label="Test addresses"
      />
      {canFlip ? (
        <div>
          <button className={btn.secondary} disabled={pending || list.join(',') === addresses.join(',')} onClick={() => setAsking(true)}>
            Save test list
          </button>
        </div>
      ) : null}
      {asking ? (
        <ReasonBox
          prompt={`Save ${list.length} test address${list.length === 1 ? '' : 'es'}? Test mails go only to these.`}
          confirm="Save"
          pending={pending}
          onCancel={() => setAsking(false)}
          onConfirm={(reason) => run(() => setTestAddressesAction(list, reason), () => 'Test list saved', () => setAsking(false))}
        />
      ) : null}
    </div>
  );
}

export interface VersionOption {
  id: string;
  panel: string;
  label: string;
}

export function TestSend({ versions, addresses }: { versions: VersionOption[]; addresses: string[] }) {
  const [version, setVersion] = useState(versions[0]?.id ?? '');
  const [to, setTo] = useState(addresses[0] ?? '');
  const { pending, run } = useRun();
  if (!versions.length) return <p className="text-[13px] text-fg-3">No templates yet.</p>;
  if (!addresses.length) return <p className="text-[13px] text-fg-3">Add a test address first.</p>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select className={`${small} max-w-80`} value={version} onChange={(e) => setVersion(e.target.value)} aria-label="Template">
        {versions.map((v) => (
          <option key={v.id} value={v.id}>
            {v.label}
          </option>
        ))}
      </select>
      <select className={small} value={to} onChange={(e) => setTo(e.target.value)} aria-label="Send to">
        {addresses.map((a) => (
          <option key={a}>{a}</option>
        ))}
      </select>
      <button
        className={btn.secondary}
        disabled={pending}
        onClick={() =>
          run(
            () => testSendAction(version, to),
            (d) => (d.status === 'sent' ? `Test mail sent to ${to}` : `Not sent: ${d.error ?? d.status}`),
          )
        }
      >
        <Send className="size-4" aria-hidden /> Send test mail
      </button>
    </div>
  );
}

const STOP_LABELS: Record<string, string> = {
  membership_not_active: 'membership not active',
  minor_excluded: 'a minor (teens are never e-mailed)',
  parent_not_listed: 'parent of no teen on the panel',
  teen_permission_missing: 'no active permission from a parent',
  teen_age: 'not 13 to 17 years old',
  no_consent: 'no consent on record (marketing mail needs the opt-in)',
  no_email: 'no usable e-mail',
  opted_out: 'opted out',
  bounced_or_complained: 'bounced or complained before',
  frequency_cap_week: 'weekly limit reached',
  frequency_cap_month: 'monthly limit reached',
};

export function ManualSend({ versions, canSend }: { versions: VersionOption[]; canSend: boolean }) {
  const panels = [...new Set(versions.map((v) => v.panel))];
  const [panel, setPanel] = useState(panels[0] ?? '');
  const own = versions.filter((v) => v.panel === panel);
  const [version, setVersion] = useState(own[0]?.id ?? '');
  const [member, setMember] = useState('');
  const [reason, setReason] = useState('');
  const [answer, setAnswer] = useState<ManualAnswer | null>(null);
  const { pending, run } = useRun();
  if (!canSend) return <p className="text-[13px] text-fg-3">Sending by hand needs the communications approve permission.</p>;
  if (!versions.length) return <p className="text-[13px] text-fg-3">Approve a template first.</p>;
  const body = { panel, templateVersionId: version, member: member.trim(), reason: reason.trim() };
  const ready = !!version && body.member.length >= 3 && body.reason.length >= 5;
  return (
    <div className="grid gap-2 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <select
          className={small}
          value={panel}
          onChange={(e) => {
            setPanel(e.target.value);
            setVersion(versions.find((v) => v.panel === e.target.value)?.id ?? '');
            setAnswer(null);
          }}
          aria-label="Brand"
        >
          {panels.map((p) => (
            <option key={p} value={p}>
              {p.toUpperCase()}
            </option>
          ))}
        </select>
        <select className={`${small} max-w-80`} value={version} onChange={(e) => (setVersion(e.target.value), setAnswer(null))} aria-label="Template">
          {own.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label}
            </option>
          ))}
        </select>
      </div>
      <input
        className={`${input} py-1.5 text-[13px]`}
        value={member}
        onChange={(e) => (setMember(e.target.value), setAnswer(null))}
        placeholder="Member's registered e-mail, MADP member id or panel member id"
        aria-label="Member"
      />
      <input
        className={`${input} py-1.5 text-[13px]`}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason (kept in the audit log)"
        maxLength={500}
        aria-label="Reason"
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          className={btn.secondary}
          disabled={pending || !ready}
          onClick={() => run(() => manualSendAction({ ...body, preview: true }), () => 'Checked', setAnswer)}
        >
          <ShieldCheck className="size-4" aria-hidden /> Check first
        </button>
        <button
          className={btn.primary}
          disabled={pending || !ready || !answer?.wouldSend || !answer.live}
          onClick={() =>
            run(
              () => manualSendAction({ ...body, preview: false }),
              (d) => `Queued for ${d.to ?? 'the member'}`,
              () => setAnswer(null),
            )
          }
        >
          <Send className="size-4" aria-hidden /> Send
        </button>
      </div>
      {answer ? (
        <p className={`rounded-lg px-3 py-2 ${answer.wouldSend ? 'bg-teal/10 text-fg' : 'bg-warn/10 text-fg'}`}>
          {answer.to ?? 'The member'}:{' '}
          {answer.wouldSend
            ? `would get it${answer.notBefore ? ` from ${new Date(answer.notBefore).toLocaleString('en-GB')}` : ''} (quiet hours kept).`
            : `would not get it: ${STOP_LABELS[answer.stoppedBy ?? ''] ?? answer.stoppedBy}.`}
          {answer.demo ? ' This is a DEMO member: DEMO members are never e-mailed.' : ''}
          {!answer.live ? ' Live sending is off for this brand, so Send stays locked.' : ''}
        </p>
      ) : null}
    </div>
  );
}

export function CancelMail({ id }: { id: string }) {
  const [asking, setAsking] = useState(false);
  const { pending, run } = useRun();
  if (!asking)
    return (
      <button className={`${btn.ghost} text-danger`} onClick={() => setAsking(true)}>
        Cancel
      </button>
    );
  return (
    <ReasonBox
      prompt="Cancel this mail?"
      confirm="Cancel mail"
      danger
      pending={pending}
      onCancel={() => setAsking(false)}
      onConfirm={(reason) => run(() => cancelMailAction(id, reason), () => 'Cancelled', () => setAsking(false))}
    />
  );
}

/** On a campaign: send it for real, after its dry run. */
export function CampaignSendButton({ id, live }: { id: string; live: boolean }) {
  const [asking, setAsking] = useState(false);
  const { pending, run } = useRun();
  return (
    <>
      <button
        className={btn.secondary}
        disabled={pending || !live}
        title={live ? 'Send to every member who passes the rules' : 'Turn on live sending for this brand in Sending control first'}
        onClick={() => setAsking(true)}
      >
        <Send className="size-4" aria-hidden /> Send now
      </button>
      {asking ? (
        <ReasonBox
          prompt="Send this campaign to real members now? Only members who pass consent, opt-out, teen, frequency and quiet-hour rules get it. Run a dry run first to see the count."
          confirm="Send to members"
          danger
          pending={pending}
          onCancel={() => setAsking(false)}
          onConfirm={(reason) =>
            run(() => sendCampaignAction(id, reason), (d) => `Queued ${d.queued} of ${d.audience} members`, () => setAsking(false))
          }
        />
      ) : null}
    </>
  );
}

/** On an automation: its own Live switch, steps to skip, and Send now. */
export function AutomationSending({
  id,
  live,
  skipSteps,
  steps,
  active,
  brandLive,
  canFlip,
  canSend,
}: {
  id: string;
  live: boolean;
  skipSteps: number[];
  steps: number[];
  active: boolean;
  brandLive: boolean;
  canFlip: boolean;
  canSend: boolean;
}) {
  const [asking, setAsking] = useState<null | { live?: boolean; skipSteps?: number[]; now?: boolean }>(null);
  const { pending, run } = useRun();
  return (
    <div className="mt-2 rounded-xl border border-border bg-surface-2/60 px-3 py-2 text-[12px]">
      <div className="flex flex-wrap items-center gap-3">
        <Toggle
          size="sm"
          on={live}
          label={live ? 'Sends for real' : 'Dry runs only'}
          readOnly={!canFlip}
          disabled={!active && !live}
          pending={pending || !!asking}
          onClick={() => setAsking({ live: !live })}
        />
        <span className="font-medium">{live ? (brandLive ? 'Sending every hour' : 'Live, but the brand or master switch is off') : 'Dry runs only'}</span>
        <span className="flex flex-wrap items-center gap-2 text-fg-2">
          Steps:
          {steps.map((d) => {
            const skipped = skipSteps.includes(d);
            return (
              <label key={d} className="inline-flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={!skipped}
                  disabled={!canFlip || pending}
                  onChange={() =>
                    setAsking({ skipSteps: skipped ? skipSteps.filter((x) => x !== d) : [...skipSteps, d] })
                  }
                />
                day {d}
                {skipped ? <span className="text-warn">(skipped)</span> : null}
              </label>
            );
          })}
        </span>
        {canSend ? (
          <button className={`${btn.ghost} ml-auto`} disabled={pending || !live || !brandLive} onClick={() => setAsking({ now: true })}>
            <Send className="size-3.5" aria-hidden /> Send now
          </button>
        ) : null}
      </div>
      {asking ? (
        <ReasonBox
          prompt={
            asking.now
              ? 'Run it now for real? Members who are due get their step (each step once; rules and quiet hours kept).'
              : asking.live === true
                ? 'Turn this automation live? It then sends every hour while the brand and master switches are on.'
                : asking.live === false
                  ? 'Back to dry runs only? Its waiting mails are cancelled.'
                  : 'Change which steps are sent? Waiting mails of a skipped step are cancelled.'
          }
          confirm={asking.now ? 'Send now' : 'Save'}
          danger={asking.now || asking.live === true}
          pending={pending}
          onCancel={() => setAsking(null)}
          onConfirm={(reason) =>
            asking.now
              ? run(() => sendAutomationNowAction(id, reason), (d) => `Queued ${d.queued ?? 0} mails`, () => setAsking(null))
              : run(
                  () => setAutomationSendingAction(id, { live: asking.live, skipSteps: asking.skipSteps }, reason),
                  (d) => (d.cancelled ? `Saved; ${d.cancelled} waiting mails cancelled` : 'Saved'),
                  () => setAsking(null),
                )
          }
        />
      ) : null}
    </div>
  );
}
