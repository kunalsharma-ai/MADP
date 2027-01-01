import type { Metadata } from 'next';
import Link from 'next/link';
import type { LibraryLog } from '@madp/contracts';
import { api } from '@/lib/api';
import { readPaging } from '@/lib/paging';
import { Card, EmptyState, PageHeader, Pager, Table, btn, fmtDate, input } from '@/components/ui';

export const metadata: Metadata = { title: 'Library history' };
const SIZE = 50;

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const q = (sp.q ?? '').trim().slice(0, 80);
  const { page } = readPaging(sp);
  const log = await api<LibraryLog>(
    `/library/history?${new URLSearchParams({ page: String(page - 1), ...(q ? { q } : {}) })}`,
  );
  return (
    <>
      <PageHeader
        eyebrow="SampConnect · Digital library"
        title="Library history"
        description="Who did what, and when. Nothing here can be changed."
      />
      <Card>
        <form action="/library/history" className="flex flex-wrap gap-2 border-b border-border px-5 py-4">
          <input
            type="search"
            name="q"
            defaultValue={q}
            aria-label="Search the history"
            placeholder="A title or an action, such as published"
            className={`${input} max-w-md`}
          />
          <button className={btn.secondary}>Search</button>
        </form>
        {log.items.length ? (
          <Table name="library history" total={log.total} head={['When', 'Who', 'What', 'Book', 'Details']}>
            {log.items.map((l) => (
              <tr key={l.id} className="align-top">
                <td className="px-5 py-3 text-fg-3">{fmtDate(l.at)}</td>
                <td className="px-5 py-3">{l.by}</td>
                <td className="px-5 py-3 font-medium first-letter:uppercase">{l.action}</td>
                <td dir="auto" className="px-5 py-3">
                  {l.book ? (
                    <Link className="text-accent" href={`/library/books/${l.book}`}>
                      {l.title}
                    </Link>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="max-w-md px-5 py-3 text-fg-2">{l.detail}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <EmptyState title="Nothing found" />
        )}
        <Pager
          total={log.total}
          page={page}
          size={SIZE}
          path="/library/history"
          params={{ q: q || undefined }}
        />
      </Card>
    </>
  );
}
