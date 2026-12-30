import type { Metadata } from 'next';
import type { ConnectNotificationsView } from '@madp/contracts';
import { api } from '@/lib/api';
import { NotReachable, Trouble, loadConnect } from '../load';
import { NotificationsForm } from '../notifications';
import { PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'SampConnect notifications' };

export default async function NotificationsPage() {
  const { v, manage, connected } = await loadConnect();
  const view = connected
    ? await api<ConnectNotificationsView>('/connect/notifications').catch((e: unknown) => ({ error: e }))
    : null;
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="Notifications"
        description="What members hear, what only waits in their bell, and how often. For the full app and every panel."
      />
      {!view ? (
        <NotReachable problem={v.connection.problem} />
      ) : 'error' in view ? (
        <Trouble title="The rules could not be read" error={view.error} />
      ) : (
        <NotificationsForm key={JSON.stringify(view)} view={view} ro={!manage || !view.supported} />
      )}
    </>
  );
}
