'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  LIBRARY_LICENCES,
  type LibraryBookInput,
  type LibraryBookPage,
  type LibraryPart,
} from '@madp/contracts';
import { cardsAction, editBookAction, readPartAction, removeCoverAction } from '@/app/library-actions';
import { SmallModal } from '@/components/small-modal';
import { Badge, Card, CardHeader, btn } from '@/components/ui';
import { BOOK_ACCEPT, COVER_ACCEPT, sendBook, sendCover } from '@/lib/library-files';
import { BookForm, draftNeeds, draftOf, toBook } from '../../book-form';
import { KeyPoints } from './key-points';
import { ChapterText } from './pictures';
import { Drop, Missing, Progress, useDo, type Desk } from '../../lib';

export function EditBook({
  b,
  desk,
  countries,
  can,
}: {
  b: LibraryBookPage;
  desk: Desk;
  countries: [string, string][];
  can: boolean;
}) {
  const [was] = useState(() => draftOf(b));
  const [d, setD] = useState(was);
  const { pending, run } = useDo();
  const now = toBook(d);
  const old = toBook(was);
  // Only what changed travels, so two admins on one book don't undo each other.
  const changed = Object.fromEntries(
    Object.entries(now).filter(
      ([k, v]) => JSON.stringify(v) !== JSON.stringify(old[k as keyof LibraryBookInput]),
    ),
  ) as LibraryBookInput;
  const n = Object.keys(changed).length;
  return (
    <Card>
      <CardHeader
        title="Details"
        hint={can ? '* mandatory. The rest is optional.' : 'You can look, not change.'}
      />
      <div className="px-5 py-5">
        <BookForm desk={desk} countries={countries} value={d} onChange={setD} disabled={!can || pending} />
      </div>
      {can ? (
        <div className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-4">
          <button
            type="button"
            className={btn.primary}
            disabled={pending || !n || !!draftNeeds(d).length}
            onClick={() => run(() => editBookAction(b.id, changed), 'Saved')}
          >
            {pending ? 'Working…' : 'Save'}
          </button>
          {n ? (
            <button type="button" className={btn.ghost} onClick={() => setD(was)}>
              Undo the changes
            </button>
          ) : null}
          <Missing list={draftNeeds(d)} />
        </div>
      ) : null}
    </Card>
  );
}

export function Files({ b, canRemove }: { b: LibraryBookPage; canRemove: boolean }) {
  const [step, setStep] = useState<{ label: string; done: number; of: number } | null>(null);
  const router = useRouter();
  const { pending, run } = useDo();
  const link = !LIBRARY_LICENCES[b.licence].keep;
  const work = async (
    label: string,
    done: string,
    go: (say: (a: number, of: number) => void) => Promise<unknown>,
  ) => {
    setStep({ label, done: 0, of: 1 });
    try {
      await go((a, of) => setStep({ label, done: a, of }));
      toast.success(done);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message, { duration: 12_000 });
    } finally {
      setStep(null);
    }
  };
  return (
    <Card>
      <CardHeader
        title="File and cover"
        hint={
          b.parts
            ? 'A new file takes the place of the old one. Readers keep their place, bookmarks, highlights and notes.'
            : undefined
        }
      />
      <div className="grid gap-3 px-5 py-5">
        {link ? (
          <p className="rounded-xl bg-accent-soft px-3 py-2 text-[12.5px] text-accent">
            This licence only allows a link, so there is no file here.
          </p>
        ) : (
          <Drop
            label={b.parts ? 'Replace the file' : 'Add the file'}
            hint="EPUB, PDF, HTML, CBZ, ZIP or pictures"
            accept={BOOK_ACCEPT}
            multiple
            files={[]}
            disabled={!!step}
            onFiles={(f) => void work('Sending the book', 'The file is in', (say) => sendBook(b.id, f, say))}
          />
        )}
        <Drop
          label={b.coverOwn ? 'Replace the cover' : 'Add a cover'}
          hint="JPG, PNG or WebP"
          accept={COVER_ACCEPT}
          files={[]}
          disabled={!!step}
          onFiles={(f) => void work('Sending the cover', 'The cover is in', () => sendCover(b.id, f[0]!))}
        />
        {step ? <Progress {...step} /> : null}
        {b.coverOwn && canRemove ? (
          <button
            type="button"
            className={btn.ghost}
            disabled={pending || !!step}
            onClick={() => run(() => removeCoverAction(b.id), 'The cover is gone; the app draws one')}
          >
            Take the cover away
          </button>
        ) : null}
      </div>
    </Card>
  );
}

/** A look inside: the pages of a comic, or a chapter as readers get it. */
export function Inside({ b, can }: { b: LibraryBookPage; can: boolean }) {
  const [part, setPart] = useState<LibraryPart | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const cards = useDo();
  const open = (n: number) =>
    start(async () => {
      const r = await readPartAction(b.id, n);
      if (r.ok) setPart(r.data);
      else toast.error(r.error);
    });
  if (!b.pages.length && !b.contents.length) return null;
  return (
    <Card>
      <CardHeader
        title="Look inside"
        hint={
          b.pages.length
            ? `${b.pages.length} pages`
            : `${b.contents.length} chapters. Open one${can ? ' to read it, to write its key points and to choose its pictures' : ''}.`
        }
      />
      {b.pages.length ? (
        <div className="grid max-h-96 grid-cols-4 gap-2 overflow-y-auto px-5 py-4">
          {b.pages.map((p, n) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setZoom(n)}
              aria-label={`Page ${n + 1}`}
              className="overflow-hidden rounded-md border border-border"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/library/picture/${p.id}`}
                alt=""
                loading="lazy"
                className="aspect-[5/7] w-full bg-surface-2 object-cover"
              />
            </button>
          ))}
        </div>
      ) : (
        <ol className="max-h-80 overflow-y-auto px-5 py-3 text-[13px]">
          {b.contents.map((c) => (
            <li key={c.n}>
              <button
                type="button"
                dir="auto"
                disabled={pending}
                className="flex w-full justify-between gap-3 py-1.5 text-left hover:text-accent"
                onClick={() => open(c.n)}
              >
                <span className="min-w-0 flex-1 truncate">{c.title || `Part ${c.n + 1}`}</span>
                {c.waiting ? <Badge tone="warn">{c.waiting} to check</Badge> : null}
                {c.pictures ? (
                  <Badge tone="accent">
                    {c.pictures} {c.pictures === 1 ? 'picture' : 'pictures'}
                  </Badge>
                ) : null}
                {c.aid ? <Badge tone="teal">Key points</Badge> : null}
                <span className="num shrink-0 text-fg-3">{c.words.toLocaleString('en-IN')} words</span>
              </button>
            </li>
          ))}
        </ol>
      )}
      {b.cards !== undefined && !b.pages.length ? (
        <label className="flex items-start gap-3 border-t border-border px-5 py-4 text-[13px]">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-[var(--accent)]"
            checked={b.cards}
            disabled={!can || cards.pending}
            onChange={(e) => {
              const on = e.target.checked;
              cards.run(() => cardsAction(b.id, on), on ? 'Cards are on' : 'Cards are off');
            }}
          />
          <span>
            <span className="font-semibold">Cards with the book&apos;s own words</span>
            <span className="block text-fg-3">
              A strong line of the chapter printed large, and its names and dates at the end. Every word is
              copied from the book.
            </span>
          </span>
        </label>
      ) : null}
      {part ? (
        <SmallModal wide="xl" title={part.title || `Part ${part.n + 1}`} onClose={() => setPart(null)}>
          <KeyPoints key={part.n} book={b.id} part={part} can={can} onDone={() => setPart(null)} />
          <ChapterText key={`t${part.n}`} book={b.id} part={part} can={can} onPart={setPart} />
        </SmallModal>
      ) : null}
      {zoom !== null ? (
        <SmallModal title={`Page ${zoom + 1} of ${b.pages.length}`} onClose={() => setZoom(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/library/picture/${b.pages[zoom]!.id}`}
            alt={`Page ${zoom + 1}`}
            className="w-full rounded-lg"
          />
          <div className="mt-3 flex justify-between">
            <button
              type="button"
              className={btn.secondary}
              disabled={!zoom}
              onClick={() => setZoom(zoom - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              className={btn.secondary}
              disabled={zoom + 1 >= b.pages.length}
              onClick={() => setZoom(zoom + 1)}
            >
              Next
            </button>
          </div>
        </SmallModal>
      ) : null}
    </Card>
  );
}
