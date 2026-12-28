'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
  memberDeleteAction,
  mergeAction,
  mergeUndoAction,
  refreshDuplicates,
  type MergeReport,
} from '@/app/panel-actions';
import { Badge, Card, CardHeader, btn, fmt, input } from '@/components/ui';
import type { MemberRow } from '../shared';
import { DeleteMember } from '../delete-tools';
import { MaskedValue } from '@/components/masked-value';
import { MemberLink } from '@/components/member-link';

/** What happened to the member's mail after a merge. */
function mailNote(r: MergeReport): string {
  const m = r.memberMail;
  if (!m) return '';
  if (m.queued) return `The mail to ${m.to} is queued; it goes out through Sending control.`;
  if (m.skipped === 'no_email') return 'No mail: the kept account has no e-mail address.';
  return 'The mail to the member could not be queued.';
}

const day = (d: string | null) => (d ? new Date(d).toISOString().slice(0, 10) : '—');

/**
 * One group of likely duplicates. Pick the account to keep and the one to close, run the dry run, then merge with a
 * reason. The Merge button exists only for the pair the dry run was for, and only when it found no blockers.
 */
export function MergeGroup({
  n,
  members,
  brand,
  canReveal,
}: {
  n: number;
  members: MemberRow[];
  brand: string;
  canReveal: boolean;
}) {
  const [pending, start] = useTransition();
  const [keep, setKeep] = useState(members[0]!.id);
  const [dup, setDup] = useState(members[1]!.id);
  const [report, setReport] = useState<MergeReport | null>(null);
  const [reason, setReason] = useState('');
  const [done, setDone] = useState<MergeReport | null>(null);
  const forPair = report && report.keep.id === keep && report.duplicate.id === dup ? report : null;
  const pick = (setter: (v: string) => void) => (v: string) => {
    setter(v);
    setReport(null);
  };

  return (
    <Card>
      <CardHeader title={`Group ${n}`} hint={`${members.length} accounts`} />
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead>
            <tr className="border-b border-border text-[11px] uppercase tracking-wider text-fg-3">
              {[
                'Keep',
                'Close',
                'Member',
                'E-mail',
                'Phone',
                'Segment',
                'Status',
                'Signed up',
                'Last active',
                '',
              ].map((h) => (
                <th key={h} scope="col" className="px-5 py-2 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id} className="border-b border-border/60">
                <td className="px-5 py-2">
                  <input
                    type="radio"
                    name={`keep-${brand}-${n}`}
                    aria-label={`Keep ${m.name}`}
                    checked={keep === m.id}
                    onChange={() => pick(setKeep)(m.id)}
                  />
                </td>
                <td className="px-5 py-2">
                  <input
                    type="radio"
                    name={`dup-${brand}-${n}`}
                    aria-label={`Close ${m.name}`}
                    checked={dup === m.id}
                    onChange={() => pick(setDup)(m.id)}
                  />
                </td>
                <td className="px-5 py-2">
                  <MemberLink id={m.id} brand={brand}>
                    {label(m)}
                  </MemberLink>
                </td>
                <td className="px-5 py-2">
                  <MaskedValue
                    value={m.email}
                    label="e-mail"
                    target={{ type: 'member', id: m.id, field: 'email', brand }}
                    canReveal={canReveal}
                  />
                </td>
                <td className="px-5 py-2">
                  <MaskedValue
                    value={m.phone}
                    label="phone number"
                    target={{ type: 'member', id: m.id, field: 'phone', brand }}
                    canReveal={canReveal}
                  />
                </td>
                <td className="px-5 py-2">{m.segment}</td>
                <td className="px-5 py-2">{m.status}</td>
                <td className="px-5 py-2">{day(m.signedUpAt)}</td>
                <td className="px-5 py-2">{day(m.lastActivityAt)}</td>
                <td className="px-5 py-2 align-top">
                  <DeleteMember id={m.id} name={label(m)} compact brand={brand} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-3 px-5 py-4 text-[13px]">
        {done ? (
          <p className="font-medium">
            Merged. The duplicate is closed; undo it from the Merges list if needed. {mailNote(done)}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <button
                className={btn.secondary}
                disabled={pending || keep === dup}
                onClick={() =>
                  start(async () => {
                    const r = await mergeAction(keep, dup, false, undefined, brand);
                    if (!r.ok) return void toast.error(r.error);
                    setReport(r.data);
                  })
                }
              >
                Dry run
              </button>
              {keep === dup ? <span className="text-fg-3">Pick two different accounts.</span> : null}
            </div>
            {forPair ? (
              <div className="grid gap-2 rounded-lg bg-surface-2 p-3">
                {forPair.blockers.map((b) => (
                  <p key={b.code} role="alert" className="text-danger">
                    Can&apos;t merge: {b.message}
                  </p>
                ))}
                {forPair.warnings.map((w) => (
                  <p key={w} className="text-warn">
                    {w}
                  </p>
                ))}
                <p>
                  Points now: kept {fmt(forPair.points.keep?.available ?? 0)} available, duplicate{' '}
                  {fmt(forPair.points.duplicate?.available ?? 0)} available.
                </p>
                <ul className="flex flex-wrap gap-1.5">
                  {Object.entries(forPair.collections).map(([k, v]) => (
                    <li key={k}>
                      <Badge>
                        {k}: {v.move} move{v.stay ? `, ${v.stay} stay` : ''}
                      </Badge>
                    </li>
                  ))}
                  {forPair.referrals ? (
                    <li>
                      <Badge>Referrals: {forPair.referrals} move</Badge>
                    </li>
                  ) : null}
                  {Object.keys(forPair.collections).length === 0 && !forPair.referrals ? (
                    <li className="text-fg-3">Nothing to move.</li>
                  ) : null}
                </ul>
                {forPair.blockers.length === 0 ? (
                  <p className="text-fg-3">After the merge the member gets one e-mail about it.</p>
                ) : null}
                {forPair.blockers.length === 0 ? (
                  <div className="grid gap-2 md:grid-cols-[1fr_auto] md:items-end">
                    <label>
                      Reason
                      <input
                        className={input}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="For example: member confirmed both accounts are theirs"
                      />
                    </label>
                    <button
                      className={btn.primary}
                      disabled={pending || reason.trim().length < 5}
                      onClick={() =>
                        start(async () => {
                          const r = await mergeAction(keep, dup, true, reason.trim(), brand);
                          if (!r.ok) return void toast.error(r.error);
                          setDone(r.data);
                          toast.success('Accounts merged');
                        })
                      }
                    >
                      Merge into the kept account
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </div>
    </Card>
  );
}

type KeepRule = 'oldest' | 'newest' | 'active';
const KEEP_RULES: [KeepRule, string][] = [
  ['oldest', 'the oldest account'],
  ['active', 'the most recently active account'],
  ['newest', 'the newest account'],
];
const time = (d: string | null) => (d ? new Date(d).getTime() : 0);
function keeper(members: MemberRow[], rule: KeepRule): MemberRow {
  const by = [...members].sort((a, b) =>
    rule === 'oldest'
      ? time(a.signedUpAt) - time(b.signedUpAt)
      : rule === 'newest'
        ? time(b.signedUpAt) - time(a.signedUpAt)
        : time(b.lastActivityAt) - time(a.lastActivityAt),
  );
  return by[0]!;
}
const label = (m: MemberRow) => m.name || m.memberId || m.id.slice(-6);

interface Pair {
  group: number;
  keep: MemberRow;
  dup: MemberRow;
  state: 'waiting' | 'ready' | 'blocked' | 'merged' | 'deleted' | 'failed';
  note?: string;
}

/**
 * Merge every group on the page in one go (Kunal, 30 Nov 2026). One rule picks the account to keep in each group; the
 * others in that group are merged into it. It works like the per-group tool, pair by pair: a dry run of every pair
 * first, then, with one reason and a confirmation, the merge of every pair the dry run found ready. Each merge is its
 * own audited call and can be undone from the Merges list. Pairs with blockers (teen accounts, for one) are skipped.
 */
export function BulkMerge({ groups, brand }: { groups: MemberRow[][]; brand: string }) {
  const [rule, setRule] = useState<KeepRule>('oldest');
  const [pairs, setPairs] = useState<Pair[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [sure, setSure] = useState(false);
  const [del, setDel] = useState(false);
  const plan = (r: KeepRule): Pair[] =>
    groups.flatMap((members, i) => {
      const keep = keeper(members, r);
      return members
        .filter((m) => m.id !== keep.id)
        .map((dup) => ({ group: i + 1, keep, dup, state: 'waiting' as const }));
    });
  const update = (i: number, p: Partial<Pair>) =>
    setPairs((cur) => cur && cur.map((x, j) => (j === i ? { ...x, ...p } : x)));

  const dryRun = async () => {
    const list = plan(rule);
    setPairs(list);
    setSure(false);
    setBusy(true);
    for (let i = 0; i < list.length; i++) {
      const r = await mergeAction(list[i]!.keep.id, list[i]!.dup.id, false, undefined, brand);
      if (!r.ok) update(i, { state: 'failed', note: r.error });
      else if (r.data.blockers.length)
        update(i, { state: 'blocked', note: r.data.blockers.map((b) => b.message).join('; ') });
      else update(i, { state: 'ready', note: r.data.warnings.join('; ') || undefined });
    }
    setBusy(false);
  };

  const mergeAll = async () => {
    if (!pairs) return;
    setBusy(true);
    let merged = 0;
    let failed = 0;
    for (let i = 0; i < pairs.length; i++) {
      if (pairs[i]!.state !== 'ready') continue;
      const r = await mergeAction(pairs[i]!.keep.id, pairs[i]!.dup.id, true, reason.trim(), brand);
      if (r.ok) {
        merged++;
        update(i, { state: 'merged', note: mailNote(r.data) || undefined });
      } else {
        failed++;
        update(i, { state: 'failed', note: r.error });
      }
    }
    setBusy(false);
    if (merged) toast.success(`${merged} account${merged === 1 ? '' : 's'} merged`);
    if (failed) toast.error(`${failed} could not be merged; see the list`);
    await refreshDuplicates();
  };

  /** Delete instead of merge (Kunal, 30 Nov 2026): the duplicates are hidden, nothing moves; Archive restores. */
  const deleteAll = async () => {
    const list = pairs ?? plan(rule);
    if (!pairs) setPairs(list);
    setBusy(true);
    let deleted = 0;
    let failed = 0;
    for (let i = 0; i < list.length; i++) {
      if (list[i]!.state === 'merged' || list[i]!.state === 'deleted') continue;
      const r = await memberDeleteAction(list[i]!.dup.id, 'delete', reason.trim(), brand);
      if (r.ok) {
        deleted++;
        update(i, { state: 'deleted', note: undefined });
      } else {
        failed++;
        update(i, { state: 'failed', note: r.error });
      }
    }
    setBusy(false);
    setDel(false);
    if (deleted)
      toast.success(
        `${deleted} duplicate${deleted === 1 ? '' : 's'} deleted. Restore from Archive within 30 days.`,
      );
    if (failed) toast.error(`${failed} could not be deleted; see the list`);
    await refreshDuplicates();
  };

  const count = (s: Pair['state']) => pairs?.filter((p) => p.state === s).length ?? 0;
  const ready = count('ready');
  const total = plan(rule).length;
  const toDelete = pairs ? pairs.filter((p) => p.state !== 'merged' && p.state !== 'deleted').length : total;
  const tone = {
    waiting: 'neutral',
    ready: 'teal',
    blocked: 'warn',
    merged: 'teal',
    deleted: 'neutral',
    failed: 'danger',
  } as const;

  return (
    <Card>
      <CardHeader
        title="Merge or delete all groups at once"
        hint={`${groups.length} group${groups.length === 1 ? '' : 's'} on this page, ${total} account${total === 1 ? '' : 's'} to close`}
      />
      <div className="grid gap-3 px-5 py-4 text-[13px]">
        <label className="grid gap-1 md:max-w-md">
          In each group, keep
          <select
            className={input}
            value={rule}
            disabled={busy}
            onChange={(e) => {
              setRule(e.target.value as KeepRule);
              setPairs(null);
            }}
          >
            {KEEP_RULES.map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button className={btn.secondary} disabled={busy || total === 0} onClick={() => void dryRun()}>
            {busy && pairs?.some((p) => p.state === 'waiting') ? 'Checking…' : 'Dry run all'}
          </button>
          {pairs ? (
            <span className="text-fg-2">
              {ready} ready, {count('blocked')} blocked, {count('failed')} failed, {count('merged')} merged
              {count('deleted') ? `, ${count('deleted')} deleted` : ''}
              {count('waiting') ? `, ${count('waiting')} still checking` : ''}
            </span>
          ) : (
            <span className="text-fg-3">
              Nothing changes until you merge. The dry run shows what each merge would do.
            </span>
          )}
        </div>
        {pairs ? (
          <div className="max-h-80 overflow-auto rounded-lg border border-border">
            <table className="w-full text-left text-[12px]">
              <thead className="sticky top-0 bg-surface">
                <tr className="border-b border-border text-[11px] uppercase tracking-wider text-fg-3">
                  {['Group', 'Keep', 'Close', 'Result'].map((h) => (
                    <th key={h} scope="col" className="px-3 py-1.5 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pairs.map((p) => (
                  <tr key={`${p.keep.id}-${p.dup.id}`} className="border-b border-border/60">
                    <td className="px-3 py-1.5">{p.group}</td>
                    <td className="px-3 py-1.5">{label(p.keep)}</td>
                    <td className="px-3 py-1.5">{label(p.dup)}</td>
                    <td className="px-3 py-1.5">
                      <Badge tone={tone[p.state]}>{p.state}</Badge>{' '}
                      {p.note ? <span className="text-fg-2">{p.note}</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {pairs && ready > 0 && !busy ? (
          <div className="grid gap-2 md:grid-cols-[1fr_auto] md:items-end">
            <div className="grid gap-1.5">
              <label>
                Reason (saved with every merge)
                <input
                  className={input}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="For example: same e-mail, duplicate sign-ups cleaned up"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 text-[12px]">
                <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
                Merge {ready} account{ready === 1 ? '' : 's'} into the kept ones and close them (each can be
                undone). Each member gets one e-mail about it.
              </label>
            </div>
            <button
              className={btn.primary}
              disabled={!sure || reason.trim().length < 5}
              onClick={() => void mergeAll()}
            >
              Merge {ready} now
            </button>
          </div>
        ) : null}
        {!busy && total > 0 ? (
          <div className="grid gap-2 rounded-lg border border-dashed border-border p-3 md:grid-cols-[1fr_auto] md:items-end">
            <div className="grid gap-1.5">
              <p className="font-medium">Or delete the duplicates instead</p>
              <p className="text-fg-2">
                Deletes the {toDelete} account{toDelete === 1 ? '' : 's'} not kept, without moving points or
                history. They go to Archive, where you can restore them within 30 days.
              </p>
              {!pairs || !(ready > 0) ? (
                <label>
                  Reason (saved with every delete)
                  <input
                    className={input}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="For example: fake duplicate sign-ups"
                  />
                </label>
              ) : null}
              <label className="inline-flex items-center gap-1.5 text-[12px]">
                <input type="checkbox" checked={del} onChange={(e) => setDel(e.target.checked)} />
                Delete {toDelete} duplicate account{toDelete === 1 ? '' : 's'}
              </label>
            </div>
            <button
              className={`${btn.secondary} text-danger`}
              disabled={!del || reason.trim().length < 5 || toDelete === 0}
              onClick={() => void deleteAll()}
            >
              Delete {toDelete} now
            </button>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

/** Undo one merge: asks for a reason and a second click to confirm. */
export function UndoMerge({ id, brand }: { id: string; brand: string }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [sure, setSure] = useState(false);
  if (!open)
    return (
      <button className={btn.ghost} onClick={() => setOpen(true)}>
        Undo…
      </button>
    );
  return (
    <div className="grid min-w-64 gap-1.5">
      <input
        className={input}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason for undoing"
        aria-label="Reason for undoing"
      />
      <label className="inline-flex items-center gap-1.5 text-[12px]">
        <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
        Move everything back and reopen the duplicate
      </label>
      <div className="flex gap-2">
        <button
          className={btn.secondary}
          disabled={pending || !sure || reason.trim().length < 5}
          onClick={() =>
            start(async () => {
              const r = await mergeUndoAction(id, reason, brand);
              if (!r.ok) return void toast.error(r.error);
              toast.success('Merge undone');
            })
          }
        >
          Undo merge
        </button>
        <button className={btn.ghost} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}
