'use client';

import { useState } from 'react';
import { BarChart3, Check, Flame, Gavel, Medal, Target, Trophy, Wand2, X } from 'lucide-react';
import { btn, fmt } from '@/components/ui';
import { decideFix, decideQualityRule, draftQualityRule, setQualityGoal } from './actions';
import { CHECK_HELP, GOAL_LABEL, LIGHT, lightOf, type GoalMetric, type Overview, type PanelQuality, type TeamRow } from './model';
import { Box, useRun } from './parts';

export function Goals({ p, panelName, canReview }: { p: PanelQuality; panelName: (c: string) => string; canReview: boolean }) {
  const { pending, run } = useRun();
  const [edit, setEdit] = useState<GoalMetric | null>(null);
  const [val, setVal] = useState(80);
  const now: Record<GoalMetric, number> = { score: p.score, email_verified: p.emailVerifiedPct, clean: p.clean };
  return (
    <Box id="goals" title="Goals" icon={Target} from="var(--v2-soft)" to="var(--v2-ink)" hint={`Targets the team sets for ${panelName(p.panel)}.`}>
      <ul className="space-y-2.5">
        {(Object.keys(GOAL_LABEL) as GoalMetric[]).map((m) => {
          const g = p.goals.find((x) => x.metric === m);
          const v = now[m];
          const ok = g ? v >= g.target : true;
          return (
            <li key={m}>
              <div className="flex items-center gap-2 text-[12.5px]">
                <span className="flex-1 font-medium text-fg">{GOAL_LABEL[m]}</span>
                <b className={ok ? 'text-[#047857]' : 'text-[#be123c]'}>{v}</b>
                {g ? <span className="text-fg-3">/ {g.target}</span> : null}
                {canReview ? (
                  <button
                    className={btn.ghost}
                    onClick={() => {
                      setEdit(edit === m ? null : m);
                      setVal(g?.target ?? 80);
                    }}
                  >
                    {g ? 'Change' : 'Set goal'}
                  </button>
                ) : null}
              </div>
              <div className="relative mt-1 h-2.5 rounded-full bg-surface-2">
                <span className="grow-x block h-2.5 rounded-full" style={{ width: `${v}%`, background: `linear-gradient(90deg, ${LIGHT[lightOf(v)].from}, ${LIGHT[lightOf(v)].to})` }} />
                {g ? <span className="absolute -top-1 h-4.5 w-0.5 rounded bg-fg" style={{ left: `${g.target}%` }} title={`Goal ${g.target}`} /> : null}
              </div>
              {edit === m ? (
                <div className="pop-in mt-2 flex items-center gap-2 text-[12px]">
                  <input type="range" min={1} max={100} value={val} onChange={(e) => setVal(Number(e.target.value))} className="flex-1 accent-[var(--v2-ink)]" aria-label="Goal" />
                  <b className="w-8">{val}</b>
                  <button className={btn.secondary} disabled={pending} onClick={() => run(() => setQualityGoal(p.panel, m, val), 'Goal saved', () => setEdit(null))}>
                    Save
                  </button>
                  {g ? (
                    <button className={btn.ghost} disabled={pending} onClick={() => run(() => setQualityGoal(p.panel, m, null), 'Goal removed', () => setEdit(null))}>
                      Remove
                    </button>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Box>
  );
}

/** Trust scores in ten bands, colourful, plus the panel's own score bands. */
export function Histogram({ p }: { p: PanelQuality }) {
  const max = Math.max(1, ...p.histogram);
  const q = p.sourceReported.qualityScore;
  return (
    <Box title="How trust is spread" icon={BarChart3} from="#38bdf8" to="#0ea5e9" hint="Each bar is a band of 10 trust points. Tall bars on the right are good.">
      <div className="flex h-40 items-stretch gap-1.5 pt-4">
        {p.histogram.map((n, i) => {
          const l = LIGHT[lightOf(i * 10 + 5)];
          return (
            <div key={i} className="flex h-full flex-1 flex-col items-center gap-1" title={`${i * 10}-${i === 9 ? 100 : i * 10 + 9}: ${fmt(n)} members`}>
              <span className="relative w-full flex-1">
                <span
                  className="grow-y absolute inset-x-0 bottom-0 block origin-bottom rounded-t-lg"
                  style={{ height: `${Math.max(n ? 4 : 0, (n / max) * 100)}%`, background: `linear-gradient(180deg, ${l.from}, ${l.to})`, animationDelay: `${i * 40}ms` }}
                />
                {n ? (
                  <span className="absolute inset-x-0 text-center text-[10px] font-semibold text-fg-2" style={{ bottom: `calc(${Math.max(4, (n / max) * 100)}% + 2px)` }}>
                    {fmt(n)}
                  </span>
                ) : null}
              </span>
              <span className="text-[9.5px] text-fg-3">{i * 10}</span>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-[11.5px] text-fg-3">
        The panel’s own quality score (starts at 100): below 50 <b className="text-[#be123c]">{fmt(q.below50)}</b> · 50-99 <b className="text-[#b45309]">{fmt(q.from50to99)}</b> · 100-149{' '}
        <b className="text-[#047857]">{fmt(q.from100to149)}</b> · 150+ <b className="text-[#047857]">{fmt(q.from150)}</b> · not sent {fmt(q.none)}
      </p>
    </Box>
  );
}

/** "When a member has [problem], take [N] points off." Rules are drafts until a second admin approves. */
export function RuleBuilder({
  data,
  p,
  meId,
  canReview,
  panelName,
}: {
  data: Overview;
  p: PanelQuality;
  meId: string | null;
  canReview: boolean;
  panelName: (c: string) => string;
}) {
  const { pending, run } = useRun();
  const [check, setCheck] = useState(data.checks[0]?.key ?? 'missing_country');
  const [points, setPoints] = useState(10);
  const [scope, setScope] = useState<string>(p.panel);
  const waiting = data.rules.filter((r) => r.status === 'draft');
  const live = data.rules.filter((r) => r.status === 'approved');
  return (
    <Box id="rules" title="Score rules" icon={Gavel} from="var(--v3-soft)" to="var(--v3-ink)" hint="Write a rule like a sentence. Only approved rules change scores; no AI, no guessing.">
      {canReview ? (
        <div className="rounded-2xl border border-dashed border-[#f9a8d4] bg-[var(--p3)]/60 p-3 text-[13px] leading-8">
          When a member of{' '}
          <select value={scope} onChange={(e) => setScope(e.target.value)} className="rounded-lg border border-border bg-surface px-1.5 py-0.5">
            <option value="*">any panel</option>
            {data.panels.map((x) => (
              <option key={x.panel} value={x.panel}>
                {panelName(x.panel)}
              </option>
            ))}
          </select>{' '}
          has{' '}
          <select value={check} onChange={(e) => setCheck(e.target.value)} className="rounded-lg border border-border bg-surface px-1.5 py-0.5">
            {data.checks.map((c) => (
              <option key={c.key} value={c.key}>
                {CHECK_HELP[c.key]?.icon} {CHECK_HELP[c.key]?.short ?? c.label}
              </option>
            ))}
          </select>{' '}
          → take{' '}
          <input type="number" min={0} max={50} value={points} onChange={(e) => setPoints(Number(e.target.value))} className="w-16 rounded-lg border border-border bg-surface px-1.5 py-0.5" aria-label="Points" />{' '}
          points off <span className="text-fg-3">(now {p.points[check] ?? 0})</span>
          <button className={`${btn.primary} ml-2`} disabled={pending} onClick={() => run(() => draftQualityRule(scope, check, points, ''), 'Rule saved as a draft. A second admin has to approve it.')}>
            Save as draft
          </button>
        </div>
      ) : null}
      {waiting.length ? (
        <>
          <h4 className="mt-3 mb-1 text-[12px] font-semibold text-fg-2">Waiting for approval</h4>
          <ul className="space-y-1.5">
            {waiting.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[#fde68a] bg-[#fffbeb] px-2.5 py-1.5 text-[12.5px]">
                <span className="flex-1">
                  {r.panel === '*' ? 'Any panel' : panelName(r.panel)}: {CHECK_HELP[r.check]?.short ?? r.label} → −{r.points}
                </span>
                {r.createdBy === meId ? (
                  <span className="text-[11.5px] text-[#b45309]">Your draft: someone else approves</span>
                ) : canReview ? (
                  <>
                    <button className="rounded-lg bg-[#10b981] px-2 py-1 text-white" disabled={pending} onClick={() => run(() => decideQualityRule(r.id, 'approve'), 'Rule approved')} aria-label="Approve">
                      <Check className="size-3.5" />
                    </button>
                    <button className="rounded-lg bg-[#e11d48] px-2 py-1 text-white" disabled={pending} onClick={() => run(() => decideQualityRule(r.id, 'reject'), 'Rule rejected')} aria-label="Reject">
                      <X className="size-3.5" />
                    </button>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <h4 className="mt-3 mb-1 text-[12px] font-semibold text-fg-2">Points for {panelName(p.panel)} now</h4>
      <ul className="flex flex-wrap gap-1.5">
        {data.checks.map((c) => (
          <li key={c.key} className="rounded-full bg-surface-2 px-2 py-0.5 text-[11.5px]">
            {CHECK_HELP[c.key]?.icon} {CHECK_HELP[c.key]?.short} <b>−{p.points[c.key]}</b>
          </li>
        ))}
      </ul>
      {live.length ? <p className="mt-2 text-[11px] text-fg-3">{live.length} approved rules change the built-in points.</p> : null}
    </Box>
  );
}

export function FixApprovals({ data, meId, canReview, panelName }: { data: Overview; meId: string | null; canReview: boolean; panelName: (c: string) => string }) {
  const { pending, run } = useRun();
  if (!data.fixes.length) return null;
  return (
    <Box title="Fixes" icon={Wand2} from="#34d399" to="#059669" hint="Previewed fixes. They change MADP’s copy only after a second admin approves.">
      <ul className="space-y-1.5">
        {data.fixes.slice(0, 8).map((f) => (
          <li key={f.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-border px-2.5 py-1.5 text-[12.5px]">
            <span className="flex-1">
              🕒 Time zone from country · {panelName(f.panel)} · {fmt(f.affected)} members
            </span>
            {f.status === 'draft' ? (
              f.createdBy === meId ? (
                <span className="text-[11.5px] text-[#b45309]">Waiting for a second admin</span>
              ) : canReview ? (
                <>
                  <button className={btn.secondary} disabled={pending} onClick={() => run(() => decideFix(f.id, 'approve'), (r) => `Applied to ${r.applied ?? 0} members`)}>
                    <Check className="size-3.5" aria-hidden /> Approve
                  </button>
                  <button className={btn.ghost} disabled={pending} onClick={() => run(() => decideFix(f.id, 'reject'), 'Rejected')}>
                    Reject
                  </button>
                </>
              ) : null
            ) : (
              <span className={`rounded-full px-2 text-[11px] ${f.status === 'applied' ? 'bg-[#ecfdf5] text-[#047857]' : 'bg-surface-2 text-fg-3'}`}>
                {f.status === 'applied' ? `applied to ${fmt(f.applied ?? 0)}` : f.status}
              </span>
            )}
          </li>
        ))}
      </ul>
    </Box>
  );
}

const badges = (t: TeamRow) =>
  [
    t.decided >= 1 ? { icon: '🥉', label: 'First review' } : null,
    t.decided >= 10 ? { icon: '🥈', label: '10 reviews' } : null,
    t.decided >= 50 ? { icon: '🥇', label: '50 reviews' } : null,
    t.streak >= 3 ? { icon: '🔥', label: `${t.streak}-day streak` } : null,
    t.recorded >= 5 ? { icon: '🕵️', label: 'Proof finder' } : null,
  ].filter(Boolean) as { icon: string; label: string }[];

export function Team({ team, meId }: { team: TeamRow[]; meId: string | null }) {
  return (
    <Box title="Team" icon={Trophy} from="#fbbf24" to="#f59e0b" hint="Reviews in the last 30 days. Streak = days in a row with a review, up to today.">
      {team.length ? (
        <ul className="space-y-1.5">
          {team.map((t, i) => (
            <li key={t.adminId} className={`rise flex items-center gap-2.5 rounded-2xl border px-2.5 py-2 ${t.adminId === meId ? 'border-accent/50 bg-accent/5' : 'border-border'}`} style={{ animationDelay: `${i * 50}ms` }}>
              <span className="grid size-8 place-items-center rounded-full bg-gradient-to-br from-[#fbbf24] to-[var(--v4)] text-[12px] font-bold text-white">
                {i === 0 ? <Medal className="size-4" aria-hidden /> : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-fg">
                  {t.name}
                  {t.adminId === meId ? ' (you)' : ''}
                </p>
                <p className="text-[11px] text-fg-3">
                  {t.decided} decided · {t.recorded} added
                </p>
              </div>
              {t.streak ? (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-[#fff7ed] px-2 py-0.5 text-[11.5px] font-semibold text-[#c2410c]">
                  <Flame className="size-3.5" aria-hidden /> {t.streak}
                </span>
              ) : null}
              <span className="flex gap-0.5" aria-label={badges(t).map((b) => b.label).join(', ')}>
                {badges(t).map((b) => (
                  <span key={b.label} title={b.label}>
                    {b.icon}
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[12.5px] text-fg-3">No reviews in the last 30 days yet. Be the first! 🥉</p>
      )}
    </Box>
  );
}
