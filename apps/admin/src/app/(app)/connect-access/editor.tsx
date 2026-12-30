'use client';

import { useEffect, useRef, useState } from 'react';
import {
  CONNECT_ACCESS_DEFAULT,
  teensOpenedBy,
  type ConnectAccess,
  type ConnectAccessView,
} from '@madp/contracts';
import { applyAccessAction, discardAccessAction, saveAccessAction } from '@/app/connect-access-actions';
import { Toggle, ToggleLabel } from '@/components/toggle';
import { Badge, Card, CardHeader, btn, fmt, pill } from '@/components/ui';
import { SaveBar, flip, useChange } from '../connect/parts';
import { Countries } from './countries';
import { Rules } from './rules';
import { changes, type Names } from './words';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const PARTS = [
  ['countries', 'Countries & regions'],
  ['panels', 'Panels & member types'],
  ['rules', 'Combined rules'],
] as const;

/** The draft an admin works on. "Save changes" keeps it for the team; "Apply" puts it live for the members. */
export function AccessEditor({ v, names, ro }: { v: ConnectAccessView; names: Names; ro: boolean }) {
  const saved = v.draft ?? v.live;
  const [a, setA] = useState<ConnectAccess>(saved);
  const [part, setPart] = useState<(typeof PARTS)[number][0]>('countries');
  const { pending, run } = useChange();
  const set = (x: Partial<ConnectAccess>) => setA((was) => ({ ...was, ...x }));
  const dirty = !same(a, saved);
  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [dirty]);
  const counts = v.counts.draft ?? v.counts.live;
  // a panel that can't be switched on here yet stays as it is
  const standard: ConnectAccess = {
    ...CONNECT_ACCESS_DEFAULT,
    panelsOff: v.panels.filter((p) => p.problem).map((p) => p.code),
  };
  return (
    <div className="flex flex-col gap-4">
      {v.draft ? <Waiting v={v} names={names} ro={ro} dirty={dirty} /> : null}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="What to set">
        {PARTS.map(([k, name]) => (
          <button
            key={k}
            type="button"
            className={pill(part === k)}
            aria-pressed={part === k}
            onClick={() => setPart(k)}
          >
            {name}
            {k === 'rules' && a.rules.length ? (
              <span className="num opacity-70">{a.rules.length}</span>
            ) : null}
          </button>
        ))}
      </div>
      {part === 'countries' ? (
        <Countries a={a} counts={counts} other={v.otherCountries} names={names} ro={ro} set={set} />
      ) : part === 'rules' ? (
        <Rules
          rules={a.rules}
          names={names}
          other={v.otherCountries}
          ro={ro}
          set={(rules) => set({ rules })}
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader title="Panels" hint="Off means nobody on this panel sees SampConnect." />
            <ul className="divide-y divide-border">
              {v.panels.map((p) => {
                const on = !a.panelsOff.includes(p.code);
                const n = counts.panels[p.code];
                return (
                  <li key={p.code} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <Toggle
                      on={on}
                      readOnly={ro}
                      disabled={Boolean(p.problem) && !on}
                      label={`SampConnect on ${p.name}`}
                      onClick={() => set({ panelsOff: flip(a.panelsOff, p.code).sort() })}
                    />
                    <p className="min-w-40 flex-1 text-[13.5px] font-medium">
                      {p.name}
                      <span className="block text-xs font-normal text-fg-3">
                        {fmt(n?.people ?? 0)} people, {fmt(n?.open ?? 0)} may use it
                        {p.problem ? `. Can’t be switched on yet: ${p.problem}.` : ''}
                        {!p.problem && !p.supported
                          ? '. Its build is older: accounts are closed, but the menu stays until the panel is updated.'
                          : ''}
                      </span>
                    </p>
                    <ToggleLabel on={on} />
                  </li>
                );
              })}
            </ul>
          </Card>
          <Card>
            <CardHeader
              title="Member types"
              hint="The same types as in Audience segments. A new one appears here by itself."
            />
            <ul className="divide-y divide-border">
              {v.segments.map((s) => {
                const on = s.minors ? a.teensOn.includes(s.key) : !a.segmentsOff.includes(s.key);
                const n = counts.segments[s.key];
                return (
                  <li key={s.key} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <Toggle
                      on={on}
                      readOnly={ro}
                      label={`SampConnect for ${s.label}`}
                      onClick={() =>
                        set(
                          s.minors
                            ? { teensOn: flip(a.teensOn, s.key).sort() }
                            : { segmentsOff: flip(a.segmentsOff, s.key).sort() },
                        )
                      }
                    />
                    <p className="min-w-40 flex-1 text-[13.5px] font-medium">
                      {s.label}
                      <span className="block text-xs font-normal text-fg-3">
                        {fmt(n?.people ?? 0)} people, {fmt(n?.open ?? 0)} may use it
                        {s.minors
                          ? '. Under 18: off until you switch it on. Then each teen needs a parent’s yes, and gets games against the computer and the support team only.'
                          : ''}
                      </span>
                    </p>
                    <ToggleLabel on={on} />
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      )}
      {ro ? null : (
        <div
          className={`${dirty ? 'sticky bottom-3 z-10' : ''} flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface px-4 py-3 shadow-soft`}
        >
          <p className="min-w-48 flex-1 text-[13px] text-fg-2" role="status">
            {dirty ? 'You have changes that are not saved.' : 'Everything here is saved.'}
          </p>
          <button
            type="button"
            className={btn.ghost}
            disabled={pending || same(a, standard)}
            onClick={() => setA(standard)}
          >
            Reset to default
          </button>
          <button
            type="button"
            className={btn.ghost}
            disabled={pending || !dirty}
            onClick={() => setA(saved)}
          >
            Undo
          </button>
          <button
            type="button"
            className={btn.primary}
            disabled={pending || !dirty}
            onClick={() =>
              run(
                () => saveAccessAction({ access: a, version: v.version }),
                'Saved. Press Apply to put it live.',
              )
            }
          >
            {pending ? 'Working…' : 'Save changes'}
          </button>
        </div>
      )}
    </div>
  );
}

/** What is saved and not live yet: what it changes, for how many, and the button that puts it live. */
function Waiting({
  v,
  names,
  ro,
  dirty,
}: {
  v: ConnectAccessView;
  names: Names;
  ro: boolean;
  dirty: boolean;
}) {
  const { pending, run } = useChange();
  const now = v.counts.live.total.open;
  const then = v.counts.draft?.total.open ?? now;
  const list = changes(v.live, v.draft!, names);
  const [sure, setSure] = useState(false);
  const minors = v.segments.filter((s) => s.minors).map((s) => s.key);
  const had = teensOpenedBy(v.live, minors);
  const teens = teensOpenedBy(v.draft!, minors).some((x) => !had.includes(x));
  const more = (v.counts.draft?.teens.open ?? 0) - v.counts.live.teens.open;
  // after saving further down the page, the next step comes into view
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => top.current?.scrollIntoView({ block: 'nearest' }), []);
  return (
    <div ref={top} className="scroll-mt-20">
      <Card className="border-accent/50">
        <CardHeader
          title="Saved, not live yet"
          hint={`${v.draftBy ? `Saved by ${v.draftBy}. ` : ''}Members notice nothing until it is applied.`}
          action={
            ro ? null : (
              <button
                type="button"
                className={btn.ghost}
                disabled={pending}
                onClick={() =>
                  run(() => discardAccessAction(v.version), 'Thrown away. The live settings stay.')
                }
              >
                Throw away
              </button>
            )
          }
        />
        <div className="grid gap-3 px-5 py-4 text-[13.5px]">
          <p className="font-medium">
            {then === now
              ? `${fmt(now)} people may use SampConnect, as many as now.`
              : `${fmt(then)} people may use SampConnect instead of ${fmt(now)}: ${fmt(Math.abs(now - then))} ${then < now ? 'fewer' : 'more'}.`}
          </p>
          <ul className="grid gap-1 text-[13px] text-fg-2">
            {list.slice(0, 12).map((x) => (
              <li key={x}>{x}</li>
            ))}
            {list.length > 12 ? <li>and {list.length - 12} more changes</li> : null}
          </ul>
          {then < now ? (
            <p className="text-xs text-fg-3">
              Who loses access is hidden in SampConnect and can’t open it. Nothing is deleted, and their panel
              account, surveys and points stay as they are. Switch it on again and everything is back.
            </p>
          ) : null}
        </div>
        {teens ? (
          <div
            className="mx-5 mb-4 rounded-xl border border-danger/50 bg-danger-soft px-4 py-3 text-[13px]"
            role="alert"
          >
            <p className="font-semibold text-danger">This opens SampConnect for members under 18</p>
            <p className="mt-1 text-fg-2">
              {fmt(Math.max(0, more))} more teens will see it in their dashboard. Before a teen can go in, a
              parent or guardian must accept the SampConnect Terms: when the teen presses “Ask my parent”, the
              panel sends the parent one e-mail with a link to that page. A teen then gets games against the
              computer and the chat with your support team. They have no profile, no network and no messages
              with other members, and SampConnect learns only their first name. Check first that your privacy
              page and the law in these countries allow it.
            </p>
            {ro ? null : (
              <label className="mt-2 flex cursor-pointer items-start gap-2 font-medium">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-accent"
                  checked={sure}
                  onChange={(e) => setSure(e.target.checked)}
                />
                I have read this and want to switch SampConnect on for teens.
              </label>
            )}
          </div>
        ) : null}
        {ro ? null : (
          <SaveBar
            label="Apply settings"
            pending={pending}
            problem={
              dirty
                ? 'Save or undo your changes below first.'
                : teens && !sure
                  ? 'Tick the box about teens first.'
                  : null
            }
            onSave={(reason, clear) =>
              run(() => applyAccessAction(v.version, reason, sure), 'Live now on every panel', clear)
            }
          />
        )}
      </Card>
    </div>
  );
}
