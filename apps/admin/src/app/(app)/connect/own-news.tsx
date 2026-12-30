'use client';

import { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Newspaper, Pencil, Pin, Plus } from 'lucide-react';
import {
  CN_PAGE,
  CN_STATES,
  type CnControl,
  type CnState,
  type CnStoriesPage,
  type CnStoriesQuery,
  type CnStory,
  type CnStoryChange,
} from '@madp/contracts';
import { changeNewsAction, deleteNewsAction } from '@/app/connect-actions';
import { countryName } from '@/components/country';
import { SmallModal } from '@/components/small-modal';
import { Badge, Card, CardHeader, EmptyState, Pager, btn, fmt, input, pill } from '@/components/ui';
import { langName, pictureUrl } from './news-look';
import { NewsComposer } from './news-composer';
import { useChange } from './parts';
import { LocalTime } from './post-look';

const TONE = {
  published: 'teal',
  scheduled: 'accent',
  draft: 'neutral',
  hidden: 'danger',
  ended: 'neutral',
} as const;

export function OwnNews({
  page: r,
  on,
  langs,
  cats,
  view,
  ro,
}: {
  page: CnStoriesPage;
  on: boolean;
  langs: string[];
  cats: CnControl['cats'];
  view: CnStoriesQuery;
  ro: boolean;
}) {
  const router = useRouter();
  const path = usePathname();
  const { pending, run } = useChange();
  const [open, setOpen] = useState<CnStory | 'new' | null>(null);
  const [gone, setGone] = useState<CnStory | null>(null);
  if (open)
    return (
      <NewsComposer
        key={open === 'new' ? 'new' : open.id}
        story={open === 'new' ? null : open}
        langs={langs}
        cats={cats}
        onClose={() => setOpen(null)}
      />
    );
  const go = (p: { state?: string; q?: string }) => {
    const all = Object.entries({ state: view.state, q: view.q, ...p }).filter(([, v]) => v);
    router.push(`${path}?${new URLSearchParams(all)}`);
  };
  const catName = (id: string) => cats.find((c) => c.id === id)?.name ?? id;
  const change = (s: CnStory, b: CnStoryChange, done: string) => run(() => changeNewsAction(s.id, b), done);
  return (
    <Card>
      <CardHeader
        title="Our own news"
        hint="Only these stories are saved. Each one is in Daily News for 7 days; after that it waits here and can go out again."
        action={
          ro ? undefined : (
            <button type="button" className={btn.primary} onClick={() => setOpen('new')}>
              <Plus className="size-4" aria-hidden /> Write news
            </button>
          )
        }
      />
      {on ? null : (
        <p role="status" className="border-b border-border bg-surface-2 px-5 py-3 text-[13px] text-fg-2">
          Daily News is switched off in SampConnect’s Console, so members see no news at the moment.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 px-5 py-4">
        {(['all', ...Object.keys(CN_STATES)] as ('all' | CnState)[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === view.state}
            className={pill(k === view.state)}
            onClick={() => go({ state: k })}
          >
            {k === 'all' ? 'All' : CN_STATES[k]} <span className="ml-1 opacity-70">{fmt(r.counts[k])}</span>
          </button>
        ))}
        <form
          className="flex w-full gap-2 sm:ml-auto sm:w-auto"
          onSubmit={(e) => {
            e.preventDefault();
            go({ q: String(new FormData(e.currentTarget).get('q') ?? '').trim() });
          }}
        >
          <input
            key={view.q}
            name="q"
            defaultValue={view.q}
            maxLength={80}
            className={`${input} py-1.5`}
            placeholder="Words in a story"
            aria-label="Search our news"
          />
          <button className={btn.secondary}>Search</button>
        </form>
      </div>
      {r.items.length ? (
        <ul className="divide-y divide-border border-t border-border">
          {r.items.map((s) => (
            <li
              key={s.id}
              data-testid="own-story"
              className="flex flex-wrap items-start gap-3 px-5 py-4 lg:flex-nowrap"
            >
              {s.picture ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={pictureUrl(s.picture.id)}
                  alt=""
                  loading="lazy"
                  className="h-16 w-24 shrink-0 rounded-xl object-cover"
                />
              ) : (
                <span
                  aria-hidden
                  className="grid h-16 w-24 shrink-0 place-items-center rounded-xl bg-surface-2 text-fg-3"
                >
                  <Newspaper className="size-6" />
                </span>
              )}
              <div className="min-w-0 flex-1 basis-56">
                <p className="line-clamp-2 break-words text-[14px] font-semibold">{s.title}</p>
                <p className="mt-0.5 text-[12.5px] text-fg-3">
                  {s.cats.map(catName).join(', ')} · {langName(s.lang)} ·{' '}
                  {s.countries.length ? s.countries.map(countryName).join(', ') : 'Every country'}
                </p>
                <p className="mt-0.5 text-[12.5px] text-fg-3">
                  {s.state === 'scheduled' ? 'Goes out ' : s.at ? 'Came out ' : 'Changed '}
                  <LocalTime at={s.at ?? s.updatedAt} />
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <Badge tone={TONE[s.state]}>{s.state === 'draft' ? 'Draft' : CN_STATES[s.state]}</Badge>
                  {s.pinned ? (
                    <Badge>
                      <Pin className="size-3" aria-hidden /> At the top
                    </Badge>
                  ) : null}
                  {s.breaking ? <Badge tone="danger">Breaking</Badge> : null}
                </div>
              </div>
              {ro ? null : (
                <div className="flex flex-wrap items-center gap-1 lg:justify-end">
                  <button type="button" className={btn.secondary} onClick={() => setOpen(s)}>
                    <Pencil className="size-4" aria-hidden /> {s.state === 'ended' ? 'Send again' : 'Edit'}
                  </button>
                  {s.state === 'published' || s.state === 'scheduled' ? (
                    <button
                      type="button"
                      className={btn.ghost}
                      disabled={pending}
                      onClick={() =>
                        change(s, { pinned: !s.pinned }, s.pinned ? 'Off the top' : 'At the top now')
                      }
                    >
                      {s.pinned ? 'Unpin' : 'Pin to top'}
                    </button>
                  ) : null}
                  {s.state === 'published' || s.state === 'scheduled' || s.state === 'hidden' ? (
                    <button
                      type="button"
                      className={btn.ghost}
                      disabled={pending}
                      onClick={() =>
                        s.state === 'hidden'
                          ? change(s, { hidden: false }, 'Back in Daily News')
                          : change(s, { hidden: true }, 'Hidden. No member sees it now.')
                      }
                    >
                      {s.state === 'hidden' ? 'Show again' : 'Hide'}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={`${btn.ghost} text-danger`}
                    disabled={pending}
                    onClick={() => setGone(s)}
                  >
                    Delete
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={view.q || view.state !== 'all' ? 'No story found' : 'No news of our own yet'}>
          {ro || view.q || view.state !== 'all' ? null : 'Write the first one with “Write news”.'}
        </EmptyState>
      )}
      <Pager
        total={r.total}
        page={view.page}
        size={CN_PAGE}
        path="/connect/news"
        params={{ state: view.state, q: view.q || undefined }}
      />
      {gone ? (
        <SmallModal title="Delete this story?" onClose={() => setGone(null)}>
          <p className="text-[13.5px] text-fg-2">
            “{gone.title}” and its picture go for good. To only take it out of sight, use Hide.
          </p>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              className={`${btn.secondary} text-danger`}
              disabled={pending}
              onClick={() =>
                run(
                  () => deleteNewsAction(gone.id),
                  'Deleted',
                  () => setGone(null),
                )
              }
            >
              {pending ? 'Working…' : 'Yes, delete'}
            </button>
            <button type="button" className={btn.ghost} onClick={() => setGone(null)}>
              Keep
            </button>
          </div>
        </SmallModal>
      ) : null}
    </Card>
  );
}
