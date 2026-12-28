'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import {
  CheckCheck,
  Clock3,
  ExternalLink,
  Hand,
  Mail,
  MessageSquareReply,
  Phone,
  Send,
  StickyNote,
  UserX,
  X,
} from 'lucide-react';
import {
  ticketGetAction,
  ticketReplyAction,
  ticketStatusAction,
  ticketUpdateAction,
  type TicketDetail,
} from '@/app/panel-actions';
import { Badge, btn, fmtDate, input } from '@/components/ui';
import { PlaceholderWarning, unfilled } from '@/components/placeholder-warning';
import { DeleteMember } from '../members/delete-tools';
import { AssignSelect } from './assign-picker';
import { assigneeLabel, type Assignee } from './assignee';
import { MaskedValue } from '@/components/masked-value';

export interface TicketRow {
  id: string;
  no: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  assignedTo: string | null;
  from: { name: string; email: string; phone?: string | null };
  member: { id: string; segment: string } | null;
  preview?: string;
  tags?: string[];
  duplicateOf?: string;
  overdue?: boolean;
  createdAt: string;
  ageHours: number;
}

const STATUS_TONE: Record<string, 'neutral' | 'accent' | 'teal' | 'warn' | 'danger'> = {
  new: 'accent',
  open: 'accent',
  pending: 'warn',
  resolved: 'teal',
  closed: 'neutral',
};
const PRIORITY_TONE: Record<string, 'neutral' | 'warn' | 'danger'> = {
  low: 'neutral',
  normal: 'neutral',
  high: 'warn',
  urgent: 'danger',
};
const TAG: Record<string, { label: string; tone: 'danger' | 'warn' }> = {
  account_deletion: { label: 'Account deletion', tone: 'danger' },
  duplicate: { label: 'Duplicate', tone: 'warn' },
};
const age = (h: number) => (h < 24 ? `${h} h` : `${Math.floor(h / 24)} d`);
/** Ticket text is stored as HTML by the member portal; show it as plain text (React escapes it, so nothing runs). */
const plain = (html: string) =>
  String(html ?? '')
    .replace(/<br\s*\/?>|<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
const first = (name: string) => (name || 'there').trim().split(/\s+/)[0];

/** Ready replies for the questions members ask most. {name} becomes the member's first name. */
const READY: { key: string; label: string; text: string }[] = [
  {
    key: 'points',
    label: 'Points not credited',
    text: 'Hi {name}, thank you for writing to us. We have asked the survey partner to confirm your complete. Points for a confirmed complete reach your account within 3 to 5 working days. We will update you here as soon as we hear back.',
  },
  {
    key: 'withdraw',
    label: 'Withdrawal',
    text: 'Hi {name}, thank you for your message. Your withdrawal request is in our payout queue. Payouts are checked and sent within 7 working days of the request; you can see its status on your Rewards page.',
  },
  {
    key: 'delete',
    label: 'Delete my account',
    text: 'Hi {name}, we have received your request to delete your account. We will close it and remove your personal details as described in our privacy policy, and confirm here once it is done. If you change your mind, just reply to this message.',
  },
  {
    key: 'survey',
    label: 'Survey closed or screened out',
    text: 'Hi {name}, sorry about that. Surveys close when they reach the number of answers the client needs, and some end early if the client is looking for a different profile. Keeping your profile up to date helps us send you surveys that fit you better.',
  },
  {
    key: 'thanks',
    label: 'Resolved, thank you',
    text: 'Hi {name}, glad we could help. We are closing this request now; reply here any time if you need anything else.',
  },
];

type Act = () => Promise<{ ok: boolean; error?: string }>;

/**
 * The Ticket desk list (Kunal, 30 Nov 2026): every row has quick actions (assign to me, reply, pending, resolve,
 * priority), ticked rows take bulk actions, and a click opens the conversation in a side panel with ready replies.
 */
export function TicketBoard({
  items,
  me,
  canReply,
  canUnmask,
  assignees = [],
}: {
  items: TicketRow[];
  me: string;
  canReply: boolean;
  canUnmask: boolean;
  assignees?: Assignee[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [ticked, setTicked] = useState<string[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const all = items.length > 0 && ticked.length === items.length;

  const act = (fn: Act, msg: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error);
      toast.success(msg);
      router.refresh();
    });
  const bulk = (label: string, fn: (id: string) => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      let done = 0;
      const failed: string[] = [];
      for (const id of ticked) {
        const r = await fn(id);
        if (r.ok) done++;
        else failed.push(r.error ?? 'failed');
      }
      if (done) toast.success(`${label}: ${done} ticket${done === 1 ? '' : 's'}`);
      if (failed.length) toast.error(`${failed.length} not changed: ${failed[0]}`);
      setTicked([]);
      router.refresh();
    });

  return (
    <>
      {ticked.length > 0 && canReply ? (
        <div className="sticky top-16 z-20 mx-5 mb-2 flex flex-wrap items-center gap-2 rounded-2xl border border-accent/40 bg-[color-mix(in_oklab,var(--accent)_8%,var(--surface))] px-4 py-2 text-[13px] shadow-soft backdrop-blur">
          <span className="font-semibold">{ticked.length} ticked</span>
          <button
            className={btn.secondary}
            disabled={pending}
            onClick={() => bulk('Assigned to you', (id) => ticketUpdateAction(id, { assignedTo: me }))}
          >
            <Hand className="size-3.5" aria-hidden /> Assign to me
          </button>
          <AssignSelect
            value={null}
            assignees={assignees}
            me={me}
            disabled={pending}
            placeholder="Assign to…"
            label="Assign ticked tickets to"
            className="rounded-xl border border-border bg-surface px-2 py-1.5 text-[12px]"
            onAssign={(to, name) =>
              bulk(to ? `Assigned to ${name}` : 'Unassigned', (id) =>
                ticketUpdateAction(id, { assignedTo: to }),
              )
            }
          />
          <button
            className={btn.secondary}
            disabled={pending}
            onClick={() => bulk('Marked pending', (id) => ticketStatusAction(id, 'pending'))}
          >
            <Clock3 className="size-3.5" aria-hidden /> Pending
          </button>
          <button
            className={btn.secondary}
            disabled={pending}
            onClick={() => bulk('Resolved', (id) => ticketStatusAction(id, 'resolved'))}
          >
            <CheckCheck className="size-3.5" aria-hidden /> Resolve
          </button>
          <select
            className="rounded-xl border border-border bg-surface px-2 py-1.5 text-[12px]"
            defaultValue=""
            disabled={pending}
            aria-label="Set priority of ticked tickets"
            onChange={(e) => {
              const v = e.target.value;
              if (v) bulk(`Priority ${v}`, (id) => ticketUpdateAction(id, { priority: v }));
              e.target.value = '';
            }}
          >
            <option value="">Priority…</option>
            {['urgent', 'high', 'normal', 'low'].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
          <button
            className="ml-auto rounded-lg p-1.5 text-fg-3 hover:bg-surface-2"
            onClick={() => setTicked([])}
            aria-label="Untick all"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ) : null}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead>
            <tr className="border-b border-border bg-surface-2/50 text-[11px] uppercase tracking-wider text-fg-3">
              <th scope="col" className="w-8 px-4 py-2.5">
                <input
                  type="checkbox"
                  aria-label="Tick every ticket on this page"
                  checked={all}
                  onChange={(e) => setTicked(e.target.checked ? items.map((t) => t.id) : [])}
                  className="size-4 accent-[var(--accent)]"
                />
              </th>
              {['Ticket', 'From', 'Status', 'Age', 'Quick actions'].map((h) => (
                <th key={h} scope="col" className="px-3 py-2.5 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((t) => (
              <tr
                key={t.id}
                className={`border-b border-border/60 align-top transition hover:bg-surface-2/60 ${openId === t.id ? 'bg-accent-soft/40' : ''}`}
              >
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    aria-label={`Tick ${t.no}`}
                    checked={ticked.includes(t.id)}
                    onChange={(e) =>
                      setTicked((cur) => (e.target.checked ? [...cur, t.id] : cur.filter((x) => x !== t.id)))
                    }
                    className="size-4 accent-[var(--accent)]"
                  />
                </td>
                <td className="min-w-[18rem] max-w-[30rem] px-3 py-3">
                  <button
                    className="line-clamp-2 text-left font-semibold text-accent hover:underline"
                    onClick={() => setOpenId(t.id)}
                  >
                    {t.subject || '(no subject)'}
                  </button>
                  {t.preview ? (
                    <p className="mt-0.5 line-clamp-1 text-[12px] text-fg-3">{t.preview}</p>
                  ) : null}
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] text-fg-3">{t.no}</span>
                    {t.priority !== 'normal' ? (
                      <Badge tone={PRIORITY_TONE[t.priority] ?? 'neutral'}>{t.priority}</Badge>
                    ) : null}
                    {(t.tags ?? []).map((g) => (
                      <Badge key={g} tone={TAG[g]?.tone ?? 'warn'}>
                        {TAG[g]?.label ?? g}
                        {g === 'duplicate' && t.duplicateOf ? ` of ${t.duplicateOf}` : ''}
                      </Badge>
                    ))}
                  </div>
                </td>
                <td className="min-w-[14rem] px-3 py-3">
                  <p className="font-medium">{t.from.name || '—'}</p>
                  <MaskedValue
                    className="flex font-mono text-[11px] text-fg-2"
                    value={t.from.email}
                    label="e-mail"
                    target={{ type: 'ticket', id: t.id, field: 'email' }}
                    canReveal={canUnmask}
                  />
                  {t.from.phone ? (
                    <MaskedValue
                      className="flex font-mono text-[11px] text-fg-2"
                      value={t.from.phone}
                      label="phone number"
                      target={{ type: 'ticket', id: t.id, field: 'phone' }}
                      canReveal={canUnmask}
                    />
                  ) : null}
                  <p className="text-[11px] text-fg-3">{t.member?.segment ?? 'not a member'}</p>
                </td>
                <td className="px-3 py-3">
                  <Badge tone={STATUS_TONE[t.status] ?? 'neutral'}>{t.status}</Badge>
                  {canReply ? (
                    <div className="mt-1">
                      <AssignSelect
                        value={t.assignedTo}
                        assignees={assignees}
                        me={me}
                        disabled={pending}
                        label={`Assign ${t.no} to`}
                        className="max-w-[11rem] rounded-lg border border-border bg-surface px-1.5 py-0.5 text-[11px] text-fg-2"
                        onAssign={(to, name) =>
                          act(
                            () => ticketUpdateAction(t.id, { assignedTo: to }),
                            to ? `${t.no} assigned to ${name}` : `${t.no} unassigned`,
                          )
                        }
                      />
                    </div>
                  ) : (
                    <p
                      className="mt-1 max-w-[10rem] truncate text-[11px] text-fg-3"
                      title={t.assignedTo ?? ''}
                    >
                      {t.assignedTo ? `→ ${assigneeLabel(t.assignedTo, assignees, me)}` : 'unassigned'}
                    </p>
                  )}
                </td>
                <td className="px-3 py-3 whitespace-nowrap">
                  <span
                    className={t.overdue ? 'font-semibold text-danger' : t.ageHours >= 24 ? 'text-warn' : ''}
                  >
                    {age(t.ageHours)}
                  </span>
                  <p className="text-[11px] text-fg-3">{fmtDate(t.createdAt).split(',')[0]}</p>
                </td>
                <td className="px-3 py-3">
                  {canReply ? (
                    <div className="flex flex-wrap gap-1">
                      <button className={btn.ghost} onClick={() => setOpenId(t.id)} title="Open and reply">
                        <MessageSquareReply className="size-3.5" aria-hidden /> Reply
                      </button>
                      {(t.assignedTo ?? '').toLowerCase() !== me ? (
                        <button
                          className={btn.ghost}
                          disabled={pending}
                          onClick={() =>
                            act(() => ticketUpdateAction(t.id, { assignedTo: me }), `${t.no} assigned to you`)
                          }
                        >
                          <Hand className="size-3.5" aria-hidden /> Take
                        </button>
                      ) : null}
                      {t.status !== 'resolved' && t.status !== 'closed' ? (
                        <button
                          className={btn.ghost}
                          disabled={pending}
                          onClick={() => act(() => ticketStatusAction(t.id, 'resolved'), `${t.no} resolved`)}
                        >
                          <CheckCheck className="size-3.5" aria-hidden /> Resolve
                        </button>
                      ) : null}
                      {t.tags?.includes('duplicate') ? (
                        <button
                          className={`${btn.ghost} text-warn`}
                          disabled={pending}
                          onClick={() =>
                            act(async () => {
                              const n = await ticketReplyAction(
                                t.id,
                                `Duplicate of ${t.duplicateOf}; closed from the desk.`,
                                true,
                              );
                              if (!n.ok) return n;
                              return ticketStatusAction(t.id, 'closed');
                            }, `${t.no} closed as a duplicate`)
                          }
                        >
                          <X className="size-3.5" aria-hidden /> Close duplicate
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    <button className={btn.ghost} onClick={() => setOpenId(t.id)}>
                      Open
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {openId ? (
        <TicketPanel
          id={openId}
          me={me}
          canReply={canReply}
          canUnmask={canUnmask}
          assignees={assignees}
          onClose={() => setOpenId(null)}
          onChanged={() => router.refresh()}
        />
      ) : null}
    </>
  );
}

/** The side panel: conversation, reply with ready replies, status, priority and assignment, without leaving the list. */
function TicketPanel({
  id,
  me,
  canReply,
  canUnmask,
  assignees,
  onClose,
  onChanged,
}: {
  id: string;
  me: string;
  canReply: boolean;
  canUnmask: boolean;
  assignees: Assignee[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const [t, setT] = useState<TicketDetail | null>(null);
  const [text, setText] = useState('');
  const left = unfilled(text);
  const [pending, start] = useTransition();
  const load = () =>
    ticketGetAction(id).then((r) => {
      if (r.ok) setT(r.data);
      else toast.error(r.error);
    });
  useEffect(() => {
    setT(null);
    setText('');
    void load();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const act = (fn: Act, msg: string, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error);
      toast.success(msg);
      after?.();
      await load();
      onChanged();
    });

  // A portal, so the panel sits over the whole window and not inside an animated (transformed) card.
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Ticket">
      <button
        className="absolute inset-0 bg-black/20 backdrop-blur-[1px]"
        onClick={onClose}
        aria-label="Close"
      />
      <aside className="rise relative flex h-full w-full max-w-xl flex-col overflow-hidden border-l border-border bg-surface shadow-2xl">
        <header className="flex items-start gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[11px] text-fg-3">{t?.no ?? '…'}</p>
            <h2 className="line-clamp-2 text-base font-semibold">
              {t ? t.subject || '(no subject)' : 'Loading…'}
            </h2>
            {t ? (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <Badge tone={STATUS_TONE[t.status] ?? 'neutral'}>{t.status}</Badge>
                <Badge tone={PRIORITY_TONE[t.priority] ?? 'neutral'}>{t.priority}</Badge>
                {(t.tags ?? []).map((g) => (
                  <Badge key={g} tone={TAG[g]?.tone ?? 'warn'}>
                    {TAG[g]?.label ?? g}
                  </Badge>
                ))}
              </div>
            ) : null}
          </div>
          <Link href={`/tickets/${id}`} className={btn.ghost} title="Open the full page">
            <ExternalLink className="size-4" aria-hidden />
          </Link>
          <button className={btn.ghost} onClick={onClose} aria-label="Close panel">
            <X className="size-4" aria-hidden />
          </button>
        </header>
        {t ? (
          <div className="flex-1 overflow-y-auto">
            <section className="grid gap-1 border-b border-border px-5 py-3 text-[13px]">
              <p className="font-medium">{t.from.name}</p>
              {t.from.email ? (
                <p className="inline-flex items-center gap-1.5 font-mono text-[12px] text-fg-2">
                  <Mail className="size-3.5" aria-hidden />
                  <MaskedValue
                    value={t.from.email}
                    label="e-mail"
                    target={{ type: 'ticket', id, field: 'email' }}
                    canReveal={canUnmask}
                  />
                </p>
              ) : null}
              {t.from.phone ? (
                <p className="inline-flex items-center gap-1.5 font-mono text-[12px] text-fg-2">
                  <Phone className="size-3.5" aria-hidden />
                  <MaskedValue
                    value={t.from.phone}
                    label="phone number"
                    target={{ type: 'ticket', id, field: 'phone' }}
                    canReveal={canUnmask}
                  />
                </p>
              ) : null}
              <div className="mt-1 flex flex-wrap gap-2">
                {t.member ? (
                  <Link className={btn.secondary} href={`/members/${t.member.id}`}>
                    Member page
                  </Link>
                ) : (
                  <span className="text-[12px] text-fg-3">No member account with this e-mail</span>
                )}
                {t.tags?.includes('account_deletion') ? (
                  <Link className={btn.secondary} href="/data-requests">
                    <UserX className="size-3.5" aria-hidden /> Data requests
                  </Link>
                ) : null}
              </div>
              {t.tags?.includes('account_deletion') && t.member ? (
                <div className="mt-2 rounded-xl border border-danger/30 bg-danger/5 p-3 text-[12px]">
                  <p className="mb-1.5 font-medium">The member asks to delete their account.</p>
                  <DeleteMember id={t.member.id} name={t.from.name || 'this member'} />
                </div>
              ) : null}
            </section>
            <section className="grid gap-3 px-5 py-4 text-[13px]">
              <div className="rounded-xl border border-border p-3">
                <p className="mb-1 text-[11px] text-fg-3">
                  {t.from.name} · {fmtDate(t.createdAt)}
                </p>
                <p className="whitespace-pre-wrap">{plain(t.description ?? '') || '—'}</p>
              </div>
              {t.conversation.map((c) => (
                <div
                  key={c.id}
                  className={`rounded-xl border p-3 ${c.type === 'note' ? 'border-warn/30 bg-warn-soft' : c.by === 'member' ? 'border-border' : 'ml-6 border-accent/30 bg-accent-soft'}`}
                >
                  <p className="mb-1 text-[11px] text-fg-3">
                    {c.type === 'note'
                      ? 'Internal note'
                      : c.by === 'member'
                        ? t.from.name
                        : (c.name ?? 'Support team')}{' '}
                    · {fmtDate(c.at)}
                  </p>
                  <p className="whitespace-pre-wrap">{plain(c.message)}</p>
                </div>
              ))}
            </section>
          </div>
        ) : (
          <div className="flex-1 animate-pulse px-5 py-6 text-[13px] text-fg-3">
            Loading the conversation…
          </div>
        )}
        {t && canReply ? (
          <footer className="grid gap-2 border-t border-border bg-surface-2/40 px-5 py-3 text-[13px]">
            <div className="flex flex-wrap gap-1">
              {READY.map((r) => (
                <button
                  key={r.key}
                  className="rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-fg-2 hover:border-accent hover:text-fg"
                  onClick={() => setText(r.text.replace('{name}', first(t.from.name)))}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <textarea
              className={`${input} min-h-24`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write to the member, or a note for the team"
            />
            <PlaceholderWarning left={left} />
            <div className="flex flex-wrap items-center gap-2">
              <button
                className={btn.primary}
                disabled={pending || text.trim().length < 2 || left.length > 0}
                onClick={() =>
                  act(
                    () => ticketReplyAction(t.id, text, false),
                    'Reply posted to the member portal',
                    () => setText(''),
                  )
                }
              >
                <Send className="size-3.5" aria-hidden /> Reply
              </button>
              <button
                className={btn.secondary}
                disabled={pending || text.trim().length < 2 || left.length > 0}
                onClick={() =>
                  act(
                    async () => {
                      const r = await ticketReplyAction(t.id, text, false);
                      return r.ok ? ticketStatusAction(t.id, 'resolved') : r;
                    },
                    'Replied and resolved',
                    () => setText(''),
                  )
                }
              >
                <CheckCheck className="size-3.5" aria-hidden /> Reply and resolve
              </button>
              <button
                className={btn.ghost}
                disabled={pending || text.trim().length < 2}
                onClick={() =>
                  act(
                    () => ticketReplyAction(t.id, text, true),
                    'Internal note added',
                    () => setText(''),
                  )
                }
              >
                <StickyNote className="size-3.5" aria-hidden /> Note
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <select
                className="rounded-lg border border-border bg-surface px-2 py-1"
                value={t.status}
                aria-label="Status"
                disabled={pending}
                onChange={(e) =>
                  act(() => ticketStatusAction(t.id, e.target.value), `Status: ${e.target.value}`)
                }
              >
                {['new', 'open', 'pending', 'resolved', 'closed'].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <select
                className="rounded-lg border border-border bg-surface px-2 py-1"
                value={t.priority}
                aria-label="Priority"
                disabled={pending}
                onChange={(e) =>
                  act(
                    () => ticketUpdateAction(t.id, { priority: e.target.value }),
                    `Priority: ${e.target.value}`,
                  )
                }
              >
                {['low', 'normal', 'high', 'urgent'].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <AssignSelect
                value={t.assignedTo}
                assignees={assignees}
                me={me}
                disabled={pending}
                onAssign={(to, name) =>
                  act(
                    () => ticketUpdateAction(t.id, { assignedTo: to }),
                    to ? `Assigned to ${name}` : 'Unassigned',
                  )
                }
              />
              {(t.assignedTo ?? '').toLowerCase() !== me ? (
                <button
                  className={btn.ghost}
                  disabled={pending}
                  onClick={() => act(() => ticketUpdateAction(t.id, { assignedTo: me }), 'Assigned to you')}
                >
                  <Hand className="size-3.5" aria-hidden /> Assign to me
                </button>
              ) : null}
              <span className="ml-auto text-fg-3">
                No e-mail is sent; the member sees it in their portal.
              </span>
            </div>
          </footer>
        ) : null}
      </aside>
    </div>,
    document.body,
  );
}
