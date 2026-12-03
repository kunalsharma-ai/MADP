'use client';

import { useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { ArrowRight, Lock, LockOpen, Plus, X } from 'lucide-react';
import type { AboutYouView } from '@madp/contracts';
import { aboutYouSaveAction } from '@/app/panel-actions';
import { Badge, btn, fmtDate, input } from '@/components/ui';

const SEGMENTS: Record<string, string> = {
  b2c: 'Consumer',
  b2b: 'Business Professional',
  'b2c-minor': 'Teen',
  minor: 'Teen',
  'healthcare professional': 'Healthcare Professional',
  patient: 'Patient',
  'care giver': 'Caregiver',
  'minor patient': 'Teen patient',
};
const SOURCE: Record<string, string> = {
  default: 'Default list',
  brand: 'Brand list',
  category: 'Own list',
  primary: 'Profiles marked First',
};

/**
 * Picks profiles as chips. Each chip is one About You profile; a chip can hold several slugs when panels use different
 * names for the same profile (the first one a segment has is used).
 */
function ChipPicker({
  groups,
  onChange,
  options,
  disabled,
  label,
}: {
  groups: string[][];
  onChange: (g: string[][]) => void;
  options: { slug: string; name: string }[];
  disabled: boolean;
  label: string;
}) {
  const name = (slug: string) => options.find((o) => o.slug === slug)?.name ?? slug;
  const used = new Set(groups.flat());
  const left = options.filter((o) => !used.has(o.slug));
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {groups.length === 0 ? <span className="text-[12px] text-fg-3">Nothing locked</span> : null}
      {groups.map((g, i) => (
        <span
          key={g.join('|')}
          className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent-soft px-2.5 py-1 text-[12px] font-medium text-accent"
          title={g.length > 1 ? `Any of: ${g.join(', ')}` : g[0]}
        >
          <span className="num text-[10.5px] opacity-70">{i + 1}</span>
          {name(g[0])}
          {g.length > 1 ? <span className="text-[10.5px] opacity-70">+{g.length - 1}</span> : null}
          {!disabled ? (
            <button
              type="button"
              className="rounded-full p-0.5 hover:bg-accent/15"
              onClick={() => onChange(groups.filter((_, j) => j !== i))}
              aria-label={`Remove ${name(g[0])}`}
            >
              <X className="size-3" aria-hidden />
            </button>
          ) : null}
        </span>
      ))}
      {!disabled && left.length ? (
        <label className="inline-flex items-center gap-1 text-[12px]">
          <Plus className="size-3.5 text-fg-3" aria-hidden />
          <select
            className={`${input} h-7 w-44 py-0 text-[12px]`}
            value=""
            aria-label={`Add a profile to ${label}`}
            onChange={(e) => e.target.value && onChange([...groups, [e.target.value]])}
          >
            <option value="">Add a profile…</option>
            {left.map((o) => (
              <option key={o.slug} value={o.slug}>
                {o.name} ({o.slug})
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </div>
  );
}

/**
 * The About You lock (Kunal, 30 Nov 2026: easier to read and change). For each segment: the profiles a member finishes
 * first, and how many stay locked until then. Profiles are picked as chips, not typed.
 */
export function AboutYouLock({
  view,
  canEdit,
  focus,
}: {
  view: AboutYouView;
  canEdit: boolean;
  /** The segment shown on the page; its card comes first. */
  focus?: string;
}) {
  const [pending, start] = useTransition();
  const [useDefault, setUseDefault] = useState(!view.saved);
  const [brand, setBrand] = useState<string[][]>(view.saved ? view.groups : view.defaultGroups);
  const [own, setOwn] = useState<Record<string, string[][] | null>>(() =>
    Object.fromEntries(view.categories.map((c) => [c.category, c.ownGroups])),
  );
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState(false);

  const allProfiles = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of view.categories) for (const p of c.profiles) if (!m.has(p.slug)) m.set(p.slug, p.name);
    return [...m].map(([slug, name]) => ({ slug, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [view.categories]);
  const brandList = useDefault ? view.defaultGroups : brand;
  /** What a segment would lock with the lists on screen: the first slug of each group the segment has. */
  const preview = (c: AboutYouView['categories'][number]) => {
    // not editing: what the panel really locks with (profiles marked First win over the lists)
    if (!editing) return { names: c.aboutYou.map((p) => p.name), locked: c.locked };
    const groups = own[c.category] ?? brandList;
    const have = new Map(c.profiles.map((p) => [p.slug, p.name]));
    const picked = groups.map((g) => g.find((s) => have.has(s))).filter((s): s is string => !!s);
    return { names: picked.map((s) => have.get(s)!), locked: Math.max(0, c.profiles.length - picked.length) };
  };
  const cats = [...view.categories].sort((a, b) =>
    a.category === focus ? -1 : b.category === focus ? 1 : 0,
  );

  const save = () =>
    start(async () => {
      const r = await aboutYouSaveAction({ groups: useDefault ? null : brand, byCategory: own, reason });
      if (!r.ok) return void toast.error(r.error);
      setReason('');
      setEditing(false);
      toast.success(
        'Saved, and the profiles marked First now match. Members get the new list from the next survey or profile they open.',
      );
    });

  return (
    <div className="grid gap-4 p-5 text-[13px]">
      <p className="text-fg-2">
        A member must finish these profiles first. Until then the panel opens no survey (not even from a
        direct link) and no other profile. The panel locks with the profiles marked First in the list below;
        saving a list here marks them for you.
      </p>
      <div className="grid gap-3 lg:grid-cols-2">
        {cats.map((c) => {
          const p = preview(c);
          const hasOwn = own[c.category] !== null && own[c.category] !== undefined;
          return (
            <div
              key={c.category}
              className={`rounded-2xl border p-4 ${c.category === focus ? 'border-accent/50 bg-[color-mix(in_oklab,var(--accent)_4%,var(--surface))]' : 'border-border bg-surface'}`}
            >
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="text-[14px] font-semibold">{SEGMENTS[c.category] ?? c.category}</span>
                <span className="font-mono text-[11px] text-fg-3">{c.category}</span>
                <Badge tone={hasOwn ? 'teal' : c.source === 'primary' && !editing ? 'warn' : 'neutral'}>
                  {!editing && c.source === 'primary'
                    ? SOURCE.primary
                    : hasOwn
                      ? 'Own list'
                      : SOURCE[useDefault ? 'default' : 'brand']}
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-2/70 px-3 py-2">
                <Lock className="size-4 text-warn" aria-hidden />
                <span>
                  First: <b>{p.names.length ? p.names.join(', ') : 'nothing'}</b>
                </span>
                <ArrowRight className="size-3.5 text-fg-3" aria-hidden />
                <LockOpen className="size-4 text-teal" aria-hidden />
                <span>
                  then {p.locked} other profile{p.locked === 1 ? '' : 's'} and surveys open
                </span>
              </div>
              {editing ? (
                <div className="mt-3 grid gap-2">
                  <label className="flex items-center gap-2 text-[12px]">
                    <input
                      type="checkbox"
                      checked={hasOwn}
                      onChange={(e) =>
                        setOwn((o) => ({
                          ...o,
                          [c.category]: e.target.checked
                            ? (c.ownGroups ?? c.aboutYou.map((x) => [x.slug]))
                            : null,
                        }))
                      }
                    />
                    Own list for this segment (instead of the brand list)
                  </label>
                  {hasOwn ? (
                    <ChipPicker
                      groups={own[c.category] ?? []}
                      onChange={(g) => setOwn((o) => ({ ...o, [c.category]: g }))}
                      options={c.profiles}
                      disabled={false}
                      label={SEGMENTS[c.category] ?? c.category}
                    />
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {editing ? (
        <div className="grid gap-3 rounded-2xl border border-border p-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold">Brand list</span>
            <span className="text-[12px] text-fg-3">Used by every segment without its own list.</span>
            <label className="ml-auto flex items-center gap-2 text-[12px]">
              <input
                type="checkbox"
                checked={useDefault}
                onChange={(e) => {
                  setUseDefault(e.target.checked);
                  if (e.target.checked) setBrand(view.defaultGroups);
                }}
              />
              Use the default (Basic, Educational, Finance, Health)
            </label>
          </div>
          <ChipPicker
            groups={brandList}
            onChange={setBrand}
            options={allProfiles}
            disabled={useDefault}
            label="the brand list"
          />
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-64 grow">
              Reason (goes into the audit log)
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className={`${input} w-full`}
                placeholder="e.g. MFR keeps Professional instead of Health"
              />
            </label>
            <button className={btn.primary} disabled={pending || reason.trim().length < 5} onClick={save}>
              Save About You lock
            </button>
            <button className={btn.ghost} onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : canEdit ? (
        <div>
          <button className={btn.secondary} onClick={() => setEditing(true)}>
            Change the lock…
          </button>
        </div>
      ) : null}
      {view.history.length > 0 && (
        <div className="text-[12px] text-fg-3">
          Last change: {fmtDate(view.history[0].at)}, “{view.history[0].reason}”
        </div>
      )}
    </div>
  );
}
