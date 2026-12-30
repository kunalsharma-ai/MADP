'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { LIBRARY_LICENCES, type LibraryBookPage } from '@madp/contracts';
import { addBookAction, moveBooksAction } from '@/app/library-actions';
import { Card, CardHeader, btn } from '@/components/ui';
import { SmallModal } from '@/components/small-modal';
import { BOOK_ACCEPT, COVER_ACCEPT, sendBook, sendCover } from '@/lib/library-files';
import { BookForm, draftNeeds, emptyDraft, toBook, type BookDraft } from '../book-form';
import { FinishPicker, START, finishReady, moveFor } from '../finish';
import { Drop, Missing, Progress, StateBadge, Thumb, sayMoved, type Desk } from '../lib';

export function OneBook({
  desk,
  countries,
  publish,
}: {
  desk: Desk;
  countries: [string, string][];
  publish: boolean;
}) {
  const [draft, setDraft] = useState<BookDraft>(() => emptyDraft(desk));
  const [files, setFiles] = useState<File[]>([]);
  const [cover, setCover] = useState<File[]>([]);
  const [finish, setFinish] = useState(START);
  const [step, setStep] = useState<{ label: string; done: number; of: number } | null>(null);
  const [twin, setTwin] = useState<string | null>(null);
  const [made, setMade] = useState<LibraryBookPage | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!cover[0]) return setPreview(null);
    const u = URL.createObjectURL(cover[0]);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [cover]);
  // Leaving in the middle would lose the rest of the file.
  useEffect(() => {
    if (!step) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', stay);
    return () => removeEventListener('beforeunload', stay);
  }, [step]);

  const needs = draftNeeds(draft);
  const link = !!draft.licence && !LIBRARY_LICENCES[draft.licence].keep;
  const save = async (again = false) => {
    setTwin(null);
    setStep({ label: 'Saving the details', done: 0, of: 1 });
    let book: LibraryBookPage | null = null;
    try {
      const r = await addBookAction(toBook(draft), again);
      if (!r.ok) {
        if (/already/i.test(r.error) && !again) return setTwin(r.error);
        throw new Error(r.error);
      }
      book = r.data;
      if (files.length && !link)
        book = (
          await sendBook(book.id, files, (done, of) => setStep({ label: 'Sending the book', done, of }))
        ).book;
      if (cover[0]) {
        setStep({ label: 'Sending the cover', done: 0, of: 1 });
        await sendCover(book.id, cover[0]);
        book = { ...book, coverOwn: true };
      }
      const move = moveFor([book.id], finish);
      if (move) {
        const m = await moveBooksAction(move);
        if (!m.ok) throw new Error(m.error);
        sayMoved(
          finish.to === 'review'
            ? 'sent for approval'
            : finish.to === 'scheduled'
              ? 'scheduled'
              : 'published',
        )(m.data);
        if (m.data.moved.length) book = { ...book, state: finish.to as LibraryBookPage['state'] };
      } else toast.success('Saved as a draft');
      setMade(book);
      setDraft({ ...emptyDraft(desk), lang: draft.lang, genre: draft.genre, licence: draft.licence, sourceName: draft.sourceName }); // prettier-ignore
      setFiles([]);
      setCover([]);
    } catch (e) {
      toast.error((e as Error).message, { duration: 12_000 });
      // The details are kept as a draft; only the file has to be sent again.
      if (book) setMade(book);
    } finally {
      setStep(null);
    }
  };
  if (made)
    return (
      <Card>
        <div className="flex flex-wrap items-center gap-4 px-5 py-6">
          <Thumb id={made.cover} title={made.title} className="h-24 w-16" />
          <div className="min-w-0 flex-1">
            <StateBadge state={made.state} />
            <p dir="auto" className="mt-1 text-[17px] font-semibold">
              {made.title}
            </p>
            <Missing list={made.state === 'published' || made.state === 'scheduled' ? [] : made.missing} />
          </div>
          <Link href={`/library/books/${made.id}`} className={btn.secondary}>
            Open the book
          </Link>
          <button type="button" className={btn.primary} onClick={() => setMade(null)}>
            Add another book
          </button>
        </div>
      </Card>
    );
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <Card>
        <CardHeader title="Book details" hint="* mandatory. The rest is optional." />
        <div className="px-5 py-5">
          <BookForm desk={desk} countries={countries} value={draft} onChange={setDraft} disabled={!!step} />
        </div>
      </Card>
      <Card className="xl:sticky xl:top-4">
        <CardHeader title="Files" />
        <div className="grid gap-3.5 px-5 py-5">
          {link ? (
            <p className="rounded-xl bg-accent-soft px-3 py-2 text-[12.5px] text-accent">
              This licence only allows a link. Readers open the book on its own site, so no file is needed.
            </p>
          ) : (
            <Drop
              label="Book file"
              hint="EPUB, PDF, HTML, CBZ, ZIP or pictures"
              accept={BOOK_ACCEPT}
              multiple
              files={files}
              onFiles={setFiles}
              disabled={!!step}
            />
          )}
          <Drop
            label="Cover image"
            hint="JPG, PNG or WebP"
            accept={COVER_ACCEPT}
            files={cover}
            onFiles={setCover}
            disabled={!!step}
          />
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={preview}
              alt="The chosen cover"
              className="mx-auto max-h-56 rounded-lg border border-border shadow-soft"
            />
          ) : (
            <p className="text-[12px] text-fg-3">
              Without a cover, the one inside the file is used, or the app draws one from the title and genre.
            </p>
          )}
          <hr className="border-border" />
          <FinishPicker value={finish} onChange={setFinish} publish={publish} />
          {needs.length ? <Missing list={needs} /> : null}
          {step ? <Progress {...step} /> : null}
          <button
            type="button"
            className={`${btn.primary} justify-center`}
            disabled={!!step || !!needs.length || !finishReady(finish)}
            onClick={() => void save()}
          >
            {
              step
              ? 'Working…'
              : { draft: 'Save the draft', review: 'Save and send for approval', published: 'Save and publish', scheduled: 'Save and schedule' }[finish.to] /* prettier-ignore */
            }
          </button>
        </div>
      </Card>
      {twin ? (
        <SmallModal title="Is this book there already?" onClose={() => setTwin(null)}>
          <p className="text-[13px] text-fg-2">{twin}</p>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Link href={`/library/books?q=${encodeURIComponent(draft.title)}`} className={btn.secondary}>
              Look at it
            </Link>
            <button type="button" className={btn.primary} onClick={() => void save(true)}>
              Add it anyway
            </button>
          </div>
        </SmallModal>
      ) : null}
    </div>
  );
}
