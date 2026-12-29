'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, Lock, LockOpen, Search } from 'lucide-react';
import {
  allActions,
  SECTIONS,
  SPECIAL_RIGHTS,
  type AccessAction,
  type AccessMatrix,
  type SectionDef,
} from '@madp/contracts';
import { btn, input } from '@/components/ui';
import { cn } from '@/lib/cn';
import { levelOf, type Level } from '@/lib/access';

const WORDS: Record<AccessAction, string> = {
  view: 'View',
  create: 'Create',
  edit: 'Edit',
  delete: 'Delete',
  manage: 'Manage',
  export: 'Download',
};
const ORDER = Object.keys(WORDS) as AccessAction[];
const GROUPS = [...new Set(SECTIONS.map((s) => s.group))];
const TONE: Record<Level, string> = {
  Hidden: 'bg-surface-2 text-fg-3',
  Locked: 'bg-warn-soft text-warn',
  'View only': 'bg-accent-soft text-accent',
  Custom: 'bg-accent-soft text-accent',
  Full: 'bg-teal-soft text-teal',
};

/** Rights section by section: show or hide it, lock it, and tick what the user may do there. */
export function AccessEditor({
  value,
  onChange,
  everyPanel,
  superAdmin,
}: {
  value: AccessMatrix;
  onChange: (m: AccessMatrix) => void;
  /** Off: the user has only some panels, so screens that add all panels together can't open. */
  everyPanel: boolean;
  /** The role is Super Admin, which some sections need before anything can be changed there. */
  superAdmin: boolean;
}) {
  const [find, setFind] = useState('');
  const [open, setOpen] = useState<string[]>([]);
  const q = find.trim().toLowerCase();
  const usable = (s: SectionDef) => everyPanel || s.scope !== 'all';
  const held = (s: SectionDef) => (value.sections as Record<string, AccessAction[]>)[s.key] ?? [];
  const locked = value.locked as string[];

  /** Writes new actions for some sections. An empty list hides the section. */
  const write = (next: [SectionDef, AccessAction[]][], lock?: boolean) => {
    const sections = { ...(value.sections as Record<string, AccessAction[]>) };
    let locks = locked;
    for (const [s, actions] of next) {
      if (actions.length) sections[s.key] = ORDER.filter((a) => actions.includes(a));
      else delete sections[s.key];
      locks = locks.filter((k) => k !== s.key || (lock ?? actions.length > 0));
      if (lock && actions.length && !locks.includes(s.key)) locks = [...locks, s.key];
    }
    onChange({ ...value, sections, locked: locks } as AccessMatrix);
  };
  const toggle = (s: SectionDef, a: AccessAction) => {
    const now = held(s);
    if (a === 'view') return write([[s, now.length ? [] : ['view']]]);
    write([[s, now.includes(a) ? now.filter((x) => x !== a) : [...now, 'view', a]]]);
  };
  const preset = (list: SectionDef[], p: 'full' | 'view' | 'hide') =>
    write(
      list.filter(usable).map((s) => [s, p === 'full' ? allActions(s.key) : p === 'view' ? ['view'] : []]),
      false,
    );

  const groups = useMemo(
    () =>
      GROUPS.map((g) => ({
        group: g,
        all: SECTIONS.filter((s) => s.group === g),
        shown: SECTIONS.filter((s) => s.group === g && (!q || `${s.label} ${g}`.toLowerCase().includes(q))),
      })).filter((g) => g.shown.length),
    [q],
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-52 flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-3" aria-hidden />
          <input
            type="search"
            value={find}
            onChange={(e) => setFind(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
            placeholder="Find a section"
            aria-label="Find a section"
            className={cn(input, 'pl-9')}
          />
        </label>
        {q ? null : <Presets onPick={(p) => preset([...SECTIONS], p)} what="every section" />}
      </div>
      <p className="text-[12.5px] text-fg-3">
        Hidden sections do not appear in their menu. Locked ones show a padlock and open nothing. Manage means
        approve, decide, send, and change settings.
      </p>
      <div className="space-y-2">
        {groups.map(({ group, all, shown }) => {
          const on = all.filter((s) => held(s).length && !locked.includes(s.key)).length;
          const expanded = !!q || open.includes(group);
          return (
            <section key={group} className="overflow-hidden rounded-2xl border border-border bg-surface">
              <div className="flex flex-wrap items-center gap-2 px-3 py-2">
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpen((o) => (o.includes(group) ? o.filter((x) => x !== group) : [...o, group]))}
                  className="flex min-h-10 w-full min-w-0 items-center gap-2 text-left sm:w-auto sm:flex-1"
                >
                  <ChevronDown
                    className={cn('size-4 shrink-0 text-fg-3 transition', !expanded && '-rotate-90')}
                    aria-hidden
                  />
                  <span className="truncate text-sm font-semibold text-fg">{group}</span>
                  <span className={cn('shrink-0 text-[12px]', on ? 'font-semibold text-accent' : 'text-fg-3')}>
                    {on} of {all.length} open
                  </span>
                </button>
                {q ? null : <Presets onPick={(p) => preset(all, p)} what={group} />}
              </div>
              {expanded ? (
                <ul className="divide-y divide-border border-t border-border">
                  {shown.map((s) => {
                    const level = levelOf(s, value);
                    const now = held(s);
                    const off = !usable(s);
                    return (
                      <li key={s.key} className={cn('px-3 py-2.5 sm:pl-9', off && 'opacity-60')}>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                          <span className="text-[13.5px] font-medium text-fg">{s.label}</span>
                          <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', TONE[level])}>
                            {level}
                          </span>
                          {now.length && !off ? (
                            <button
                              type="button"
                              onClick={() => write([[s, now]], level !== 'Locked')}
                              className={cn(btn.ghost, 'ml-auto')}
                              aria-label={level === 'Locked' ? `Unlock ${s.label}` : `Lock ${s.label}`}
                            >
                              {level === 'Locked' ? (
                                <LockOpen className="size-3.5" aria-hidden />
                              ) : (
                                <Lock className="size-3.5" aria-hidden />
                              )}
                              {level === 'Locked' ? 'Unlock' : 'Lock'}
                            </button>
                          ) : null}
                        </div>
                        {off ? (
                          <p className="mt-1 text-[12px] text-fg-3">
                            Adds all panels together, so it opens only with every panel.
                          </p>
                        ) : (
                          <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label={s.label}>
                            {ORDER.filter((a) => s.actions[a]).map((a) => (
                              <button
                                key={a}
                                type="button"
                                aria-pressed={now.includes(a)}
                                disabled={level === 'Locked'}
                                onClick={() => toggle(s, a)}
                                className={cn(
                                  'min-h-8 rounded-full border px-3 text-[12.5px] font-medium transition disabled:opacity-60',
                                  now.includes(a)
                                    ? 'border-transparent bg-[var(--accent)] text-white dark:text-[#0b0d1c]'
                                    : 'border-border bg-surface text-fg-2 hover:border-accent/50',
                                )}
                              >
                                {WORDS[a]}
                              </button>
                            ))}
                          </div>
                        )}
                        {s.superAdminOnly && !superAdmin && !off ? (
                          <p className="mt-1.5 text-[12px] text-fg-3">
                            Only a Super Admin can change things here. Others can look.
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </section>
          );
        })}
        {groups.length ? null : <p className="py-6 text-center text-sm text-fg-3">No section has that name.</p>}
      </div>
      {q ? null : (
        <fieldset className="rounded-2xl border border-border bg-surface px-4 py-3">
          <legend className="px-1 text-sm font-semibold text-fg">Special rights</legend>
          <ul className="space-y-2.5">
            {SPECIAL_RIGHTS.map((r) => {
              const special = value.special as string[];
              const checked = special.includes(r.permission);
              return (
                <li key={r.permission}>
                  <label className="flex items-start gap-2.5 text-[13.5px]">
                    <input
                      type="checkbox"
                      className="mt-1 size-4 shrink-0 accent-[var(--accent)]"
                      checked={checked}
                      onChange={() =>
                        onChange({
                          ...value,
                          special: checked
                            ? special.filter((x) => x !== r.permission)
                            : [...special, r.permission],
                        } as AccessMatrix)
                      }
                    />
                    <span>
                      <span className="font-medium text-fg">{r.label}</span>
                      <span className="block text-[12px] text-fg-3">{r.hint}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}
    </div>
  );
}

function Presets({ onPick, what }: { onPick: (p: 'full' | 'view' | 'hide') => void; what: string }) {
  return (
    <div className="flex gap-1" role="group" aria-label={`Set ${what}`}>
      {(
        [
          ['full', 'Full'],
          ['view', 'View only'],
          ['hide', 'Hide'],
        ] as const
      ).map(([k, l]) => (
        <button
          key={k}
          type="button"
          onClick={() => onPick(k)}
          aria-label={`${l}: ${what}`}
          className="min-h-8 rounded-lg border border-border px-2 text-[12px] font-medium text-fg-2 transition hover:border-accent/50 hover:text-fg"
        >
          {l}
        </button>
      ))}
    </div>
  );
}
