'use client';

import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Newspaper, X } from 'lucide-react';
import { toast } from 'sonner';
import type { CnControl, CnStory, CnStorySave } from '@madp/contracts';
import { saveNewsAction } from '@/app/connect-actions';
import { countryName } from '@/components/country';
import { SmallModal } from '@/components/small-modal';
import { Toggle } from '@/components/toggle';
import { Card, CardHeader, btn, input } from '@/components/ui';
import { COUNTRIES, httpsOf, langName, pictureUrl, readyPicture, sendPicture } from './news-look';
import { Chip, flip, useChange } from './parts';

const MB = 1024 * 1024;
/** The value a date-time field wants, on the admin's own clock. */
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const label = 'mb-1 block text-[12.5px] font-medium text-fg-2';
const RTL = /^(ar|fa|ur|he|ps|sd)/;

export function NewsComposer({
  story: s,
  langs,
  cats,
  onClose,
}: {
  story: CnStory | null;
  langs: string[];
  cats: CnControl['cats'];
  onClose: () => void;
}) {
  const { pending, run } = useChange();
  const out = s?.state === 'published';
  const [v, setV] = useState({
    title: s?.title ?? '',
    text: s?.text ?? '',
    link: s?.link ?? '',
    lang: s?.lang ?? (langs.includes('en') ? 'en' : (langs[0] ?? 'en')),
    cats: s?.cats ?? [],
    countries: s?.countries ?? [],
    breaking: s?.breaking ?? false,
    pinned: s?.pinned ?? false,
  });
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const [pic, setPic] = useState(
    s?.picture ? { ...s.picture, url: pictureUrl(s.picture.id), busy: false } : null,
  );
  const [later, setLater] = useState(s?.state === 'scheduled');
  const [at, setAt] = useState(() =>
    local(s?.state === 'scheduled' && s.at ? new Date(s.at) : new Date(Date.now() + 3_600_000)),
  );
  const [ask, setAsk] = useState(false);
  const [leave, setLeave] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const made = useRef<string[]>([]);
  const state = JSON.stringify([v, pic && [pic.id, pic.alt, pic.credit], later && at]);
  const [first] = useState(state);
  const dirty = state !== first;

  useEffect(() => {
    const urls = made.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', stay);
    return () => window.removeEventListener('beforeunload', stay);
  }, [dirty]);

  async function choose(f: File | undefined) {
    if (!f) return;
    if (f.size > 25 * MB) return void toast.error('Use a picture under 25 MB');
    const before = pic;
    try {
      const p = await readyPicture(f);
      const url = URL.createObjectURL(p.blob);
      made.current.push(url);
      setPic({ id: '', w: p.w, h: p.h, alt: '', credit: '', url, busy: true });
      const id = await sendPicture(p);
      setPic((x) => (x?.url === url ? { ...x, id, busy: false } : x));
    } catch (e) {
      setPic(before);
      toast.error(e instanceof Error ? e.message : 'This picture could not be sent');
    }
  }

  const link = httpsOf(v.link);
  const problem = pic?.busy
    ? 'The picture is still on its way'
    : v.title.trim().length < 5
      ? 'Write a headline'
      : !v.cats.length
        ? 'Choose a category'
        : link && !/^https:\/\/[^\s/]+\.[^\s]+$/.test(link)
          ? 'The link must start with https://'
          : null;
  const noGo =
    problem ??
    (!v.text.trim() && !link
      ? 'Write the story, or give a link to it'
      : later && !(new Date(at).getTime() > Date.now())
        ? 'Choose a time that is still to come'
        : null);
  const save = (when: CnStorySave['when'], done: string) =>
    run(
      () =>
        saveNewsAction(s?.id ?? null, {
          ...v,
          link,
          picture: pic && { id: pic.id, alt: pic.alt, credit: pic.credit },
          when,
        }),
      done,
      onClose,
    );
  const dir = RTL.test(v.lang) ? 'rtl' : 'ltr';
  const cat = cats.find((c) => c.id === v.cats[0])?.name;
  return (
    <Card>
      <CardHeader
        title={s ? 'Change the story' : 'Write news'}
        hint="Members see it in Daily News as “From our team”, in the SampConnect app and in every panel."
      />
      <div className="grid gap-6 px-5 py-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid min-w-0 content-start gap-5">
          <label>
            <span className={label}>Headline</span>
            <input
              className={input}
              dir={dir}
              value={v.title}
              maxLength={200}
              onChange={(e) => set({ title: e.target.value })}
            />
          </label>
          <label>
            <span className={label}>The story</span>
            <textarea
              className={`${input} min-h-44`}
              dir={dir}
              value={v.text}
              maxLength={10_000}
              onChange={(e) => set({ text: e.target.value })}
            />
            <span className="num text-[11.5px] text-fg-3">
              {v.text.length} / 10000. Every new line starts a new paragraph.
            </span>
          </label>
          <div>
            <span className={label}>Category (up to 3; the first one is shown)</span>
            <div className="flex flex-wrap gap-2">
              {cats.map((c) => (
                <Chip
                  key={c.id}
                  on={v.cats.includes(c.id)}
                  disabled={v.cats.length > 2 && !v.cats.includes(c.id)}
                  onClick={() => set({ cats: flip(v.cats, c.id) })}
                >
                  {c.name}
                </Chip>
              ))}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label>
              <span className={label}>Language it is written in</span>
              <select className={input} value={v.lang} onChange={(e) => set({ lang: e.target.value })}>
                {[...new Set([v.lang, ...langs])].map((l) => (
                  <option key={l} value={l}>
                    {langName(l)}
                  </option>
                ))}
              </select>
              <span className="text-[11.5px] text-fg-3">Nothing is translated.</span>
            </label>
            <div>
              <label>
                <span className={label}>Country (empty = every country)</span>
                <select
                  className={input}
                  value=""
                  disabled={v.countries.length >= 10}
                  onChange={(e) => e.target.value && set({ countries: [...v.countries, e.target.value] })}
                >
                  <option value="">Add a country</option>
                  {COUNTRIES.filter(([c]) => !v.countries.includes(c)).map(([c, name]) => (
                    <option key={c} value={c}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              {v.countries.length ? (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {v.countries.map((c) => (
                    <li key={c}>
                      <button
                        type="button"
                        className={btn.secondary}
                        aria-label={`Remove ${countryName(c)}`}
                        onClick={() => set({ countries: v.countries.filter((x) => x !== c) })}
                      >
                        {countryName(c)} <X className="size-3.5" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>

          <div>
            <span className={label}>Picture (optional)</span>
            {pic ? (
              <div className="flex flex-wrap items-start gap-3 rounded-2xl border border-border p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={pic.url} alt="" className="h-20 w-32 shrink-0 rounded-xl object-cover" />
                <div className="grid min-w-48 flex-1 gap-2">
                  <input
                    className={`${input} py-1.5`}
                    value={pic.alt}
                    maxLength={300}
                    placeholder="What it shows, for people who can’t see it"
                    aria-label="What the picture shows"
                    onChange={(e) => setPic({ ...pic, alt: e.target.value })}
                  />
                  <input
                    className={`${input} py-1.5`}
                    value={pic.credit}
                    maxLength={200}
                    placeholder="Who made it (empty = From our team)"
                    aria-label="Who made the picture"
                    onChange={(e) => setPic({ ...pic, credit: e.target.value })}
                  />
                  <span role="status" className="text-[11.5px] text-fg-3">
                    {pic.busy ? 'Sending…' : 'The name stands under the picture.'}
                  </span>
                </div>
                <button type="button" className={`${btn.ghost} text-danger`} onClick={() => setPic(null)}>
                  Remove
                </button>
              </div>
            ) : (
              <div
                className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-dashed border-border p-3"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void choose(e.dataTransfer.files[0]);
                }}
              >
                <button type="button" className={btn.secondary} onClick={() => file.current?.click()}>
                  <ImagePlus className="size-4" aria-hidden /> Add a picture
                </button>
                <span className="text-[12px] text-fg-3">
                  Our own, or one we may use. Without one, SampConnect shows its own artwork.
                </span>
              </div>
            )}
            <input
              ref={file}
              type="file"
              hidden
              data-testid="news-file"
              accept="image/jpeg,image/png,image/webp,image/avif"
              onChange={(e) => {
                void choose(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </div>

          <label>
            <span className={label}>Link to read more (optional)</span>
            <input
              className={input}
              value={v.link}
              maxLength={500}
              placeholder="https://"
              onChange={(e) => set({ link: e.target.value })}
            />
          </label>

          <ul className="divide-y divide-border rounded-2xl border border-border">
            {(
              [
                ['Keep at the top', 'pinned', 'Above the other stories while it is out'],
                ['Breaking', 'breaking', 'A red mark, for the first day'],
              ] as const
            ).map(([name, k, hint]) => (
              <li key={k} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span>
                  <span className="block text-[13px] font-medium">{name}</span>
                  <span className="text-[12px] text-fg-3">{hint}</span>
                </span>
                <Toggle on={v[k]} label={name} onClick={() => set({ [k]: !v[k] })} />
              </li>
            ))}
          </ul>

          {out ? null : (
            <div>
              <span className={label}>When?</span>
              <div className="flex flex-wrap items-center gap-2">
                <Chip on={!later} onClick={() => setLater(false)}>
                  Now
                </Chip>
                <Chip on={later} onClick={() => setLater(true)}>
                  Later
                </Chip>
                {later ? (
                  <input
                    type="datetime-local"
                    className={`${input} max-w-56`}
                    value={at}
                    aria-label="Date and time"
                    onChange={(e) => setAt(e.target.value)}
                  />
                ) : null}
              </div>
            </div>
          )}
        </div>
        <div>
          <span className={label}>How members see it</span>
          <article className="overflow-hidden rounded-2xl border border-border bg-surface shadow-soft">
            {pic ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={pic.url} alt={pic.alt} className="aspect-[16/9] w-full object-cover" />
            ) : (
              <span
                aria-hidden
                className="grid aspect-[16/9] w-full place-items-center bg-surface-2 text-fg-3"
              >
                <Newspaper className="size-10" />
              </span>
            )}
            <div className="p-4">
              <p className="flex flex-wrap items-center gap-2 text-[12px] font-semibold text-fg-3">
                <span className="rounded-md bg-red-700 px-2 py-0.5 text-white">
                  {v.breaking ? 'Breaking' : 'Just in'}
                </span>
                {cat ?? 'Category'}
              </p>
              <h3
                dir={dir}
                className="mt-1.5 line-clamp-4 break-words text-[17px] font-extrabold leading-snug"
              >
                {v.title || 'Your headline'}
              </h3>
              {v.text.trim() ? (
                <p dir={dir} className="mt-1.5 line-clamp-2 break-words text-[13px] text-fg-2">
                  {v.text.trim().split('\n')[0]}
                </p>
              ) : null}
              <p className="mt-3 text-[12px] text-fg-3">
                <b className="text-fg">From our team</b> · Just now
              </p>
              {link ? <p className="mt-0.5 text-[12px] font-semibold">More about this ↗</p> : null}
              {pic ? (
                <p className="mt-1 text-[11.5px] text-fg-3">Photo: {pic.credit || 'From our team'}</p>
              ) : null}
            </div>
          </article>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-4">
        {out ? (
          <button
            type="button"
            className={btn.primary}
            disabled={pending || !dirty || Boolean(noGo)}
            onClick={() => save('now', 'Changed')}
          >
            {pending ? 'Working…' : 'Save changes'}
          </button>
        ) : (
          <button
            type="button"
            className={btn.primary}
            disabled={pending || Boolean(noGo)}
            onClick={() => setAsk(true)}
          >
            {later ? 'Schedule…' : 'Publish…'}
          </button>
        )}
        <button
          type="button"
          className={btn.secondary}
          disabled={pending || Boolean(problem)}
          onClick={() =>
            save('draft', out ? 'Taken back. It is a draft now.' : 'Saved as a draft. Nobody sees it yet.')
          }
        >
          {out ? 'Take back to drafts' : 'Save as draft'}
        </button>
        {leave ? (
          <span className="flex items-center gap-2 text-[13px]">
            Leave without saving?
            <button type="button" className={`${btn.secondary} text-danger`} onClick={onClose}>
              Leave
            </button>
            <button type="button" className={btn.ghost} onClick={() => setLeave(false)}>
              Stay
            </button>
          </span>
        ) : (
          <button type="button" className={btn.ghost} onClick={() => (dirty ? setLeave(true) : onClose())}>
            Cancel
          </button>
        )}
        {noGo ? <p className="text-[12.5px] text-fg-3">{noGo}</p> : null}
      </div>
      {ask ? (
        <SmallModal
          title={later ? 'Schedule this story?' : 'Publish this story?'}
          onClose={() => setAsk(false)}
        >
          <p className="text-[13.5px] text-fg-2">
            {later
              ? `It goes out on ${new Date(at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}, your time.`
              : 'Members can read it at once.'}{' '}
            It is shown{' '}
            {v.countries.length ? `for ${v.countries.map(countryName).join(', ')}` : 'in every country'} for 7
            days. Nobody gets a notification.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              className={btn.primary}
              disabled={pending || Boolean(noGo)}
              onClick={() =>
                later ? save(new Date(at).toISOString(), 'Scheduled') : save('now', 'Published')
              }
            >
              {pending ? 'Working…' : later ? 'Yes, schedule it' : 'Yes, publish it'}
            </button>
            <button type="button" className={btn.secondary} onClick={() => setAsk(false)}>
              Back
            </button>
          </div>
        </SmallModal>
      ) : null}
    </Card>
  );
}
