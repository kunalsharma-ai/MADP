import { FEATURE_HELP } from '@/lib/feature-help';
import type { Metadata } from 'next';
import { api } from '@/lib/api';
import { ParentsStrip } from '@/components/parents-strip';
import { withPanel } from '@/lib/panel';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Stat,
  Table,
  fmt,
  fmtDate,
  pill,
  Pager,
} from '@/components/ui';
import { SentPreview } from '@/components/sent-preview';
import { wholeList } from '@/lib/paging';
import { ReasonAction } from '@/components/reason-action';
import { Columns3D, Donut3D } from '@/components/dashboard/charts-kit';
import { Graduate } from './graduate';
import { guardianLine, teenName } from '@/lib/teen-view';

export const metadata: Metadata = { title: 'Teen Panel' };

import { DownloadMenu } from '@/components/files';

interface Teen {
  id: string;
  name: string;
  birthYear: number | null;
  age: number | null;
  turns18: string | null;
  daysTo18: number | null;
  registration: { reference: string; status: string } | null;
  // relation is null on T2O when the guardian gave none
  guardian: { relation: string | null; email: string; firstName: string } | null;
  adultMove: {
    stage: string | null;
    since?: string | null;
    deadline?: string | null;
    notifiedAt?: string | null;
  } | null;
}

type View = 'turning' | 'waiting' | 'all';
// "Every teen" first and by default: a list that opens on "Turning 18 in 30 days" read as "no teens" (Kunal, 2 Dec 2026)
const VIEWS: { key: View; label: string; query: string }[] = [
  { key: 'all', label: 'Every teen', query: '' },
  { key: 'turning', label: 'Turning 18 in 30 days', query: '?turning18=30' },
  { key: 'waiting', label: 'Waiting to accept adult terms', query: '?stage=turning_adult' },
];

export default async function TeensPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; page?: string; size?: string }>;
}) {
  const sp = await searchParams;
  const v = sp.view;
  const view: View = v === 'waiting' || v === 'turning' ? v : 'all';
  const all = view === 'all';
  return (
    <>
      <PageHeader
        eyebrow="Teen Panel"
        title="Turning 18"
        description="Guardian consent ends at 18. Thirty days before, the teen and guardian get a notice (an e-mail switch, off until Kunal turns it on). On the birthday the account pauses until the member accepts adult terms in their own name. Answers and points stay, while the answers the parent gave and the guardian's details are deleted. Accounts not accepted within 60 days close: unspent points lapse and a delete request opens. Support can move a member now or close the account, each with a reason. Guardian details are masked."
        actions={
          <a className="text-[13px] text-accent" href="/teens/registrations">
            Registration pipeline
          </a>
        }
      />
      <nav className="mb-4 flex flex-wrap gap-1.5" aria-label="Teen lists">
        {VIEWS.map((x) => (
          <a
            key={x.key}
            href={x.key === 'all' ? '/teens' : `/teens?view=${x.key}`}
            aria-current={x.key === view ? 'page' : undefined}
            className={pill(x.key === view)}
          >
            {x.label}
          </a>
        ))}
      </nav>
      <ParentsStrip />
      {await withPanel(async (brand) => {
        const r = await api<{
          total: number;
          due: number;
          items: Teen[];
          everyTeen?: number | null;
          source?: 'madp_copy';
        }>(`/panel/teens${VIEWS.find((x) => x.key === view)!.query}`);
        const copy = r.source === 'madp_copy';
        const ages = [...new Set(r.items.map((t) => t.age).filter((a): a is number => a !== null))]
          .sort((a, b) => a - b)
          .map((a) => ({ label: `${a} yrs`, value: r.items.filter((t) => t.age === a).length }));
        const stages = [...new Set(r.items.map((t) => t.adultMove?.stage ?? 'Not started'))].map((k) => ({
          label: k.replaceAll('_', ' '),
          value: r.items.filter((t) => (t.adultMove?.stage ?? 'Not started') === k).length,
        }));
        const list = wholeList(r.items, sp);
        return (
          <div className="grid gap-4">
            {copy ? (
              <p className="rounded-xl border border-border bg-accent-soft px-4 py-3 text-[13px] text-fg-2">
                From MADP&apos;s synced copy of this panel: the panel&apos;s own Teen list doesn&apos;t
                include these members. Registration, guardian and adult-terms details are not synced, so they
                show as a dash and the actions are hidden. Open a teen on Members for their profile answers.
              </p>
            ) : null}
            <div className="grid gap-3 grid-cols-2 md:grid-cols-3">
              {!all ? (
                <Stat
                  label="Every teen"
                  value={r.everyTeen == null ? '—' : fmt(r.everyTeen)}
                  hint="All teens on this panel"
                />
              ) : null}
              <Stat label={VIEWS.find((x) => x.key === view)!.label} value={fmt(r.total)} />
              <Stat
                label="Already 18"
                value={fmt(r.due)}
                tone="accent"
                hint={all ? undefined : 'Paused until they accept the adult terms'}
              />
            </div>
            {r.items.length ? (
              <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
                <Card>
                  <CardHeader title="Teens by age" hint="Teens on this list, by age today." />
                  <div className="px-3 py-3">
                    <Columns3D label="Teens by age" rows={ages} height={220} />
                  </div>
                </Card>
                <Card>
                  <CardHeader
                    title="Move to adult terms"
                    info={FEATURE_HELP.adultTerms}
                    hint="Where each teen on this list is in the move."
                  />
                  <div className="px-5 py-4">
                    <Donut3D label="Teens by adult-terms step" rows={stages} centre="teens" />
                  </div>
                </Card>
              </div>
            ) : null}
            <Card>
              <CardHeader
                title="Teens"
                action={
                  <DownloadMenu
                    table="teens"
                    screen="teens"
                    title="Teens"
                    subtitle={`Showing: ${VIEWS.find((v) => v.key === view)?.label ?? 'All teens'}`}
                    columns={[
                      { key: 'name', label: 'Teen' },
                      { key: 'born', label: 'Born', type: 'number' },
                      { key: 'age', label: 'Age', type: 'number' },
                      { key: 'turns18', label: '18th birthday', type: 'date' },
                      { key: 'days', label: 'Days to 18', type: 'number' },
                      { key: 'stage', label: 'Adult terms' },
                      { key: 'deadline', label: 'Deadline', type: 'date' },
                      { key: 'ref', label: 'Registration' },
                      { key: 'regStatus', label: 'Registration status' },
                      { key: 'guardian', label: 'Guardian' },
                      { key: 'relation', label: 'Relation' },
                      { key: 'gEmail', label: 'Guardian e-mail' },
                    ]}
                    rows={r.items.map((t) => ({
                      name: teenName(t.name),
                      born: t.birthYear,
                      age: t.age,
                      turns18: t.turns18,
                      days: t.daysTo18,
                      stage: t.adultMove?.stage?.replaceAll('_', ' ') ?? '',
                      deadline: t.adultMove?.deadline ?? null,
                      ref: t.registration?.reference ?? '',
                      regStatus: t.registration?.status ?? '',
                      guardian: t.guardian?.firstName ?? '',
                      relation: t.guardian?.relation ?? '',
                      gEmail: t.guardian?.email ?? '',
                    }))}
                  />
                }
              />
              {r.items.length === 0 ? (
                <EmptyState title="No one to show" />
              ) : (
                <Table
                  name="teens"
                  total={list.total}
                  graphs="none"
                  head={[
                    'Teen',
                    'Age',
                    '18th birthday',
                    'Adult terms',
                    'Registration',
                    'Guardian',
                    'Mails & surveys',
                    '',
                  ]}
                >
                  {list.rows.map((t) => (
                    <tr key={t.id}>
                      <td className="px-5 py-2.5 font-medium">
                        {teenName(t.name)}
                        <p className="text-[11px] text-fg-3">born {t.birthYear ?? '—'}</p>
                      </td>
                      <td className="num px-5 py-2.5">{t.age ?? '—'}</td>
                      <td className="px-5 py-2.5 text-[12px]">
                        {fmtDate(t.turns18)}{' '}
                        {t.daysTo18 !== null && t.daysTo18 <= 0 ? (
                          <Badge tone="accent">18 now</Badge>
                        ) : t.daysTo18 !== null ? (
                          <span className="text-fg-3">in {t.daysTo18} days</span>
                        ) : null}
                      </td>
                      <td className="px-5 py-2.5 text-[12px]">
                        {t.adultMove?.stage === 'turning_adult' ? (
                          <>
                            <Badge tone="warn">Waiting</Badge>
                            <p className="text-[11px] text-fg-3">
                              closes {fmtDate(t.adultMove.deadline ?? null)}
                            </p>
                          </>
                        ) : t.adultMove?.stage ? (
                          <Badge>{t.adultMove.stage}</Badge>
                        ) : t.adultMove?.notifiedAt ? (
                          <span className="text-fg-3">notice sent {fmtDate(t.adultMove.notifiedAt)}</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-5 py-2.5 text-[12px]">
                        {t.registration ? `${t.registration.reference} · ${t.registration.status}` : '—'}
                      </td>
                      <td className="px-5 py-2.5 text-[12px]">{guardianLine(t.guardian)}</td>
                      <td className="px-5 py-2.5">
                        <SentPreview target={{ member: t.id, panel: brand }} name={teenName(t.name)} />
                      </td>
                      <td className="px-5 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {copy ? null : t.age !== null && t.age >= 18 ? <Graduate id={t.id} /> : null}
                          {!copy && t.adultMove?.stage === 'turning_adult' ? (
                            <ReasonAction
                              op={{ op: 'teen-close', id: t.id }}
                              label="Close account"
                              done="Account closed; a delete request is open"
                              danger
                            />
                          ) : null}
                          {copy ? (
                            <a
                              className="text-[12px] text-accent"
                              href={`/members/${encodeURIComponent(t.id)}`}
                            >
                              Open member
                            </a>
                          ) : (
                            <ReasonAction
                              op={{ op: 'teen-revoke', id: t.id }}
                              label="Stop guardian links"
                              done="Guardian links stopped"
                              danger
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
              {list.pager ? <Pager {...list.pager} path="/teens" params={{ view: sp.view }} /> : null}
            </Card>
          </div>
        );
      })}
    </>
  );
}
