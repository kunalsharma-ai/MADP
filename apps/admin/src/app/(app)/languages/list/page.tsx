import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { EYEBROW, canIn, loadDesk } from '../load';
import { LanguageList } from './languages';

export const metadata: Metadata = { title: 'Languages to learn' };

export default async function LanguagesPage() {
  const [d, can] = await Promise.all([loadDesk(), canIn('language_universe')]);
  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title="Languages to learn"
        description="Members can start a language once it has a published course. Until then they can ask for it."
      />
      <LanguageList rows={d.languages} can={can} />
    </>
  );
}
