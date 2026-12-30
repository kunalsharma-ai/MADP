import type { Metadata } from 'next';
import { CnStoriesQuery, type CnControl, type CnStoriesPage } from '@madp/contracts';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui';
import { NotReachable, Trouble, loadConnect } from '../load';
import { OwnNews } from '../own-news';

export const metadata: Metadata = { title: 'Daily News' };

export default async function NewsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { v, manage, connected } = await loadConnect();
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="Daily News"
        description="Write our own news. Members read it among the other stories as “From our team”, in the app and in every panel."
      />
      <div className="flex flex-col gap-5">
        {connected ? <Stories sp={sp} ro={!manage} /> : <NotReachable problem={v.connection.problem} />}
      </div>
    </>
  );
}

async function Stories({ sp, ro }: { sp: Record<string, string | undefined>; ro: boolean }) {
  const q = CnStoriesQuery.parse({ state: sp.state, q: sp.q, page: sp.page });
  let page: CnStoriesPage;
  let control: CnControl;
  try {
    [page, control] = await Promise.all([
      api<CnStoriesPage>(
        `/connect/news/own?${new URLSearchParams({ state: q.state, q: q.q, page: String(q.page) })}`,
      ),
      api<CnControl>('/connect/news'),
    ]);
  } catch (e) {
    return <Trouble title="Daily News can’t be managed right now" error={e} />;
  }
  return <OwnNews page={page} on={control.on} langs={control.langs} cats={control.cats} view={q} ro={ro} />;
}
