'use client';

import { useEffect, useMemo, useState, useTransition, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import type {
  AudienceSegmentInfo,
  ParentsSummary,
  StudentsSummary,
  PanelInfo,
  SegmentInsight,
  SegmentInsightsResponse,
  SegmentRuleInfo,
} from '@madp/contracts';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  ChevronDown,
  Code2,
  History,
  Mail,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Telescope,
  Trash2,
  TrendingUp,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { CountUp, TiltCard } from '@/components/dashboard/fx';
import { Columns, Donut, Sparkline, TINTS } from '@/components/audience-charts';
import { Country } from '@/components/country';
import { Badge, btn, fmt, fmtDate, input } from '@/components/ui';
import { panelShort } from '@/lib/panel-names';
import { PANEL_TONES } from '@/lib/panel-tones';
import { cn } from '@/lib/cn';
import {
  addRuleAction,
  createSegmentAction,
  previewRuleAction,
  ruleStateAction,
  segmentStateAction,
  updateSegmentAction,
} from './actions';
import { mixIn } from '@/lib/look';
import { segmentIcon } from '@/lib/segment-icons';

export type SegmentRow = AudienceSegmentInfo & { hasMembers: boolean };

const tintFor = (i: number) => TINTS[i % TINTS.length]!;

/** Ready-made segments: the name, key and description are filled in, the admin checks them and adds rules. */
const TEMPLATES: { key: string; label: string; description: string; minors: boolean }[] = [
  {
    key: 'it_decision_maker',
    label: 'IT decision makers',
    description: 'People who choose or buy software and hardware at work.',
    minors: false,
  },
  {
    key: 'small_business',
    label: 'Small business owners',
    description: 'Owners and founders of businesses with fewer than 50 people.',
    minors: false,
  },
  { key: 'parent', label: 'Parents', description: 'Adults with children under 18 at home.', minors: false },
  { key: 'gamer', label: 'Gamers', description: 'Adults who play video games every week.', minors: false },
];

const ACTION_LABEL: Record<string, string> = {
  'segments.create': 'Segment added',
  'segments.update': 'Segment changed',
  'segments.archive': 'Segment archived',
  'segments.restore': 'Segment restored',
  'segments.delete': 'Segment deleted',
  'segments.rule.create': 'Rule added',
  'segments.rule.archive': 'Rule archived',
  'segments.rule.restore': 'Rule restored',
  'segments.rule.delete': 'Rule deleted',
};

function Portal({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? createPortal(children, document.body) : null;
}

export function SegmentBoard({
  segments,
  rules,
  insights,
  parents,
  students,
  panels,
  canEdit,
}: {
  segments: SegmentRow[];
  rules: SegmentRuleInfo[];
  insights: SegmentInsightsResponse | null;
  /** Null when this admin may not open Parents. */
  parents: ParentsSummary | null;
  /** Null when this admin may not open Students. */
  students: StudentsSummary | null;
  panels: PanelInfo[];
  canEdit: boolean;
}) {
  const [panel, setPanel] = useState<string>('all');
  const [q, setQ] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const [ruleDraft, setRuleDraft] = useState<{
    panel?: string;
    sourceValue?: string;
    segment?: string;
  } | null>(null);
  const [newSeg, setNewSeg] = useState(false);
  const label = useMemo(() => Object.fromEntries(segments.map((s) => [s.key, s.label])), [segments]);
  const ins = useMemo(
    () =>
      Object.fromEntries((insights?.segments ?? []).map((s) => [s.key, s])) as Record<string, SegmentInsight>,
    [insights],
  );
  const order = useMemo(() => Object.fromEntries(segments.map((s, i) => [s.key, i])), [segments]);

  const activeSegments = segments.filter((s) => s.status === 'active');
  const liveRules = rules.filter((r) => r.status === 'active' && label[r.segment]);
  const empty = activeSegments.filter((s) => !s.hasMembers);
  const noRule = activeSegments.filter((s) => !liveRules.some((r) => r.segment === s.key));
  const unmatched = (insights?.unmatched ?? []).filter((u) => panel === 'all' || u.panel === panel);

  const term = q.trim().toLowerCase();
  const shown = segments.filter(
    (s) =>
      (showArchived || s.status === 'active') &&
      (!term ||
        s.label.toLowerCase().includes(term) ||
        s.key.includes(term) ||
        rules.some((r) => r.segment === s.key && r.sourceValue.includes(term))) &&
      (panel === 'all' ||
        rules.some((r) => r.segment === s.key && r.panel === panel) ||
        (ins[s.key]?.byPanel.find((b) => b.key === panel)?.value ?? 0) > 0),
  );
  const showParents =
    !!parents &&
    (!term || 'parents'.includes(term)) &&
    (panel === 'all' || parents.byPanel.some((b) => b.panel === panel));
  const showStudents =
    !!students &&
    (!term || 'students'.includes(term)) &&
    (panel === 'all' || students.byPanel.some((b) => b.panel === panel));
  const memberships = activeSegments.reduce((a, s) => a + (ins[s.key]?.people ?? 0), 0);
  const joined = activeSegments.reduce((a, s) => a + (ins[s.key]?.joinedLast30Days ?? 0), 0);
  const issues = unmatched.length + empty.length + noRule.filter((s) => !empty.includes(s)).length;
  const open = detail ? segments.find((s) => s.key === detail) : undefined;

  return (
    <div className="grid gap-4">
      {/* ---- tiles ---- */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          icon={Sparkles}
          from="var(--v1)"
          to="var(--v2)"
          label="Active segments"
          value={activeSegments.length}
        />
        <Tile
          icon={Users}
          from="var(--v3)"
          to="#f97316"
          label="Segment memberships"
          value={memberships}
          hint="A person in two segments counts in both"
        />
        <Tile icon={TrendingUp} from="#10b981" to="#0ea5e9" label="Joined in 30 days" value={joined} />
        <Tile
          icon={AlertTriangle}
          from={issues ? '#f59e0b' : '#94a3b8'}
          to={issues ? '#ef4444' : '#64748b'}
          label="Things to check"
          value={issues}
          hint={issues ? 'See the list below' : 'All good'}
        />
      </div>

      {/* ---- what needs attention ---- */}
      {issues ? (
        <section className="rise rounded-2xl border border-warn/30 bg-warn-soft/40 p-4">
          <p className="flex items-center gap-2 text-[14px] font-semibold text-fg">
            <AlertTriangle className="size-4 text-warn" aria-hidden /> Needs a look
          </p>
          <ul className="mt-2 grid gap-1.5 text-[13px]">
            {unmatched.slice(0, 8).map((u) => (
              <li key={`${u.panel}|${u.sourceValue}`} className="flex flex-wrap items-center gap-2">
                <PanelDot panel={u.panel} panels={panels} />
                <span>
                  <b>{fmt(u.members)}</b> {u.members === 1 ? 'member has' : 'members have'} the value{' '}
                  <code className="rounded bg-surface px-1 font-mono text-[12px]">{u.sourceValue}</code> and
                  join no segment.
                </span>
                {canEdit ? (
                  <button
                    type="button"
                    className="text-[12.5px] font-semibold text-accent hover:underline"
                    onClick={() => setRuleDraft({ panel: u.panel, sourceValue: u.sourceValue })}
                  >
                    Add a rule →
                  </button>
                ) : null}
              </li>
            ))}
            {empty.map((s) => (
              <li key={`e-${s.key}`} className="flex flex-wrap items-center gap-2">
                <span className="size-2 rounded-full bg-warn" />
                <span>
                  <b>{s.label}</b> has no members yet
                  {liveRules.some((r) => r.segment === s.key)
                    ? ': members join at their next sync.'
                    : ', because no rule sends anyone to it.'}
                </span>
                {canEdit && !liveRules.some((r) => r.segment === s.key) ? (
                  <button
                    type="button"
                    className="text-[12.5px] font-semibold text-accent hover:underline"
                    onClick={() => setRuleDraft({ segment: s.key })}
                  >
                    Add a rule →
                  </button>
                ) : null}
              </li>
            ))}
            {noRule
              .filter((s) => !empty.includes(s))
              .map((s) => (
                <li key={`n-${s.key}`} className="flex flex-wrap items-center gap-2">
                  <span className="size-2 rounded-full bg-warn" />
                  <span>
                    <b>{s.label}</b> has members but no active rule, so new members don&apos;t join it.
                  </span>
                </li>
              ))}
          </ul>
        </section>
      ) : null}

      {/* ---- toolbar ---- */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 rounded-xl bg-surface-2 p-1">
          {['all', ...panels.map((p) => p.code)].map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={panel === c}
              onClick={() => setPanel(c)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium transition',
                panel === c ? 'bg-surface text-fg shadow-soft' : 'text-fg-2 hover:text-fg',
              )}
            >
              {c === 'all' ? (
                'All panels'
              ) : (
                <>
                  <span
                    className="size-2 rounded-full"
                    style={{ background: PANEL_TONES[c]?.[1] ?? 'var(--v1)' }}
                  />
                  {panelShort(c, panels)}
                </>
              )}
            </button>
          ))}
        </div>
        <label className="relative min-w-52 flex-1 sm:max-w-72">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-fg-3"
            aria-hidden
          />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search a segment or panel value"
            aria-label="Search segments"
            className={`${input} w-full py-1.5 pl-8`}
          />
        </label>
        <label className="flex items-center gap-1.5 text-[13px] text-fg-2">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
          Show archived
        </label>
        {canEdit ? (
          <span className="ml-auto flex gap-2">
            <button type="button" className={btn.secondary} onClick={() => setRuleDraft({})}>
              <Plus className="size-4" aria-hidden /> Add a rule
            </button>
            <button type="button" className={btn.primary} onClick={() => setNewSeg(true)}>
              <Plus className="size-4" aria-hidden /> Add a segment
            </button>
          </span>
        ) : null}
      </div>

      {/* ---- segment cards ---- */}
      {shown.length || showParents || showStudents ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((s) => (
            <SegmentCard
              key={s.key}
              s={s}
              i={order[s.key] ?? 0}
              insight={ins[s.key]}
              rules={rules.filter((r) => r.segment === s.key && (panel === 'all' || r.panel === panel))}
              panels={panels}
              onOpen={() => setDetail(s.key)}
            />
          ))}
          {parents && showParents ? <ParentsCard parents={parents} panels={panels} /> : null}
          {students && showStudents ? <StudentsCard students={students} panels={panels} /> : null}
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed border-border p-8 text-center text-[13px] text-fg-3">
          No segment matches. Clear the search or pick All panels.
        </p>
      )}

      {/* ---- flow: panel value to segment ---- */}
      <Flow
        rules={liveRules.filter((r) => panel === 'all' || r.panel === panel)}
        segments={activeSegments}
        order={order}
        panels={panels}
        onPick={(k) => setDetail(k)}
      />

      {/* ---- overlap ---- */}
      {insights?.overlap.length ? (
        <OverlapGrid overlap={insights.overlap} segments={activeSegments} order={order} />
      ) : null}

      {open ? (
        <DetailPanel
          s={open}
          i={order[open.key] ?? 0}
          insight={ins[open.key]}
          rules={rules.filter((r) => r.segment === open.key)}
          overlap={insights?.overlap ?? []}
          history={(insights?.history ?? []).filter((h) => h.segment === open.key)}
          historyKnown={!!insights}
          label={label}
          panels={panels}
          canEdit={canEdit}
          onClose={() => setDetail(null)}
          onAddRule={() => setRuleDraft({ segment: open.key })}
        />
      ) : null}
      {ruleDraft ? (
        <RulePanel
          draft={ruleDraft}
          segments={activeSegments}
          rules={rules}
          panels={panels}
          unmatched={insights?.unmatched ?? []}
          onClose={() => setRuleDraft(null)}
        />
      ) : null}
      {newSeg ? (
        <NewSegmentPanel
          onClose={() => setNewSeg(false)}
          onAddRule={(key) => {
            setNewSeg(false);
            setRuleDraft({ segment: key });
          }}
        />
      ) : null}
    </div>
  );
}

// ---- pieces --------------------------------------------------------------------------------------------------

function Tile({
  icon: Icon,
  from,
  to,
  label,
  value,
  hint,
}: {
  icon: LucideIcon;
  from: string;
  to: string;
  label: string;
  value: number;
  hint?: string;
}) {
  return (
    <TiltCard className="rise rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
      <div className="flex items-center gap-3">
        <span
          className="pop grid size-11 shrink-0 place-items-center rounded-xl text-white shadow-lift"
          style={{ backgroundImage: `linear-gradient(135deg, ${from}, ${to})` }}
        >
          <Icon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="truncate text-[12px] text-fg-3">{label}</p>
          <p className="text-[24px] font-bold leading-tight text-fg">
            <CountUp value={value} />
          </p>
        </div>
      </div>
      {hint ? <p className="mt-1.5 truncate text-[11.5px] text-fg-3">{hint}</p> : null}
    </TiltCard>
  );
}

function PanelDot({ panel, panels }: { panel: string; panels: PanelInfo[] }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[11.5px] font-semibold text-fg-2 shadow-soft">
      <span className="size-2 rounded-full" style={{ background: PANEL_TONES[panel]?.[1] ?? 'var(--v1)' }} />
      {panelShort(panel, panels)}
    </span>
  );
}

function SegmentCard({
  s,
  i,
  insight,
  rules,
  panels,
  onOpen,
}: {
  s: SegmentRow;
  i: number;
  insight: SegmentInsight | undefined;
  rules: SegmentRuleInfo[];
  panels: PanelInfo[];
  onOpen: () => void;
}) {
  const Icon = segmentIcon(s.key);
  const tint = tintFor(i);
  const live = rules.filter((r) => r.status === 'active');
  return (
    <TiltCard
      className={cn(
        'rise flex flex-col rounded-2xl border border-border/80 bg-surface p-4 shadow-soft',
        s.status === 'archived' && 'opacity-60',
      )}
      style={{ animationDelay: `${i * 60}ms` }}
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex items-start gap-3 text-left"
        aria-label={`Open ${s.label}`}
      >
        <span
          className="pop grid size-12 shrink-0 place-items-center rounded-2xl text-white shadow-lift"
          style={{ backgroundImage: `linear-gradient(135deg, ${tint}, ${mixIn(tint, 60)})` }}
        >
          <Icon className="size-6" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="text-[15px] font-semibold text-fg">{s.label}</span>
            {s.minors ? <Badge tone="warn">Minors</Badge> : null}
            {s.status === 'archived' ? <Badge tone="warn">Archived</Badge> : null}
          </span>
          <span className="mt-0.5 line-clamp-2 block text-[12px] text-fg-3">
            {s.description || 'No description yet.'}
          </span>
        </span>
      </button>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div>
          <p className="text-[28px] font-bold leading-none text-fg">
            {insight ? <CountUp value={insight.people} /> : s.hasMembers ? '—' : '0'}
          </p>
          <p className="mt-1 text-[11.5px] text-fg-3">people</p>
        </div>
        {insight ? (
          <div className="w-36 text-right">
            <Sparkline values={insight.weekly} color={tint} />
            <p
              className={cn(
                'text-[11.5px] font-semibold',
                insight.joinedLast30Days ? 'text-teal' : 'text-fg-3',
              )}
            >
              {insight.joinedLast30Days
                ? `+${fmt(insight.joinedLast30Days)} this month`
                : 'None new this month'}
            </p>
          </div>
        ) : null}
      </div>
      {insight?.byPanel.length ? (
        <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-surface-2" aria-label="People by panel">
          {insight.byPanel.map((b) => (
            <span
              key={b.key}
              className="grow-x h-full"
              title={`${panelShort(b.key, panels)}: ${b.suppressed ? 'too few' : fmt(b.value)}`}
              style={{
                width: `${
                  ((b.value ?? 0) /
                    Math.max(
                      1,
                      insight.byPanel.reduce((a, x) => a + (x.value ?? 0), 0),
                    )) *
                  100
                }%`,
                background: PANEL_TONES[b.key]?.[1] ?? 'var(--v1)',
              }}
            />
          ))}
        </div>
      ) : null}
      <div className="mt-3 text-[12px] text-fg-2">
        <p className="mb-1 font-medium text-fg-3">Comes from</p>
        {live.length ? (
          <div className="flex flex-wrap gap-1">
            {live.map((r) => (
              <span
                key={r.id}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2/60 px-2 py-0.5"
              >
                <span
                  className="size-1.5 rounded-full"
                  style={{ background: PANEL_TONES[r.panel]?.[1] ?? 'var(--v1)' }}
                />
                {panelShort(r.panel, panels)} <span className="font-mono text-[11px]">{r.sourceValue}</span>
              </span>
            ))}
          </div>
        ) : (
          <p className="text-warn">No active rule: new members don&apos;t join.</p>
        )}
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        <button type="button" className={btn.secondary} onClick={onOpen}>
          Details
        </button>
        <Link href={`/audience?category=${encodeURIComponent(s.key)}`} className={btn.ghost}>
          <Telescope className="size-4" aria-hidden /> Explorer
        </Link>
      </div>
    </TiltCard>
  );
}

/** Parents are not members of a segment, so they have a card of their own that opens the Parents list. */
function ParentsCard({ parents, panels }: { parents: ParentsSummary; panels: PanelInfo[] }) {
  return (
    <ListCard
      icon="parents"
      title="Parents"
      href="/parents"
      tint="#db2777"
      about="Parents and guardians of teens of 13 to 17. They are not members, so they are not in the numbers above."
      people={parents.parents}
      weekly={parents.weekly}
      recent={parents.joinedLast30Days}
      byPanel={parents.byPanel.map((b) => ({ panel: b.panel, n: b.parents }))}
      panels={panels}
      none="No panel list read yet. Open Parents and press Refresh now."
    >
      <b>{fmt(parents.counts.yes)}</b> said yes to surveys of their own
    </ListCard>
  );
}

/** Students come from the members' own answer about employment, not from a panel category, so no rule fills them. */
function StudentsCard({ students, panels }: { students: StudentsSummary; panels: PanelInfo[] }) {
  return (
    <ListCard
      icon="students"
      title="Students"
      href="/students"
      tint="#0ea5e9"
      about="Adults whose employment status is Student. They stay in their own segment too, so they are also in the numbers above."
      people={students.students}
      weekly={students.weekly}
      recent={students.last30Days}
      byPanel={students.byPanel.map((b) => ({ panel: b.panel, n: b.students }))}
      panels={panels}
      none="Nobody chose Student yet. Open Students to switch the questions on."
    >
      <b>{fmt(students.done)}</b> answered all study questions
    </ListCard>
  );
}

/** A group with a list of its own instead of rules. */
function ListCard({
  icon,
  title,
  href,
  tint,
  about,
  people,
  weekly,
  recent,
  byPanel,
  panels,
  none,
  children,
}: {
  icon: string;
  title: string;
  href: string;
  tint: string;
  about: string;
  people: number;
  weekly: number[];
  recent: number;
  byPanel: { panel: string; n: number }[];
  panels: PanelInfo[];
  none: string;
  children: ReactNode;
}) {
  const Icon = segmentIcon(icon);
  return (
    <TiltCard className="rise flex flex-col rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
      <Link href={href} className="flex items-start gap-3 text-left" aria-label={`Open ${title}`}>
        <span
          className="pop grid size-12 shrink-0 place-items-center rounded-2xl text-white shadow-lift"
          style={{ backgroundImage: `linear-gradient(135deg, ${tint}, ${mixIn(tint, 60)})` }}
        >
          <Icon className="size-6" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="text-[15px] font-semibold text-fg">{title}</span>
          <span className="mt-0.5 block text-[12px] text-fg-3">{about}</span>
        </span>
      </Link>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div>
          <p className="text-[28px] font-bold leading-none text-fg">
            <CountUp value={people} />
          </p>
          <p className="mt-1 text-[11.5px] text-fg-3">{title.toLowerCase()}</p>
        </div>
        <div className="w-36 text-right">
          <Sparkline values={weekly} color={tint} />
          <p className={cn('text-[11.5px] font-semibold', recent ? 'text-teal' : 'text-fg-3')}>
            {recent ? `+${fmt(recent)} this month` : 'None new this month'}
          </p>
        </div>
      </div>
      <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
        {byPanel.map((b) => (
          <span
            key={b.panel}
            className="grow-x h-full"
            style={{
              width: `${(b.n / Math.max(1, people)) * 100}%`,
              background: PANEL_TONES[b.panel]?.[1] ?? 'var(--v1)',
            }}
          />
        ))}
      </div>
      <div className="mt-3 text-[12px] text-fg-2">
        <p className="mb-1 font-medium text-fg-3">Comes from</p>
        <div className="flex flex-wrap gap-1">
          {byPanel.length
            ? byPanel.map((b) => (
                <span
                  key={b.panel}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2/60 px-2 py-0.5"
                >
                  <span
                    className="size-1.5 rounded-full"
                    style={{ background: PANEL_TONES[b.panel]?.[1] ?? 'var(--v1)' }}
                  />
                  {panelShort(b.panel, panels)} {fmt(b.n)}
                </span>
              ))
            : none}
        </div>
        <p className="mt-2">{children}</p>
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        <Link href={href} className={btn.secondary}>
          Open list
        </Link>
      </div>
    </TiltCard>
  );
}

/** Panel values on the left, segments on the right, a flowing line for every active rule. */
function Flow({
  rules,
  segments,
  order,
  panels,
  onPick,
}: {
  rules: SegmentRuleInfo[];
  segments: SegmentRow[];
  order: Record<string, number>;
  panels: PanelInfo[];
  onPick: (key: string) => void;
}) {
  const left = [...new Map(rules.map((r) => [`${r.panel}|${r.sourceValue}`, r])).values()].sort(
    (a, b) => a.panel.localeCompare(b.panel) || a.sourceValue.localeCompare(b.sourceValue),
  );
  const right = segments.filter((s) => rules.some((r) => r.segment === s.key));
  if (!left.length) return null;
  const ROW = 36;
  const H = Math.max(left.length, right.length) * ROW + 12;
  const W = 760;
  const ly = (i: number) => 6 + i * ((H - 12) / left.length) + (H - 12) / left.length / 2;
  const ry = (i: number) => 6 + i * ((H - 12) / right.length) + (H - 12) / right.length / 2;
  return (
    <section className="rise rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
      <p className="text-[14px] font-semibold text-fg">How panel values become segments</p>
      <p className="text-[12px] text-fg-3">
        Each line is a rule. A member whose panel stores the value on the left joins the segment on the right
        at their next sync.
      </p>
      <div className="mt-3 overflow-x-auto">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="min-w-[560px]"
          style={{ width: '100%', height: H }}
          role="img"
          aria-label="Rules from panel values to segments"
        >
          {rules.map((r) => {
            const a = left.findIndex((x) => x.panel === r.panel && x.sourceValue === r.sourceValue);
            const b = right.findIndex((x) => x.key === r.segment);
            if (a < 0 || b < 0) return null;
            const x1 = 230;
            const x2 = W - 230;
            const c = PANEL_TONES[r.panel]?.[1] ?? 'var(--v1)';
            const d = `M${x1},${ly(a)} C${(x1 + x2) / 2},${ly(a)} ${(x1 + x2) / 2},${ry(b)} ${x2},${ry(b)}`;
            return (
              <g key={r.id}>
                <path d={d} fill="none" stroke={c} strokeOpacity="0.18" strokeWidth="6" />
                <path
                  d={d}
                  fill="none"
                  stroke={c}
                  strokeOpacity="0.8"
                  strokeWidth="1.6"
                  className="flow-dash"
                />
              </g>
            );
          })}
          {left.map((r, i) => (
            <g key={`${r.panel}|${r.sourceValue}`} transform={`translate(0 ${ly(i) - 13})`}>
              <rect
                width="226"
                height="26"
                rx="13"
                fill={PANEL_TONES[r.panel]?.[0] ?? 'var(--v1-pale)'}
                fillOpacity="0.22"
              />
              <circle cx="14" cy="13" r="4" fill={PANEL_TONES[r.panel]?.[1] ?? 'var(--v1)'} />
              <text x="24" y="17" fontSize="12" fontWeight="600" className="fill-fg">
                {panelShort(r.panel, panels)}
              </text>
              <text x="62" y="17" fontSize="12" fontFamily="ui-monospace, monospace" className="fill-fg-2">
                {r.sourceValue.length > 22 ? `${r.sourceValue.slice(0, 21)}…` : r.sourceValue}
              </text>
            </g>
          ))}
          {right.map((s, i) => (
            <g
              key={s.key}
              transform={`translate(${W - 226} ${ry(i) - 13})`}
              className="cursor-pointer"
              onClick={() => onPick(s.key)}
            >
              <rect width="226" height="26" rx="13" fill={tintFor(order[s.key] ?? 0)} />
              <text x="14" y="17" fontSize="12" fontWeight="600" fill="#fff">
                {s.label}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </section>
  );
}

function OverlapGrid({
  overlap,
  segments,
  order,
}: {
  overlap: SegmentInsightsResponse['overlap'];
  segments: SegmentRow[];
  order: Record<string, number>;
}) {
  const keys = segments.map((s) => s.key).filter((k) => overlap.some((o) => o.a === k));
  if (keys.length < 2) return null;
  const cell = (a: string, b: string) => overlap.find((o) => o.a === a && o.b === b);
  const size = (k: string) => cell(k, k)?.people ?? 0;
  return (
    <section className="rise rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
      <p className="text-[14px] font-semibold text-fg">Who is in two segments</p>
      <p className="text-[12px] text-fg-3">
        Read a row: of the people in that segment, how many are also in each column. Darker means a bigger
        share.
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="min-w-[560px] border-separate border-spacing-1 text-[12px]">
          <thead>
            <tr>
              <th />
              {keys.map((k) => (
                <th key={k} className="px-1 pb-1 text-left font-medium text-fg-3">
                  {segments.find((s) => s.key === k)?.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {keys.map((a) => (
              <tr key={a}>
                <th className="whitespace-nowrap pr-2 text-left font-medium text-fg">
                  <span
                    className="mr-1.5 inline-block size-2 rounded-full"
                    style={{ background: tintFor(order[a] ?? 0) }}
                  />
                  {segments.find((s) => s.key === a)?.label}
                </th>
                {keys.map((b) => {
                  const c = cell(a, b);
                  const share = c?.people && size(a) ? c.people / size(a) : 0;
                  const self = a === b;
                  return (
                    <td
                      key={b}
                      className="rounded-lg px-2 py-2 text-center"
                      style={{
                        background: self ? 'transparent' : `rgba(99, 102, 241, ${0.06 + share * 0.8})`,
                        color: share > 0.45 ? '#fff' : undefined,
                      }}
                      title={c?.suppressed ? 'Too few to show' : undefined}
                    >
                      {self ? (
                        <span className="text-fg-3">—</span>
                      ) : c?.suppressed ? (
                        <span className="text-fg-3">few</span>
                      ) : c?.people ? (
                        <>
                          <span className="num font-semibold">{fmt(c.people)}</span>
                          <span className="block text-[10px] opacity-80">{Math.round(share * 100)}%</span>
                        </>
                      ) : (
                        <span className="text-fg-3">0</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ---- side panels ---------------------------------------------------------------------------------------------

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
      <div className="fixed inset-0 z-40 bg-black/25" onClick={onClose} aria-hidden />
      <aside
        role="dialog"
        aria-modal="true"
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col bg-surface shadow-lift"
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
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </aside>
    </Portal>
  );
}

/** Asks for a reason (kept in the audit log) before a change, and shows what the change does. */
function ReasonDialog({
  title,
  body,
  confirm,
  danger,
  onCancel,
  onConfirm,
}: {
  title: string;
  body?: ReactNode;
  confirm: string;
  danger?: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => Promise<boolean>;
}) {
  const [reason, setReason] = useState('');
  const [pending, start] = useTransition();
  return (
    <Portal>
      <div
        className="fixed inset-0 z-[60] grid place-items-center bg-black/30 p-4"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <form
          className="w-full max-w-md rounded-2xl bg-surface p-5 shadow-lift"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              if (await onConfirm(reason.trim())) onCancel();
            });
          }}
        >
          <p className="text-[15px] font-semibold text-fg">{title}</p>
          {body ? <div className="mt-2 text-[13px] text-fg-2">{body}</div> : null}
          <label className="mt-3 grid gap-1 text-[13px]">
            Reason (kept in the audit log)
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              minLength={5}
              maxLength={500}
              required
              autoFocus
              className={input}
            />
          </label>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={btn.ghost} onClick={onCancel}>
              Cancel
            </button>
            <button
              className={danger ? `${btn.primary} !bg-none !bg-danger` : btn.primary}
              disabled={pending || reason.trim().length < 5}
            >
              {confirm}
            </button>
          </div>
        </form>
      </div>
    </Portal>
  );
}

const done = (r: { ok: true } | { ok: false; error: string }, ok: string) => {
  if (!r.ok) {
    toast.error(r.error);
    return false;
  }
  toast.success(ok);
  return true;
};

function DetailPanel({
  s,
  i,
  insight,
  rules,
  overlap,
  history,
  historyKnown,
  label,
  panels,
  canEdit,
  onClose,
  onAddRule,
}: {
  s: SegmentRow;
  i: number;
  insight: SegmentInsight | undefined;
  rules: SegmentRuleInfo[];
  overlap: SegmentInsightsResponse['overlap'];
  history: SegmentInsightsResponse['history'];
  historyKnown: boolean;
  label: Record<string, string>;
  panels: PanelInfo[];
  canEdit: boolean;
  onClose: () => void;
  onAddRule: () => void;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<'overview' | 'rules' | 'overlap' | 'history'>('overview');
  const [menu, setMenu] = useState(false);
  const [edit, setEdit] = useState(false);
  const [ask, setAsk] = useState<null | 'archive' | 'restore' | 'delete'>(null);
  const Icon = segmentIcon(s.key);
  const tint = tintFor(i);
  const explore = (extra = '') => router.push(`/audience?category=${encodeURIComponent(s.key)}${extra}`);
  const mine = overlap.filter((o) => o.a === s.key && o.b !== s.key && (o.people ?? 0) > 0);
  const total = overlap.find((o) => o.a === s.key && o.b === s.key)?.people ?? insight?.people ?? 0;
  return (
    <Side
      onClose={onClose}
      icon={
        <span
          className="grid size-10 place-items-center rounded-xl text-white shadow-lift"
          style={{ backgroundImage: `linear-gradient(135deg, ${tint}, ${mixIn(tint, 60)})` }}
        >
          <Icon className="size-5" aria-hidden />
        </span>
      }
      title={
        <span className="flex flex-wrap items-center gap-2">
          {s.label}
          {s.builtIn ? <Badge>Built in</Badge> : null}
          {s.minors ? <Badge tone="warn">Minors</Badge> : null}
          {s.status === 'archived' ? <Badge tone="warn">Archived</Badge> : null}
        </span>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-[28px] font-bold text-fg">
          {insight ? <CountUp value={insight.people} /> : '—'}{' '}
          <span className="text-[13px] font-medium text-fg-3">people</span>
        </p>
        <button type="button" className={btn.secondary} onClick={() => explore()}>
          <Telescope className="size-4" aria-hidden /> Open in explorer
        </button>
        <button
          type="button"
          className={btn.secondary}
          onClick={() => explore()}
          title="Opens the explorer, where Draft a message makes a draft only"
        >
          <Mail className="size-4" aria-hidden /> Message draft
        </button>
        {canEdit ? (
          <span className="relative">
            <button
              type="button"
              className={btn.ghost}
              onClick={() => setMenu((m) => !m)}
              aria-label="More actions"
            >
              <MoreHorizontal className="size-4" aria-hidden />
            </button>
            {menu ? (
              <span className="absolute right-0 top-full z-10 mt-1 grid w-44 rounded-xl border border-border bg-surface p-1 shadow-lift">
                <MenuItem icon={Pencil} onClick={() => (setEdit(true), setMenu(false))}>
                  Edit
                </MenuItem>
                {s.status === 'active' ? (
                  <MenuItem icon={Archive} onClick={() => (setAsk('archive'), setMenu(false))}>
                    Archive
                  </MenuItem>
                ) : (
                  <MenuItem icon={RotateCcw} onClick={() => (setAsk('restore'), setMenu(false))}>
                    Restore
                  </MenuItem>
                )}
                {!s.builtIn && !s.hasMembers ? (
                  <MenuItem icon={Trash2} danger onClick={() => (setAsk('delete'), setMenu(false))}>
                    Delete
                  </MenuItem>
                ) : null}
              </span>
            ) : null}
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-[13px] text-fg-2">{s.description || 'No description yet.'}</p>

      {edit ? <EditSegment s={s} onDone={() => setEdit(false)} /> : null}

      <div className="mt-4 flex gap-1 rounded-xl bg-surface-2 p-1 text-[13px]">
        {(
          [
            ['overview', 'Overview'],
            ['rules', `Rules (${rules.length})`],
            ['overlap', 'Overlap'],
            ['history', 'History'],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            aria-pressed={tab === k}
            onClick={() => setTab(k)}
            className={cn(
              'flex-1 rounded-lg px-2 py-1.5 font-medium',
              tab === k ? 'bg-surface text-fg shadow-soft' : 'text-fg-2',
            )}
          >
            {l}
          </button>
        ))}
      </div>

      {tab === 'overview' ? (
        insight ? (
          <div className="mt-4 grid gap-4">
            <div>
              <p className="mb-1 text-[12px] font-semibold uppercase tracking-wider text-fg-3">
                New members, last 12 weeks
              </p>
              <div className="rounded-xl bg-surface-2/50 p-3">
                <Sparkline values={insight.weekly} color={tint} height={60} />
                <p className="mt-1 text-[12px] text-fg-2">
                  {fmt(insight.joinedLast30Days)} joined in the last 30 days.
                </p>
              </div>
            </div>
            <div>
              <p className="mb-1 text-[12px] font-semibold uppercase tracking-wider text-fg-3">By panel</p>
              <div className="grid gap-1.5">
                {insight.byPanel.map((b) => (
                  <div key={b.key} className="flex items-center gap-2 text-[13px]">
                    <PanelDot panel={b.key} panels={panels} />
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
                      <span
                        className="grow-x block h-full rounded-full"
                        style={{
                          width: `${((b.value ?? 0) / Math.max(1, insight.people)) * 100}%`,
                          background: PANEL_TONES[b.key]?.[1] ?? 'var(--v1)',
                        }}
                      />
                    </span>
                    <span className="num w-14 text-right font-semibold">
                      {b.suppressed ? 'few' : fmt(b.value)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1 text-[12px] font-semibold uppercase tracking-wider text-fg-3">
                Age · click to explore
              </p>
              <Columns
                rows={insight.byAge}
                active={[]}
                onPick={(k) => explore(`&age=${encodeURIComponent(k)}`)}
              />
            </div>
            <div>
              <p className="mb-1 text-[12px] font-semibold uppercase tracking-wider text-fg-3">
                Gender · click to explore
              </p>
              <Donut
                rows={insight.byGender}
                active={[]}
                onPick={(k) => explore(`&gender=${encodeURIComponent(k)}`)}
              />
            </div>
            <div>
              <p className="mb-1 text-[12px] font-semibold uppercase tracking-wider text-fg-3">
                Top countries
              </p>
              <ul className="grid gap-1 text-[13px]">
                {insight.topCountries.map((c) => (
                  <li key={c.key} className="flex items-center justify-between">
                    <Country code={c.key} />
                    <span className="num font-semibold">{c.suppressed ? 'few' : fmt(c.value)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <p className="mt-4 text-[13px] text-fg-3">Counts need audience access.</p>
        )
      ) : null}

      {tab === 'rules' ? (
        <div className="mt-4 grid gap-2">
          {rules.length ? (
            rules.map((r) => <RuleRow key={r.id} r={r} label={label} panels={panels} canEdit={canEdit} />)
          ) : (
            <p className="text-[13px] text-fg-3">No rule sends members here yet.</p>
          )}
          {canEdit && s.status === 'active' ? (
            <button type="button" className={`${btn.secondary} justify-self-start`} onClick={onAddRule}>
              <Plus className="size-4" aria-hidden /> Add a rule
            </button>
          ) : null}
        </div>
      ) : null}

      {tab === 'overlap' ? (
        <div className="mt-4 grid gap-2 text-[13px]">
          {mine.length ? (
            mine
              .sort((a, b) => (b.people ?? 0) - (a.people ?? 0))
              .map((o) => (
                <div key={o.b}>
                  <div className="flex justify-between">
                    <span>
                      also in <b>{label[o.b] ?? o.b}</b>
                    </span>
                    <span className="num font-semibold">
                      {fmt(o.people)}{' '}
                      <span className="text-[11px] font-normal text-fg-3">
                        ({Math.round(((o.people ?? 0) / Math.max(1, total)) * 100)}%)
                      </span>
                    </span>
                  </div>
                  <span className="mt-1 block h-2 overflow-hidden rounded-full bg-surface-2">
                    <span
                      className="grow-x block h-full rounded-full bg-gradient-to-r from-[var(--v1)] to-[var(--v3)]"
                      style={{ width: `${((o.people ?? 0) / Math.max(1, total)) * 100}%` }}
                    />
                  </span>
                </div>
              ))
          ) : (
            <p className="text-fg-3">
              Nobody here is in another segment (or the groups are too small to show).
            </p>
          )}
        </div>
      ) : null}

      {tab === 'history' ? (
        <div className="mt-4 text-[13px]">
          {!historyKnown ? (
            <p className="text-fg-3">History needs audit access.</p>
          ) : history.length ? (
            <ol className="relative grid gap-3 border-l border-border pl-4">
              {history.map((h, k) => (
                <li key={k} className="relative">
                  <span className="absolute -left-[21px] top-1 grid size-2.5 place-items-center rounded-full bg-accent" />
                  <p className="font-medium text-fg">{ACTION_LABEL[h.action] ?? h.action}</p>
                  <p className="text-[11.5px] text-fg-3">
                    {h.by ?? 'system'} · {fmtDate(h.at)}
                  </p>
                  {h.reason ? <p className="mt-0.5 text-fg-2">“{h.reason}”</p> : null}
                </li>
              ))}
            </ol>
          ) : (
            <p className="flex items-center gap-2 text-fg-3">
              <History className="size-4" aria-hidden /> No changes recorded yet.
            </p>
          )}
        </div>
      ) : null}

      {ask ? (
        <ReasonDialog
          title={`${ask === 'archive' ? 'Archive' : ask === 'restore' ? 'Restore' : 'Delete'} ${s.label}?`}
          danger={ask !== 'restore'}
          confirm={ask === 'archive' ? 'Archive' : ask === 'restore' ? 'Restore' : 'Delete'}
          body={
            ask === 'archive' ? (
              <>
                It is hidden from filters and no new members join.{' '}
                {insight ? <b>{fmt(insight.people)} people stay in it</b> : 'Members stay in it'}, and Restore
                brings it back.
              </>
            ) : ask === 'delete' ? (
              'It has no members. The segment and its rules are removed.'
            ) : (
              'It shows in filters again and its rules apply from the next sync.'
            )
          }
          onCancel={() => setAsk(null)}
          onConfirm={async (reason) => {
            const ok = done(
              await segmentStateAction(s.key, ask, reason),
              ask === 'delete' ? 'Deleted' : 'Done',
            );
            if (ok && ask === 'delete') onClose();
            return ok;
          }}
        />
      ) : null}
    </Side>
  );
}

function MenuItem({
  icon: Icon,
  danger,
  onClick,
  children,
}: {
  icon: LucideIcon;
  danger?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-surface-2',
        danger ? 'text-danger' : 'text-fg',
      )}
    >
      <Icon className="size-4" aria-hidden /> {children}
    </button>
  );
}

function EditSegment({ s, onDone }: { s: SegmentRow; onDone: () => void }) {
  const [labelText, setLabel] = useState(s.label);
  const [description, setDescription] = useState(s.description);
  const [minors, setMinors] = useState(s.minors);
  const [ask, setAsk] = useState(false);
  const minorsLocked = s.key === 'teen' || s.hasMembers;
  return (
    <div className="mt-3 grid gap-2 rounded-xl border border-border p-3 text-[13px]">
      <label className="grid gap-1">
        Name
        <input
          value={labelText}
          onChange={(e) => setLabel(e.target.value)}
          minLength={2}
          maxLength={60}
          className={input}
        />
      </label>
      <label className="grid gap-1">
        Description
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
          maxLength={1000}
          className={input}
        />
      </label>
      <label className={cn('flex items-center gap-2', minorsLocked && 'opacity-60')}>
        <input
          type="checkbox"
          checked={minors}
          disabled={minorsLocked}
          onChange={(e) => setMinors(e.target.checked)}
        />
        Every member is under 18
        {minorsLocked ? <span className="text-[11px] text-fg-3">(fixed once it has members)</span> : null}
      </label>
      <div className="flex justify-end gap-2">
        <button type="button" className={btn.ghost} onClick={onDone}>
          Cancel
        </button>
        <button
          type="button"
          className={btn.primary}
          onClick={() => setAsk(true)}
          disabled={labelText.trim().length < 2}
        >
          Save
        </button>
      </div>
      {ask ? (
        <ReasonDialog
          title={`Save changes to ${s.label}?`}
          confirm="Save"
          onCancel={() => setAsk(false)}
          onConfirm={async (reason) => {
            const patch: Record<string, unknown> = { reason };
            if (labelText.trim() !== s.label) patch.label = labelText.trim();
            if (description.trim() !== s.description) patch.description = description.trim();
            if (minors !== s.minors) patch.minors = minors;
            const ok = done(await updateSegmentAction(s.key, patch), 'Saved');
            if (ok) onDone();
            return ok;
          }}
        />
      ) : null}
    </div>
  );
}

function RuleRow({
  r,
  label,
  panels,
  canEdit,
}: {
  r: SegmentRuleInfo;
  label: Record<string, string>;
  panels: PanelInfo[];
  canEdit: boolean;
}) {
  const [ask, setAsk] = useState<null | 'archive' | 'restore' | 'delete'>(null);
  const [tech, setTech] = useState(false);
  const [via, setVia] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    previewRuleAction(r.panel, r.sourceValue, r.segment).then(
      (p) => live && p.ok && setVia(p.data.viaThisRule),
    );
    return () => {
      live = false;
    };
  }, [r.panel, r.sourceValue, r.segment]);
  return (
    <div
      className={cn(
        'rounded-xl border border-border p-3 text-[13px]',
        r.status === 'archived' && 'opacity-60',
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <PanelDot panel={r.panel} panels={panels} />
        <code className="rounded bg-surface-2 px-1.5 font-mono text-[12px]">{r.sourceValue}</code>
        <ArrowRight className="size-3.5 text-fg-3" aria-hidden />
        <span className="font-medium">{label[r.segment] ?? r.segment}</span>
        {r.minor ? <Badge tone="warn">Minor</Badge> : null}
        {r.status === 'archived' ? <Badge tone="warn">Archived</Badge> : null}
        {canEdit ? (
          <span className="ml-auto flex gap-1">
            <button
              type="button"
              className={btn.ghost}
              onClick={() => setAsk(r.status === 'active' ? 'archive' : 'restore')}
            >
              {r.status === 'active' ? 'Archive' : 'Restore'}
            </button>
            <button
              type="button"
              className={`${btn.ghost} text-danger`}
              onClick={() => setAsk('delete')}
              aria-label="Delete rule"
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-[12px] text-fg-3">
        {via === null ? 'Counting…' : `${fmt(via)} people joined through this rule.`}{' '}
        {r.evidence ? (
          <button
            type="button"
            className="inline-flex items-center gap-1 text-accent"
            onClick={() => setTech((t) => !t)}
          >
            <Code2 className="size-3" aria-hidden /> Technical details
            <ChevronDown className={cn('size-3 transition', tech && 'rotate-180')} aria-hidden />
          </button>
        ) : null}
      </p>
      {tech ? (
        <p className="mt-1 rounded-lg bg-surface-2 px-2 py-1 font-mono text-[11px] text-fg-2">{r.evidence}</p>
      ) : null}
      {ask ? (
        <ReasonDialog
          title={`${ask === 'archive' ? 'Archive' : ask === 'restore' ? 'Restore' : 'Delete'} this rule?`}
          danger={ask !== 'restore'}
          confirm={ask === 'archive' ? 'Archive' : ask === 'restore' ? 'Restore' : 'Delete'}
          body={
            ask === 'restore' ? (
              'Members with this value join again from their next sync.'
            ) : (
              <>
                New {panelShort(r.panel, panels)} members with <code>{r.sourceValue}</code> stop joining{' '}
                {label[r.segment] ?? r.segment}.{' '}
                {via !== null ? <b>The {fmt(via)} people already in it through this rule stay.</b> : null}
              </>
            )
          }
          onCancel={() => setAsk(null)}
          onConfirm={async (reason) => done(await ruleStateAction(r.id, ask, reason), 'Done')}
        />
      ) : null}
    </div>
  );
}

function RulePanel({
  draft,
  segments,
  rules,
  panels,
  unmatched,
  onClose,
}: {
  draft: { panel?: string; sourceValue?: string; segment?: string };
  segments: SegmentRow[];
  rules: SegmentRuleInfo[];
  panels: PanelInfo[];
  unmatched: SegmentInsightsResponse['unmatched'];
  onClose: () => void;
}) {
  const [panel, setPanel] = useState(draft.panel ?? panels[0]?.code ?? '');
  const [value, setValue] = useState(draft.sourceValue ?? '');
  const [segment, setSegment] = useState(draft.segment ?? segments[0]?.key ?? '');
  const [minor, setMinor] = useState(false);
  const [evidence, setEvidence] = useState('');
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<{ accounts: number; alreadyIn: number } | null>(null);
  const [pending, start] = useTransition();
  const seg = segments.find((s) => s.key === segment);
  const v = value.trim().toLowerCase();
  useEffect(() => {
    setPreview(null);
    if (!panel || !v || !segment) return;
    let live = true;
    const t = setTimeout(
      () => previewRuleAction(panel, v, segment).then((p) => live && p.ok && setPreview(p.data)),
      300,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [panel, v, segment]);
  const exists = rules.find((r) => r.panel === panel && r.sourceValue === v && r.segment === segment);
  const suggestions = unmatched.filter((u) => u.panel === panel).slice(0, 8);
  return (
    <Side onClose={onClose} title="Add a rule">
      <form
        className="grid gap-4 text-[13px]"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await addRuleAction({
              panel,
              sourceValue: v,
              segment,
              minor: minor || !!seg?.minors,
              ...(evidence.trim() ? { evidence: evidence.trim() } : {}),
              reason: reason.trim(),
            });
            if (done(r, 'Rule added. Matching members join at their next sync.')) onClose();
          });
        }}
      >
        <Step n={1} title="Which panel?">
          <div className="flex flex-wrap gap-1.5">
            {panels.map((p) => (
              <button
                key={p.code}
                type="button"
                aria-pressed={panel === p.code}
                onClick={() => setPanel(p.code)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium',
                  panel === p.code ? 'border-transparent bg-accent text-white' : 'border-border text-fg-2',
                )}
              >
                <span
                  className="size-2 rounded-full"
                  style={{ background: PANEL_TONES[p.code]?.[1] ?? 'var(--v1)' }}
                />
                {panelShort(p.code, panels)}
              </button>
            ))}
          </div>
        </Step>
        <Step n={2} title="Which value does the panel store on the member?">
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            required
            maxLength={80}
            placeholder="e.g. b2c"
            className={`${input} w-full font-mono`}
          />
          {suggestions.length ? (
            <div className="mt-2 flex flex-wrap items-center gap-1">
              <span className="text-[11.5px] text-fg-3">Values with no segment yet:</span>
              {suggestions.map((s) => (
                <button
                  key={s.sourceValue}
                  type="button"
                  onClick={() => setValue(s.sourceValue)}
                  className="rounded-full bg-warn-soft px-2 py-0.5 font-mono text-[11.5px] text-warn"
                >
                  {s.sourceValue} · {fmt(s.members)}
                </button>
              ))}
            </div>
          ) : null}
        </Step>
        <Step n={3} title="Which segment do they join?">
          <select value={segment} onChange={(e) => setSegment(e.target.value)} className={`${input} w-full`}>
            {segments.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
          <label className="mt-2 flex items-center gap-2">
            <input
              type="checkbox"
              checked={minor || !!seg?.minors}
              disabled={!!seg?.minors}
              onChange={(e) => setMinor(e.target.checked)}
            />
            These members are under 18 {seg?.minors ? '(always, for this segment)' : ''}
          </label>
        </Step>
        <div className="rounded-xl bg-gradient-to-r from-[var(--p1)] to-[var(--p2)] p-3 dark:from-[var(--d1)] dark:to-[var(--d2)]">
          <p className="font-semibold text-fg">What will happen</p>
          {exists ? (
            <p className="mt-1 text-warn">
              This rule already exists
              {exists.status === 'archived' ? ' but is archived: restore it from the segment instead' : ''}.
            </p>
          ) : preview ? (
            <p className="mt-1 text-fg-2">
              <b>{fmt(preview.accounts)}</b> {panelShort(panel, panels)} accounts have <code>{v}</code> today.{' '}
              {fmt(preview.alreadyIn)} of them are already in {seg?.label}. New and updated members with this
              value join at their next sync; nobody is moved now.
            </p>
          ) : (
            <p className="mt-1 text-fg-3">{v ? 'Counting…' : 'Pick a panel, value and segment to see.'}</p>
          )}
        </div>
        <details className="rounded-xl border border-border px-3 py-2">
          <summary className="cursor-pointer text-[12.5px] font-semibold text-fg-2">
            Technical details (optional)
          </summary>
          <input
            value={evidence}
            onChange={(e) => setEvidence(e.target.value)}
            maxLength={500}
            placeholder="Where the panel sets this value, e.g. a file or field"
            className={`${input} mt-2 w-full`}
          />
        </details>
        <label className="grid gap-1">
          Reason (kept in the audit log)
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            minLength={5}
            maxLength={500}
            required
            className={input}
          />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className={btn.ghost} onClick={onClose}>
            Cancel
          </button>
          <button
            className={btn.primary}
            disabled={pending || !v || !segment || !!exists || reason.trim().length < 5}
          >
            Add rule
          </button>
        </div>
      </form>
    </Side>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[var(--v1)] to-[var(--v2)] text-[12px] font-bold text-white">
        {n}
      </span>
      <div className="min-w-0 flex-1">
        <p className="mb-1.5 font-semibold text-fg">{title}</p>
        {children}
      </div>
    </div>
  );
}

function NewSegmentPanel({ onClose, onAddRule }: { onClose: () => void; onAddRule: (key: string) => void }) {
  const [labelText, setLabel] = useState('');
  const [key, setKey] = useState('');
  const [keyTouched, setKeyTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [minors, setMinors] = useState(false);
  const [reason, setReason] = useState('');
  const [made, setMade] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const autoKey = (l: string) =>
    l
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .replace(/^[^a-z]+/, '')
      .slice(0, 32);
  return (
    <Side onClose={onClose} title="Add a segment">
      {made ? (
        <div className="grid gap-3 text-[13px]">
          <p className="rounded-lg bg-teal-soft px-3 py-2 text-teal">
            Segment added. It gets members once a rule sends a panel value to it.
          </p>
          <button type="button" className={btn.primary} onClick={() => onAddRule(made)}>
            Add a rule now
          </button>
        </div>
      ) : (
        <form
          className="grid gap-4 text-[13px]"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await createSegmentAction({
                key,
                label: labelText.trim(),
                ...(description.trim() ? { description: description.trim() } : {}),
                minors,
                reason: reason.trim(),
              });
              if (done(r, 'Segment added')) setMade(key);
            });
          }}
        >
          <div>
            <p className="mb-1.5 font-semibold text-fg">Start from a template</p>
            <div className="flex flex-wrap gap-1.5">
              {TEMPLATES.map((t) => {
                const Icon = segmentIcon(t.key);
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => {
                      setLabel(t.label);
                      setKey(t.key);
                      setKeyTouched(true);
                      setDescription(t.description);
                      setMinors(t.minors);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 hover:border-accent/60 hover:bg-accent-soft"
                  >
                    <Icon className="size-3.5 text-accent" aria-hidden /> {t.label}
                  </button>
                );
              })}
            </div>
          </div>
          <label className="grid gap-1">
            Name
            <input
              value={labelText}
              onChange={(e) => {
                setLabel(e.target.value);
                if (!keyTouched) setKey(autoKey(e.target.value));
              }}
              required
              minLength={2}
              maxLength={60}
              placeholder="Students"
              className={input}
            />
          </label>
          <label className="grid gap-1">
            Key
            <input
              value={key}
              onChange={(e) => {
                setKey(e.target.value.toLowerCase());
                setKeyTouched(true);
              }}
              required
              pattern="[a-z][a-z0-9_]{1,31}"
              className={`${input} font-mono`}
            />
            <span className="text-[11px] text-fg-3">
              Filled in from the name. It can&apos;t be changed later.
            </span>
          </label>
          <label className="grid gap-1">
            Description
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              maxLength={1000}
              className={input}
            />
          </label>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={minors}
              onChange={(e) => setMinors(e.target.checked)}
              className="mt-0.5"
            />
            <span>Every member is under 18 (minor protections always apply, as for Teens).</span>
          </label>
          <label className="grid gap-1">
            Reason (kept in the audit log)
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              minLength={5}
              maxLength={500}
              required
              className={input}
            />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" className={btn.ghost} onClick={onClose}>
              Cancel
            </button>
            <button
              className={btn.primary}
              disabled={pending || labelText.trim().length < 2 || reason.trim().length < 5}
            >
              Add segment
            </button>
          </div>
        </form>
      )}
    </Side>
  );
}
