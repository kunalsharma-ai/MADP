import type { Metadata } from 'next';
import Link from 'next/link';
import type { ConnectBroadcast, ConnectBroadcastPage, SessionUser } from '@madp/contracts';
import { may } from '@/lib/access';
import { api, ApiError, currentBrand } from '@/lib/api';
import { Badge, Card, CardHeader, EmptyState, PageHeader, Pager, btn, fmt, fmtDate } from '@/components/ui';
import { KeepFresh } from '../chat';
import { fileSize } from '../files';
import { Composer, TakeBack } from './composer';

export const metadata: Metadata = { title: 'Message to everybody' };

const STATUS: Record<ConnectBroadcast['status'], [string, 'accent' | 'teal' | 'neutral' | 'warn']> = {
  sending: ['Sending', 'accent'],
  sent: ['Sent', 'teal'],
  withdrawing: ['Taking back', 'warn'],
  withdrawn: ['Taken back', 'neutral'],
};

export default async function EverybodyScreen({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const page = Math.max(1, Math.min(10_000, Number((await searchParams).page) || 1));
  const user = await api<SessionUser>('/auth/me');
  const brand = await currentBrand();
  const header = (
    <PageHeader
      eyebrow="SampConnect"
      title="Message to everybody"
      description="One message to all members of a panel at once. It lands in the chat each of them has with their panel’s support team in SampConnect, under the team’s name, never yours."
      actions={
        <Link href="/connect-support" className={btn.secondary}>
          Back to SampConnect support
        </Link>
      }
    />
  );
  let r: ConnectBroadcastPage;
  try {
    r = await api<ConnectBroadcastPage>(`/connect/broadcasts?page=${page}`);
  } catch (e) {
    if (!(e instanceof ApiError) || ![403, 409, 502, 503, 504].includes(e.status)) throw e;
    return (
      <>
        {header}
        <Card>
          <EmptyState
            title={
              e.status === 503
                ? 'SampConnect is not connected yet'
                : e.status === 403
                  ? 'You don’t have this right'
                  : 'Not available right now'
            }
          >
            {e.status === 403
              ? 'Only admins with this right can write to everybody. A Super Admin gives it in Users.'
              : e.message}
          </EmptyState>
        </Card>
      </>
    );
  }
  const panels = brand && brand !== 'all' ? [brand] : user.brands;
  return (
    <>
      {r.items.some((b) => b.status === 'sending' || b.status === 'withdrawing') ? <KeepFresh /> : null}
      {header}
      <div className="flex flex-col gap-4">
        {may(user, 'connect_broadcast', 'create') ? (
          <Composer key={panels.join()} panels={panels} all={brand === 'all'} />
        ) : null}
        <Card>
          <CardHeader
            title="Sent before"
            hint="Newest first. Taking a message back removes it from every chat."
          />
          {r.items.length ? (
            <ul className="divide-y divide-border">
              {r.items.map((b) => (
                <li key={b.broadcastId} className="flex flex-wrap items-start gap-3 px-5 py-3 text-[13px]">
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={STATUS[b.status][1]}>{STATUS[b.status][0]}</Badge>
                      {b.panels.map((p) => (
                        <Badge key={p} tone="teal">
                          {p.toUpperCase()}
                        </Badge>
                      ))}
                    </p>
                    <p className="mt-1.5 line-clamp-3 whitespace-pre-wrap break-words">{b.text}</p>
                    {b.file ? (
                      <a
                        className="mt-1 block text-accent hover:underline"
                        href={`/connect-support/everybody/${b.broadcastId}/file`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {b.file.name} ({fileSize(b.file.size)})
                      </a>
                    ) : null}
                    {b.link ? (
                      <p className="mt-1 break-all text-[12px] text-fg-2">
                        Button “{b.link.label}”: {b.link.url}
                      </p>
                    ) : null}
                    <p className="mt-1 text-[11.5px] text-fg-3">
                      {b.by} · {fmtDate(b.at)} · {fmt(b.reached)} of {fmt(b.total)} members
                      {b.withdrawnAt ? ` · taken back ${fmtDate(b.withdrawnAt)}` : ''}
                    </p>
                  </div>
                  {b.mine &&
                  (b.status === 'sent' || b.status === 'sending') &&
                  may(user, 'connect_broadcast', 'delete') ? (
                    <TakeBack id={b.broadcastId} members={b.reached} />
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Nothing sent yet">Messages you send to everybody are listed here.</EmptyState>
          )}
          <Pager total={r.total} page={r.page} size={r.limit} path="/connect-support/everybody" params={{}} />
        </Card>
      </div>
    </>
  );
}
