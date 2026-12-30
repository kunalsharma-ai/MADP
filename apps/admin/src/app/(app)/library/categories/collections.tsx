'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, House, X } from 'lucide-react';
import { toast } from 'sonner';
import { LIBRARY_COLLECTIONS_MOST, LIBRARY_FORMS, LIBRARY_SHELF_LOOKS, libraryId, type LibraryCollection, type LibraryRow, type LibraryShelfLook } from '@madp/contracts'; // prettier-ignore
import {
  deleteShelfAction,
  findBooksAction,
  orderCollectionsAction,
  saveShelfAction,
} from '@/app/library-actions';
import { SmallModal } from '@/components/small-modal';
import { Toggle } from '@/components/toggle';
import { Badge, Card, CardHeader, btn, input } from '@/components/ui';
import { Tick } from '../book-form';
import { Choose, Field, GenreOptions, LangOptions, useDo, type Can, type Desk } from '../lib';

/** Pictures the app has for a row of its own. */
const ART = { books: 'Books', openbook: 'Open book', lotus: 'Lotus', temple: 'Temple', tajdome: 'Dome', elephant: 'Elephant', globe: 'Globe', bubbles: 'Speech bubbles', teddy: 'Teddy bear', carousel: 'Carousel', candle: 'Candle', quill: 'Quill', moonstar: 'Moon and star', castle: 'Castle', tree: 'Tree', rocket: 'Rocket', crown: 'Crown' }; // prettier-ignore
const NEW: LibraryCollection = { id: '', name: '', text: '', art: 'books', books: [], genre: null, genres: [], words: '', langs: [], region: '', ages: [], form: '', look: 'shelf', home: true, on: true }; // prettier-ignore

export function Collections({
  rows,
  desk,
  titles,
  can,
}: {
  rows: LibraryCollection[];
  desk: Desk;
  titles: Record<string, string>;
  can: Can;
}) {
  const [edit, setEdit] = useState<(LibraryCollection & { fresh?: boolean }) | null>(null);
  const [names, setNames] = useState(titles);
  const { pending, run } = useDo();
  const turn = (i: number, by: number) => {
    const ids = rows.map((r) => r.id);
    [ids[i], ids[i + by]] = [ids[i + by]!, ids[i]!];
    run(() => orderCollectionsAction(ids), 'New order saved');
  };
  const name = (l: readonly { id: string; name: string }[], id: string) =>
    l.find((x) => x.id === id)?.name ?? id;
  const about = (c: LibraryCollection) =>
    c.books.length
      ? `${c.books.length} chosen books`
      : [
          c.langs.length > 4 ? `${c.langs.length} languages` : c.langs.map((l) => name(desk.langs, l)).join(', '),
          c.region ? (c.region === 'india' ? 'languages of India' : 'languages of the world') : '',
          [c.genre, ...c.genres].filter((g): g is string => !!g).map((g) => name(desk.genres, g)).join(', '),
          c.ages.map((a) => name(desk.ages, a)).join(', '),
          c.form ? LIBRARY_FORMS[c.form] : '',
          c.words ? `“${c.words}”` : '',
        ].filter(Boolean).join(' · ') || 'Every book'; // prettier-ignore
  const save = () => {
    const { fresh, ...c } = edit!;
    const slug = libraryId(c.name);
    const id = fresh ? (slug.length > 1 ? slug : `shelf-${Date.now().toString(36)}`) : c.id;
    run(() => saveShelfAction('collections', id, { ...c, id, name: c.name.trim(), text: c.text.trim() }, !!fresh), 'Saved', () => setEdit(null)); // prettier-ignore
  };
  return (
    <Card>
      <CardHeader
        title="Collections"
        hint="In the order of the E-Books home page. A row with the house has a place of its own there; the others are cards under “Collections”."
        action={
          can.create && rows.length < LIBRARY_COLLECTIONS_MOST ? (
            <button type="button" className={btn.primary} onClick={() => setEdit({ ...NEW, fresh: true })}>
              Add a collection
            </button>
          ) : null
        }
      />
      <ul className="divide-y divide-border">
        {rows.map((c, i) => (
          <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13px]">
            <span className="flex">
              <button
                type="button"
                className={btn.ghost}
                aria-label={`Move ${c.name} up`}
                disabled={!can.edit || pending || !i}
                onClick={() => turn(i, -1)}
              >
                <ArrowUp className="size-4" />
              </button>
              <button
                type="button"
                className={btn.ghost}
                aria-label={`Move ${c.name} down`}
                disabled={!can.edit || pending || i === rows.length - 1}
                onClick={() => turn(i, 1)}
              >
                <ArrowDown className="size-4" />
              </button>
            </span>
            <span className="min-w-0 flex-1 basis-56">
              <span className="flex items-center gap-2 font-semibold">
                {c.name}
                {c.home ? (
                  <Badge tone="accent">
                    <House className="size-3" aria-hidden /> Home page
                  </Badge>
                ) : null}
              </span>
              <span className="block truncate text-fg-3">{about(c)}</span>
            </span>
            <Toggle
              size="sm"
              on={c.on}
              readOnly={!can.edit}
              disabled={pending}
              label={`${c.name} is shown`}
              onClick={() =>
                run(
                  () => saveShelfAction('collections', c.id, { ...c, on: !c.on }, false),
                  c.on ? `${c.name} is hidden` : `${c.name} is shown`,
                )
              }
            />
            {can.edit ? (
              <button type="button" className={btn.ghost} onClick={() => setEdit(c)}>
                Change<span className="sr-only"> {c.name}</span>
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {edit ? (
        <SmallModal
          title={edit.fresh ? 'Add a collection' : `Change ${edit.name}`}
          onClose={() => setEdit(null)}
        >
          <CollectionForm
            c={edit}
            onChange={(c) => setEdit({ ...edit, ...c })}
            desk={desk}
            names={names}
            onName={(b) => setNames({ ...names, [b.id]: b.title })}
          />
          <div className="mt-5 flex justify-end gap-2">
            {!edit.fresh && can.delete ? (
              <button
                type="button"
                className={`${btn.secondary} mr-auto text-danger`}
                disabled={pending}
                onClick={() =>
                  run(
                    () => deleteShelfAction('collections', edit.id),
                    `${edit.name} is deleted. Its books stay in the library.`,
                    () => setEdit(null),
                  )
                }
              >
                Delete
              </button>
            ) : null}
            <button type="button" className={btn.secondary} onClick={() => setEdit(null)}>
              Not now
            </button>
            <button
              type="button"
              className={btn.primary}
              disabled={pending || edit.name.trim().length < 2}
              onClick={save}
            >
              Save
            </button>
          </div>
        </SmallModal>
      ) : null}
    </Card>
  );
}

function CollectionForm({
  c,
  onChange,
  desk,
  names,
  onName,
}: {
  c: LibraryCollection;
  onChange: (c: Partial<LibraryCollection>) => void;
  desk: Desk;
  names: Record<string, string>;
  onName: (b: LibraryRow) => void;
}) {
  const [by, setBy] = useState<'rules' | 'hand'>(c.books.length ? 'hand' : 'rules');
  const [found, setFound] = useState<LibraryRow[]>([]);
  const look = async (q: string) => {
    if (q.trim().length < 2) return setFound([]);
    const r = await findBooksAction(q.trim());
    if (r.ok) setFound(r.data.items);
    else toast.error(r.error);
  };
  const genres = [...new Set([c.genre, ...c.genres].filter((g): g is string => !!g))];
  const chips = (l: string[], all: readonly { id: string; name: string }[], put: (l: string[]) => void) =>
    l.length ? (
      <span className="flex flex-wrap gap-1.5">
        {l.map((id) => (
          <button
            key={id}
            type="button"
            className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-0.5 text-[12px] font-medium text-accent"
            onClick={() => put(l.filter((x) => x !== id))}
          >
            {all.find((x) => x.id === id)?.name ?? id} <X className="size-3" aria-label="take away" />
          </button>
        ))}
      </span>
    ) : null;
  return (
    <div className="grid gap-3.5">
      <Field label="Name" must>
        <input
          className={input}
          dir="auto"
          maxLength={60}
          value={c.name}
          onChange={(e) => onChange({ name: e.target.value })}
        />
      </Field>
      <Field label="A line about it" optional>
        <input
          className={input}
          dir="auto"
          maxLength={160}
          value={c.text}
          onChange={(e) => onChange({ text: e.target.value })}
        />
      </Field>
      <div className="flex gap-2" role="group" aria-label="Which books">
        <Tick
          on={by === 'rules'}
          label="Books by rule"
          onClick={() => {
            setBy('rules');
            onChange({ books: [] });
          }}
        />
        <Tick on={by === 'hand'} label="Books I choose" onClick={() => setBy('hand')} />
      </div>
      {by === 'hand' ? (
        <div className="grid gap-2 text-[13px]">
          <input
            type="search"
            className={input}
            aria-label="Find a book to add"
            placeholder="Find a book by title or author"
            onChange={(e) => void look(e.target.value)}
          />
          {found
            .filter((b) => !c.books.includes(b.id))
            .slice(0, 6)
            .map((b) => (
              <button
                key={b.id}
                type="button"
                dir="auto"
                className="rounded-lg px-2 py-1 text-left hover:bg-accent-soft"
                disabled={c.books.length >= 60}
                onClick={() => {
                  onName(b);
                  onChange({ books: [...c.books, b.id] });
                }}
              >
                + {b.title} <span className="text-fg-3">{b.authors[0]}</span>
              </button>
            ))}
          <ol className="grid gap-1">
            {c.books.map((id, i) => (
              <li key={id} className="flex items-center gap-2 rounded-lg border border-border px-2 py-1">
                <span className="num text-fg-3">{i + 1}</span>
                <span dir="auto" className="min-w-0 flex-1 truncate">
                  {names[id] ?? id}
                </span>
                <button
                  type="button"
                  className={btn.ghost}
                  aria-label="Take it away"
                  onClick={() => onChange({ books: c.books.filter((x) => x !== id) })}
                >
                  <X className="size-3.5" />
                </button>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <>
          <Field label="Languages" optional hint="Without a choice: every language">
            <Choose value="" onChange={(v) => v && onChange({ langs: [...new Set([...c.langs, v])] })}>
              <option value="">Add a language</option>
              <LangOptions langs={desk.langs} />
            </Choose>
          </Field>
          {chips(c.langs, desk.langs, (langs) => onChange({ langs }))}
          <Field label="Languages of" optional>
            <Choose value={c.region} onChange={(v) => onChange({ region: v as LibraryCollection['region'] })}>
              <option value="">Anywhere</option>
              <option value="india">India</option>
              <option value="world">The world</option>
            </Choose>
          </Field>
          <Field label="Genres" optional>
            <Choose
              value=""
              onChange={(v) => v && onChange({ genre: null, genres: [...new Set([...genres, v])] })}
            >
              <option value="">Add a genre</option>
              {desk.genres
                .filter((g) => !g.parent && g.on)
                .map((g) => (
                  <optgroup key={g.id} label={g.name}>
                    <option value={g.id}>{g.name}</option>
                    <GenreOptions genres={desk.genres} parent={g.id} />
                  </optgroup>
                ))}
            </Choose>
          </Field>
          {chips(genres, desk.genres, (l) => onChange({ genre: null, genres: l }))}
          <Field label="Reading age" optional>
            <Choose value={c.ages[0] ?? ''} onChange={(v) => onChange({ ages: v ? [v] : [] })}>
              <option value="">Everybody</option>
              {desk.ages.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Choose>
          </Field>
          <Field label="Kind" optional>
            <Choose value={c.form} onChange={(v) => onChange({ form: v as LibraryCollection['form'] })}>
              <option value="">Every kind</option>
              <option value="text">{LIBRARY_FORMS.text}</option>
              <option value="pages">{LIBRARY_FORMS.pages}</option>
            </Choose>
          </Field>
          <Field label="Words in the title or subject" optional>
            <input
              className={input}
              maxLength={80}
              value={c.words}
              onChange={(e) => onChange({ words: e.target.value })}
            />
          </Field>
        </>
      )}
      <Field label="How it looks">
        <Choose value={c.look} onChange={(v) => onChange({ look: v as LibraryShelfLook })}>
          {Object.entries(LIBRARY_SHELF_LOOKS).map(([id, n]) => (
            <option key={id} value={id}>
              {n}
            </option>
          ))}
        </Choose>
      </Field>
      <Field label="Picture">
        <Choose value={c.art} onChange={(art) => onChange({ art })}>
          {Object.entries({ ...(c.art in ART ? {} : { [c.art]: c.art }), ...ART }).map(([id, n]) => (
            <option key={id} value={id}>
              {n}
            </option>
          ))}
        </Choose>
      </Field>
      <div className="flex items-center gap-3 text-[13px]">
        <Toggle on={c.home} label="A row on the home page" onClick={() => onChange({ home: !c.home })} /> A
        row of its own on the E-Books home page
      </div>
    </div>
  );
}
