import type { Metadata } from 'next';
import Link from 'next/link';
import type { LibraryReport } from '@madp/contracts';
import { api } from '@/lib/api';
import { Card, EmptyState, PageHeader, pill } from '@/components/ui';
import { canIn } from '../load';
import { ReportRow } from './report-row';

export const metadata: Metadata = { title: 'Reported books' };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ open?: string }> }) {
  const open = (await searchParams).open !== 'no';
  const [rows, can] = await Promise.all([
    api<LibraryReport[]>(`/library/reports?open=${open ? 'yes' : 'no'}`),
    canIn('library_reports'),
  ]);
  return (
    <>
      <PageHeader
        eyebrow="SampConnect · Digital library"
        title="Reported books"
        description="What readers say is wrong with a book. Who wrote it is not shown."
      />
      <nav aria-label="Reports" className="mb-4 flex gap-2">
        <Link href="/library/reports" className={pill(open)} aria-current={open ? 'page' : undefined}>
          Open
        </Link>
        <Link
          href="/library/reports?open=no"
          className={pill(!open)}
          aria-current={open ? undefined : 'page'}
        >
          Settled
        </Link>
      </nav>
      <Card>
        {rows.length ? (
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <ReportRow key={r.id} r={r} can={can.manage} book />
            ))}
          </ul>
        ) : (
          <EmptyState title={open ? 'No open reports' : 'Nothing settled yet'} />
        )}
      </Card>
    </>
  );
}
