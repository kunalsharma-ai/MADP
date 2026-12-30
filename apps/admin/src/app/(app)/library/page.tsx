import type { Metadata } from 'next';
import Link from 'next/link';
import { LIBRARY_FORMS, type LibraryForm, type LibraryRow, type LibraryState } from '@madp/contracts';
import { BarList, Card, CardHeader, EmptyState, PageHeader, Stat, btn, fmt, fmtDate } from '@/components/ui';
import { StateBadge, Thumb } from './lib';
import { canIn, loadDesk } from './load';

export const metadata: Metadata = { title: 'Digital library' };

export default async function LibraryPage() {
  const [d, can] = await Promise.all([loadDesk(), canIn('library')]);
  const n = (s: LibraryState) => d.states[s] ?? 0;
  const gone = n('hidden') + n('archived') + n('removed');
  const top = <T extends { n: number }>(l: T[]) => l.filter((x) => x.n).sort((a, b) => b.n - a.n);
  const langs = top(d.langs);
  const genres = top(d.genres);
  const todo: [number, string, string][] = [
    [n('review'), 'waiting for approval', '/library/books?state=review'],
    [d.openReports, 'reports of readers', '/library/reports'],
    [n('failed'), 'did not pass the checks', '/library/books?state=failed'],
    [d.broken, 'linked books whose site does not answer', '/library/books?form=link&state=published'],
  ];
  return (
    <>
      <PageHeader
        eyebrow="SampConnect · Digital library"
        title="Digital Library Management"
        description="The free e-books, comics and children’s stories members read in SampConnect."
        actions={
          <>
            <Link href="/library/books" className={btn.secondary}>
              All books
            </Link>
            {can.create ? (
              <Link href="/library/upload" className={btn.primary}>
                Upload books
              </Link>
            ) : null}
          </>
        }
      />
      <div className="grid gap-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
          <Stat label="Total books" value={fmt(d.total)} tone="accent" />
          <Stat
            label="Published"
            value={fmt(n('published'))}
            tone="teal"
            hint={Object.entries(d.forms)
              .map(([f, c]) => `${fmt(c)} ${LIBRARY_FORMS[f as LibraryForm].toLowerCase()}`)
              .join(' · ')}
          />
          <Stat label="Drafts" value={fmt(n('draft'))} />
          <Stat
            label="Pending approval"
            value={fmt(n('review'))}
            hint={n('scheduled') ? `${fmt(n('scheduled'))} scheduled` : undefined}
          />
          <Stat label="Reported" value={fmt(d.openReports)} />
          <Stat label="Unavailable or removed" value={fmt(gone)} />
        </div>
        <Card>
          <CardHeader title="Needs you" />
          <ul className="grid gap-2 px-5 py-4 text-[13px] sm:grid-cols-2">
            {todo
              .filter(([c]) => c)
              .map(([c, what, href]) => (
                <li key={what}>
                  <Link
                    href={href}
                    className="flex items-center gap-2 rounded-xl border border-border px-3 py-2.5 transition hover:border-accent/50"
                  >
                    <span className="num text-[17px] font-semibold text-accent">{fmt(c)}</span> {what}
                  </Link>
                </li>
              ))}
            {todo.every(([c]) => !c) ? <li className="text-fg-3">Nothing waits for you.</li> : null}
          </ul>
        </Card>
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader
              title="Books by language"
              hint={`${langs.length} languages have books`}
              action={
                <Link href="/library/languages" className={btn.ghost}>
                  All languages
                </Link>
              }
            />
            <BarList
              rows={langs.slice(0, 12).map((l) => ({
                key: l.id,
                label: (
                  <Link className="hover:text-accent" href={`/library/books?lang=${l.id}`}>
                    {l.own === l.name ? l.name : `${l.name} · ${l.own}`}
                  </Link>
                ),
                value: l.n,
              }))}
            />
          </Card>
          <Card>
            <CardHeader
              title="Books by genre"
              hint="A book can be in several"
              action={
                <Link href="/library/categories" className={btn.ghost}>
                  All genres
                </Link>
              }
            />
            <BarList
              rows={genres.slice(0, 12).map((g) => ({
                key: g.id,
                label: (
                  <Link className="hover:text-accent" href={`/library/books?genre=${g.id}`}>
                    {g.name}
                  </Link>
                ),
                value: g.n,
              }))}
            />
          </Card>
          <Books title="Recently added" rows={d.recent} note={(b) => fmtDate(b.createdAt)} />
          <Books
            title="Most read"
            rows={d.mostRead}
            note={(b) => `${fmt(b.readers)} ${b.readers === 1 ? 'reader' : 'readers'}`}
          />
        </div>
      </div>
    </>
  );
}
function Books({
  title,
  rows,
  note,
}: {
  title: string;
  rows: LibraryRow[];
  note: (b: LibraryRow) => string;
}) {
  return (
    <Card>
      <CardHeader title={title} />
      {rows.length ? (
        <ul className="divide-y divide-border">
          {rows.map((b) => (
            <li key={b.id}>
              <Link
                href={`/library/books/${b.id}`}
                className="flex items-center gap-3 px-5 py-2.5 text-[13px] transition hover:bg-accent-soft/40"
              >
                <Thumb id={b.cover} title={b.title} />
                <span className="min-w-0 flex-1">
                  <span dir="auto" className="block truncate font-semibold">
                    {b.title}
                  </span>
                  <span className="text-fg-3">{note(b)}</span>
                </span>
                <StateBadge state={b.state} />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="Nothing yet" />
      )}
    </Card>
  );
}
