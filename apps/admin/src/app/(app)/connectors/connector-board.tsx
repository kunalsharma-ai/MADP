'use client';

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import type { PanelInfo } from '@madp/contracts';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Code2,
  FlaskConical,
  Hourglass,
  Info,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import { CountUp, Ring, TiltCard } from '@/components/dashboard/fx';
import { BrandLogo } from '@/components/brand-logo';
import { DownloadMenu } from '@/components/files';
import { TopicInfo } from '@/components/screen-info';
import { Badge, DataModeBadge, btn, fmt, fmtDate } from '@/components/ui';
import { PANEL_TONES } from '@/lib/panel-tones';
import { panelShort } from '@/lib/panel-names';
import { cn } from '@/lib/cn';
import type { ConnectorRow, ImportActivity, ImportJob, SyncStatus } from '@/lib/types';
import { importJob, refreshConnectors, retryDeadLetters, runImport, runSync } from '../../actions';
import { unwrap } from '@/lib/result';
import { olderJobsAction } from './actions';
import { explain } from '@/lib/sync-errors';
import { mixIn } from '@/lib/look';
import { MadpSpin } from '@/components/madp-logo';

/* ------------------------------------------------------------------ plain words */

const CAP: Record<string, { label: string; what: string }> = {
  'questions.read': { label: 'Read questions', what: 'MADP can read the profile questions the panel asks.' },
  'options.read': { label: 'Read answer options', what: 'MADP can read the choices each question offers.' },
  'questionnaires.read': {
    label: 'Read questionnaires',
    what: 'MADP can read which questions belong together.',
  },
  'respondents.read': {
    label: 'Read members',
    what: 'MADP can read the panel’s members and their basic details.',
  },
  'respondents.pagination': {
    label: 'Read members page by page',
    what: 'Large panels can be read in small pages, so a sync never times out.',
  },
  'respondents.updatedSince': {
    label: 'Only changed members',
    what: 'MADP can ask for just the members who changed, so each sync is quick.',
  },
  'answers.read': { label: 'Read answers', what: 'MADP can read what members answered.' },
  'answers.updatedSince': {
    label: 'Only changed answers',
    what: 'MADP can ask for just the answers that changed since the last sync.',
  },
  'consent.read': {
    label: 'Read consent',
    what: 'MADP knows what each member agreed to (and a guardian, for teens).',
  },
  'deletions.read': {
    label: 'Know who left',
    what: 'MADP learns when a member is removed, so they leave the counts too.',
  },
  'rewards.read': { label: 'Read points & rewards', what: 'MADP can show points, redemptions and payouts.' },
  webhooks: {
    label: 'Instant updates',
    what: 'The panel tells MADP the moment something changes, without waiting for a sync.',
  },
  'questions.write': {
    label: 'Send questions to the panel',
    what: 'Questions built in MADP can be published to the panel.',
  },
  serviceAccountAuth: {
    label: 'Secure service login',
    what: 'MADP signs in with its own key, not a person’s password.',
  },
};
const CAP_STATUS = {
  verified: { label: 'Ready', tone: 'teal', icon: CheckCircle2 },
  partial: { label: 'Partly ready', tone: 'warn', icon: AlertTriangle },
  missing: { label: 'Not there yet', tone: 'danger', icon: XCircle },
  unknown: { label: 'Not checked', tone: 'neutral', icon: Info },
} as const;

/* ------------------------------------------------------------------ time */

function useNow() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function ago(iso: string | null | undefined, now: number | null) {
  if (!iso) return 'never';
  if (now === null) return fmtDate(iso);
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

function until(iso: string | null, minutes: number, now: number | null) {
  if (!iso || now === null) return null;
  const left = Math.round((new Date(iso).getTime() + minutes * 60_000 - now) / 60_000);
  return left <= 0 ? 'any moment' : `in ${left} min`;
}

/* ------------------------------------------------------------------ helpers */

const num = (c: Record<string, unknown> | null | undefined, k: string) => Number((c ?? {})[k] ?? 0) || 0;

/** What a run changed, in one short line. */
function changes(j: { kind: string; counts: Record<string, unknown> | null }) {
  const c = j.counts ?? {};
  const people =
    num(c, 'identitiesCreated') +
    num(c, 'identitiesUpdated') +
    (j.kind === 'sync' ? num(c, 'respondentsSeen') : 0);
  const answers = num(c, 'answersChanged');
  const removed = num(c, 'membersRemoved');
  const questions = num(c, 'questionVersionsCreated');
  const parts = [
    people ? `${fmt(people)} member${people === 1 ? '' : 's'} updated` : '',
    answers ? `${fmt(answers)} answer${answers === 1 ? '' : 's'} changed` : '',
    removed ? `${fmt(removed)} removed` : '',
    questions ? `${fmt(questions)} question change${questions === 1 ? '' : 's'}` : '',
  ].filter(Boolean);
  return { total: people + answers + removed + questions, text: parts.join(', ') };
}

const STATUS = {
  succeeded: { label: 'Done', tone: 'teal', color: '#10b981' },
  failed: { label: 'Failed', tone: 'danger', color: '#ef4444' },
  running: { label: 'Running', tone: 'accent', color: 'var(--v1)' },
  queued: { label: 'Waiting', tone: 'neutral', color: '#94a3b8' },
  cancelled: { label: 'Feed not available', tone: 'warn', color: '#f59e0b' },
} as const;
const statusOf = (s: string) => STATUS[s as keyof typeof STATUS] ?? STATUS.queued;

function Portal({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? createPortal(children, document.body) : null;
}

function Side({
  title,
  icon,
  onClose,
  children,
}: {
  title: ReactNode;
  icon?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <Portal>
      <div className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[1px]" onClick={onClose} aria-hidden />
      <aside
        role="dialog"
        aria-modal="true"
        className="slide-in fixed inset-y-0 right-0 z-50 flex w-full max-w-lg flex-col bg-surface shadow-lift"
      >
        <header className="flex items-center gap-3 border-b border-border px-5 py-4">
          {icon}
          <div className="min-w-0 flex-1 text-[16px] font-semibold text-fg">{title}</div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-fg-3 hover:bg-surface-2"
            aria-label="Close"
          >
            <X className="size-4" aria-hidden />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 text-[13px]">{children}</div>
      </aside>
    </Portal>
  );
}

/* ------------------------------------------------------------------ board */

type Panel = SyncStatus['panels'][number];
type Dead = Record<string, { batches: number; members: number }>;

export function ConnectorBoard({
  connectors,
  jobs: firstJobs,
  sync,
  dead,
  activity,
  panels,
}: {
  connectors: ConnectorRow[];
  jobs: ImportJob[];
  sync: SyncStatus;
  dead: Dead;
  activity: ImportActivity | null;
  panels: PanelInfo[];
}) {
  const now = useNow();
  const syncBy = useMemo(() => new Map(sync.panels.map((p) => [p.panel, p])), [sync]);
  const [running, setRunning] = useState<Record<string, RunState | null>>({});
  const [caps, setCaps] = useState<ConnectorRow | null>(null);

  return (
    <div className="grid gap-5">
      <Alerts connectors={connectors} syncBy={syncBy} dead={dead} panels={panels} />

      {/* 1. One card per panel */}
      <div className="grid gap-4 lg:grid-cols-3">
        {connectors.map((c, i) => (
          <PanelCard
            key={c.panel}
            c={c}
            st={syncBy.get(c.panel) ?? null}
            now={now}
            index={i}
            run={running[c.panel] ?? null}
            setRun={(r) => setRunning((cur) => ({ ...cur, [c.panel]: r }))}
            onCaps={() => setCaps(c)}
          />
        ))}
      </div>

      {/* 11. What changed, in sentences */}
      {activity ? <Today activity={activity} connectors={connectors} /> : null}

      {/* 4 + 9. Timeline and the week */}
      {activity ? (
        <div className="grid gap-4 xl:grid-cols-5">
          <Timeline activity={activity} connectors={connectors} now={now} />
          <Week activity={activity} connectors={connectors} />
        </div>
      ) : null}

      {/* 5. History */}
      <History first={firstJobs} connectors={connectors} now={now} />

      {caps ? <CapabilityPanel c={caps} onClose={() => setCaps(null)} /> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ 7. alerts */

function Alerts({
  connectors,
  syncBy,
  dead,
  panels,
}: {
  connectors: ConnectorRow[];
  syncBy: Map<string, Panel>;
  dead: Dead;
  panels: PanelInfo[];
}) {
  const items: {
    key: string;
    tone: 'danger' | 'warn' | 'info';
    icon: LucideIcon;
    title: string;
    body: string;
    action?: ReactNode;
  }[] = [];
  for (const c of connectors) {
    const name = panelShort(c.panel, panels);
    const st = syncBy.get(c.panel);
    const run = st?.lastRun;
    if (c.health.state === 'down') {
      const x = explain(c.health.message);
      items.push({
        key: `${c.panel}-down`,
        tone: 'danger',
        icon: PlugZap,
        title: `${name} cannot be reached`,
        body: x?.text ?? c.health.message,
        action: x?.fix ? (
          <Link href={x.fix.href} className={btn.secondary}>
            {x.fix.label}
          </Link>
        ) : undefined,
      });
    }
    if (run?.status === 'failed') {
      const x = explain(run.error);
      items.push({
        key: `${c.panel}-failed`,
        tone: 'danger',
        icon: XCircle,
        title: `${name}: the last sync failed`,
        body: x?.text ?? 'No reason was given.',
        action: x?.fix ? (
          <Link href={x.fix.href} className={btn.secondary}>
            {x.fix.label}
          </Link>
        ) : undefined,
      });
    }
    const d = dead[c.panel];
    if (d)
      items.push({
        key: `${c.panel}-dead`,
        tone: 'warn',
        icon: AlertTriangle,
        title: `${name}: answers for ${fmt(d.members)} members could not be read`,
        body: `${fmt(d.batches)} group${d.batches === 1 ? '' : 's'} failed even after retries. Try again now; nothing is lost.`,
        action: <RetryButton panel={c.panel} />,
      });
    if (st?.parkedAnswerBatches)
      items.push({
        key: `${c.panel}-parked`,
        tone: 'info',
        icon: Hourglass,
        title: `${name}: ${fmt(st.parkedAnswerBatches)} answer group${st.parkedAnswerBatches === 1 ? '' : 's'} waiting`,
        body: 'These answers arrived before their member did. They load by themselves once the member syncs; nothing to do.',
      });
    if (c.pendingCursor)
      items.push({
        key: `${c.panel}-cursor`,
        tone: 'info',
        icon: RefreshCw,
        title: `${name}: an import stopped part-way`,
        body: 'The next import carries on from where it stopped, so nothing is read twice.',
      });
  }
  if (!items.length)
    return (
      <div className="rise flex items-center gap-3 rounded-2xl border border-teal/30 bg-teal-soft px-4 py-3 text-[13.5px] text-teal">
        <ShieldCheck className="size-5 shrink-0" aria-hidden />
        <span>
          <b>All good.</b> Every panel is connected and nothing needs your attention.
        </span>
      </div>
    );
  const tone = {
    danger: 'border-danger/30 bg-danger-soft text-danger',
    warn: 'border-warn/30 bg-warn-soft text-warn',
    info: 'border-border bg-surface text-fg-2',
  };
  return (
    <div className="grid gap-2">
      {items.map((a, i) => (
        <div
          key={a.key}
          className={cn(
            'rise flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3 text-[13px] shadow-soft',
            tone[a.tone],
          )}
          style={{ animationDelay: `${i * 60}ms` }}
        >
          <a.icon className="size-5 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">
            <b className="block text-fg">{a.title}</b>
            <span className="text-fg-2">{a.body}</span>
          </span>
          {a.action}
        </div>
      ))}
    </div>
  );
}

function RetryButton({ panel }: { panel: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className={btn.secondary}
      disabled={pending}
      onClick={() =>
        start(async () => {
          try {
            const r = await unwrap(retryDeadLetters(panel));
            if (r.stillOpen) toast.warning(`${r.resolved} fixed, ${r.stillOpen} still failing`);
            else toast.success(`${r.resolved} group(s) read again`);
          } catch (e) {
            toast.error((e as Error).message);
          }
        })
      }
    >
      {pending ? (
        <MadpSpin className="size-4" />
      ) : (
        <RefreshCw className="size-4" aria-hidden />
      )}
      Try again
    </button>
  );
}

/* ------------------------------------------------------------------ 1, 2, 3, 6, 8, 10. panel card */

type RunState =
  | { kind: 'sync' }
  | {
      kind: 'import';
      dryRun: boolean;
      stage: string | null;
      counts: Record<string, unknown> | null;
      startedAt: number;
    };

const STEPS = [
  { key: 'questions', label: 'Questions' },
  { key: 'members', label: 'Members & answers' },
  { key: 'saving', label: 'Saving' },
  { key: 'done', label: 'Done' },
];

function PanelCard({
  c,
  st,
  now,
  index,
  run,
  setRun,
  onCaps,
}: {
  c: ConnectorRow;
  st: Panel | null;
  now: number | null;
  index: number;
  run: RunState | null;
  setRun: (r: RunState | null) => void;
  onCaps: () => void;
}) {
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  // Close the More menu on a click outside it.
  useEffect(() => {
    if (!menu) return;
    const close = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [menu]);
  const [preview, setPreview] = useState<Record<string, unknown> | null>(null);
  const [a, b] = PANEL_TONES[c.panel] ?? ['var(--v1-pale)', 'var(--v1)'];
  const ready = c.capabilities.filter((x) => x.status === 'verified').length;
  const health = {
    healthy: { label: 'Connected', sub: 'Data is coming in', color: '#10b981' },
    degraded: { label: 'Slow', sub: 'Connected, but answering slowly', color: '#f59e0b' },
    down: { label: 'Not reachable', sub: 'MADP cannot reach this panel', color: '#ef4444' },
    disabled: { label: 'Switched off', sub: 'This connector is turned off', color: '#94a3b8' },
  }[c.health.state];
  const lastRun = st?.lastRun ?? null;
  const lastAt = st?.lastSucceededAt ?? c.lastSuccessAt;
  const next = st?.scheduled
    ? until(lastRun?.finishedAt ?? lastRun?.startedAt ?? null, st.intervalMinutes, now)
    : null;
  const last = lastRun ? changes({ kind: 'sync', counts: lastRun.counts }) : null;
  const busy = run !== null;

  const doSync = async () => {
    setRun({ kind: 'sync' });
    try {
      const res = await runSync(c.panel);
      if (!res.ok) return void toast.error(res.error);
      const r = res.data;
      if (r.status === 'succeeded') {
        const ch = changes({ kind: 'sync', counts: r.counts ?? {} });
        toast.success(`${c.shortName}: ${ch.text || 'up to date, nothing changed'}`);
      } else toast.error(`${c.shortName}: ${explain(r.error)?.text ?? 'sync failed'}`);
    } finally {
      setRun(null);
      router.refresh();
    }
  };

  const doImport = async (dryRun: boolean) => {
    setMenu(false);
    setPreview(null);
    const startedAt = Date.now();
    setRun({ kind: 'import', dryRun, stage: 'questions', counts: null, startedAt });
    try {
      const res = await runImport(c.panel, dryRun);
      if (!res.ok) return void toast.error(res.error);
      let job: { status: string; error: string | null; counts: Record<string, unknown> | null } =
        res.data.status === 'running'
          ? { status: 'running', error: null, counts: null }
          : { status: res.data.status, error: res.data.error ?? null, counts: res.data.counts ?? null };
      const stop = Date.now() + 30 * 60_000;
      while (job.status === 'running' && Date.now() < stop) {
        await new Promise((r) => setTimeout(r, 2500));
        const j = await importJob(res.data.jobId);
        if (!j.ok) continue;
        job = j.data;
        setRun({
          kind: 'import',
          dryRun,
          stage: String(job.counts?.stage ?? 'members'),
          counts: job.counts,
          startedAt,
        });
      }
      if (job.status === 'running')
        toast.info(`${c.shortName} is still importing. The result will show in the history.`);
      else if (job.status === 'succeeded') {
        if (dryRun) setPreview(job.counts ?? {});
        else
          toast.success(
            `${c.shortName} import finished: ${changes({ kind: 'backfill', counts: job.counts }).text || 'nothing changed'}`,
          );
      } else toast.error(`${c.shortName}: ${explain(job.error)?.text ?? 'import failed'}`);
    } finally {
      setRun(null);
      await refreshConnectors();
      router.refresh();
    }
  };

  const streams = (st?.streams ?? []).filter((s) =>
    ['respondents', 'answers', 'deletions'].includes(s.stream),
  );
  const STREAM: Record<string, string> = {
    respondents: 'Members',
    answers: 'Answers',
    deletions: 'Who left',
  };

  return (
    <TiltCard
      className={`rise relative flex flex-col rounded-3xl border border-border/80 bg-surface shadow-soft ${menu ? 'z-30' : ''}`}
      style={{ animationDelay: `${index * 90}ms` }}
    >
      {/* Header band in the panel's colours */}
      <div
        className="relative rounded-t-3xl px-5 pb-4 pt-5"
        style={{ backgroundImage: `linear-gradient(135deg, ${mixIn(a, 20)}, ${mixIn(b, 8)})` }}
      >
        <div className="flex items-start gap-3">
          <span className="rounded-2xl bg-white p-1.5 shadow-lift">
            <BrandLogo panel={c.panel} size={36} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[16px] font-bold text-fg">{c.name}</p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <DataModeBadge mode={c.dataMode} />
              {c.sensitive ? <Badge tone="warn">Health data</Badge> : null}
            </div>
          </div>
          <span className="relative mt-1 flex size-3" title={health.label}>
            {c.health.state === 'healthy' ? (
              <span
                className="absolute inline-flex size-full animate-ping rounded-full opacity-60"
                style={{ background: health.color }}
              />
            ) : null}
            <span className="relative inline-flex size-3 rounded-full" style={{ background: health.color }} />
          </span>
        </div>
        <div className="mt-4 flex items-center gap-4">
          <button
            type="button"
            onClick={onCaps}
            className="shrink-0 rounded-full transition hover:scale-105"
            title="See what MADP can read from this panel"
          >
            <Ring
              value={ready}
              max={Math.max(1, c.capabilities.length)}
              size={96}
              stroke={10}
              from={a}
              to={b}
              label={`${ready} of ${c.capabilities.length} ready`}
            >
              <span className="text-[20px] font-bold leading-none text-fg">
                {ready}
                <span className="text-[12px] text-fg-3">/{c.capabilities.length}</span>
              </span>
              <span className="text-[10px] text-fg-3">ready</span>
            </Ring>
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-[18px] font-bold" style={{ color: health.color }}>
              {health.label}
            </p>
            <p className="text-[12.5px] text-fg-2">{health.sub}</p>
            <p className="mt-2 flex items-center gap-1.5 text-[12.5px] text-fg-2">
              <Clock className="size-3.5 text-fg-3" aria-hidden /> Last sync{' '}
              <b className="text-fg">{ago(lastAt, now)}</b>
            </p>
            <p className="text-[12px] text-fg-3">
              {st?.scheduled
                ? `Every ${st.intervalMinutes} min${next ? ` · next ${next}` : ''}`
                : c.dataMode === 'live'
                  ? 'Runs when you ask'
                  : 'DEMO data: runs when you ask'}
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-3 px-5 py-4 text-[13px]">
        {/* 6. Live progress */}
        {run?.kind === 'import' ? (
          <Progress run={run} now={now} />
        ) : run?.kind === 'sync' ? (
          <div className="flex items-center gap-2 rounded-xl bg-accent-soft px-3 py-2.5 text-accent">
            <MadpSpin className="size-4" /> Checking {c.shortName} for changes…
            <span className="ml-auto h-1.5 w-20 overflow-hidden rounded-full bg-white/60">
              <span className="block h-full w-1/2 indeterminate rounded-full bg-accent" />
            </span>
          </div>
        ) : lastRun ? (
          <div className="rounded-xl bg-surface-2/70 px-3 py-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-fg-3">Last sync brought</p>
            <p className="mt-0.5 text-fg">
              {lastRun.status === 'succeeded'
                ? last?.text || 'Nothing new, all up to date'
                : (explain(lastRun.error)?.text ?? statusOf(lastRun.status).label)}
            </p>
          </div>
        ) : null}

        {/* 8. Dry run result */}
        {preview ? (
          <div className="pop rounded-xl border border-accent/30 bg-accent-soft/60 p-3">
            <p className="flex items-center gap-1.5 font-semibold text-fg">
              <FlaskConical className="size-4 text-accent" aria-hidden /> Test run result (nothing was saved)
            </p>
            <ul className="mt-1.5 grid grid-cols-2 gap-1 text-[12.5px] text-fg-2">
              <li>
                <b className="text-fg">{fmt(num(preview, 'respondentsSeen'))}</b> members found
              </li>
              <li>
                <b className="text-fg">{fmt(num(preview, 'questions'))}</b> questions
              </li>
              <li>
                <b className="text-fg">{fmt(num(preview, 'questionnaires'))}</b> questionnaires
              </li>
              <li>
                <b className="text-fg">
                  {fmt(Object.keys((preview.unknownCategories as object) ?? {}).length)}
                </b>{' '}
                unknown categories
              </li>
            </ul>
            <div className="mt-2 flex gap-2">
              <button type="button" className={btn.primary} onClick={() => void doImport(false)}>
                Run the real import <ArrowRight className="size-4" aria-hidden />
              </button>
              <button type="button" className={btn.ghost} onClick={() => setPreview(null)}>
                Close
              </button>
            </div>
          </div>
        ) : null}

        {/* 10. How fresh each kind of data is */}
        {streams.length ? (
          <div className="grid grid-cols-3 gap-2">
            {streams.map((s) => {
              const mins =
                s.lastSuccessAt && now !== null ? (now - new Date(s.lastSuccessAt).getTime()) / 60_000 : null;
              const fresh = mins === null ? 0 : Math.max(0.08, 1 - mins / (6 * 60));
              return (
                <div key={s.stream} className="rounded-xl border border-border px-2.5 py-2">
                  <p className="text-[11px] text-fg-3">{STREAM[s.stream]}</p>
                  <p className="text-[12.5px] font-semibold text-fg">{ago(s.lastSuccessAt, now)}</p>
                  <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-2">
                    <span
                      className="grow-x block h-full rounded-full"
                      style={{
                        width: `${fresh * 100}%`,
                        backgroundImage: `linear-gradient(90deg, ${a}, ${b})`,
                      }}
                    />
                  </span>
                </div>
              );
            })}
          </div>
        ) : null}

        {c.panel === 'mho' || c.sensitive ? (
          <p className="flex items-start gap-1.5 rounded-xl bg-surface-2/70 px-3 py-2 text-[12px] text-fg-2">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-teal" aria-hidden />
            Health answers stay locked; only people with the health-data permission can see them.
          </p>
        ) : null}

        {/* One main action, the rest in a small menu */}
        <div className="relative mt-auto flex flex-wrap items-center gap-2 pt-1">
          <button type="button" className={btn.primary} disabled={busy} onClick={() => void doSync()}>
            {run?.kind === 'sync' ? (
              <MadpSpin className="size-4" />
            ) : (
              <RefreshCw className="size-4" aria-hidden />
            )}
            Sync now
          </button>
          <div
            ref={menuRef}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setMenu(false);
            }}
          >
            <button
              type="button"
              className={btn.secondary}
              disabled={busy}
              onClick={() => setMenu((v) => !v)}
              aria-expanded={menu}
              aria-haspopup="menu"
            >
              More <ChevronDown className="size-3.5" aria-hidden />
            </button>
            {menu ? (
              <div
                role="menu"
                className="pop absolute bottom-full left-0 z-40 mb-1 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-surface p-1.5 shadow-lift"
              >
                <button
                  type="button"
                  onClick={() => void doImport(true)}
                  className="flex w-full gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-surface-2"
                >
                  <FlaskConical className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                  <span>
                    <b className="block text-fg">Test run</b>
                    <span className="text-[12px] text-fg-3">
                      Reads the panel and shows what it found. Saves nothing.
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void doImport(false)}
                  className="flex w-full gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-surface-2"
                >
                  <PlugZap className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                  <span>
                    <b className="block text-fg">Full import</b>
                    <span className="text-[12px] text-fg-3">
                      Reads every member and answer again. Slower; use it after a long gap.
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenu(false);
                    onCaps();
                  }}
                  className="flex w-full gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-surface-2"
                >
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                  <span>
                    <b className="block text-fg">What MADP can read</b>
                    <span className="text-[12px] text-fg-3">
                      {ready} of {c.capabilities.length} parts are ready.
                    </span>
                  </span>
                </button>
              </div>
            ) : null}
          </div>
          <span className="ml-auto">
            <TopicInfo
              title="Sync now"
              align="right"
              up
              help={{
                why: 'Brings in only what changed on the panel since the last sync: new members, changed answers, people who left.',
                where: `It reads ${c.name} through its read-only connection. Nothing is written to the panel.`,
                how: [
                  'Press Sync now for a quick update. Automatic syncs run on their own for live panels.',
                  'Use More → Test run to see what a full import would find, without saving anything.',
                  'Use More → Full import only after a long gap or a big change on the panel.',
                ],
              }}
            />
          </span>
        </div>
      </div>
    </TiltCard>
  );
}

function Progress({ run, now }: { run: Extract<RunState, { kind: 'import' }>; now: number | null }) {
  const at = Math.max(
    0,
    STEPS.findIndex((s) => s.key === run.stage),
  );
  const secs = now === null ? 0 : Math.max(0, Math.round((now - run.startedAt) / 1000));
  return (
    <div className="rounded-xl border border-accent/30 bg-accent-soft/50 p-3">
      <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-accent">
        <MadpSpin className="size-4" />
        {run.dryRun ? 'Test run' : 'Import'} running · keeps going if you leave this page
      </p>
      <ol className="mt-2.5 flex items-center gap-1">
        {STEPS.map((s, i) => (
          <li key={s.key} className="flex flex-1 flex-col items-center gap-1">
            <span
              className={cn(
                'grid size-6 place-items-center rounded-full text-[11px] font-bold transition',
                i < at
                  ? 'bg-teal text-white'
                  : i === at
                    ? 'bg-accent text-white ring-4 ring-accent/20'
                    : 'bg-surface-2 text-fg-3',
              )}
            >
              {i < at ? <Check className="size-3.5" aria-hidden /> : i + 1}
            </span>
            <span
              className={cn('text-center text-[10.5px]', i === at ? 'font-semibold text-fg' : 'text-fg-3')}
            >
              {s.label}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-[12px] text-fg-2">
        {fmt(num(run.counts, 'respondentsSeen'))} members read · {fmt(num(run.counts, 'answersChanged'))}{' '}
        answers changed · {secs < 60 ? `${secs}s` : `${Math.floor(secs / 60)}m ${secs % 60}s`}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ 3. what MADP can read */

function CapabilityPanel({ c, onClose }: { c: ConnectorRow; onClose: () => void }) {
  const [tech, setTech] = useState(false);
  const order = ['missing', 'partial', 'unknown', 'verified'];
  const list = [...c.capabilities].sort((x, y) => order.indexOf(x.status) - order.indexOf(y.status));
  const count = (s: string) => c.capabilities.filter((x) => x.status === s).length;
  return (
    <Side
      onClose={onClose}
      icon={<BrandLogo panel={c.panel} size={32} />}
      title={`What MADP can read from ${c.shortName}`}
    >
      <div className="mb-4 flex flex-wrap gap-2">
        {(['verified', 'partial', 'missing'] as const).map((s) => (
          <Badge key={s} tone={CAP_STATUS[s].tone}>
            {count(s)} {CAP_STATUS[s].label.toLowerCase()}
          </Badge>
        ))}
      </div>
      <p className="mb-3 text-fg-2">
        Each part was checked against the panel’s own code. “Partly ready” means it works with a limit; “Not
        there yet” needs a change on the panel.
      </p>
      <ul className="grid gap-2">
        {list.map((x) => {
          const s = CAP_STATUS[x.status];
          const info = CAP[x.capability] ?? { label: x.capability, what: '' };
          return (
            <li key={x.capability} className="rounded-xl border border-border p-3">
              <div className="flex items-start gap-2.5">
                <s.icon
                  className={cn(
                    'mt-0.5 size-4 shrink-0',
                    s.tone === 'teal'
                      ? 'text-teal'
                      : s.tone === 'warn'
                        ? 'text-warn'
                        : s.tone === 'danger'
                          ? 'text-danger'
                          : 'text-fg-3',
                  )}
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-fg">
                    {info.label} <Badge tone={s.tone}>{s.label}</Badge>
                  </p>
                  {info.what ? <p className="text-fg-2">{info.what}</p> : null}
                  {tech ? (
                    <p className="mt-1.5 break-words rounded-lg bg-surface-2 px-2 py-1.5 font-mono text-[11px] text-fg-3 [overflow-wrap:anywhere]">
                      {x.capability}: {x.evidence}
                    </p>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={() => setTech((v) => !v)} className={`${btn.ghost} mt-3`}>
        <Code2 className="size-3.5" aria-hidden /> {tech ? 'Hide' : 'Show'} technical details
      </button>
      <p className="mt-1 text-[11.5px] text-fg-3">Source: {c.sourceRepository}</p>
    </Side>
  );
}

/* ------------------------------------------------------------------ 11. what changed today */

function Today({ activity, connectors }: { activity: ImportActivity; connectors: ConnectorRow[] }) {
  return (
    <section className="grid gap-3 md:grid-cols-3">
      {connectors.map((c, i) => {
        const runs = activity.recent.filter(
          (r) => r.panel === c.panel && r.dataMode === c.dataMode && !r.dryRun,
        );
        const people = runs.reduce((s, r) => s + r.people, 0);
        const answers = runs.reduce((s, r) => s + r.answers, 0);
        const failed = runs.filter((r) => r.status === 'failed').length;
        const [a, b] = PANEL_TONES[c.panel] ?? ['var(--v1-pale)', 'var(--v1)'];
        const bits = [
          people ? `${fmt(people)} member${people === 1 ? '' : 's'} updated` : '',
          answers ? `${fmt(answers)} answer${answers === 1 ? '' : 's'} changed` : '',
        ].filter(Boolean);
        const line = !runs.length
          ? 'No syncs in the last 24 hours.'
          : bits.length
            ? `${bits.join(' and ')} in ${fmt(runs.length)} sync${runs.length === 1 ? '' : 's'}.`
            : `${fmt(runs.length)} sync${runs.length === 1 ? '' : 's'}, nothing new on the panel.`;
        return (
          <div
            key={c.panel}
            className="rise flex items-start gap-3 rounded-2xl border border-border/80 bg-surface p-3.5 shadow-soft"
            style={{ animationDelay: `${i * 70}ms` }}
          >
            <span
              className="grid size-9 shrink-0 place-items-center rounded-xl text-white shadow-lift"
              style={{ backgroundImage: `linear-gradient(135deg, ${a}, ${b})` }}
            >
              <RefreshCw className="size-4" aria-hidden />
            </span>
            <span className="min-w-0 text-[13px]">
              <b className="block text-fg">{c.shortName} · last 24 hours</b>
              <span className="text-fg-2">{line}</span>
              {failed ? (
                <span className="mt-0.5 block font-medium text-danger">{fmt(failed)} failed</span>
              ) : null}
            </span>
          </div>
        );
      })}
    </section>
  );
}

/* ------------------------------------------------------------------ 4. 24-hour timeline */

function Timeline({
  activity,
  connectors,
  now,
}: {
  activity: ImportActivity;
  connectors: ConnectorRow[];
  now: number | null;
}) {
  const W = 640;
  const end = now ?? Date.parse(activity.recent[0]?.at ?? new Date().toISOString());
  const start = end - 24 * 3600_000;
  const x = (t: number) => 70 + ((t - start) / (end - start)) * (W - 90);
  const max = Math.max(1, ...activity.recent.map((r) => r.people + r.answers));
  const [hover, setHover] = useState<ImportActivity['recent'][number] | null>(null);
  return (
    <section className="rise rounded-2xl border border-border/80 bg-surface p-4 shadow-soft xl:col-span-3">
      <header className="mb-2 flex items-center gap-2">
        <span className="grid size-8 place-items-center rounded-xl bg-gradient-to-br from-[var(--v1)] to-[var(--v2)] text-white shadow-lift">
          <Clock className="size-4" aria-hidden />
        </span>
        <h2 className="font-semibold text-fg">Last 24 hours</h2>
        <TopicInfo
          title="Last 24 hours"
          help={{
            why: 'Shows every sync and import at a glance, so a gap or a red dot stands out.',
            where: 'Each dot is one run. Bigger dots brought more changes.',
            how: [
              'Green: done. Red: failed. Amber: the panel has no changes feed. Hover a dot to see what it did.',
            ],
          }}
        />
        <span className="ml-auto text-[12px] text-fg-3">
          {hover
            ? `${panelLabel(hover.panel, connectors)} · ${fmtDate(hover.at)} · ${hover.people + hover.answers ? `${fmt(hover.people)} members, ${fmt(hover.answers)} answers` : 'no changes'}`
            : 'Hover a dot'}
        </span>
      </header>
      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${W} ${connectors.length * 44 + 26}`}
          className="w-full min-w-[540px]"
          role="img"
          aria-label="Runs in the last 24 hours"
        >
          {[0, 6, 12, 18, 24].map((h) => (
            <g key={h}>
              <line
                x1={x(start + h * 3600_000)}
                x2={x(start + h * 3600_000)}
                y1={6}
                y2={connectors.length * 44 + 4}
                className="stroke-border"
                strokeDasharray="3 4"
              />
              <text
                x={x(start + h * 3600_000)}
                y={connectors.length * 44 + 20}
                textAnchor="middle"
                className="fill-fg-3 text-[10px]"
              >
                {h === 24 ? 'now' : `${24 - h}h ago`}
              </text>
            </g>
          ))}
          {connectors.map((c, i) => {
            const y = 26 + i * 44;
            const [a, b] = PANEL_TONES[c.panel] ?? ['var(--v1-pale)', 'var(--v1)'];
            const runs = activity.recent.filter(
              (r) => r.panel === c.panel && r.dataMode === c.dataMode && Date.parse(r.at) >= start,
            );
            return (
              <g key={c.panel}>
                <text x={0} y={y + 4} className="fill-fg-2 text-[12px] font-semibold">
                  {c.shortName}
                </text>
                <line
                  x1={70}
                  x2={W - 20}
                  y1={y}
                  y2={y}
                  stroke={a}
                  strokeOpacity={0.35}
                  strokeWidth={6}
                  strokeLinecap="round"
                />
                {runs.map((r, k) => {
                  const size = 3.5 + Math.sqrt((r.people + r.answers) / max) * 9;
                  return (
                    <circle
                      key={r.id}
                      cx={x(Date.parse(r.at))}
                      cy={y}
                      r={size}
                      fill={
                        r.status === 'succeeded'
                          ? r.people + r.answers
                            ? b
                            : '#10b981'
                          : statusOf(r.status).color
                      }
                      fillOpacity={r.dryRun ? 0.35 : 0.9}
                      stroke="white"
                      strokeWidth={1.5}
                      className="pop cursor-pointer transition hover:opacity-80"
                      style={{ animationDelay: `${Math.min(k, 40) * 15}ms` }}
                      onMouseEnter={() => setHover(r)}
                      onMouseLeave={() => setHover(null)}
                    >
                      <title>{`${c.shortName} ${r.kind === 'sync' ? 'sync' : 'import'} · ${statusOf(r.status).label}`}</title>
                    </circle>
                  );
                })}
                {!runs.length ? (
                  <text x={W / 2} y={y - 8} textAnchor="middle" className="fill-fg-3 text-[10.5px]">
                    no runs in the last 24 hours
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}

const panelLabel = (p: string, connectors: ConnectorRow[]) =>
  connectors.find((c) => c.panel === p)?.shortName ?? p.toUpperCase();

/* ------------------------------------------------------------------ 9. the week */

function Week({ activity, connectors }: { activity: ImportActivity; connectors: ConnectorRow[] }) {
  const lastDay = [...activity.days.map((d) => d.day)].sort().at(-1) ?? new Date().toISOString().slice(0, 10);
  const days = Array.from({ length: 7 }, (_, k) => {
    const d = new Date(`${lastDay}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 6 + k);
    return d.toISOString().slice(0, 10);
  });
  const cell = (day: string, p: ConnectorRow) =>
    activity.days.find((d) => d.day === day && d.panel === p.panel && d.dataMode === p.dataMode);
  const max = Math.max(1, ...activity.days.map((d) => d.people + d.answers));
  const total = (p: ConnectorRow) =>
    days.reduce((s, d) => s + (cell(d, p)?.people ?? 0) + (cell(d, p)?.answers ?? 0), 0);
  return (
    <section className="rise rounded-2xl border border-border/80 bg-surface p-4 shadow-soft xl:col-span-2">
      <header className="mb-3 flex items-center gap-2">
        <span className="grid size-8 place-items-center rounded-xl bg-gradient-to-br from-[#0ea5e9] to-[#10b981] text-white shadow-lift">
          <BarChart3 className="size-4" aria-hidden />
        </span>
        <h2 className="font-semibold text-fg">Changes this week</h2>
        <TopicInfo
          title="Changes this week"
          align="right"
          help={{
            why: 'Compare how much each panel changed per day, so a quiet or broken panel is easy to spot.',
            where:
              'Members updated plus answers changed, from saved syncs and imports. Test runs are left out.',
            how: ['Hover a column for the exact numbers. Each panel’s colour matches its card.'],
          }}
        />
      </header>
      <div className="mb-2 flex flex-wrap gap-3 text-[12px]">
        {connectors.map((p) => (
          <span key={p.panel} className="flex items-center gap-1.5 text-fg-2">
            <span
              className="size-2.5 rounded-full"
              style={{ background: (PANEL_TONES[p.panel] ?? ['var(--v1-pale)', 'var(--v1)'])[1] }}
            />
            {p.shortName}{' '}
            <b className="num text-fg">
              <CountUp value={total(p)} />
            </b>
          </span>
        ))}
      </div>
      {activity.days.length ? (
        <div className="flex h-44 items-end gap-2">
          {days.map((d, di) => (
            <div key={d} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
              <div className="flex h-full w-full items-end justify-center gap-[3px]">
                {connectors.map((p) => {
                  const v = cell(d, p);
                  const n = (v?.people ?? 0) + (v?.answers ?? 0);
                  const [a, b] = PANEL_TONES[p.panel] ?? ['var(--v1-pale)', 'var(--v1)'];
                  return (
                    <span
                      key={p.panel}
                      title={`${p.shortName} ${d}: ${fmt(v?.people ?? 0)} members, ${fmt(v?.answers ?? 0)} answers, ${fmt(v?.runs ?? 0)} runs${v?.failed ? `, ${v.failed} failed` : ''}`}
                      className="grow-y relative w-full max-w-4 rounded-t-md"
                      style={{
                        height: `${Math.max(3, (n / max) * 100)}%`,
                        backgroundImage: `linear-gradient(90deg, ${b} 0%, ${b} 60%, ${a} 60%, ${a} 100%)`,
                        boxShadow: `0 8px 14px -8px ${b}`,
                        animationDelay: `${di * 60}ms`,
                      }}
                    >
                      {v?.failed ? (
                        <span className="absolute -top-2 left-1/2 size-2 -translate-x-1/2 rounded-full bg-danger ring-2 ring-surface" />
                      ) : null}
                    </span>
                  );
                })}
              </div>
              <span className="text-[10.5px] text-fg-3">
                {new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', {
                  weekday: 'short',
                  timeZone: 'UTC',
                })}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="py-10 text-center text-fg-3">No runs this week yet.</p>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ 5, 12. history */

type Row = { kind: 'run'; job: ImportJob } | { kind: 'quiet'; jobs: ImportJob[] };

function History({
  first,
  connectors,
  now,
}: {
  first: ImportJob[];
  connectors: ConnectorRow[];
  now: number | null;
}) {
  const [jobs, setJobs] = useState(first);
  const [panel, setPanel] = useState<string>('all');
  const [status, setStatus] = useState<'all' | 'changed' | 'failed'>('changed');
  const [open, setOpen] = useState<ImportJob | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [more, setMore] = useState(first.length >= 100);
  const [loading, start] = useTransition();
  useEffect(() => setJobs(first), [first]);

  const list = jobs.filter((j) => panel === 'all' || j.panel === panel);
  const rows: Row[] = [];
  for (const j of list) {
    const quiet = j.status === 'succeeded' && !j.dryRun && changes(j).total === 0;
    const show =
      status === 'all' || (status === 'failed' ? j.status === 'failed' || j.status === 'cancelled' : !quiet);
    if (show) rows.push({ kind: 'run', job: j });
    else if (status === 'changed') {
      const last = rows.at(-1);
      if (last?.kind === 'quiet') last.jobs.push(j);
      else rows.push({ kind: 'quiet', jobs: [j] });
    }
  }
  const loadMore = () =>
    start(async () => {
      const before = jobs.at(-1)?.createdAt;
      if (!before) return;
      const r = await olderJobsAction(before);
      if (!r.ok) return void toast.error(r.error);
      setJobs((cur) => [...cur, ...r.data.filter((x) => !cur.some((c) => c.id === x.id))]);
      setMore(r.data.length >= 100);
    });

  const failed = jobs.filter((j) => j.status === 'failed').length;
  return (
    <section className="rise rounded-2xl border border-border/80 bg-surface shadow-soft">
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <span className="grid size-8 place-items-center rounded-xl bg-gradient-to-br from-[var(--v4)] to-[var(--v3)] text-white shadow-lift">
          <RefreshCw className="size-4" aria-hidden />
        </span>
        <h2 className="mr-auto font-semibold text-fg">Sync history</h2>
        <div className="flex flex-wrap gap-1.5">
          {[
            { code: 'all', shortName: 'All panels' },
            ...connectors.map((c) => ({ code: c.panel as string, shortName: c.shortName })),
          ].map((p) => (
            <Chip
              key={p.code}
              on={panel === p.code}
              onClick={() => setPanel(p.code)}
              dot={p.code === 'all' ? undefined : PANEL_TONES[p.code]?.[1]}
            >
              {p.shortName}
            </Chip>
          ))}
          <span className="mx-1 w-px bg-border" />
          <Chip on={status === 'changed'} onClick={() => setStatus('changed')}>
            With changes
          </Chip>
          <Chip on={status === 'failed'} onClick={() => setStatus('failed')}>
            Problems{failed ? ` (${failed})` : ''}
          </Chip>
          <Chip on={status === 'all'} onClick={() => setStatus('all')}>
            Everything
          </Chip>
        </div>
        <DownloadMenu
          screen="connectors"
          title="Sync and import history"
          columns={[
            { key: 'started', label: 'Started', type: 'date' },
            { key: 'finished', label: 'Finished', type: 'date' },
            { key: 'panel', label: 'Panel' },
            { key: 'mode', label: 'Data mode' },
            { key: 'kind', label: 'Kind' },
            { key: 'dry', label: 'Test run' },
            { key: 'status', label: 'Status' },
            { key: 'what', label: 'What changed' },
            { key: 'error', label: 'Problem' },
            { key: 'respondents', label: 'Members read', type: 'number' },
            { key: 'newIds', label: 'New identities', type: 'number' },
            { key: 'updIds', label: 'Updated identities', type: 'number' },
            { key: 'auto', label: 'Auto linked', type: 'number' },
            { key: 'review', label: 'For review', type: 'number' },
            { key: 'answers', label: 'Answers changed', type: 'number' },
            { key: 'versions', label: 'Question versions', type: 'number' },
            { key: 'dead', label: 'Could not read', type: 'number' },
          ]}
          rows={jobs.map((j) => ({
            started: j.startedAt,
            finished: j.finishedAt,
            panel: panelLabel(j.panel, connectors),
            mode: j.dataMode,
            kind: j.kind === 'sync' ? 'Sync' : 'Import',
            dry: j.dryRun,
            status: statusOf(j.status).label,
            what: changes(j).text,
            error: explain(j.error)?.text ?? '',
            respondents: num(j.counts, 'respondentsSeen'),
            newIds: num(j.counts, 'identitiesCreated'),
            updIds: num(j.counts, 'identitiesUpdated'),
            auto: num(j.counts, 'autoLinked'),
            review: num(j.counts, 'matchCandidates'),
            answers: num(j.counts, 'answersChanged'),
            versions: num(j.counts, 'questionVersionsCreated'),
            dead: num(j.counts, 'deadLetteredMembers'),
          }))}
        />
      </header>
      {rows.length ? (
        <ul className="divide-y divide-border">
          {rows.map((r, i) =>
            r.kind === 'run' ? (
              <RunRow
                key={r.job.id}
                j={r.job}
                connectors={connectors}
                now={now}
                onOpen={() => setOpen(r.job)}
              />
            ) : expanded.has(r.jobs[0]!.id) ? (
              r.jobs.map((j) => (
                <RunRow key={j.id} j={j} connectors={connectors} now={now} onOpen={() => setOpen(j)} />
              ))
            ) : (
              <li key={`q-${i}`}>
                <button
                  type="button"
                  onClick={() => setExpanded((s) => new Set(s).add(r.jobs[0]!.id))}
                  className="flex w-full items-center gap-2 px-4 py-2 text-left text-[12.5px] text-fg-3 hover:bg-surface-2/60"
                >
                  <span className="grid size-6 place-items-center rounded-full bg-teal-soft text-teal">
                    <Check className="size-3.5" aria-hidden />
                  </span>
                  {fmt(r.jobs.length)} sync{r.jobs.length === 1 ? '' : 's'} with no changes ·{' '}
                  {(() => {
                    const from = ago(r.jobs.at(-1)!.startedAt ?? r.jobs.at(-1)!.createdAt, now);
                    const to = ago(r.jobs[0]!.startedAt ?? r.jobs[0]!.createdAt, now);
                    return from === to ? to : `${from} to ${to}`;
                  })()}
                  <span className="ml-auto text-accent">Show</span>
                </button>
              </li>
            ),
          )}
        </ul>
      ) : (
        <p className="px-4 py-10 text-center text-[13px] text-fg-3">
          {status === 'failed' ? 'No problems. Every run finished.' : 'No runs yet.'}
        </p>
      )}
      <div className="flex items-center justify-center gap-3 border-t border-border px-4 py-3 text-[12.5px] text-fg-3">
        {fmt(jobs.length)} runs loaded
        {more ? (
          <button type="button" onClick={loadMore} disabled={loading} className={btn.secondary}>
            {loading ? <MadpSpin className="size-4" /> : null} Load older
          </button>
        ) : null}
      </div>
      {open ? <RunPanel j={open} connectors={connectors} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}

function Chip({
  on,
  onClick,
  dot,
  children,
}: {
  on: boolean;
  onClick: () => void;
  dot?: string | undefined;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium transition',
        on
          ? 'border-transparent bg-gradient-to-r from-[var(--v1-ink)] to-[var(--v2)] text-white shadow-soft'
          : 'border-border bg-surface text-fg-2 hover:border-accent/50',
      )}
    >
      {dot ? <span className="size-2 rounded-full ring-2 ring-white/60" style={{ background: dot }} /> : null}
      {children}
    </button>
  );
}

function RunRow({
  j,
  connectors,
  now,
  onOpen,
}: {
  j: ImportJob;
  connectors: ConnectorRow[];
  now: number | null;
  onOpen: () => void;
}) {
  const s = statusOf(j.status);
  const ch = changes(j);
  const [a, b] = PANEL_TONES[j.panel] ?? ['var(--v1-pale)', 'var(--v1)'];
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-2/60"
      >
        <span
          className="grid size-8 shrink-0 place-items-center rounded-xl text-[11px] font-bold text-white shadow-soft"
          style={{ backgroundImage: `linear-gradient(135deg, ${a}, ${b})` }}
        >
          {panelLabel(j.panel, connectors).slice(0, 3)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5 text-[13px] font-medium text-fg">
            {panelLabel(j.panel, connectors)} {j.kind === 'sync' ? 'sync' : j.dryRun ? 'test run' : 'import'}
            <Badge tone={s.tone}>{s.label}</Badge>
            {j.dataMode === 'demo' ? <Badge tone="demo">DEMO</Badge> : null}
          </span>
          <span className="block truncate text-[12px] text-fg-3">
            {j.status === 'failed' || j.status === 'cancelled'
              ? explain(j.error)?.text
              : j.dryRun
                ? `Found ${fmt(num(j.counts, 'respondentsSeen'))} members (nothing saved)`
                : ch.text || 'No changes'}
          </span>
        </span>
        <span className="shrink-0 text-right text-[12px] text-fg-3" title={fmtDate(j.startedAt)}>
          {ago(j.startedAt ?? j.createdAt, now)}
        </span>
      </button>
    </li>
  );
}

function RunPanel({
  j,
  connectors,
  onClose,
}: {
  j: ImportJob;
  connectors: ConnectorRow[];
  onClose: () => void;
}) {
  const s = statusOf(j.status);
  const secs =
    j.startedAt && j.finishedAt
      ? Math.round((Date.parse(j.finishedAt) - Date.parse(j.startedAt)) / 1000)
      : null;
  const x = explain(j.error);
  const facts: [string, number][] = [
    ['Members read', num(j.counts, 'respondentsSeen')],
    ['New identities', num(j.counts, 'identitiesCreated')],
    ['Updated identities', num(j.counts, 'identitiesUpdated')],
    ['Linked across panels', num(j.counts, 'autoLinked')],
    ['Sent for a human check', num(j.counts, 'matchCandidates')],
    ['Answers changed', num(j.counts, 'answersChanged')],
    ['Members removed', num(j.counts, 'membersRemoved')],
    ['Question changes', num(j.counts, 'questionVersionsCreated')],
    ['Could not read', num(j.counts, 'deadLetteredMembers')],
  ];
  return (
    <Side
      onClose={onClose}
      icon={<BrandLogo panel={j.panel} size={32} />}
      title={
        <span className="flex flex-wrap items-center gap-2">
          {panelLabel(j.panel, connectors)} {j.kind === 'sync' ? 'sync' : j.dryRun ? 'test run' : 'import'}{' '}
          <Badge tone={s.tone}>{s.label}</Badge>
        </span>
      }
    >
      <p className="text-fg-2">
        Started {fmtDate(j.startedAt)}
        {secs !== null ? `, took ${secs < 60 ? `${secs} seconds` : `${Math.round(secs / 60)} minutes`}` : ''}.
        {j.dryRun ? ' This was a test run, so nothing was saved.' : ''}
      </p>
      {x ? (
        <div className="mt-3 rounded-xl border border-danger/30 bg-danger-soft p-3 text-danger">
          <p className="font-semibold">What went wrong</p>
          <p className="text-fg-2">{x.text}</p>
          {x.fix ? (
            <Link href={x.fix.href} className={`${btn.secondary} mt-2`}>
              {x.fix.label}
            </Link>
          ) : null}
        </div>
      ) : null}
      <dl className="mt-4 grid grid-cols-2 gap-2">
        {facts.map(([k, v]) => (
          <div key={k} className={cn('rounded-xl border border-border px-3 py-2', !v && 'opacity-60')}>
            <dt className="text-[11.5px] text-fg-3">{k}</dt>
            <dd className="text-[18px] font-bold text-fg">{fmt(v)}</dd>
          </div>
        ))}
      </dl>
      {j.kind !== 'sync' ? (
        <Link href={`/connectors/imports/${j.id}`} className={`${btn.primary} mt-4`}>
          See the full reconciliation <ArrowRight className="size-4" aria-hidden />
        </Link>
      ) : null}
    </Side>
  );
}
