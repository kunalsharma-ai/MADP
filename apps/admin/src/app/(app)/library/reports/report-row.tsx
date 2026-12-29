'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { LibraryReport } from '@madp/contracts';
import { answerReportAction } from '@/app/library-actions';
import { Badge, btn, fmtDate, input } from '@/components/ui';
import { useDo } from '../lib';

export function ReportRow({ r, can, book }: { r: LibraryReport; can: boolean; book?: boolean }) {
  const [note, setNote] = useState('');
  const { pending, run } = useDo();
  return (
    <li className="grid gap-2 px-5 py-4 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        {book ? (
          <Link dir="auto" className="font-semibold text-accent" href={`/library/books/${r.book}`}>
            {r.title}
          </Link>
        ) : null}
        <Badge tone={r.open ? 'warn' : 'teal'}>{r.open ? 'Open' : 'Settled'}</Badge>
        <span className="text-fg-3">{fmtDate(r.createdAt)}</span>
      </div>
      <p dir="auto" className="whitespace-pre-line text-fg">
        {r.text}
      </p>
      {r.note ? <p className="text-fg-3">Note: {r.note}</p> : null}
      {can ? (
        <div className="flex flex-wrap items-center gap-2">
          {r.open ? (
            <input
              className={`${input} max-w-sm`}
              aria-label="What was done"
              placeholder="What was done (for the team only)"
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
            />
          ) : null}
          <button
            type="button"
            className={btn.secondary}
            disabled={pending}
            onClick={() =>
              run(
                () => answerReportAction(r.id, !r.open, note.trim()),
                r.open ? 'Report settled' : 'Report open again',
              )
            }
          >
            {r.open ? 'Settle' : 'Open again'}
          </button>
        </div>
      ) : null}
    </li>
  );
}
