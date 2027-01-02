import type { Metadata } from 'next';
import { api, ApiError, currentBrand } from '@/lib/api';
import { withPanel } from '@/lib/panel';
import { madpQualityNumbers } from '@/lib/quality-thresholds';
import { Badge, Card, CardHeader, EmptyState, PageHeader, Table, fmt, fmtDate } from '@/components/ui';
import { SentPreview } from '@/components/sent-preview';
import { STATUS_TONE, marketingLabel, type MemberRow } from '../shared';
import { MemberAccess } from './member-access';
import { MemberActions } from './member-actions';
import { EditDetails } from './edit-details';
import { PointsQuality } from './points-quality';
import { HoldEntry } from './hold-entry';
import { HealthBreakdown } from '../health-badge';
import { TagsNotes } from './tags-notes';
import type { MemberTagsNotes, RatingItem, SocialFollowItem } from '@madp/contracts';
import { Stars } from '@/components/rating-stars';
import { MemberEngagement, type Engagement, type Responses } from './engagement';
import Link from 'next/link';
import { Fragment } from 'react';
import { DownloadMenu } from '@/components/files';
import { MaskedValue } from '@/components/masked-value';

export const metadata: Metadata = { title: 'Member' };

interface Detail extends MemberRow {
  /** Set when the panel was too slow and this is MADP's last good copy. */
  staleSince?: string;
  fullName: string;
  gender: string | null;
  timezone: string | null;
  city: string | null;
  state: string | null;
  phoneVerified: string;
  registrationStatus: string;
  statusReason: string | null;
  statusChangedAt: string | null;
  profileCheckedAt: string | null;
  archivedAt: string | null;
  terms: string[];
  guardian: {
    email: string;
    relation: string | null;
    consent: boolean | null;
    consentVersion: string | null;
  } | null;
  teen: { status: string; reference: string } | null;
  points: Record<string, number>;
  counts: {
    surveys: Record<string, number>;
    answers: number;
    redemptions: number;
    tickets: number;
    ledgerEntries: number;
  };
  segmentChanges: { from: string; to: string; reason: string; at: string }[];
  /** Newest first, at most 20 (panel admin member detail). */
  marketingOptInHistory?: { granted: boolean; at: string; source: string; wording: string; by: string }[];
  canUnmask: boolean;
  canResendEmail?: boolean;
  canLoginAs?: boolean;
  canEdit?: boolean;
  canEditContact?: boolean;
  contactEditOffered?: boolean;
}
interface Ledger {
  entries: {
    /** the entry's id and source on the panel: what a hold names (survey or reward) */
    id?: string;
    source?: string;
    at?: string;
    createdAt?: string;
    type?: string;
    kind?: string;
    points: number;
    name?: string;
    remarks?: string;
    label?: string;
    /** cleared, pending, on_hold or spent */
    status?: string;
    /** on hold: what the member sees */
    note?: string;
  }[];
}
const LEDGER_TONE = { cleared: 'teal', pending: 'warn', on_hold: 'danger', spent: 'neutral' } as const;

export default async function MemberPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; page?: string; edit?: string; ticket?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const tab = sp.tab === 'engagement' ? 'engagement' : 'overview';
  return withPanel(async (brand) => {
    // Everything at once: one after the other, a slow panel made this page wait longer than the proxy allows (504).
    // The API shares one panel read of the member between the card and the ledger's check.
    let ledgerSlow = false;
    let socialNote: string | null = null;
    let ratingNote: string | null = null;
    const [m, tn, known, me, ledger, social, ratings] = await Promise.all([
      api<Detail>(`/panel/members/${encodeURIComponent(id)}`),
      api<MemberTagsNotes>(`/panel/members/${encodeURIComponent(id)}/notes`).catch(() => null),
      api<{ tags: { tag: string }[] }>('/member-tags').catch(() => ({ tags: [] })),
      api<{ permissions: string[] }>('/auth/me').catch(() => null),
      api<Ledger>(`/panel/members/${encodeURIComponent(id)}/ledger`).catch((e: unknown) => {
        // no permission (403), or a panel build without the ledger route (404/501): the rest of the member still shows
        if (e instanceof ApiError && [403, 404, 501].includes(e.status)) return null;
        // the panel was slow on the ledger alone: the member still shows, the ledger card says so
        if (e instanceof ApiError && [502, 504].includes(e.status)) {
          ledgerSlow = true;
          return null;
        }
        throw e;
      }),
      // social follow requests (contract 1.11.0); an old panel build or a slow panel never blocks the member page
      api<{ items: SocialFollowItem[] }>(
        `/panel/social-follows?member=${encodeURIComponent(id)}&status=all&limit=20`,
      ).catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 501)
          socialNote = 'This panel needs its update before MADP can show social follows.';
        else if (e instanceof ApiError && e.status !== 403)
          socialNote = 'The panel did not answer for social follows; reload in a minute.';
        return null;
      }),
      // ratings from the site's About section (contract 1.12.0); never blocks the member page
      api<{ items: RatingItem[] }>(
        `/panel/ratings?member=${encodeURIComponent(id)}&status=all&limit=20`,
      ).catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 501)
          ratingNote = 'This panel needs its update before MADP can show ratings.';
        else if (e instanceof ApiError && e.status !== 403)
          ratingNote = 'The panel did not answer for ratings; reload in a minute.';
        return null;
      }),
    ]);
    // holding one ledger line needs points.adjust (the API checks it again)
    const canHold = !!me?.permissions.includes('points.adjust');
    const row = (k: string, v: React.ReactNode) => (
      <Fragment key={k}>
        <dt className="text-fg-3">{k}</dt>
        <dd>{v ?? '—'}</dd>
      </Fragment>
    );
    return (
      <>
        <PageHeader
          eyebrow="Panel · Members"
          title={m.fullName || m.name}
          description={`Member ${m.memberId ?? m.id}. E-mail and phone stay masked; Show and Copy ask for a reason, and the audit log keeps it.`}
          actions={
            <SentPreview
              target={{ member: m.id, panel: brand }}
              name={m.fullName || m.name}
              label="Mails & surveys sent"
            />
          }
        />
        {m.staleSince ? (
          <div className="mb-4 rounded-xl border border-warn/30 bg-warn-soft px-4 py-3 text-[13px] text-fg-2">
            The panel is slow to answer right now, so this is MADP&apos;s copy from {fmtDate(m.staleSince)}.
            Reload in a minute for the latest.
          </div>
        ) : null}
        <MemberTabs id={m.id} current={tab} />
        {tab === 'engagement' ? (
          await engagementTab(m.id, Number(sp.page) || 1)
        ) : (
          <>
            <div className="grid gap-4 xl:grid-cols-3">
              <Card className="xl:col-span-2">
                <CardHeader
                  title="Overview"
                  action={<Badge tone={STATUS_TONE[m.status]}>{m.status}</Badge>}
                />
                <dl className="grid grid-cols-2 gap-x-6 gap-y-2 px-5 py-4 text-[13px] md:grid-cols-4">
                  {row(
                    'E-mail',
                    <MaskedValue
                      className="font-mono text-[12px]"
                      value={m.email}
                      label="e-mail"
                      target={{ type: 'member', id: m.id, field: 'email' }}
                      canReveal={m.canUnmask}
                    />,
                  )}
                  {row(
                    'Phone',
                    <MaskedValue
                      className="font-mono text-[12px]"
                      value={m.phone}
                      label="phone number"
                      target={{ type: 'member', id: m.id, field: 'phone' }}
                      canReveal={m.canUnmask}
                    />,
                  )}
                  {row('Segment', m.category)}
                  {row('Born', m.birthYear)}
                  {row('Gender', m.gender)}
                  {row('Country', m.country?.toUpperCase())}
                  {row('City', m.city)}
                  {row('Time zone', m.timezone)}
                  {row('E-mail check', m.emailVerified)}
                  {row('Phone check', m.phoneVerified)}
                  {row('Quality score', m.qualityScore)}
                  <div className="col-span-2 row-span-2 md:col-span-2">
                    <dt className="mb-1 text-fg-3">Health score</dt>
                    <dd>
                      <HealthBreakdown member={m} />
                    </dd>
                  </div>
                  {row('Registration', m.registrationStatus)}
                  {row('Signed up', fmtDate(m.signedUpAt))}
                  {row('Last activity', fmtDate(m.lastActivityAt))}
                  {row('Profile checked', fmtDate(m.profileCheckedAt))}
                  {row('Terms', m.terms.join(', ') || '—')}
                  {row(
                    'Marketing e-mails',
                    `${marketingLabel(m.marketingOptIn).text}${m.marketingOptIn?.asked ? ` (${m.marketingOptIn.source ?? '?'}, ${fmtDate(m.marketingOptIn.at)})` : ''}`,
                  )}
                  {m.marketingOptInHistory?.length
                    ? row(
                        'Opt-in history',
                        m.marketingOptInHistory
                          .map(
                            (h) =>
                              `${h.granted ? 'yes' : 'no'} via ${h.source}, ${fmtDate(h.at)} (${h.wording})`,
                          )
                          .join(' · '),
                      )
                    : null}
                  {m.statusReason
                    ? row('Status reason', `${m.statusReason} (${fmtDate(m.statusChangedAt)})`)
                    : null}
                  {m.guardian
                    ? row(
                        'Guardian',
                        <span>
                          <MaskedValue
                            className="font-mono text-[12px]"
                            value={m.guardian.email}
                            label="guardian e-mail"
                            target={{ type: 'member', id: m.id, field: 'guardianEmail' }}
                            canReveal={m.canUnmask}
                          />
                          {`, ${m.guardian.relation ?? ''}, consent ${m.guardian.consent === true ? 'YES' : m.guardian.consent === false ? 'NO' : 'pending'} ${m.guardian.consentVersion ?? ''}`}
                        </span>,
                      )
                    : null}
                  {m.teen
                    ? row(
                        'Teen registration',
                        <span>
                          {`${m.teen.status} (${m.teen.reference})`}
                          {m.guardian ? (
                            <>
                              {' · '}
                              <Link
                                className="text-accent hover:underline"
                                href={`/teens/registrations?q=${encodeURIComponent(m.fullName.split(' ')[0] ?? '')}`}
                                title="Wrong guardian e-mail? Find this registration and press Change e-mail"
                              >
                                Change guardian e-mail
                              </Link>
                            </>
                          ) : null}
                        </span>,
                      )
                    : null}
                </dl>
              </Card>
              <Card>
                <CardHeader title="Points" hint="Worked out from the ledger" />
                <dl className="grid grid-cols-2 gap-x-6 gap-y-2 px-5 py-4 text-[13px]">
                  {Object.entries(m.points).map(([k, v]) => row(k, <span className="num">{fmt(v)}</span>))}
                </dl>
                <CardHeader title="Activity" />
                <dl className="grid grid-cols-2 gap-x-6 gap-y-2 px-5 py-4 text-[13px]">
                  {row('Profile answers', fmt(m.counts.answers))}
                  {row(
                    'Surveys',
                    Object.entries(m.counts.surveys)
                      .map(([k, v]) => `${k} ${v}`)
                      .join(', ') || '0',
                  )}
                  {row('Redemptions', fmt(m.counts.redemptions))}
                  {row('Tickets', fmt(m.counts.tickets))}
                </dl>
              </Card>
            </div>
            <div className="mt-4 grid gap-4 xl:grid-cols-3">
              <div className="xl:col-span-2 grid gap-4">
                <Card>
                  <CardHeader
                    title="Points ledger"
                    hint={
                      ledger
                        ? `${fmt(ledger.entries.length)} lines, newest first`
                        : ledgerSlow
                          ? 'The panel was too slow to send the ledger. Reload in a minute.'
                          : 'Needs points.read'
                    }
                    action={
                      ledger?.entries.length ? (
                        <DownloadMenu
                          screen="member"
                          title={`Points ledger · ${m.name}`}
                          subtitle={`Member ${id}`}
                          columns={[
                            { key: 'at', label: 'When', type: 'date' },
                            { key: 'type', label: 'Type' },
                            { key: 'points', label: 'Points', type: 'number' },
                            { key: 'status', label: 'Status' },
                            { key: 'note', label: 'Note' },
                          ]}
                          rows={ledger.entries.map((e) => ({
                            at: e.at ?? e.createdAt ?? null,
                            type: e.type ?? e.kind ?? '',
                            points: e.points,
                            status: e.status ?? '',
                            note:
                              e.status === 'on_hold'
                                ? `Member sees: ${e.note ?? ''}`
                                : (e.label ?? e.remarks ?? e.name ?? ''),
                          }))}
                        />
                      ) : undefined
                    }
                  />
                  {!ledger || ledger.entries.length === 0 ? (
                    <EmptyState title={ledger ? 'No point movements yet' : 'Not shown for your role'} />
                  ) : (
                    <Table head={['When', 'Type', 'Points', 'Status', 'Note', '']}>
                      {ledger.entries.slice(0, 50).map((e, i) => (
                        <tr key={e.id ?? i}>
                          <td className="px-5 py-2">{fmtDate(e.at ?? e.createdAt ?? null)}</td>
                          <td className="px-5 py-2">{e.type ?? e.kind ?? '—'}</td>
                          <td className="num px-5 py-2">{fmt(e.points)}</td>
                          <td className="px-5 py-2">
                            {e.status ? (
                              <Badge tone={LEDGER_TONE[e.status as keyof typeof LEDGER_TONE] ?? 'neutral'}>
                                {e.status.replace('_', ' ')}
                              </Badge>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-5 py-2 text-fg-2">
                            {e.status === 'on_hold'
                              ? `Member sees: ${e.note ?? ''}`
                              : (e.label ?? e.remarks ?? e.name ?? '')}
                          </td>
                          <td className="px-5 py-2">
                            {e.status === 'on_hold' ? (
                              <Link href="/points" className="text-[12px] text-accent hover:underline">
                                Release
                              </Link>
                            ) : canHold &&
                              e.id &&
                              e.points > 0 &&
                              (e.source === 'survey' || e.source === 'reward') &&
                              (e.status === 'cleared' || e.status === 'pending') ? (
                              <HoldEntry member={id} source={e.source} entry={e.id} />
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </Table>
                  )}
                </Card>
                <Card>
                  <CardHeader
                    title="Segment changes"
                    action={
                      m.segmentChanges.length ? (
                        <DownloadMenu
                          screen="member"
                          title={`Segment changes · ${m.name}`}
                          subtitle={`Member ${id}`}
                          columns={[
                            { key: 'at', label: 'When', type: 'date' },
                            { key: 'from', label: 'From' },
                            { key: 'to', label: 'To' },
                            { key: 'reason', label: 'Reason' },
                          ]}
                          rows={m.segmentChanges.map((c) => ({
                            at: c.at,
                            from: c.from,
                            to: c.to,
                            reason: c.reason,
                          }))}
                        />
                      ) : undefined
                    }
                  />
                  {m.segmentChanges.length === 0 ? (
                    <EmptyState title="No segment changes" />
                  ) : (
                    <Table head={['When', 'From', 'To', 'Reason']}>
                      {m.segmentChanges.map((c, i) => (
                        <tr key={i}>
                          <td className="px-5 py-2">{fmtDate(c.at)}</td>
                          <td className="px-5 py-2">{c.from}</td>
                          <td className="px-5 py-2">{c.to}</td>
                          <td className="px-5 py-2 text-fg-2">{c.reason}</td>
                        </tr>
                      ))}
                    </Table>
                  )}
                </Card>
              </div>
              <div className="grid content-start gap-4">
                {tn ? (
                  <TagsNotes
                    member={m.id}
                    tags={tn.tags}
                    notes={tn.notes}
                    known={known.tags.map((t) => t.tag)}
                    canEdit={!!me?.permissions.includes('members.edit')}
                  />
                ) : null}
                {m.canEdit ? (
                  <EditDetails
                    member={m.id}
                    fullName={m.fullName}
                    gender={m.gender}
                    timezone={m.timezone}
                    canEditContact={Boolean(m.canEditContact)}
                    contactOffered={Boolean(m.contactEditOffered)}
                    open={sp.edit === '1'}
                    ticketNo={(sp.ticket ?? '').slice(0, 40)}
                  />
                ) : null}
                <MemberActions
                  member={{
                    id: m.id,
                    status: m.status,
                    segment: m.segment,
                    category: m.category,
                    emailVerified: m.emailVerified,
                    phoneVerified: m.phoneVerified,
                  }}
                  canUnmask={m.canUnmask}
                />
                <MemberAccess
                  member={m.id}
                  segment={m.segment}
                  brand={(await currentBrand()) ?? ''}
                  canResendEmail={Boolean(m.canResendEmail)}
                  canLoginAs={Boolean(m.canLoginAs)}
                />
                <PointsQuality
                  member={m.id}
                  score={m.qualityScore ?? null}
                  suggested={(await madpQualityNumbers()).ruleDeltas}
                />
                <SocialFollowsCard items={social?.items ?? null} note={socialNote} />
                <RatingsCard items={ratings?.items ?? null} note={ratingNote} />
              </div>
            </div>
          </>
        )}
      </>
    );
  });
}

/** The member's social follow requests on this panel (Social follows screen), newest first. */
function SocialFollowsCard({ items, note }: { items: SocialFollowItem[] | null; note: string | null }) {
  if (!items && !note) return null;
  const verified = (items ?? []).filter((x) => x.status === 'approved');
  return (
    <Card>
      <CardHeader
        title="Social follows"
        hint={
          items
            ? verified.length
              ? `Verified on ${verified.map((x) => x.platform).join(', ')}`
              : 'No verified follow yet'
            : undefined
        }
        action={
          <Link className="text-[12.5px] text-accent hover:underline" href="/social-follows?status=all">
            Open the queue
          </Link>
        }
      />
      {note ? (
        <p className="px-5 pb-4 text-[12.5px] text-fg-3">{note}</p>
      ) : items && items.length ? (
        <ul className="flex flex-col gap-1.5 px-5 pb-4 text-[12.5px]">
          {items.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center gap-2">
              <span className="capitalize">{x.platform}</span>
              <span className="truncate font-mono text-fg-2" style={{ maxWidth: '10rem' }}>
                {x.handle}
              </span>
              <Badge tone={x.status === 'approved' ? 'teal' : x.status === 'rejected' ? 'danger' : 'accent'}>
                {x.status === 'pending' ? 'waiting' : x.status}
              </Badge>
              <span className="text-fg-3">
                +{x.points} · {fmtDate(x.decidedAt ?? x.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 pb-4 text-[12.5px] text-fg-3">This member has not sent a social follow.</p>
      )}
    </Card>
  );
}

/** The member's ratings of this panel (Ratings screen), newest first. */
function RatingsCard({ items, note }: { items: RatingItem[] | null; note: string | null }) {
  if (!items && !note) return null;
  const live = (items ?? []).filter((x) => x.status === 'approved').length;
  return (
    <Card>
      <CardHeader
        title="Ratings"
        hint={items ? (live ? `${live} on the site` : 'None on the site') : undefined}
        action={
          <Link className="text-[12.5px] text-accent hover:underline" href="/ratings?status=all">
            Open Ratings
          </Link>
        }
      />
      {note ? (
        <p className="px-5 pb-4 text-[12.5px] text-fg-3">{note}</p>
      ) : items && items.length ? (
        <ul className="flex flex-col gap-2 px-5 pb-4 text-[12.5px]">
          {items.map((x) => (
            <li key={x.id} className="flex flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-2">
                <Stars n={x.rating} />
                <Badge
                  tone={x.status === 'approved' ? 'teal' : x.status === 'rejected' ? 'danger' : 'accent'}
                >
                  {x.status === 'pending' ? 'waiting' : x.status === 'approved' ? 'on the site' : x.status}
                </Badge>
                <Link className="text-fg-3 hover:text-accent" href={`/ratings?status=all&id=${x.id}`}>
                  {fmtDate(x.decidedAt ?? x.createdAt)}
                </Link>
              </span>
              <span className="line-clamp-2 text-fg-2">{x.message}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 pb-4 text-[12.5px] text-fg-3">This member has not rated the panel.</p>
      )}
    </Card>
  );
}

function MemberTabs({ id, current }: { id: string; current: string }) {
  const tabs = [
    ['overview', 'Overview & actions'],
    ['engagement', 'Surveys, points & engagement'],
  ] as const;
  return (
    <nav
      aria-label="Member sections"
      className="mb-4 inline-flex gap-1 rounded-xl bg-surface-2 p-1 text-[13px]"
    >
      {tabs.map(([k, label]) => (
        <Link
          key={k}
          href={k === 'overview' ? `/members/${id}` : `/members/${id}?tab=${k}`}
          aria-current={current === k ? 'page' : undefined}
          className={`rounded-lg px-3.5 py-1.5 font-semibold transition ${current === k ? 'bg-surface text-fg shadow-soft' : 'text-fg-2 hover:text-fg'}`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

async function engagementTab(id: string, page: number) {
  const q = encodeURIComponent(id);
  const [e, r, me] = await Promise.all([
    api<Engagement>(`/panel/members/${q}/engagement`).catch((err) => {
      if (err instanceof ApiError && err.status === 404) return null;
      throw err;
    }),
    api<Responses>(`/panel/members/${q}/responses?page=${Math.max(1, page)}`).catch(() => null),
    api<{ permissions: string[] }>('/auth/me'),
  ]);
  if (!e)
    return (
      <Card>
        <EmptyState title="Not available yet">
          This panel does not have the member engagement routes yet. They arrive with the next panel backend
          update.
        </EmptyState>
      </Card>
    );
  const copy = e.source === 'madp_copy';
  return (
    <>
      {copy ? (
        <p className="mb-3 rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-fg-2">
          This panel doesn&apos;t serve this screen, so it shows MADP&apos;s synced copy: surveys, points and
          activity days. An activity day is a day the member joined, took part in a survey, or earned or spent
          points; the panel doesn&apos;t send plain log-ins. Alert settings, referrals and payout methods
          aren&apos;t synced, so they are empty and read-only here.
        </p>
      ) : null}
      <MemberEngagement
        e={e}
        r={r}
        brand={(await currentBrand()) ?? ''}
        member={id}
        canEdit={!copy && me.permissions.includes('members.edit')}
        path={`/members/${id}`}
      />
    </>
  );
}
