'use client';

import { Fragment, useState } from 'react';
import { Eye, EyeOff, ImagePlus, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import {
  LIBRARY_LICENCES,
  LIBRARY_PICTURE_KINDS,
  LIBRARY_PICTURE_LICENCES,
  LIBRARY_PICTURE_STATES,
  type LibraryPart,
  type LibraryPicture,
  type LibraryPictureAdd,
} from '@madp/contracts';
import { addPictureAction, editPictureAction, removePictureAction } from '@/app/library-actions';
import { Badge, btn, input } from '@/components/ui';
import { COVER_ACCEPT, sendPicture } from '@/lib/library-files';
import { Choose, Drop, Field, useDo } from '../../lib';

const MORE = 120;
const TONE = { on: 'teal', off: 'neutral', wait: 'warn' } as const;
const file = (p: LibraryPicture) => `/library/picture/${p.pic}`;

/** A chapter as readers get it, with its pictures in their places. The text itself can't be changed here. */
export function ChapterText({
  book,
  part,
  can,
  onPart,
}: {
  book: string;
  part: LibraryPart;
  can: boolean;
  onPart: (p: LibraryPart) => void;
}) {
  const [most, setMost] = useState(MORE);
  /** The paragraph a new picture goes after. */
  const [at, setAt] = useState<number | null>(null);
  const art = part.art;
  const wait = art?.filter((a) => a.state === 'wait').length ?? 0;
  const here = (n: number) => (
    <>
      {art
        ?.filter((a) => a.after === n)
        .map((p) => (
          <Shown key={p.id} book={book} part={part} p={p} can={can} onPart={onPart} />
        ))}
      {art && can && at === n ? (
        <PictureForm
          book={book}
          n={part.n}
          after={n}
          onPart={(x) => {
            setAt(null);
            onPart(x);
          }}
          onClose={() => setAt(null)}
        />
      ) : null}
      {art && can && at !== n ? (
        <button
          type="button"
          className="flex w-fit items-center gap-1.5 rounded-full px-2 py-0.5 text-[12px] text-fg-3 hover:bg-accent-soft hover:text-accent focus-visible:text-accent"
          onClick={() => setAt(n)}
          aria-label={n < 0 ? 'Add a picture at the start' : `Add a picture after paragraph ${n + 1}`}
        >
          <ImagePlus className="size-3.5" aria-hidden /> Add a picture here
        </button>
      ) : null}
    </>
  );
  return (
    <>
      {art ? (
        <div className="mb-4 rounded-xl border border-border bg-surface-2 p-4 text-[13px]">
          <h3 className="text-sm font-semibold">Pictures in this chapter</h3>
          <p className="mt-0.5 text-[12.5px] text-fg-2">
            {art.length
              ? `${art.filter((a) => a.state === 'on').length} shown, ${art.filter((a) => a.state === 'off').length} hidden${wait ? `, ${wait} waiting for you` : ''}. They stand between the paragraphs below; the book\u2019s own text is never changed.`
              : 'None yet. A picture is matched only where a paragraph names what it shows. You can add your own below.'}
          </p>
          {art.length ? (
            <ul className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {art.map((p) => (
                <li key={p.id} className="shrink-0">
                  <button
                    type="button"
                    className={`block rounded-lg border-2 ${p.state === 'wait' ? 'border-warn' : 'border-border'}`}
                    aria-label={`Go to: ${p.caption || p.alt} (${LIBRARY_PICTURE_STATES[p.state]})`}
                    onClick={() => {
                      setMost((m) => Math.max(m, p.after + 20));
                      requestAnimationFrame(() =>
                        document.getElementById(`picture-${p.id}`)?.scrollIntoView({ block: 'center' }),
                      );
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={file(p)}
                      alt=""
                      loading="lazy"
                      className={`h-16 w-20 rounded-md bg-white object-cover ${p.state === 'off' ? 'opacity-45' : ''}`}
                    />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      <div className="grid gap-2 text-[15px] leading-7">
        {here(-1)}
        {part.blocks.slice(0, most).map((x, i) => (
          <Fragment key={i}>
            <p
              dir="auto"
              className={x.t === 'h' ? 'font-bold' : x.t === 'v' ? 'whitespace-pre-line' : undefined}
            >
              {x.t === 'r' ? '* * *' : x.s.map((s, j) => (j % 2 ? <em key={j}>{s}</em> : s))}
            </p>
            {here(i)}
          </Fragment>
        ))}
        {part.blocks.length > most ? (
          <button
            type="button"
            className={`${btn.secondary} justify-self-start`}
            onClick={() => setMost(most + 300)}
          >
            Show more of the chapter
          </button>
        ) : null}
      </div>
    </>
  );
}

function Shown({
  book,
  part,
  p,
  can,
  onPart,
}: {
  book: string;
  part: LibraryPart;
  p: LibraryPicture;
  can: boolean;
  onPart: (p: LibraryPart) => void;
}) {
  const { pending, run } = useDo();
  const [open, setOpen] = useState<'words' | 'other' | null>(null);
  const [alt, setAlt] = useState(p.alt);
  const [caption, setCaption] = useState(p.caption);
  const [after, setAfter] = useState(String(p.after + 1));
  const ours = p.kind === 'picture' || p.kind === 'diagram';
  const place = Number(after) - 1;
  const edit = (body: Parameters<typeof editPictureAction>[3], done: string) =>
    run(
      () => editPictureAction(book, part.n, p.id, body),
      done,
      (x) => {
        setOpen(null);
        onPart(x);
      },
    );
  return (
    <figure
      id={`picture-${p.id}`}
      className={`rounded-xl border p-3 text-[13px] leading-5 ${p.state === 'wait' ? 'border-warn bg-warn-soft' : 'border-border bg-surface-2'}`}
    >
      <div className="flex flex-wrap gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={file(p)}
          alt={p.alt}
          loading="lazy"
          className={`max-h-56 w-full rounded-lg bg-white object-contain sm:w-60 ${p.state === 'off' ? 'opacity-45' : ''}`}
        />
        <figcaption className="grid min-w-52 flex-1 content-start gap-1">
          <span className="flex flex-wrap gap-1.5">
            <Badge tone={TONE[p.state]}>{LIBRARY_PICTURE_STATES[p.state]}</Badge>
            <Badge>{LIBRARY_PICTURE_KINDS[p.kind]}</Badge>
          </span>
          <span dir="auto" className="font-semibold">
            {p.caption || p.alt}
          </span>
          <span className="text-fg-2">
            {p.link ? (
              <a href={p.link} target="_blank" rel="noopener noreferrer" className="underline">
                {p.credit}
              </a>
            ) : (
              p.credit
            )}
            . {p.licence}
          </span>
          <span className={p.state === 'wait' ? 'text-warn' : 'text-fg-3'}>{p.why}</span>
          {can ? (
            <span className="mt-1 flex flex-wrap gap-2">
              {p.state === 'on' ? (
                <button
                  type="button"
                  className={btn.secondary}
                  disabled={pending}
                  onClick={() => edit({ state: 'off' }, 'Hidden from readers')}
                >
                  <EyeOff className="size-4" aria-hidden /> Hide
                </button>
              ) : (
                <button
                  type="button"
                  className={btn.primary}
                  disabled={pending}
                  onClick={() => edit({ state: 'on' }, 'Readers see it now')}
                >
                  <Eye className="size-4" aria-hidden /> Show
                </button>
              )}
              {p.state === 'wait' ? (
                <button
                  type="button"
                  className={btn.secondary}
                  disabled={pending}
                  onClick={() => edit({ state: 'off' }, 'It stays hidden')}
                >
                  <EyeOff className="size-4" aria-hidden /> Not this one
                </button>
              ) : null}
              <button
                type="button"
                className={btn.ghost}
                aria-expanded={open === 'words'}
                onClick={() => setOpen(open === 'words' ? null : 'words')}
              >
                <Pencil className="size-4" aria-hidden /> Words and place
              </button>
              <button
                type="button"
                className={btn.ghost}
                aria-expanded={open === 'other'}
                onClick={() => setOpen(open === 'other' ? null : 'other')}
              >
                <RefreshCw className="size-4" aria-hidden /> Replace
              </button>
              {ours ? (
                <button
                  type="button"
                  className={btn.ghost}
                  disabled={pending}
                  onClick={() => run(() => removePictureAction(book, part.n, p.id), 'Taken away', onPart)}
                >
                  <Trash2 className="size-4" aria-hidden /> Remove
                </button>
              ) : null}
            </span>
          ) : null}
        </figcaption>
      </div>
      {open === 'words' ? (
        <form
          className="mt-3 grid gap-3 border-t border-border pt-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            edit({ alt: alt.trim(), caption: caption.trim(), after: place }, 'Saved');
          }}
        >
          <Field label="Words below it" optional>
            <input
              className={input}
              dir="auto"
              value={caption}
              maxLength={300}
              onChange={(e) => setCaption(e.target.value)}
            />
          </Field>
          <Field label="What it shows" must hint="For people who can’t see it.">
            <input
              className={input}
              dir="auto"
              value={alt}
              maxLength={300}
              onChange={(e) => setAlt(e.target.value)}
            />
          </Field>
          <Field
            label="It stands after paragraph"
            hint={`0 is before the first one; this chapter has ${part.blocks.length}.`}
          >
            <input
              className={input}
              type="number"
              min={0}
              max={part.blocks.length}
              value={after}
              onChange={(e) => setAfter(e.target.value)}
            />
          </Field>
          <button
            type="submit"
            className={`${btn.primary} self-end justify-self-start`}
            disabled={
              pending ||
              alt.trim().length < 3 ||
              !Number.isInteger(place) ||
              place < -1 ||
              place >= part.blocks.length
            }
          >
            {pending ? 'Working\u2026' : 'Save'}
          </button>
        </form>
      ) : null}
      {open === 'other' ? (
        <PictureForm
          book={book}
          n={part.n}
          after={p.after}
          instead={p}
          onPart={(x) => {
            setOpen(null);
            onPart(x);
          }}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </figure>
  );
}

/** A picture or a diagram the team puts in; they answer for the right to use it. */
function PictureForm({
  book,
  n,
  after,
  instead,
  onPart,
  onClose,
}: {
  book: string;
  n: number;
  after: number;
  instead?: LibraryPicture;
  onPart: (p: LibraryPart) => void;
  onClose: () => void;
}) {
  const { pending, run } = useDo();
  const [f, setF] = useState<File | null>(null);
  const [d, setD] = useState({
    kind: 'picture' as LibraryPictureAdd['kind'],
    alt: instead?.alt ?? '',
    caption: instead?.caption ?? '',
    credit: '',
    licence: 'owner' as LibraryPictureAdd['licence'],
    link: '',
  });
  const put = (v: Partial<typeof d>) => setD({ ...d, ...v });
  const text = (k: 'alt' | 'caption' | 'credit' | 'link') => ({
    className: input,
    value: d[k],
    maxLength: 300,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => put({ [k]: e.target.value }),
  });
  const send = async () => {
    let pic: string;
    try {
      pic = (await sendPicture(book, f!)).pic;
    } catch (e) {
      return { ok: false as const, error: (e as Error).message };
    }
    return addPictureAction(book, n, {
      ...d,
      alt: d.alt.trim(),
      caption: d.caption.trim(),
      credit: d.credit.trim(),
      link: d.link.trim(),
      pic,
      after,
      ...(instead ? { instead: instead.id } : {}),
    });
  };
  const ready = f && d.alt.trim().length > 2 && d.credit.trim().length > 1;
  return (
    <form
      className="mt-2 grid gap-3 rounded-xl border border-accent/40 bg-surface p-4 text-[13px] leading-5 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(send, instead ? 'Replaced. Readers see the new one.' : 'Added. Readers see it now.', onPart);
      }}
    >
      <div className="sm:col-span-2">
        <Drop
          label={instead ? 'The new picture' : 'Choose a picture or a diagram'}
          hint="JPG, PNG or WebP, at least 200 dots a side"
          accept={COVER_ACCEPT}
          files={f ? [f] : []}
          disabled={pending}
          onFiles={(x) => setF(x[0]!)}
        />
      </div>
      <Field label="What it is">
        <Choose value={d.kind} onChange={(v) => put({ kind: v as typeof d.kind })}>
          <option value="picture">Picture</option>
          <option value="diagram">Diagram, chart or timeline</option>
        </Choose>
      </Field>
      <Field label="What it shows" must hint="For people who can’t see it.">
        <input {...text('alt')} dir="auto" />
      </Field>
      <Field label="Words below it" optional>
        <input {...text('caption')} dir="auto" />
      </Field>
      <Field label="Who made it" must hint="Readers see this name.">
        <input {...text('credit')} maxLength={200} />
      </Field>
      <Field label="Right to use it" must>
        <Choose value={d.licence} onChange={(v) => put({ licence: v as typeof d.licence })}>
          {LIBRARY_PICTURE_LICENCES.map((l) => (
            <option key={l} value={l}>
              {LIBRARY_LICENCES[l].name}
            </option>
          ))}
        </Choose>
      </Field>
      <Field label="Page it comes from" optional>
        <input {...text('link')} type="url" placeholder="https://" />
      </Field>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <button type="submit" className={btn.primary} disabled={pending || !ready}>
          {pending ? 'Working\u2026' : instead ? 'Replace it' : 'Add it'}
        </button>
        <button type="button" className={btn.ghost} onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}
