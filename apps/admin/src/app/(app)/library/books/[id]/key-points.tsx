'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { LIBRARY_AID_MOST, type LibraryAid, type LibraryPart } from '@madp/contracts';
import { saveAidAction } from '@/app/library-actions';
import { btn, input } from '@/components/ui';
import { useDo } from '../../lib';

const NONE: LibraryAid = { points: [], words: [], question: '' };
const tidy = (a: LibraryAid): LibraryAid => ({
  points: a.points.map((p) => p.trim()).filter(Boolean),
  words: a.words
    .map((w) => ({ word: w.word.trim(), means: w.means.trim() }))
    .filter((w) => w.word || w.means),
  question: a.question.trim(),
});

/** Written by people for readers, one chapter at a time. A chapter without them shows no card. */
export function KeyPoints({
  book,
  part,
  can,
  onDone,
}: {
  book: string;
  part: LibraryPart;
  can: boolean;
  onDone: () => void;
}) {
  const was = part.aid ?? NONE;
  const [a, setA] = useState<LibraryAid>({ ...was, points: was.points.length ? was.points : [''] });
  const { pending, run } = useDo();
  const now = tidy(a);
  const half = now.words.some((w) => !w.word || !w.means);
  const empty = !now.points.length && !now.words.length && !now.question;
  if (!can && !part.aid) return null;
  const point = (i: number, v: string) => setA({ ...a, points: a.points.map((p, j) => (j === i ? v : p)) });
  const word = (i: number, v: Partial<LibraryAid['words'][number]>) =>
    setA({ ...a, words: a.words.map((w, j) => (j === i ? { ...w, ...v } : w)) });
  return (
    <form
      className="mb-5 rounded-xl border border-border bg-surface-2 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => saveAidAction(book, part.n, now),
          empty ? 'Taken away' : 'Saved. Readers see it now.',
          onDone,
        );
      }}
    >
      <h3 className="text-sm font-semibold">After this chapter</h3>
      <p className="mt-0.5 text-[12.5px] text-fg-2">
        Readers see this below the chapter. The book&apos;s own text is never changed. Leave out what you
        don&apos;t need.
      </p>
      <fieldset disabled={!can || pending} className="mt-3 grid gap-4">
        <div className="grid gap-2">
          <span className="text-[13px] font-medium">Key points</span>
          {a.points.map((p, i) => (
            <div key={i} className="flex gap-2">
              <input
                className={input}
                dir="auto"
                value={p}
                maxLength={300}
                aria-label={`Key point ${i + 1}`}
                onChange={(e) => point(i, e.target.value)}
              />
              {can ? (
                <button
                  type="button"
                  className={btn.ghost}
                  aria-label={`Remove key point ${i + 1}`}
                  onClick={() => setA({ ...a, points: a.points.filter((_, j) => j !== i) })}
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              ) : null}
            </div>
          ))}
          {can && a.points.length < LIBRARY_AID_MOST ? (
            <button
              type="button"
              className={`${btn.ghost} justify-self-start`}
              onClick={() => setA({ ...a, points: [...a.points, ''] })}
            >
              <Plus className="size-4" aria-hidden /> Add a key point
            </button>
          ) : null}
        </div>
        <div className="grid gap-2">
          <span className="text-[13px] font-medium">Words to know</span>
          {a.words.map((w, i) => (
            <div key={i} className="flex flex-wrap gap-2 sm:flex-nowrap">
              <input
                className={`${input} sm:max-w-44`}
                dir="auto"
                value={w.word}
                maxLength={80}
                placeholder="Word"
                aria-label={`Word ${i + 1}`}
                onChange={(e) => word(i, { word: e.target.value })}
              />
              <input
                className={input}
                dir="auto"
                value={w.means}
                maxLength={300}
                placeholder="What it means"
                aria-label={`Meaning of word ${i + 1}`}
                onChange={(e) => word(i, { means: e.target.value })}
              />
              {can ? (
                <button
                  type="button"
                  className={btn.ghost}
                  aria-label={`Remove word ${i + 1}`}
                  onClick={() => setA({ ...a, words: a.words.filter((_, j) => j !== i) })}
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              ) : null}
            </div>
          ))}
          {can && a.words.length < LIBRARY_AID_MOST ? (
            <button
              type="button"
              className={`${btn.ghost} justify-self-start`}
              onClick={() => setA({ ...a, words: [...a.words, { word: '', means: '' }] })}
            >
              <Plus className="size-4" aria-hidden /> Add a word
            </button>
          ) : null}
        </div>
        <label className="grid gap-2">
          <span className="text-[13px] font-medium">A question to think about</span>
          <input
            className={input}
            dir="auto"
            value={a.question}
            maxLength={300}
            onChange={(e) => setA({ ...a, question: e.target.value })}
          />
        </label>
      </fieldset>
      {can ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            className={btn.primary}
            disabled={pending || half || JSON.stringify(now) === JSON.stringify(was)}
          >
            {pending ? 'Working…' : empty && part.aid ? 'Take it away' : 'Save'}
          </button>
          {half ? <span className="text-[12.5px] text-warn">Every word needs its meaning.</span> : null}
        </div>
      ) : null}
    </form>
  );
}
