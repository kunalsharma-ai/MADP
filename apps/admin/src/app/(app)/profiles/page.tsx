import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Clock3, Gauge, Layers, TrendingDown, UserX } from 'lucide-react';
import type { AboutYouLock as AboutYouLockView, BankOverview } from '@madp/contracts';
import { api, ApiError } from '@/lib/api';
import { withPanel } from '@/lib/panel';
import { Card, CardHeader, EmptyState, PageHeader, btn, fmt } from '@/components/ui';
import { ProfileRows } from './profile-rows';
import { stopNotes, type CompletionRow, type ProfileRow, type StopInfo } from './profile-list';
import { AboutYouLock } from './about-you';
import { NewProfile } from './new-profile';
import { DownloadMenu } from '@/components/files';
import { panelSegments } from '@/lib/panel-segments';

export const metadata: Metadata = { title: 'Profiles' };

const FILTERS = ['all', 'attention', 'off', 'low'] as const;
type Filter = (typeof FILTERS)[number];

interface Completion {
  profiles: CompletionRow[];
  /** Set when the panel's completion report could not be read: the list still shows, without finish counts. */
  failed?: string;
}
/** How long the page waits for the question bank facts: the first read of a big bank is slow, the next one is not. */
const BANK_WAIT_MS = 4000;
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');

function Tile({
  href,
  active,
  icon,
  label,
  value,
  hint,
  tone,
}: {
  href: string;
  active: boolean;
  icon: ReactNode;
  label: string;
  value: ReactNode;
  hint: string;
  tone: string;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? 'true' : undefined}
      className={`rise flex items-center gap-3 rounded-2xl border bg-surface px-4 py-3 shadow-soft transition hover:-translate-y-0.5 hover:shadow-md ${active ? 'border-accent ring-2 ring-accent/30' : 'border-border/80'}`}
    >
      <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${tone}`}>{icon}</span>
      <span className="min-w-0">
        <span className="block text-[12px] font-medium text-fg-3">{label}</span>
        <span className="num block text-[22px] font-semibold leading-tight">{value}</span>
        <span className="block text-[11px] leading-snug text-fg-3">{hint}</span>
      </span>
    </Link>
  );
}

export default async function ProfilesPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; filter?: string }>;
}) {
  const sp = await searchParams;
  const filter: Filter = (FILTERS as readonly string[]).includes(sp.filter ?? '')
    ? (sp.filter as Filter)
    : 'all';
  return (
    <>
      <PageHeader
        eyebrow="Panel"
        title="Profiles"
        description="The profile surveys members fill in, for one segment at a time. See which ones members finish and the first question they leave unanswered, fix what is flagged, switch profiles on or off, set points and minutes, and drag rows to change the order. Changes collect in a Save bar and go into the audit log with one reason. Teen profiles keep the teen guardrails."
      />
      {await withPanel(async () => {
        // each panel's own segments: MyHealthOpinions has patients and healthcare professionals, not "b2c"
        const segments = await panelSegments();
        const category = segments.some((s) => s.key === sp.category)
          ? sp.category!
          : (segments[0]?.key ?? 'b2c');
        const href = (o: { category?: string; filter?: string }) => {
          const u = new URLSearchParams({ category: o.category ?? category });
          if (o.filter && o.filter !== 'all') u.set('filter', o.filter);
          return `/profiles?${u}`;
        };
        const tabs = (
          <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Segment">
            {segments.map(({ key, label }) => (
              <Link
                key={key}
                role="tab"
                aria-selected={category === key}
                href={href({ category: key, filter: 'all' })}
                className={category === key ? btn.primary : btn.secondary}
              >
                {label}
              </Link>
            ))}
          </div>
        );
        const q = `?category=${encodeURIComponent(category)}`;
        // Only the profile list is required. The finish counts and the About You lock are extras: a panel without
        // the lock (T2O and MHO answer 404 or 501), or a completion report that fails or times out on a big panel,
        // must not hide the profiles themselves (Kunal, 2 Dec 2026: T2O and MHO Profiles didn't open).
        const [rows, completion, aboutYou, features, bank] = await Promise.all([
          api<ProfileRow[]>(`/panel/profiles${q}`),
          api<Completion>(`/panel/profiles/completion${q}`).catch((e: unknown) => {
            if (e instanceof ApiError) return { profiles: [], failed: e.message } as Completion;
            throw e;
          }),
          api<AboutYouLockView>(`/panel/about-you/lock`).catch((e: unknown) => {
            if (e instanceof ApiError) return null;
            throw e;
          }),
          // whether this panel's build can add a profile (contract 1.10.0); an older MADP API answers 404: no button
          api<{ profileCreate: boolean; canCreateProfile: boolean }>('/panel/qb/features').catch(() => null),
          // wording and type of the first unanswered questions; the list shows without them
          Promise.race([
            api<BankOverview>('/panel/qb/overview').catch(() => null),
            new Promise<null>((r) => setTimeout(() => r(null), BANK_WAIT_MS)),
          ]),
        ]);
        const segmentLabel = segments.find((s) => s.key === category)?.label ?? category;
        const comp = completion.profiles.filter((c) => rows.some((r) => r.slug === c.slug));
        const known = new Map((bank?.questions ?? []).map((q) => [q.name, q]));
        const stops: Record<string, StopInfo> = {};
        for (const s of comp.flatMap((c) => [c.dropOff, ...(c.stops ?? [])])) {
          const q = s ? known.get(s.question.toLowerCase()) : undefined;
          if (!s || !q) continue;
          const { label, type, parent, parentLabel, required, active, options, issues } = q;
          stops[s.question] = { label, type, parent, parentLabel, required, active, options, issues };
        }
        const started = comp.reduce((s, c) => s + c.started, 0);
        const finished = comp.reduce((s, c) => s + c.finished, 0);
        const withRate = comp.filter((c) => c.started >= 5).map((c) => ({ c, r: c.finished / c.started }));
        const worst = withRate.sort((a, b) => a.r - b.r)[0];
        const on = rows.filter((r) => r.isActive).length;
        const noMinutes = rows.filter((r) => r.questions && !r.estimatedMinutes).length;
        const unstarted = rows.filter((r) => {
          const c = comp.find((x) => x.slug === r.slug);
          return r.isActive && r.questions && c && c.members > 0 && c.started === 0;
        }).length;
        const canEdit = aboutYou?.canEdit ?? true;
        return (
          <div className="grid gap-4">
            {tabs}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
              <Tile
                href={href({ filter: 'all' })}
                active={filter === 'all'}
                icon={<Layers className="size-5" aria-hidden />}
                tone="bg-accent-soft text-accent"
                label="Profiles on"
                value={`${on} / ${rows.length}`}
                hint="Shown to members of this segment"
              />
              <Tile
                href={href({ filter: 'all' })}
                active={false}
                icon={<Gauge className="size-5" aria-hidden />}
                tone="bg-[color-mix(in_oklab,var(--teal)_14%,transparent)] text-teal"
                label="Finish rate"
                value={pct(finished, started)}
                hint={`${fmt(finished)} finishes of ${fmt(started)} starts`}
              />
              <Tile
                href={href({ filter: 'low' })}
                active={filter === 'low'}
                icon={<TrendingDown className="size-5" aria-hidden />}
                tone="bg-[color-mix(in_oklab,var(--danger)_12%,transparent)] text-danger"
                label="Lowest finish"
                value={worst ? `${Math.round(worst.r * 100)}%` : '—'}
                hint={worst ? worst.c.slug : 'Not enough starts yet'}
              />
              <Tile
                href={href({ filter: 'attention' })}
                active={filter === 'attention'}
                icon={<UserX className="size-5" aria-hidden />}
                tone="bg-warn-soft text-warn"
                label="Nobody started"
                value={unstarted}
                hint="On, with questions, but no answers"
              />
              <Tile
                href={href({ filter: 'attention' })}
                active={false}
                icon={<Clock3 className="size-5" aria-hidden />}
                tone="bg-warn-soft text-warn"
                label="No minutes set"
                value={noMinutes}
                hint="Members don't see how long it takes"
              />
            </div>

            {completion.failed ? (
              <p className="rounded-xl border border-warn/40 bg-warn-soft px-4 py-2 text-[13px] text-fg-2">
                Finish counts are not available right now ({completion.failed}). The profiles below are the
                panel&apos;s own list.
              </p>
            ) : null}

            <Card>
              <CardHeader
                title="About You lock"
                hint="What a member must finish before surveys and the other profiles open: the profiles set as first in each segment."
              />
              {aboutYou ? (
                <AboutYouLock view={aboutYou} focus={category} />
              ) : (
                <EmptyState title="The About You lock could not be read">
                  The panel did not answer with its profile list. The profiles below are unchanged; try again
                  in a moment.
                </EmptyState>
              )}
            </Card>

            <Card>
              <CardHeader
                title={`${rows.length} profiles`}
                hint="Click a name for its funnel and settings. Press a column to sort. Drag rows or use the arrows to change the order members see."
                action={
                  <div className="flex flex-wrap items-center gap-2">
                    {features ? (
                      <NewProfile
                        category={category}
                        segmentLabel={segmentLabel}
                        offered={features.profileCreate}
                        canCreate={features.canCreateProfile}
                      />
                    ) : null}
                    <DownloadMenu
                      screen="profiles"
                      title={`Profiles (${category})`}
                      columns={[
                        { key: 'order', label: 'Order', type: 'number' },
                        { key: 'name', label: 'Name' },
                        { key: 'slug', label: 'Slug' },
                        { key: 'active', label: 'Active' },
                        { key: 'points', label: 'Points', type: 'number' },
                        { key: 'minutes', label: 'Minutes', type: 'number' },
                        { key: 'questions', label: 'Questions', type: 'number' },
                        { key: 'members', label: 'Members', type: 'number' },
                        { key: 'started', label: 'Started', type: 'number' },
                        { key: 'finished', label: 'Finished', type: 'number' },
                        { key: 'rate', label: 'Finish rate' },
                        { key: 'drop', label: 'First unanswered question' },
                        { key: 'dropNote', label: 'About that question' },
                      ]}
                      rows={rows.map((r) => {
                        const c = comp.find((x) => x.slug === r.slug);
                        return {
                          order: r.sortOrder,
                          name: r.name,
                          slug: r.slug,
                          active: r.isActive,
                          points: r.points,
                          minutes: r.estimatedMinutes,
                          questions: r.questions,
                          members: c?.members ?? null,
                          started: c?.started ?? null,
                          finished: c?.finished ?? null,
                          rate: c ? pct(c.finished, c.started) : '',
                          drop: c?.dropOff?.question ?? '',
                          dropNote: stopNotes(stops[c?.dropOff?.question ?? ''])
                            .map((n) => n.text)
                            .join(', '),
                        };
                      })}
                    />
                  </div>
                }
              />
              <div className="flex flex-wrap gap-2 px-5 pb-3">
                {(
                  [
                    ['all', 'All'],
                    ['attention', 'Needs attention'],
                    ['low', 'Low finish or not started'],
                    ['off', 'Switched off'],
                  ] as const
                ).map(([k, label]) => (
                  <Link
                    key={k}
                    href={href({ filter: k })}
                    className={`rounded-full border px-3 py-1 text-[12px] font-medium ${filter === k ? 'border-accent bg-accent text-white' : 'border-border bg-surface text-fg-2 hover:border-accent/50'}`}
                  >
                    {label}
                  </Link>
                ))}
              </div>
              {rows.length === 0 ? (
                <EmptyState title="No profiles in this segment" />
              ) : (
                <ProfileRows rows={rows} completion={comp} canEdit={canEdit} filter={filter} stops={stops} />
              )}
            </Card>
          </div>
        );
      })}
    </>
  );
}
