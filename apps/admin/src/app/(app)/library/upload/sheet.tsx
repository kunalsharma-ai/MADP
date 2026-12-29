'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { LIBRARY_ALWAYS, LIBRARY_COLUMNS, LIBRARY_FIELDS, libraryColumns, libraryFromRow, libraryMust, type LibraryBulkRow, type LibraryField, type ParsedTable } from '@madp/contracts'; // prettier-ignore
import { bulkBooksAction, moveBooksAction } from '@/app/library-actions';
import { UploadButton } from '@/components/files';
import { Badge, Card, CardHeader, Table, btn } from '@/components/ui';
import { FinishPicker, START, finishReady, moveFor } from '../finish';
import { Progress, sayMoved, type Desk } from '../lib';

/** So many rows travel together. */
const PACK = 50;
const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);

/** A spreadsheet of book details. It is checked first; nothing is added before the admin has seen the check. */
export function Sheet({ desk, publish }: { desk: Desk; publish: boolean }) {
  const [name, setName] = useState('');
  const [rows, setRows] = useState<string[][]>([]);
  const [checked, setChecked] = useState<LibraryBulkRow[] | null>(null);
  const [added, setAdded] = useState(false);
  const [finish, setFinish] = useState(START);
  const [step, setStep] = useState<{ label: string; done: number; of: number } | null>(null);
  const at = useMemo(() => libraryColumns(rows[0] ?? []), [rows]);
  const start = desk.template.start;

  const template = () => {
    const keys = Object.keys(LIBRARY_COLUMNS);
    const must = (k: string) => k in LIBRARY_FIELDS && libraryMust(desk.template, k as LibraryField);
    const head = keys.map((k) => LIBRARY_COLUMNS[k]!.label + (must(k) ? ' *' : ''));
    const line = (l: string[]) => l.map(cell).join(',');
    const csv = `\uFEFF${line(head)}\r\n${line(keys.map((k) => LIBRARY_COLUMNS[k]!.example))}\r\n`;
    const u = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = u;
    a.download = 'library-books-template.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
  };
  const run = async (books: Record<string, unknown>[], dry: boolean) => {
    const out: LibraryBulkRow[] = [];
    try {
      for (let i = 0; i < books.length; i += PACK) {
        setStep({ label: dry ? 'Checking the rows' : 'Adding the books', done: i, of: books.length });
        const r = await bulkBooksAction(books.slice(i, i + PACK), dry);
        if (!r.ok) throw new Error(`Rows ${i + 2} to ${Math.min(i + PACK, books.length) + 1}: ${r.error}`);
        out.push(
          ...r.data.rows.map((x, n) => ({
            ...x,
            row: i + n,
            // rows are counted per pack there, and from the headings here
            errors: x.errors.map((e) =>
              e.replace(/(as row )(\d+)$/, (_, a: string, k: string) => a + (i + Number(k) + 1)),
            ),
          })),
        );
      }
      return out;
    } catch (e) {
      toast.error((e as Error).message, { duration: 12_000 });
      return out.length ? out : null;
    } finally {
      setStep(null);
    }
  };
  const booksOf = (l: string[][]) => {
    const col = libraryColumns(l[0] ?? []);
    return l.slice(1).map((r) => libraryFromRow(r, col, desk, { ...(start.lang ? { lang: start.lang } : {}), ...(start.genre ? { genres: [start.genre] } : {}), ...(start.publisher ? { publisher: start.publisher } : {}), ...(start.country ? { country: start.country } : {}), ...(start.age ? { age: start.age } : {}) })); // prettier-ignore
  };
  const open = async (t: ParsedTable, file: string) => {
    const l = (t.sheets[0]?.rows ?? []).filter((r) => r.some((c) => c.trim()));
    if (l.length < 2) return void toast.error('There are no books under the headings of this sheet.');
    if (libraryColumns(l[0]!).title === undefined)
      return void toast.error(
        'There is no column “Book Title”. Use the sheet from “Download the empty sheet”.',
      );
    if (l.length > 2001) return void toast.error('Up to 2,000 books in one sheet. Split it, please.');
    setName(file);
    setRows(l);
    setAdded(false);
    setChecked(await run(booksOf(l), true));
  };
  const good = (checked ?? []).filter((r) => !r.errors.length && !r.id);
  const bad = (checked ?? []).filter((r) => r.errors.length);
  const add = async () => {
    const all = booksOf(rows);
    const r = await run(
      good.map((g) => all[g.row]!),
      false,
    );
    if (!r) return;
    const by = new Map(r.map((x, n) => [good[n]!.row, x]));
    setChecked((c) => c!.map((x) => (by.has(x.row) ? { ...by.get(x.row)!, row: x.row } : x)));
    setAdded(true);
    const ids = r.flatMap((x) => x.id ?? []);
    toast.success(`${ids.length} books added as drafts`);
    for (let i = 0; i < ids.length; i += 200) {
      const move = moveFor(ids.slice(i, i + 200), finish);
      if (!move) break;
      const m = await moveBooksAction(move);
      if (m.ok)
        sayMoved(finish.to === 'review' ? 'sent for approval' : finish.to === 'scheduled' ? 'scheduled' : 'published')(m.data); // prettier-ignore
      else toast.error(m.error);
    }
  };
  const unknown = (rows[0] ?? []).filter((h, i) => h.trim() && !Object.values(at).includes(i));
  return (
    <div className="grid gap-5">
      <Card>
        <CardHeader
          title="1. The sheet"
          hint="Excel or CSV, one book in each row. Languages and genres can be written as you say them: “Hindi”, “हिन्दी” or “hi”."
        />
        <div className="flex flex-wrap items-center gap-3 px-5 py-5">
          <button type="button" className={btn.secondary} onClick={template}>
            <Download className="size-4" aria-hidden /> Download the empty sheet
          </button>
          <UploadButton
            kind="table"
            label="Upload the filled sheet"
            onParsed={(t, f) => void open(t, f)}
            disabled={!!step}
          />
          {name ? <span className="text-[13px] text-fg-3">{name}</span> : null}
        </div>
        <p className="px-5 pb-5 text-[12.5px] text-fg-3">
          Mandatory in every row:{' '}
          {LIBRARY_ALWAYS.filter((f) => f !== 'file' && f !== 'state')
            .map((f) => LIBRARY_FIELDS[f])
            .join(', ')}
          . The files and covers of the books are added afterwards under{' '}
          <Link className="font-semibold text-accent" href="/library/upload?tab=match">
            Files & covers for books already there
          </Link>
          , all together, by title or ISBN.
        </p>
        {step ? (
          <div className="px-5 pb-5">
            <Progress {...step} />
          </div>
        ) : null}
      </Card>
      {checked ? (
        <Card>
          <CardHeader
            title="2. The check"
            hint={added ? 'These books are in the library now.' : 'Nothing has been added yet.'}
            action={
              <span className="flex gap-1.5">
                <Badge tone="teal">{added ? checked.filter((r) => r.id).length : good.length} good</Badge>
                {bad.length ? <Badge tone="danger">{bad.length} with a mistake</Badge> : null}
              </span>
            }
          />
          {unknown.length ? (
            <p className="px-5 pt-3 text-[12.5px] text-warn">
              Columns nobody knows, left out: {unknown.join(', ')}
            </p>
          ) : null}
          <div className="max-h-[520px] overflow-y-auto">
            <Table head={['Row', 'Title', 'What is wrong', 'Needed before publishing']}>
              {checked.map((r) => (
                <tr key={r.row} className="align-top">
                  <td className="num px-5 py-2.5 text-fg-3">{r.row + 2}</td>
                  <td dir="auto" className="px-5 py-2.5 font-medium">
                    {r.id ? (
                      <Link className="text-accent" href={`/library/books/${r.id}`}>
                        {r.title}
                      </Link>
                    ) : (
                      r.title || '—'
                    )}
                  </td>
                  <td className="px-5 py-2.5 text-danger">
                    {r.errors.join(' · ') || <span className="text-fg-3">Nothing</span>}
                    {r.twin ? (
                      <Link className="ml-1 font-semibold text-accent" href={`/library/books/${r.twin.id}`}>
                        See that book
                      </Link>
                    ) : null}
                  </td>
                  <td className="px-5 py-2.5 text-fg-3">{r.missing.join(', ')}</td>
                </tr>
              ))}
            </Table>
          </div>
          {!added && good.length ? (
            <div className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-4">
              <FinishPicker value={finish} onChange={setFinish} publish={publish} />
              <button
                type="button"
                className={btn.primary}
                disabled={!!step || !finishReady(finish)}
                onClick={() => void add()}
              >
                Add {good.length} {good.length === 1 ? 'book' : 'books'}
              </button>
              {bad.length ? (
                <span className="text-[12.5px] text-fg-3">Rows with a mistake are left out.</span>
              ) : null}
            </div>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}
