import type { Metadata } from 'next';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui';
import { SubNav } from '../sub-nav';
import { TemplatesEditor, type Template } from './templates-editor';

export const metadata: Metadata = { title: 'Reply templates' };

export default async function TemplatesPage() {
  const [templates, meta] = await Promise.all([
    api<Template[]>('/support/config/templates'),
    api<{ templateFields: string[] }>('/support/config/meta'),
  ]);
  return (
    <>
      <PageHeader
        eyebrow="Automated support"
        title="Reply templates"
        description="The words members read. Each reply has two or more versions so members never get the same text twice in a row, in English and Hindi, for each panel. Placeholders such as {{member_first_name}} are filled from the member's data; a reply with a missing value is never sent."
      />
      <SubNav />
      <TemplatesEditor templates={templates} fields={meta.templateFields} />
    </>
  );
}
