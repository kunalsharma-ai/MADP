import type { Metadata } from 'next';
import { CnItemsQuery, type CnItem } from '@madp/contracts';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui';
import { NotReachable, Trouble, loadConnect } from '../../load';
import { NewsStories } from '../../news-stories';

export const metadata: Metadata = { title: 'Stories of the sources' };

export default async function NewsStoriesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { v, manage, connected } = await loadConnect();
  const q = CnItemsQuery.parse({ q: sp.q, page: sp.page });
  let items: CnItem[] | null = null;
  let error: unknown;
  if (connected)
    try {
      items = await api<CnItem[]>(
        `/connect/news/stories?${new URLSearchParams({ q: q.q, page: String(q.page) })}`,
      );
    } catch (e) {
      error = e;
    }
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="Daily News"
        description="What the sources published in the last 7 days. Hide a story, or keep it at the top."
      />
      <div className="flex flex-col gap-5">
        {!connected ? (
          <NotReachable problem={v.connection.problem} />
        ) : items ? (
          <NewsStories key={`${q.q} ${q.page}`} items={items} view={q} ro={!manage} />
        ) : (
          <Trouble title="The stories can’t be shown right now" error={error} />
        )}
      </div>
    </>
  );
}
