import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { canIn, loadDesk } from '../load';
import { Languages } from './languages';

export const metadata: Metadata = { title: 'Languages' };

export default async function LanguagesPage() {
  const [d, can] = await Promise.all([loadDesk(), canIn('library_languages')]);
  return (
    <>
      <PageHeader
        eyebrow="SampConnect · Digital library"
        title="Languages"
        description="The languages books can be in. Members see a language once it has a published book."
      />
      <Languages rows={d.langs} can={can} />
    </>
  );
}
