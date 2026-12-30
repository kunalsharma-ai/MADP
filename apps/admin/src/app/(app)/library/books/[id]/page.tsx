import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LIBRARY_FORMS, LIBRARY_LICENCES, LibraryBookId, type LibraryBookPage } from '@madp/contracts';
import { api, ApiError } from '@/lib/api';
import { Badge, Card, CardHeader, PageHeader, btn, fmt, fmtDate } from '@/components/ui';
import { countryList } from '../../countries';
import { Missing, StateBadge, Thumb } from '../../lib';
import { canIn, loadDesk } from '../../load';
import { MoveBar } from '../../move-bar';
import { ReportRow } from '../../reports/report-row';
import { EditBook, Files, Inside } from './book';

export const metadata: Metadata = { title: 'Book' };

export default async function BookPage({ params }: { params: Promise<{ id: string }> }) {
  const id = decodeURIComponent((await params).id);
  if (!LibraryBookId.safeParse(id).success) notFound();
  const [b, desk, can, canReport] = await Promise.all([
    api<LibraryBookPage>(`/library/books/${encodeURIComponent(id)}`).catch((e: unknown) => {
      if (e instanceof ApiError && e.status === 404) notFound();
      throw e;
    }),
    loadDesk(),
    canIn('library'),
    canIn('library_reports'),
  ]);
  const d = { langs: desk.langs, genres: desk.genres, ages: desk.ages, template: desk.template };
  const facts: [string, React.ReactNode][] = [
    ['Kind', LIBRARY_FORMS[b.form]],
    [
      'Length',
      b.form === 'pages'
        ? `${fmt(b.pages.length)} pages`
        : b.parts
          ? `${fmt(b.parts)} chapters, ${fmt(b.words)} words`
          : 'No file here',
    ],
    ['Licence', LIBRARY_LICENCES[b.licence].name],
    [
      'Source',
      b.source.url ? (
        <a
          key="s"
          className="text-accent hover:underline"
          href={b.source.url}
          target="_blank"
          rel="noreferrer"
        >
          {b.source.name}
        </a>
      ) : (
        b.source.name
      ),
    ],
    ['Readers', fmt(b.readers)],
    ['Added', `${fmtDate(b.createdAt)}${b.by ? `, ${b.by}` : ''}`],
    ['Last changed', fmtDate(b.changedAt)],
    ...(b.publishAt && b.state === 'scheduled'
      ? [['Appears', fmtDate(b.publishAt)] as [string, string]]
      : []),
  ];
  return (
    <>
      <PageHeader
        eyebrow="SampConnect · Digital library"
        title={b.title}
        description={b.authors.join(', ') || 'No author given'}
        actions={
          <Link href="/library/books" className={btn.secondary}>
            All books
          </Link>
        }
      />
      <Card className="mb-5">
        <div className="flex flex-wrap items-start gap-5 px-5 py-5">
          <Thumb id={b.cover} title={b.title} className="h-44 w-30" />
          <div className="min-w-0 flex-1 basis-72">
            <div className="flex flex-wrap items-center gap-2">
              <StateBadge state={b.state} />
              {b.featured ? <Badge tone="accent">Featured</Badge> : null}
              {!b.linkOk ? <Badge tone="warn">Its site does not answer</Badge> : null}
            </div>
            {b.note ? <p className="mt-2 text-[13px] text-fg-2">{b.note}</p> : null}
            <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-[13px] sm:grid-cols-2">
              {facts.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 border-b border-border pb-1">
                  <dt className="text-fg-3">{k}</dt>
                  <dd className="min-w-0 truncate text-right font-medium">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-3">
              <Missing list={b.state === 'published' ? [] : b.missing} />
            </div>
            <div className="mt-4">
              <MoveBar ids={[b.id]} states={[b.state]} can={can} />
            </div>
          </div>
        </div>
      </Card>
      {b.reports.length ? (
        <Card className="mb-5">
          <CardHeader title="Reports of readers" hint="Who wrote them is not shown" />
          <ul className="divide-y divide-border">
            {b.reports.map((r) => (
              <ReportRow key={r.id} r={r} can={canReport.manage} />
            ))}
          </ul>
        </Card>
      ) : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <EditBook key={b.changedAt} b={b} desk={d} countries={countryList()} can={can.edit} />
        <div className="grid gap-5">
          {can.edit || can.create ? <Files b={b} canRemove={can.edit} /> : null}
          <Inside b={b} can={can.edit} />
          <Card>
            <CardHeader title="History of this book" />
            <ol className="grid gap-3 px-5 py-4 text-[13px]">
              {b.log.map((l) => (
                <li key={l.id}>
                  <span className="font-semibold first-letter:uppercase">{l.action}</span>
                  <span className="text-fg-3">
                    {' '}
                    · {l.by} · {fmtDate(l.at)}
                  </span>
                  {l.detail ? <span className="block text-fg-2">{l.detail}</span> : null}
                </li>
              ))}
              {b.log.length ? null : <li className="text-fg-3">Came with the library.</li>}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}
