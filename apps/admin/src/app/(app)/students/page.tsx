import type { Metadata } from 'next';
import Link from 'next/link';
import { GraduationCap, ListChecks, PencilLine } from 'lucide-react';
import {
  STUDENT_STATES,
  STUDENT_STATE_LABELS,
  studentQuestion,
  type StudentSetupView,
  type StudentState,
  type StudentsView,
  type StudentTypedView,
} from '@madp/contracts';
import { api } from '@/lib/api';
import { FEATURE_HELP } from '@/lib/feature-help';
import { getPanels } from '@/lib/panels';
import { WHOLE_LIST, readPaging } from '@/lib/paging';
import { Country, countryName } from '@/components/country';
import { DeviceName } from '@/components/device';
import { DownloadMenu } from '@/components/files';
import { SentPreview } from '@/components/sent-preview';
import {
  Badge,
  Card,
  CardHeader,
  DemoBanner,
  EmptyState,
  PageHeader,
  Pager,
  PanelChip,
  Stat,
  Table,
  fmt,
  fmtDate,
  pill,
} from '@/components/ui';
import { StudentSelect } from './filters';
import { scopeName, studentsHref, type StudentFilter, type StudentTab } from './links';
import { StudentQuestions } from './questions';
import { StudentSwitches } from './switches';
import { DecideTyped, TakeBack } from './typed';

export const metadata: Metadata = { title: 'Students' };

type SP = Record<string, string | undefined>;
const TONE: Record<StudentState, 'teal' | 'warn' | 'neutral'> = {
  done: 'teal',
  started: 'warn',
  none: 'neutral',
};

export default async function StudentsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const tab: StudentTab = sp.tab === 'questions' || sp.tab === 'typed' ? sp.tab : 'list';
  const known = await getPanels();
  const names = Object.fromEntries(known.map((p) => [p.code, p.name]));
  return (
    <>
      <PageHeader
        eyebrow="Panel"
        title="Students"
        description="Adult members whose employment status is Student: what they study, the career they want, and the questions they are asked on T2O, MFR and MHO. They stay in every list of adults too."
      />
      <nav className="mb-5 flex flex-wrap gap-2" aria-label="Students">
        <Link
          className={pill(tab === 'list')}
          href="/students"
          aria-current={tab === 'list' ? 'page' : undefined}
        >
          <GraduationCap className="size-4" aria-hidden /> Student list
        </Link>
        <Link
          className={pill(tab === 'questions')}
          href="/students?tab=questions"
          aria-current={tab === 'questions' ? 'page' : undefined}
        >
          <ListChecks className="size-4" aria-hidden /> Questions
        </Link>
        <Link
          className={pill(tab === 'typed')}
          href="/students?tab=typed"
          aria-current={tab === 'typed' ? 'page' : undefined}
        >
          <PencilLine className="size-4" aria-hidden /> Answers under Other
        </Link>
      </nav>
      {tab === 'questions' ? (
        <Questions names={names} />
      ) : tab === 'typed' ? (
        <Typed names={names} />
      ) : (
        <List sp={sp} />
      )}
    </>
  );
}

async function Questions({ names }: { names: Record<string, string> }) {
  const setup = await api<StudentSetupView>('/students/setup');
  return (
    <div className="grid gap-4">
      <StudentSwitches panels={setup.panels} names={names} canFlip={setup.canFlip} />
      <StudentQuestions panels={setup.panels} names={names} canEdit={setup.canEdit} />
    </div>
  );
}

async function Typed({ names }: { names: Record<string, string> }) {
  const [typed, setup] = await Promise.all([
    api<StudentTypedView>('/students/typed'),
    api<StudentSetupView>('/students/setup'),
  ]);
  const ready = setup.panels.filter((p) => p.state === 'ready');
  const added = ready.flatMap((p) => p.added.map((x) => ({ ...x, panel: p.panel })));
  const off = typed.panels.filter((p) => !p.ok);
  const asked = (q: string, label?: string) => label ?? studentQuestion(q)?.label ?? q;
  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader
          title={`Waiting for a decision · ${fmt(typed.items.length)}`}
          info={FEATURE_HELP.studentTyped}
          hint="What students wrote after choosing Other. Nothing joins a list before you add it."
        />
        {off.length ? (
          <p className="px-5 pt-2 text-[12.5px] text-fg-3">
            {off.map((p) => `${names[p.panel] ?? p.panel}: ${p.message}`).join(' ')}
          </p>
        ) : null}
        <Table
          name="answers"
          total={typed.items.length}
          graphs="none"
          empty={
            <EmptyState title="Nothing is waiting">
              When a student picks Other and writes an answer, it shows here with the number of members who
              wrote it.
            </EmptyState>
          }
          head={[
            'Answer',
            'Question',
            'List',
            'Panel',
            'Members',
            'Countries',
            ...(typed.canDecide ? [''] : []),
          ]}
        >
          {typed.items.map((x) => (
            <tr key={`${x.panel}|${x.question}|${x.scope}|${x.text}`} className="align-top">
              <td className="px-5 py-3 font-semibold">{x.text}</td>
              <td className="px-5 py-3">{asked(x.question, x.label)}</td>
              <td className="px-5 py-3">{scopeName(x.scope)}</td>
              <td className="px-5 py-3">
                <PanelChip panel={x.panel} />
              </td>
              <td className="num px-5 py-3">{fmt(x.members)}</td>
              <td className="px-5 py-3 text-[12.5px] text-fg-2">
                {Object.entries(x.countries)
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 4)
                  .map(([c, n]) => `${c === '?' ? 'Not given' : countryName(c)} ${fmt(n)}`)
                  .join(', ')}
              </td>
              {typed.canDecide ? (
                <td className="px-5 py-3">
                  <DecideTyped
                    x={x}
                    others={ready
                      .filter((p) => p.panel !== x.panel)
                      .map((p) => names[p.panel] ?? p.panel.toUpperCase())}
                  />
                </td>
              ) : null}
            </tr>
          ))}
        </Table>
      </Card>
      <Card>
        <CardHeader
          title={`Added to the lists · ${fmt(added.length)}`}
          hint="Answers of members that are in a list now."
        />
        <Table
          name="added answers"
          total={added.length}
          empty={<EmptyState title="Nothing added yet" />}
          head={['Answer', 'Question', 'List', 'Panel', 'Added', ...(typed.canDecide ? [''] : [])]}
        >
          {added.map((x) => (
            <tr key={`${x.panel}|${x.question}|${x.scope}|${x.label}`}>
              <td className="px-5 py-3 font-semibold">{x.label}</td>
              <td className="px-5 py-3">{asked(x.question)}</td>
              <td className="px-5 py-3">{scopeName(x.scope)}</td>
              <td className="px-5 py-3">
                <PanelChip panel={x.panel} />
              </td>
              <td className="px-5 py-3 text-[12px] text-fg-2">{fmtDate(x.at)}</td>
              {typed.canDecide ? (
                <td className="px-5 py-3">
                  <TakeBack x={x} panel={x.panel} />
                </td>
              ) : null}
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}

async function List({ sp }: { sp: SP }) {
  const state = STUDENT_STATES.find((s) => s === sp.state);
  const wanted: StudentFilter = {
    panel: /^[a-z][a-z0-9_]{1,15}$/.test(sp.panel ?? '') ? sp.panel : undefined,
    country: /^([a-z]{2}|none)$/.test(sp.country ?? '') ? sp.country : undefined,
    level: sp.level?.slice(0, 200) || undefined,
    field: sp.field?.slice(0, 200) || undefined,
    career: sp.career?.slice(0, 200) || undefined,
    state,
  };
  const size = WHOLE_LIST;
  const q = new URLSearchParams({
    ...wanted,
    page: String(readPaging(sp).page),
    size: String(size),
  } as Record<string, string>);
  for (const [k, v] of [...q]) if (!v || v === 'undefined') q.delete(k);
  const data = await api<StudentsView>(`/students?${q}`);
  const filter = wanted;
  const codes = data.facets.panels.map((p) => p.value);
  const pct = data.students ? Math.round((data.states.done / data.students) * 100) : 0;
  const top = (xs: { value: string }[]) => xs[0]?.value ?? '—';
  return (
    <>
      <DemoBanner mode={data.dataMode} />
      <div className="grid gap-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Stat label="Students" value={fmt(data.students)} hint="Employment status is Student" />
          <Stat
            label="Study answers complete"
            value={fmt(data.states.done)}
            tone="accent"
            hint={`${pct}% of students`}
          />
          <Stat label="Started" value={fmt(data.states.started)} hint="Some answers missing" />
          <Stat label="Not answered yet" value={fmt(data.states.none)} hint="Only the status is known" />
          <Stat label="Surveys sent" value={fmt(data.sent)} hint="From Supply360" />
          <Stat label="Surveys completed" value={fmt(data.completed)} hint="By students" />
        </div>
        <Card>
          <CardHeader
            title={`Students · ${fmt(data.total)}`}
            info={FEATURE_HELP.studentList}
            hint={
              data.namesShown
                ? `Most study: ${top(data.facets.fields)}. Most want: ${top(data.facets.careers)}.`
                : 'Names and addresses are hidden: your role may not read personal data.'
            }
            action={
              <DownloadMenu
                table="students"
                screen="students"
                title="Students"
                subtitle={state ? `Showing: ${STUDENT_STATE_LABELS[state]}` : 'All students'}
                columns={[
                  { key: 'name', label: 'Name' },
                  { key: 'email', label: 'E-mail' },
                  { key: 'panel', label: 'Panel' },
                  { key: 'country', label: 'Country' },
                  { key: 'age', label: 'Age', type: 'number' },
                  { key: 'level', label: 'Studying now' },
                  { key: 'place', label: 'School, university or exam' },
                  { key: 'degree', label: 'Degree' },
                  { key: 'field', label: 'Field' },
                  { key: 'branch', label: 'Branch' },
                  { key: 'finish', label: 'Finishes' },
                  { key: 'career', label: 'Career field' },
                  { key: 'industry', label: 'Career industry' },
                  { key: 'job', label: 'Job profile' },
                  { key: 'state', label: 'Study answers' },
                  { key: 'sent', label: 'Surveys sent', type: 'number' },
                  { key: 'completed', label: 'Completed', type: 'number' },
                ]}
                rows={data.items.map((x) => ({
                  name: x.name,
                  email: x.email,
                  panel: x.panel.toUpperCase(),
                  country: x.country?.toUpperCase() ?? null,
                  age: x.age,
                  level: x.level,
                  place: x.place,
                  degree: x.degree,
                  field: x.field,
                  branch: x.branch,
                  finish: x.finishYear,
                  career: x.careerField,
                  industry: x.careerIndustry,
                  job: x.careerJob,
                  state: STUDENT_STATE_LABELS[x.state],
                  sent: x.sent,
                  completed: x.completed,
                }))}
              />
            }
          />
          <div className="grid grid-cols-2 gap-3 px-5 pt-3 lg:grid-cols-4">
            <StudentSelect
              filter={filter}
              name="level"
              label="Studying now"
              every="Every level"
              options={data.facets.levels}
            />
            <StudentSelect
              filter={filter}
              name="field"
              label="Study field"
              every="Every field"
              options={data.facets.fields}
            />
            <StudentSelect
              filter={filter}
              name="career"
              label="Career field"
              every="Every career"
              options={data.facets.careers}
            />
            <StudentSelect
              filter={filter}
              name="country"
              label="Country"
              every="Every country"
              options={data.facets.countries.map((c) => ({
                ...c,
                text: c.value === 'none' ? 'No country given' : countryName(c.value),
              }))}
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
            {codes.length > 1 || filter.panel ? (
              <nav className="flex flex-wrap gap-1.5" aria-label="Panel">
                {[undefined, ...codes].map((panel) => (
                  <Link
                    key={panel ?? 'all'}
                    className={pill(filter.panel === panel)}
                    href={studentsHref({ ...filter, panel })}
                  >
                    {panel ? panel.toUpperCase() : 'All panels'}
                  </Link>
                ))}
              </nav>
            ) : null}
            <nav className="flex flex-wrap gap-1.5" aria-label="Study answers">
              <Link className={pill(!state)} href={studentsHref({ ...filter, state: undefined })}>
                Everybody
              </Link>
              {STUDENT_STATES.map((s) => (
                <Link key={s} className={pill(state === s)} href={studentsHref({ ...filter, state: s })}>
                  {STUDENT_STATE_LABELS[s]} {fmt(data.states[s])}
                </Link>
              ))}
            </nav>
          </div>
          <Table
            name="students"
            total={data.total}
            graphs="all"
            empty={
              <EmptyState title={data.students ? 'No student matches these filters' : 'No students yet'}>
                {data.students
                  ? 'Clear a filter to see more.'
                  : 'Switch the student questions on under Questions. Members who choose Student as employment status show here after the next sync.'}
              </EmptyState>
            }
            head={[
              'Student',
              'Panel',
              'Country',
              'Studying now',
              'School, university or exam',
              'Field & branch',
              'Finishes',
              'Career they want',
              'Study answers',
              'Last answer',
              'Device',
              'Surveys sent',
              'Completed',
              'Mails & surveys',
            ]}
          >
            {data.items.map((x) => (
              <tr key={x.membershipId} className="align-top">
                <td className="px-5 py-3">
                  <Link
                    className="font-medium text-accent hover:underline"
                    href={`/panellists/${x.personId}`}
                  >
                    {x.name ?? 'Student'}
                  </Link>
                  <div className="text-[12px] text-fg-3">{x.email ?? 'address hidden'}</div>
                  {x.age ? <div className="text-[12px] text-fg-3">{x.age} yr</div> : null}
                </td>
                <td className="px-5 py-3">
                  <PanelChip panel={x.panel} />
                </td>
                <td className="px-5 py-3">{x.country ? <Country code={x.country} compact /> : '—'}</td>
                <td className="px-5 py-3">{x.level ?? '—'}</td>
                <td className="px-5 py-3">{x.place ?? '—'}</td>
                <td className="px-5 py-3">
                  {x.field ?? '—'}
                  {x.branch && x.branch !== x.field ? (
                    <div className="text-[12px] text-fg-3">{x.branch}</div>
                  ) : null}
                  {x.degree ? <div className="text-[12px] text-fg-3">{x.degree}</div> : null}
                </td>
                <td className="px-5 py-3">{x.finishYear ?? '—'}</td>
                <td className="px-5 py-3">
                  {x.careerJob ?? x.careerField ?? '—'}
                  {x.careerIndustry ? <div className="text-[12px] text-fg-3">{x.careerIndustry}</div> : null}
                </td>
                <td className="px-5 py-3">
                  <Badge tone={TONE[x.state]}>{STUDENT_STATE_LABELS[x.state]}</Badge>
                </td>
                <td className="px-5 py-3">{x.answeredAt ? fmtDate(x.answeredAt) : '—'}</td>
                <td className="px-5 py-3">
                  <DeviceName kind={x.device} />
                  {x.os ? <div className="text-[12px] text-fg-3">{x.os}</div> : null}
                </td>
                <td className="num px-5 py-3">{fmt(x.sent)}</td>
                <td className="num px-5 py-3">{fmt(x.completed)}</td>
                <td className="px-5 py-3">
                  <SentPreview target={{ member: x.membershipId }} name={x.name ?? 'this student'} />
                </td>
              </tr>
            ))}
          </Table>
          {data.total > size ? (
            <Pager total={data.total} page={data.page} size={size} path="/students" params={{ ...filter }} />
          ) : null}
        </Card>
      </div>
    </>
  );
}
