import type { ReactNode } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { Badge, Card, CardHeader, EmptyState, Pager, Table, btn, fmt, fmtDate } from '@/components/ui';
import { DownloadMenu } from '@/components/files';
import { MemberLink } from '@/components/member-link';
import { PAGE_SIZES, readPaging, slicePage } from '@/lib/paging';
import type { MemberRow } from '../shared';
import { BulkMerge, MergeGroup, UndoMerge } from './merge-tools';

export const DUPLICATE_RULES = [
  ['email', 'Same e-mail'],
  ['phone', 'Same phone'],
  ['name_dob', 'Same name and date of birth'],
  ['ip', 'Same sign-up IP'],
  ['device', 'Same device'],
] as const;

export type DuplicateParams = {
  by?: string;
  panel?: string;
  page?: string;
  size?: string;
  hpage?: string;
  hsize?: string;
};
export const ruleOf = (sp: DuplicateParams): string =>
  DUPLICATE_RULES.some(([k]) => k === sp.by) ? sp.by! : 'email';

/** The rule buttons (same e-mail, same phone...), keeping the panel picked. */
export function RulePicker({ by, path, panel }: { by: string; path: string; panel?: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      {DUPLICATE_RULES.map(([k, label]) => (
        <Link
          key={k}
          href={`${path}?${new URLSearchParams({ ...(panel ? { panel } : {}), by: k })}`}
          className={k === by ? btn.primary : btn.secondary}
        >
          {label}
        </Link>
      ))}
    </div>
  );
}

interface MergeRow {
  id: string;
  keep: string;
  duplicate: string;
  reason: string;
  actor: string | null;
  moved: Record<string, number>;
  createdAt: string;
  undoneAt: string | null;
}

interface Found {
  reason: string;
  groups: number;
  more: boolean;
  canUnmask?: boolean;
  items: { reason: string; members: MemberRow[] }[];
}

/**
 * The likely duplicates of one panel, each group with its merge tools. `preview` shows only the first few groups, for
 * the screen with every panel; otherwise the bulk tool, every page and the merges done so far (with undo) show too.
 */
export async function DuplicatePanel({
  brand,
  sp,
  path,
  preview,
  more,
}: {
  brand: string;
  sp: DuplicateParams;
  path: string;
  preview?: number;
  /** Shown under a preview that left groups out. */
  more?: (total: number) => ReactNode;
}) {
  const by = ruleOf(sp);
  const newer = by === 'ip' || by === 'device';
  const headers = { 'x-madp-brand': brand };
  const [found, history] = await Promise.all([
    // a panel without the sign-up IP and device hashes yet (before MFR#104) rejects those two rules
    api<Found>(`/panel/duplicates?by=${by}`, { headers }).catch((e) => {
      if (!newer) throw e;
      return null;
    }),
    preview ? { items: [] } : api<{ items: MergeRow[] }>('/panel/duplicates/merges', { headers }),
  ]);
  const paging = readPaging(sp);
  const size = preview ?? paging.size;
  const groups = slicePage(found?.items ?? [], preview ? 1 : paging.page, size);
  const hp = readPaging(sp, { pageParam: 'hpage', sizeParam: 'hsize' });
  const hpg = slicePage(history.items, hp.page, hp.size);
  return (
    <div className="grid gap-4">
      {found ? (
        <p className="text-[13px] text-fg-2">
          {found.reason}. {fmt(found.groups)} group{found.groups === 1 ? '' : 's'}
          {found.more ? ' shown; more exist' : ''}.
        </p>
      ) : null}
      {!found ? (
        <Card>
          <EmptyState title="This panel does not record the sign-up IP and device yet">
            The panel update that saves a one-way hash of them at sign-up is not live on this brand. Members
            who sign up after it goes live are checked; older accounts never match.
          </EmptyState>
        </Card>
      ) : found.items.length === 0 ? (
        <Card>
          <EmptyState title="No duplicates found">Try another rule above.</EmptyState>
        </Card>
      ) : (
        <>
          {preview ? null : (
            <BulkMerge
              key={found.items.map((g) => g.members.map((m) => m.id).join('-')).join('|')}
              groups={found.items.map((g) => g.members)}
              brand={brand}
            />
          )}
          {groups.rows.map((g, i) => (
            <MergeGroup
              key={g.members.map((m) => m.id).join('-')}
              n={(groups.page - 1) * size + i + 1}
              members={g.members}
              brand={brand}
              canReveal={found.canUnmask ?? false}
            />
          ))}
          {preview && groups.total > preview ? more?.(found.groups) : null}
          {!preview && groups.total > PAGE_SIZES[0] ? (
            <Card>
              <Pager
                total={groups.total}
                page={groups.page}
                size={paging.size}
                sizes={PAGE_SIZES}
                path={path}
                params={sp}
              />
            </Card>
          ) : null}
        </>
      )}
      {preview ? null : (
        <Card>
          <CardHeader
            title="Merges"
            hint="Newest first. Undo puts every moved row back and reopens the duplicate."
            action={
              <DownloadMenu
                screen="duplicates"
                title="Member merges"
                columns={[
                  { key: 'at', label: 'When', type: 'date' },
                  { key: 'keep', label: 'Kept member' },
                  { key: 'dup', label: 'Closed member' },
                  { key: 'moved', label: 'Rows moved', type: 'number' },
                  { key: 'detail', label: 'What moved' },
                  { key: 'reason', label: 'Reason' },
                  { key: 'by', label: 'By' },
                  { key: 'undone', label: 'Undone', type: 'date' },
                ]}
                rows={history.items.map((m) => ({
                  at: m.createdAt,
                  keep: m.keep,
                  dup: m.duplicate,
                  moved: Object.values(m.moved).reduce((a, b) => a + b, 0),
                  detail: Object.entries(m.moved)
                    .map(([k, v]) => `${k} ${v}`)
                    .join(', '),
                  reason: m.reason,
                  by: m.actor,
                  undone: m.undoneAt,
                }))}
              />
            }
          />
          {history.items.length === 0 ? (
            <EmptyState title="No merges yet" />
          ) : (
            <Table head={['When', 'Kept', 'Closed', 'Moved', 'Reason', '']}>
              {hpg.rows.map((m) => (
                <tr key={m.id}>
                  <td className="px-5 py-2">{fmtDate(m.createdAt)}</td>
                  <td className="px-5 py-2">
                    <MemberLink id={m.keep} brand={brand}>
                      {m.keep.slice(-6)}
                    </MemberLink>
                  </td>
                  <td className="px-5 py-2">
                    <MemberLink id={m.duplicate} brand={brand}>
                      {m.duplicate.slice(-6)}
                    </MemberLink>
                  </td>
                  <td className="px-5 py-2">{Object.values(m.moved).reduce((a, b) => a + b, 0)} rows</td>
                  <td className="px-5 py-2 text-fg-2">{m.reason}</td>
                  <td className="px-5 py-2">
                    {m.undoneAt ? (
                      <Badge>Undone {fmtDate(m.undoneAt)}</Badge>
                    ) : (
                      <UndoMerge id={m.id} brand={brand} />
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          )}
          <Pager
            total={hpg.total}
            page={hpg.page}
            size={hp.size}
            sizes={PAGE_SIZES}
            path={path}
            params={sp}
            pageParam="hpage"
            sizeParam="hsize"
          />
        </Card>
      )}
    </div>
  );
}
