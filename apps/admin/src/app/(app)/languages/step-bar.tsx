'use client';

import { useState } from 'react';
import type { LuDone, LuEntryRow } from '@madp/contracts';
import { checkAction, publishAction, submitAction, takeOffAction } from '@/app/language-actions';
import type { Result } from '@/lib/result';
import { btn, input } from '@/components/ui';
import { useDo, type Can } from '../library/lib';
import { sayDone } from './parts';

/** The rights on the courses, and whether this admin may check. */
export type Rights = Can & { check: boolean };

/** The next steps of one entry or of many: send to the check, approve, send back, publish, take off. */
export function StepBar({
  rows,
  can,
  onDone,
}: {
  rows: Pick<LuEntryRow, 'id' | 'state' | 'live'>[];
  can: Rights;
  onDone?: () => void;
}) {
  const [back, setBack] = useState<string | null>(null);
  const { pending, run } = useDo();
  const some = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).map((r) => r.id);
  const go = (work: () => Promise<Result<LuDone>>, word: string) =>
    run(work, sayDone(word), () => {
      setBack(null);
      onDone?.();
    });
  const draft = some((r) => r.state === 'draft');
  const review = some((r) => r.state === 'review');
  const approved = some((r) => r.state === 'approved');
  const live = some((r) => r.live);
  const button = (show: boolean, label: string, ids: string[], onClick: () => void, main = false) =>
    show && ids.length ? (
      <button type="button" className={main ? btn.primary : btn.secondary} disabled={pending} onClick={onClick}>
        {label}
        {rows.length > 1 ? ` (${ids.length})` : ''}
      </button>
    ) : null;
  if (back !== null)
    return (
      <form
        className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          go(() => checkAction({ ids: [...review, ...approved], ok: false, note: back.trim() }), 'sent back');
        }}
      >
        <input
          autoFocus
          className={`${input} max-w-md`}
          aria-label="What is wrong"
          placeholder="What is wrong, for the writer"
          minLength={3}
          maxLength={500}
          required
          value={back}
          onChange={(e) => setBack(e.target.value)}
        />
        <button className={btn.primary} disabled={pending || back.trim().length < 3}>
          Send back
        </button>
        <button type="button" className={btn.ghost} onClick={() => setBack(null)}>
          Cancel
        </button>
      </form>
    );
  return (
    <div className="flex flex-wrap gap-2">
      {button(can.create || can.edit, 'Send to the check', draft, () => go(() => submitAction(draft), 'sent to the check'), !can.check)}
      {button(can.check, 'It is right, approve', review, () => go(() => checkAction({ ids: review, ok: true, note: '' }), 'approved'), true)}
      {button(can.check, 'Send back', [...review, ...approved], () => setBack(''))}
      {button(can.manage, 'Publish', approved, () => go(() => publishAction(approved), 'published'), true)}
      {button(can.manage, 'Take off', live, () => go(() => takeOffAction(live), 'taken off'))}
    </div>
  );
} // prettier-ignore
