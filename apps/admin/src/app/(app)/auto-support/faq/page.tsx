import type { Metadata } from 'next';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui';
import { SubNav } from '../sub-nav';
import { FaqEditor, type Faq } from './faq-editor';

export const metadata: Metadata = { title: 'Help Centre FAQ' };

export default async function FaqPage() {
  const rows = await api<Faq[]>('/support/config/faq');
  return (
    <>
      <PageHeader
        eyebrow="Automated support"
        title="Help Centre answers"
        description="The articles a panel's Help page shows and searches before a member raises a ticket. A member who reads one and answers “Yes, this helped” counts as a question answered without a ticket (reported apart from the automatic answers)."
      />
      <SubNav />
      <FaqEditor rows={rows} />
    </>
  );
}
