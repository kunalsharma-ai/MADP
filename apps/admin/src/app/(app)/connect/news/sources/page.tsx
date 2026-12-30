import type { Metadata } from 'next';
import type { CnControl } from '@madp/contracts';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui';
import { NotReachable, Trouble, loadConnect } from '../../load';
import { NewsSources } from '../../news-sources';

export const metadata: Metadata = { title: 'News sources' };

export default async function NewsSourcesPage() {
  const { v, manage, connected } = await loadConnect();
  let control: CnControl | null = null;
  let error: unknown;
  if (connected)
    try {
      control = await api<CnControl>('/connect/news');
    } catch (e) {
      error = e;
    }
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="Daily News"
        description="The free sources Daily News reads every 30 minutes. Switch them on or off, or add one whose terms allow it."
      />
      <div className="flex flex-col gap-5">
        {!connected ? (
          <NotReachable problem={v.connection.problem} />
        ) : control ? (
          <NewsSources c={control} ro={!manage} />
        ) : (
          <Trouble title="The sources can’t be shown right now" error={error} />
        )}
      </div>
    </>
  );
}
