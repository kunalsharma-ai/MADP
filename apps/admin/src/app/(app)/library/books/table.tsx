'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Star } from 'lucide-react';
import { LIBRARY_FORMS, LIBRARY_LICENCES, type LibraryRow } from '@madp/contracts';
import { Badge, Table, fmt, fmtDate } from '@/components/ui';
import { StateBadge, Thumb, type Can } from '../lib';
import { MoveBar } from '../move-bar';
import { onScreen } from '@/lib/table-view';

export function BooksTable({
  rows,
  total,
  can,
  names,
}: {
  rows: LibraryRow[];
  /** How many there are over all pages. */
  total: number;
  can: Can;
  names: { langs: Record<string, string>; genres: Record<string, string> };
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const here = picked.filter((id) => rows.some((r) => r.id === id));
  const acts = can.create || can.edit || can.delete || can.manage;
  return (
    <>
      {here.length ? (
        <div className="sticky top-2 z-20 mx-5 my-3 flex flex-wrap items-center gap-3 rounded-2xl border border-accent/30 bg-surface px-4 py-3 shadow-lift">
          <span className="text-[13px] font-semibold">{here.length} chosen</span>
          <MoveBar
            key={here.join()}
            ids={here}
            states={rows.filter((r) => here.includes(r.id)).map((r) => r.state)}
            can={can}
            onDone={() => setPicked([])}
          />
        </div>
      ) : null}
      <Table
        name="books"
        total={total}
        detail={false}
        pin={false}
        head={[
          acts ? (
            <input
              key="all"
              type="checkbox"
              aria-label="Choose every book on this page"
              checked={here.length > 0}
              onChange={() => setPicked(here.length ? [] : onScreen('books', rows).map((r) => r.id))}
            />
          ) : (
            ''
          ),
          'Book',
          'Language',
          'Genre',
          'Status',
          'Licence',
          'Readers',
          'Changed',
        ]}
      >
        {rows.map((b) => (
          <tr key={b.id} className="align-middle">
            <td className="py-2.5 pl-5">
              {acts ? (
                <input
                  type="checkbox"
                  aria-label={`Choose ${b.title}`}
                  checked={here.includes(b.id)}
                  onChange={() =>
                    setPicked(here.includes(b.id) ? here.filter((x) => x !== b.id) : [...here, b.id])
                  }
                />
              ) : null}
            </td>
            <td className="min-w-64 px-5 py-2.5">
              <Link href={`/library/books/${b.id}`} className="flex items-center gap-3">
                <Thumb id={b.cover} title={b.title} />
                <span className="min-w-0">
                  <span dir="auto" className="line-clamp-2 font-semibold text-fg hover:text-accent">
                    {b.title}
                    {b.featured ? (
                      <Star
                        className="ml-1 inline size-3.5 fill-[#f59e0b] text-[#f59e0b]"
                        aria-label="Featured"
                      />
                    ) : null}
                  </span>
                  <span dir="auto" className="line-clamp-1 text-[12px] text-fg-3">
                    {b.authors.join(', ') || 'No author given'}
                  </span>
                </span>
              </Link>
            </td>
            <td className="px-5 py-2.5">{names.langs[b.lang] ?? b.lang}</td>
            <td className="px-5 py-2.5">
              <span className="block">{names.genres[b.genres[0]!] ?? b.genres[0]}</span>
              <span className="text-[12px] text-fg-3">{LIBRARY_FORMS[b.form]}</span>
            </td>
            <td className="px-5 py-2.5">
              <span className="grid justify-items-start gap-1">
                <StateBadge state={b.state} />
                {b.state === 'scheduled' && b.publishAt ? (
                  <span className="text-[12px] text-fg-3">{fmtDate(b.publishAt)}</span>
                ) : null}
                {b.openReports ? (
                  <Badge tone="danger">
                    {b.openReports} {b.openReports === 1 ? 'report' : 'reports'}
                  </Badge>
                ) : null}
                {!b.linkOk ? <Badge tone="warn">Its site does not answer</Badge> : null}
                {b.missing.length && b.state !== 'published' && b.state !== 'removed' ? (
                  <span className="text-[12px] text-warn" title={b.missing.join(', ')}>
                    {b.missing.length} still needed
                  </span>
                ) : null}
              </span>
            </td>
            <td className="px-5 py-2.5 text-fg-2">{LIBRARY_LICENCES[b.licence].name}</td>
            <td className="num px-5 py-2.5">{fmt(b.readers)}</td>
            <td className="px-5 py-2.5 text-fg-3">{fmtDate(b.changedAt)}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}
