'use client';

import { useState } from 'react';
import type { LibraryMoveBody } from '@madp/contracts';
import { input } from '@/components/ui';
import { Choose } from './lib';

/** What happens with books after they are in: the Publication Status of the template. */
export type Finish = { to: 'draft' | 'review' | 'published' | 'scheduled'; at: string };
export const START: Finish = { to: 'draft', at: '' };
export const finishReady = (f: Finish) =>
  f.to !== 'scheduled' || (!!f.at && new Date(f.at).getTime() > Date.now());
export const moveFor = (ids: string[], f: Finish): LibraryMoveBody | null =>
  f.to === 'draft'
    ? null
    : { ids, to: f.to, note: '', ...(f.to === 'scheduled' ? { at: new Date(f.at).toISOString() } : {}) };

/** The earliest time to choose: a few minutes from now, in the admin's own time zone. */
export const soon = () => {
  const d = new Date(Date.now() + 5 * 60_000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
export function FinishPicker({
  value,
  onChange,
  publish,
}: {
  value: Finish;
  onChange: (f: Finish) => void;
  publish: boolean;
}) {
  const [min] = useState(soon);
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Choose
        aria-label="Publication status"
        className="!w-auto"
        value={value.to}
        onChange={(to) => onChange({ ...value, to: to as Finish['to'] })}
      >
        <option value="draft">Keep as draft</option>
        <option value="review">Send for approval</option>
        {publish ? (
          <>
            <option value="published">Publish now</option>
            <option value="scheduled">Publish later…</option>
          </>
        ) : null}
      </Choose>
      {value.to === 'scheduled' ? (
        <input
          type="datetime-local"
          aria-label="Day and time, in your time zone"
          className={`${input} !w-auto`}
          min={min}
          value={value.at}
          onChange={(e) => onChange({ ...value, at: e.target.value })}
        />
      ) : null}
    </span>
  );
}
