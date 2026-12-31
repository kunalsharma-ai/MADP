'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { LuReport } from '@madp/contracts';
import { answerLanguageReportAction } from '@/app/language-actions';
import { Badge, btn, fmtDate, input } from '@/components/ui';
import { useDo } from '../../library/lib';

export function LanguageReport({ r, can }: { r: LuReport; can: boolean }) {
  const [answer, setAnswer] = useState('');
  const { pending, run } = useDo();
  return (
    <li className="grid gap-2 px-5 py-4 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          dir="auto"
          className="font-semibold text-accent"
          href={`/languages/content/${encodeURIComponent(r.entry)}`}
        >
          {r.title}
        </Link>
        <span className="text-[12px] text-fg-3">{r.entry}</span>
        <Badge tone={r.open ? 'warn' : 'teal'}>{r.open ? 'Open' : 'Settled'}</Badge>
        <span className="text-fg-3">{fmtDate(r.at)}</span>
      </div>
      <p dir="auto" className="whitespace-pre-line text-fg">
        {r.text}
      </p>
      {r.answer ? <p className="text-fg-3">Note: {r.answer}</p> : null}
      {can ? (
        <div className="flex flex-wrap items-center gap-2">
          {r.open ? (
            <input
              className={`${input} max-w-sm`}
              aria-label="What was done"
              placeholder="What was done (for the team only)"
              value={answer}
              maxLength={500}
              onChange={(e) => setAnswer(e.target.value)}
            />
          ) : null}
          <button
            type="button"
            className={btn.secondary}
            disabled={pending}
            onClick={() =>
              run(
                () => answerLanguageReportAction(r.id, { open: !r.open, answer: answer.trim() }),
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
