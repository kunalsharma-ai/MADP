'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { BellRing, Download, ExternalLink, Filter, ShieldCheck, UserRound, Users, X } from 'lucide-react';
import { btn, fmt, pill } from '@/components/ui';
import { RequestDownloadButton } from '@/components/download-request';
import { draftQualityReminder, loadMembers, loadTrustCard } from './actions';
import { CHECK_HELP, LIGHT, claimOf, type Light, type MemberRow, type PanelQuality, type TrustCard } from './model';
import { Box, LightBadge, useRun } from './parts';

/** Members with a traffic light, filter chips, a bulk tray and the trust card. Masked ids only; each card look is audited. */
export function MembersPanel({
  p,
  check,
  setCheck,
  panelName,
  canComms,
}: {
  p: PanelQuality;
  check: string | null;
  setCheck: (c: string | null) => void;
  panelName: (c: string) => string;
  canComms: boolean;
}) {
  const [light, setLight] = useState<Light | null>(p.lights.red ? 'red' : p.lights.amber ? 'amber' : null);
  const [rows, setRows] = useState<MemberRow[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [card, setCard] = useState<TrustCard | null>(null);
  const { pending, run } = useRun();

  useEffect(() => {
    setPicked(new Set());
    run(() => loadMembers(p.panel, check ? null : light, check), undefined, (d) => setRows(d.items));
  }, [p.panel, light, check]);

  const failingChecks = Object.entries(p.checks).filter(([, n]) => n > 0);
  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const csvFile = () => {
    const chosen = (rows ?? []).filter((r) => picked.has(r.personId));
    const csv = [
      'person_id,panel_id_masked,trust,light,problems,panel_quality_score,email_status,country',
      ...chosen.map((r) =>
        [r.personId, r.sourceMember, r.trust, r.light, r.failing.map((f) => CHECK_HELP[f]?.short ?? f).join(' | '), r.qualityScore ?? '', r.emailVerification, r.country ?? '']
          .map((v) => `"${String(v).replaceAll('"', '""')}"`)
          .join(','),
      ),
    ].join('\n');
    return {
      target: 'text' as const,
      screen: 'verification',
      title: `Members to look at, ${panelName(p.panel)}`,
      name: `quality-members-${p.panel.replace(/[^a-z0-9_-]/g, '')}.csv`,
      content: csv,
      rows: chosen.length,
    };
  };

  return (
    <Box
      id="members"
      title="Members to look at"
      icon={Users}
      from="#fb7185"
      to="#e11d48"
      hint={`${panelName(p.panel)} · every member starts at 100 trust and loses points for each problem. Lowest first, masked ids only.`}
    >
      <div className="mb-3 grid grid-cols-3 gap-2">
        {(['green', 'amber', 'red'] as const).map((l) => (
          <button
            key={l}
            onClick={() => {
              setCheck(null);
              setLight(light === l && !check ? null : l);
            }}
            className={`rounded-2xl border p-2.5 text-left transition hover:-translate-y-0.5 ${LIGHT[l].soft} ${light === l && !check ? 'ring-2 ring-offset-1' : ''}`}
          >
            <span className="flex items-center gap-1.5 text-[11.5px] font-semibold">
              <span className="size-2.5 rounded-full" style={{ background: LIGHT[l].to }} aria-hidden />
              {l === 'green' ? 'Good (80+)' : l === 'amber' ? 'Check (60-79)' : 'Fix (under 60)'}
            </span>
            <span className="text-xl font-bold">{fmt(p.lights[l])}</span>
          </button>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <Filter className="size-3.5 text-fg-3" aria-hidden />
        <button className={pill(!check)} onClick={() => setCheck(null)}>
          All problems
        </button>
        {failingChecks.map(([k, n]) => (
          <button key={k} className={pill(check === k)} onClick={() => setCheck(k)} title={CHECK_HELP[k]?.how}>
            <span aria-hidden>{CHECK_HELP[k]?.icon}</span> {CHECK_HELP[k]?.short ?? k} <b>{fmt(n)}</b>
          </button>
        ))}
      </div>
      {rows === null ? (
        <p className="py-6 text-center text-[12.5px] text-fg-3">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="rounded-2xl bg-[#ecfdf5] py-6 text-center text-[13px] text-[#047857]">Nobody here. 🎉</p>
      ) : (
        <ul className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
          {rows.map((r, i) => (
            <li
              key={r.personId}
              className="rise flex items-center gap-2.5 rounded-2xl border border-border px-2.5 py-2 hover:border-accent/50"
              style={{ animationDelay: `${Math.min(i, 12) * 25}ms` }}
            >
              <input type="checkbox" className="size-4 accent-[var(--v1)]" checked={picked.has(r.personId)} onChange={() => toggle(r.personId)} aria-label={`Pick ${r.sourceMember}`} />
              <span
                className="grid size-9 shrink-0 place-items-center rounded-full text-[12px] font-bold text-white"
                style={{ background: `linear-gradient(135deg, ${LIGHT[r.light].from}, ${LIGHT[r.light].to})` }}
                title={`Trust ${r.trust} of 100`}
              >
                {r.trust}
              </span>
              <button className="min-w-0 flex-1 text-left" onClick={() => run(() => loadTrustCard(r.personId, p.panel), undefined, setCard)}>
                <span className="block font-mono text-[12.5px] text-fg">
                  {r.sourceMember} <span className="text-fg-3">· {r.country?.toUpperCase() ?? '—'}</span>
                </span>
                <span className="flex flex-wrap gap-1">
                  {r.failing.map((f) => (
                    <span key={f} className="rounded-full bg-surface-2 px-1.5 text-[10.5px] text-fg-2">
                      {CHECK_HELP[f]?.icon} {CHECK_HELP[f]?.short ?? f}
                    </span>
                  ))}
                </span>
              </button>
              <button className={btn.ghost} onClick={() => run(() => loadTrustCard(r.personId, p.panel), undefined, setCard)}>
                <UserRound className="size-3.5" aria-hidden /> Card
              </button>
            </li>
          ))}
        </ul>
      )}
      {picked.size && typeof document !== 'undefined'
        ? createPortal(
            <div className="slide-in fixed inset-x-3 bottom-4 z-[70] mx-auto flex max-w-2xl flex-wrap items-center gap-2 rounded-2xl border border-border p-2.5 shadow-2xl" style={{ background: 'var(--surface)' }}>
              <span className="rounded-full bg-gradient-to-r from-[var(--v1-ink)] to-[var(--v2)] px-2.5 py-1 text-[12px] font-semibold text-white">{picked.size} picked</span>
              <Link className={btn.secondary} href="/identity">
                <Users className="size-4" aria-hidden /> Identity review
              </Link>
              {canComms ? (
                <button
                  className={btn.secondary}
                  disabled={pending}
                  onClick={() => run(() => draftQualityReminder(p.panel), (d) => d.note)}
                >
                  <BellRing className="size-4" aria-hidden /> Reminder draft
                </button>
              ) : null}
              <RequestDownloadButton payload={csvFile} title={`${picked.size} ticked members (CSV)`}>
                <Download className="size-4" aria-hidden /> Download CSV
              </RequestDownloadButton>
              <button className={`${btn.ghost} ml-auto`} onClick={() => setPicked(new Set())} aria-label="Clear">
                <X className="size-4" aria-hidden />
              </button>
            </div>,
            document.body,
          )
        : null}
      {card ? <TrustDrawer card={card} panelName={panelName} onClose={() => setCard(null)} /> : null}
    </Box>
  );
}

function TrustDrawer({ card, panelName, onClose }: { card: TrustCard; panelName: (c: string) => string; onClose: () => void }) {
  const l = LIGHT[card.light];
  return createPortal(
    <div className="fixed inset-0 z-[80]" role="dialog" aria-modal aria-label="Member trust card" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <button className="absolute inset-0" style={{ background: 'rgba(15,23,42,0.4)' }} aria-label="Close" onClick={onClose} />
      <aside className="slide-in absolute top-0 right-0 h-full w-full max-w-md overflow-y-auto border-l border-border p-5 shadow-2xl" style={{ background: 'var(--surface)' }}>
        <div className="flex items-start gap-3">
          <span className="grid size-16 place-items-center rounded-2xl text-2xl font-bold text-white shadow-lg" style={{ background: `linear-gradient(135deg, ${l.from}, ${l.to})` }}>
            {card.trust}
          </span>
          <div className="flex-1">
            <p className="text-[12px] text-fg-3">{panelName(card.panel)} member</p>
            <p className="font-mono text-[15px] font-bold text-fg">{card.sourceMember}</p>
            <LightBadge light={card.light}>{l.word} · trust {card.trust}/100</LightBadge>
          </div>
          <button className={btn.ghost} onClick={onClose} aria-label="Close">
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <h4 className="mt-5 mb-1.5 text-[12px] font-semibold text-fg-2">Problems</h4>
        {card.failing.length ? (
          <ul className="space-y-1.5">
            {card.failing.map((f) => (
              <li key={f.check} className="rounded-xl border border-border p-2 text-[12.5px]">
                <span className="flex items-center gap-1.5 font-medium text-fg">
                  {CHECK_HELP[f.check]?.icon} {CHECK_HELP[f.check]?.short ?? f.label}
                  <span className="ml-auto rounded-full bg-[#fff1f2] px-1.5 text-[11px] font-semibold text-[#be123c]">−{f.points}</span>
                </span>
                <span className="text-[11.5px] text-fg-3">{CHECK_HELP[f.check]?.how ?? f.why}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl bg-[#ecfdf5] p-2 text-[12.5px] text-[#047857]">No problems. ✅</p>
        )}
        <h4 className="mt-5 mb-1.5 text-[12px] font-semibold text-fg-2">What the panel reported</h4>
        <dl className="grid grid-cols-3 gap-2 text-[12px]">
          {[
            ['E-mail', card.panelReported.email],
            ['Phone', card.panelReported.phone],
            ['Panel score', card.panelReported.qualityScore ?? '—'],
            ['Country', card.profile.country?.toUpperCase() ?? '—'],
            ['Age', card.profile.age ?? '—'],
            ['Time zone', card.profile.timezone ?? '—'],
          ].map(([k, v]) => (
            <div key={String(k)} className="rounded-xl bg-surface-2 p-2">
              <dt className="text-fg-3">{k}</dt>
              <dd className="truncate font-semibold text-fg">{String(v)}</dd>
            </div>
          ))}
        </dl>
        <h4 className="mt-5 mb-1.5 text-[12px] font-semibold text-fg-2">Proof on file</h4>
        {card.evidence.length ? (
          <ul className="space-y-1">
            {card.evidence.map((e) => (
              <li key={e.id} className="flex items-center gap-2 rounded-xl border border-border p-2 text-[12px]">
                <span aria-hidden>{claimOf(e.claim).icon}</span>
                {claimOf(e.claim).label}
                <span className="ml-auto text-fg-3">{e.expired ? 'expired' : e.status}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[12px] text-fg-3">None yet.</p>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          <Link className={btn.primary} href={`/panellists/${card.personId}`}>
            <ExternalLink className="size-4" aria-hidden /> Full profile
          </Link>
          <a className={btn.secondary} href="#evidence" onClick={onClose}>
            <ShieldCheck className="size-4" aria-hidden /> Add proof
          </a>
        </div>
        <p className="mt-4 text-[11px] text-fg-3">Opening this card is recorded in the audit log.</p>
      </aside>
    </div>,
    document.body,
  );
}
