import type { Metadata } from 'next';
import Link from 'next/link';
import { Bot, CheckCircle2, CircleSlash, UserRound } from 'lucide-react';
import { api } from '@/lib/api';
import { Badge, Card, CardHeader, PageHeader, btn, fmtDate } from '@/components/ui';
import { SubNav } from '../sub-nav';
import { STATUS_TONE, words } from '../shared';
import { DeskActions, DraftCard } from './desk-actions';
import { EditMemberButton } from './edit-member-button';

export const metadata: Metadata = { title: 'Support ticket' };

interface Msg {
  id: number;
  sender: 'member' | 'system' | 'agent' | 'note';
  agentName: string | null;
  body: string;
  templateKey: string | null;
  templateVariant: number | null;
  attachmentId: string | null;
  createdAt: string;
}
interface TraceStep {
  ruleId: string;
  priority: number;
  matched: boolean;
  failed?: { field: string; op: string; value: unknown; actual: unknown };
  error?: string;
}
interface Detail {
  ticket: {
    id: number;
    ticketNo: string;
    panel: string;
    panelName: string;
    sensitivePanel: boolean;
    dataMode: 'demo' | 'live';
    memberId: string;
    memberEmailMasked: string;
    memberFirstName: string | null;
    language: string;
    category: string;
    subCategory: string | null;
    intentCode: string | null;
    surveyRef: string | null;
    redemptionRef: string | null;
    status: string;
    automationMode: 'AUTO' | 'HUMAN';
    handoffReason: string | null;
    priority: number;
    matchedRuleId: string | null;
    notSolvedCount: number;
    reopenedCount: number;
    tags: string[];
    lastSnapshot: Record<string, unknown> | null;
    lastTrace: { intent: string; steps: TraceStep[] } | TraceStep[] | null;
    slaDueAt: string | null;
    slaBreachedAt: string | null;
    assignedName: string | null;
    lockedName: string | null;
    createdAt: string;
    anonymisedAt: string | null;
  };
  messages: Msg[];
  drafts: {
    id: string;
    subject: string;
    body: string;
    state: string;
    ruleId: string | null;
    templateKey: string | null;
    createdAt: string;
  }[];
  actions: {
    id: number;
    action: string;
    ref: string;
    value: number | null;
    success: boolean;
    response: unknown;
    createdAt: string;
  }[];
  feedback: { id: number; solved: boolean; createdAt: string }[];
  attachments: { id: string; name: string; mime: string; size: number }[];
  history: { id: number; ticketNo: string; intent: string | null; status: string; createdAt: string }[];
}

const SNAP_KEYS: [string, string][] = [
  ['account_status', 'Account'],
  ['fraud_flag', 'Fraud flag'],
  ['email_verified', 'E-mail verified'],
  ['points_balance', 'Points balance'],
  ['redeem_threshold', 'Redeem threshold'],
  ['country', 'Country'],
  ['is_hcp', 'Healthcare professional'],
];

function show(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

export default async function SupportTicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await api<Detail>(`/support/desk/tickets/${encodeURIComponent(id)}`);
  const t = d.ticket;
  const readyReplies = await api<{ id: string; title: string; body: string }[]>(
    `/support/desk/ready-replies?panel=${t.panel}`,
  );
  const intents = (
    await api<{ intents: { code: string; name: string }[] }>('/support/config/meta').catch(() => ({
      intents: [],
    }))
  ).intents;
  const trace = Array.isArray(t.lastTrace) ? t.lastTrace : (t.lastTrace?.steps ?? []);
  const snap = t.lastSnapshot ?? {};
  const pending = d.drafts.filter((x) => x.state === 'pending');
  return (
    <>
      <PageHeader
        eyebrow={`${t.panelName} · ${t.ticketNo}`}
        title={[t.category, t.subCategory].filter(Boolean).join(' › ')}
        description={`${t.memberFirstName ?? 'Member'} · ${t.memberEmailMasked} · member ${t.memberId} · opened ${fmtDate(t.createdAt)}`}
      />
      <SubNav />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {t.dataMode === 'demo' ? <Badge tone="demo">DEMO</Badge> : null}
        <Badge tone={STATUS_TONE[t.status] ?? 'neutral'}>{words(t.status)}</Badge>
        {t.automationMode === 'AUTO' ? (
          <Badge tone="teal">
            <Bot className="size-3" aria-hidden /> Automatic
          </Badge>
        ) : (
          <Badge tone="warn">
            <UserRound className="size-3" aria-hidden /> With a person
            {t.handoffReason ? ` · ${words(t.handoffReason)}` : ''}
          </Badge>
        )}
        <Badge tone={t.priority <= 2 ? 'danger' : 'neutral'}>Priority {t.priority}</Badge>
        {t.intentCode ? <Badge tone="accent">Intent {t.intentCode}</Badge> : null}
        {t.matchedRuleId ? <Badge>Rule {t.matchedRuleId}</Badge> : null}
        {t.sensitivePanel ? <Badge tone="danger">Special-category panel</Badge> : null}
        {t.lockedName ? <Badge tone="warn">Open by {t.lockedName}</Badge> : null}
        {t.slaDueAt ? (
          <Badge tone={t.slaBreachedAt ? 'danger' : 'neutral'}>Reply due {fmtDate(t.slaDueAt)}</Badge>
        ) : null}
        <span className="ml-auto" />
        {t.dataMode === 'live' ? (
          <EditMemberButton
            panel={t.panel}
            memberId={t.memberId}
            ticketNo={t.ticketNo}
            primary={t.intentCode === 'A2'}
          />
        ) : null}
        <Link href="/auto-support" className={btn.ghost}>
          Back to inbox
        </Link>
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="grid content-start gap-4 xl:col-span-2">
          {pending.map((dr) => (
            <DraftCard key={dr.id} draft={dr} />
          ))}
          <Card>
            <CardHeader
              title="Conversation"
              hint="Oldest first. Internal notes are shaded and never shown to the member. Contact details are masked."
            />
            <ol className="grid gap-3 px-5 py-4 text-[13px]">
              {d.messages.map((m) => (
                <li
                  key={m.id}
                  className={`rise rounded-xl border p-3 ${
                    m.sender === 'note'
                      ? 'border-warn/30 bg-warn-soft'
                      : m.sender === 'member'
                        ? 'mr-8 border-border bg-surface'
                        : m.sender === 'system'
                          ? 'ml-8 border-teal/30 bg-teal-soft'
                          : 'ml-8 border-accent/30 bg-accent-soft'
                  }`}
                >
                  <p className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px] text-fg-3">
                    <span className="font-semibold text-fg-2">
                      {m.sender === 'member'
                        ? (t.memberFirstName ?? 'Member')
                        : m.sender === 'system'
                          ? 'Automatic reply'
                          : m.sender === 'note'
                            ? `Note · ${m.agentName ?? 'Team'}`
                            : (m.agentName ?? 'Agent')}
                    </span>
                    · {fmtDate(m.createdAt)}
                    {m.templateKey ? (
                      <span className="rounded bg-surface px-1.5 py-px font-mono text-[10px]">
                        {m.templateKey}
                        {m.templateVariant ? ` v${m.templateVariant}` : ''}
                      </span>
                    ) : null}
                  </p>
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                  {m.attachmentId ? (
                    <a
                      className="mt-1 inline-block text-[12px] font-semibold text-accent hover:underline"
                      href={`/auto-support/${t.id}/attachment/${m.attachmentId}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      View screenshot
                    </a>
                  ) : null}
                </li>
              ))}
            </ol>
          </Card>
          <Card>
            <CardHeader
              title="Why the engine did this"
              hint="Each rule in order, and the first condition that was not true for this member."
            />
            {trace.length === 0 ? (
              <p className="px-5 py-4 text-[13px] text-fg-3">
                No rules ran yet (the ticket may have gone to a person first, or is waiting for the
                member&apos;s choice).
              </p>
            ) : (
              <ul className="grid gap-1.5 px-5 py-4 text-[12.5px]">
                {trace.map((s) => (
                  <li
                    key={s.ruleId}
                    className={`flex flex-wrap items-center gap-2 rounded-lg px-2 py-1 ${s.matched ? 'bg-teal-soft font-semibold' : ''}`}
                  >
                    {s.matched ? (
                      <CheckCircle2 className="size-4 text-teal" aria-hidden />
                    ) : (
                      <CircleSlash className="size-4 text-fg-3" aria-hidden />
                    )}
                    <span className="font-mono">{s.ruleId}</span>
                    {s.failed ? (
                      <span className="text-fg-3">
                        {s.failed.field} {s.failed.op} {show(s.failed.value)} — was {show(s.failed.actual)}
                      </span>
                    ) : null}
                    {s.error ? <span className="text-danger">{s.error}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="grid content-start gap-4">
          <DeskActions
            id={t.id}
            mode={t.automationMode}
            solved={['RESOLVED_AUTO', 'RESOLVED_AGENT', 'CLOSED'].includes(t.status)}
            readyReplies={readyReplies}
            intents={intents}
            anonymised={!!t.anonymisedAt}
          />
          <Card>
            <CardHeader
              title="Member data"
              hint={`From ${t.panelName}'s status API when the engine ran. Masked.`}
            />
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 px-5 py-4 text-[12.5px]">
              {SNAP_KEYS.map(([k, label]) => (
                <div key={k} className="contents">
                  <dt className="text-fg-3">{label}</dt>
                  <dd className="font-medium">{show(snap[k])}</dd>
                </div>
              ))}
              {t.surveyRef ? (
                <>
                  <dt className="text-fg-3">Survey</dt>
                  <dd className="font-medium">{t.surveyRef}</dd>
                </>
              ) : null}
              {t.redemptionRef ? (
                <>
                  <dt className="text-fg-3">Redemption</dt>
                  <dd className="font-medium">{t.redemptionRef}</dd>
                </>
              ) : null}
            </dl>
            {['survey', 'redemption', 'referral', 'profile'].map((k) =>
              snap[k] ? (
                <details key={k} className="border-t border-border px-5 py-2 text-[12px]">
                  <summary className="cursor-pointer font-semibold capitalize">{k}</summary>
                  <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-words text-[11.5px] text-fg-2">
                    {JSON.stringify(snap[k], null, 2)}
                  </pre>
                </details>
              ) : null,
            )}
          </Card>
          <Card>
            <CardHeader
              title="Automatic actions"
              hint="Logged with an idempotency key; a retry never runs twice."
            />
            <ul className="grid gap-1.5 px-5 py-4 text-[12.5px]">
              {d.actions.length === 0 ? <li className="text-fg-3">None</li> : null}
              {d.actions.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-2">
                  <Badge tone={a.success ? 'teal' : 'danger'}>{a.success ? 'Done' : 'Refused'}</Badge>
                  <span className="font-medium">{words(a.action)}</span>
                  {a.value ? <span className="num">{a.value}</span> : null}
                  <span className="text-fg-3">{fmtDate(a.createdAt)}</span>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader title="Feedback and history" />
            <div className="grid gap-2 px-5 py-4 text-[12.5px]">
              <p>
                “Did this solve it?”{' '}
                {d.feedback.length
                  ? d.feedback.map((f) => (f.solved ? 'Yes' : 'No')).join(', ')
                  : 'not answered'}{' '}
                · reopened {t.reopenedCount}×
              </p>
              {d.history.length ? (
                <ul className="grid gap-1">
                  {d.history.map((h) => (
                    <li key={h.id}>
                      <Link
                        className="font-semibold text-accent hover:underline"
                        href={`/auto-support/${h.id}`}
                      >
                        {h.ticketNo}
                      </Link>{' '}
                      {h.intent ?? ''} · {words(h.status)} · {fmtDate(h.createdAt)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-fg-3">No other tickets from this member.</p>
              )}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
