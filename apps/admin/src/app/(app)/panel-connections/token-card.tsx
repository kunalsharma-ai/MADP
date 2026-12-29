'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
  CalendarClock,
  Infinity as InfinityIcon,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  TimerReset,
} from 'lucide-react';
import type { PanelConnectionView, PanelTokenPolicy } from '@madp/contracts';
import { btn, fmtDate, input, pill } from '@/components/ui';
import { cn } from '@/lib/cn';
import { TopicInfo } from '@/components/screen-info';
import { unwrap } from '@/lib/result';
import { changeConnectionAction, renewTokenAction } from './actions';

const DAY = 86_400_000;

/** Lifetimes offered as one tap. "Other" takes any number of days from 1 to 3650. */
const LIFETIMES: { label: string; days: number | null }[] = [
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
  { label: '6 months', days: 182 },
  { label: '1 year', days: 365 },
  { label: '2 years', days: 730 },
  { label: 'Never', days: null },
];
const AUTO: { label: string; days: number | null }[] = [
  { label: 'Off', days: null },
  { label: '3 days before', days: 3 },
  { label: '7 days before', days: 7 },
  { label: '14 days before', days: 14 },
  { label: '30 days before', days: 30 },
];

export const lifetimeText = (days: number | null) => {
  if (days === null) return 'Never expires';
  const hit = LIFETIMES.find((l) => l.days === days);
  return hit ? hit.label : `${days} days`;
};

const HELP = {
  why: 'A token that runs out stops the sync and every panel screen. Here you decide how long it lasts, so nobody has to paste a new one every week.',
  where:
    'Panel connections, step 2 of each panel. The panel itself makes the new token; MADP saves it encrypted.',
  how: [
    'Pick how long a token lasts: a number of days, or Never. Never still stops at once if the app is switched off on the panel.',
    'Turn on auto-renew to let MADP get a fresh token a few days before the end, with the same lifetime.',
    'Renew now gets a fresh token at once. The old one keeps working for 10 minutes, then stops.',
    'Changing the lifetime needs your authenticator code, and a second Super Admin when there is one. Renew now needs your code.',
  ],
};

/** Days left as a bar: full at the start of the lifetime, empty at the end. */
function LifeBar({
  expiry,
  lifetimeDays,
}: {
  expiry: PanelConnectionView['syncToken']['expiry'];
  lifetimeDays: number | null;
}) {
  if (!expiry || expiry.kind !== 'date') return null;
  const left = Math.max(0, new Date(expiry.at).getTime() - Date.now());
  const total = (lifetimeDays ?? Math.max(30, Math.ceil(left / DAY))) * DAY;
  const share = Math.max(0.02, Math.min(1, left / total));
  const tone =
    left <= 7 * DAY
      ? 'from-[var(--v4)] to-[#ef4444]'
      : left <= 30 * DAY
        ? 'from-[#f59e0b] to-[var(--v4)]'
        : 'from-[#14b8a6] to-[var(--v1-ink)]';
  return (
    <div className="mt-2" aria-hidden>
      <div className="h-2 overflow-hidden rounded-full bg-surface-2">
        <div
          className={cn('h-full rounded-full bg-gradient-to-r transition-[width] duration-700', tone)}
          style={{ width: `${share * 100}%` }}
        />
      </div>
    </div>
  );
}

function Fact({
  icon,
  label,
  value,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  tone: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-xl border border-border bg-surface px-2.5 py-2">
      <span className={cn('grid size-7 shrink-0 place-items-center rounded-lg text-white', tone)}>
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-medium text-fg-3">{label}</p>
        <p className="text-[12.5px] font-semibold leading-snug text-fg">{value}</p>
      </div>
    </div>
  );
}

/**
 * Token lifetime and renew for one panel (Panel API Contract 1.5.0, admin.token): how long the panel token lasts,
 * auto-renew before the end, and renew now. The token itself is never shown.
 */
export function TokenCard({ connection: c }: { connection: PanelConnectionView }) {
  const t = c.syncToken;
  const [mode, setMode] = useState<'view' | 'policy' | 'renew'>('view');
  const [pending, start] = useTransition();
  const [life, setLife] = useState<number | null | 'other'>(t.policy ? t.policy.lifetimeDays : 90);
  const [other, setOther] = useState('');
  const [auto, setAuto] = useState<number | null>(t.policy ? t.policy.autoRenewDaysBefore : 7);
  if (!t.set) return null;
  const policyPending = c.pending?.fields.includes('tokenPolicy');
  const canRenew = c.canChange && !!t.policy && t.renewOffered && !!c.syncBaseUrl.value;

  const lifetimeDays = life === 'other' ? Number(other) : life;
  const bad =
    life === 'other' &&
    !(Number.isInteger(lifetimeDays) && (lifetimeDays as number) >= 1 && (lifetimeDays as number) <= 3650)
      ? 'Type a whole number of days from 1 to 3650'
      : lifetimeDays !== null && auto !== null && auto >= (lifetimeDays as number)
        ? 'Auto-renew must come before the token ends: pick fewer days'
        : null;

  function savePolicy(f: FormData) {
    start(async () => {
      if (bad) return void toast.error(bad);
      const tokenPolicy: PanelTokenPolicy = {
        lifetimeDays: lifetimeDays as number | null,
        autoRenewDaysBefore: auto,
      };
      try {
        const r = await unwrap(
          changeConnectionAction(c.panel, {
            tokenPolicy,
            reason: String(f.get('reason') ?? '').trim(),
            code: String(f.get('code') ?? '').trim(),
          }),
        );
        toast.success(
          r.status === 'pending'
            ? 'Saved for approval. Another Super Admin approves it on this screen.'
            : `Saved: ${lifetimeText(tokenPolicy.lifetimeDays)}${tokenPolicy.autoRenewDaysBefore ? `, auto-renew ${tokenPolicy.autoRenewDaysBefore} days before the end` : ''}. Use Renew now to get a token with this lifetime.`,
        );
        setMode('view');
      } catch (e) {
        toast.error((e as Error).message);
      }
    });
  }

  function renew(f: FormData) {
    start(async () => {
      try {
        const r = await unwrap(
          renewTokenAction(c.panel, {
            reason: String(f.get('reason') ?? '').trim(),
            code: String(f.get('code') ?? '').trim(),
          }),
        );
        if (r.ok) {
          toast.success(r.message);
          setMode('view');
        } else toast.error(r.message);
      } catch (e) {
        toast.error((e as Error).message);
      }
    });
  }

  return (
    <div className="rise relative mt-2 rounded-2xl border border-border bg-gradient-to-br from-[var(--p1)] via-surface to-[var(--p3)] p-3 has-[[role=dialog]]:z-40 dark:from-surface-2 dark:to-surface">
      <div className="flex items-center gap-2">
        <span className="grid size-8 place-items-center rounded-xl bg-gradient-to-br from-[var(--v1)] to-[var(--v3)] text-white shadow-[0_6px_14px_-8px_rgba(236,72,153,0.9)]">
          <KeyRound className="size-4" />
        </span>
        <p className="text-[13px] font-semibold text-fg">Token lifetime</p>
        <TopicInfo title="Token lifetime" help={HELP} />
      </div>
      <LifeBar expiry={t.expiry} lifetimeDays={t.policy?.lifetimeDays ?? null} />

      <div className="mt-2 grid gap-2">
        <Fact
          icon={
            t.policy?.lifetimeDays === null ? (
              <InfinityIcon className="size-3.5" />
            ) : (
              <CalendarClock className="size-3.5" />
            )
          }
          label="A new token lasts"
          value={t.policy ? lifetimeText(t.policy.lifetimeDays) : 'Not picked yet'}
          tone="bg-gradient-to-br from-[var(--v1)] to-[var(--v2)]"
        />
        <Fact
          icon={<TimerReset className="size-3.5" />}
          label="Auto-renew"
          value={
            t.policy?.autoRenewDaysBefore
              ? t.nextRenewAt
                ? `On, next on ${fmtDate(t.nextRenewAt)}`
                : `On, ${t.policy.autoRenewDaysBefore} days before the end`
              : 'Off'
          }
          tone="bg-gradient-to-br from-[#14b8a6] to-[#0ea5e9]"
        />
      </div>

      {t.lastRenew ? (
        <p
          className={cn(
            'mt-2 flex items-start gap-1.5 text-[11.5px]',
            t.lastRenew.ok ? 'text-teal' : 'text-danger',
          )}
        >
          <ShieldCheck className="mt-px size-3.5 shrink-0" />
          <span>
            Last renew {fmtDate(t.lastRenew.at)}
            {t.lastRenew.auto ? ' (automatic)' : ''}: {t.lastRenew.message}
          </span>
        </p>
      ) : null}
      {!t.renewOffered ? (
        <p className="mt-2 text-[11.5px] text-warn">
          This panel has not offered token renew in its contract check. It needs the panel update (contract
          1.5.0).
        </p>
      ) : null}
      {policyPending ? (
        <p className="mt-2 text-[11.5px] text-warn">
          A new lifetime waits for a second Super Admin (see below).
        </p>
      ) : null}

      {c.canChange && mode === 'view' ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button className={btn.secondary} onClick={() => setMode('policy')} disabled={!!c.pending}>
            <CalendarClock className="size-4" /> {t.policy ? 'Change lifetime' : 'Pick a lifetime'}
          </button>
          <button
            className={btn.primary}
            onClick={() => setMode('renew')}
            disabled={!canRenew}
            title={
              !t.policy
                ? 'Pick a lifetime first'
                : !t.renewOffered
                  ? 'The panel does not offer renew yet'
                  : undefined
            }
          >
            <RefreshCw className="size-4" /> Renew now
          </button>
        </div>
      ) : null}

      {mode === 'policy' ? (
        <form action={savePolicy} className="mt-3 grid gap-3 rounded-xl border border-border bg-surface p-3">
          <div>
            <p className="text-[12px] font-semibold text-fg">How long a new token lasts</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {LIFETIMES.map((l) => (
                <button
                  type="button"
                  key={l.label}
                  className={pill(life === l.days)}
                  onClick={() => setLife(l.days)}
                >
                  {l.days === null ? <InfinityIcon className="size-3.5" /> : null}
                  {l.label}
                </button>
              ))}
              <button type="button" className={pill(life === 'other')} onClick={() => setLife('other')}>
                Other
              </button>
            </div>
            {life === 'other' ? (
              <label className="mt-2 flex items-center gap-2 text-[12px] text-fg-2">
                <input
                  className={cn(input, 'w-28')}
                  inputMode="numeric"
                  value={other}
                  onChange={(e) => setOther(e.target.value.replace(/\D/g, ''))}
                  placeholder="e.g. 45"
                  aria-label="Days"
                />
                days (1 to 3650)
              </label>
            ) : null}
            {life === null ? (
              <p className="mt-1.5 text-[11.5px] text-fg-3">
                The token has no end date. It still stops at once if the MADP app is switched off on the
                panel.
              </p>
            ) : null}
          </div>
          <div>
            <p className="text-[12px] font-semibold text-fg">Renew automatically</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {AUTO.map((a) => (
                <button
                  type="button"
                  key={a.label}
                  className={pill(auto === a.days)}
                  onClick={() => setAuto(a.days)}
                  disabled={life === null && a.days !== null}
                >
                  {a.label}
                </button>
              ))}
            </div>
            {life === null ? (
              <p className="mt-1.5 text-[11.5px] text-fg-3">
                A token that never expires needs no auto-renew.
              </p>
            ) : null}
          </div>
          {bad ? <p className="text-[12px] text-danger">{bad}</p> : null}
          <div className="grid gap-2">
            <input
              name="reason"
              required
              minLength={5}
              placeholder="Why you change it (kept in the audit log)"
              className={input}
            />
            <input
              name="code"
              required
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              placeholder="6-digit code"
              className={input}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={btn.primary} disabled={pending || !!bad}>
              Save lifetime
            </button>
            <button type="button" className={btn.secondary} onClick={() => setMode('view')}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {mode === 'renew' ? (
        <form action={renew} className="mt-3 grid gap-2 rounded-xl border border-border bg-surface p-3">
          <p className="text-[12px] text-fg-2">
            MADP asks {c.name} for a fresh token that lasts{' '}
            <b>{lifetimeText(t.policy?.lifetimeDays ?? null).toLowerCase()}</b> and saves it. The old token
            keeps working for 10 minutes, then stops.
          </p>
          <div className="grid gap-2">
            <input
              name="reason"
              required
              minLength={5}
              placeholder="Why you renew it (kept in the audit log)"
              className={input}
            />
            <input
              name="code"
              required
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              placeholder="6-digit code"
              className={input}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={btn.primary} disabled={pending}>
              <RefreshCw className={cn('size-4', pending && 'animate-spin motion-reduce:animate-none')} />{' '}
              {pending ? 'Renewing…' : 'Renew now'}
            </button>
            <button type="button" className={btn.secondary} onClick={() => setMode('view')}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
