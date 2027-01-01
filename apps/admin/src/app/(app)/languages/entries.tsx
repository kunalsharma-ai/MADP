import Link from 'next/link';
import { Search } from 'lucide-react';
import {
  LU_KINDS,
  LU_LEVELS,
  LU_PAGE,
  LuEntriesQuery,
  type LuEntry,
  type LuEntryPage,
} from '@madp/contracts';
import { api } from '@/lib/api';
import { readPaging } from '@/lib/paging';
import { Card, EmptyState, Pager, btn, input, pill } from '@/components/ui';
import { canIn, loadDesk } from './load';
import { EntryTable } from './entry-table';
import { CourseSteps } from './overview';

export type Params = Record<string, string | undefined>;

/** The list of entries with its filters, for Lessons & words and for Checking. */
export async function Entries({
  path,
  sp,
  states,
  first,
}: {
  path: string;
  sp: Params;
  /** The pills on top, by state. */
  states: [NonNullable<LuEntriesQuery['state']>, string][];
  /** The state shown when none is asked for. */
  first: NonNullable<LuEntriesQuery['state']>;
}) {
  const { page } = readPaging(sp);
  const { page: _p, size: _s, ...rest } = sp;
  const given = Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v === 'string' && v));
  const asked = LuEntriesQuery.safeParse(given);
  const q = asked.success ? asked.data : LuEntriesQuery.parse({});
  const state = q.state ?? first;
  const params = Object.fromEntries(Object.entries({ ...q, page: undefined, state: q.state }).flatMap(([k, v]) => (v ? [[k, String(v)]] : []))); // prettier-ignore
  const search = new URLSearchParams({ ...params, state, page: String(page - 1) });
  const [desk, can, check, list, lessons] = await Promise.all([
    loadDesk(),
    canIn('language_universe'),
    canIn('language_review'),
    api<LuEntryPage>(`/languages/entries?${search}`),
    q.lang ? allLessons(q.lang) : [],
  ]);
  const langs = desk.languages.filter((l) => Object.values(l.kinds).some(Boolean) || l.code === q.lang);
  const link = (s: string) => `${path}?${new URLSearchParams({ ...params, state: s })}`;
  const pick = (name: string, label: string, all: string, value: string | undefined, options: [string, string][]) => (
    <label className="grid gap-1 text-[12px] font-medium text-fg-3">
      {label}
      <select name={name} defaultValue={value ?? ''} className={input}>
        <option value="">{all}</option>
        {options.map(([id, n]) => (
          <option key={id} value={id}>
            {n}
          </option>
        ))}
      </select>
    </label>
  ); // prettier-ignore
  const chosen = langs.find((l) => l.code === q.lang);
  return (
    <>
      <nav aria-label="Status" className="mb-4 flex flex-wrap gap-2">
        {states.map(([s, label]) => (
          <Link
            key={s}
            href={link(s)}
            className={pill(state === s)}
            aria-current={state === s ? 'page' : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
      {chosen ? (
        <div className="mb-4">
          <CourseSteps
            l={chosen}
            can={{ write: can.create || can.edit, check: check.manage, publish: can.manage }}
          />
        </div>
      ) : null}
      <Card>
        <form
          action={path}
          className="grid items-end gap-3 border-b border-border px-5 py-4 sm:grid-cols-2 lg:grid-cols-5"
        >
          <input type="hidden" name="state" value={state} />
          <label className="relative sm:col-span-2 lg:col-span-1">
            <span className="sr-only">Search a word, a meaning or a key</span>
            <Search className="absolute left-3 top-2.5 size-4 text-fg-3" aria-hidden />
            <input
              type="search"
              name="q"
              defaultValue={q.q}
              placeholder="Word or meaning"
              className={`${input} pl-9`}
            />
          </label>
          {pick(
            'lang',
            'Language',
            'Every language',
            q.lang,
            langs.map((l) => [l.code, l.name]),
          )}
          {pick('kind', 'What', 'Everything', q.kind, Object.entries(LU_KINDS))}
          {q.lang
            ? pick('lesson', 'Lesson, with all it teaches', 'Every lesson', q.lesson, lessons)
            : pick('level', 'Level', 'Every level', q.level, Object.entries(LU_LEVELS))}
          <div className="flex gap-2">
            <button className={btn.primary}>Show</button>
            <Link href={path} className={btn.ghost}>
              Clear all
            </Link>
          </div>
        </form>
        {list.items.length ? (
          <EntryTable
            total={list.total}
            path={path}
            rows={list.items}
            can={{ ...can, check: check.manage }}
            names={Object.fromEntries(desk.languages.map((l) => [l.code, l.name]))}
          />
        ) : (
          <EmptyState title="Nothing here" />
        )}
        <Pager total={list.total} page={page} size={LU_PAGE} path={path} params={{ ...params, state }} />
      </Card>
    </>
  );
}

/** The lessons of one language in the order of its courses, then those that no course has yet. */
async function allLessons(lang: string): Promise<[string, string][]> {
  const get = (kind: string, page: number) =>
    api<LuEntryPage>(`/languages/entries?lang=${lang}&kind=${kind}&page=${page}`);
  const [first, courses] = await Promise.all([get('lesson', 0), get('course', 0)]);
  const pages = Math.min(10, Math.ceil(first.total / LU_PAGE));
  const [more, whole] = await Promise.all([
    Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => get('lesson', i + 1))),
    Promise.all(courses.items.map((c) => api<LuEntry>(`/languages/entries/${encodeURIComponent(c.id)}`))),
  ]);
  const order = whole.flatMap((c) =>
    (c.data as { units: { lessons: string[] }[] }).units.flatMap((u) => u.lessons),
  );
  const at = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);
  return [first, ...more]
    .flatMap((p) => p.items)
    .sort((a, b) => at(a.key) - at(b.key))
    .map((e) => [e.key, order.includes(e.key) ? `${at(e.key) + 1}. ${e.title}` : e.title]);
}
