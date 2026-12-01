'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  ExternalLink,
  Gift,
  Lightbulb,
  Medal,
  Pencil,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  TrendingUp,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { unwrap } from '@/lib/result';
import { Badge, btn, fmt, pill } from '@/components/ui';
import { CountUp, Ring } from '@/components/dashboard/fx';
import { TopicInfo } from '@/components/screen-info';
import { DownloadMenu } from '@/components/files';
import { PANEL_TONES } from '@/lib/panel-tones';
import { folderIcon, folderName, folderTone } from '../question-bank/bank-meta';
import { Heatmap, TrendChart } from './charts';
import {
  decideOffer,
  draftOffer,
  draftReminder,
  findMembers,
  memberFreshness,
  setGoal,
  setRule,
  type MemberHit,
} from './actions';
import {
  freshShare,
  healthTone,
  healthWord,
  METRIC_LABEL,
  metricOf,
  pct,
  profiledShare,
  type Advice,
  type Freshness,
  type Metric,
  type PanelFreshness,
} from './model';

const tones = (p: string) => PANEL_TONES[p] ?? (['#818cf8', '#6366f1'] as [string, string]);

export function FreshnessBoard({
  data,
  panels,
  segments,
  meId,
}: {
  data: Freshness;
  panels: { code: string; name: string }[];
  segments: { key: string; label: string }[];
  meId: string | null;
}) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const panelName = (c: string) => panels.find((p) => p.code === c)?.name ?? c.toUpperCase();
  const [focus, setFocus] = useState(data.panels[0]?.panel ?? '');
  const [days, setDays] = useState(data.staleDays);
  const p = data.panels.find((x) => x.panel === focus) ?? data.panels[0];
  const race = useMemo(() => [...data.panels].sort((a, b) => b.health - a.health), [data.panels]);

  const go = (patch: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch))
      if (v === null) q.delete(k);
      else q.set(k, v);
    router.push(`${path}?${q}`);
  };

  if (!p) return null;
  const allFresh = p.advice.length === 1 && p.advice[0]!.id === 'all_fresh';

  return (
    <div className="space-y-5">
      {/* Panel race: every panel side by side, best health first. */}
      <section className="grid gap-3 md:grid-cols-3">
        {race.map((x, i) => {
          const [a, b] = healthTone(x.health);
          const picked = x.panel === p.panel;
          return (
            <button
              key={x.panel}
              type="button"
              onClick={() => setFocus(x.panel)}
              className={`rise group relative overflow-hidden rounded-3xl border bg-surface p-4 text-left shadow-soft transition hover:-translate-y-1 hover:shadow-lg ${picked ? 'border-accent ring-2 ring-accent/30' : 'border-border'}`}
              style={{ animationDelay: `${i * 70}ms` }}
            >
              <span
                className="absolute inset-x-0 top-0 h-1.5"
                style={{ background: `linear-gradient(90deg, ${tones(x.panel)[0]}, ${tones(x.panel)[1]})` }}
              />
              <div className="flex items-center gap-4">
                <Ring
                  value={x.health}
                  max={100}
                  size={96}
                  stroke={10}
                  from={a}
                  to={b}
                  label={`${panelName(x.panel)} health ${x.health} of 100`}
                >
                  <span className="text-center leading-tight">
                    <CountUp value={x.health} className="block text-2xl font-bold text-fg" />
                    <span className="text-[10px] text-fg-3">of 100</span>
                  </span>
                </Ring>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {i === 0 && race.length > 1 ? (
                      <Medal className="size-4 text-[#f59e0b]" aria-label="Best this week" />
                    ) : null}
                    <span className="text-[16px] font-bold text-fg">{panelName(x.panel)}</span>
                  </div>
                  <span
                    className="mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold text-white"
                    style={{ background: `linear-gradient(90deg, ${a}, ${b})` }}
                  >
                    {healthWord(x.health)}
                  </span>
                  <dl className="mt-2 grid grid-cols-3 gap-1 text-[11px]">
                    <div>
                      <dt className="text-fg-3">Profiled</dt>
                      <dd className="font-semibold text-fg">{pct(profiledShare(x))}</dd>
                    </div>
                    <div>
                      <dt className="text-fg-3">Up to date</dt>
                      <dd className="font-semibold text-fg">{pct(freshShare(x))}</dd>
                    </div>
                    <div>
                      <dt className="text-fg-3">Due</dt>
                      <dd className="font-semibold text-fg">{fmt(x.dueForCheck)}</dd>
                    </div>
                  </dl>
                </div>
              </div>
            </button>
          );
        })}
      </section>

      {/* Toolbar: panel, segment, how old is old, export. */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface/80 p-3 shadow-soft backdrop-blur">
        {data.panels.map((x) => (
          <button key={x.panel} className={pill(x.panel === p.panel)} onClick={() => setFocus(x.panel)}>
            <span className="size-1.5 rounded-full" style={{ background: tones(x.panel)[1] }} aria-hidden />
            {panelName(x.panel)}
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <button className={pill(!data.segment)} onClick={() => go({ segment: null })}>
          <Users className="size-3.5" aria-hidden /> Everyone
        </button>
        {segments.map((s) => (
          <button key={s.key} className={pill(data.segment === s.key)} onClick={() => go({ segment: s.key })}>
            {s.label}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-[12.5px] text-fg-2">
          <Clock className="size-4 text-fg-3" aria-hidden />
          Old after
          <input
            type="range"
            min={30}
            max={730}
            step={15}
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            onMouseUp={() => days !== data.staleDays && go({ staleDays: String(days) })}
            onTouchEnd={() => days !== data.staleDays && go({ staleDays: String(days) })}
            onKeyUp={() => days !== data.staleDays && go({ staleDays: String(days) })}
            className="w-32 accent-[#6366f1]"
            aria-label="Days before an answer counts as old"
          />
          <b className="w-16 text-fg">{days} days</b>
        </label>
        <DownloadMenu
          screen="freshness"
          title={`Profile freshness · ${panelName(p.panel)}`}
          subtitle={`Old after ${data.staleDays} days${data.segment ? ` · segment ${data.segment}` : ''} · health ${p.health}/100`}
          columns={[
            { key: 'part', label: 'Part' },
            { key: 'label', label: 'Name' },
            { key: 'key', label: 'Key' },
            { key: 'members', label: 'Members or answers', type: 'number' },
            { key: 'coverage', label: 'Coverage (%)', type: 'number' },
            { key: 'stale', label: 'Old', type: 'number' },
          ]}
          rows={[
            ...p.topics.map((t) => ({
              part: 'Topic',
              label: folderName(t.topic),
              key: t.topic,
              members: t.answered,
              coverage: null,
              stale: t.stale,
            })),
            ...p.impact.map((q) => ({
              part: 'Biggest impact',
              label: q.label,
              key: q.sourceQuestionId,
              members: q.answered,
              coverage: null,
              stale: q.stale,
            })),
            ...p.leastAnswered.map((q) => ({
              part: 'Least answered',
              label: q.label,
              key: q.sourceQuestionId,
              members: q.answered,
              coverage: Math.round(q.coverage * 100),
              stale: q.stale,
            })),
            ...p.attributes.map((a) => ({
              part: 'Common question',
              label: a.label,
              key: a.key,
              members: a.members,
              coverage: Math.round(a.coverage * 100),
              stale: a.stale,
            })),
          ]}
        />
        <button className={btn.secondary} onClick={() => window.print()}>
          <Printer className="size-4" aria-hidden /> Print
        </button>
        <TopicInfo
          title="Profile freshness"
          align="right"
          help={{
            why: 'Surveys target members by their profile answers. Old or missing answers send surveys to the wrong people, so they are rechecked every 6 months.',
            where:
              'The health score and advice here feed the dashboard’s Monday card. Reminders become drafts in Lifecycle automations.',
            how: [
              'Pick a panel at the top. The ring is its health: profiled 35%, up to date 40%, deep profiles 25%.',
              'Do the cards under “What to do now” from the top; each says why it appeared.',
              'Set “ask again after” days per topic when some answers age faster (income, phones).',
              'Set a goal; the card turns red when the panel is below it.',
              'Look at one member to see which of their answers are old.',
            ],
          }}
        />
      </div>

      {allFresh ? <AllFresh name={panelName(p.panel)} /> : null}

      <div className="grid gap-5 xl:grid-cols-[1.15fr_1fr]">
        <AdviceBox p={p} days={data.staleDays} panelName={panelName} />
        <div className="space-y-5">
          <Box title="Trend" icon={TrendingUp} hint="Health score per panel, last 90 days">
            <TrendChart rows={data.trend} panels={data.panels.map((x) => x.panel)} panelName={panelName} />
            <div className="mt-1 flex flex-wrap gap-3 text-[11.5px] text-fg-2">
              {data.panels.map((x) => (
                <span key={x.panel} className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-4 rounded-full" style={{ background: tones(x.panel)[1] }} />{' '}
                  {panelName(x.panel)}
                </span>
              ))}
            </div>
          </Box>
          <Goals p={p} panelName={panelName} />
        </div>
      </div>

      <Topics p={p} rules={data.rules} days={data.staleDays} panelName={panelName} />

      <div className="grid gap-5 xl:grid-cols-2">
        <Box title="Biggest impact" icon={Target} hint="Old answers that surveys and audiences lean on most">
          {p.impact.length ? (
            <ol className="space-y-1.5">
              {p.impact.map((q, i) => (
                <li
                  key={q.sourceQuestionId}
                  className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2"
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#fb7185] to-[#e11d48] text-[12px] font-bold text-white">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-fg">
                      {q.label || q.sourceQuestionId}
                    </span>
                    <span className="text-[11px] text-fg-3">
                      {fmt(q.stale)} of {fmt(q.answered)} answers old
                      {q.inQuestionnaires
                        ? ` · in ${q.inQuestionnaires} questionnaire${q.inQuestionnaires === 1 ? '' : 's'}`
                        : ''}
                      {q.linked ? ' · linked to a common question' : ''}
                    </span>
                  </span>
                  <BankLink id={q.sourceQuestionId} />
                </li>
              ))}
            </ol>
          ) : (
            <p className="py-6 text-center text-[12.5px] text-fg-3">No old answers. Nothing to chase.</p>
          )}
        </Box>
        <Box title="Least answered" icon={AlertTriangle} hint="Questions few active members have answered">
          <ul className="space-y-1.5">
            {p.leastAnswered.map((q) => (
              <li
                key={q.sourceQuestionId}
                className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-fg">
                    {q.label || q.sourceQuestionId}
                  </span>
                  <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-2">
                    <span
                      className="block h-full rounded-full"
                      style={{
                        width: `${Math.max(2, q.coverage * 100)}%`,
                        background: q.coverage >= 0.6 ? '#10b981' : q.coverage >= 0.3 ? '#f59e0b' : '#e11d48',
                      }}
                    />
                  </span>
                </span>
                <span className="w-10 text-right font-mono text-[11.5px] text-fg-2">{pct(q.coverage)}</span>
                <BankLink id={q.sourceQuestionId} />
              </li>
            ))}
          </ul>
          {p.hiddenSensitiveQuestions ? (
            <p className="mt-2 text-[11.5px] text-fg-3">
              {fmt(p.hiddenSensitiveQuestions)} health questions are hidden because you do not have health
              access.
            </p>
          ) : null}
        </Box>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Box title="When answers were updated" icon={CheckCircle2} hint="One square per day, last 12 months">
          <Heatmap data={p.heatmap} tone={tones(p.panel)} />
        </Box>
        <Box
          title="How much of the bank members answered"
          icon={Users}
          hint={`${fmt(p.questionBank)} questions in ${panelName(p.panel)}'s bank`}
        >
          <Bands p={p} />
        </Box>
      </div>

      <MemberCard panel={p.panel} panelName={panelName} />

      <div className="grid gap-5 xl:grid-cols-2">
        <Reminders data={data} p={p} days={data.staleDays} panelName={panelName} />
        <Offers data={data} p={p} meId={meId} panelName={panelName} />
      </div>

      <Box title="Common questions" icon={Sparkles} hint="Coverage through approved mappings only">
        {p.attributes.length ? (
          <ul className="grid gap-2 md:grid-cols-2">
            {p.attributes.map((a) => (
              <li key={a.key} className="rounded-xl border border-border bg-surface px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[13px] font-medium text-fg">{a.label}</span>
                  <span className="font-mono text-[11.5px] text-fg-2">{pct(a.coverage)}</span>
                </div>
                <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <span
                    className="block h-full rounded-full bg-gradient-to-r from-[#34d399] to-[#059669]"
                    style={{ width: `${a.coverage * 100}%` }}
                  />
                </span>
                <span className="text-[11px] text-fg-3">
                  {fmt(a.members)} members · {fmt(a.stale)} old
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-4 text-center text-[12.5px] text-fg-3">
            No common questions linked for {panelName(p.panel)} yet. Link them in the{' '}
            <Link href="/mappings" className="font-semibold text-accent hover:underline">
              Mapping workbench
            </Link>
            .
          </p>
        )}
      </Box>
    </div>
  );
}

function Box({
  title,
  hint,
  icon: I,
  children,
  action,
}: {
  title: string;
  hint?: string;
  icon: typeof Target;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="rise rounded-3xl border border-border bg-surface p-4 shadow-soft">
      <header className="mb-3 flex items-start gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#818cf8] to-[#8b5cf6] text-white shadow">
          <I className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[14.5px] font-semibold text-fg">{title}</h3>
          {hint ? <p className="text-[11.5px] text-fg-3">{hint}</p> : null}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

const BankLink = ({ id }: { id: string }) => (
  <Link
    href={`/question-bank/${encodeURIComponent(id)}`}
    className={btn.ghost}
    title="Open in the question bank"
  >
    <ExternalLink className="size-3.5" aria-hidden /> Bank
  </Link>
);

function AllFresh({ name }: { name: string }) {
  return (
    <div className="pop-in flex items-center gap-4 rounded-3xl border border-[#a7f3d0] bg-gradient-to-r from-[#ecfdf5] to-[#f0fdfa] p-5">
      <span className="float-icon grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-[#34d399] to-[#059669] text-white shadow-lg">
        <CheckCircle2 className="size-7" aria-hidden />
      </span>
      <div>
        <p className="text-lg font-semibold text-[#065f46]">{name} is fresh!</p>
        <p className="text-[13px] text-[#047857]">
          No rule found anything to fix. Come back next week, or raise the goal.
        </p>
      </div>
    </div>
  );
}

const TONE: Record<Advice['tone'], string> = {
  bad: 'border-[#fecdd3] bg-[#fff1f2]',
  warn: 'border-[#fde68a] bg-[#fffbeb]',
  good: 'border-[#a7f3d0] bg-[#ecfdf5]',
};
const DOT: Record<Advice['tone'], string> = { bad: '#e11d48', warn: '#f59e0b', good: '#10b981' };

/** "What to do now": the rule-based advice, each with the one button that fixes it. */
function AdviceBox({
  p,
  days,
  panelName,
}: {
  p: PanelFreshness;
  days: number;
  panelName: (c: string) => string;
}) {
  const [pending, start] = useTransition();
  const remind = () =>
    start(async () => {
      try {
        await unwrap(draftReminder(p.panel, days));
        toast.success(
          'Reminder saved as a draft in Lifecycle automations. It sends nothing until it is approved.',
          {
            action: { label: 'Open', onClick: () => (window.location.href = '/communications/automations') },
          },
        );
      } catch (e) {
        toast.error((e as Error).message);
      }
    });
  return (
    <Box
      title="What to do now"
      icon={Lightbulb}
      hint={`Rule-based, for ${panelName(p.panel)}. Most urgent first.`}
    >
      <ul className="space-y-2">
        {p.advice.map((a, i) => (
          <li
            key={`${a.id}-${i}`}
            className={`rise rounded-2xl border p-3 ${TONE[a.tone]}`}
            style={{ animationDelay: `${i * 60}ms` }}
          >
            <div className="flex items-start gap-2.5">
              <span
                className="mt-1.5 size-2.5 shrink-0 rounded-full"
                style={{ background: DOT[a.tone] }}
                aria-hidden
              />
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold text-fg">{a.title}</p>
                <p className="text-[12px] text-fg-2">{a.detail}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {a.id === 'due' ? (
                    <button className={btn.primary} disabled={pending} onClick={remind}>
                      <BellRing className="size-4" aria-hidden /> Prepare a reminder
                    </button>
                  ) : null}
                  {a.id === 'never_profiled' ? (
                    <Link className={btn.secondary} href="/communications/automations">
                      <BellRing className="size-4" aria-hidden /> Incomplete-profile reminders
                    </Link>
                  ) : null}
                  {a.id === 'old_topic' && a.topic ? (
                    <a className={btn.secondary} href={`#topic-${a.topic}`}>
                      <RefreshCw className="size-4" aria-hidden /> Set “ask again” for {folderName(a.topic)}
                    </a>
                  ) : null}
                  {a.id === 'thin_question' && a.questionId ? <BankLink id={a.questionId} /> : null}
                  {a.id === 'no_sync' ? (
                    <Link className={btn.secondary} href="/connectors">
                      <RefreshCw className="size-4" aria-hidden /> Connectors & sync
                    </Link>
                  ) : null}
                  {a.id === 'goal_missed' ? (
                    <a className={btn.secondary} href="#goals">
                      <Target className="size-4" aria-hidden /> See goals
                    </a>
                  ) : null}
                  {a.members && (a.id === 'due' || a.id === 'never_profiled') ? (
                    <a className={btn.ghost} href="#member-card">
                      <UserRound className="size-3.5" aria-hidden /> Look at a member
                    </a>
                  ) : null}
                </div>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </Box>
  );
}

function Goals({ p, panelName }: { p: PanelFreshness; panelName: (c: string) => string }) {
  const [pending, start] = useTransition();
  const [edit, setEdit] = useState<Metric | null>(null);
  const [val, setVal] = useState(80);
  const save = (m: Metric, target: number | null) =>
    start(async () => {
      try {
        await unwrap(setGoal(p.panel, m, target));
        toast.success(target === null ? 'Goal removed' : `Goal set: ${METRIC_LABEL[m]} ${target}`);
        setEdit(null);
      } catch (e) {
        toast.error((e as Error).message);
      }
    });
  return (
    <div id="goals">
      <Box
        title="Goals"
        icon={Target}
        hint={`Targets for ${panelName(p.panel)}; the dashboard warns when a panel is below one`}
      >
        <ul className="space-y-2.5">
          {(['health', 'profiled', 'fresh'] as Metric[]).map((m) => {
            const g = p.goals.find((x) => x.metric === m);
            const v = metricOf(m, p);
            const ok = !g || v >= g.target;
            return (
              <li key={m}>
                <div className="flex items-center justify-between gap-2 text-[12.5px]">
                  <span className="font-medium text-fg">{METRIC_LABEL[m]}</span>
                  <span className="flex items-center gap-1.5">
                    <b className="text-fg">{v}</b>
                    {g ? (
                      <span className="text-fg-3">/ goal {g.target}</span>
                    ) : (
                      <span className="text-fg-3">no goal</span>
                    )}
                    <button
                      className={btn.ghost}
                      onClick={() => {
                        setEdit(m);
                        setVal(g?.target ?? Math.min(100, v + 10));
                      }}
                      aria-label={`Set the ${METRIC_LABEL[m]} goal`}
                    >
                      <Pencil className="size-3.5" />
                    </button>
                  </span>
                </div>
                <div className="relative mt-1 h-2.5 overflow-hidden rounded-full bg-surface-2">
                  <span
                    className="grow-x block h-full rounded-full"
                    style={{
                      width: `${v}%`,
                      background: ok
                        ? 'linear-gradient(90deg,#34d399,#059669)'
                        : 'linear-gradient(90deg,#fb7185,#e11d48)',
                    }}
                  />
                  {g ? (
                    <span
                      className="absolute top-0 h-full w-0.5 bg-fg"
                      style={{ left: `${g.target}%` }}
                      title={`Goal ${g.target}`}
                    />
                  ) : null}
                </div>
                {edit === m ? (
                  <div className="pop-in mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-surface-2 p-2 text-[12.5px]">
                    <input
                      type="range"
                      min={1}
                      max={100}
                      value={val}
                      onChange={(e) => setVal(Number(e.target.value))}
                      className="w-40 accent-[#6366f1]"
                    />
                    <b>{val}</b>
                    <button className={btn.primary} disabled={pending} onClick={() => save(m, val)}>
                      Save
                    </button>
                    {g ? (
                      <button className={btn.ghost} disabled={pending} onClick={() => save(m, null)}>
                        Remove
                      </button>
                    ) : null}
                    <button className={btn.ghost} onClick={() => setEdit(null)} aria-label="Cancel">
                      <X className="size-3.5" />
                    </button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Box>
    </div>
  );
}

/** Topic folders, each with how much is old and its own "ask again after" days. */
function Topics({
  p,
  rules,
  days,
  panelName,
}: {
  p: PanelFreshness;
  rules: Freshness['rules'];
  days: number;
  panelName: (c: string) => string;
}) {
  const [pending, start] = useTransition();
  const [edit, setEdit] = useState<string | null>(null);
  const [val, setVal] = useState(180);
  const [scope, setScope] = useState<'panel' | '*'>('panel');
  const [all, setAll] = useState(false);
  const shown = all ? p.topics : p.topics.slice(0, 12);
  const ruleFor = (t: string) =>
    rules.find((r) => r.panel === p.panel && r.topic === t) ??
    rules.find((r) => r.panel === '*' && r.topic === t);
  const save = (topic: string, v: number | null, panel: string) =>
    start(async () => {
      try {
        await unwrap(setRule(panel, topic, v));
        toast.success(
          v === null
            ? `${folderName(topic)} uses the default again`
            : `${folderName(topic)}: ask again after ${v} days`,
        );
        setEdit(null);
      } catch (e) {
        toast.error((e as Error).message);
      }
    });
  return (
    <Box
      title="Topics"
      icon={RefreshCw}
      hint={`Each folder of ${panelName(p.panel)}'s questions: how much is old. Default: old after ${days} days.`}
      action={
        p.topics.length > 12 ? (
          <button className={btn.ghost} onClick={() => setAll((a) => !a)}>
            {all ? 'Show fewer' : `Show all ${p.topics.length}`}
          </button>
        ) : null
      }
    >
      <ul className="grid items-start gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((t, i) => {
          const I = folderIcon(t.topic);
          const [a, b] = folderTone(t.topic);
          const share = t.answered ? t.stale / t.answered : 0;
          const r = ruleFor(t.topic);
          return (
            <li
              key={t.topic}
              id={`topic-${t.topic}`}
              className="rise scroll-mt-24 rounded-2xl border border-border bg-surface p-3 transition hover:-translate-y-0.5 hover:shadow-md"
              style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className="grid size-9 shrink-0 place-items-center rounded-xl text-white shadow"
                  style={{ background: `linear-gradient(135deg, ${a}, ${b})` }}
                >
                  <I className="size-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold text-fg">{folderName(t.topic)}</p>
                  <p className="text-[11px] text-fg-3">
                    {t.questions} questions · {fmt(t.answered)} answers
                  </p>
                </div>
                <span
                  className={`text-[13px] font-bold ${share >= 0.6 ? 'text-[#e11d48]' : share >= 0.3 ? 'text-[#d97706]' : 'text-[#059669]'}`}
                >
                  {pct(share)}
                </span>
              </div>
              <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-[#d1fae5]">
                <span
                  className="block h-full rounded-full bg-gradient-to-r from-[#fb7185] to-[#e11d48]"
                  style={{ width: `${share * 100}%` }}
                />
              </span>
              <div className="mt-2 flex items-center justify-between gap-2 text-[11.5px]">
                {r ? (
                  <Badge tone="accent">
                    Ask again after {r.maxAgeDays} days{r.panel === '*' ? ' (all panels)' : ''}
                  </Badge>
                ) : (
                  <span className="text-fg-3">Default: {days} days</span>
                )}
                <button
                  className={btn.ghost}
                  onClick={() => {
                    setEdit(t.topic);
                    setVal(r?.maxAgeDays ?? days);
                    setScope(r?.panel === '*' ? '*' : 'panel');
                  }}
                >
                  <Pencil className="size-3" aria-hidden /> Ask again…
                </button>
              </div>
              {edit === t.topic ? (
                <div className="pop-in mt-2 space-y-2 rounded-xl bg-surface-2 p-2 text-[12px]">
                  <label className="flex items-center gap-2">
                    After
                    <input
                      type="range"
                      min={30}
                      max={1095}
                      step={15}
                      value={val}
                      onChange={(e) => setVal(Number(e.target.value))}
                      className="flex-1 accent-[#6366f1]"
                    />
                    <b className="w-14">{val} days</b>
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={scope}
                      onChange={(e) => setScope(e.target.value as 'panel' | '*')}
                      className="rounded-md border border-border bg-surface px-1.5 py-1"
                    >
                      <option value="panel">Only {panelName(p.panel)}</option>
                      <option value="*">Every panel</option>
                    </select>
                    <button
                      className={btn.primary}
                      disabled={pending}
                      onClick={() => save(t.topic, val, scope === '*' ? '*' : p.panel)}
                    >
                      Save
                    </button>
                    {r ? (
                      <button
                        className={btn.ghost}
                        disabled={pending}
                        onClick={() => save(t.topic, null, r.panel)}
                      >
                        Use default
                      </button>
                    ) : null}
                    <button className={btn.ghost} onClick={() => setEdit(null)} aria-label="Cancel">
                      <X className="size-3.5" />
                    </button>
                  </div>
                  <p className="text-[11px] text-fg-3">
                    MADP counts answers older than this as old. It does not change anything on the panel.
                  </p>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Box>
  );
}

function Bands({ p }: { p: PanelFreshness }) {
  const max = Math.max(1, ...p.completeness.map((b) => b.members));
  const colours = ['#fb7185', '#fbbf24', '#60a5fa', '#34d399'];
  return (
    <div className="flex h-44 items-end gap-3 px-2">
      {p.completeness.map((b, i) => (
        <div key={b.band} className="flex flex-1 flex-col items-center gap-1">
          <span className="text-[12px] font-bold text-fg">{fmt(b.members)}</span>
          <span
            className="grow-y w-full rounded-t-xl shadow-md"
            style={{
              height: `${Math.max(4, (b.members / max) * 120)}px`,
              background: `linear-gradient(180deg, ${colours[i]}, ${colours[i]}aa)`,
            }}
          />
          <span className="text-center text-[10.5px] text-fg-3">{b.band}</span>
        </div>
      ))}
    </div>
  );
}

/** One member's answers with their age. Uses the member directory's search; every look is audited. */
function MemberCard({ panel, panelName }: { panel: string; panelName: (c: string) => string }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<MemberHit[] | null>(null);
  const [card, setCard] = useState<{
    hit: MemberHit;
    data: Awaited<ReturnType<typeof memberFreshness>>;
  } | null>(null);
  const [pending, start] = useTransition();
  const search = () =>
    start(async () => {
      try {
        setHits(await unwrap(findMembers(q.trim(), panel)));
      } catch (e) {
        toast.error((e as Error).message);
      }
    });
  const open = (hit: MemberHit) =>
    start(async () => {
      const data = await memberFreshness(hit.id, panel);
      if (!data.ok) return void toast.error(data.error);
      setCard({ hit, data });
    });
  const d = card?.data.ok ? card.data.data : null;
  const old = d?.items.filter((i) => i.stale).length ?? 0;
  return (
    <div id="member-card" className="scroll-mt-24">
      <Box
        title="Look at one member"
        icon={UserRound}
        hint={`Search ${panelName(panel)} by member id, full e-mail or city. Each look is recorded in the audit log.`}
      >
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim().length >= 2) search();
          }}
        >
          <label className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-3"
              aria-hidden
            />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Member id, e-mail or city"
              className="w-full rounded-xl border border-border bg-surface py-2 pr-3 pl-9 text-[13px]"
            />
          </label>
          <button className={btn.primary} disabled={pending || q.trim().length < 2}>
            Find
          </button>
        </form>
        {hits ? (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {hits.map((h) => (
              <li key={h.id}>
                <button onClick={() => open(h)} className={`${pill(card?.hit.id === h.id)}`}>
                  <UserRound className="size-3.5" aria-hidden /> {h.email ?? h.id.slice(0, 8)}
                  {h.place ? <span className="opacity-70">· {h.place}</span> : null}
                </button>
              </li>
            ))}
            {!hits.length ? <li className="text-[12.5px] text-fg-3">Nobody found.</li> : null}
          </ul>
        ) : null}
        {d ? (
          <div className="pop-in mt-3 rounded-2xl border border-border bg-surface-2/40 p-3">
            <div className="mb-2 flex flex-wrap items-center gap-3">
              <Ring
                value={d.items.length - old}
                max={Math.max(1, d.items.length)}
                size={64}
                stroke={7}
                from="#34d399"
                to="#059669"
                label="Share of this member's answers that are up to date"
              >
                <span className="text-[12px] font-bold">
                  {d.items.length ? pct((d.items.length - old) / d.items.length) : '0%'}
                </span>
              </Ring>
              <div className="text-[12.5px]">
                <p className="font-semibold text-fg">{card!.hit.email ?? card!.hit.id}</p>
                <p className="text-fg-3">
                  {d.items.length} of {d.questionBank} questions answered · {old} old
                  {d.hiddenHealth ? ' · health answers hidden' : ''}
                </p>
              </div>
              <Link href={`/panellists/${card!.hit.id}`} className={`${btn.ghost} ml-auto`}>
                <ExternalLink className="size-3.5" aria-hidden /> Full profile
              </Link>
            </div>
            <ul className="grid max-h-72 gap-1 overflow-y-auto pr-1 md:grid-cols-2">
              {d.items.map((i) => (
                <li
                  key={i.sourceQuestionId}
                  className="flex items-center gap-2 rounded-lg bg-surface px-2.5 py-1.5 text-[12px]"
                >
                  <span
                    className={`size-2 shrink-0 rounded-full ${i.stale ? 'bg-[#e11d48]' : 'bg-[#10b981]'}`}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate text-fg" title={i.label}>
                    {i.label}
                  </span>
                  <span
                    className={`shrink-0 font-mono text-[11px] ${i.stale ? 'text-[#e11d48]' : 'text-fg-3'}`}
                  >
                    {i.ageDays} d
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Box>
    </div>
  );
}

function Reminders({
  data,
  p,
  days,
  panelName,
}: {
  data: Freshness;
  p: PanelFreshness;
  days: number;
  panelName: (c: string) => string;
}) {
  const [pending, start] = useTransition();
  const list = data.reminders.filter((r) => r.panel === p.panel);
  return (
    <Box
      title="Reminders and their results"
      icon={BellRing}
      hint="Members contacted, and how many updated an answer afterwards"
      action={
        <button
          className={btn.secondary}
          disabled={pending}
          onClick={() =>
            start(async () => {
              try {
                await unwrap(draftReminder(p.panel, days));
                toast.success(
                  'Saved as a draft in Lifecycle automations. It sends nothing until it is approved.',
                );
              } catch (e) {
                toast.error((e as Error).message);
              }
            })
          }
        >
          <BellRing className="size-4" aria-hidden /> Prepare a reminder
        </button>
      }
    >
      {list.length ? (
        <ul className="space-y-2">
          {list.map((r) => {
            const rate = r.contacted ? r.updatedAfter / r.contacted : 0;
            return (
              <li key={r.id} className="rounded-xl border border-border bg-surface px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <Link
                    href={`/communications/automations`}
                    className="truncate text-[13px] font-medium text-fg hover:underline"
                  >
                    {r.name}
                  </Link>
                  <Badge tone={r.trigger === 'stale_profile' ? 'accent' : 'neutral'}>
                    {r.trigger === 'stale_profile' ? 'Old answers' : 'Incomplete profile'}
                  </Badge>
                </div>
                <div className="mt-1.5 flex items-center gap-2 text-[11.5px] text-fg-2">
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
                    <span
                      className="block h-full rounded-full bg-gradient-to-r from-[#818cf8] to-[#ec4899]"
                      style={{ width: `${rate * 100}%` }}
                    />
                  </span>
                  {fmt(r.contacted)} contacted → <b>{fmt(r.updatedAfter)}</b> updated ({pct(rate)})
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="py-4 text-center text-[12.5px] text-fg-3">
          No reminder about profiles for {panelName(p.panel)} yet. “Prepare a reminder” makes a draft that a
          second admin approves before anything is sent.
        </p>
      )}
    </Box>
  );
}

function Offers({
  data,
  p,
  meId,
  panelName,
}: {
  data: Freshness;
  p: PanelFreshness;
  meId: string | null;
  panelName: (c: string) => string;
}) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState('');
  const [points, setPoints] = useState(50);
  const [note, setNote] = useState('');
  const list = data.offers.filter((o) => o.panel === p.panel);
  const run = (fn: () => Promise<unknown>, ok: string) =>
    start(async () => {
      try {
        await fn();
        toast.success(ok);
        setOpen(false);
      } catch (e) {
        toast.error((e as Error).message);
      }
    });
  return (
    <Box
      title="Bonus points offers"
      icon={Gift}
      hint="Drafts only. A second admin decides; no points move from MADP."
      action={
        <button className={btn.secondary} onClick={() => setOpen((o) => !o)}>
          <Gift className="size-4" aria-hidden /> New offer
        </button>
      }
    >
      {open ? (
        <div className="pop-in mb-3 grid gap-2 rounded-2xl bg-surface-2 p-3 text-[12.5px] sm:grid-cols-2">
          <label className="grid gap-1">
            Topic (optional)
            <select
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="rounded-lg border border-border bg-surface px-2 py-1.5"
            >
              <option value="">Any old answer</option>
              {p.topics.map((t) => (
                <option key={t.topic} value={t.topic}>
                  {folderName(t.topic)}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            Points
            <input
              type="number"
              min={1}
              max={10000}
              value={points}
              onChange={(e) => setPoints(Number(e.target.value))}
              className="rounded-lg border border-border bg-surface px-2 py-1.5"
            />
          </label>
          <label className="grid gap-1 sm:col-span-2">
            Note for the approver
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              className="rounded-lg border border-border bg-surface px-2 py-1.5"
            />
          </label>
          <div className="sm:col-span-2">
            <button
              className={btn.primary}
              disabled={pending || points < 1}
              onClick={() =>
                run(() => unwrap(draftOffer(p.panel, topic || null, points, note)), 'Offer saved as a draft')
              }
            >
              Save draft
            </button>
          </div>
        </div>
      ) : null}
      {list.length ? (
        <ul className="space-y-1.5">
          {list.map((o) => (
            <li
              key={o.id}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-[12.5px]"
            >
              <Gift className="size-4 text-[#ec4899]" aria-hidden />
              <span className="min-w-0 flex-1">
                <b>{fmt(o.points)} points</b> for updating {o.topic ? folderName(o.topic) : 'any old answer'}
                {o.note ? <span className="block truncate text-[11px] text-fg-3">{o.note}</span> : null}
              </span>
              <Badge tone={o.status === 'approved' ? 'teal' : o.status === 'rejected' ? 'danger' : 'warn'}>
                {o.status}
              </Badge>
              {o.status === 'draft' && o.createdBy !== meId ? (
                <>
                  <button
                    className={btn.ghost}
                    disabled={pending}
                    onClick={() => run(() => unwrap(decideOffer(o.id, 'approve')), 'Offer approved')}
                  >
                    Approve
                  </button>
                  <button
                    className={btn.ghost}
                    disabled={pending}
                    onClick={() => run(() => unwrap(decideOffer(o.id, 'reject')), 'Offer rejected')}
                  >
                    Reject
                  </button>
                </>
              ) : o.status === 'draft' ? (
                <span className="text-[11px] text-fg-3">waiting for another admin</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : !open ? (
        <p className="py-4 text-center text-[12.5px] text-fg-3">No offers for {panelName(p.panel)} yet.</p>
      ) : null}
    </Box>
  );
}
