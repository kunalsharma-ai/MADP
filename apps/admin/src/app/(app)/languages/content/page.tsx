import type { Metadata } from 'next';
import { LU_KINDS, LU_KIND_ONE, type LuKind } from '@madp/contracts';
import { PageHeader } from '@/components/ui';
import { EYEBROW, canIn } from '../load';
import { Entries, type Params } from '../entries';
import { AddEntry } from './add';

export const metadata: Metadata = { title: 'Lessons & words' };

export default async function ContentPage({ searchParams }: { searchParams: Promise<Params> }) {
  const [sp, can] = await Promise.all([searchParams, canIn('language_universe')]);
  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title="Lessons & words"
        description="Everything the courses teach. A change goes to members only after it is checked and published again."
        actions={
          can.create ? (
            <AddEntry
              lang={sp.lang}
              kinds={(Object.keys(LU_KINDS) as LuKind[]).map((k) => [k, LU_KIND_ONE[k]])}
            />
          ) : null
        }
      />
      <Entries
        path="/languages/content"
        sp={sp}
        first="all"
        states={[
          ['all', 'All'],
          ['draft', 'Drafts'],
          ['review', 'Waiting for a check'],
          ['approved', 'Approved'],
          ['live', 'Members see it'],
          ['changed', 'Changed since'],
          ['no-audio', 'No recording'],
        ]}
      />
    </>
  );
}
