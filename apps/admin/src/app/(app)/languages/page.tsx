import type { Metadata } from 'next';
import Link from 'next/link';
import { LU_KINDS, type LuDeskLanguage, type LuKind } from '@madp/contracts';
import { Card, CardHeader, PageHeader, Stat, Table, btn, fmt } from '@/components/ui';
import { EYEBROW, canIn, loadDesk } from './load';
import { Beta, CourseSteps, Prepared, Switches } from './overview';

export const metadata: Metadata = { title: 'Language Universe' };

export default async function LanguageUniversePage() {
  const [d, can, check] = await Promise.all([
    loadDesk(),
    canIn('language_universe'),
    canIn('language_review'),
  ]);
  const sum = (f: (l: LuDeskLanguage) => number) => d.languages.reduce((n, l) => n + f(l), 0);
  const withCourse = d.languages.filter((l) => Object.values(l.kinds).some(Boolean));
  const ready = d.languages.filter((l) => l.prepared);
  const steps = d.languages.filter((l) => l.beta || l.prepared || Object.values(l.kinds).some(Boolean));
  const rights = { write: can.create || can.edit, check: check.manage, publish: can.manage };
  const wanted = d.languages.filter((l) => l.votes && !l.counts.live).sort((a, b) => b.votes - a.votes);
  const todo: [number, string, string][] = [
    [sum((l) => l.counts.review), 'waiting for a check', '/languages/review'],
    [sum((l) => l.counts.approved), 'approved, not published yet', '/languages/content?state=approved'],
    [sum((l) => l.counts.draft), 'drafts', '/languages/content?state=draft'],
    [d.openReports, 'reports from learners', '/languages/reports'],
  ];
  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title="Language Universe"
        description="The language courses in SampConnect’s My Library. Members see what was checked and published, and what you open as Beta."
        actions={
          <Link href="/languages/content" className={btn.primary}>
            Lessons & words
          </Link>
        }
      />
      <div className="grid gap-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat
            label="Languages members can learn"
            value={fmt(d.languages.filter((l) => (l.counts.live || l.beta) && !l.hidden).length)}
            tone="teal"
          />{' '}
          {/* prettier-ignore */}
          <Stat label="Learners" value={fmt(d.learners)} hint={`${fmt(d.activeWeek)} active in the last 7 days`} />{' '}
          {/* prettier-ignore */}
          <Stat label="Lessons finished" value={fmt(d.lessonsDone)} />
          <Stat label="Published entries" value={fmt(sum((l) => l.counts.live))} tone="accent" />
        </div>
        <Card>
          <CardHeader title="Needs you" />
          <ul className="grid gap-2 px-5 py-4 text-[13px] sm:grid-cols-2">
            {todo
              .filter(([n]) => n)
              .map(([n, what, href]) => (
                <li key={what}>
                  <Link
                    href={href}
                    className="flex items-center gap-2 rounded-xl border border-border px-3 py-2.5 transition hover:border-accent/50"
                  >
                    <span className="num text-[17px] font-semibold text-accent">{fmt(n)}</span> {what}
                  </Link>
                </li>
              ))}
            {todo.every(([n]) => !n) ? <li className="text-fg-3">Nothing waits for you.</li> : null}
          </ul>
        </Card>
        {ready.length ? (
          <Card>
            <CardHeader
              title="Prepared courses"
              hint="Written with the help of AI and not checked by a speaker yet. They load as drafts, to be checked."
            />
            <ul className="grid gap-2 px-5 py-4 text-[13px] sm:grid-cols-2">
              {ready.map((l) => (
                <Prepared key={l.code} code={l.code} name={l.name} n={l.prepared} can={can.manage} />
              ))}
            </ul>
          </Card>
        ) : null}
        {steps.length ? (
          <Card>
            <CardHeader
              title="Open to members"
              hint="Beta shows a course before it is checked; SampConnect tells members so. The label goes when everything is published. Whoever approves can’t publish it too."
            />
            <ul className="divide-y divide-border text-[13px]">
              {steps.map((l) => (
                <li key={l.code} className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4">
                  <b className="w-28">{l.name}</b>
                  <span className="flex items-center gap-2">
                    <Beta code={l.code} name={l.name} on={!!l.beta} can={can.manage} /> Beta
                  </span>
                  <span className="min-w-40 flex-1 text-fg-3">
                    {fmt(l.counts.live)} published
                    {l.prepared ? `, ${fmt(l.prepared)} to load for the check` : ''}
                  </span>
                  <CourseSteps l={l} can={rights} />
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
        <Card>
          <CardHeader title="Courses" hint="What there is in each language" />
          {withCourse.length ? (
            <Table head={['Language', ...Object.values(LU_KINDS), 'Published', 'Learners']}>
              {withCourse.map((l) => (
                <tr key={l.code}>
                  <td className="px-5 py-3 font-semibold">
                    <Link className="text-accent" href={`/languages/content?lang=${l.code}`}>
                      {l.name}
                    </Link>
                  </td>
                  {(Object.keys(LU_KINDS) as LuKind[]).map((k) => (
                    <td key={k} className="num px-5 py-3">
                      {fmt(l.kinds[k])}
                    </td>
                  ))}
                  <td className="num px-5 py-3">{fmt(l.counts.live)}</td>
                  <td className="num px-5 py-3">{fmt(l.learners)}</td>
                </tr>
              ))}
            </Table>
          ) : (
            <p className="px-5 py-6 text-[13px] text-fg-3">
              No course yet. Load a prepared one, or import a file.
            </p>
          )}
        </Card>
        {wanted.length ? (
          <Card>
            <CardHeader title="Languages members ask for" />
            <ul className="flex flex-wrap gap-2 px-5 py-4 text-[13px]">
              {wanted.slice(0, 20).map((l) => (
                <li key={l.code} className="rounded-full border border-border px-3 py-1">
                  {l.name} <span className="num font-semibold text-accent">{fmt(l.votes)}</span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
        <Switches policy={d.policy} can={can.manage} />
      </div>
    </>
  );
}
