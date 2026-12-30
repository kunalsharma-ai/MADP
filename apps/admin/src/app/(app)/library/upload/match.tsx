'use client';

import { useState } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import type { LibraryRow } from '@madp/contracts';
import { findBooksAction } from '@/app/library-actions';
import { Badge, Card, CardHeader, Table, btn, input } from '@/components/ui';
import { BOOK_ACCEPT, isCoverFile, sameName, sendBook, sendCover, titleFrom } from '@/lib/library-files';
import { Drop, Progress, StateBadge, Thumb } from '../lib';

interface Item {
  key: string;
  file: File;
  what: 'cover' | 'file';
  /** undefined: still looking. */
  book: LibraryRow | null | undefined;
  found: LibraryRow[];
  state: 'ready' | 'done' | 'failed';
  note: string;
}
const digits = (s: string) => /(?:97[89][- ]?)?(?:\d[- ]?){9}[\dX]/i.exec(s)?.[0]?.replace(/[- ]/g, '') ?? '';

/** Files and covers for books that are there already, for example after a spreadsheet: found by title or ISBN. */
export function Match() {
  const [items, setItems] = useState<Item[]>([]);
  const [step, setStep] = useState<{ label: string; done: number; of: number } | null>(null);
  const put = (key: string, p: Partial<Item>) =>
    setItems((l) => l.map((i) => (i.key === key ? { ...i, ...p } : i)));
  const look = async (key: string, q: string, file: File) => {
    if (q.trim().length < 2) return;
    const r = await findBooksAction(q.trim().slice(0, 120));
    const found = r.ok ? r.data.items : [];
    const isbn = digits(file.name);
    const exact = found.filter(
      (b) =>
        (isbn && b.isbn.replace(/[- ]/g, '') === isbn) ||
        sameName(b.title, titleFrom(file.name)) ||
        (b.subtitle && sameName(b.subtitle, titleFrom(file.name))),
    );
    put(key, { found, book: exact.length === 1 ? exact[0] : null });
  };
  const take = async (files: File[]) => {
    const fresh = files
      .filter((f) => !items.some((i) => i.key === `${f.name}:${f.size}`))
      .slice(0, 100)
      .map((file): Item => ({ key: `${file.name}:${file.size}`, file, what: isCoverFile(file) ? 'cover' : 'file', book: undefined, found: [], state: 'ready', note: '' })); // prettier-ignore
    setItems((l) => [...l, ...fresh]);
    for (const i of fresh)
      await look(i.key, digits(i.file.name) || titleFrom(i.file.name).replace(/[-–]?\s*cover$/i, ''), i.file);
  };
  const ready = items.filter((i) => i.book && i.state !== 'done');
  const go = async () => {
    let n = 0;
    let failed = 0;
    for (const i of ready) {
      const label = `${++n} of ${ready.length}: ${i.file.name}`;
      setStep({ label, done: 0, of: 1 });
      try {
        if (i.what === 'cover') await sendCover(i.book!.id, i.file);
        else await sendBook(i.book!.id, [i.file], (done, of) => setStep({ label, done, of }));
        put(i.key, { state: 'done', note: '' });
      } catch (e) {
        failed++;
        put(i.key, { state: 'failed', note: (e as Error).message });
      }
    }
    setStep(null);
    if (failed)
      toast.error(`${ready.length - failed} added, ${failed} not. The reason stands beside each file.`);
    else toast.success('Finished. The books can be published on the Books screen.');
  };
  return (
    <Card>
      <CardHeader
        title="Files and covers for books already there"
        hint="Name each file like the title or the ISBN of its book. Pictures become covers, everything else the book itself. An older file is replaced; readers keep their notes and places."
      />
      <div className="px-5 py-5">
        <Drop
          label="Choose the files, or drop them here"
          hint="EPUB, PDF, HTML, CBZ, ZIP, JPG, PNG or WebP"
          accept={BOOK_ACCEPT}
          multiple
          files={items.map((i) => i.file)}
          onFiles={(f) => void take(f)}
          disabled={!!step}
        />
      </div>
      {items.length ? (
        <Table head={['File', 'Is a', 'Book', 'State', '']}>
          {items.map((i) => (
            <tr key={i.key} className="align-top">
              <td className="max-w-52 truncate px-5 py-3" title={i.file.name}>
                {i.file.name}
              </td>
              <td className="px-5 py-3">
                <Badge tone={i.what === 'cover' ? 'accent' : 'neutral'}>
                  {i.what === 'cover' ? 'Cover' : 'Book file'}
                </Badge>
              </td>
              <td className="px-5 py-3">
                {i.book ? (
                  <span className="flex items-center gap-2">
                    <Thumb id={i.book.cover} title={i.book.title} className="h-10 w-7" />
                    <Link
                      dir="auto"
                      className="font-semibold text-accent"
                      href={`/library/books/${i.book.id}`}
                    >
                      {i.book.title}
                    </Link>
                    <StateBadge state={i.book.state} />
                  </span>
                ) : i.book === undefined ? (
                  <span className="text-fg-3">Looking…</span>
                ) : (
                  <span className="grid gap-1.5">
                    <input
                      type="search"
                      className={`${input} max-w-72`}
                      placeholder="Find the book by title or ISBN"
                      aria-label={`Find the book for ${i.file.name}`}
                      onKeyDown={(e) => e.key === 'Enter' && void look(i.key, e.currentTarget.value, i.file)}
                    />
                    {i.found.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        dir="auto"
                        className="text-left text-accent hover:underline"
                        onClick={() => put(i.key, { book: b })}
                      >
                        {b.title} <span className="text-fg-3">{b.authors[0]}</span>
                      </button>
                    ))}
                  </span>
                )}
              </td>
              <td className="px-5 py-3">
                {i.state === 'done' ? (
                  <Badge tone="teal">Added</Badge>
                ) : i.state === 'failed' ? (
                  <span className="text-danger">{i.note}</span>
                ) : (
                  <span className="text-fg-3">{i.book ? 'Ready' : 'Choose a book'}</span>
                )}
              </td>
              <td className="px-2 py-2">
                <button
                  type="button"
                  className={btn.ghost}
                  disabled={!!step}
                  aria-label={`Take ${i.file.name} off the list`}
                  onClick={() => setItems(items.filter((x) => x.key !== i.key))}
                >
                  <X className="size-4" aria-hidden />
                </button>
              </td>
            </tr>
          ))}
        </Table>
      ) : null}
      <div className="grid gap-3 border-t border-border px-5 py-4">
        {step ? <Progress {...step} /> : null}
        <div>
          <button
            type="button"
            className={btn.primary}
            disabled={!!step || !ready.length}
            onClick={() => void go()}
          >
            {step
              ? 'Working… keep this page open'
              : `Send ${ready.length} ${ready.length === 1 ? 'file' : 'files'}`}
          </button>
        </div>
      </div>
    </Card>
  );
}
