import type { Metadata } from 'next';
import { Card, CardHeader, PageHeader } from '@/components/ui';
import { countryList } from '../countries';
import { canIn, loadDesk } from '../load';
import { TemplateForm } from './form';

export const metadata: Metadata = { title: 'Upload template' };

export default async function TemplatePage() {
  const [d, can] = await Promise.all([loadDesk(), canIn('library_template')]);
  return (
    <>
      <PageHeader
        eyebrow="SampConnect · Digital library"
        title="Upload template"
        description="One template for every upload. Choose which fields are mandatory, and what a new form starts with."
      />
      <Card>
        <CardHeader
          title="Fields"
          hint="The seven with a lock are always mandatory; the law and the readers need them."
        />
        <TemplateForm
          key={JSON.stringify(d.template)}
          desk={{ langs: d.langs, genres: d.genres, ages: d.ages, template: d.template }}
          countries={countryList()}
          can={can.edit}
        />
      </Card>
    </>
  );
}
