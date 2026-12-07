import type { Metadata } from 'next';
import { Donut3D, Wave } from '@/components/dashboard/charts-kit';
import { ApiError, api } from '@/lib/api';
import { FromCopy, NotServed, notServed, withPanel } from '@/lib/panel';
import { Badge, Card, CardHeader, EmptyState, PageHeader, Stat, Table, fmt, fmtDate } from '@/components/ui';
import { IdeaButtons, PollForm, PublishToggle, StoryForm } from './forms';
import { DownloadMenu } from '@/components/files';
import { DeleteContent } from '@/app/(app)/members/delete-tools';

export const metadata: Metadata = { title: 'Engagement' };

interface Task {
  id: string;
  kind: string;
  title: string;
  audience: string[];
  day: string | null;
  month: string | null;
  points: number;
  entries: number;
  waiting: number;
  active: boolean;
}
interface Idea {
  id: string;
  task: { title: string; points: number };
  text: string;
  status: string;
  by: string;
  at: string;
}
interface Story {
  id: string;
  type: string;
  title: string;
  summary: string;
  published: boolean;
  publishedAt: string | null;
}
interface Streaks {
  source?: 'madp_copy';
  days: number;
  perDay: { day: string; members: number }[];
  currentStreaks: Record<'1-6' | '7-29' | '30+', number>;
}

export default async function EngagementPage() {
  return (
    <>
      <PageHeader
        eyebrow="Panel"
        title="Engagement"
        description="Daily polls, Teen creative tasks, monthly challenges, idea moderation, stories and streaks. Teen copy can't mention money; teen ideas are seen by moderators only until approved."
      />
      {await withPanel(async (brand) => {
        const [tasks, stories, streaks, ideas] = await Promise.all([
          api<Task[]>('/panel/engagement/tasks').catch(notServed),
          api<Story[]>('/panel/engagement/stories').catch(notServed),
          api<Streaks>('/panel/engagement/streaks'),
          // null: no teen.review permission; 'missing': the panel has no ideas screen.
          api<Idea[]>('/panel/engagement/ideas').catch((e: unknown) =>
            e instanceof ApiError && (e.status === 501 || e.status === 404) ? ('missing' as const) : null,
          ),
        ]);
        const today = streaks.perDay.at(-1)?.members ?? 0;
        return (
          <div className="grid gap-4">
            {streaks.source === 'madp_copy' ? (
              <FromCopy brand={brand}>
                A streak day here is a day the member did something MADP&apos;s copy can see: joined, took
                part in a survey, or earned or spent points. The panel doesn&apos;t send plain log-ins.
              </FromCopy>
            ) : null}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat
                label="Active today"
                value={fmt(today)}
                tone="accent"
                hint="Members with a streak day today"
              />
              <Stat label="Streaks of 1 to 6 days" value={fmt(streaks.currentStreaks['1-6'])} />
              <Stat label="Streaks of 7 to 29 days" value={fmt(streaks.currentStreaks['7-29'])} />
              <Stat
                label="Streaks of 30 days or more"
                value={fmt(streaks.currentStreaks['30+'])}
                tone="teal"
              />
            </div>
            <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
              <Card>
                <CardHeader
                  title={`Members on a streak, last ${streaks.days} days`}
                  hint="How many members kept their daily streak going each day."
                />
                <div className="px-3 py-3">
                  <Wave
                    label="Members with a streak day, per day"
                    rows={streaks.perDay.map((d) => ({ label: d.day.slice(5), value: d.members }))}
                    tint={['#fdba74', '#f97316']}
                  />
                </div>
              </Card>
              <Card>
                <CardHeader title="Streak lengths now" hint="Members by how long their current streak is." />
                <div className="px-5 py-4">
                  <Donut3D
                    label="Current streaks by length"
                    centre="on a streak"
                    rows={[
                      { label: '1 to 6 days', value: streaks.currentStreaks['1-6'] },
                      { label: '7 to 29 days', value: streaks.currentStreaks['7-29'] },
                      { label: '30 days or more', value: streaks.currentStreaks['30+'] },
                    ]}
                  />
                </div>
              </Card>
            </div>
            {ideas === 'missing' ? (
              <NotServed brand={brand} what="member ideas" />
            ) : (
              <Card>
                <CardHeader
                  title="Ideas waiting for a moderator"
                  hint="Points are paid when an idea is approved."
                />
                {ideas === null ? (
                  <EmptyState title="Needs teen review access">
                    Teen ideas are a teen's own words, so they need the teen.review permission.
                  </EmptyState>
                ) : ideas.length === 0 ? (
                  <EmptyState title="Nothing waiting" />
                ) : (
                  <Table head={['Idea', 'Task', 'From', 'Sent', '']}>
                    {ideas.map((i) => (
                      <tr key={i.id}>
                        <td className="max-w-md px-5 py-2.5">{i.text}</td>
                        <td className="px-5 py-2.5 text-[12px]">
                          {i.task.title} · {fmt(i.task.points)} pts
                        </td>
                        <td className="px-5 py-2.5">{i.by}</td>
                        <td className="px-5 py-2.5 text-[12px]">{fmtDate(i.at)}</td>
                        <td className="px-5 py-2.5">
                          <IdeaButtons id={i.id} />
                        </td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Card>
            )}
            {tasks === null ? (
              <NotServed brand={brand} what="polls, tasks and challenges" />
            ) : (
              <>
                <PollForm />
                <Card>
                  <CardHeader
                    title={`Tasks (${fmt(tasks.length)})`}
                    action={
                      <DownloadMenu
                        screen="engagement"
                        title="Engagement tasks"
                        columns={[
                          { key: 'title', label: 'Task' },
                          { key: 'kind', label: 'Kind' },
                          { key: 'for', label: 'For' },
                          { key: 'when', label: 'When' },
                          { key: 'points', label: 'Points', type: 'number' },
                          { key: 'entries', label: 'Answers', type: 'number' },
                          { key: 'waiting', label: 'Waiting', type: 'number' },
                          { key: 'active', label: 'Active' },
                        ]}
                        rows={tasks.map((t) => ({
                          title: t.title,
                          kind: t.kind,
                          for: t.audience.join(', '),
                          when: t.day ?? t.month ?? '',
                          points: t.points,
                          entries: t.entries,
                          waiting: t.waiting,
                          active: t.active,
                        }))}
                      />
                    }
                  />
                  {tasks.length === 0 ? (
                    <EmptyState title="No tasks yet">
                      Daily polls come from the built-in rotation until you schedule one.
                    </EmptyState>
                  ) : (
                    <Table head={['Task', 'Kind', 'For', 'When', 'Points', 'Answers', '', '']}>
                      {tasks.map((t) => (
                        <tr key={t.id}>
                          <td className="px-5 py-2.5 font-medium">{t.title}</td>
                          <td className="px-5 py-2.5">{t.kind.replace('_', ' ')}</td>
                          <td className="px-5 py-2.5 text-[12px]">{t.audience.join(', ') || 'everyone'}</td>
                          <td className="px-5 py-2.5 font-mono text-[12px]">{t.day ?? t.month ?? '—'}</td>
                          <td className="num px-5 py-2.5">{fmt(t.points)}</td>
                          <td className="num px-5 py-2.5">
                            {fmt(t.entries)}
                            {t.waiting ? ` (${fmt(t.waiting)} waiting)` : ''}
                          </td>
                          <td className="px-5 py-2.5">
                            {t.active ? <Badge tone="teal">Live</Badge> : <Badge>Off</Badge>}
                          </td>
                          <td className="px-5 py-2.5">
                            <DeleteContent kind="task" id={t.id} name={t.title} />
                          </td>
                        </tr>
                      ))}
                    </Table>
                  )}
                </Card>
              </>
            )}
            {stories === null ? (
              <NotServed brand={brand} what="stories" />
            ) : (
              <>
                <StoryForm />
                <Card>
                  <CardHeader
                    title="Stories and insights"
                    hint="An insight needs at least 30 respondents behind it."
                    action={
                      <DownloadMenu
                        screen="engagement"
                        title="Stories and insights"
                        columns={[
                          { key: 'title', label: 'Story' },
                          { key: 'type', label: 'Type' },
                          { key: 'summary', label: 'Summary' },
                          { key: 'published', label: 'Published' },
                          { key: 'at', label: 'Published at', type: 'date' },
                        ]}
                        rows={stories.map((s) => ({
                          title: s.title,
                          type: s.type,
                          summary: s.summary,
                          published: s.published,
                          at: s.publishedAt,
                        }))}
                      />
                    }
                  />
                  {stories.length === 0 ? (
                    <EmptyState title="No stories yet" />
                  ) : (
                    <Table head={['Story', 'Type', 'Status', '']}>
                      {stories.map((s) => (
                        <tr key={s.id}>
                          <td className="px-5 py-2.5">
                            <p className="font-medium">{s.title}</p>
                            <p className="line-clamp-1 text-[12px] text-fg-3">{s.summary}</p>
                          </td>
                          <td className="px-5 py-2.5">{s.type}</td>
                          <td className="px-5 py-2.5">
                            {s.published ? (
                              <Badge tone="teal">Published {fmtDate(s.publishedAt)}</Badge>
                            ) : (
                              <Badge>Draft</Badge>
                            )}
                          </td>
                          <td className="px-5 py-2.5">
                            <div className="flex flex-wrap items-start gap-1">
                              <PublishToggle id={s.id} published={s.published} />
                              <DeleteContent kind="story" id={s.id} name={s.title} />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </Table>
                  )}
                </Card>
              </>
            )}
          </div>
        );
      })}
    </>
  );
}
