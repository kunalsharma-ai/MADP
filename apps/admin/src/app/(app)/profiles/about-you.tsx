'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, ArrowRight, Lock, LockOpen } from 'lucide-react';
import type { AboutYouLock as LockView, AboutYouLockSegment } from '@madp/contracts';
import { aboutYouPrimaryAction } from '@/app/panel-actions';
import { Badge, btn, input } from '@/components/ui';

const SEGMENTS: Record<string, string> = {
  b2c: 'Consumer',
  b2b: 'Business Professional',
  b2cminor: 'Teen',
  minor: 'Teen',
  healthcareprofessional: 'Healthcare Professional',
  patient: 'Patient',
  caregiver: 'Caregiver',
  minorpatient: 'Teen patient',
};
const SOURCE: Record<
  AboutYouLockSegment['source'],
  { label: string; tone: 'teal' | 'neutral' | 'warn'; hint: string }
> = {
  primary: {
    label: 'Set as first',
    tone: 'teal',
    hint: 'The ticked "first" profiles. This is exactly what the panel uses.',
  },
  list: {
    label: 'About You list',
    tone: 'neutral',
    hint: 'No profile of this segment is set as first yet, so the panel uses its About You list.',
  },
  default: {
    label: 'Panel default',
    tone: 'neutral',
    hint: "No profile of this segment is set as first from here yet, so the panel's built-in default applies. Save once to make it exact.",
  },
  none: {
    label: 'No segment',
    tone: 'warn',
    hint: 'These profiles have no segment. No member has an empty segment, so nobody sees them and they lock nothing.',
  },
};

const segName = (s: AboutYouLockSegment) => (s.key ? (SEGMENTS[s.key] ?? s.category) : 'No segment');

function SegmentCard({ s, focus, canEdit }: { s: AboutYouLockSegment; focus: boolean; canEdit: boolean }) {
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [ticked, setTicked] = useState<Set<string>>(() => new Set(s.first.map((p) => p.id)));
  const [reason, setReason] = useState('');
  const src = SOURCE[s.source];
  const names = s.first.map((p) => p.name);

  const save = () =>
    start(async () => {
      const r = await aboutYouPrimaryAction({ category: s.category, ids: [...ticked], reason });
      if (!r.ok) return void toast.error(r.error);
      setReason('');
      setEditing(false);
      toast.success('Saved. Members get the new list from the next survey or profile they open.');
    });

  return (
    <div
      className={`rounded-2xl border p-4 ${focus ? 'border-accent/50 bg-[color-mix(in_oklab,var(--accent)_4%,var(--surface))]' : s.source === 'none' ? 'border-warn/40 bg-warn-soft/30' : 'border-border bg-surface'}`}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {s.source === 'none' ? <AlertTriangle className="size-4 text-warn" aria-hidden /> : null}
        <span className="text-[14px] font-semibold">{segName(s)}</span>
        {s.key ? <span className="font-mono text-[11px] text-fg-3">{s.category}</span> : null}
        <span title={src.hint}>
          <Badge tone={src.tone}>{src.label}</Badge>
        </span>
      </div>
      {s.source === 'none' ? (
        <div className="rounded-xl bg-surface-2/70 px-3 py-2 text-fg-2">
          {s.profiles.length} profile{s.profiles.length === 1 ? '' : 's'} without a segment:{' '}
          <b>{s.profiles.map((p) => `${p.name} (${p.slug})`).join(', ')}</b>. No member sees{' '}
          {s.profiles.length === 1 ? 'it' : 'them'}; give {s.profiles.length === 1 ? 'it' : 'them'} a segment
          on the panel or switch {s.profiles.length === 1 ? 'it' : 'them'} off.
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-2/70 px-3 py-2">
          <Lock className="size-4 text-warn" aria-hidden />
          <span>
            First: <b>{names.length ? names.join(', ') : 'nothing'}</b>
          </span>
          <ArrowRight className="size-3.5 text-fg-3" aria-hidden />
          <LockOpen className="size-4 text-teal" aria-hidden />
          <span>
            then {s.locked} other profile{s.locked === 1 ? '' : 's'} and surveys open
          </span>
        </div>
      )}
      {s.source !== 'none' && canEdit && !editing ? (
        <button className={`${btn.ghost} mt-2`} onClick={() => setEditing(true)}>
          Change what comes first…
        </button>
      ) : null}
      {editing ? (
        <div className="mt-3 grid gap-2">
          <p className="text-[12px] text-fg-3">Tick the profiles a member of this segment finishes first.</p>
          <div className="grid gap-1 sm:grid-cols-2">
            {s.profiles.map((p) => (
              <label key={p.id} className="flex min-w-0 items-center gap-2 text-[12.5px]">
                <input
                  type="checkbox"
                  checked={ticked.has(p.id)}
                  onChange={(e) =>
                    setTicked((t) => {
                      const n = new Set(t);
                      if (e.target.checked) n.add(p.id);
                      else n.delete(p.id);
                      return n;
                    })
                  }
                />
                <span className="truncate" title={p.slug}>
                  {p.name}
                </span>
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-56 grow text-[12px]">
              Reason (goes into the audit log)
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className={`${input} w-full`}
                placeholder="e.g. Teens fill School & learning first"
              />
            </label>
            <button
              className={btn.primary}
              disabled={pending || reason.trim().length < 5 || ticked.size === 0}
              onClick={save}
            >
              Save {ticked.size} first
            </button>
            <button
              className={btn.ghost}
              onClick={() => {
                setEditing(false);
                setTicked(new Set(s.first.map((p) => p.id)));
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The About You lock (Kunal, 18 Dec 2026: show what members really get, on T2O, MFR and MHO alike). Each segment's
 * "first" profiles are the panel's primary flags; changing them here writes the flags on the panel.
 */
export function AboutYouLock({ view, focus }: { view: LockView; focus?: string }) {
  const key = (focus ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const segs = [...view.segments].sort((a, b) => (a.key === key ? -1 : b.key === key ? 1 : 0));
  return (
    <div className="grid gap-4 p-5 text-[13px]">
      <p className="text-fg-2">
        A member must finish these profiles first. Until then the panel opens no survey and no other profile.
        {view.serverLock
          ? ' This panel also checks it on direct survey links and its API.'
          : ' On this panel the member screen enforces it; a direct survey link is not checked by the server.'}
      </p>
      <div className="grid gap-3 lg:grid-cols-2">
        {segs.map((s) => (
          <SegmentCard
            key={`${s.key}|${s.first.map((p) => p.id).join(',')}`}
            s={s}
            focus={s.key === key}
            canEdit={view.canEdit}
          />
        ))}
      </div>
    </div>
  );
}
