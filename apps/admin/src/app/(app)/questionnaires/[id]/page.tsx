import type { Metadata } from 'next';
import Link from 'next/link';
import type { SessionUser } from '@madp/contracts';
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  FileCheck2,
  Minus,
  Plus,
  Send,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { api } from '@/lib/api';
import { withPanel } from '@/lib/panel';
import { DataModeBadge, PageHeader, fmtDate } from '@/components/ui';
import { cn } from '@/lib/cn';
import { STATUS_LABEL, type DraftDetail } from '../shared';
import { StepGuide } from '../studio-home';
import { Builder, TryAsMember } from './builder';
import { ReviewActions } from './review-actions';

export const metadata: Metadata = { title: 'Questionnaire draft' };

const KIND: Record<string, string> = { question: 'Question', options: 'Answers', profile_pages: 'Pages' };

export default async function DraftPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withPanel(async (brand) => {
    const [d, me] = await Promise.all([
      api<DraftDetail>(`/questionnaires/drafts/${encodeURIComponent(id)}`),
      api<SessionUser>('/auth/me'),
    ]);
    const perms = me.brandPermissions[brand] ?? [];
    const canEdit = perms.includes('qb.edit');
    const canPublish = perms.includes('qb.publish');
    const own = d.createdBy === me.id || d.submittedBy === me.id;
    const errors = d.problems.filter((p) => p.level === 'error');
    const editing = d.status === 'draft' && canEdit;
    const step = d.status === 'draft' || d.status === 'rejected' ? 2 : d.status === 'applied' ? 3 : 3;
    const label = (q: string) => d.base.questions[q]?.label ?? q;
    const before = new Set(d.base.pages.flatMap((p) => p.questions));
    const after = new Set(d.spec.pages.flatMap((p) => p.questions));
    const added = [...after].filter((q) => !before.has(q));
    const removed = [...before].filter((q) => !after.has(q));
    // 7. The approval tracker: each stage with who and when.
    const stages = [
      { icon: Circle, title: 'Draft started', at: d.createdAt, done: true },
      { icon: Send, title: 'Sent for approval', at: d.submittedAt, done: !!d.submittedAt },
      {
        icon: ShieldCheck,
        title: d.status === 'rejected' ? 'Sent back' : 'Approved by a second admin',
        at: d.reviewedAt,
        done: !!d.reviewedAt,
        bad: d.status === 'rejected',
        note: d.reviewNote,
      },
      { icon: Upload, title: 'Sent to the panel', at: d.appliedAt, done: !!d.appliedAt },
    ];
    return (
      <>
        <Link
          href="/questionnaires"
          className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-fg-2 hover:text-accent"
        >
          <ArrowLeft className="size-4" aria-hidden /> All profiles and drafts
        </Link>
        <PageHeader
          eyebrow={`Questionnaire builder · ${brand.toUpperCase()} · ${d.category}`}
          title={d.name.charAt(0).toUpperCase() + d.name.slice(1)}
          description={
            d.note ??
            'Move questions, add pages and set when each question shows. Changes save by themselves.'
          }
          actions={<DataModeBadge mode={d.dataMode} />}
        />
        <div className="mb-5">
          <StepGuide at={step as 2 | 3} />
        </div>

        <div className="grid items-start gap-5">
          {/* Approval tracker and the one-click review */}
          <section className="rise grid gap-4 rounded-2xl border border-border/80 bg-surface p-4 shadow-soft lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div>
              <p className="mb-3 flex items-center gap-2 text-[14px] font-semibold text-fg">
                <FileCheck2 className="size-4 text-accent" aria-hidden /> {STATUS_LABEL[d.status]}
              </p>
              <ol className="grid gap-0">
                {stages.map((s, i) => (
                  <li key={s.title} className="relative flex gap-3 pb-4 last:pb-0">
                    {i < stages.length - 1 ? (
                      <span
                        className={cn(
                          'absolute left-[15px] top-8 h-[calc(100%-24px)] w-0.5',
                          s.done ? 'bg-teal/50' : 'bg-border',
                        )}
                        aria-hidden
                      />
                    ) : null}
                    <span
                      className={cn(
                        'grid size-8 shrink-0 place-items-center rounded-full',
                        s.bad
                          ? 'bg-danger-soft text-danger'
                          : s.done
                            ? 'bg-gradient-to-br from-[#34d399] to-[#059669] text-white shadow-lift'
                            : 'bg-surface-2 text-fg-3',
                      )}
                    >
                      {s.done && !s.bad ? (
                        <CheckCircle2 className="size-4" aria-hidden />
                      ) : (
                        <s.icon className="size-4" aria-hidden />
                      )}
                    </span>
                    <span className="text-[13px]">
                      <span className={cn('block font-semibold', s.done ? 'text-fg' : 'text-fg-3')}>
                        {s.title}
                      </span>
                      <span className="text-[12px] text-fg-3">{s.at ? fmtDate(s.at) : 'Not yet'}</span>
                      {s.note ? (
                        <span className="mt-0.5 block text-[12px] italic text-fg-2">“{s.note}”</span>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="grid content-start gap-3 rounded-2xl bg-surface-2/60 p-4">
              <p className="text-[13px] font-semibold text-fg">
                {d.writes.length} change{d.writes.length === 1 ? '' : 's'} for the panel
                {errors.length ? <span className="text-danger"> · {errors.length} to fix first</span> : null}
              </p>
              {added.length || removed.length ? (
                <ul className="flex flex-wrap gap-1.5 text-[12px]">
                  {added.map((q) => (
                    <li
                      key={q}
                      className="inline-flex items-center gap-1 rounded-full bg-teal-soft px-2 py-0.5 font-semibold text-teal"
                    >
                      <Plus className="size-3" aria-hidden /> {label(q)}
                    </li>
                  ))}
                  {removed.map((q) => (
                    <li
                      key={q}
                      className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 font-semibold text-danger line-through"
                    >
                      <Minus className="size-3" aria-hidden /> {label(q)}
                    </li>
                  ))}
                </ul>
              ) : null}
              {d.writes.length ? (
                <details className="text-[12px] text-fg-2" open={d.status === 'review'}>
                  <summary className="cursor-pointer font-semibold text-accent">
                    Every write, in order
                  </summary>
                  <ul className="mt-1 grid gap-0.5">
                    {d.writes.map((w, i) => (
                      <li key={i}>
                        <b>{KIND[w.kind] ?? w.kind}:</b> <span className="font-mono">{w.summary}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : (
                <p className="text-[12px] text-fg-3">No changes yet.</p>
              )}
              {d.applyResult ? (
                <ul className="grid gap-1 text-[12px]">
                  {d.applyResult.steps.map((s, i) => (
                    <li key={i} className={s.ok ? 'text-teal' : 'text-danger'}>
                      {s.ok ? 'Written' : 'Failed'}: {KIND[s.kind] ?? s.kind} {s.target}
                      {s.error ? ` (${s.error})` : ''}
                    </li>
                  ))}
                  {d.applyResult.panelVersion ? (
                    <li className="text-fg-2">
                      The panel opened question bank version {d.applyResult.panelVersion}.{' '}
                      <Link
                        href="/question-bank?tab=versions"
                        className="font-semibold text-accent hover:underline"
                      >
                        Publish it
                      </Link>{' '}
                      (a second admin).
                    </li>
                  ) : d.applyResult.versionError ? (
                    <li className="text-warn">
                      Written, but the panel version was not opened: {d.applyResult.versionError}
                    </li>
                  ) : null}
                </ul>
              ) : null}
              <ReviewActions
                id={d.id}
                status={d.status}
                canEdit={canEdit}
                canPublish={canPublish}
                own={own}
                errors={errors.length}
                changes={d.writes.length}
              />
            </div>
          </section>

          {editing ? (
            <Builder draft={d} />
          ) : (
            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
              <section className="rise grid gap-3 rounded-2xl border border-border/80 bg-surface p-4 shadow-soft">
                <p className="text-[14px] font-semibold text-fg">Pages, as this draft leaves them</p>
                <p className="-mt-2 text-[12px] text-fg-3">Locked once sent for approval.</p>
                {d.spec.pages.map((p, i) => (
                  <div key={i} className="rounded-xl border border-border p-3">
                    <p className="text-[13px] font-semibold text-fg">
                      {i + 1}. {p.title}
                    </p>
                    <ul className="mt-1.5 flex flex-wrap gap-1.5">
                      {p.questions.map((q) => (
                        <li
                          key={q}
                          className={cn(
                            'rounded-full px-2.5 py-1 text-[12px]',
                            before.has(q) ? 'bg-surface-2 text-fg-2' : 'bg-teal-soft font-semibold text-teal',
                          )}
                        >
                          {label(q)}
                          {d.spec.rules[q]?.parent ? (
                            <span className="text-fg-3"> · after {label(d.spec.rules[q]!.parent!)}</span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </section>
              <aside className="xl:sticky xl:top-4">
                <TryAsMember draft={d} spec={d.spec} />
              </aside>
            </div>
          )}
        </div>
      </>
    );
  });
}
