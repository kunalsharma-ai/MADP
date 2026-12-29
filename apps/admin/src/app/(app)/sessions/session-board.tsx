'use client';

import { useEffect, useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import type { AdminSessionRow, SessionPolicy } from '@madp/contracts';
import {
  AlertTriangle,
  Check,
  Clock,
  Infinity as InfinityIcon,
  LogOut,
  Monitor,
  ShieldCheck,
  Smartphone,
  Timer,
  Users,
} from 'lucide-react';
import { CountUp, TiltCard } from '@/components/dashboard/fx';
import { TopicInfo } from '@/components/screen-info';
import { Badge, btn, fmtDate, input } from '@/components/ui';
import { cn } from '@/lib/cn';
import { revokeAction, savePolicyAction } from './actions';

const IDLE = [15, 30, 60, 120, 480, 1440, null] as const;
const LIFE = [480, 720, 1440, 10_080, 43_200, 525_600, null] as const;

export function minutesText(m: number | null) {
  if (m === null) return 'Never';
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${+(m / 60).toFixed(1)} hour${m === 60 ? '' : 's'}`;
  const d = +(m / 1440).toFixed(1);
  return d === 365 ? '1 year' : `${d} day${d === 1 ? '' : 's'}`;
}

function ago(iso: string, now: number | null) {
  if (now === null) return fmtDate(iso);
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} hr ago` : `${Math.round(h / 24)} days ago`;
}

function device(ua: string | null) {
  const u = (ua ?? '').toLowerCase();
  const phone = /iphone|android|mobile/.test(u);
  const browser = /edg\//.test(u)
    ? 'Edge'
    : /chrome\//.test(u)
      ? 'Chrome'
      : /firefox\//.test(u)
        ? 'Firefox'
        : /safari\//.test(u)
          ? 'Safari'
          : 'Browser';
  const os = /windows/.test(u)
    ? 'Windows'
    : /mac os/.test(u)
      ? 'Mac'
      : /android/.test(u)
        ? 'Android'
        : /iphone|ipad/.test(u)
          ? 'iPhone'
          : /linux/.test(u)
            ? 'Linux'
            : '';
  return { phone, label: [browser, os].filter(Boolean).join(' on ') };
}

export function SessionBoard({ policy, sessions }: { policy: SessionPolicy; sessions: AdminSessionRow[] }) {
  const router = useRouter();
  const [idle, setIdle] = useState<number | null>(policy.idleMinutes);
  const [life, setLife] = useState<number | null>(policy.lifetimeMinutes);
  const [reason, setReason] = useState('');
  const [pending, start] = useTransition();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const changed = idle !== policy.idleMinutes || life !== policy.lifetimeMinutes;
  const bad = idle !== null && life !== null && idle > life;
  const people = new Set(sessions.map((s) => s.adminId)).size;

  const save = () =>
    start(async () => {
      const r = await savePolicyAction(idle, life, reason.trim());
      if (!r.ok) return void toast.error(r.error);
      toast.success('Saved. It applies to everyone, including people signed in now.');
      setReason('');
      router.refresh();
    });

  return (
    <div className="grid gap-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Tile
          icon={Timer}
          from="var(--v1)"
          to="var(--v2)"
          label="Sign out after no activity"
          value={minutesText(policy.idleMinutes)}
        />
        <Tile
          icon={Clock}
          from="#0ea5e9"
          to="#10b981"
          label="A sign-in lasts at most"
          value={minutesText(policy.lifetimeMinutes)}
        />
        <Tile
          icon={Users}
          from="#f97316"
          to="var(--v3)"
          label="Signed in now"
          value={
            <>
              <CountUp value={sessions.length} />{' '}
              <span className="text-[13px] font-medium text-fg-3">
                sessions, {people} {people === 1 ? 'person' : 'people'}
              </span>
            </>
          }
        />
      </div>

      <section className="rise relative rounded-2xl border border-border/80 bg-surface p-5 shadow-soft has-[[role=dialog]]:z-40">
        <header className="mb-4 flex flex-wrap items-center gap-2">
          <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-[var(--v1)] to-[var(--v2)] text-white shadow-lift">
            <ShieldCheck className="size-5" aria-hidden />
          </span>
          <h2 className="text-[16px] font-semibold text-fg">Console sign-in</h2>
          <TopicInfo
            title="Console sign-in"
            help={{
              why: 'Short limits protect the console if someone leaves a laptop open; long limits save signing in again and again.',
              where:
                'These limits apply to every MADP admin, on every brand, and to people already signed in.',
              how: [
                'Pick how long someone may be idle, and how long one sign-in may last at most.',
                '“Never” turns that limit off. Sign out still works, and you can sign anyone out below.',
                'Give a reason and save. The change is in the audit log.',
              ],
            }}
          />
          <span className="ml-auto text-[12px] text-fg-3">
            {policy.updatedAt
              ? `Last changed ${fmtDate(policy.updatedAt)}${policy.updatedBy ? ` by ${policy.updatedBy}` : ''}`
              : `Using the server defaults (${minutesText(policy.defaults.idleMinutes)} idle, ${minutesText(policy.defaults.lifetimeMinutes)} at most)`}
          </span>
        </header>
        <div className="grid gap-5 lg:grid-cols-2">
          <Picker
            title="Sign out after no activity"
            hint="No click or page load for this long ends the session."
            options={IDLE}
            value={idle}
            onChange={setIdle}
            min={5}
            max={43_200}
          />
          <Picker
            title="A sign-in lasts at most"
            hint="Even when active, people sign in again after this long."
            options={LIFE}
            value={life}
            onChange={setLife}
            min={15}
            max={525_600}
          />
        </div>
        {idle === null || life === null ? (
          <p className="pop mt-4 flex items-start gap-2 rounded-xl border border-warn/30 bg-warn-soft px-3 py-2.5 text-[13px] text-warn">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              <b>Never</b> means a session{' '}
              {idle === null && life === null
                ? 'never ends on its own'
                : idle === null
                  ? 'is not ended for being idle'
                  : 'has no time limit'}
              . Anyone with an open laptop or a copied cookie stays signed in until they sign out or you sign
              them out here. Two-factor sign-in still protects new sign-ins.
            </span>
          </p>
        ) : null}
        {bad ? (
          <p className="mt-3 text-[13px] text-danger">
            The idle time cannot be longer than the whole sign-in.
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why are you changing it? (kept in the audit log)"
            aria-label="Reason"
            className={`${input} max-w-md flex-1`}
          />
          <button
            type="button"
            className={btn.primary}
            disabled={!changed || bad || reason.trim().length < 3 || pending}
            onClick={save}
          >
            <Check className="size-4" aria-hidden /> Save for everyone
          </button>
          {changed ? (
            <button
              type="button"
              className={btn.ghost}
              onClick={() => {
                setIdle(policy.idleMinutes);
                setLife(policy.lifetimeMinutes);
              }}
            >
              Undo
            </button>
          ) : null}
        </div>
      </section>

      <Sessions sessions={sessions} now={now} />
    </div>
  );
}

function Tile({
  icon: Icon,
  from,
  to,
  label,
  value,
}: {
  icon: typeof Timer;
  from: string;
  to: string;
  label: string;
  value: ReactNode;
}) {
  return (
    <TiltCard className="rise rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
      <span
        className="pop mb-2 grid size-10 place-items-center rounded-xl text-white shadow-lift"
        style={{ backgroundImage: `linear-gradient(135deg, ${from}, ${to})` }}
      >
        <Icon className="size-5" aria-hidden />
      </span>
      <p className="text-[12px] text-fg-3">{label}</p>
      <p className="text-[22px] font-bold leading-tight text-fg">{value}</p>
    </TiltCard>
  );
}

function Picker({
  title,
  hint,
  options,
  value,
  onChange,
  min,
  max,
}: {
  title: string;
  hint: string;
  options: readonly (number | null)[];
  value: number | null;
  onChange: (v: number | null) => void;
  min: number;
  max: number;
}) {
  const custom = value !== null && !options.includes(value);
  const [unit, setUnit] = useState<'min' | 'hours' | 'days'>('hours');
  const [n, setN] = useState('');
  const mult = unit === 'min' ? 1 : unit === 'hours' ? 60 : 1440;
  return (
    <div>
      <p className="font-semibold text-fg">{title}</p>
      <p className="mb-2 text-[12.5px] text-fg-3">{hint}</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button
            key={String(o)}
            type="button"
            aria-pressed={value === o}
            onClick={() => onChange(o)}
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[13px] font-medium transition',
              value === o
                ? 'border-transparent bg-gradient-to-r from-[var(--v1-ink)] to-[var(--v2)] text-white shadow-soft'
                : 'border-border bg-surface text-fg-2 hover:-translate-y-px hover:border-accent/50',
            )}
          >
            {o === null ? <InfinityIcon className="size-3.5" aria-hidden /> : null}
            {minutesText(o)}
          </button>
        ))}
        {custom ? <Badge tone="accent">{minutesText(value)}</Badge> : null}
      </div>
      <div className="mt-2 flex items-center gap-1.5 text-[12.5px] text-fg-3">
        Other:
        <input
          value={n}
          onChange={(e) => setN(e.target.value.replace(/\D/g, '').slice(0, 6))}
          inputMode="numeric"
          aria-label={`${title}: number`}
          className="w-20 rounded-lg border border-border bg-surface px-2 py-1 text-[13px] text-fg"
        />
        <select
          value={unit}
          onChange={(e) => setUnit(e.target.value as typeof unit)}
          aria-label={`${title}: unit`}
          className="rounded-lg border border-border bg-surface px-2 py-1 text-[13px]"
        >
          <option value="min">minutes</option>
          <option value="hours">hours</option>
          <option value="days">days</option>
        </select>
        <button
          type="button"
          className={btn.ghost}
          disabled={!n}
          onClick={() => {
            const v = Number(n) * mult;
            if (v < min || v > max)
              return void toast.error(`Choose between ${minutesText(min)} and ${minutesText(max)}`);
            onChange(v);
            setN('');
          }}
        >
          Use
        </button>
      </div>
    </div>
  );
}

function Sessions({ sessions, now }: { sessions: AdminSessionRow[]; now: number | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [ask, setAsk] = useState<{ sessionId: string; who: string } | { everyone: true } | null>(null);
  const [reason, setReason] = useState('');
  const others = sessions.filter((s) => !s.current).length;
  const go = () =>
    start(async () => {
      if (!ask) return;
      const r = await revokeAction(
        'everyone' in ask ? { everyone: true } : { sessionId: ask.sessionId },
        reason.trim(),
      );
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.data.ended === 1 ? 'Signed out' : `${r.data.ended} sessions signed out`);
      setAsk(null);
      setReason('');
      router.refresh();
    });
  return (
    <section className="rise rounded-2xl border border-border/80 bg-surface shadow-soft">
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3">
        <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-[var(--v4)] to-[var(--v3)] text-white shadow-lift">
          <Users className="size-5" aria-hidden />
        </span>
        <h2 className="mr-auto text-[16px] font-semibold text-fg">Signed in now</h2>
        <button
          type="button"
          className={btn.secondary}
          disabled={!others}
          onClick={() => setAsk({ everyone: true })}
        >
          <LogOut className="size-4" aria-hidden /> Sign out everyone else
        </button>
      </header>
      {ask ? (
        <div className="pop flex flex-wrap items-center gap-2 border-b border-border bg-warn-soft/60 px-5 py-3 text-[13px]">
          <span className="font-medium text-fg">
            {'everyone' in ask
              ? `Sign out ${others} other session${others === 1 ? '' : 's'}?`
              : `Sign out ${ask.who}?`}
          </span>
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason (kept in the audit log)"
            aria-label="Reason"
            className={`${input} max-w-sm flex-1 py-1.5`}
          />
          <button
            type="button"
            className={`${btn.primary} !bg-none !bg-danger`}
            disabled={reason.trim().length < 3 || pending}
            onClick={go}
          >
            Sign out
          </button>
          <button type="button" className={btn.ghost} onClick={() => setAsk(null)}>
            Cancel
          </button>
        </div>
      ) : null}
      <ul className="divide-y divide-border">
        {sessions.map((s) => {
          const d = device(s.userAgent);
          const Icon = d.phone ? Smartphone : Monitor;
          return (
            <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13px]">
              <span className="grid size-9 place-items-center rounded-full bg-accent-soft text-[13px] font-bold text-accent">
                {(s.displayName || s.email).slice(0, 1).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5 font-medium text-fg">
                  {s.displayName} {s.current ? <Badge tone="teal">This is you</Badge> : null}
                </span>
                <span className="flex flex-wrap items-center gap-1.5 text-[12px] text-fg-3">
                  <Icon className="size-3.5" aria-hidden /> {d.label} {s.ip ? `· ${s.ip}` : ''} · signed in{' '}
                  {ago(s.createdAt, now)} · active {ago(s.lastSeenAt, now)}
                </span>
              </span>
              {!s.current ? (
                <button
                  type="button"
                  className={btn.ghost}
                  onClick={() => setAsk({ sessionId: s.id, who: s.displayName })}
                >
                  <LogOut className="size-3.5" aria-hidden /> Sign out
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
