'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  Circle,
  GitCompare,
  History,
  Network as NetworkIcon,
  Plus,
  Radio,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { btn, fmt, fmtDate, input, pill } from '@/components/ui';
import { RequestDownloadButton } from '@/components/download-request';
import { CountUp, Ring } from '@/components/dashboard/fx';
import { TopicInfo } from '@/components/screen-info';
import { DownloadMenu } from '@/components/files';
import { PANEL_TONES } from '@/lib/panel-tones';
import { unwrap } from '@/lib/result';
import { createPanelAction } from '../panels/actions';
import { decideScheduleAction, draftScheduleAction } from './actions';
import { LIGHT, checklist, daysSince, lightOf, overdue, type Light, type Network } from './model';
import { Uploader } from './upload';
import { PushSetup, partnerGuide } from './push';

const tone = (p: string) => PANEL_TONES[p] ?? (['var(--v2-soft)', 'var(--v2-ink)'] as [string, string]);
type Tab = 'upload' | 'push' | 'compare' | 'history' | 'setup';
const TABS: { key: Tab; label: string; icon: typeof Upload }[] = [
  { key: 'upload', label: 'Upload a file', icon: Upload },
  { key: 'push', label: 'Live push', icon: Radio },
  { key: 'compare', label: 'Compare', icon: GitCompare },
  { key: 'history', label: 'History', icon: History },
  { key: 'setup', label: 'Checklist & schedule', icon: CalendarClock },
];

export function NetworksBoard({
  networks,
  panels,
  canEdit,
  meId,
}: {
  networks: Network[];
  panels: { panel: string; name: string; members: number }[];
  canEdit: boolean;
  meId: string | null;
}) {
  const [q, setQ] = useState('');
  const [only, setOnly] = useState<Light | null>(null);
  const [pick, setPick] = useState(networks[0]?.panel ?? null);
  const [tab, setTab] = useState<Tab>('upload');
  const [adding, setAdding] = useState(false);
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);
  const shown = useMemo(
    () =>
      networks.filter(
        (n) => (!only || lightOf(n) === only) && (!q.trim() || `${n.name} ${n.panel}`.toLowerCase().includes(q.trim().toLowerCase())),
      ),
    [networks, q, only],
  );
  const n = networks.find((x) => x.panel === pick) ?? null;
  const late = networks.filter((x) => x.liveApproved && overdue(x).late);
  const week = networks.reduce(
    (s, x) => s + x.batches.filter((b) => (daysSince(b.receivedAt) ?? 99) < 7).reduce((a, b) => a + b.records, 0),
    0,
  );

  return (
    <div className="space-y-5">
      {/* Steps a new network goes through. */}
      <ol className="grid gap-2 rounded-3xl border border-border bg-gradient-to-r from-[var(--p1)] via-surface to-[var(--p3)] p-3 sm:grid-cols-5">
        {[
          ['🧩', 'Add the network', 'Name and website'],
          ['✅', 'Approve live sync', 'On Panel connections'],
          ['❓', 'Send questions', 'File or live push'],
          ['👥', 'Members & answers', 'Check first, then import'],
          ['🔗', 'Map questions', 'On the Mapping workbench'],
        ].map(([icon, t, h], i) => (
          <li key={t} className="rise flex items-center gap-2" style={{ animationDelay: `${i * 60}ms` }}>
            <span className="grid size-9 shrink-0 place-items-center rounded-2xl bg-surface text-lg shadow-soft" aria-hidden>
              {icon}
            </span>
            <span>
              <span className="block text-[12.5px] font-semibold text-fg">
                {i + 1}. {t}
              </span>
              <span className="block text-[11px] text-fg-3">{h}</span>
            </span>
          </li>
        ))}
      </ol>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { label: 'Networks', value: networks.length, from: 'var(--v1-soft)', to: 'var(--v1)' },
          { label: 'Members from networks', value: networks.reduce((s, x) => s + x.members, 0), from: '#34d399', to: '#059669' },
          { label: 'Records in the last 7 days', value: week, from: '#38bdf8', to: '#0ea5e9' },
          { label: 'Need attention', value: late.length, from: '#fb7185', to: '#e11d48' },
        ].map((s, i) => (
          <div key={s.label} className="rise relative overflow-hidden rounded-3xl border border-border bg-surface p-4 shadow-soft" style={{ animationDelay: `${i * 60}ms` }}>
            <span className="absolute inset-x-0 top-0 h-1.5" style={{ background: `linear-gradient(90deg, ${s.from}, ${s.to})` }} />
            <CountUp value={s.value} className="block text-2xl font-bold text-fg" />
            <span className="text-[12px] text-fg-3">{s.label}</span>
          </div>
        ))}
      </section>

      {late.length ? (
        <div className="pop-in flex flex-wrap items-center gap-3 rounded-2xl border border-[#fecdd3] bg-[#fff1f2] p-3 text-[13px]">
          <AlertTriangle className="size-5 text-[#e11d48]" aria-hidden />
          <span className="flex-1 text-[#9f1239]">
            {late.map((x) => {
              const o = overdue(x);
              return `${x.name}: ${o.days === null ? 'no data yet' : `no data for ${o.days} days`} (expected every ${o.limit})`;
            }).join(' · ')}
          </span>
          <button className={btn.secondary} onClick={() => (setOnly('red'), setPick(late[0]!.panel))}>
            Show
          </button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface/80 p-3 shadow-soft backdrop-blur">
        <label className="relative min-w-[12rem] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-3" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search networks" className="w-full rounded-xl border border-border bg-surface py-2 pr-3 pl-9 text-[13px]" />
        </label>
        <button className={pill(!only)} onClick={() => setOnly(null)}>
          All
        </button>
        {(['red', 'amber', 'green', 'grey'] as const).map((l) => (
          <button key={l} className={pill(only === l)} onClick={() => setOnly(only === l ? null : l)}>
            <span className="size-2 rounded-full" style={{ background: LIGHT[l].to }} aria-hidden /> {LIGHT[l].word}
          </button>
        ))}
        <span className="ml-auto flex items-center gap-1.5">
          {canEdit ? (
            <button className={btn.primary} onClick={() => setAdding(true)}>
              <Plus className="size-4" aria-hidden /> Add a network
            </button>
          ) : null}
          <TopicInfo
            title="Networks"
            align="right"
            help={{
              why: 'Some panel networks run on other software. This page brings their members, questions and answers into MADP without a developer on our side.',
              where: 'Files and pushes go into an encrypted inbox for that network. The normal sync reads it, so duplicate matching, consent, minors, segments and the audit log work as for T2O, MFR and MHO.',
              how: [
                'Add the network, then approve live sync on Panel connections (it holds real personal data).',
                'Upload questions first, then members, then answers. Always check the file first; nothing is saved until every row is fine.',
                'Or make a push key and send the partner the guide, so their system sends data by itself.',
                'New questions then wait on the Mapping workbench.',
              ],
            }}
          />
        </span>
      </div>

      {networks.length === 0 ? (
        <div className="pop-in grid place-items-center rounded-3xl border border-dashed border-border bg-surface p-10 text-center">
          <span className="float-icon grid size-16 place-items-center rounded-3xl bg-gradient-to-br from-[var(--v1-soft)] to-[var(--v3)] text-white shadow-lg">
            <NetworkIcon className="size-8" aria-hidden />
          </span>
          <p className="mt-3 text-lg font-bold text-fg">No networks yet</p>
          <p className="max-w-md text-[13px] text-fg-3">Add a partner network that runs on other software. It takes a minute, and nothing is imported until you approve live sync.</p>
          {canEdit ? (
            <button className={`${btn.primary} mt-3`} onClick={() => setAdding(true)}>
              <Plus className="size-4" aria-hidden /> Add your first network
            </button>
          ) : null}
        </div>
      ) : (
        <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((x, i) => {
            const l = LIGHT[lightOf(x)];
            const steps = checklist(x);
            const doneN = steps.filter((s) => s.done).length;
            const d = daysSince(x.lastReceivedAt);
            return (
              <button
                key={x.panel}
                onClick={() => setPick(x.panel)}
                className={`rise relative overflow-hidden rounded-3xl border bg-surface p-4 text-left shadow-soft transition hover:-translate-y-1 hover:shadow-lg ${pick === x.panel ? 'border-accent ring-2 ring-accent/30' : 'border-border'}`}
                style={{ animationDelay: `${i * 60}ms` }}
              >
                <span className="absolute inset-x-0 top-0 h-1.5" style={{ background: `linear-gradient(90deg, ${tone(x.panel)[0]}, ${tone(x.panel)[1]})` }} />
                <div className="flex items-center gap-3">
                  <Ring value={doneN} max={steps.length} size={64} stroke={7} from={l.from} to={l.to} label={`${doneN} of ${steps.length} steps done`}>
                    <span className="text-[13px] font-bold text-fg">
                      {doneN}/{steps.length}
                    </span>
                  </Ring>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-bold text-fg">{x.name}</p>
                    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white" style={{ background: `linear-gradient(90deg, ${l.from}, ${l.to})` }}>
                      {l.word}
                    </span>
                    <p className="mt-1 text-[11.5px] text-fg-3">
                      {fmt(x.members)} members · {d === null ? 'no data yet' : d === 0 ? 'data today' : `last data ${d} days ago`}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
          {!shown.length ? <p className="text-[13px] text-fg-3">No network matches.</p> : null}
        </section>
      )}

      {n ? (
        <section className="rise rounded-3xl border border-border bg-surface p-4 shadow-soft">
          <header className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="flex-1 text-[17px] font-bold text-fg">{n.name}</h2>
            <RequestDownloadButton
              className={btn.ghost}
              title={`Partner guide for ${n.name}`}
              payload={() => ({
                target: 'text',
                screen: 'networks',
                title: `Partner guide, ${n.name}`,
                name: `madp-partner-guide-${n.panel}.md`,
                content: partnerGuide(n, origin || window.location.origin),
              })}
            >
              <BookOpen className="size-4" aria-hidden /> Partner guide
            </RequestDownloadButton>
          </header>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {TABS.map((t) => (
              <button key={t.key} className={pill(tab === t.key)} onClick={() => setTab(t.key)}>
                <t.icon className="size-3.5" aria-hidden /> {t.label}
              </button>
            ))}
          </div>
          {tab === 'upload' ? (
            n.liveApproved && canEdit ? (
              <Uploader key={n.panel} n={n} />
            ) : (
              <Blocked n={n} canEdit={canEdit} />
            )
          ) : null}
          {tab === 'push' ? <PushSetup n={n} origin={origin} canEdit={canEdit} /> : null}
          {tab === 'compare' ? <Compare n={n} panels={panels} /> : null}
          {tab === 'history' ? <HistoryTab n={n} /> : null}
          {tab === 'setup' ? <Setup n={n} canEdit={canEdit} meId={meId} /> : null}
        </section>
      ) : null}

      {adding ? <AddNetwork onClose={() => setAdding(false)} /> : null}
    </div>
  );
}

function Blocked({ n, canEdit }: { n: Network; canEdit: boolean }) {
  return (
    <div className="rounded-2xl border border-[#fde68a] bg-[#fffbeb] p-4 text-[13px] text-[#92400e]">
      {!canEdit
        ? 'Only a Super Admin on every brand can bring in network data.'
        : `Approve live sync for ${n.name} on Panel connections first. The files hold real personal data, so nothing is accepted before that.`}
      {canEdit ? (
        <Link className={`${btn.secondary} ml-2`} href="/panel-connections">
          Open Panel connections
        </Link>
      ) : null}
    </div>
  );
}

/** The network next to T2O, MFR and MHO, and how many of its members are already in each (same person). */
function Compare({ n, panels }: { n: Network; panels: { panel: string; name: string; members: number }[] }) {
  const max = Math.max(1, ...panels.map((p) => p.members));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div>
        <p className="mb-2 text-[12.5px] font-semibold text-fg-2">Members per panel</p>
        <ul className="space-y-2">
          {panels.map((p, i) => (
            <li key={p.panel} className="grid grid-cols-[6rem_1fr_4rem] items-center gap-2 text-[12px]">
              <span className={`truncate ${p.panel === n.panel ? 'font-bold text-fg' : 'text-fg-2'}`}>{p.name}</span>
              <span className="h-3 rounded-full bg-surface-2">
                <span className="grow-x block h-3 rounded-full" style={{ width: `${(p.members / max) * 100}%`, background: `linear-gradient(90deg, ${tone(p.panel)[0]}, ${tone(p.panel)[1]})`, animationDelay: `${i * 60}ms` }} />
              </span>
              <span className="text-right font-mono">{fmt(p.members)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="mb-2 text-[12.5px] font-semibold text-fg-2">Already a member elsewhere (same person)</p>
        {n.overlap.length ? (
          <ul className="space-y-1.5">
            {n.overlap.map((o) => (
              <li key={o.panel} className="flex items-center gap-2 rounded-xl border border-border px-2.5 py-1.5 text-[12.5px]">
                <span className="size-2.5 rounded-full" style={{ background: tone(o.panel)[1] }} aria-hidden />
                <span className="flex-1">{panels.find((p) => p.panel === o.panel)?.name ?? o.panel.toUpperCase()}</span>
                <b>{fmt(o.members)}</b>
                <span className="text-fg-3">{n.members ? `${Math.round((o.members / n.members) * 100)}%` : ''}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl bg-surface-2 p-3 text-[12.5px] text-fg-3">
            {n.members ? 'None of its members is in another panel.' : 'Shown after the first sync of its members.'}
          </p>
        )}
        <p className="mt-2 text-[11px] text-fg-3">Found by the normal identity matching after each sync. Counts only; open Identity review to decide unsure matches.</p>
      </div>
    </div>
  );
}

function HistoryTab({ n }: { n: Network }) {
  if (!n.batches.length) return <p className="rounded-xl bg-surface-2 p-4 text-[13px] text-fg-3">Nothing received yet.</p>;
  return (
    <div>
      <div className="mb-2 flex justify-end">
        <DownloadMenu
          screen="networks"
          title={`${n.name}: uploads and pushes`}
          columns={[
            { key: 'batch', label: 'Batch' },
            { key: 'from', label: 'From' },
            { key: 'kind', label: 'Holds' },
            { key: 'records', label: 'Records', type: 'number' },
            { key: 'at', label: 'Received', type: 'date' },
          ]}
          rows={n.batches.map((b) => ({ batch: b.batch, from: b.source === 'push' ? 'Live push' : 'Upload', kind: b.kind, records: b.records, at: b.receivedAt }))}
        />
      </div>
      <ol className="relative space-y-2 border-l-2 border-border pl-4">
        {n.batches.map((b) => (
          <li key={b.batch} className="relative text-[12.5px]">
            <span className="absolute top-1 -left-[1.4rem] grid size-4 place-items-center rounded-full bg-gradient-to-br from-[var(--v1-soft)] to-[var(--v1)] text-white">
              {b.source === 'push' ? <Radio className="size-2.5" aria-hidden /> : <Upload className="size-2.5" aria-hidden />}
            </span>
            <span className="font-semibold text-fg">{fmt(b.records)} records</span> · {b.kind} · {b.source === 'push' ? 'live push' : 'upload'}
            <span className="block text-[11px] text-fg-3">
              {fmtDate(b.receivedAt)} · <span className="font-mono">{b.batch}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Setup({ n, canEdit, meId }: { n: Network; canEdit: boolean; meId: string | null }) {
  const [days, setDays] = useState(7);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<unknown>, ok: string) =>
    start(async () => {
      try {
        await fn();
        toast.success(ok);
      } catch (e) {
        toast.error((e as Error).message);
      }
    });
  const s = n.schedule;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ul className="space-y-1.5">
        {checklist(n).map((c) => (
          <li key={c.key} className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-[13px] ${c.done ? 'border-[#a7f3d0] bg-[#ecfdf5]' : 'border-border'}`}>
            {c.done ? <CheckCircle2 className="size-4 text-[#059669]" aria-hidden /> : <Circle className="size-4 text-fg-3" aria-hidden />}
            <span className="flex-1">{c.label}</span>
            {c.key === 'mapped' && n.pendingMappings ? <span className="text-[11.5px] text-[#b45309]">{n.pendingMappings} waiting</span> : null}
            {!c.done && c.href ? (
              <Link className={btn.ghost} href={c.href}>
                Open
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
      <div className="rounded-2xl border border-border p-3">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-fg">
          <CalendarClock className="size-4 text-[var(--v2)]" aria-hidden /> Upload schedule
        </p>
        <p className="text-[11.5px] text-fg-3">
          How often this network should send data. When it is late, this page shows a red alert. A second Super Admin approves it; it imports and
          sends nothing by itself.
        </p>
        {s ? (
          <div className={`mt-2 flex flex-wrap items-center gap-2 rounded-xl px-2.5 py-2 text-[12.5px] ${s.status === 'approved' ? 'bg-[#ecfdf5] text-[#047857]' : s.status === 'draft' ? 'bg-[#fffbeb] text-[#92400e]' : 'bg-surface-2 text-fg-3'}`}>
            <span className="flex-1">
              Every {s.everyDays} days · {s.status === 'draft' ? 'waiting for approval' : s.status}
            </span>
            {s.status === 'draft' && canEdit ? (
              s.createdBy === meId ? (
                <span className="text-[11.5px]">Another Super Admin approves</span>
              ) : (
                <>
                  <button className="rounded-lg bg-[#10b981] px-2 py-1 text-white" disabled={pending} onClick={() => run(() => unwrap(decideScheduleAction(s.id, 'approve')), 'Schedule approved')} aria-label="Approve">
                    <Check className="size-3.5" />
                  </button>
                  <button className="rounded-lg bg-[#e11d48] px-2 py-1 text-white" disabled={pending} onClick={() => run(() => unwrap(decideScheduleAction(s.id, 'reject')), 'Schedule rejected')} aria-label="Reject">
                    <X className="size-3.5" />
                  </button>
                </>
              )
            ) : null}
          </div>
        ) : (
          <p className="mt-2 text-[12px] text-fg-3">No schedule: the alert shows after 7 days with no data.</p>
        )}
        {canEdit ? (
          <div className="mt-3 flex items-center gap-2 text-[12.5px]">
            Expect data every
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-lg border border-border bg-surface px-1.5 py-1">
              {[1, 3, 7, 14, 30, 60, 90].map((d) => (
                <option key={d} value={d}>
                  {d} {d === 1 ? 'day' : 'days'}
                </option>
              ))}
            </select>
            <button className={btn.secondary} disabled={pending} onClick={() => run(() => unwrap(draftScheduleAction(n.panel, days, '')), 'Saved. Another Super Admin has to approve it.')}>
              Save as draft
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Add a network right here: name, short name, website, reason. Live sync is approved separately. */
function AddNetwork({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(1);
  const [f, setF] = useState({ name: '', shortName: '', code: '', host: '', reason: '' });
  const [pending, start] = useTransition();
  const [made, setMade] = useState<string | null>(null);
  const code = (f.code || f.shortName).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12);
  const ok1 = f.name.trim().length >= 2 && f.shortName.trim().length >= 2 && code.length >= 2;
  const ok2 = /^([a-z0-9-]{1,63}\.)+[a-z]{2,63}$/i.test(f.host.trim()) && f.reason.trim().length >= 5;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[80] grid place-items-center p-4" role="dialog" aria-modal aria-label="Add a network">
      <button className="absolute inset-0" style={{ background: 'rgba(15,23,42,0.45)' }} aria-label="Close" onClick={onClose} />
      <div className="pop-in relative w-full max-w-lg rounded-3xl border border-border p-5 shadow-2xl" style={{ background: 'var(--surface)' }}>
        <div className="mb-3 flex items-center gap-2">
          <span className="grid size-10 place-items-center rounded-2xl bg-gradient-to-br from-[var(--v1-soft)] to-[var(--v3)] text-white shadow">
            <NetworkIcon className="size-5" aria-hidden />
          </span>
          <h2 className="flex-1 text-[16px] font-bold text-fg">Add a network</h2>
          <button className={btn.ghost} onClick={onClose} aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        {made ? (
          <div className="text-center">
            <p className="text-4xl" aria-hidden>
              🎉
            </p>
            <p className="mt-1 text-[15px] font-semibold text-fg">{f.name} is added</p>
            <p className="text-[12.5px] text-fg-3">Next, a Super Admin approves live sync for it on Panel connections. Then you can upload files or make a push key here.</p>
            <div className="mt-3 flex justify-center gap-2">
              <Link className={btn.primary} href="/panel-connections">
                Approve live sync
              </Link>
              <button className={btn.ghost} onClick={onClose}>
                Later
              </button>
            </div>
          </div>
        ) : step === 1 ? (
          <div className="grid gap-2 text-[12.5px]">
            <label>
              Network name
              <input className={input} value={f.name} onChange={set('name')} placeholder="e.g. Opinion Hub India" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label>
                Short name (2-12)
                <input className={input} value={f.shortName} onChange={set('shortName')} maxLength={12} placeholder="OHI" />
              </label>
              <label>
                Code (letters, digits)
                <input className={input} value={f.code || code} onChange={set('code')} maxLength={12} />
              </label>
            </div>
            <button className={`${btn.primary} mt-1 justify-self-end`} disabled={!ok1} onClick={() => setStep(2)}>
              Next
            </button>
          </div>
        ) : (
          <div className="grid gap-2 text-[12.5px]">
            <label>
              Its website (host name)
              <input className={input} value={f.host} onChange={set('host')} placeholder="www.example.com" />
            </label>
            <label>
              Why are you adding it? (kept in the audit log)
              <input className={input} value={f.reason} onChange={set('reason')} placeholder="New partner network from January" />
            </label>
            <div className="mt-1 flex justify-between">
              <button className={btn.ghost} onClick={() => setStep(1)}>
                Back
              </button>
              <button
                className={btn.primary}
                disabled={!ok2 || pending}
                onClick={() =>
                  start(async () => {
                    try {
                      await unwrap(
                        createPanelAction({ code, name: f.name.trim(), shortName: f.shortName.trim(), sourceType: 'inbox', origins: [f.host.trim().toLowerCase()], reason: f.reason.trim() }),
                      );
                      setMade(code);
                    } catch (e) {
                      toast.error((e as Error).message);
                    }
                  })
                }
              >
                <Plus className="size-4" aria-hidden /> Add the network
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
