import type { Metadata } from 'next';
import Link from 'next/link';
import type { LibraryList } from '@madp/contracts';
import { api } from '@/lib/api';
import { PageHeader, pill } from '@/components/ui';
import { canIn, loadDesk } from '../load';
import { Collections } from './collections';
import { Ages, Genres } from './shelves';

export const metadata: Metadata = { title: 'Genres & collections' };
const TABS = [
  ['genres', 'Genres'],
  ['collections', 'Collections & home page'],
  ['ages', 'Age groups'],
] as const;

export default async function CategoriesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const asked = (await searchParams).tab;
  const tab = TABS.find(([k]) => k === asked)?.[0] ?? 'genres';
  const [d, can] = await Promise.all([loadDesk(), canIn('library_categories')]);
  // Names for the books that were chosen one by one.
  const picked: Record<string, string> = {};
  if (tab === 'collections') {
    const ids = [...new Set(d.collections.flatMap((c) => c.books))].slice(0, 60);
    const got = await Promise.all(ids.map((id) => api<LibraryList['items'][number]>(`/library/books/${encodeURIComponent(id)}`).catch(() => null))); // prettier-ignore
    got.forEach((b, i) => (picked[ids[i]!] = b?.title ?? ids[i]!));
  }
  return (
    <>
      <PageHeader
        eyebrow="SampConnect · Digital library"
        title="Genres & collections"
        description="Make genres, subgenres, age groups and collections yourself; no developer is needed."
      />
      <nav aria-label="Categories" className="mb-5 flex flex-wrap gap-2">
        {TABS.map(([k, n]) => (
          <Link
            key={k}
            href={`/library/categories?tab=${k}`}
            className={pill(k === tab)}
            aria-current={k === tab ? 'page' : undefined}
          >
            {n}
          </Link>
        ))}
      </nav>
      {tab === 'genres' ? (
        <Genres rows={d.genres} can={can} />
      ) : tab === 'ages' ? (
        <Ages rows={d.ages} can={can} />
      ) : (
        <Collections
          rows={d.collections}
          desk={{ langs: d.langs, genres: d.genres, ages: d.ages, template: d.template }}
          titles={picked}
          can={can}
        />
      )}
    </>
  );
}
