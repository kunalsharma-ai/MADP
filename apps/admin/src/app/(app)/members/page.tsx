import type { Metadata } from 'next';
import Link from 'next/link';
import { api } from '@/lib/api';
import { Country } from '@/components/country';
import { MaskedValue } from '@/components/masked-value';
import { withPanel } from '@/lib/panel';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Pager,
  Table,
  btn,
  fmt,
  input,
} from '@/components/ui';
import { SentPreview } from '@/components/sent-preview';
import { NewMembersStrip } from '@/components/new-members';
import { TopicInfo } from '@/components/screen-info';
import { ArchiveCheck } from './archive-check';
import { sortPage, SORT_COLUMNS, type SortDir } from './sort';
import { SavedViews } from './saved-views';
import { TypeColumns } from './type-columns';
import { BulkBar } from './bulk-bar';
import { HealthBadge } from './health-badge';
import { DeviceName } from '@/components/device';
import {
  DEVICE_KINDS,
  DEVICE_LABELS,
  DEVICE_SYSTEMS,
  MemberViewParams,
  type MemberTypeRule,
  type MemberView,
  type SessionUser,
} from '@madp/contracts';
import {
  GENDER_TONE,
  STATUS_TONE,
  marketingLabel,
  tagTint,
  type MemberRow,
  type PanelCategory,
} from './shared';

export const metadata: Metadata = { title: 'Members' };

const day = (d: string | null) => (d ? new Date(d).toISOString().slice(0, 10) : '—');
const FILTERS = [
  'q',
  'status',
  'segment',
  'marketing',
  'category',
  'country',
  'from',
  'to',
  'qualityMin',
  'qualityMax',
  'inactiveSince',
  'dueBefore',
  'bornFrom',
  'bornTo',
  'gender',
  'ageMin',
  'ageMax',
  'device',
  'os',
  'tag',
  'sort',
  'dir',
  'page',
] as const;
/** Column filters on Member, E-mail and Phone all feed the panel's one search box. */
const SEARCH_COLUMNS = ['qName', 'qEmail', 'qPhone'] as const;

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  for (const k of FILTERS) if (sp[k]) qs.set(k, sp[k]!);
  // A saved view with a rolling window ("last 7 days") turns into a sign-up date when it is opened.
  const lastDays = Number(sp.lastDays);
  if (!sp.from && Number.isInteger(lastDays) && lastDays > 0 && lastDays <= 3650)
    qs.set('from', new Date(Date.now() - lastDays * 86_400_000).toISOString().slice(0, 10));
  const viewParams = MemberViewParams.catch({}).parse(
    Object.fromEntries(
      Object.keys(MemberViewParams.shape)
        .filter((k) => sp[k])
        .map((k) => [k, sp[k]]),
    ),
  );
  const columnSearch = SEARCH_COLUMNS.map((k) => sp[k]?.trim()).find(Boolean);
  if (!sp.q && columnSearch) qs.set('q', columnSearch);
  const sortKey = SORT_COLUMNS.find((c) => c === sp.sort);
  const dir: SortDir = sp.dir === 'asc' ? 'asc' : 'desc';
  return (
    <>
      <PageHeader
        eyebrow="Panel"
        title="Members"
        description="Search members of the brand picked at the top. E-mail and phone are masked; full values need the PII permission and a reason, and every look-up is in the audit log. Teens show only to admins with teen access."
        actions={
          <Link href="/members/duplicates" className={btn.secondary}>
            Find duplicates
          </Link>
        }
      />
      {await withPanel(async (brand) => {
        const [data, { views }, types, me, tagList] = await Promise.all([
          api<{
            items: MemberRow[];
            total: number;
            page: number;
            pageSize: number;
            teensHidden: boolean;
            /** Type answers left out because they are health data and the admin has no health access. */
            typesHidden?: number;
            /** The admin may open masked values (pii.view), one at a time with a reason. */
            canUnmask?: boolean;
            /** The panel reports the members' devices (build 1.24.0 and later). */
            devices?: boolean;
            /** Present when the panel sorted the whole list (panel build with column sorting). */
            sort?: { by: string; dir: SortDir };
          }>(`/panel/members?${qs}`),
          api<{ views: MemberView[] }>('/member-views').catch(() => ({ views: [] as MemberView[] })),
          api<{
            rules: MemberTypeRule[];
            saved: boolean;
            sensitivePanel: boolean;
            categories: PanelCategory[];
          }>('/panel/members/type-columns').catch(() => ({
            rules: [] as MemberTypeRule[],
            saved: false,
            sensitivePanel: false,
            categories: [] as PanelCategory[],
          })),
          api<SessionUser>('/auth/me').catch(() => null),
          api<{ tags: { tag: string; members: number }[] }>('/member-tags').catch(() => ({ tags: [] })),
        ]);
        const categories = types.categories.filter((c) => !c.minor || !data.teensHidden);
        const segmentName = (v: string) =>
          types.categories.find((c) => c.value === v)?.segments.join(', ') || v;
        const page = data.page;
        const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
        const wholeList = !!sortKey && data.sort?.by === sortKey;
        const items = sortKey && !wholeList ? sortPage(data.items, sortKey, dir) : data.items;
        const keep: Record<string, string> = {};
        for (const [k, v] of Object.entries(sp))
          if (v && k !== 'page' && k !== 'sort' && k !== 'dir') keep[k] = v;
        const link = (p: number) => {
          const n = new URLSearchParams(qs);
          for (const k of SEARCH_COLUMNS) if (sp[k]) n.set(k, sp[k]!);
          n.set('page', String(p));
          return `/members?${n}`;
        };
        return (
          <div className="grid gap-4">
            <NewMembersStrip only={brand} />
            <SavedViews views={views} current={viewParams} searching={!!(sp.q || columnSearch)} />
            <TypeColumns
              key={JSON.stringify(types.rules)}
              rules={types.rules}
              saved={types.saved}
              categories={types.categories}
              sensitivePanel={types.sensitivePanel}
              hidden={data.typesHidden ?? 0}
              canEdit={!!me?.permissions.includes('segments.manage')}
            />
            <Card>
              <form className="grid gap-3 px-5 py-4 text-[13px] md:grid-cols-6" method="get">
                {Object.entries(keep)
                  .filter(([k]) => !['tag', 'dueBefore', 'inactiveSince'].includes(k))
                  .map(([k, v]) => (
                    <input key={k} type="hidden" name={k} value={v} />
                  ))}
                <label>
                  Tag
                  <select name="tag" defaultValue={sp.tag ?? ''} className={input}>
                    <option value="">Any tag</option>
                    {tagList.tags.map((t) => (
                      <option key={t.tag} value={t.tag}>
                        {t.tag} ({fmt(t.members)})
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Due for 6-month check by
                  <input name="dueBefore" type="date" defaultValue={sp.dueBefore} className={input} />
                </label>
                <label>
                  No activity since
                  <input name="inactiveSince" type="date" defaultValue={sp.inactiveSince} className={input} />
                </label>
                {sortKey ? <input type="hidden" name="sort" value={sortKey} /> : null}
                {sortKey ? <input type="hidden" name="dir" value={dir} /> : null}
                <div className="flex flex-wrap items-end gap-2 md:col-span-2">
                  <button className={btn.primary}>Show</button>
                  <Link href="/members" className={btn.ghost}>
                    Clear
                  </Link>
                  <Link href="/members?status=archived" className={btn.ghost}>
                    Archived
                  </Link>
                </div>
              </form>
            </Card>
            <BulkBar
              filters={Object.fromEntries([...qs.entries()].filter(([k]) => k !== 'page'))}
              categories={types.categories}
              tags={tagList.tags.map((t) => t.tag)}
              canEdit={!!me?.permissions.includes('members.edit')}
              canSegment={
                !!me?.permissions.includes('members.edit') && !!me?.permissions.includes('segments.manage')
              }
              canExport={!!me?.permissions.includes('export.read') && me.permissions.includes('export.pii')}
              canDelete={
                !!me?.permissions.includes('members.edit') && !!me?.permissions.includes('members.status')
              }
              total={data.total}
            />
            <Card>
              <CardHeader
                title={
                  <span className="inline-flex items-center gap-1">
                    {fmt(data.total)} members
                    <TopicInfo
                      title="Sort and filter"
                      help={{
                        why: 'Find the members you need fast, on T2O, MFR and MHO alike.',
                        where:
                          'The panel itself, through its admin API: the panel sorts and filters the whole list, not only the page you see.',
                        how: [
                          'Click a column name to sort by it. Click again to flip the order (the arrow shows which way).',
                          'Press the small filter sign beside a name to filter by that column, or the calendar for the sign-up date. Filters work together.',
                          'Device and Operating system show what the member last used. They fill in when the member next opens their dashboard. A laptop that is plugged in and full may show as Desktop.',
                          'Clear all removes the filters.',
                        ],
                      }}
                    />
                  </span>
                }
                hint={
                  <>
                    {data.teensHidden
                      ? 'Teens are hidden: your role has no teen access on this brand.'
                      : `Page ${page} of ${pages}, 50 a page`}
                    {sortKey && !wholeList && pages > 1
                      ? ' · Sorted on this page only: the panel will sort the whole list once its update is live.'
                      : ''}
                  </>
                }
              />
              <Table
                name="members"
                total={data.total}
                graphs="all"
                empty={<EmptyState title="No members match">Change the filters or clear them.</EmptyState>}
                remote={{
                  path: '/members',
                  params: { ...keep, sort: sortKey, dir: sortKey ? dir : undefined },
                  sort: { by: sortKey, dir },
                  search: { param: 'q', placeholder: 'Name, e-mail, phone or member ID' },
                  cols: {
                    1: { sort: 'name' },
                    2: { sort: 'email' },
                    3: { sort: 'phone' },
                    4: {
                      sort: 'segment',
                      filter: {
                        kind: 'choice',
                        param: 'category',
                        options: categories.map((c) => ({
                          value: c.value,
                          label: c.segments.join(', ') || c.value,
                        })),
                      },
                    },
                    6: {
                      sort: 'country',
                      filter: { kind: 'text', param: 'country', placeholder: 'Two letters, e.g. IN' },
                    },
                    7: {
                      sort: 'gender',
                      filter: {
                        kind: 'choice',
                        param: 'gender',
                        options: ['Female', 'Male', 'Other'].map((value) => ({ value, label: value })),
                      },
                    },
                    8: { sort: 'age', filter: { kind: 'num', min: 'ageMin', max: 'ageMax' } },
                    9: {
                      sort: 'quality',
                      desc: true,
                      filter: { kind: 'num', min: 'qualityMin', max: 'qualityMax' },
                    },
                    11: {
                      sort: 'status',
                      filter: {
                        kind: 'choice',
                        param: 'status',
                        options: ['active', 'suspended', 'banned', 'archived'].map((value) => ({
                          value,
                          label: value,
                        })),
                      },
                    },
                    12: {
                      sort: 'marketing',
                      desc: true,
                      filter: {
                        kind: 'choice',
                        param: 'marketing',
                        options: [
                          { value: 'granted', label: 'Opted in' },
                          { value: 'withdrawn', label: 'Declined or withdrawn' },
                          { value: 'unset', label: 'Never asked' },
                        ],
                      },
                    },
                    13: { sort: 'signedUp', desc: true, filter: { kind: 'date', from: 'from', to: 'to' } },
                    14: { sort: 'lastActivity', desc: true },
                    ...(data.devices
                      ? ({
                          15: {
                            filter: {
                              kind: 'choice' as const,
                              param: 'device',
                              options: [...DEVICE_KINDS, 'unknown' as const].map((value) => ({
                                value,
                                label: DEVICE_LABELS[value],
                              })),
                            },
                          },
                          16: {
                            filter: {
                              kind: 'choice' as const,
                              param: 'os',
                              options: DEVICE_SYSTEMS.map((value) => ({ value, label: value })),
                            },
                          },
                        } as Record<
                          number,
                          {
                            filter: {
                              kind: 'choice';
                              param: string;
                              options: { value: string; label: string }[];
                            };
                          }
                        >)
                      : {}),
                  },
                }}
                head={[
                  <input
                    key="all"
                    type="checkbox"
                    data-bulk-all
                    aria-label="Tick every member on this page"
                    className="size-4 accent-[var(--accent)]"
                  />,
                  'Member',
                  'E-mail',
                  'Phone',
                  'Segment',
                  'Type',
                  'Country',
                  'Gender',
                  'Age',
                  'Quality',
                  'Health',
                  'Status',
                  'Marketing',
                  'Signed up',
                  'Last activity',
                  'Device',
                  'Operating system',
                  'Mails & surveys',
                ]}
              >
                {items.map((m) => (
                  <tr key={m.id} className="hover:bg-surface-2 has-[input:checked]:bg-accent-soft/50">
                    <td className="w-8 py-2.5 pl-4 pr-0">
                      <input
                        type="checkbox"
                        data-bulk-member
                        value={m.id}
                        aria-label={`Tick ${m.name || m.id}`}
                        className="size-4 accent-[var(--accent)]"
                      />
                    </td>
                    <td className="px-5 py-2.5">
                      <Link href={`/members/${m.id}`} className="font-medium text-accent hover:underline">
                        {m.name || '(no name)'}
                      </Link>
                      <div className="font-mono text-[11px] text-fg-3">{m.memberId ?? m.id}</div>
                      {m.tags?.length ? (
                        <div className="mt-1 flex max-w-48 flex-wrap gap-1">
                          {m.tags.map((t) => (
                            <Link
                              key={t}
                              href={`/members?tag=${encodeURIComponent(t)}`}
                              className="rounded-full px-1.5 py-px text-[10px] font-semibold text-white"
                              style={{ background: tagTint(t) }}
                            >
                              {t}
                            </Link>
                          ))}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-5 py-2.5 font-mono text-[12px]">
                      <MaskedValue
                        value={m.email}
                        label="e-mail"
                        target={{ type: 'member', id: m.id, field: 'email' }}
                        canReveal={data.canUnmask ?? false}
                      />
                    </td>
                    <td className="px-5 py-2.5 font-mono text-[12px]">
                      <MaskedValue
                        value={m.phone}
                        label="phone number"
                        target={{ type: 'member', id: m.id, field: 'phone' }}
                        canReveal={data.canUnmask ?? false}
                      />
                    </td>
                    <td className="px-5 py-2.5">
                      <Badge tone={m.segment === 'teen' ? 'accent' : 'neutral'}>
                        <span className="capitalize" title={`Panel category: ${m.category}`}>
                          {segmentName(m.category)}
                        </span>
                      </Badge>
                    </td>
                    <td className="px-5 py-2.5">
                      {m.typeValues?.length ? (
                        <div className="grid min-w-44 max-w-64 gap-1">
                          {m.typeValues.map((t) => (
                            <div
                              key={t.label}
                              className="text-[12px] leading-tight"
                              title={`${t.label}: ${t.values.join(', ')}`}
                            >
                              <span className="block text-[10px] font-semibold uppercase tracking-wide text-fg-3">
                                {t.label}
                              </span>
                              <span className="font-medium text-fg">{t.values.join(', ')}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-fg-3">—</span>
                      )}
                    </td>
                    <td className="px-5 py-2.5">{m.country ? <Country code={m.country} compact /> : '—'}</td>
                    <td className="px-5 py-2.5">
                      {m.gender ? (
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] font-medium">
                          <span
                            className="size-2 rounded-full"
                            style={{ background: GENDER_TONE[m.gender] }}
                            aria-hidden
                          />
                          {m.gender}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td
                      className="whitespace-nowrap px-5 py-2.5"
                      title={m.birthYear ? `Born ${m.birthYear}` : undefined}
                    >
                      {m.age != null ? (
                        <span className="font-semibold">{m.age} yr</span>
                      ) : m.birthYear ? (
                        <span className="text-fg-3">b. {m.birthYear}</span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="num px-5 py-2.5">{m.qualityScore}</td>
                    <td className="px-5 py-2.5">
                      <HealthBadge member={m} />
                    </td>
                    <td className="px-5 py-2.5">
                      <Badge tone={STATUS_TONE[m.status]}>{m.status}</Badge>
                    </td>
                    <td className="px-5 py-2.5">
                      <Badge tone={marketingLabel(m.marketingOptIn).tone}>
                        {marketingLabel(m.marketingOptIn).text}
                      </Badge>
                    </td>
                    <td className="px-5 py-2.5">{day(m.signedUpAt)}</td>
                    <td className="px-5 py-2.5">{day(m.lastActivityAt)}</td>
                    <td className="whitespace-nowrap px-5 py-2.5">
                      <DeviceName kind={m.device?.kind} seenAt={m.device?.at} />
                    </td>
                    <td className="whitespace-nowrap px-5 py-2.5">
                      {m.device?.os ?? <span className="text-fg-3">—</span>}
                    </td>
                    <td className="px-5 py-2.5">
                      <SentPreview target={{ member: m.id, panel: brand }} name={m.name} />
                    </td>
                  </tr>
                ))}
              </Table>
              <Pager
                total={data.total}
                page={page}
                size={data.pageSize}
                path="/members"
                params={Object.fromEntries(new URLSearchParams(link(1).split('?')[1]))}
              />
            </Card>
            <ArchiveCheck />
          </div>
        );
      })}
    </>
  );
}
