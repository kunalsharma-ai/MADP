import type { Metadata } from 'next';
import { Card, EmptyState, PageHeader } from '@/components/ui';
import { NotReachable, loadConnect } from '../load';
import { LiveForm } from '../settings';

export const metadata: Metadata = { title: 'LIVE NOW' };

export default async function LiveNowPage() {
  const { v, manage, connected } = await loadConnect();
  const on = Boolean(v.rules && !v.rules.sectionsOff.includes('live-now'));
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="LIVE NOW"
        description="Members see who else is online, connected or not, and can connect with them."
      />
      <div className="flex flex-col gap-5">
        {!connected || !v.rules ? (
          <NotReachable problem={v.connection.problem} />
        ) : v.live ? (
          <LiveForm key={JSON.stringify([v.live, on])} view={v.live} on={on} ro={!manage} />
        ) : (
          <Card>
            <EmptyState title="This SampConnect has no LIVE NOW yet">
              Its new version has to be put live first. Nothing is shown to members until then.
            </EmptyState>
          </Card>
        )}
      </div>
    </>
  );
}
