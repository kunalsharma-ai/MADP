'use client';

import { useState } from 'react';
import { SearchX } from 'lucide-react';
import { Badge, Card, CardHeader, btn, fmtDate, input } from '@/components/ui';
import { useSupportCall } from '../use-call';

/** The weekly unmatched review (spec 9.1): common words and phrases, and each message, to turn into keywords. */
export function UnmatchedList({
  data,
}: {
  data: {
    words: { term: string; count: number }[];
    phrases: { term: string; count: number }[];
    texts: {
      ticketId: number;
      ticketNo: string;
      panel: string;
      text: string;
      reviewed: boolean;
      converted: string | null;
      createdAt: string;
    }[];
  };
}) {
  const { pending, run } = useSupportCall();
  const [pick, setPick] = useState<Record<number, { intent: string; kw: string }>>({});
  return (
    <Card>
      <CardHeader
        title={
          <span className="inline-flex items-center gap-2">
            <SearchX className="size-4 text-warn" aria-hidden /> Unmatched review
          </span>
        }
        hint="Messages where no topic was found. Add the words that should have matched to a topic; the next member with the same words gets an answer."
      />
      <div className="grid gap-4 px-5 py-4 lg:grid-cols-2">
        <div>
          <p className="mb-1 text-[12px] font-semibold">Common words</p>
          <div className="flex flex-wrap gap-1.5">
            {data.words.map((w) => (
              <span key={w.term} className="rounded-full bg-surface-2 px-2 py-0.5 text-[12px]">
                {w.term} <strong className="num">{w.count}</strong>
              </span>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1 text-[12px] font-semibold">Common two-word phrases</p>
          <div className="flex flex-wrap gap-1.5">
            {data.phrases.map((w) => (
              <span key={w.term} className="rounded-full bg-accent-soft px-2 py-0.5 text-[12px]">
                {w.term} <strong className="num">{w.count}</strong>
              </span>
            ))}
          </div>
        </div>
      </div>
      <ul className="divide-y divide-border border-t border-border">
        {data.texts.slice(0, 60).map((t) => (
          <li key={t.ticketId} className="grid gap-2 px-5 py-3 text-[13px] lg:grid-cols-[1fr_auto]">
            <div className="min-w-0">
              <p className="text-[11px] text-fg-3">
                {t.ticketNo} · {fmtDate(t.createdAt)}{' '}
                {t.reviewed ? (
                  <Badge tone="teal">{t.converted ? `Added to ${t.converted}` : 'Reviewed'}</Badge>
                ) : null}
              </p>
              <p className="break-words">{t.text}</p>
            </div>
            {!t.reviewed ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  className={`${input} w-20`}
                  placeholder="R2"
                  aria-label="Intent"
                  value={pick[t.ticketId]?.intent ?? ''}
                  onChange={(e) =>
                    setPick({
                      ...pick,
                      [t.ticketId]: { kw: pick[t.ticketId]?.kw ?? '', intent: e.target.value.toUpperCase() },
                    })
                  }
                />
                <input
                  className={`${input} w-52`}
                  placeholder="keywords, comma separated"
                  aria-label="Keywords"
                  value={pick[t.ticketId]?.kw ?? ''}
                  onChange={(e) =>
                    setPick({
                      ...pick,
                      [t.ticketId]: { intent: pick[t.ticketId]?.intent ?? '', kw: e.target.value },
                    })
                  }
                />
                <button
                  className={btn.secondary}
                  disabled={pending}
                  onClick={() => {
                    const p = pick[t.ticketId];
                    run(
                      'POST',
                      `/support/config/unmatched/${t.ticketId}/review`,
                      {
                        intentCode: p?.intent || null,
                        keywords: (p?.kw ?? '')
                          .split(',')
                          .map((k) => k.trim().toLowerCase())
                          .filter((k) => k.length >= 2),
                      },
                      { ok: p?.intent ? 'Keywords added' : 'Marked reviewed' },
                    );
                  }}
                >
                  {pick[t.ticketId]?.intent ? 'Add' : 'Reviewed'}
                </button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
