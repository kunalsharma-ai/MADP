import type { Metadata } from 'next';
import type { CrLibrary } from '@madp/contracts';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui';
import { NotReachable, Trouble, loadConnect } from '../load';
import { ReadyMessages } from '../ready-messages';

export const metadata: Metadata = { title: 'Ready-made messages' };

export default async function ReadyMessagesPage() {
  const { v, manage, connected } = await loadConnect();
  let library: CrLibrary | null = null;
  let error: unknown;
  if (connected)
    try {
      library = await api<CrLibrary>('/connect/ready-messages');
    } catch (e) {
      error = e;
    }
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="Ready-made messages"
        description="Greetings for connection requests and starters for every chat, in English and Hindi. People pick one; nothing is sent by itself."
      />
      {!connected ? (
        <NotReachable problem={v.connection.problem} />
      ) : library ? (
        <ReadyMessages library={library} ro={!manage} />
      ) : (
        <Trouble title="The messages can’t be shown right now" error={error} />
      )}
    </>
  );
}
