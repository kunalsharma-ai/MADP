import type { Metadata } from 'next';
import {
  CpPostsQuery,
  type ConnectOverview,
  type CpCommunity,
  type CpPostsPage,
  type CpSettings,
} from '@madp/contracts';
import { api } from '@/lib/api';
import { CommunityPosts } from '../community-posts';
import { NotReachable, Trouble, loadConnect } from '../load';
import { PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'Community Posts' };

export default async function CommunityPostsPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; community?: string; q?: string; sort?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const { v, manage, connected } = await loadConnect();
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="Community Posts"
        description="Write, schedule and look after the posts members see in SampConnect. Only MADP posts here."
      />
      <div className="flex flex-col gap-5">
        {connected ? <Posts sp={sp} v={v} ro={!manage} /> : <NotReachable problem={v.connection.problem} />}
      </div>
    </>
  );
}

async function Posts({
  sp,
  v,
  ro,
}: {
  sp: Record<string, string | undefined>;
  v: ConnectOverview;
  ro: boolean;
}) {
  const asked = CpPostsQuery.safeParse(
    Object.fromEntries(['state', 'community', 'q', 'sort', 'page'].map((k) => [k, sp[k] || undefined])),
  );
  const q = asked.success ? asked.data : CpPostsQuery.parse({});
  const query = Object.entries(q).filter(([, x]) => x !== undefined && x !== '');
  let page: CpPostsPage;
  let communities: CpCommunity[];
  let settings: CpSettings;
  try {
    [page, communities, settings] = await Promise.all([
      api<CpPostsPage>(
        `/connect/community-posts?${new URLSearchParams(query.map(([k, x]) => [k, String(x)]))}`,
      ),
      api<CpCommunity[]>('/connect/community-posts/communities'),
      api<CpSettings>('/connect/community-posts/settings'),
    ]);
  } catch (e) {
    return <Trouble title="Community Posts can’t be managed right now" error={e} />;
  }
  return (
    <CommunityPosts
      page={page}
      communities={communities}
      settings={settings}
      segments={v.segments.map(({ key, label }) => ({ key, label }))}
      view={{ ...q, community: q.community ?? '' }}
      ro={ro}
    />
  );
}
