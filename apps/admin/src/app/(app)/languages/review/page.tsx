import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { EYEBROW } from '../load';
import { Entries, type Params } from '../entries';

export const metadata: Metadata = { title: 'Checking' };

export default async function ReviewPage({ searchParams }: { searchParams: Promise<Params> }) {
  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title="Checking"
        description="For somebody who knows the language well: is it right, natural and polite? Choose a language and a lesson, and go through it."
      />
      <Entries
        path="/languages/review"
        sp={await searchParams}
        first="review"
        states={[
          ['review', 'Waiting for a check'],
          ['approved', 'Approved'],
          ['no-audio', 'No recording'],
        ]}
      />
    </>
  );
}
