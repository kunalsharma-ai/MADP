import type { Metadata } from 'next';
import Link from 'next/link';
import type { LuReport } from '@madp/contracts';
import { api } from '@/lib/api';
import { Card, EmptyState, PageHeader, pill } from '@/components/ui';
import { EYEBROW, canIn } from '../load';
import { LanguageReport } from './report';

export const metadata: Metadata = { title: 'Reports from learners' };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const all = (await searchParams).all === 'yes';
  const [rows, can] = await Promise.all([
    api<LuReport[]>(`/languages/reports${all ? '?all=yes' : ''}`),
    canIn('language_reports'),
  ]);
  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title="Reports from learners"
        description="What learners say is wrong in a lesson. Who wrote it is not shown."
      />
      <nav aria-label="Reports" className="mb-4 flex gap-2">
        <Link href="/languages/reports" className={pill(!all)} aria-current={all ? undefined : 'page'}>
          Open
        </Link>
        <Link href="/languages/reports?all=yes" className={pill(all)} aria-current={all ? 'page' : undefined}>
          All
        </Link>
      </nav>
      <Card>
        {rows.length ? (
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <LanguageReport key={r.id} r={r} can={can.manage} />
            ))}
          </ul>
        ) : (
          <EmptyState title={all ? 'No reports yet' : 'No open reports'} />
        )}
      </Card>
    </>
  );
}
