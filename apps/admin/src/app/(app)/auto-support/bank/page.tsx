import type { Metadata } from 'next';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui';
import { SubNav } from '../sub-nav';
import { BankEditor, type BankData } from './bank-editor';

export const metadata: Metadata = { title: 'Intents & keywords' };

export default async function BankPage() {
  const bank = await api<BankData>('/support/config/bank');
  return (
    <>
      <PageHeader
        eyebrow="Automated support"
        title="Intents & keywords"
        description="How a member's words become a topic (intent). The ticket form's own choice wins; free text is scored by keywords after synonyms and spelling fixes. Sensitive words always send a ticket to a person. Try any message in the test box."
      />
      <SubNav />
      <BankEditor bank={bank} />
    </>
  );
}
