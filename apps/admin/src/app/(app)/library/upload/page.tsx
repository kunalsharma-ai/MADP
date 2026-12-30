import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, EmptyState, PageHeader, btn, pill } from '@/components/ui';
import { countryList } from '../countries';
import { canIn, loadDesk } from '../load';
import { ManyFiles } from './many';
import { Match } from './match';
import { OneBook } from './one';
import { Sheet } from './sheet';

export const metadata: Metadata = { title: 'Upload books' };

const TABS = [
  ['one', 'One book'],
  ['many', 'Many files'],
  ['sheet', 'Spreadsheet'],
  ['match', 'Files & covers for books already there'],
] as const;

export default async function UploadPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const asked = (await searchParams).tab;
  const tab = TABS.find(([k]) => k === asked)?.[0] ?? 'one';
  const [desk, can] = await Promise.all([loadDesk(), canIn('library')]);
  const d = { langs: desk.langs, genres: desk.genres, ages: desk.ages, template: desk.template };
  return (
    <>
      <PageHeader
        eyebrow="SampConnect · Digital library"
        title="Upload books"
        description="One template for every language and genre. EPUB, PDF, HTML and comics; one by one, many together, or from a spreadsheet."
        actions={
          <Link href="/library/books" className={btn.secondary}>
            All books
          </Link>
        }
      />
      <nav aria-label="Ways to upload" className="mb-5 flex flex-wrap gap-2">
        {TABS.map(([k, name]) => (
          <Link
            key={k}
            href={`/library/upload?tab=${k}`}
            className={pill(k === tab)}
            aria-current={k === tab ? 'page' : undefined}
          >
            {name}
          </Link>
        ))}
      </nav>
      {!can.create ? (
        <Card>
          <EmptyState title="You can look at the library, not add to it">
            A Super Admin can give you “Create” for Digital library → Books on the Users screen.
          </EmptyState>
        </Card>
      ) : tab === 'one' ? (
        <OneBook desk={d} countries={countryList()} publish={can.manage} />
      ) : tab === 'many' ? (
        <ManyFiles desk={d} countries={countryList()} publish={can.manage} />
      ) : tab === 'sheet' ? (
        <Sheet desk={d} publish={can.manage} />
      ) : (
        <Match />
      )}
    </>
  );
}
