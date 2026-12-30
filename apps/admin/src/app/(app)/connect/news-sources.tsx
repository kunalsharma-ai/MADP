'use client';

import { useState } from 'react';
import { ExternalLink, Plus, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import type { CnControl, CnSource, CnSourceAdd, CnTried } from '@madp/contracts';
import {
  addNewsSourceAction,
  dropNewsSourceAction,
  readNewsAction,
  switchNewsSourceAction,
  tryNewsFeedAction,
} from '@/app/connect-actions';
import { countryName } from '@/components/country';
import { SmallModal } from '@/components/small-modal';
import { Toggle } from '@/components/toggle';
import { Badge, Card, CardHeader, EmptyState, btn, fmt, input, pill } from '@/components/ui';
import { COUNTRIES, httpsOf, langName } from './news-look';
import { useChange } from './parts';
import { LocalTime } from './post-look';

const label = 'mb-1 block text-[12.5px] font-medium text-fg-2';
const SHOW = { all: 'All', on: 'On', off: 'Off', trouble: 'Not answering' } as const;
type Show = keyof typeof SHOW;
const isIn = (s: CnSource, k: Show) =>
  k === 'all' || (k === 'on' ? s.on : k === 'off' ? !s.on : s.on && s.fails > 0);

export function NewsSources({ c, ro }: { c: CnControl; ro: boolean }) {
  const { pending, run } = useChange();
  const [show, setShow] = useState<Show>('all');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [gone, setGone] = useState<CnSource | null>(null);
  const cat = (id: string) => c.cats.find((x) => x.id === id)?.name ?? id;
  const words = q.trim().toLowerCase();
  const list = c.sources.filter(
    (s) =>
      isIn(s, show) &&
      `${s.name} ${cat(s.category)} ${langName(s.lang)} ${s.country || s.mostly ? countryName(s.country ?? s.mostly) : ''} ${s.feed}`
        .toLowerCase()
        .includes(words),
  );
  // One publisher has many feeds.
  const groups = [...Map.groupBy(list, (s) => s.name)].sort((a, b) => a[0].localeCompare(b[0]));
  return (
    <Card>
      <CardHeader
        title="Sources"
        hint={
          <>
            Free, and used under their own terms: nobody had to be asked. Their stories are not saved.{' '}
            {c.lastRunAt ? (
              <>
                Last read <LocalTime at={c.lastRunAt} />.
              </>
            ) : (
              'Not read yet.'
            )}
          </>
        }
        action={
          ro ? undefined : (
            <span className="flex flex-wrap gap-2">
              <button
                type="button"
                className={btn.secondary}
                disabled={pending || c.running}
                onClick={() =>
                  run(readNewsAction, 'SampConnect reads the sources now. It takes a minute or two.')
                }
              >
                <RefreshCw className="size-4" aria-hidden /> {c.running ? 'Reading…' : 'Read now'}
              </button>
              <button type="button" className={btn.primary} onClick={() => setAdding(true)}>
                <Plus className="size-4" aria-hidden /> Add a source
              </button>
            </span>
          )
        }
      />
      <div className="flex flex-wrap items-center gap-2 px-5 py-4">
        {(Object.keys(SHOW) as Show[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === show}
            className={pill(k === show)}
            onClick={() => setShow(k)}
          >
            {SHOW[k]}{' '}
            <span className="ml-1 opacity-70">{fmt(c.sources.filter((s) => isIn(s, k)).length)}</span>
          </button>
        ))}
        <input
          className={`${input} py-1.5 sm:ml-auto sm:max-w-64`}
          value={q}
          placeholder="Name, category, language, country"
          aria-label="Search sources"
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {groups.length ? (
        <ul className="divide-y divide-border border-t border-border">
          {groups.map(([name, feeds]) => (
            <li key={name} className="px-5 py-4" data-testid="news-publisher">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h3 className="text-[14px] font-semibold">{name}</h3>
                <a
                  href={feeds[0]!.terms}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[12.5px] text-fg-3 underline underline-offset-2 hover:text-fg"
                >
                  {feeds[0]!.licence} <ExternalLink className="size-3" aria-hidden />
                </a>
                <span className="num text-[12.5px] text-fg-3">
                  {fmt(feeds.reduce((n, s) => n + s.items, 0))} stories this week
                </span>
              </div>
              <ul className="mt-2 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                {feeds.map((s) => (
                  <li key={s.id} className="flex items-start gap-3 rounded-xl bg-surface-2 px-3 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-medium">
                        {cat(s.category)} · {langName(s.lang)}
                        {s.country || s.mostly ? ` · ${countryName(s.country ?? s.mostly)}` : ''}
                      </span>
                      <span className="block truncate text-[11.5px] text-fg-3" title={s.feed}>
                        {s.feed.replace(/^https:\/\/(www\.)?/, '')}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Badge>{fmt(s.items)} stories</Badge>
                        {s.own ? <Badge tone="accent">Added by us</Badge> : null}
                        {s.on && s.fails > 0 ? (
                          <Badge tone="danger">
                            <span title={s.error}>Did not answer {s.fails}×</span>
                          </Badge>
                        ) : null}
                      </span>
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      <Toggle
                        on={s.on}
                        label={`${name}, ${cat(s.category)}, ${langName(s.lang)}`}
                        readOnly={ro}
                        disabled={pending}
                        onClick={() =>
                          run(
                            () => switchNewsSourceAction(s.id, !s.on),
                            s.on
                              ? 'Off. Its stories are gone from Daily News.'
                              : 'On. Its stories come in a minute or two.',
                          )
                        }
                      />
                      {s.own && !ro ? (
                        <button
                          type="button"
                          className={`${btn.ghost} text-danger`}
                          onClick={() => setGone(s)}
                        >
                          Remove
                        </button>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No source found" />
      )}
      {adding ? <AddSource c={c} onClose={() => setAdding(false)} /> : null}
      {gone ? (
        <SmallModal title={`Remove ${gone.name}?`} onClose={() => setGone(null)}>
          <p className="text-[13.5px] text-fg-2">
            Its stories leave Daily News. To stop it for a while, switch it off instead.
          </p>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              className={`${btn.secondary} text-danger`}
              disabled={pending}
              onClick={() =>
                run(
                  () => dropNewsSourceAction(gone.id),
                  'Removed',
                  () => setGone(null),
                )
              }
            >
              {pending ? 'Working…' : 'Yes, remove'}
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

function AddSource({ c, onClose }: { c: CnControl; onClose: () => void }) {
  const { pending, run } = useChange();
  const [v, setV] = useState({
    name: '',
    feed: '',
    home: '',
    lang: c.langs.includes('en') ? 'en' : (c.langs[0] ?? 'en'),
    category: c.cats[0]?.id ?? 'world',
    country: '',
    licence: '',
    terms: '',
    summary: true,
  });
  const [read, setRead] = useState(false);
  const [tried, setTried] = useState<(CnTried & { feed: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const feed = httpsOf(v.feed);
  const ok = (u: string) => /^https:\/\/[^\s/]+\.[^\s]+$/.test(httpsOf(u));
  const problem = !ok(v.feed)
    ? 'Give the address of the feed, with https://'
    : tried?.feed !== feed
      ? 'Try the feed first'
      : !tried.n
        ? 'There are no stories in this feed'
        : v.name.trim().length < 2
          ? 'Give the publisher’s name'
          : !ok(v.home)
            ? 'Give the publisher’s own page, with https://'
            : v.licence.trim().length < 2
              ? 'Say what its terms allow'
              : !ok(v.terms)
                ? 'Give the page with its terms, with https://'
                : !read
                  ? 'Confirm that you read the terms'
                  : null;
  async function test() {
    setBusy(true);
    const r = await tryNewsFeedAction({ feed, lang: v.lang, category: v.category });
    setBusy(false);
    if (r.ok) setTried({ ...r, feed });
    else {
      setTried(null);
      toast.error(r.error);
    }
  }
  const add: CnSourceAdd = {
    ...v,
    feed,
    home: httpsOf(v.home),
    terms: httpsOf(v.terms),
    country: v.country || null,
    termsRead: true,
  };
  const field = (k: 'name' | 'home' | 'licence' | 'terms', name: string, hint: string, max: number) => (
    <label>
      <span className={label}>{name}</span>
      <input
        className={input}
        value={v[k]}
        maxLength={max}
        placeholder={hint}
        onChange={(e) => set({ [k]: e.target.value })}
      />
    </label>
  );
  return (
    <SmallModal title="Add a source" wide onClose={onClose}>
      <div className="grid gap-4">
        <p className="text-[13px] text-fg-2">
          Only a free feed (RSS or Atom) whose own terms let a company show its headlines without asking. Many
          newspapers do not allow it.
        </p>
        <div>
          <span className={label}>Address of the feed</span>
          <div className="flex gap-2">
            <input
              className={input}
              aria-label="Address of the feed"
              value={v.feed}
              maxLength={500}
              placeholder="https://"
              onChange={(e) => set({ feed: e.target.value })}
            />
            <button
              type="button"
              className={`${btn.secondary} shrink-0 whitespace-nowrap`}
              disabled={busy || !ok(v.feed)}
              onClick={() => void test()}
            >
              {busy ? 'Reading…' : 'Try it'}
            </button>
          </div>
          {tried?.feed === feed ? (
            <div role="status" className="mt-2 rounded-xl bg-surface-2 px-3 py-2 text-[12.5px]">
              <b>
                {fmt(tried.n)} {tried.n === 1 ? 'story' : 'stories'}
              </b>
              {tried.dated < tried.n ? `, ${fmt(tried.n - tried.dated)} without a date (not shown)` : ''}
              <ul className="mt-1 list-disc pl-5 text-fg-2">
                {tried.items.map((x, i) => (
                  <li key={i}>{x.title}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {field('name', 'Publisher’s name', 'Shown with every story', 80)}
          {field('home', 'Publisher’s own page', 'https://', 500)}
          <label>
            <span className={label}>Language</span>
            <select className={input} value={v.lang} onChange={(e) => set({ lang: e.target.value })}>
              {c.langs.map((l) => (
                <option key={l} value={l}>
                  {langName(l)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className={label}>Category</span>
            <select className={input} value={v.category} onChange={(e) => set({ category: e.target.value })}>
              {c.cats.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className={label}>All of it is about one country</span>
            <select className={input} value={v.country} onChange={(e) => set({ country: e.target.value })}>
              <option value="">No, found from each headline</option>
              {COUNTRIES.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {field(
            'licence',
            'What its terms allow',
            'For example: Creative Commons Attribution (CC BY 4.0)',
            120,
          )}
          {field('terms', 'Page with its terms', 'https://', 500)}
        </div>
        <label className="flex items-start gap-2 text-[13px]">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={v.summary}
            onChange={(e) => set({ summary: e.target.checked })}
          />
          Show its first lines too. Off = only the headline and the link.
        </label>
        <label className="flex items-start gap-2 text-[13px] font-medium">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={read}
            onChange={(e) => setRead(e.target.checked)}
          />
          I read these terms: it is free, a company may show it, and nobody has to be asked.
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={btn.primary}
            disabled={pending || Boolean(problem)}
            onClick={() =>
              run(() => addNewsSourceAction(add), 'Added. Its stories come in a minute or two.', onClose)
            }
          >
            {pending ? 'Adding…' : 'Add the source'}
          </button>
          <button type="button" className={btn.ghost} onClick={onClose}>
            Cancel
          </button>
          {problem ? <p className="text-[12.5px] text-fg-3">{problem}</p> : null}
        </div>
      </div>
    </SmallModal>
  );
}
