'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import type { LuDeskLanguage, LuPolicy } from '@madp/contracts';
import { betaAction, loadPreparedAction, savePolicyAction, wholeAction } from '@/app/language-actions';
import { Toggle } from '@/components/toggle';
import { Card, CardHeader, btn, fmt } from '@/components/ui';
import { useDo } from '../library/lib';
import { sayDone } from './parts';

export function Prepared({ code, name, n, can }: { code: string; name: string; n: number; can: boolean }) {
  const { pending, run } = useDo();
  return (
    <li className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5">
      <span>
        <b>{name}</b> <span className="text-fg-3">{fmt(n)} entries</span>
      </span>
      {can ? (
        <button
          type="button"
          className={btn.secondary}
          disabled={pending}
          onClick={() =>
            run(
              () => loadPreparedAction(code),
              (r) => {
                toast.success(`${fmt(r.added)} drafts added for ${name}`);
                if (r.wrong.length) toast.warning(`${r.wrong.length} were refused. ${r.wrong[0]!.why}`);
              },
            )
          }
        >
          {pending ? 'Loading…' : 'Load as drafts'}
        </button>
      ) : null}
    </li>
  );
}

/** The next step for a whole language, so nobody has to go through it page by page. */
export function CourseSteps({
  l,
  can,
}: {
  l: Pick<LuDeskLanguage, 'code' | 'name' | 'counts'>;
  can: { write: boolean; check: boolean; publish: boolean };
}) {
  const { pending, run } = useDo();
  const [sure, setSure] = useState(false);
  const go = (step: 'submit' | 'check' | 'publish', word: string) =>
    run(() => wholeAction(l.code, step), sayDone(word), () => setSure(false));
  const { draft, review, approved } = l.counts;
  if (sure)
    return (
      <div role="group" aria-label={`Approve ${l.name}`} className="flex flex-wrap items-center gap-2 text-[13px]">
        <span>Did somebody who knows {l.name} go through all {fmt(review)}?</span>
        <button type="button" className={btn.primary} disabled={pending} onClick={() => go('check', 'approved')}>
          {pending ? 'Working…' : 'Yes, approve all'}
        </button>
        <button type="button" className={btn.ghost} disabled={pending} onClick={() => setSure(false)}>
          Cancel
        </button>
      </div>
    );
  return (
    <div className="flex flex-wrap gap-2">
      {can.write && draft ? <button type="button" className={btn.secondary} disabled={pending} onClick={() => go('submit', 'sent to the check')}>Send all {fmt(draft)} to the check</button> : null}
      {can.check && review ? <button type="button" className={btn.secondary} disabled={pending} onClick={() => setSure(true)}>Approve all {fmt(review)}</button> : null}
      {can.publish && approved ? <button type="button" className={btn.primary} disabled={pending} onClick={() => go('publish', 'published')}>Publish all {fmt(approved)}</button> : null}
    </div>
  );
} // prettier-ignore

/** Members see the course before it is checked; SampConnect labels it Beta. */
export function Beta({ code, name, on, can }: { code: string; name: string; on: boolean; can: boolean }) {
  const { pending, run } = useDo();
  return (
    <Toggle
      on={on}
      label={`Show ${name} before it is checked`}
      pending={pending}
      disabled={!can || pending}
      onClick={() => run(() => betaAction(code, !on), on ? `${name}: only what is published` : `${name} is open as Beta`)}
    />
  );
} // prettier-ignore

const SWITCHES: { key: keyof LuPolicy; label: string; text: string }[] = [
  {
    key: 'on',
    label: 'Members see Language Universe',
    text: 'Off: it disappears from My Library. Nobody’s progress is lost.',
  },
  {
    key: 'speechCheck',
    label: 'Check speech with the browser',
    text: 'Compares what the browser understood with the sentence. It is not a pronunciation score. Chrome sends the member’s voice to Google for it, so members are told first.',
  },
];
export function Switches({ policy, can }: { policy: LuPolicy; can: boolean }) {
  const { pending, run } = useDo();
  return (
    <Card>
      <CardHeader title="Switches" />
      <ul className="divide-y divide-border">
        {SWITCHES.map((s) => (
          <li key={s.key} className="flex items-start justify-between gap-4 px-5 py-4 text-[13px]">
            <span>
              <b className="block text-fg">{s.label}</b>
              <span className="text-fg-3">{s.text}</span>
            </span>
            <Toggle
              on={policy[s.key]}
              label={s.label}
              pending={pending}
              disabled={!can || pending}
              onClick={
                () =>
                run(() => savePolicyAction({ ...policy, [s.key]: !policy[s.key] }), policy[s.key] ? 'Switched off' : 'Switched on') // prettier-ignore
              }
            />
          </li>
        ))}
      </ul>
    </Card>
  );
}
