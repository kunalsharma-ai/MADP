'use client';

import { useMemo, useState } from 'react';
import {
  CONNECT_ATTRIBUTE_GROUPS,
  CONNECT_BADGE_COLORS,
  CONNECT_BADGE_MEANINGS,
  CONNECT_PEOPLE_FILTERS,
  connectOptionId,
  type ConnectAttribute,
  type ConnectAttributeGroup,
  type ConnectBadgeColor,
  type ConnectBadgeMeaning,
  type ConnectBadgeOption,
  type ConnectPeopleFilter,
  type ConnectProfileOptions,
  type ConnectTitleCheck,
} from '@madp/contracts';
import {
  profileSwitchesAction,
  saveAttributeAction,
  saveBadgeAction,
  titleDecisionAction,
} from '@/app/connect-actions';
import { Toggle, ToggleLabel } from '@/components/toggle';
import { Badge, Card, CardHeader, EmptyState, btn, fmt, fmtDate, input, pill } from '@/components/ui';
import { Chip, SaveBar, flip, useChange } from './parts';

const GROUPS = Object.entries(CONNECT_ATTRIBUTE_GROUPS) as [ConnectAttributeGroup, string][];
const COLORS = Object.entries(CONNECT_BADGE_COLORS) as [ConnectBadgeColor, string][];
const MEANINGS = Object.entries(CONNECT_BADGE_MEANINGS) as [ConnectBadgeMeaning, string][];
const DOT: Record<ConnectBadgeColor, string> = {
  green: '#047857',
  blue: '#1d4ed8',
  violet: '#6d28d9',
  pink: '#be185d',
  orange: '#c2410c',
  red: '#b91c1c',
  slate: '#334155',
  gold: '#92400e',
};
const label = 'mb-1 block text-[12.5px] font-medium text-fg-2';

export function ProfileSwitches({ o, ro }: { o: ConnectProfileOptions; ro: boolean }) {
  const { pending, run } = useChange();
  const was = { badgesOn: o.badgesOn, customBadges: o.customBadges, verificationOn: o.verificationOn };
  const [v, set] = useState(was);
  const rows = [
    ['badgesOn', 'Status badges', '“Hiring”, “Open to work” and the like, under the photo'],
    ['customBadges', 'Own words on a badge', 'Members may write a short status of their own'],
    ['verificationOn', 'Checking titles', 'Members may ask the team to check a professional title'],
  ] as const;
  return (
    <Card>
      <CardHeader title="What members can use" hint="Counts for the SampConnect app and all panels alike" />
      <ul className="divide-y divide-border">
        {rows.map(([k, name, hint]) => (
          <li key={k} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <span>
              <span className="block text-[13.5px] font-medium">{name}</span>
              <span className="text-[12.5px] text-fg-3">{hint}</span>
            </span>
            <span className="flex items-center gap-2">
              <Toggle on={v[k]} label={name} readOnly={ro} onClick={() => set({ ...v, [k]: !v[k] })} />
              <ToggleLabel on={v[k]} />
            </span>
          </li>
        ))}
      </ul>
      {ro ? null : (
        <SaveBar
          pending={pending}
          changed={JSON.stringify(v) !== JSON.stringify(was)}
          onSave={(reason, clear) => run(() => profileSwitchesAction({ ...v, reason }), 'Saved', clear)}
        />
      )}
    </Card>
  );
}

const FILTERS = Object.entries(CONNECT_PEOPLE_FILTERS) as [ConnectPeopleFilter, string][];
/** The tabs and filters people see in the Network. */
export function NetworkChoices({ o, ro }: { o: ConnectProfileOptions; ro: boolean }) {
  const { pending, run } = useChange();
  const was = { segments: o.segments, peopleFilters: o.peopleFilters };
  const [v, set] = useState(was);
  const sorted = (x: typeof was) => JSON.stringify([[...x.segments].sort(), [...x.peopleFilters].sort()]);
  return (
    <Card>
      <CardHeader
        title="Network: tabs and filters"
        hint="Caregivers and Patients only ever show members who said yes to it themselves. Teens have no tab. A filter you take away is closed on the server too."
      />
      <div className="grid gap-5 px-5 py-4 md:grid-cols-2">
        <fieldset disabled={ro}>
          <legend className={label}>Tabs</legend>
          <div className="flex flex-wrap gap-2">
            {GROUPS.map(([k, name]) => (
              <Chip
                key={k}
                on={v.segments.includes(k)}
                onClick={() => set({ ...v, segments: flip(v.segments, k) })}
              >
                {name}
              </Chip>
            ))}
          </div>
        </fieldset>
        <fieldset disabled={ro}>
          <legend className={label}>Filters</legend>
          <div className="flex flex-wrap gap-2">
            {FILTERS.map(([k, name]) => (
              <Chip
                key={k}
                on={v.peopleFilters.includes(k)}
                onClick={() => set({ ...v, peopleFilters: flip(v.peopleFilters, k) })}
              >
                {name}
              </Chip>
            ))}
          </div>
        </fieldset>
      </div>
      {ro ? null : (
        <SaveBar
          pending={pending}
          changed={sorted(v) !== sorted(was)}
          onSave={(reason, clear) => run(() => profileSwitchesAction({ ...v, reason }), 'Saved', clear)}
        />
      )}
    </Card>
  );
}

export function AttributeList({ items, ro }: { items: ConnectAttribute[]; ro: boolean }) {
  const [group, setGroup] = useState<ConnectAttributeGroup>('consumer');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const shown = useMemo(() => {
    const w = q.trim().toLowerCase();
    return items
      .filter((a) => (w ? [a.label, ...a.words].some((x) => x.toLowerCase().includes(w)) : a.group === group))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [items, group, q]);
  return (
    <Card>
      <CardHeader
        title={`${fmt(items.length)} attributes`}
        hint="Who somebody is, in a few words. Members pick theirs. One you switch off can’t be picked any more and leaves every card."
        action={
          ro ? null : (
            <button type="button" className={btn.primary} onClick={() => setOpen('')}>
              Add an attribute
            </button>
          )
        }
      />
      {open === '' ? (
        <AttributeForm
          a={{ id: '', label: '', group, credential: false, active: true, words: [] }}
          close={() => setOpen(null)}
        />
      ) : null}
      <div className="flex flex-wrap items-center gap-2 px-5 py-4">
        {GROUPS.map(([k, name]) => (
          <button
            key={k}
            type="button"
            className={pill(!q && k === group)}
            aria-pressed={!q && k === group}
            onClick={() => {
              setGroup(k);
              setQ('');
            }}
          >
            {name} <span className="ml-1 opacity-70">{items.filter((a) => a.group === k).length}</span>
          </button>
        ))}
        <input
          className={`${input} ml-auto w-60 py-1.5`}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search all attributes"
          aria-label="Search all attributes"
        />
      </div>
      {shown.length ? (
        <ul className="divide-y divide-border border-t border-border">
          {shown.map((a) =>
            open === a.id ? (
              <li key={a.id}>
                <AttributeForm a={a} close={() => setOpen(null)} />
              </li>
            ) : (
              <li key={a.id} className="flex flex-wrap items-center gap-2 px-5 py-2.5">
                <span className={`text-[13.5px] ${a.active ? '' : 'text-fg-3 line-through'}`}>{a.label}</span>
                {a.credential ? <Badge tone="accent">needs proof</Badge> : null}
                {a.active ? null : <Badge>off</Badge>}
                <span className="text-xs text-fg-3">{a.words.join(', ')}</span>
                {ro ? null : (
                  <button
                    type="button"
                    className={`${btn.ghost} ml-auto`}
                    aria-label={`Change ${a.label}`}
                    onClick={() => setOpen(a.id)}
                  >
                    Change
                  </button>
                )}
              </li>
            ),
          )}
        </ul>
      ) : (
        <EmptyState title="Nothing found" />
      )}
    </Card>
  );
}

function AttributeForm({ a, close }: { a: ConnectAttribute; close: () => void }) {
  const { pending, run } = useChange();
  const [v, set] = useState({ ...a, words: a.words.join(', ') });
  const words = [...new Set(v.words.split(',').map((w) => w.trim()))].filter(Boolean);
  const id = a.id || connectOptionId(v.label);
  return (
    <div className="bg-surface-2">
      <div className="grid gap-4 px-5 py-4 md:grid-cols-2">
        <label>
          <span className={label}>Name</span>
          <input
            className={input}
            value={v.label}
            maxLength={60}
            autoFocus
            onChange={(e) => set({ ...v, label: e.target.value })}
          />
        </label>
        <label>
          <span className={label}>Group</span>
          <select
            className={input}
            value={v.group}
            onChange={(e) => set({ ...v, group: e.target.value as ConnectAttributeGroup })}
          >
            {GROUPS.map(([k, name]) => (
              <option key={k} value={k}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="md:col-span-2">
          <span className={label}>Other words people search for, with commas between</span>
          <input
            className={input}
            value={v.words}
            maxLength={400}
            onChange={(e) => set({ ...v, words: e.target.value })}
          />
        </label>
        <div className="flex flex-wrap gap-2 md:col-span-2">
          <Chip on={v.active} onClick={() => set({ ...v, active: !v.active })}>
            Members can pick it
          </Chip>
          <Chip on={v.credential} onClick={() => set({ ...v, credential: !v.credential })}>
            Needs proof: “Self-declared” until it is checked
          </Chip>
        </div>
      </div>
      <SaveBar
        pending={pending}
        problem={
          words.length > 12
            ? 'Up to 12 words'
            : v.label.trim() && id.length < 2
              ? 'Use at least two letters or digits from A to Z in the name'
              : null
        }
        changed={v.label.trim().length >= 2}
        onSave={(reason) =>
          run(
            () =>
              saveAttributeAction(id, {
                label: v.label.trim(),
                group: v.group,
                credential: v.credential,
                active: v.active,
                words,
                add: !a.id,
                reason,
              }),
            'Saved',
            close,
          )
        }
      />
      <button type="button" className={`${btn.ghost} mx-5 mb-4`} onClick={close}>
        Cancel
      </button>
    </div>
  );
}

const Dot = ({ color }: { color: ConnectBadgeColor }) => (
  <span aria-hidden className="inline-block size-3 rounded-full" style={{ background: DOT[color] }} />
);

export function BadgeList({ items, ro }: { items: ConnectBadgeOption[]; ro: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Card>
      <CardHeader
        title={`${fmt(items.length)} status badges`}
        hint="What a badge means decides who finds it with “Hiring” or “Open to work”, and who hears of a new job."
        action={
          ro ? null : (
            <button type="button" className={btn.primary} onClick={() => setOpen('')}>
              Add a badge
            </button>
          )
        }
      />
      {open === '' ? (
        <BadgeForm
          b={{ id: '', label: '', meanings: ['none'], color: 'blue', active: true }}
          close={() => setOpen(null)}
        />
      ) : null}
      <ul className="divide-y divide-border">
        {items.map((b) =>
          open === b.id ? (
            <li key={b.id}>
              <BadgeForm b={b} close={() => setOpen(null)} />
            </li>
          ) : (
            <li key={b.id} className="flex flex-wrap items-center gap-2 px-5 py-2.5">
              <Dot color={b.color} />
              <span className={`text-[13.5px] ${b.active ? '' : 'text-fg-3 line-through'}`}>{b.label}</span>
              {b.active ? null : <Badge>off</Badge>}
              <span className="text-xs text-fg-3">
                {b.meanings
                  .filter((m) => m !== 'none')
                  .map((m) => CONNECT_BADGE_MEANINGS[m])
                  .join(', ')}
              </span>
              {ro ? null : (
                <button
                  type="button"
                  className={`${btn.ghost} ml-auto`}
                  aria-label={`Change ${b.label}`}
                  onClick={() => setOpen(b.id)}
                >
                  Change
                </button>
              )}
            </li>
          ),
        )}
      </ul>
    </Card>
  );
}

function BadgeForm({ b, close }: { b: ConnectBadgeOption; close: () => void }) {
  const { pending, run } = useChange();
  const [v, set] = useState(b);
  const id = b.id || connectOptionId(v.label);
  const mean = (m: ConnectBadgeMeaning) => {
    const next = flip(
      v.meanings.filter((x) => x !== 'none'),
      m,
    ).filter((x) => m !== 'none' || x === 'none');
    set({ ...v, meanings: next.length ? next : ['none'] });
  };
  return (
    <div className="bg-surface-2">
      <div className="grid gap-4 px-5 py-4">
        <label className="max-w-md">
          <span className={label}>Words on the badge</span>
          <input
            className={input}
            value={v.label}
            maxLength={40}
            autoFocus
            onChange={(e) => set({ ...v, label: e.target.value })}
          />
        </label>
        <div role="group" aria-label="Colour">
          <span className={label}>Colour</span>
          <div className="flex flex-wrap gap-2">
            {COLORS.map(([k, name]) => (
              <button
                key={k}
                type="button"
                className={pill(v.color === k)}
                aria-pressed={v.color === k}
                onClick={() => set({ ...v, color: k })}
              >
                <Dot color={k} /> <span className="ml-1.5">{name}</span>
              </button>
            ))}
          </div>
        </div>
        <div role="group" aria-label="Counts as">
          <span className={label}>Counts as</span>
          <div className="flex flex-wrap gap-2">
            {MEANINGS.map(([k, name]) => (
              <Chip key={k} on={v.meanings.includes(k)} onClick={() => mean(k)}>
                {name}
              </Chip>
            ))}
          </div>
        </div>
        <div>
          <Chip on={v.active} onClick={() => set({ ...v, active: !v.active })}>
            Members can pick it
          </Chip>
        </div>
      </div>
      <SaveBar
        pending={pending}
        changed={v.label.trim().length >= 2 && id.length >= 2}
        problem={v.meanings.length > 4 ? 'Up to 4 meanings' : null}
        onSave={(reason) =>
          run(
            () =>
              saveBadgeAction(id, {
                label: v.label.trim(),
                color: v.color,
                meanings: v.meanings,
                active: v.active,
                add: !b.id,
                reason,
              }),
            'Saved',
            close,
          )
        }
      />
      <button type="button" className={`${btn.ghost} mx-5 mb-4`} onClick={close}>
        Cancel
      </button>
    </div>
  );
}

export function TitleChecks({ items }: { items: ConnectTitleCheck[] }) {
  const waiting = items.filter((i) => i.state === 'waiting');
  const done = items.filter((i) => i.state !== 'waiting').slice(0, 20);
  return (
    <Card>
      <CardHeader
        title={waiting.length ? `${fmt(waiting.length)} titles to check` : 'Titles to check'}
        hint="Say yes only when you have seen proof, for example a public register. The profile then says “Verified” beside this title. It never means that the person’s identity was checked."
      />
      {waiting.length ? (
        <ul className="divide-y divide-border">
          {waiting.map((i) => (
            <li key={i.id} className="grid gap-2 px-5 py-4">
              <p className="text-[13.5px] font-medium">
                {i.displayName}: {i.label}{' '}
                <span className="text-xs font-normal text-fg-3">asked {fmtDate(i.askedAt)}</span>
              </p>
              <blockquote className="break-words border-l-2 border-border pl-3 text-[13px] text-fg-2">
                {i.note}
              </blockquote>
              <Decide id={i.id} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="Nobody is waiting" />
      )}
      {done.length ? (
        <details className="border-t border-border px-5 py-3 text-[13px]">
          <summary className="cursor-pointer font-medium">Decided before</summary>
          <ul className="mt-2 grid gap-1.5">
            {done.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-2">
                <Badge tone={i.state === 'verified' ? 'teal' : 'danger'}>
                  {i.state === 'verified' ? 'Verified' : 'Refused'}
                </Badge>
                {i.displayName}: {i.label}
                <span className="text-xs text-fg-3">
                  {i.decidedBy} · {fmtDate(i.decidedAt)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </Card>
  );
}

function Decide({ id }: { id: string }) {
  const { pending, run } = useChange();
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const go = (verified: boolean) =>
    run(
      () => titleDecisionAction(id, { verified, note: note.trim() || undefined, reason: reason.trim() }),
      verified ? 'The title is verified' : 'The title stays self-declared',
    );
  const off = pending || reason.trim().length < 5;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        className={`${input} max-w-xs py-1.5`}
        value={reason}
        maxLength={500}
        aria-label="Reason"
        placeholder="What you checked (audit log)"
        onChange={(e) => setReason(e.target.value)}
      />
      <input
        className={`${input} max-w-xs py-1.5`}
        value={note}
        maxLength={300}
        aria-label="Note to the member"
        placeholder="Note to the member (optional)"
        onChange={(e) => setNote(e.target.value)}
      />
      <button type="button" className={btn.primary} disabled={off} onClick={() => go(true)}>
        Verified
      </button>
      <button type="button" className={btn.secondary} disabled={off} onClick={() => go(false)}>
        Not proven
      </button>
    </div>
  );
}
