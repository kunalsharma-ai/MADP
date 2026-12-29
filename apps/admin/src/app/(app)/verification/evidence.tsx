'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, ChevronLeft, ChevronRight, Inbox, Search, ShieldCheck, Sparkles, UserRound, X } from 'lucide-react';
import { btn, input, pill } from '@/components/ui';
import { findMembers, type MemberHit } from '../freshness/actions';
import { decideEvidence, recordEvidence } from './actions';
import { CLAIMS, METHODS, claimOf, daysUntil, type Evidence } from './model';
import { Box, tones, useRun } from './parts';
import { mixIn } from '@/lib/look';

/** Three steps: find the member, pick what is being proved, say where the proof is kept. */
export function EvidenceWizard({ panels, panelName }: { panels: string[]; panelName: (c: string) => string }) {
  const [step, setStep] = useState(1);
  const [panel, setPanel] = useState(panels[0] ?? 't2o');
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<MemberHit[] | null>(null);
  const [who, setWho] = useState<MemberHit | null>(null);
  const [claim, setClaim] = useState<string | null>(null);
  const [method, setMethod] = useState('registry_lookup');
  const [reference, setReference] = useState('');
  const [expires, setExpires] = useState('');
  const { pending, run } = useRun();
  const reset = () => {
    setStep(1);
    setWho(null);
    setClaim(null);
    setReference('');
    setExpires('');
    setHits(null);
    setQ('');
  };
  return (
    <Box id="add-proof" title="Add a proof" icon={ShieldCheck} from="#34d399" to="#059669" hint="Three easy steps. A second admin then approves or rejects it.">
      <ol className="mb-4 flex items-center gap-2 text-[12px]">
        {['Find the member', 'What is proved', 'Proof details'].map((t, i) => (
          <li key={t} className="flex flex-1 items-center gap-2">
            <span
              className={`grid size-7 shrink-0 place-items-center rounded-full text-[12px] font-bold ${step > i + 1 ? 'bg-[#10b981] text-white' : step === i + 1 ? 'bg-gradient-to-br from-[var(--v1-ink)] to-[var(--v2)] text-white shadow' : 'bg-surface-2 text-fg-3'}`}
            >
              {step > i + 1 ? <Check className="size-4" aria-hidden /> : i + 1}
            </span>
            <span className={`hidden sm:inline ${step === i + 1 ? 'font-semibold text-fg' : 'text-fg-3'}`}>{t}</span>
            {i < 2 ? <span className="h-px flex-1 bg-border" aria-hidden /> : null}
          </li>
        ))}
      </ol>

      {step === 1 ? (
        <div className="pop-in space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {panels.map((p) => (
              <button key={p} className={pill(panel === p)} onClick={() => setPanel(p)}>
                <span className="size-1.5 rounded-full" style={{ background: tones(p)[1] }} aria-hidden /> {panelName(p)}
              </button>
            ))}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (q.trim().length >= 2) run(() => findMembers(q.trim(), panel), undefined, setHits);
            }}
          >
            <label className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-3" aria-hidden />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Member id, full e-mail or city" className="w-full rounded-xl border border-border bg-surface py-2 pr-3 pl-9 text-[13px]" />
            </label>
            <button className={btn.primary} disabled={pending || q.trim().length < 2}>
              Find
            </button>
          </form>
          {hits ? (
            hits.length ? (
              <ul className="flex flex-wrap gap-1.5">
                {hits.map((h) => (
                  <li key={h.id}>
                    <button
                      className={pill(who?.id === h.id)}
                      onClick={() => {
                        setWho(h);
                        setStep(2);
                      }}
                    >
                      <UserRound className="size-3.5" aria-hidden /> {h.email ?? h.id.slice(0, 8)}
                      {h.place ? <span className="opacity-70">· {h.place}</span> : null}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[12px] text-fg-3">Nobody found. Try the member id or the full e-mail.</p>
            )
          ) : null}
        </div>
      ) : null}

      {step === 2 ? (
        <div className="pop-in">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {CLAIMS.map((c) => (
              <button
                key={c.key}
                onClick={() => {
                  setClaim(c.key);
                  setStep(3);
                }}
                className={`group rounded-2xl border p-3 text-left transition hover:-translate-y-1 hover:shadow-lg ${claim === c.key ? 'border-accent ring-2 ring-accent/30' : 'border-border'}`}
              >
                <span className="float-icon mb-1.5 grid size-11 place-items-center rounded-2xl text-2xl shadow" style={{ background: `linear-gradient(135deg, ${c.from}, ${c.to})` }} aria-hidden>
                  {c.icon}
                </span>
                <span className="block text-[13px] font-semibold text-fg">{c.label}</span>
                <span className="block text-[11px] text-fg-3">{c.hint}</span>
              </button>
            ))}
          </div>
          <button className={`${btn.ghost} mt-2`} onClick={() => setStep(1)}>
            <ChevronLeft className="size-3.5" aria-hidden /> Back
          </button>
        </div>
      ) : null}

      {step === 3 && who && claim ? (
        <form
          className="pop-in grid gap-3 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => recordEvidence({ personId: who.id, panel, claim, method, reference: reference.trim(), expiresOn: expires || undefined }),
              'Saved. A second admin will approve or reject it.',
              reset,
            );
          }}
        >
          <p className="rounded-xl bg-surface-2 px-3 py-2 text-[12.5px] md:col-span-2">
            {claimOf(claim).icon} <b>{claimOf(claim).label}</b> for <b>{who.email ?? who.id.slice(0, 8)}</b> in {panelName(panel)}
          </p>
          <label className="text-[12.5px]">
            How did you check?
            <select value={method} onChange={(e) => setMethod(e.target.value)} className={input}>
              {METHODS.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[12.5px]">
            Proof runs out on (optional)
            <input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} className={input} />
          </label>
          <label className="text-[12.5px] md:col-span-2">
            Where is the proof kept? (a ticket or lookup number, no personal data)
            <input value={reference} onChange={(e) => setReference(e.target.value)} required minLength={3} className={input} placeholder="e.g. Registry lookup 5521" />
          </label>
          <div className="flex gap-2 md:col-span-2">
            <button type="button" className={btn.ghost} onClick={() => setStep(2)}>
              <ChevronLeft className="size-3.5" aria-hidden /> Back
            </button>
            <button className={`${btn.primary} ml-auto`} disabled={pending || reference.trim().length < 3}>
              <Sparkles className="size-4" aria-hidden /> Save for review
            </button>
          </div>
        </form>
      ) : null}
    </Box>
  );
}

type Column = 'pending' | 'approved' | 'rejected' | 'expiring';
const COLS: { key: Column; title: string; from: string; to: string }[] = [
  { key: 'pending', title: 'Waiting', from: '#fbbf24', to: '#f97316' },
  { key: 'approved', title: 'Approved', from: '#34d399', to: '#059669' },
  { key: 'expiring', title: 'Runs out soon', from: '#fb7185', to: '#e11d48' },
  { key: 'rejected', title: 'Rejected', from: '#94a3b8', to: '#64748b' },
];
const columnOf = (e: Evidence): Column => {
  if (e.status === 'pending') return 'pending';
  if (e.status === 'verified') {
    const d = daysUntil(e.expiresOn);
    return e.expired || (d !== null && d <= 30) ? 'expiring' : 'approved';
  }
  return 'rejected';
};

/** The proof board in four columns, and "My reviews": one proof at a time with A / R keys or a swipe. */
export function EvidenceBoard({
  items,
  meId,
  canReview,
  panelName,
}: {
  items: Evidence[];
  meId: string | null;
  canReview: boolean;
  panelName: (c: string) => string;
}) {
  const [tab, setTab] = useState<'board' | 'mine'>('board');
  const queue = items.filter((e) => e.status === 'pending' && e.recordedBy !== meId);
  return (
    <Box
      id="evidence"
      title="Proof board"
      icon={ShieldCheck}
      from="var(--v1-soft)"
      to="var(--v1)"
      hint="Whoever added a proof cannot approve it. Proofs that run out within 30 days move to the red column."
      action={
        <div className="flex gap-1.5">
          <button className={pill(tab === 'board')} onClick={() => setTab('board')}>
            Board
          </button>
          {canReview ? (
            <button className={pill(tab === 'mine')} onClick={() => setTab('mine')}>
              <Inbox className="size-3.5" aria-hidden /> My reviews <b>{queue.length}</b>
            </button>
          ) : null}
        </div>
      }
    >
      {tab === 'board' ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {COLS.map((c) => {
            const list = items.filter((e) => columnOf(e) === c.key);
            return (
              <div key={c.key} className="rounded-2xl bg-surface-2/70 p-2">
                <p className="mb-2 flex items-center gap-2 px-1 text-[12.5px] font-semibold text-fg">
                  <span className="size-2.5 rounded-full" style={{ background: `linear-gradient(135deg, ${c.from}, ${c.to})` }} aria-hidden />
                  {c.title}
                  <span className="ml-auto rounded-full bg-surface px-2 text-[11px] text-fg-2">{list.length}</span>
                </p>
                <ul className="max-h-[360px] space-y-1.5 overflow-y-auto">
                  {list.map((e) => (
                    <EvidenceCard key={e.id} e={e} mine={e.recordedBy === meId} canReview={canReview} panelName={panelName} />
                  ))}
                  {!list.length ? <li className="px-1 py-3 text-center text-[11.5px] text-fg-3">Empty</li> : null}
                </ul>
              </div>
            );
          })}
        </div>
      ) : (
        <ReviewQueue queue={queue} panelName={panelName} />
      )}
    </Box>
  );
}

function EvidenceCard({ e, mine, canReview, panelName }: { e: Evidence; mine: boolean; canReview: boolean; panelName: (c: string) => string }) {
  const c = claimOf(e.claim);
  const d = daysUntil(e.expiresOn);
  const [note, setNote] = useState('');
  const { pending, run } = useRun();
  return (
    <li className="rise rounded-xl border border-border bg-surface p-2 text-[12px] shadow-soft">
      <div className="flex items-center gap-2">
        <span className="grid size-7 place-items-center rounded-lg text-base" style={{ background: `linear-gradient(135deg, ${mixIn(c.from, 20)}, ${mixIn(c.to, 20)})` }} aria-hidden>
          {c.icon}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-fg">{c.label}</p>
          <p className="truncate text-[11px] text-fg-3">
            <span style={{ color: tones(e.panel)[1] }}>{panelName(e.panel)}</span> ·{' '}
            <Link className="font-mono underline" href={`/panellists/${e.personId}`}>
              {e.personId.slice(0, 8)}
            </Link>
          </p>
        </div>
      </div>
      <p className="mt-1 truncate text-[11px] text-fg-2" title={e.reference}>
        {METHODS.find((m) => m.key === e.method)?.label ?? e.method} · {e.reference}
      </p>
      {e.expiresOn ? (
        <p className={`text-[11px] ${d !== null && d <= 30 ? 'font-semibold text-[#be123c]' : 'text-fg-3'}`}>
          {e.expired || (d !== null && d < 0) ? `Ran out on ${e.expiresOn}` : `Runs out in ${d} days`}
        </p>
      ) : null}
      {e.decisionNote ? <p className="text-[11px] text-fg-3">“{e.decisionNote}”</p> : null}
      {canReview && e.status === 'pending' ? (
        mine ? (
          <p className="mt-1 text-[11px] text-[#b45309]">Waiting for a second admin</p>
        ) : (
          <div className="mt-1.5 flex gap-1">
            <input value={note} onChange={(x) => setNote(x.target.value)} placeholder="Note" aria-label="Note" className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 py-1 text-[11.5px]" />
            <button className="rounded-lg bg-[#10b981] px-2 text-white disabled:opacity-40" disabled={pending || note.trim().length < 3} onClick={() => run(() => decideEvidence(e.id, 'verified', note), 'Approved')} aria-label="Approve">
              <Check className="size-3.5" />
            </button>
            <button className="rounded-lg bg-[#e11d48] px-2 text-white disabled:opacity-40" disabled={pending || note.trim().length < 3} onClick={() => run(() => decideEvidence(e.id, 'rejected', note), 'Rejected')} aria-label="Reject">
              <X className="size-3.5" />
            </button>
          </div>
        )
      ) : null}
      {canReview && e.status === 'verified' ? (
        <details className="mt-1">
          <summary className="cursor-pointer text-[11px] text-fg-3">Revoke…</summary>
          <div className="mt-1 flex gap-1">
            <input value={note} onChange={(x) => setNote(x.target.value)} placeholder="Why" aria-label="Why" className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 py-1 text-[11.5px]" />
            <button className={btn.ghost} disabled={pending || note.trim().length < 3} onClick={() => run(() => decideEvidence(e.id, 'revoke', note), 'Revoked')}>
              Revoke
            </button>
          </div>
        </details>
      ) : null}
    </li>
  );
}

function ReviewQueue({ queue, panelName }: { queue: Evidence[]; panelName: (c: string) => string }) {
  const [i, setI] = useState(0);
  const [note, setNote] = useState('Checked the reference');
  const [dx, setDx] = useState(0);
  const start = useRef<number | null>(null);
  const { pending, run } = useRun();
  const e = queue[Math.min(i, queue.length - 1)];
  const decide = (d: 'verified' | 'rejected') => {
    if (!e || pending || note.trim().length < 3) return;
    run(() => decideEvidence(e.id, d, note), d === 'verified' ? 'Approved ✓' : 'Rejected', () => setDx(0));
  };
  useEffect(() => {
    const on = (k: KeyboardEvent) => {
      if ((k.target as HTMLElement)?.tagName === 'INPUT') return;
      if (k.key === 'a' || k.key === 'A') decide('verified');
      if (k.key === 'r' || k.key === 'R') decide('rejected');
      if (k.key === 'ArrowRight') setI((x) => Math.min(queue.length - 1, x + 1));
      if (k.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });
  if (!e)
    return (
      <div className="pop-in grid place-items-center rounded-2xl bg-[#ecfdf5] py-10 text-center">
        <span className="float-icon text-4xl" aria-hidden>
          🎉
        </span>
        <p className="mt-2 font-semibold text-[#047857]">Nothing waiting for you</p>
        <p className="text-[12px] text-[#047857]">Proofs you added yourself go to someone else.</p>
      </div>
    );
  const c = claimOf(e.claim);
  return (
    <div className="mx-auto max-w-md">
      <p className="mb-2 text-center text-[12px] text-fg-3">
        {Math.min(i, queue.length - 1) + 1} of {queue.length} · press <kbd className="rounded border border-border px-1">A</kbd> approve,{' '}
        <kbd className="rounded border border-border px-1">R</kbd> reject · on a phone, swipe right or left
      </p>
      <div
        className="relative touch-pan-y select-none rounded-3xl border border-border bg-surface p-5 shadow-lg transition-transform"
        style={{
          transform: `translateX(${dx}px) rotate(${dx / 25}deg)`,
          background: dx > 60 ? '#ecfdf5' : dx < -60 ? '#fff1f2' : undefined,
        }}
        onPointerDown={(x) => (start.current = x.clientX)}
        onPointerMove={(x) => start.current !== null && setDx(x.clientX - start.current)}
        onPointerUp={() => {
          start.current = null;
          if (dx > 110) decide('verified');
          else if (dx < -110) decide('rejected');
          else setDx(0);
        }}
        onPointerCancel={() => {
          start.current = null;
          setDx(0);
        }}
      >
        <span className="float-icon mx-auto mb-2 grid size-16 place-items-center rounded-3xl text-3xl shadow" style={{ background: `linear-gradient(135deg, ${c.from}, ${c.to})` }} aria-hidden>
          {c.icon}
        </span>
        <p className="text-center text-lg font-bold text-fg">{c.label}</p>
        <p className="text-center text-[12.5px] text-fg-3">
          {panelName(e.panel)} ·{' '}
          <Link className="font-mono underline" href={`/panellists/${e.personId}`}>
            {e.personId.slice(0, 8)}
          </Link>
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
          <div className="rounded-xl bg-surface-2 p-2">
            <dt className="text-fg-3">Checked by</dt>
            <dd className="font-semibold">{METHODS.find((m) => m.key === e.method)?.label ?? e.method}</dd>
          </div>
          <div className="rounded-xl bg-surface-2 p-2">
            <dt className="text-fg-3">Runs out</dt>
            <dd className="font-semibold">{e.expiresOn ?? 'Never'}</dd>
          </div>
          <div className="col-span-2 rounded-xl bg-surface-2 p-2">
            <dt className="text-fg-3">Proof kept at</dt>
            <dd className="font-semibold">{e.reference}</dd>
          </div>
        </dl>
      </div>
      <input value={note} onChange={(x) => setNote(x.target.value)} aria-label="Note for the trail" className={`${input} mt-3`} />
      <div className="mt-2 flex items-center gap-2">
        <button className={btn.ghost} onClick={() => setI((x) => Math.max(0, x - 1))} aria-label="Previous">
          <ChevronLeft className="size-4" />
        </button>
        <button className="flex-1 rounded-xl bg-gradient-to-r from-[#fb7185] to-[#e11d48] py-2 text-sm font-semibold text-white shadow disabled:opacity-40" disabled={pending} onClick={() => decide('rejected')}>
          <X className="mr-1 inline size-4" aria-hidden /> Reject (R)
        </button>
        <button className="flex-1 rounded-xl bg-gradient-to-r from-[#34d399] to-[#059669] py-2 text-sm font-semibold text-white shadow disabled:opacity-40" disabled={pending} onClick={() => decide('verified')}>
          <Check className="mr-1 inline size-4" aria-hidden /> Approve (A)
        </button>
        <button className={btn.ghost} onClick={() => setI((x) => Math.min(queue.length - 1, x + 1))} aria-label="Next">
          <ChevronRight className="size-4" />
        </button>
      </div>
    </div>
  );
}
