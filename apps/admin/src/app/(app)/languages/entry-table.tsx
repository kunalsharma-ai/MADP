'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Volume2 } from 'lucide-react';
import { LU_KIND_ONE, LU_LEVELS, type LuEntryRow } from '@madp/contracts';
import { Badge, Table, fmtDate } from '@/components/ui';
import { StepBar, type Rights } from './step-bar';
import { StateBadge } from './parts';
import { onScreen } from '@/lib/table-view';

export function EntryTable({
  rows,
  total,
  can,
  names,
  path,
}: {
  rows: LuEntryRow[];
  /** How many there are over all pages. */
  total: number;
  can: Rights;
  names: Record<string, string>;
  /** Where one entry opens. */
  path: string;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const here = rows.filter((r) => picked.includes(r.id));
  const acts = can.create || can.edit || can.check || can.manage;
  return (
    <>
      {here.length ? (
        <div className="sticky top-2 z-20 mx-5 my-3 flex flex-wrap items-center gap-3 rounded-2xl border border-accent/30 bg-surface px-4 py-3 shadow-lift">
          <span className="text-[13px] font-semibold">{here.length} chosen</span>
          <StepBar rows={here} can={can} onDone={() => setPicked([])} />
        </div>
      ) : null}
      <Table
        name="entries"
        total={total}
        detail={false}
        pin={false}
        head={[
          acts ? (
            <input
              key="all"
              type="checkbox"
              aria-label="Choose everything on this page"
              checked={here.length > 0}
              onChange={() => setPicked(here.length ? [] : onScreen('entries', rows).map((r) => r.id))}
            />
          ) : (
            ''
          ),
          'Entry',
          'Meaning',
          'What',
          'Status',
          'Voice',
          'Changed',
        ]}
      >
        {rows.map((e) => (
          <tr key={e.id} className="align-top">
            <td className="py-3 pl-5">
              {acts ? (
                <input
                  type="checkbox"
                  aria-label={`Choose ${e.title}`}
                  checked={picked.includes(e.id)}
                  onChange={() =>
                    setPicked(picked.includes(e.id) ? picked.filter((x) => x !== e.id) : [...picked, e.id])
                  }
                />
              ) : null}
            </td>
            <td className="min-w-48 px-5 py-3">
              <Link
                dir="auto"
                className="font-semibold text-accent"
                href={`${path}/${encodeURIComponent(e.id)}`}
              >
                {e.title}
              </Link>
              <span className="block text-[12px] text-fg-3">{e.key}</span>
              {e.note ? <span className="block text-[12px] text-warn">Sent back: {e.note}</span> : null}
            </td>
            <td dir="auto" className="max-w-sm px-5 py-3 text-fg-2">
              {e.about || '—'}
            </td>
            <td className="px-5 py-3 whitespace-nowrap">
              <span className="first-letter:uppercase inline-block">{LU_KIND_ONE[e.kind]}</span>
              <span className="block text-[12px] text-fg-3">
                {names[e.lang] ?? e.lang} · {LU_LEVELS[e.level]}
              </span>
            </td>
            <td className="px-5 py-3">
              <StateBadge e={e} />
            </td>
            <td className="px-5 py-3">
              {e.audio ? (
                <Badge tone={e.native ? 'teal' : 'neutral'}>
                  <Volume2 className="size-3" aria-hidden /> {e.native ? 'Native' : 'Computer'}
                </Badge>
              ) : (
                <span className="text-fg-3">—</span>
              )}
            </td>
            <td className="px-5 py-3 text-fg-3">
              {fmtDate(e.updatedAt)}
              <span className="block text-[12px]">{e.by}</span>
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}
