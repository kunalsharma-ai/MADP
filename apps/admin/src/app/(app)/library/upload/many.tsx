'use client';

import { useState } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import type { LibraryBookPage } from '@madp/contracts';
import { addBookAction, editBookAction, moveBooksAction } from '@/app/library-actions';
import { Badge, Card, CardHeader, Table, btn, input } from '@/components/ui';
import { BOOK_ACCEPT, isCoverFile, sameName, sendBook, sendCover, titleFrom } from '@/lib/library-files';
import { BookForm, draftNeeds, emptyDraft, toBook, type BookDraft } from '../book-form';
import { FinishPicker, START, finishReady, moveFor } from '../finish';
import { Choose, Drop, GenreOptions, LangOptions, Missing, Progress, sayMoved, type Desk } from '../lib';

interface Item {
  key: string;
  file: File;
  cover: File | null;
  title: string;
  /** Empty: as chosen for all. */
  authors: string;
  lang: string;
  genre: string;
  state: 'ready' | 'going' | 'done' | 'failed';
  note: string;
  book: LibraryBookPage | null;
  missing: string[];
}

/** Many books at once: what they share is filled in once, each file is a book, a cover finds its book by name. */
export function ManyFiles({
  desk,
  countries,
  publish,
}: {
  desk: Desk;
  countries: [string, string][];
  publish: boolean;
}) {
  const [shared, setShared] = useState<BookDraft>(() => emptyDraft(desk));
  const [items, setItems] = useState<Item[]>([]);
  const [finish, setFinish] = useState(START);
  const [step, setStep] = useState<{ label: string; done: number; of: number } | null>(null);
  const put = (key: string, p: Partial<Item>) =>
    setItems((l) => l.map((i) => (i.key === key ? { ...i, ...p } : i)));

  const take = (files: File[]) => {
    const books = files.filter((f) => !isCoverFile(f));
    const covers = files.filter(isCoverFile);
    setItems((was) => {
      const next = [
        ...was,
        ...books
          .filter((f) => !was.some((i) => i.file.name === f.name && i.file.size === f.size))
          .map((file): Item => ({ key: `${file.name}:${file.size}`, file, cover: null, title: titleFrom(file.name), authors: '', lang: '', genre: '', state: 'ready', note: '', book: null, missing: [] })), // prettier-ignore
      ].slice(0, 100);
      return next.map((i) => ({ ...i, cover: covers.find((c) => sameName(c.name, i.file.name)) ?? i.cover }));
    });
    const lost = covers.filter(
      (c) => ![...books, ...items.map((i) => i.file)].some((b) => sameName(b.name, c.name)),
    );
    if (lost.length)
      toast.warning(
        `${lost.length} ${lost.length === 1 ? 'picture has' : 'pictures have'} no book with the same file name: ${lost
          .slice(0, 3)
          .map((c) => c.name)
          .join(', ')}. For a comic made of pictures, use “One book”.`,
        { duration: 12_000 },
      );
  };
  const full = (i: Item): BookDraft => ({ ...shared, title: i.title, authors: i.authors || shared.authors, lang: i.lang || shared.lang, genre: i.genre || shared.genre }); // prettier-ignore
  const waiting = items.filter((i) => i.state === 'ready' || i.state === 'failed');
  const needs = [...new Set(waiting.flatMap((i) => draftNeeds(full(i))))];

  const go = async () => {
    const done: string[] = [];
    for (const [n, i] of waiting.entries()) {
      put(i.key, { state: 'going', note: '' });
      const say = (a: number, b: number) =>
        setStep({ label: `${n + 1} of ${waiting.length}: ${i.title}`, done: a, of: b });
      say(0, 1);
      let book = i.book;
      try {
        if (!book) {
          const r = await addBookAction(toBook(full(i)));
          if (!r.ok) throw new Error(r.error);
          book = r.data;
        }
        const sent = await sendBook(book.id, [i.file], say);
        book = sent.book;
        // A file often knows its title and author better than its name does; what somebody typed stays.
        const own = {
          ...(sent.about?.title && i.title === titleFrom(i.file.name)
            ? { title: sent.about.title.slice(0, 300) }
            : {}),
          ...(!i.authors && !shared.authors && sent.about?.authors.length
            ? { authors: sent.about.authors.slice(0, 12).map((a) => a.slice(0, 160)) }
            : {}),
        };
        if (Object.keys(own).length) {
          const e = await editBookAction(book.id, own);
          if (e.ok) book = e.data;
        }
        if (i.cover) await sendCover(book.id, i.cover);
        done.push(book.id);
        put(i.key, { state: 'done', book, missing: book.missing });
      } catch (e) {
        put(i.key, { state: 'failed', note: (e as Error).message, book });
      }
    }
    const move = done.length ? moveFor(done, finish) : null;
    if (move) {
      const m = await moveBooksAction(move);
      if (m.ok)
        sayMoved(finish.to === 'review' ? 'sent for approval' : finish.to === 'scheduled' ? 'scheduled' : 'published')(m.data); // prettier-ignore
      else toast.error(m.error);
    } else if (done.length) toast.success(`${done.length} books saved as drafts`);
    if (done.length < waiting.length)
      toast.error(
        `${waiting.length - done.length} did not work. The reason is in the list; press Upload to try them again.`,
      );
    setStep(null);
  };
  return (
    <div className="grid gap-5">
      <Card>
        <CardHeader
          title="1. The files"
          hint="Up to 100 at once. Put covers in too: a picture with the same name as a book becomes its cover."
        />
        <div className="px-5 py-5">
          <Drop
            label="Choose books and covers, or drop them here"
            hint="EPUB, PDF, HTML, CBZ, ZIP, and covers as JPG, PNG or WebP"
            accept={BOOK_ACCEPT}
            multiple
            files={items.map((i) => i.file)}
            onFiles={take}
            disabled={!!step}
          />
        </div>
      </Card>
      <Card>
        <CardHeader
          title="2. What they have in common"
          hint="Used for every book of this list. Below, each book can still have its own author, language and genre."
        />
        <div className="px-5 py-5">
          <BookForm
            desk={desk}
            countries={countries}
            value={shared}
            onChange={setShared}
            shared
            disabled={!!step}
          />
        </div>
      </Card>
      <Card>
        <CardHeader
          title="3. Check the list"
          hint={items.length ? `${items.length} books` : 'Nothing chosen yet'}
        />
        {items.length ? (
          <Table head={['File', 'Title', 'Author', 'Language', 'Genre', 'Cover', 'State', '']}>
            {items.map((i) => {
              const ro = !!step || i.state === 'done';
              return (
                <tr key={i.key} className="align-top">
                  <td className="max-w-40 truncate px-5 py-3 text-fg-3" title={i.file.name}>
                    {i.file.name}
                  </td>
                  <td className="px-2 py-2">
                    <input
                      className={`${input} min-w-48`}
                      dir="auto"
                      aria-label={`Title of ${i.file.name}`}
                      value={i.title}
                      disabled={ro}
                      maxLength={300}
                      onChange={(e) => put(i.key, { title: e.target.value })}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      className={`${input} min-w-36`}
                      dir="auto"
                      aria-label={`Author of ${i.file.name}`}
                      placeholder={shared.authors || 'From the file'}
                      value={i.authors}
                      disabled={ro}
                      maxLength={900}
                      onChange={(e) => put(i.key, { authors: e.target.value })}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <Choose
                      className="min-w-36"
                      aria-label={`Language of ${i.file.name}`}
                      value={i.lang}
                      disabled={ro}
                      onChange={(lang) => put(i.key, { lang })}
                    >
                      <option value="">As above</option>
                      <LangOptions langs={desk.langs} />
                    </Choose>
                  </td>
                  <td className="px-2 py-2">
                    <Choose
                      className="min-w-36"
                      aria-label={`Genre of ${i.file.name}`}
                      value={i.genre}
                      disabled={ro}
                      onChange={(genre) => put(i.key, { genre })}
                    >
                      <option value="">As above</option>
                      <GenreOptions genres={desk.genres} />
                    </Choose>
                  </td>
                  <td className="px-2 py-3 text-[12px] text-fg-3">
                    {i.cover ? <Badge tone="teal">Found</Badge> : 'From the file'}
                  </td>
                  <td className="min-w-40 px-2 py-3">
                    {i.state === 'done' && i.book ? (
                      <Link
                        dir="auto"
                        className="font-semibold text-accent"
                        href={`/library/books/${i.book.id}`}
                      >
                        Added: {i.book.title}
                      </Link>
                    ) : i.state === 'failed' ? (
                      <span className="text-[12px] text-danger">{i.note}</span>
                    ) : (
                      <span className="text-[12px] text-fg-3">
                        {i.state === 'going' ? 'Sending…' : 'Ready'}
                      </span>
                    )}
                    {i.state === 'done' ? <Missing list={i.missing} /> : null}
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
              );
            })}
          </Table>
        ) : null}
        <div className="grid gap-3 border-t border-border px-5 py-4">
          {step ? <Progress {...step} /> : null}
          {waiting.length && needs.length ? <Missing list={needs} /> : null}
          <div className="flex flex-wrap items-center gap-3">
            <FinishPicker value={finish} onChange={setFinish} publish={publish} />
            <button
              type="button"
              className={btn.primary}
              disabled={!!step || !waiting.length || !!needs.length || !finishReady(finish)}
              onClick={() => void go()}
            >
              {step
                ? 'Working… keep this page open'
                : `Upload ${waiting.length || ''} ${waiting.length === 1 ? 'book' : 'books'}`}
            </button>
          </div>
        </div>
      </Card>
    </div>
  );
}
