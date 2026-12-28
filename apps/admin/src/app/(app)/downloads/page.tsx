import type { Metadata } from 'next';
import type { DownloadList } from '@madp/contracts';
import { api } from '@/lib/api';
import { Card, CardHeader, EmptyState, PageHeader } from '@/components/ui';
import { DownloadRow } from './download-row';

export const metadata: Metadata = { title: 'Download approvals' };

export default async function DownloadsPage() {
  const list = await api<DownloadList>('/downloads');
  return (
    <>
      <PageHeader
        eyebrow="Overview"
        title="Download approvals"
        description="A second admin approves every download. Then the admin who asked downloads the file once, within 24 hours."
      />
      {list.canApprove ? (
        <Card className="mb-5">
          <CardHeader
            title={`Waiting for your approval (${list.waiting.length})`}
            hint="Requests from other admins. Check what is in the file and why they need it."
          />
          {list.waiting.length ? (
            <ul className="divide-y divide-border">
              {list.waiting.map((d) => (
                <DownloadRow key={d.id} d={d} />
              ))}
            </ul>
          ) : (
            <EmptyState title="Nothing to approve">New requests from other admins show up here.</EmptyState>
          )}
        </Card>
      ) : null}
      <Card className="mb-5">
        <CardHeader title="My requests" hint="Files you asked for, newest first." />
        {list.mine.length ? (
          <ul className="divide-y divide-border">
            {list.mine.map((d) => (
              <DownloadRow key={d.id} d={d} />
            ))}
          </ul>
        ) : (
          <EmptyState title="No requests yet">Press Download on any screen to ask for a file.</EmptyState>
        )}
      </Card>
      {list.canApprove && list.history.length ? (
        <Card>
          <CardHeader title="Already decided" hint="Other admins’ requests, newest first." />
          <ul className="divide-y divide-border">
            {list.history.map((d) => (
              <DownloadRow key={d.id} d={d} />
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
