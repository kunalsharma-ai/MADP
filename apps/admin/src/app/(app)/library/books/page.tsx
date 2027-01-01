import type { Metadata } from 'next';
import Link from 'next/link';
import { Search } from 'lucide-react';
import {
  LIBRARY_FORMS,
  LIBRARY_LICENCES,
  LIBRARY_STATES,
  LibraryBooksQuery,
  type LibraryList,
  type LibraryState,
} from '@madp/contracts';
import { api } from '@/lib/api';
import { PAGE_SIZES, readPaging } from '@/lib/paging';
import { Card, EmptyState, PageHeader, Pager, btn, fmt, input, pill } from '@/components/ui';
import { canIn, loadDesk } from '../load';
import { BooksTable } from './table';

export const metadata: Metadata = { title: 'Books' };

const SORTS = {
  new: 'Newest first',
  changed: 'Last changed first',
  read: 'Most read first',
  title: 'By title',
};

export default async function BooksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { page, size } = readPaging(sp);
  const { page: _p, size: _s, ...rest } = sp;
  const given = Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v === 'string' && v));
  const asked = LibraryBooksQuery.safeParse(given);
  const q = asked.success ? asked.data : LibraryBooksQuery.parse({});
  const search = new URLSearchParams(
    Object.entries({ ...q, page: page - 1, size }).flatMap(([k, v]) =>
      v === undefined ? [] : [[k, String(v)]],
    ),
  );
  const [desk, can, list] = await Promise.all([
    loadDesk(),
    canIn('library'),
    api<LibraryList>(`/library/books?${search}`),
  ]);
  const params = Object.fromEntries(Object.entries(q).flatMap(([k, v]) => (['page', 'size'].includes(k) || v === undefined ? [] : [[k, String(v)]]))); // prettier-ignore
  const link = (state?: LibraryState) => {
    const s = new URLSearchParams({ ...params, ...(state ? { state } : {}) });
    if (!state) s.delete('state');
    return `/library/books?${s}`;
  };
  const pick = (
    name: string,
    label: string,
    all: string,
    value: string | undefined,
    options: [string, string][],
  ) => (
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
  );
  const filtered = Object.keys(params).some((k) => k !== 'sort');
  return (
    <>
      <PageHeader
        eyebrow="SampConnect · Digital library"
        title="Books"
        description="Search, filter, publish, schedule, archive or remove one book or many."
        actions={
          can.create ? (
            <Link href="/library/upload" className={btn.primary}>
              Upload books
            </Link>
          ) : null
        }
      />
      <nav aria-label="Status" className="mb-4 flex flex-wrap gap-2">
        <Link href={link()} className={pill(!q.state)} aria-current={!q.state ? 'page' : undefined}>
          All
        </Link>
        {(Object.keys(LIBRARY_STATES) as LibraryState[])
          .filter((s) => desk.states[s] || q.state === s)
          .map((s) => (
            <Link
              key={s}
              href={link(s)}
              className={pill(q.state === s)}
              aria-current={q.state === s ? 'page' : undefined}
            >
              {LIBRARY_STATES[s]} <span className="num opacity-75">{fmt(desk.states[s] ?? 0)}</span>
            </Link>
          ))}
      </nav>
      <Card>
        <form
          action="/library/books"
          className="grid gap-3 border-b border-border px-5 py-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          {q.state ? <input type="hidden" name="state" value={q.state} /> : null}
          <label className="relative sm:col-span-2">
            <span className="sr-only">Search title, author or ISBN</span>
            <Search className="absolute left-3 top-2.5 size-4 text-fg-3" aria-hidden />
            <input
              type="search"
              name="q"
              defaultValue={q.q}
              placeholder="Title, author or ISBN"
              className={`${input} pl-9`}
            />
          </label>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <button className={btn.primary}>Show</button>
            {filtered ? (
              <Link href="/library/books" className={btn.ghost}>
                Clear all
              </Link>
            ) : null}
            <label className="ml-auto flex items-center gap-1.5 text-[13px]">
              <input type="checkbox" name="featured" value="yes" defaultChecked={!!q.featured} /> Featured
            </label>
            <label className="flex items-center gap-1.5 text-[13px]">
              <input type="checkbox" name="reported" value="yes" defaultChecked={!!q.reported} /> Reported
            </label>
          </div>
          {pick(
            'lang',
            'Language',
            'Every language',
            q.lang,
            desk.langs.filter((l) => l.n || l.id === q.lang).map((l) => [l.id, `${l.name} (${fmt(l.n)})`]),
          )}
          {pick(
            'genre',
            'Genre',
            'Every genre',
            q.genre,
            desk.genres.map((g) => [g.id, `${g.parent ? '– ' : ''}${g.name} (${fmt(g.n)})`]),
          )}
          {pick(
            'age',
            'Reading age',
            'Every age',
            q.age,
            desk.ages.map((a) => [a.id, a.name]),
          )}
          {pick('form', 'Kind', 'Every kind', q.form, Object.entries(LIBRARY_FORMS))}
          {pick(
            'licence',
            'Licence',
            'Every licence',
            q.licence,
            Object.entries(LIBRARY_LICENCES).map(([id, l]) => [id, l.name]),
          )}
          <label className="grid gap-1 text-[12px] font-medium text-fg-3">
            Order
            <select name="sort" defaultValue={q.sort} className={input}>
              {Object.entries(SORTS).map(([id, n]) => (
                <option key={id} value={id}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </form>
        {list.items.length ? (
          <BooksTable
            total={list.total}
            rows={list.items}
            can={can}
            names={{
              langs: Object.fromEntries(desk.langs.map((l) => [l.id, l.name])),
              genres: Object.fromEntries(desk.genres.map((g) => [g.id, g.name])),
            }}
          />
        ) : (
          <EmptyState title="No such books">Change the filters, or upload some.</EmptyState>
        )}
        <Pager
          total={list.total}
          page={page}
          size={size}
          path="/library/books"
          params={params}
          sizes={PAGE_SIZES}
        />
      </Card>
    </>
  );
}
