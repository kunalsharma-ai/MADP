'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Search } from 'lucide-react';
import { fmt, input } from '@/components/ui';
import { optionsPageAction, type OptionsPage } from '../actions';

/**
 * A very long answer list (a city question has about 129k answers) shown page by page and searched on the server, so
 * the browser never holds the whole list. It is read only here: MADP can only replace a question's whole list on the
 * panel, and a list this long can't be sent that way.
 */
export function BigOptionList({ name, total }: { name: string; total: number }) {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<OptionsPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Search after a short pause in typing, not on every key.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(text);
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [text]);

  useEffect(() => {
    let live = true;
    setLoading(true);
    void optionsPageAction(name, q, page).then((r) => {
      if (!live) return;
      setLoading(false);
      if (r.ok) {
        setData(r.data);
        setError(null);
      } else setError(r.error);
    });
    return () => {
      live = false;
    };
  }, [name, q, page]);

  return (
    <div className="grid gap-3">
      <p className="rounded-xl bg-accent-soft px-4 py-3 text-[13px] text-fg">
        This question has {fmt(total)} answers, so they are shown 50 at a time. Search to find one. A list
        this long can&apos;t be changed from here: the panel only takes a whole list at once, and this one is
        too big to send.
      </p>
      <label className="relative block">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-3"
          aria-hidden
        />
        <input
          className={`${input} pl-9`}
          placeholder="Search answers by value or wording"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Search answers"
        />
      </label>
      {error ? <p className="text-[13px] text-danger">{error}</p> : null}
      <div className="overflow-hidden rounded-xl border border-border">
        <table className="w-full text-[13px]">
          <thead className="bg-surface-2 text-left text-fg-3">
            <tr>
              <th className="px-3 py-2 font-medium">Value</th>
              <th className="px-3 py-2 font-medium">Wording</th>
              <th className="px-3 py-2 font-medium">Shown for</th>
            </tr>
          </thead>
          <tbody>
            {(data?.items ?? []).map((o, i) => (
              <tr key={`${o.value}-${i}`} className="border-t border-border/70">
                <td className="px-3 py-1.5 font-mono text-[12px] text-fg-2">{o.value}</td>
                <td className="px-3 py-1.5 text-fg">{o.label}</td>
                <td className="px-3 py-1.5 text-fg-3">{o.parentValue.join(', ') || 'everyone'}</td>
              </tr>
            ))}
            {!loading && data && !data.items.length ? (
              <tr>
                <td colSpan={3} className="px-3 py-4 text-center text-fg-3">
                  No answer matches “{q}”.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between gap-2 text-[13px] text-fg-2">
        <span className="inline-flex items-center gap-2">
          {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {data
            ? `${fmt(data.matched)} ${q ? 'matching' : 'answers'} · page ${fmt(data.page)} of ${fmt(data.pages)}`
            : 'Loading…'}
        </span>
        <span className="inline-flex gap-2">
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 disabled:opacity-40"
            disabled={loading || !data || data.page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <ChevronLeft className="size-4" aria-hidden /> Previous
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 disabled:opacity-40"
            disabled={loading || !data || data.page >= data.pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next <ChevronRight className="size-4" aria-hidden />
          </button>
        </span>
      </div>
    </div>
  );
}
