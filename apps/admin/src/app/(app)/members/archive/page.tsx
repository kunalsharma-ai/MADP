import type { Metadata } from 'next';
import Link from 'next/link';
import { api } from '@/lib/api';
import { withPanel } from '@/lib/panel';
import { Badge, Card, CardHeader, EmptyState, PageHeader, Table, btn, fmtDate } from '@/components/ui';
import type { MemberRow } from '../shared';
import { TRASH_KINDS, type TrashKind } from '@madp/contracts';
import { DeletedActions, RestoreArchived, TrashActions } from '../delete-tools';

export const metadata: Metadata = { title: 'Archive' };

const TABS = [
  ['deleted', 'Deleted'],
  ['archived', 'Archived (inactive)'],
  ['content', 'Deleted content'],
] as const;
type Tab = (typeof TABS)[number][0];

interface Page {
  items: MemberRow[];
  total: number;
  page: number;
  pageSize: number;
}

interface TrashRow {
  kind: TrashKind;
  id: string;
  label: string;
  deletedAt: string | null;
  restoreUntil: string | null;
  reason: string | null;
}

function Tabs({ tab }: { tab: Tab }) {
  return (
    <div className="flex flex-wrap gap-2" role="tablist">
      {TABS.map(([k, label]) => (
        <Link
          key={k}
          role="tab"
          aria-selected={k === tab}
          href={`/members/archive?tab=${k}`}
          className={k === tab ? btn.primary : btn.secondary}
        >
          {label}
        </Link>
      ))}
    </div>
  );
}

const name = (m: MemberRow) => m.name || m.memberId || m.id.slice(-6);
const daysLeft = (until: string | null | undefined) =>
  until ? Math.ceil((new Date(until).getTime() - Date.now()) / 864e5) : 0;

/**
 * The Archive (Kunal, 30 Nov 2026): members deleted from MADP, restorable for 30 days or removable for good, and
 * members the six-month check archived for inactivity. One brand at a time, the one picked at the top.
 */
export default async function ArchivePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const tab: Tab = TABS.some(([k]) => k === sp.tab) ? (sp.tab as Tab) : 'deleted';
  const page = Math.max(1, Number(sp.page) || 1);
  return (
    <>
      <PageHeader
        eyebrow="Panel · Members"
        title="Archive"
        description="Deleted members and content stay here for 30 days: restore them, or delete them permanently. A delete only hides the member and blocks sign-in; nothing is erased until a permanent delete. Archived members are the ones the six-month check found inactive."
        actions={
          <Link href="/members" className={btn.secondary}>
            Back to members
          </Link>
        }
      />
      {await withPanel(async () => {
        if (tab === 'content') {
          const trash = await api<{ items: TrashRow[]; kinds: TrashKind[] }>('/panel/trash');
          return (
            <div className="grid gap-4">
              <Tabs tab={tab} />
              <Card>
                <CardHeader
                  title="Deleted content"
                  hint={`${trash.items.length} item${trash.items.length === 1 ? '' : 's'}: audiences, surveys, messages, help articles, rewards, offers, draws, tasks and stories you may manage`}
                />
                {trash.items.length === 0 ? (
                  <EmptyState title="Nothing deleted">
                    Content deleted from Segments, Surveys, Portal messages, Help centre, Rewards or
                    Engagement shows up here.
                  </EmptyState>
                ) : (
                  <Table head={['What', 'Name', 'Deleted', 'Restore until', 'Reason', '']}>
                    {trash.items.map((t) => {
                      const left = daysLeft(t.restoreUntil);
                      return (
                        <tr key={`${t.kind}-${t.id}`} className="align-top">
                          <td className="px-5 py-2">
                            <Badge>{TRASH_KINDS[t.kind]?.label ?? t.kind}</Badge>
                          </td>
                          <td className="px-5 py-2 font-medium">{t.label}</td>
                          <td className="px-5 py-2">{fmtDate(t.deletedAt)}</td>
                          <td className="px-5 py-2">
                            {left > 0 ? (
                              <Badge tone={left <= 5 ? 'warn' : 'teal'}>
                                {left} day{left === 1 ? '' : 's'} left
                              </Badge>
                            ) : (
                              <Badge tone="neutral">Restore window over</Badge>
                            )}
                          </td>
                          <td className="max-w-64 px-5 py-2 text-fg-2">{t.reason ?? '—'}</td>
                          <td className="px-5 py-2">
                            <TrashActions kind={t.kind} id={t.id} name={t.label} canRestore={left > 0} />
                          </td>
                        </tr>
                      );
                    })}
                  </Table>
                )}
              </Card>
            </div>
          );
        }
        const data = await api<Page>(`/panel/members?status=${tab}&page=${page}`);
        const pages = Math.max(1, Math.ceil(data.total / (data.pageSize || 50)));
        return (
          <div className="grid gap-4">
            <Tabs tab={tab} />
            <Card>
              <CardHeader
                title={tab === 'deleted' ? 'Deleted members' : 'Archived members'}
                hint={`${data.total} member${data.total === 1 ? '' : 's'}`}
              />
              {data.items.length === 0 ? (
                <EmptyState title={tab === 'deleted' ? 'Nothing deleted' : 'Nobody archived'}>
                  {tab === 'deleted'
                    ? 'Members you delete from the duplicates page, the members list or a member page show up here.'
                    : 'The six-month check on the members page archives inactive members.'}
                </EmptyState>
              ) : tab === 'deleted' ? (
                <Table head={['Member', 'E-mail', 'Segment', 'Deleted', 'Restore until', 'Reason', '']}>
                  {data.items.map((m) => {
                    const left = daysLeft(m.restoreUntil);
                    return (
                      <tr key={m.id} className="align-top">
                        <td className="px-5 py-2">
                          <Link className="text-accent" href={`/members/${m.id}`}>
                            {name(m)}
                          </Link>
                        </td>
                        <td className="px-5 py-2">{m.email ?? '—'}</td>
                        <td className="px-5 py-2">{m.segment}</td>
                        <td className="px-5 py-2">{fmtDate(m.deletedAt ?? null)}</td>
                        <td className="px-5 py-2">
                          {left > 0 ? (
                            <Badge tone={left <= 5 ? 'warn' : 'teal'}>
                              {left} day{left === 1 ? '' : 's'} left
                            </Badge>
                          ) : (
                            <Badge tone="neutral">Restore window over</Badge>
                          )}
                        </td>
                        <td className="max-w-64 px-5 py-2 text-fg-2">{m.statusReason ?? '—'}</td>
                        <td className="px-5 py-2">
                          <DeletedActions id={m.id} name={name(m)} canRestore={left > 0} />
                        </td>
                      </tr>
                    );
                  })}
                </Table>
              ) : (
                <Table head={['Member', 'E-mail', 'Segment', 'Archived', 'Last active', '']}>
                  {data.items.map((m) => (
                    <tr key={m.id} className="align-top">
                      <td className="px-5 py-2">
                        <Link className="text-accent" href={`/members/${m.id}`}>
                          {name(m)}
                        </Link>
                      </td>
                      <td className="px-5 py-2">{m.email ?? '—'}</td>
                      <td className="px-5 py-2">{m.segment}</td>
                      <td className="px-5 py-2">{fmtDate(m.archivedAt ?? null)}</td>
                      <td className="px-5 py-2">{fmtDate(m.lastActivityAt)}</td>
                      <td className="px-5 py-2">
                        <RestoreArchived id={m.id} name={name(m)} />
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
              {pages > 1 ? (
                <div className="flex items-center gap-2 px-5 py-3 text-[13px]">
                  {page > 1 ? (
                    <Link className={btn.secondary} href={`/members/archive?tab=${tab}&page=${page - 1}`}>
                      Previous
                    </Link>
                  ) : null}
                  <span className="text-fg-2">
                    Page {page} of {pages}
                  </span>
                  {page < pages ? (
                    <Link className={btn.secondary} href={`/members/archive?tab=${tab}&page=${page + 1}`}>
                      Next
                    </Link>
                  ) : null}
                </div>
              ) : null}
            </Card>
          </div>
        );
      })}
    </>
  );
}
