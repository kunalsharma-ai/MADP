'use client';

import {
  LIBRARY_ALWAYS,
  LIBRARY_FIELDS,
  LIBRARY_LEVELS,
  LIBRARY_LICENCES,
  LIBRARY_RATINGS,
  libraryMust,
  type LibraryBookInput,
  type LibraryBookPage,
  type LibraryField,
  type LibraryLicence,
} from '@madp/contracts';
import { Toggle } from '@/components/toggle';
import { input } from '@/components/ui';
import { Choose, Field, GenreOptions, LangOptions, type Desk } from './lib';

/** The form keeps what is typed; `toBook` turns it into what is sent. */
export interface BookDraft {
  title: string;
  subtitle: string;
  authors: string;
  publisher: string;
  lang: string;
  country: string;
  genre: string;
  subs: string[];
  text: string;
  year: string;
  edition: string;
  isbn: string;
  age: string;
  level: string;
  rating: 'all' | 'guide' | '12' | '16';
  licence: '' | LibraryLicence;
  sourceName: string;
  sourceUrl: string;
  credit: string;
  holder: string;
  permission: string;
  featured: boolean;
}
export const emptyDraft = (d: Desk): BookDraft => ({
  title: '',
  subtitle: '',
  authors: '',
  publisher: d.template.start.publisher ?? '',
  lang: d.template.start.lang ?? '',
  country: d.template.start.country ?? '',
  genre: d.template.start.genre ?? '',
  subs: [],
  text: '',
  year: '',
  edition: '',
  isbn: '',
  age: d.template.start.age ?? 'general',
  level: '',
  rating: 'all',
  licence: '',
  sourceName: '',
  sourceUrl: '',
  credit: '',
  holder: '',
  permission: '',
  featured: false,
});
export const draftOf = (b: LibraryBookPage): BookDraft => ({
  title: b.title,
  subtitle: b.subtitle,
  authors: b.authors.join('; '),
  publisher: b.publisher,
  lang: b.lang,
  country: b.country,
  genre: b.genres[0] ?? '',
  subs: b.genres.slice(1),
  text: b.text,
  year: b.year === null ? '' : String(b.year),
  edition: b.edition,
  isbn: b.isbn,
  age: b.age,
  level: b.level ?? '',
  rating: b.rating,
  licence: b.licence,
  sourceName: b.source.name,
  sourceUrl: b.source.url,
  credit: b.credit,
  holder: b.holder,
  permission: b.permission,
  featured: b.featured,
});
export function toBook(d: BookDraft): LibraryBookInput {
  const year = Number(d.year.trim());
  return {
    title: d.title.trim(),
    subtitle: d.subtitle.trim(),
    authors: d.authors
      .split(/[;\n]/)
      .map((a) => a.trim())
      .filter(Boolean),
    publisher: d.publisher.trim(),
    lang: d.lang,
    country: d.country,
    genres: [...new Set([d.genre, ...d.subs].filter(Boolean))],
    text: d.text.trim(),
    year: d.year.trim() && Number.isInteger(year) ? year : null,
    edition: d.edition.trim(),
    isbn: d.isbn.trim(),
    age: d.age,
    level: (d.level || null) as LibraryBookInput['level'],
    rating: d.rating,
    ...(d.licence ? { licence: d.licence } : {}),
    source: { name: d.sourceName.trim() || d.holder.trim(), url: d.sourceUrl.trim() },
    credit: d.credit.trim(),
    holder: d.holder.trim(),
    permission: d.permission.trim(),
    featured: d.featured,
  };
}
/** Without these a book can't even be kept as a draft. */
export function draftNeeds(d: BookDraft): string[] {
  return [
    d.title.trim() ? '' : LIBRARY_FIELDS.title,
    d.lang ? '' : LIBRARY_FIELDS.lang,
    d.genre ? '' : LIBRARY_FIELDS.genre,
    d.licence ? '' : LIBRARY_FIELDS.licence,
    d.sourceName.trim().length > 1 || d.holder.trim().length > 1 ? '' : LIBRARY_FIELDS.source,
  ].filter(Boolean);
}

/**
 * The one template for every book, language and genre (Kunal, 29 Dec 2026). Which fields are mandatory, optional or
 * left out is chosen on the Upload template screen; languages and genres come from the library.
 */
export function BookForm({
  desk,
  value: d,
  onChange,
  countries,
  shared,
  disabled,
}: {
  desk: Desk;
  value: BookDraft;
  onChange: (d: BookDraft) => void;
  countries: [string, string][];
  /** Many books at once: the fields of a single book are left out. */
  shared?: boolean;
  disabled?: boolean;
}) {
  const set = (p: Partial<BookDraft>) => onChange({ ...d, ...p });
  const show = (f: LibraryField) => LIBRARY_ALWAYS.includes(f) || !desk.template.off.includes(f);
  const f = (id: LibraryField) => {
    const must = libraryMust(desk.template, id);
    return { label: LIBRARY_FIELDS[id], must, optional: !must };
  };
  const subs = desk.genres.filter((g) => g.on && g.parent && (g.parent === d.genre || d.subs.includes(g.id)));
  const more = desk.genres.filter((g) => g.on && !g.parent && g.id !== d.genre);
  const licence = d.licence ? LIBRARY_LICENCES[d.licence] : null;
  const text = (k: keyof BookDraft & string, max: number, more: React.ComponentProps<'input'> = {}) => (
    <input
      {...more}
      className={input}
      value={d[k] as string}
      maxLength={max}
      onChange={(e) => set({ [k]: e.target.value } as Partial<BookDraft>)}
    />
  );
  return (
    <fieldset disabled={disabled} className="grid gap-6">
      <Group title="The book">
        {shared ? null : (
          <Field {...f('title')} wide>
            {text('title', 300, { required: true, dir: 'auto' })}
          </Field>
        )}
        {shared || !show('subtitle') ? null : (
          <Field {...f('subtitle')} hint="Or the title in English">
            {text('subtitle', 300, { dir: 'auto' })}
          </Field>
        )}
        {show('authors') ? (
          <Field {...f('authors')} hint="Several authors: put ; between them">
            {text('authors', 900, { dir: 'auto' })}
          </Field>
        ) : null}
        <Field {...f('lang')}>
          <Choose value={d.lang} onChange={(lang) => set({ lang })} required>
            <option value="">Choose a language</option>
            <LangOptions langs={desk.langs} />
          </Choose>
        </Field>
        {show('country') ? (
          <Field {...f('country')}>
            <Choose value={d.country} onChange={(country) => set({ country })}>
              <option value="">Not given</option>
              {countries.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Choose>
          </Field>
        ) : null}
        <Field {...f('genre')}>
          <Choose
            value={d.genre}
            onChange={(genre) => set({ genre, subs: d.subs.filter((s) => s !== genre) })}
            required
          >
            <option value="">Choose a genre</option>
            <GenreOptions genres={desk.genres} />
          </Choose>
        </Field>
        {show('sub') ? (
          <div className="grid content-start gap-1 text-[13px]" role="group" aria-label={LIBRARY_FIELDS.sub}>
            <span className="font-medium">
              {LIBRARY_FIELDS.sub}
              {f('sub').must ? <span className="ml-0.5 text-danger">*</span> : <Optional />}
            </span>
            {subs.length || d.subs.length ? (
              <div className="flex flex-wrap gap-1.5">
                {[...subs, ...more.filter((g) => d.subs.includes(g.id))].map((g) => (
                  <Tick
                    key={g.id}
                    on={d.subs.includes(g.id)}
                    label={g.name}
                    onClick={() =>
                      set({
                        subs: d.subs.includes(g.id)
                          ? d.subs.filter((s) => s !== g.id)
                          : [...d.subs, g.id].slice(0, 5),
                      })
                    }
                  />
                ))}
              </div>
            ) : null}
            <Choose
              value=""
              aria-label="Add another genre"
              onChange={(g) => g && !d.subs.includes(g) && set({ subs: [...d.subs, g].slice(0, 5) })}
            >
              <option value="">{subs.length ? 'Another genre as well' : 'A second genre'}</option>
              {more
                .filter((g) => !d.subs.includes(g.id))
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
            </Choose>
          </div>
        ) : null}
        {shared || !show('text') ? null : (
          <Field {...f('text')} wide hint={`${d.text.length} of 600 characters`}>
            <textarea
              className={`${input} min-h-24`}
              dir="auto"
              value={d.text}
              maxLength={600}
              onChange={(e) => set({ text: e.target.value })}
            />
          </Field>
        )}
      </Group>
      <Group title="Edition">
        {show('publisher') ? <Field {...f('publisher')}>{text('publisher', 160)}</Field> : null}
        {shared || !show('year') ? null : (
          <Field {...f('year')} hint="The year. Before our era: -400">
            {text('year', 5, { inputMode: 'numeric', pattern: '-?[0-9]{1,4}' })}
          </Field>
        )}
        {shared || !show('edition') ? null : <Field {...f('edition')}>{text('edition', 120)}</Field>}
        {shared || !show('isbn') ? null : (
          <Field {...f('isbn')} hint="10 or 13 digits; it is checked">
            {text('isbn', 20)}
          </Field>
        )}
      </Group>
      <Group title="For whom">
        {show('age') ? (
          <Field {...f('age')} hint="Books for children appear in Kids’ Story World">
            <Choose value={d.age} onChange={(age) => set({ age })}>
              {desk.ages
                .filter((a) => a.on)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </Choose>
          </Field>
        ) : null}
        <Field label="Reading level" optional>
          <Choose value={d.level} onChange={(level) => set({ level })}>
            <option value="">Work it out from the text</option>
            {Object.entries(LIBRARY_LEVELS).map(([id, n]) => (
              <option key={id} value={id}>
                {n}
              </option>
            ))}
          </Choose>
        </Field>
        {show('rating') ? (
          <Field {...f('rating')}>
            <Choose value={d.rating} onChange={(v) => set({ rating: v as BookDraft['rating'] })}>
              {(['all', 'guide', '12', '16'] as const).map((id) => (
                <option key={id} value={id}>
                  {LIBRARY_RATINGS[id]}
                </option>
              ))}
            </Choose>
          </Field>
        ) : null}
      </Group>
      <Group title="Rights">
        <Field
          {...f('licence')}
          wide
          hint={
            !licence
              ? 'Only public-domain, freely licensed or your own books may be added.'
              : d.licence === 'owner'
                ? 'Name the rights holder and the permission below.'
                : licence.keep
                  ? 'The file may be kept here and read inside the app.'
                  : 'This licence only allows a link: readers open the book on its own site, so no file is needed.'
          }
        >
          <Choose value={d.licence} onChange={(v) => set({ licence: v as BookDraft['licence'] })} required>
            <option value="">Choose the licence</option>
            {Object.entries(LIBRARY_LICENCES).map(([id, l]) => (
              <option key={id} value={id}>
                {l.name}
              </option>
            ))}
          </Choose>
        </Field>
        <Field {...f('source')} hint="Who published or holds it, for example Wikisource">
          {text('sourceName', 160)}
        </Field>
        <Field
          label="Address of the source"
          must={!!licence && d.licence !== 'owner' && d.licence !== 'pd' && d.licence !== 'cc0'}
          optional={!licence || d.licence === 'owner' || d.licence === 'pd' || d.licence === 'cc0'}
        >
          {text('sourceUrl', 500, { type: 'url', placeholder: 'https://' })}
        </Field>
        <Field label="Rights holder" must={d.licence === 'owner'} optional={d.licence !== 'owner'}>
          {text('holder', 200)}
        </Field>
        {show('permission') || d.licence === 'owner' ? (
          <Field
            label={LIBRARY_FIELDS.permission}
            must={d.licence === 'owner' || f('permission').must}
            optional={d.licence !== 'owner' && !f('permission').must}
            hint="A letter, a contract or a date. Only admins see it."
          >
            {text('permission', 600)}
          </Field>
        ) : null}
        <Field
          label="Credit line"
          optional
          wide
          hint="Translators, artists and whoever else the licence wants named. Readers see it."
        >
          {text('credit', 600, { dir: 'auto' })}
        </Field>
      </Group>
      {show('featured') ? (
        <div className="flex items-center gap-3 text-[13px]">
          <Toggle
            on={d.featured}
            label={LIBRARY_FIELDS.featured}
            onClick={() => set({ featured: !d.featured })}
          />
          <span>
            <span className="font-medium">{LIBRARY_FIELDS.featured}</span>
            <span className="block text-fg-3">Shown at the top of the E-Books home page</span>
          </span>
        </div>
      ) : null}
    </fieldset>
  );
}
const Optional = () => <span className="ml-1.5 text-[11.5px] font-normal text-fg-3">optional</span>;
const Group = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section>
    <h3 className="mb-2.5 text-[12px] font-bold uppercase tracking-wider text-fg-3">{title}</h3>
    <div className="grid gap-3.5 sm:grid-cols-2">{children}</div>
  </section>
);
export function Tick({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-[12.5px] font-medium transition ${on ? 'border-transparent bg-gradient-to-r from-[var(--v1-ink)] to-[var(--v2)] text-white' : 'border-border bg-surface text-fg-2 hover:border-accent/50'}`}
    >
      {label}
    </button>
  );
}
