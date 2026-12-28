import type { Metadata } from 'next';
import Link from 'next/link';
import { AlarmClock, ArrowRight, ClipboardCheck, Hourglass, Link2Off } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  TEEN_REGISTRATION_STATUSES,
  type GuardianReminderView,
  type TeenRegistrationStatus,
} from '@madp/contracts';
import { api } from '@/lib/api';
import { withPanel } from '@/lib/panel';
import { Card, CardHeader, EmptyState, PageHeader, Pager, btn, fmt, input } from '@/components/ui';
import { PAGE_SIZES, readPaging, slicePage } from '@/lib/paging';
import { DownloadMenu } from '@/components/files';
import { RegistrationBoard, type Registration } from './registration-board';
import { LABEL } from './labels';
import { GuardianReminders } from './guardian-reminders';

export const metadata: Metadata = { title: 'Teen registrations' };

/** The main path a registration walks, in order. Manual review is a side step; the last three are where it ends. */
const FLOW: TeenRegistrationStatus[] = [
  'initial_registration',
  'pending_guardian_approval',
  'guardian_approved',
  'pending_onboarding',
  'pending_consent',
  'pending_password',
  'active',
];
const ENDS: TeenRegistrationStatus[] = ['manual_review', 'expired', 'rejected', 'cancelled'];

interface Todo {
  manualReview: number;
  expiringSoon: number;
  stuck: number;
  expired: number;
  stuckDays: number;
  expiringHours: number;
}

function TodoCard({
  href,
  icon,
  title,
  n,
  hint,
  tone,
}: {
  href: string;
  icon: ReactNode;
  title: string;
  n: number;
  hint: string;
  tone: 'warn' | 'danger' | 'accent' | 'neutral';
}) {
  const on = n > 0;
  const color = !on
    ? 'text-fg-3 bg-surface-2'
    : tone === 'warn'
      ? 'text-warn bg-warn-soft'
      : tone === 'danger'
        ? 'text-danger bg-[color-mix(in_oklab,var(--danger)_12%,transparent)]'
        : 'text-accent bg-accent-soft';
  return (
    <Link
      href={href}
      className={`rise group flex items-center gap-3 rounded-2xl border bg-surface px-4 py-3 shadow-soft transition hover:-translate-y-0.5 hover:shadow-md ${on ? 'border-border' : 'border-border/60 opacity-80'}`}
    >
      <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${color}`}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-semibold">{title}</span>
        <span className="block text-[11.5px] leading-snug text-fg-3">{hint}</span>
      </span>
      <span className={`num text-[24px] font-semibold ${on ? color.split(' ')[0] : 'text-fg-3'}`}>
        {fmt(n)}
      </span>
      <ArrowRight className="size-4 text-fg-3 transition group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}

export default async function TeenRegistrationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const status = (TEEN_REGISTRATION_STATUSES as readonly string[]).includes(sp.status ?? '')
    ? (sp.status as TeenRegistrationStatus)
    : undefined;
  const qs = new URLSearchParams();
  if (status) qs.set('status', status);
  for (const k of ['expiring', 'stuckDays', 'birthYear', 'q'] as const) if (sp[k]) qs.set(k, sp[k]!);
  const filtered = qs.size > 0;
  const title = sp.expiring
    ? `Guardian link ends within ${sp.expiring} h`
    : sp.stuckDays
      ? `No change for ${sp.stuckDays}+ days`
      : status
        ? LABEL[status]
        : 'Open registrations';
  return (
    <>
      <PageHeader
        eyebrow="Teen Panel"
        title="Teen registrations"
        description="Start with the to-do box: it shows what needs a person today. Click a teen to see the whole timeline. Every action asks for a reason and goes in the audit log. Guardian reminders can run by themselves (rules, a second admin's approval and Sending control); the panel's own Remind and Renew e-mail a fresh link while its console e-mail switch is on."
        actions={
          <Link className={btn.secondary} href="/teens">
            Turning 18
          </Link>
        }
      />
      {await withPanel(async () => {
        const r = await api<{
          counts: Record<TeenRegistrationStatus, number>;
          todo?: Todo;
          items: Registration[];
          canReview?: boolean;
          canOpenMember?: boolean;
          canUnmask?: boolean;
          canChangeGuardianEmail?: boolean;
          guardianEmailOffered?: boolean;
        }>(`/panel/teens/registrations${qs.size ? `?${qs}` : ''}`);
        // the guardian reminder card; a MADP without it (older API) just leaves the card out
        const guardian = await api<GuardianReminderView>('/panel/guardian-reminders').catch(() => null);
        const c = (k: TeenRegistrationStatus) => r.counts[k] ?? 0;
        const paging = readPaging(sp);
        const pg = slicePage(r.items, paging.page, paging.size);
        const todo = r.todo;
        // share that went on from each step: everyone at a later step (or active), out of everyone at it or later
        const atOrAfter = (i: number) => FLOW.slice(i).reduce((s, k) => s + c(k), 0);
        return (
          <div className="grid gap-4">
            <Card>
              <CardHeader
                title="To do today"
                hint="What needs a person now. Click a box to see those registrations."
              />
              <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2 xl:grid-cols-4">
                <TodoCard
                  href="/teens/registrations?status=manual_review"
                  icon={<ClipboardCheck className="size-5" aria-hidden />}
                  title="Manual review"
                  n={todo?.manualReview ?? c('manual_review')}
                  hint="Approve or reject after checking the guardian"
                  tone="warn"
                />
                <TodoCard
                  href={`/teens/registrations?expiring=${todo?.expiringHours ?? 48}`}
                  icon={<AlarmClock className="size-5" aria-hidden />}
                  title="Links ending soon"
                  n={todo?.expiringSoon ?? 0}
                  hint={`Guardian link ends within ${todo?.expiringHours ?? 48} h: remind the guardian`}
                  tone="danger"
                />
                <TodoCard
                  href={`/teens/registrations?stuckDays=${todo?.stuckDays ?? 3}`}
                  icon={<Hourglass className="size-5" aria-hidden />}
                  title="Stuck"
                  n={todo?.stuck ?? 0}
                  hint={`No change for ${todo?.stuckDays ?? 3}+ days`}
                  tone="accent"
                />
                <TodoCard
                  href="/teens/registrations?status=expired"
                  icon={<Link2Off className="size-5" aria-hidden />}
                  title="Expired links"
                  n={todo?.expired ?? c('expired')}
                  hint="Renew if the family still wants to join"
                  tone="neutral"
                />
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Pipeline"
                hint="Each step with how many are there now, and the share that went on to a later step."
              />
              <div className="overflow-x-auto px-5 pb-4">
                <ol className="flex min-w-[58rem] items-stretch gap-1">
                  {FLOW.map((k, i) => {
                    const here = c(k);
                    const base = atOrAfter(i);
                    const pct =
                      i < FLOW.length - 1 && base > 0 ? Math.round(((base - here) / base) * 100) : null;
                    return (
                      <li key={k} className="flex min-w-0 flex-1 items-stretch gap-1">
                        <Link
                          href={`/teens/registrations?status=${k}`}
                          aria-current={status === k ? 'page' : undefined}
                          className={`block min-w-0 flex-1 rounded-xl border px-3 py-2.5 transition hover:border-accent/60 ${status === k ? 'border-accent bg-accent-soft' : k === 'active' ? 'border-teal/40 bg-[color-mix(in_oklab,var(--teal)_8%,var(--surface))]' : 'border-border bg-surface'}`}
                        >
                          <span className="block text-[11.5px] text-fg-3">{LABEL[k]}</span>
                          <span className="num block text-[20px] font-semibold">{fmt(here)}</span>
                          {pct !== null ? (
                            <span className="mt-1 block">
                              <span className="block h-1.5 overflow-hidden rounded-full bg-surface-2">
                                <span
                                  className="block h-full rounded-full bg-accent"
                                  style={{ width: `${pct}%` }}
                                />
                              </span>
                              <span className="text-[10.5px] text-fg-3">{pct}% went on</span>
                            </span>
                          ) : null}
                        </Link>
                        {i < FLOW.length - 1 ? (
                          <ArrowRight className="size-4 shrink-0 self-center text-fg-3" aria-hidden />
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
                <div className="mt-3 flex flex-wrap gap-2 text-[12px]">
                  {ENDS.map((k) => (
                    <Link
                      key={k}
                      href={`/teens/registrations?status=${k}`}
                      className={`rounded-full border px-3 py-1 ${status === k ? 'border-accent bg-accent text-white' : 'border-border bg-surface text-fg-2 hover:border-accent/50'}`}
                    >
                      {LABEL[k]}{' '}
                      <span
                        className={`num ml-1 font-semibold ${k === 'manual_review' && c(k) && status !== k ? 'text-warn' : ''}`}
                      >
                        {fmt(c(k))}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            </Card>

            {guardian ? (
              <GuardianReminders
                view={guardian}
                waiting={c('pending_guardian_approval') + c('pending_onboarding') + c('pending_consent')}
              />
            ) : null}

            <Card>
              <form className="flex flex-wrap items-end gap-3 px-5 py-4 text-[13px]" method="get">
                {status ? <input type="hidden" name="status" value={status} /> : null}
                <label className="min-w-64 grow basis-64">
                  <span className="sr-only">Search</span>
                  <input
                    name="q"
                    defaultValue={sp.q}
                    className={`${input} w-full`}
                    placeholder="Search reference, guardian e-mail or teen's first name"
                  />
                </label>
                <label className="w-44">
                  <select
                    name="expiring"
                    defaultValue={sp.expiring ?? ''}
                    className={input}
                    aria-label="Link ends"
                  >
                    <option value="">Link ends: any time</option>
                    <option value="24">within 24 h</option>
                    <option value="48">within 48 h</option>
                    <option value="72">within 3 days</option>
                  </select>
                </label>
                <label className="w-40">
                  <select
                    name="stuckDays"
                    defaultValue={sp.stuckDays ?? ''}
                    className={input}
                    aria-label="Waiting"
                  >
                    <option value="">Waiting: any</option>
                    <option value="3">3+ days</option>
                    <option value="7">7+ days</option>
                    <option value="14">14+ days</option>
                  </select>
                </label>
                <label className="w-32">
                  <input
                    name="birthYear"
                    type="number"
                    min={1990}
                    max={2100}
                    defaultValue={sp.birthYear}
                    className={input}
                    placeholder="Birth year"
                    aria-label="Birth year"
                  />
                </label>
                <button className={btn.primary}>Search</button>
                {filtered ? (
                  <Link href="/teens/registrations" className={btn.ghost}>
                    Clear
                  </Link>
                ) : null}
              </form>
            </Card>

            <Card>
              <CardHeader
                title={`${title} · ${fmt(r.items.length)}`}
                hint={
                  r.items.length >= 200
                    ? 'Showing the 200 most recent. Narrow it down with the filters.'
                    : 'Click a teen for the timeline. Tick rows for bulk actions.'
                }
                action={
                  <DownloadMenu
                    screen="teen_registrations"
                    title="Teen registrations"
                    subtitle={`Showing: ${title}`}
                    columns={[
                      { key: 'reference', label: 'Reference' },
                      { key: 'teen', label: 'Teen' },
                      { key: 'born', label: 'Born', type: 'number' },
                      { key: 'status', label: 'Status' },
                      { key: 'days', label: 'Days in step', type: 'number' },
                      { key: 'relation', label: 'Guardian' },
                      { key: 'email', label: 'Guardian e-mail' },
                      { key: 'expires', label: 'Link ends', type: 'date' },
                      { key: 'note', label: 'Last note' },
                      { key: 'by', label: 'By' },
                      { key: 'updated', label: 'Last change', type: 'date' },
                    ]}
                    rows={r.items.map((x) => ({
                      reference: x.reference,
                      teen: x.teen,
                      born: x.birthYear,
                      status: LABEL[x.status] ?? x.status,
                      days: x.daysWaiting ?? null,
                      relation: x.guardian.relation,
                      email: x.guardian.email,
                      expires: x.expiresAt,
                      note: x.lastNote,
                      by: x.lastBy,
                      updated: x.updatedAt,
                    }))}
                  />
                }
              />
              {r.items.length === 0 ? (
                <EmptyState title={filtered ? 'Nothing matches' : 'Nothing open'}>
                  {filtered
                    ? 'Try another filter, or clear them.'
                    : 'Every registration is active, rejected or cancelled.'}
                </EmptyState>
              ) : (
                <RegistrationBoard
                  key={`${pg.page}-${paging.size}`}
                  items={pg.rows}
                  canReview={r.canReview ?? true}
                  canOpenMember={r.canOpenMember ?? false}
                  canUnmask={r.canUnmask ?? false}
                  canChangeGuardianEmail={r.canChangeGuardianEmail ?? false}
                  guardianEmailOffered={r.guardianEmailOffered ?? false}
                />
              )}
              <Pager
                total={pg.total}
                page={pg.page}
                size={paging.size}
                sizes={PAGE_SIZES}
                path="/teens/registrations"
                params={sp}
              />
            </Card>
          </div>
        );
      })}
    </>
  );
}
