import type { Metadata } from 'next';
import { NotReachable, loadConnect } from '../load';
import { GamesForm } from '../settings';
import { PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'Rankings & games' };

export default async function GamesPage() {
  const { v, manage, connected } = await loadConnect();
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="Rankings & games"
        description="The sections people play and compete in, and each ranking board. Teens are never on a board."
      />
      <div className="flex flex-col gap-5">
        {connected && v.rules ? (
          <GamesForm key={JSON.stringify(v.rules)} view={v.rules} ro={!manage} />
        ) : (
          <NotReachable problem={v.connection.problem} />
        )}
      </div>
    </>
  );
}
