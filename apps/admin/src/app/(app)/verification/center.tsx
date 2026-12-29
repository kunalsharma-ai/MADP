'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ClipboardCheck, HelpCircle, LineChart, Medal, Printer, Users } from 'lucide-react';
import { btn, fmt, pill } from '@/components/ui';
import { CountUp, Ring } from '@/components/dashboard/fx';
import { TopicInfo } from '@/components/screen-info';
import { DownloadMenu } from '@/components/files';
import { TrendChart } from '../freshness/charts';
import { CHECK_HELP, LIGHT, pct, type Evidence, type Overview, type TeamRow } from './model';
import { Box, LightBadge, Spark, tones } from './parts';
import { TodayFixes } from './fixes';
import { MembersPanel } from './members';
import { EvidenceBoard, EvidenceWizard } from './evidence';
import { FixApprovals, Goals, Histogram, RuleBuilder, Team } from './rules';

export function QualityCenter({
  data,
  evidence,
  team,
  panels,
  segments,
  meId,
  can,
}: {
  data: Overview;
  evidence: Evidence[];
  team: TeamRow[];
  panels: { code: string; name: string }[];
  segments: { key: string; label: string }[];
  meId: string | null;
  can: { drill: boolean; review: boolean; comms: boolean };
}) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const panelName = (c: string) => panels.find((p) => p.code === c)?.name ?? c.toUpperCase();
  const [focus, setFocus] = useState(data.panels[0]?.panel ?? '');
  const [check, setCheck] = useState<string | null>(null);
  const [tour, setTour] = useState<number | null>(null);
  const p = data.panels.find((x) => x.panel === focus) ?? data.panels[0];
  const race = useMemo(() => [...data.panels].sort((a, b) => b.score - a.score), [data.panels]);

  useEffect(() => {
    try {
      if (!localStorage.getItem('madp.quality.tour')) setTour(0);
    } catch {
      /* no storage: no tour */
    }
  }, []);

  const go = (patch: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch))
      if (v === null) q.delete(k);
      else q.set(k, v);
    router.push(`${path}?${q}`);
  };

  if (!p) return <p className="text-fg-3">No panels to show.</p>;
  const seg = segments.find((s) => s.key === data.segment);

  return (
    <div className="space-y-5">
      {/* Every panel side by side, best score first. */}
      <section id="scores" className="grid gap-3 md:grid-cols-3">
        {race.map((x, i) => {
          const l = LIGHT[x.light];
          const picked = x.panel === p.panel;
          const spark = data.trend.filter((t) => t.panel === x.panel).map((t) => t.score);
          return (
            <button
              key={x.panel}
              type="button"
              onClick={() => setFocus(x.panel)}
              className={`rise group relative overflow-hidden rounded-3xl border bg-surface p-4 text-left shadow-soft transition hover:-translate-y-1 hover:shadow-lg ${picked ? 'border-accent ring-2 ring-accent/30' : 'border-border'}`}
              style={{ animationDelay: `${i * 70}ms` }}
            >
              <span className="absolute inset-x-0 top-0 h-1.5" style={{ background: `linear-gradient(90deg, ${tones(x.panel)[0]}, ${tones(x.panel)[1]})` }} />
              <div className="flex items-center gap-4">
                <Ring value={x.score} max={100} size={96} stroke={10} from={l.from} to={l.to} label={`${panelName(x.panel)} quality ${x.score} of 100`}>
                  <span className="text-center leading-tight">
                    <CountUp value={x.score} className="block text-2xl font-bold text-fg" />
                    <span className="text-[10px] text-fg-3">of 100</span>
                  </span>
                </Ring>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {i === 0 && race.length > 1 ? <Medal className="size-4 text-[#f59e0b]" aria-label="Best score" /> : null}
                    <span className="text-[16px] font-bold text-fg">{panelName(x.panel)}</span>
                  </div>
                  <LightBadge light={x.light}>{x.light === 'green' ? 'Healthy' : x.light === 'amber' ? 'Needs care' : 'Needs work'}</LightBadge>
                  <dl className="mt-2 grid grid-cols-3 gap-1 text-[11px]">
                    <div>
                      <dt className="text-fg-3">Members</dt>
                      <dd className="font-semibold text-fg">{fmt(x.members)}</dd>
                    </div>
                    <div>
                      <dt className="text-fg-3">E-mail ok</dt>
                      <dd className="font-semibold text-fg">{x.emailVerifiedPct}%</dd>
                    </div>
                    <div>
                      <dt className="text-fg-3">To fix</dt>
                      <dd className="font-semibold text-[#be123c]">{fmt(x.lights.red)}</dd>
                    </div>
                  </dl>
                  <Spark values={spark} color={l.to} />
                </div>
              </div>
            </button>
          );
        })}
      </section>

      {/* Toolbar: panel, "check before a survey" audience, download, print, tour, help. */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface/80 p-3 shadow-soft backdrop-blur print:hidden">
        {data.panels.map((x) => (
          <button key={x.panel} className={pill(x.panel === p.panel)} onClick={() => setFocus(x.panel)}>
            <span className="size-1.5 rounded-full" style={{ background: tones(x.panel)[1] }} aria-hidden />
            {panelName(x.panel)}
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <span className="flex items-center gap-1 text-[12px] font-medium text-fg-2">
          <ClipboardCheck className="size-4 text-[var(--v2)]" aria-hidden /> Check before a survey:
        </span>
        <button className={pill(!data.segment)} onClick={() => go({ segment: null })}>
          <Users className="size-3.5" aria-hidden /> Everyone
        </button>
        {segments.slice(0, 8).map((s) => (
          <button key={s.key} className={pill(data.segment === s.key)} onClick={() => go({ segment: s.key })}>
            {s.label}
          </button>
        ))}
        <span className="ml-auto flex items-center gap-1.5">
          <DownloadMenu
            screen="verification_summary"
            title={`Data quality · ${panelName(p.panel)}`}
            subtitle={`Quality score ${p.score}/100 · ${fmt(p.members)} members${seg ? ` · audience ${seg.label}` : ''}`}
            columns={[
              { key: 'check', label: 'Problem' },
              { key: 'how', label: 'How to fix' },
              { key: 'members', label: 'Members', type: 'number' },
              { key: 'share', label: 'Share' },
              { key: 'points', label: 'Points off', type: 'number' },
            ]}
            rows={data.checks.map((c) => ({
              check: CHECK_HELP[c.key]?.short ?? c.label,
              how: CHECK_HELP[c.key]?.how ?? c.why,
              members: p.checks[c.key] ?? 0,
              share: pct(p.checks[c.key] ?? 0, p.members),
              points: p.points[c.key] ?? 0,
            }))}
          />
          <button className={btn.ghost} onClick={() => window.print()}>
            <Printer className="size-4" aria-hidden /> Print
          </button>
          <button className={btn.ghost} onClick={() => setTour(0)}>
            <HelpCircle className="size-4" aria-hidden /> Tour
          </button>
          <TopicInfo
            title="Verification & quality"
            align="right"
            help={{
              why: 'Surveys need real, reachable people with correct details. This page shows how clean each panel is and what to fix first.',
              where: 'MADP runs 10 simple checks on its copy of every member record after each sync. E-mail, phone and the panel score are what the panel reported. Proofs are added here by your team.',
              how: [
                'Start with “What to fix today”: the top card costs the most points.',
                'Click a red, amber or green box to see those members; tick some to use the tray at the bottom.',
                'Add a proof in three steps; another admin approves it in “My reviews”.',
                'Rules and fixes are drafts until a second admin approves. Nothing is sent to members from here.',
              ],
            }}
          />
        </span>
      </div>

      {data.segment ? (
        <div className="pop-in flex flex-wrap items-center gap-3 rounded-3xl border border-[#ddd6fe] bg-gradient-to-r from-[#f5f3ff] to-surface p-4">
          <span className="float-icon grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-[var(--v2-soft)] to-[var(--v2-ink)] text-2xl text-white shadow" aria-hidden>
            📋
          </span>
          <div className="flex-1">
            <p className="text-[15px] font-semibold text-fg">
              Audience “{seg?.label ?? data.segment}” in {panelName(p.panel)}: {pct(p.flagged, p.members)} have a data problem
            </p>
            <p className="text-[12.5px] text-fg-2">
              {fmt(p.flagged)} of {fmt(p.members)} members · {fmt(p.lights.red)} red. Fix or leave out the red ones before you send a survey.
            </p>
          </div>
          <LightBadge light={p.light}>Score {p.score}</LightBadge>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <TodayFixes
            p={p}
            data={data}
            panelName={panelName}
            canReview={can.review}
            canComms={can.comms}
            canDrill={can.drill}
            onShowMembers={(c) => {
              setCheck(c);
              document.getElementById('members')?.scrollIntoView({ behavior: 'smooth' });
            }}
          />
          {can.drill ? <MembersPanel key={p.panel} p={p} check={check} setCheck={setCheck} panelName={panelName} canComms={can.comms} /> : null}
        </div>
        <div className="space-y-5">
          <Goals p={p} panelName={panelName} canReview={can.review} />
          <Box title="Last 30 days" icon={LineChart} from="#38bdf8" to="var(--v1)" hint="Quality score per panel, saved each day the page is opened.">
            <TrendChart rows={data.trend.map((t) => ({ panel: t.panel, day: t.day, health: t.score }))} panels={data.panels.map((x) => x.panel)} panelName={panelName} />
          </Box>
          <Histogram p={p} />
        </div>
      </div>

      <EvidenceBoard items={evidence} meId={meId} canReview={can.review} panelName={panelName} />
      {can.review ? <EvidenceWizard panels={data.panels.map((x) => x.panel)} panelName={panelName} /> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-5">
          <RuleBuilder data={data} p={p} meId={meId} canReview={can.review} panelName={panelName} />
          <FixApprovals data={data} meId={meId} canReview={can.review} panelName={panelName} />
        </div>
        <Team team={team} meId={meId} />
      </div>

      {tour !== null ? <Tour step={tour} setStep={setTour} /> : null}
    </div>
  );
}

const STEPS = [
  { at: 'scores', icon: '🎯', title: 'Your score', text: 'Each panel gets a quality score out of 100. Green is good, amber needs care, red needs work. Click a panel to focus on it.' },
  { at: 'today', icon: '🛠️', title: 'What to fix today', text: 'The cards are sorted by how many points they cost. Each one has a button that fixes it or shows who is affected.' },
  { at: 'members', icon: '🚦', title: 'Traffic lights', text: 'Every member has a trust score. Click Fix (red) to see who needs attention, open their card, or tick a few and use the tray.' },
  { at: 'evidence', icon: '🧑‍⚖️', title: 'Proofs and reviews', text: 'Add a proof in three steps. Another admin approves it in “My reviews” with A / R keys, or by swiping on a phone.' },
];

function Tour({ step, setStep }: { step: number; setStep: (n: number | null) => void }) {
  const s = STEPS[step]!;
  useEffect(() => {
    document.getElementById(s.at)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [s.at]);
  const end = () => {
    try {
      localStorage.setItem('madp.quality.tour', 'done');
    } catch {
      /* ignore */
    }
    setStep(null);
  };
  return createPortal(
    <div className="pop-in fixed right-4 bottom-4 z-[90] w-[min(360px,calc(100vw-2rem))] rounded-3xl border border-border p-4 shadow-2xl" style={{ background: 'var(--surface)' }} role="dialog" aria-label="Guided tour">
      <div className="flex items-start gap-3">
        <span className="float-icon grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[var(--v1-soft)] to-[var(--v3)] text-2xl shadow" aria-hidden>
          {s.icon}
        </span>
        <div>
          <p className="text-[11px] font-semibold text-fg-3">
            Step {step + 1} of {STEPS.length}
          </p>
          <p className="text-[15px] font-bold text-fg">{s.title}</p>
          <p className="text-[12.5px] text-fg-2">{s.text}</p>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-1.5">
        {STEPS.map((_, i) => (
          <span key={i} className={`h-1.5 rounded-full transition-all ${i === step ? 'w-6 bg-[var(--v2)]' : 'w-1.5 bg-border'}`} aria-hidden />
        ))}
        <button className={`${btn.ghost} ml-auto`} onClick={end}>
          Skip
        </button>
        <button className={btn.primary} onClick={() => (step + 1 < STEPS.length ? setStep(step + 1) : end())}>
          {step + 1 < STEPS.length ? 'Next' : 'Done'}
        </button>
      </div>
    </div>,
    document.body,
  );
}
