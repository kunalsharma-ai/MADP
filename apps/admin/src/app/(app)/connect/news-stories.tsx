'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ExternalLink } from 'lucide-react';
import { CN_ITEMS_PAGE, type CnItem, type CnItemsQuery } from '@madp/contracts';
import { changeNewsItemAction } from '@/app/connect-actions';
import { countryName } from '@/components/country';
import { Badge, Card, CardHeader, EmptyState, btn, input } from '@/components/ui';
import { langName } from './news-look';
import { useChange } from './parts';
import { LocalTime } from './post-look';

export function NewsStories({ items, view, ro }: { items: CnItem[]; view: CnItemsQuery; ro: boolean }) {
  const router = useRouter();
  const path = usePathname();
  const { pending, run } = useChange();
  const at = (page: number) =>
    `${path}?${new URLSearchParams({ ...(view.q ? { q: view.q } : {}), page: String(page) })}`;
  return (
    <Card>
      <CardHeader
        title="Stories of the sources"
        hint="Nothing here is saved: SampConnect holds these stories in its memory for 7 days. Each opens at its publisher."
      />
      <form
        className="flex gap-2 px-5 py-4"
        onSubmit={(e) => {
          e.preventDefault();
          const q = String(new FormData(e.currentTarget).get('q') ?? '').trim();
          router.push(q ? `${path}?${new URLSearchParams({ q })}` : path);
        }}
      >
        <input
          name="q"
          defaultValue={view.q}
          maxLength={80}
          className={`${input} max-w-72 py-1.5`}
          placeholder="Words in a story"
          aria-label="Search stories"
        />
        <button className={btn.secondary}>Search</button>
      </form>
      {items.length ? (
        <ul className="divide-y divide-border border-t border-border">
          {items.map((s) => (
            <li
              key={s.id}
              data-testid="news-story"
              className="flex flex-wrap items-start gap-3 px-5 py-3.5 lg:flex-nowrap"
            >
              <div className="min-w-0 flex-1 basis-56">
                <a
                  href={/^https:\/\//.test(s.url) ? s.url : undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  lang={s.lang}
                  className="break-words text-[14px] font-semibold hover:underline"
                >
                  {s.title} <ExternalLink className="inline size-3 text-fg-3" aria-hidden />
                </a>
                <p className="mt-0.5 text-[12.5px] text-fg-3">
                  <b className="font-semibold text-fg-2">{s.sourceName}</b> · <LocalTime at={s.publishedAt} />{' '}
                  · {langName(s.lang)}
                  {s.countries.length ? ` · ${s.countries.map(countryName).join(', ')}` : ''}
                </p>
                {s.hidden || s.featured ? (
                  <p className="mt-1 flex gap-1.5">
                    {s.hidden ? <Badge tone="danger">Hidden</Badge> : null}
                    {s.featured ? <Badge tone="accent">At the top</Badge> : null}
                  </p>
                ) : null}
              </div>
              {ro ? null : (
                <span className="flex gap-1">
                  <button
                    type="button"
                    className={btn.ghost}
                    disabled={pending}
                    onClick={() =>
                      run(
                        () => changeNewsItemAction(s.id, { featured: !s.featured }),
                        s.featured ? 'Off the top' : 'At the top now',
                      )
                    }
                  >
                    {s.featured ? 'Unpin' : 'Pin to top'}
                  </button>
                  <button
                    type="button"
                    className={btn.ghost}
                    disabled={pending}
                    onClick={() =>
                      run(
                        () => changeNewsItemAction(s.id, { hidden: !s.hidden }),
                        s.hidden ? 'Members see it again' : 'Hidden. No member sees it now.',
                      )
                    }
                  >
                    {s.hidden ? 'Show again' : 'Hide'}
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No story found">
          {view.q
            ? 'Try other words.'
            : 'After a restart SampConnect needs a minute or two to read its sources.'}
        </EmptyState>
      )}
      {view.page > 1 || items.length === CN_ITEMS_PAGE ? (
        <nav aria-label="Pages" className="flex justify-between border-t border-border px-5 py-3">
          {view.page > 1 ? (
            <Link className={btn.secondary} href={at(view.page - 1)}>
              Newer
            </Link>
          ) : (
            <span />
          )}
          {items.length === CN_ITEMS_PAGE ? (
            <Link className={btn.secondary} href={at(view.page + 1)}>
              Older
            </Link>
          ) : null}
        </nav>
      ) : null}
    </Card>
  );
}
